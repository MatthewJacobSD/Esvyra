import { Readable } from "node:stream";
import { Router } from "express";
import { DEFAULT_AI_LABEL, DEFAULT_CADENCE, isValidTimeZone, validateCadence } from "@esvyra/shared/scheduler";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { driveError, driveFor, streamFile } from "../lib/drive.js";
import { HttpError } from "../lib/errors.js";
import { requirePermission } from "../lib/permissions.js";
import { queueScheduleSync } from "../lib/scheduleSync.js";
import { downloadFile, googleConfigured, googleServiceEmail } from "../scheduler/google.js";
import { mediaUrlsConfigured, verifyMediaSignature } from "../scheduler/media.js";
import { PUBLISHERS } from "../scheduler/publishers/index.js";
import { CAPTION_MAX, queueUploads } from "../scheduler/uploads.js";
import { cadenceOf, planBrand, scheduleBrand, syncBrand } from "../scheduler/service.js";

// Workspace-scoped scheduler API: /api/workspaces/:workspaceId/scheduler/...
export const scheduler = Router({ mergeParams: true });
scheduler.use(requireUser, requireMember());
// Mentors and above run the scheduler; everyone in the workspace can look.
const canEdit = requirePermission("scheduler.publish");

const NETWORKS = ["facebook", "instagram"];
const ID_RE = /^[A-Za-z0-9_-]{5,200}$/;

// Only these fields can be set from a request; everything else is server-owned.
function brandInput(body, { partial }) {
  const out = {};
  const str = (k, { required = false, max = 200, re } = {}) => {
    if (body[k] === undefined) {
      if (required && !partial) throw new HttpError(422, `${k} is required`);
      return;
    }
    if (body[k] === null || body[k] === "") return void (out[k] = required ? undefined : null);
    if (typeof body[k] !== "string" || body[k].trim().length > max) throw new HttpError(422, `${k} must be text up to ${max} characters`);
    const v = body[k].trim();
    if (re && !re.test(v)) throw new HttpError(422, `${k} doesn't look like a valid id`);
    out[k] = v;
  };
  str("name", { required: true, max: 80 });
  if (out.name === undefined && !partial) throw new HttpError(422, "name is required");
  str("driveFolderId", { re: ID_RE });
  str("postedFolderId", { re: ID_RE });
  str("sheetId", { re: ID_RE });
  str("sheetRange", { max: 40, re: /^([^!]{1,30}!)?[A-Z]{1,2}\d*:[A-Z]{1,2}\d*$/ });
  str("metricoolBlogId", { max: 40, re: /^\d+$/ });
  str("metaPageId", { max: 40, re: /^\d+$/ });
  str("aiLabel", { max: 40 });
  str("accountId", { max: 36, re: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i });
  if (body.publisher !== undefined) {
    if (!PUBLISHERS[body.publisher]) throw new HttpError(422, "publisher must be DRY_RUN, METRICOOL or META");
    out.publisher = body.publisher;
  }
  if (body.networks !== undefined) {
    if (!Array.isArray(body.networks) || !body.networks.length || body.networks.some((n) => !NETWORKS.includes(n))) {
      throw new HttpError(422, "networks must list facebook and/or instagram");
    }
    out.networks = [...new Set(body.networks)];
  }
  for (const k of ["aiGenerated", "paused"]) {
    if (body[k] !== undefined) {
      if (typeof body[k] !== "boolean") throw new HttpError(422, `${k} must be true or false`);
      out[k] = body[k];
    }
  }
  if (body.cadence !== undefined) {
    const c = { ...DEFAULT_CADENCE, ...body.cadence };
    const picked = Object.fromEntries(Object.keys(DEFAULT_CADENCE).map((k) => [k, c[k]]));
    const errors = validateCadence(picked);
    if (errors.length) throw new HttpError(422, errors.join(" "));
    out.cadence = picked;
  }
  return out;
}

// A brand can only link an Instagram account from its own workspace.
async function checkAccount(req, data) {
  if (data.accountId === undefined || data.accountId === null) return;
  const a = await prisma.externalAccount.findFirst({ where: { id: data.accountId, workspaceId: req.workspace.id }, select: { provider: true } });
  if (!a) throw new HttpError(422, "That account isn't in this workspace");
  if (a.provider !== "instagram") throw new HttpError(422, "Only Instagram accounts can be linked to a brand");
}

async function loadBrand(req) {
  const brand = await prisma.socialBrand.findFirst({ where: { id: req.params.brandId, workspaceId: req.workspace.id } });
  if (!brand) throw new HttpError(404, "Brand not found");
  return brand;
}

