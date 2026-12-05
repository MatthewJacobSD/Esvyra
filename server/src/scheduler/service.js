import { normalizeSettings, styleCaption } from "@esvyra/shared/modelAutomation";
import { DEFAULT_CADENCE, localDate, matchCaptions, planQueue, withDisclosure } from "@esvyra/shared/scheduler";
import { prisma } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { googleConfigured, listFolder, moveFile, readCaptionSheet } from "./google.js";
import { signedMediaUrl } from "./media.js";
import { runDueAutomations } from "./automations.js";
import { refreshDueAccounts } from "../lib/accounts/index.js";
import { markStaleDevicesOffline } from "../routes/devices.js";
import { tick as runWorkflows } from "../workflows/engine.js";
import { checkStatus, handOff, PUBLISHERS, publishNow } from "./publishers/index.js";

const MAX_ATTEMPTS = 3;
const LIST_CAP = 50; // names returned per list in a sync report

export const cadenceOf = (brand) => ({ ...DEFAULT_CADENCE, ...(brand.cadence ?? {}) });

// The caption section of the model automation linked to this brand, when it's on.
export async function captionStyleFor(brand) {
  const auto = brand.automation !== undefined ? brand.automation : await prisma.creatorAutomation.findUnique({ where: { brandId: brand.id } });
  return auto?.enabled ? normalizeSettings(auto.settings).settings.captions : null;
}

function captionFor(brand, post) {
  const captions = brand.automation?.enabled ? normalizeSettings(brand.automation.settings).settings.captions : null;
  const text = captions ? styleCaption(post.caption, captions) : post.caption;
  return withDisclosure(text, { aiGenerated: brand.aiGenerated, label: brand.aiLabel });
}

// ---------- Sync: Drive folder + caption Sheet -> queued posts ----------

export async function syncBrand(brand) {
  if (!googleConfigured) throw new HttpError(503, "Google isn't connected on the server yet.");
  if (!brand.driveFolderId || !brand.sheetId) throw new HttpError(422, "Add the Drive folder and the caption Sheet first.");

  const [files, rows, known] = await Promise.all([
    listFolder(brand.driveFolderId),
    readCaptionSheet(brand.sheetId, brand.sheetRange),
    prisma.socialPost.findMany({ where: { brandId: brand.id }, select: { id: true, driveFileId: true, status: true, caption: true } }),
  ]);
  const report = matchCaptions(files, rows);
  const byFile = new Map(known.map((p) => [p.driveFileId, p]));

  let added = 0;
  let updated = 0;
  for (const m of report.matched) {
    const existing = byFile.get(m.file.id);
    if (!existing) {
      await prisma.socialPost.create({
        data: { brandId: brand.id, driveFileId: m.file.id, fileName: m.file.name, mimeType: m.file.mimeType, caption: m.caption },
      });
      added++;
    } else if (existing.status === "QUEUED" && existing.caption !== m.caption) {
      // Caption edits in the Sheet apply until the post is given a time.
      await prisma.socialPost.update({ where: { id: existing.id }, data: { caption: m.caption, fileName: m.file.name } });
      updated++;
    }
  }
  await prisma.socialBrand.update({ where: { id: brand.id }, data: { lastSyncedAt: new Date() } });

  const names = (list) => list.slice(0, LIST_CAP).map((f) => f.name);
  return {
    filesInFolder: files.length,
    matched: report.matched.length,
    added,
    captionsUpdated: updated,
    missingCaption: names(report.missingCaption),
    unsupported: names(report.unsupported),
    orphanRows: report.orphanRows.slice(0, LIST_CAP).map((r) => ({ row: r.row, file: r.file })),
    duplicateRows: report.duplicateRows.slice(0, LIST_CAP).map((r) => ({ row: r.row, file: r.file })),
  };
}

// ---------- Plan and schedule ----------

async function takenSlots(brandId, from) {
  const rows = await prisma.socialPost.findMany({
    where: { brandId, status: { in: ["SCHEDULED", "PUBLISHED"] }, scheduledFor: { gte: new Date(from.getTime() - 86400000) } },
    select: { scheduledFor: true },
  });
  return rows.map((r) => r.scheduledFor.toISOString());
}

export async function planBrand(brand, { limit = 200, from = new Date() } = {}) {
  const queued = await prisma.socialPost.findMany({
    where: { brandId: brand.id, status: "QUEUED" },
    orderBy: { createdAt: "asc" },
    take: Math.min(Math.max(1, limit), 500),
  });
  return planQueue(queued, {
    cadence: cadenceOf(brand),
    from,
    rampStart: brand.rampStartedOn,
    taken: await takenSlots(brand.id, from),
    aiGenerated: brand.aiGenerated,
    aiLabel: brand.aiLabel,
    captions: await captionStyleFor(brand),
  });
}