function brandDto(b, stats = {}) {
  return {
    id: b.id,
    name: b.name,
    publisher: b.publisher,
    networks: b.networks,
    driveFolderId: b.driveFolderId,
    postedFolderId: b.postedFolderId,
    sheetId: b.sheetId,
    sheetRange: b.sheetRange,
    metricoolBlogId: b.metricoolBlogId,
    metaPageId: b.metaPageId,
    accountId: b.accountId,
    cadence: cadenceOf(b),
    aiGenerated: b.aiGenerated,
    aiLabel: b.aiLabel,
    rampStartedOn: b.rampStartedOn,
    paused: b.paused,
    lastSyncedAt: b.lastSyncedAt,
    stats,
  };
}

// Setup state, brands and their numbers in one call for the Scheduler page.
scheduler.get("/", async (req, res) => {
  const brands = await prisma.socialBrand.findMany({ where: { workspaceId: req.workspace.id }, orderBy: { createdAt: "asc" } });
  const ids = brands.map((b) => b.id);
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const [byStatus, lastWeek, next] = await Promise.all([
    prisma.socialPost.groupBy({ by: ["brandId", "status"], where: { brandId: { in: ids } }, _count: true }),
    prisma.socialPost.groupBy({
      by: ["brandId"],
      where: { brandId: { in: ids }, status: "PUBLISHED", publishedAt: { gte: weekAgo } },
      _count: true,
      _sum: { views: true },
    }),
    prisma.socialPost.groupBy({ by: ["brandId"], where: { brandId: { in: ids }, status: "SCHEDULED" }, _min: { scheduledFor: true } }),
  ]);
  const stats = Object.fromEntries(ids.map((id) => [id, { QUEUED: 0, SCHEDULED: 0, PUBLISHED: 0, FAILED: 0, SKIPPED: 0 }]));
  for (const r of byStatus) stats[r.brandId][r.status] = r._count;
  for (const r of lastWeek) Object.assign(stats[r.brandId], { postedLast7Days: r._count, viewsLast7Days: r._sum.views });
  for (const r of next) stats[r.brandId].nextPostAt = r._min.scheduledFor;

  res.json({
    setup: {
      google: googleConfigured,
      googleServiceEmail,
      mediaUrls: mediaUrlsConfigured,
      publishers: Object.fromEntries(Object.entries(PUBLISHERS).map(([k, p]) => [k, { label: p.label, configured: p.configured() }])),
    },
    defaults: { cadence: DEFAULT_CADENCE, aiLabel: DEFAULT_AI_LABEL },
    brands: brands.map((b) => brandDto(b, stats[b.id])),
  });
});

scheduler.post("/brands", canEdit, async (req, res) => {
  const data = brandInput(req.body ?? {}, { partial: false });
  await checkAccount(req, data);
  const brand = await prisma.socialBrand.create({
    data: { cadence: DEFAULT_CADENCE, ...data, workspaceId: req.workspace.id },
  });
  res.status(201).json({ brand: brandDto(brand) });
});

scheduler.patch("/brands/:brandId", canEdit, async (req, res) => {
  const brand = await loadBrand(req);
  const data = brandInput(req.body ?? {}, { partial: true });
  await checkAccount(req, data);
  if (data.cadence && !isValidTimeZone(data.cadence.timezone)) throw new HttpError(422, "Time zone is not recognised.");
  const updated = await prisma.socialBrand.update({ where: { id: brand.id }, data });
  res.json({ brand: brandDto(updated) });
});

scheduler.delete("/brands/:brandId", canEdit, async (req, res) => {
  const brand = await loadBrand(req);
  await prisma.socialBrand.delete({ where: { id: brand.id } });
  res.status(204).end();
});

scheduler.post("/brands/:brandId/sync", canEdit, async (req, res) => {
  res.json({ report: await syncBrand(await loadBrand(req)) });
  queueScheduleSync(req.workspace.id);
});