export async function scheduleBrand(brand, opts) {
  if (brand.paused) throw new HttpError(409, "This brand is paused. Resume it to schedule posts.");
  const publisher = PUBLISHERS[brand.publisher];
  if (!publisher.configured()) throw new HttpError(503, `${publisher.label} isn't connected on the server yet.`);

  const plan = await planBrand(brand, opts);
  if (!plan.length) return { scheduled: 0, failed: 0, posts: [] };

  if (!brand.rampStartedOn) {
    await prisma.socialBrand.update({
      where: { id: brand.id },
      data: { rampStartedOn: localDate(new Date(plan[0].scheduledFor), cadenceOf(brand).timezone) },
    });
  }

  const results = [];
  for (const p of plan) {
    // Claim the post: a second click or request can't schedule it twice.
    const claimed = await prisma.socialPost.updateMany({
      where: { id: p.id, status: "QUEUED" },
      data: { status: "SCHEDULED", scheduledFor: new Date(p.scheduledFor), error: null },
    });
    if (!claimed.count) continue;

    if (!publisher.handsOffEarly) {
      results.push({ id: p.id, fileName: p.fileName, scheduledFor: p.scheduledFor, status: "SCHEDULED" });
      continue;
    }
    try {
      const { externalId } = await handOff(brand, {
        post: p,
        caption: p.finalCaption,
        mediaUrl: signedMediaUrl(p.id),
        local: p.local,
        timezone: cadenceOf(brand).timezone,
      });
      await prisma.socialPost.update({ where: { id: p.id }, data: { externalId } });
      results.push({ id: p.id, fileName: p.fileName, scheduledFor: p.scheduledFor, status: "SCHEDULED" });
    } catch (err) {
      // Give the slot back so the next schedule run can use it.
      await prisma.socialPost.update({
        where: { id: p.id },
        data: { status: "QUEUED", scheduledFor: null, error: err.message, attempts: { increment: 1 } },
      });
      results.push({ id: p.id, fileName: p.fileName, status: "QUEUED", error: err.message });
      if (err.status === 503) break; // config problem: every post would fail the same way
    }
  }
  return {
    scheduled: results.filter((r) => r.status === "SCHEDULED").length,
    failed: results.filter((r) => r.error).length,
    posts: results,
  };
}

// ---------- Worker ----------

async function archive(brand, post) {
  // Approved uploads stay where they are in the workspace Drive; only files
  // from the brand's own folder move to its posted folder.
  if (brand.publisher === "DRY_RUN" || !brand.postedFolderId || post.movedToPosted || post.submissionId) return;
  try {
    await moveFile(post.driveFileId, brand.driveFolderId, brand.postedFolderId);
    await prisma.socialPost.update({ where: { id: post.id }, data: { movedToPosted: true } });
  } catch (err) {
    // The post is live; a file left in the folder is tidied on the next tick.
    console.warn(`[scheduler] couldn't move ${post.fileName} to the posted folder:`, err.message);
  }
}

async function publishDue(now) {
  const due = await prisma.socialPost.findMany({
    where: {
      status: "SCHEDULED",
      scheduledFor: { lte: now },
      attempts: { lt: MAX_ATTEMPTS },
      brand: { paused: false, publisher: { in: ["META", "DRY_RUN"] } },
    },
    include: { brand: { include: { automation: true } } },
    orderBy: { scheduledFor: "asc" },
    take: 20,
  });
  for (const post of due) {
    // Optimistic claim on the attempt count so two workers never send the same post.
    const claimed = await prisma.socialPost.updateMany({
      where: { id: post.id, status: "SCHEDULED", attempts: post.attempts },
      data: { attempts: { increment: 1 } },
    });
    if (!claimed.count) continue;
    const { brand } = post;
    try {
      const mediaUrl = brand.publisher === "DRY_RUN" ? null : signedMediaUrl(post.id, 2);
      const { externalId } = await publishNow(brand, { post, caption: captionFor(brand, post), mediaUrl });
      const done = await prisma.socialPost.update({
        where: { id: post.id },
        data: { status: "PUBLISHED", publishedAt: new Date(), externalId, error: null },
      });
      console.info(`[scheduler] published ${post.fileName} for ${brand.name} (${brand.publisher})`);
      await archive(brand, done);
    } catch (err) {
      const last = post.attempts + 1 >= MAX_ATTEMPTS || err.retry === false;
      await prisma.socialPost.update({
        where: { id: post.id },
        data: { error: err.message, ...(last ? { status: "FAILED" } : {}) },
      });
      console.error(`[scheduler] ${last ? "failed" : "will retry"} ${post.fileName}:`, err.message);
    }
  }
}

async function confirmHandedOff(now) {
  const waiting = await prisma.socialPost.findMany({
    where: {
      status: "SCHEDULED",
      externalId: { not: null },
      scheduledFor: { lte: new Date(now.getTime() - 5 * 60000) },
      brand: { publisher: "METRICOOL" },
    },
    include: { brand: true },
    take: 20,
  });
  for (const post of waiting) {
    try {
      const s = await checkStatus(post.brand, post);
      if (s.status === "PUBLISHED") {
        const done = await prisma.socialPost.update({ where: { id: post.id }, data: { status: "PUBLISHED", publishedAt: post.scheduledFor } });
        await archive(post.brand, done);
      } else if (s.status === "ERROR") {
        await prisma.socialPost.update({ where: { id: post.id }, data: { status: "FAILED", error: s.detail } });
      }
    } catch (err) {
      console.warn(`[scheduler] status check for ${post.fileName} failed:`, err.message);
    }
  }
}

let running = false;
export async function tick(now = new Date()) {
  if (running) return;
  running = true;
  try {
    // Hourly at most: refresh Instagram sign-ins close to expiry, mark run-out ones expired.
    await refreshDueAccounts(now).catch((err) => console.error("[accounts] refresh step failed:", err));
    await markStaleDevicesOffline(now).catch((err) => console.error("[devices] stale check failed:", err));
    await publishDue(now);
    await confirmHandedOff(now);
    await runDueAutomations(now);
    await runWorkflows(now).catch((err) => console.error("[workflows] tick failed:", err));
  } catch (err) {
    console.error("[scheduler] tick failed:", err);
  } finally {
    running = false;
  }
}

export function startWorker() {
  if (process.env.SCHEDULER_WORKER === "off" || !process.env.DATABASE_URL) return null;
  console.info("[scheduler] worker on, checking every minute");
  const t = setInterval(() => tick(), 60000);
  t.unref();
  return t;
}