scheduler.get("/brands/:brandId/posts", async (req, res) => {
  const brand = await loadBrand(req);
  const status = typeof req.query.status === "string" ? req.query.status.toUpperCase() : undefined;
  const allowed = ["QUEUED", "SCHEDULED", "PUBLISHED", "FAILED", "SKIPPED"];
  if (status && !allowed.includes(status)) throw new HttpError(422, `status must be one of ${allowed.join(", ")}`);
  const posts = await prisma.socialPost.findMany({
    where: { brandId: brand.id, ...(status ? { status } : {}) },
    orderBy: [{ scheduledFor: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    take: 200,
    select: { id: true, fileName: true, mimeType: true, caption: true, status: true, scheduledFor: true, publishedAt: true, error: true, views: true },
  });
  res.json({ posts });
});

// Preview only: what "Schedule" would do right now. Writes nothing.
scheduler.post("/brands/:brandId/plan", async (req, res) => {
  const plan = await planBrand(await loadBrand(req), { limit: Number(req.body?.limit) || 200 });
  res.json({ plan: plan.map(({ id, fileName, scheduledFor, local, rampDay, finalCaption }) => ({ id, fileName, scheduledFor, local, rampDay, caption: finalCaption })) });
});

scheduler.post("/brands/:brandId/schedule", canEdit, async (req, res) => {
  res.json(await scheduleBrand(await loadBrand(req), { limit: Number(req.body?.limit) || 200 }));
  queueScheduleSync(req.workspace.id);
});

// Add approved uploads from the Uploads page to this brand's post queue.
scheduler.post("/brands/:brandId/queue-uploads", canEdit, async (req, res) => {
  const brand = await loadBrand(req);
  const ids = req.body?.submissionIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every((id) => typeof id === "string" && UUID.test(id))) {
    throw new HttpError(422, "Choose between 1 and 50 uploads");
  }
  const caption = req.body?.caption;
  if (caption !== undefined && caption !== null && (typeof caption !== "string" || caption.length > CAPTION_MAX)) {
    throw new HttpError(422, `The caption can be up to ${CAPTION_MAX} characters`);
  }
  const result = await queueUploads(brand, { submissionIds: ids, caption });
  res.status(result.added ? 201 : 200).json(result);
  if (result.added) queueScheduleSync(req.workspace.id);
});

async function loadPost(req) {
  const post = await prisma.socialPost.findFirst({ where: { id: req.params.postId, brand: { workspaceId: req.workspace.id } } });
  if (!post) throw new HttpError(404, "Post not found");
  return post;
}

// Take a post out of the queue. A post already handed to Metricool must be removed there too.
scheduler.post("/posts/:postId/skip", canEdit, async (req, res) => {
  const post = await loadPost(req);
  if (!["QUEUED", "SCHEDULED", "FAILED"].includes(post.status)) throw new HttpError(409, "Only queued, scheduled or failed posts can be skipped.");
  await prisma.socialPost.update({ where: { id: post.id }, data: { status: "SKIPPED", scheduledFor: null } });
  res.json({ ok: true, alsoRemoveIn: post.externalId && post.status === "SCHEDULED" ? "Metricool" : null });
  queueScheduleSync(req.workspace.id);
});

// Put a failed or skipped post back in the queue for the next schedule run.
scheduler.post("/posts/:postId/requeue", canEdit, async (req, res) => {
  const post = await loadPost(req);
  if (!["FAILED", "SKIPPED"].includes(post.status)) throw new HttpError(409, "Only failed or skipped posts can go back in the queue.");
  await prisma.socialPost.update({ where: { id: post.id }, data: { status: "QUEUED", scheduledFor: null, attempts: 0, error: null, externalId: null } });
  res.json({ ok: true });
  queueScheduleSync(req.workspace.id);
});

// Public but signed: Metricool and Meta fetch a post's media from here.
export const schedulerMedia = Router();
schedulerMedia.get("/:postId", async (req, res) => {
  const { postId } = req.params;
  if (!verifyMediaSignature(postId, req.query.exp, req.query.sig)) throw new HttpError(403, "Link expired or invalid");
  const post = await prisma.socialPost.findUnique({
    where: { id: postId },
    select: { driveFileId: true, mimeType: true, fileName: true, submissionId: true, brand: { select: { workspaceId: true } } },
  });
  if (!post) throw new HttpError(404, "Not found");
  res.setHeader("Cache-Control", "private, max-age=3600");

  if (post.submissionId) {
    // Approved uploads live in the workspace's own Drive, read with its connection.
    const connection = await prisma.driveConnection.findUnique({ where: { workspaceId: post.brand.workspaceId } });
    if (!connection) throw new HttpError(409, "Google Drive is no longer connected for this workspace");
    let upstream;
    try {
      upstream = await streamFile(driveFor(connection), post.driveFileId);
    } catch (err) {
      throw driveError(err);
    }
    res.setHeader("Content-Type", post.mimeType);
    if (upstream.headers?.["content-length"]) res.setHeader("Content-Length", upstream.headers["content-length"]);
    upstream.data.on("error", () => res.destroy());
    upstream.data.pipe(res);
    return;
  }

  const file = await downloadFile(post.driveFileId);
  res.setHeader("Content-Type", post.mimeType);
  const len = file.headers.get("content-length");
  if (len) res.setHeader("Content-Length", len);
  Readable.fromWeb(file.body).pipe(res);
});
