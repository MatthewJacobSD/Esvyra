import { PassThrough } from "node:stream";
import busboy from "busboy";
import { Router } from "express";
import { can, uploadNeedsReview } from "@esvyra/shared/roles";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { driveError, driveFor, moveFile, streamFile, trashFile, uploadFile } from "../lib/drive.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { sign, verify } from "../lib/secrets.js";
import { broadcastToWorkspace } from "../realtime.js";

// Photo and video uploads for the team's Google Drive.
// Members' uploads wait in "Pending review"; Mentors and above approve them into
// the workspace folder or send them back. Uploads from Mentors and above skip review.
export const submissions = Router({ mergeParams: true });
submissions.use(requireUser, requireMember());

const MAX_MB = Number(process.env.SUBMISSION_MAX_MB ?? 500);
const STATUSES = ["PENDING", "APPROVED", "REJECTED"];

function kindOf(mime) {
  if (/^image\/(jpeg|png|webp|gif|heic|heif|avif)$/.test(mime)) return "PHOTO";
  if (/^video\/(mp4|quicktime|webm|x-matroska|x-msvideo|mpeg|3gpp)$/.test(mime)) return "VIDEO";
  return null;
}

const person = (u) => (u ? { id: u.id, name: u.name || u.email } : null);

function dto(s, me) {
  return {
    id: s.id,
    title: s.title,
    note: s.note,
    kind: s.kind,
    fileName: s.fileName,
    mimeType: s.mimeType,
    sizeBytes: Number(s.sizeBytes),
    status: s.status,
    submittedBy: person(s.submittedBy),
    reviewedBy: person(s.reviewedBy),
    reviewedAt: s.reviewedAt,
    reviewNote: s.reviewNote,
    createdAt: s.createdAt,
    mine: s.submittedById === me,
    // Brands whose post queue this upload was added to.
    queuedIn: (s.posts ?? []).map((p) => ({ brandId: p.brandId, brandName: p.brand?.name, status: p.status })),
  };
}

const include = {
  submittedBy: true,
  reviewedBy: true,
  posts: { select: { brandId: true, status: true, brand: { select: { name: true } } }, take: 20 },
};

async function findSubmission(req) {
  const id = req.params.submissionId;
  const s = UUID.test(id ?? "")
    ? await prisma.submission.findFirst({ where: { id, workspaceId: req.workspace.id }, include })
    : null;
  // Members only see their own, so other people's ids read as not found.
  if (!s || (s.submittedById !== req.user.id && !can(req.membership.role, "submissions.viewAll"))) {
    throw new HttpError(404, "Upload not found");
  }
  return s;
}

const connectionFor = (workspaceId) => prisma.driveConnection.findUnique({ where: { workspaceId } });

submissions.get("/", async (req, res) => {
  const viewAll = can(req.membership.role, "submissions.viewAll");
  const status = STATUSES.includes(req.query.status) ? req.query.status : undefined;
  const scope = { workspaceId: req.workspace.id, ...(viewAll && req.query.mine !== "1" ? {} : { submittedById: req.user.id }) };
  const countOnly = req.query.count === "1";
  const [items, grouped] = await Promise.all([
    countOnly ? [] : prisma.submission.findMany({
      where: { ...scope, ...(status ? { status } : {}) },
      include,
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.submission.groupBy({ by: ["status"], where: scope, _count: { _all: true } }),
  ]);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const g of grouped) counts[g.status] = g._count._all;
  // Brands an approved upload can be queued in, with the account each posts as.
  const queueTargets = !countOnly && can(req.membership.role, "scheduler.publish")
    ? (await prisma.socialBrand.findMany({
        where: { workspaceId: req.workspace.id },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, paused: true, publisher: true, account: { select: { username: true, status: true } } },
      })).map((b) => ({ id: b.id, name: b.name, paused: b.paused, publisher: b.publisher, account: b.account }))
    : [];
  res.json({ submissions: items.map((s) => dto(s, req.user.id)), counts, maxMb: MAX_MB, queueTargets });
});

// multipart/form-data: fields "title" and "note" first, then one "file".
submissions.post("/", async (req, res) => {
  if (!req.is("multipart/form-data")) throw new HttpError(415, "Send the upload as a form with a file");
  const connection = await connectionFor(req.workspace.id);
  if (!connection) throw new HttpError(409, "Google Drive isn't connected yet. Ask your CEO or Co-CEO to connect it.");
  const drive = driveFor(connection);
  const needsReview = uploadNeedsReview(req.membership.role);

  const created = await new Promise((resolve, reject) => {
    const fields = {};
    let handled = false;
    let bb;
    try {
      bb = busboy({ headers: req.headers, limits: { files: 1, fields: 4, fieldSize: 4000, fileSize: MAX_MB * 1024 * 1024 } });
    } catch {
      return reject(new HttpError(400, "That upload couldn't be read"));
    }
    const fail = (err) => {
      req.unpipe(bb);
      req.resume(); // drain so the response can be sent
      reject(err);
    };
    bb.on("field", (name, value) => {
      fields[name] = value;
    });
    bb.on("file", (_name, stream, info) => {
      handled = true;
      const mimeType = String(info.mimeType || "").toLowerCase();
      const kind = kindOf(mimeType);
      const title = String(fields.title ?? "").trim().slice(0, 120) || info.filename || "Untitled";
      const note = String(fields.note ?? "").trim().slice(0, 1000) || null;
      if (!kind) {
        stream.resume();
        return fail(new HttpError(415, "Only photos (JPG, PNG, WebP, GIF, HEIC) and videos (MP4, MOV, WebM) can be uploaded"));
      }
      let size = 0;
      const counter = new PassThrough();
      stream.on("data", (chunk) => {
        size += chunk.length;
      });
      stream.on("limit", () => counter.destroy(new HttpError(413, `Files can be up to ${MAX_MB} MB`)));
      stream.pipe(counter);

      const fileName = String(info.filename || "upload").replace(/[\\/]/g, "_").slice(0, 200);
      uploadFile(drive, {
        name: fileName,
        mimeType,
        body: counter,
        parent: needsReview ? connection.pendingFolderId : connection.folderId,
        description: `${title}\nUploaded by ${req.user.name || req.user.email} through Esvyra`,
      })
        .then(async (driveFileId) => {
          if (stream.truncated) {
            await trashFile(drive, driveFileId).catch(() => {});
            throw new HttpError(413, `Files can be up to ${MAX_MB} MB`);
          }
          return prisma.submission.create({
            data: {
              workspaceId: req.workspace.id,
              submittedById: req.user.id,
              title,
              note,
              kind,
              fileName,
              mimeType,
              sizeBytes: BigInt(size),
              driveFileId,
              status: needsReview ? "PENDING" : "APPROVED",
              ...(needsReview ? {} : { reviewedById: req.user.id, reviewedAt: new Date(), reviewNote: "Uploaded by a reviewer" }),
            },
            include,
          });
        })
        .then(resolve, (err) => {
          if (stream.truncated) return fail(new HttpError(413, `Files can be up to ${MAX_MB} MB`));
          fail(err instanceof HttpError ? err : driveError(err));
        });
    });
    bb.on("close", () => {
      if (!handled) fail(new HttpError(422, "Choose a photo or video to upload"));
    });
    bb.on("error", () => fail(new HttpError(400, "The upload was interrupted")));
    req.pipe(bb);
  });

  broadcastToWorkspace(req.workspace.id, "submission.created", { id: created.id });
  res.status(201).json({ submission: dto(created, req.user.id) });
});

// The uploader can fix the title or note while it's still waiting.
submissions.patch("/:submissionId", async (req, res) => {
  const s = await findSubmission(req);
  if (s.submittedById !== req.user.id || s.status !== "PENDING") {
    throw new HttpError(403, "Only the uploader can edit an upload, and only while it's pending");
  }
  const title = String(req.body?.title ?? s.title).trim().slice(0, 120);
  if (!title) throw new HttpError(422, "Add a title");
  const note = req.body?.note === undefined ? s.note : String(req.body.note).trim().slice(0, 1000) || null;
  const updated = await prisma.submission.update({ where: { id: s.id }, data: { title, note }, include });
  res.json({ submission: dto(updated, req.user.id) });
});

submissions.post("/:submissionId/review", requirePermission("submissions.review"), async (req, res) => {
  const s = await findSubmission(req);
  const decision = req.body?.decision;
  if (!["approve", "reject"].includes(decision)) throw new HttpError(422, "Choose approve or reject");
  if (s.submittedById === req.user.id) throw new HttpError(403, "Someone else needs to review your upload");
  const note = String(req.body?.note ?? "").trim().slice(0, 1000) || null;
  if (decision === "reject" && !note) throw new HttpError(422, "Say why, so the uploader knows what to change");

  // Claim the upload first so two reviewers can't act on it at once.
  const claimed = await prisma.submission.updateMany({
    where: { id: s.id, status: "PENDING" },
    data: { status: decision === "approve" ? "APPROVED" : "REJECTED", reviewedById: req.user.id, reviewedAt: new Date(), reviewNote: note },
  });
  if (!claimed.count) throw new HttpError(409, "Someone already reviewed this upload");

  try {
    const connection = await connectionFor(req.workspace.id);
    const drive = driveFor(connection);
    if (decision === "approve") await moveFile(drive, s.driveFileId, connection.pendingFolderId, connection.folderId);
    else await trashFile(drive, s.driveFileId);
  } catch (err) {
    // Put it back so it can be reviewed again once Drive answers.
    await prisma.submission.update({
      where: { id: s.id },
      data: { status: "PENDING", reviewedById: null, reviewedAt: null, reviewNote: null },
    });
    throw driveError(err);
  }

  await audit(null, req, decision === "approve" ? "submission.approved" : "submission.rejected", {
    targetUserId: s.submittedById,
    targetLabel: s.title,
    ...(note ? { detail: { note } } : {}),
  });
  const updated = await prisma.submission.findUnique({ where: { id: s.id }, include });
  broadcastToWorkspace(req.workspace.id, "submission.reviewed", { id: updated.id });
  res.json({ submission: dto(updated, req.user.id) });
});

// Uploaders can withdraw a pending upload. Managers and above can remove any upload;
// its file goes to the Drive trash, where it can still be restored for 30 days.
submissions.delete("/:submissionId", async (req, res) => {
  const s = await findSubmission(req);
  const ownPending = s.submittedById === req.user.id && s.status === "PENDING";
  if (!ownPending && !can(req.membership.role, "submissions.deleteAny")) {
    throw new HttpError(403, "You can only withdraw your own uploads while they're pending");
  }
  if (s.driveFileId && s.status !== "REJECTED") {
    const connection = await connectionFor(req.workspace.id);
    if (connection) {
      try {
        await trashFile(driveFor(connection), s.driveFileId);
      } catch (err) {
        throw driveError(err);
      }
    }
  }
  // Its file is gone, so posts made from it that haven't gone out can't publish.
  await prisma.$transaction([
    prisma.socialPost.updateMany({
      where: { submissionId: s.id, status: { in: ["QUEUED", "SCHEDULED", "FAILED"] } },
      data: { status: "SKIPPED", scheduledFor: null, error: "The upload was deleted." },
    }),
    prisma.submission.delete({ where: { id: s.id } }),
  ]);
  if (!ownPending) await audit(null, req, "submission.deleted", { targetUserId: s.submittedById, targetLabel: s.title });
  res.status(204).end();
});

// Short-lived link the browser can put in <img>/<video>, which can't send headers.
submissions.get("/:submissionId/preview", async (req, res) => {
  const s = await findSubmission(req);
  if (s.status === "REJECTED") throw new HttpError(410, "Sent-back uploads are removed from Drive");
  res.json({ url: `/api/files/${sign("file", { s: s.id, w: req.workspace.id }, 15 * 60)}` });
});

// /api/files/:token
export const files = Router();

files.get("/:token", async (req, res) => {
  const t = verify("file", req.params.token);
  if (!t) throw new HttpError(404, "This link has expired");
  const s = await prisma.submission.findFirst({ where: { id: t.s, workspaceId: t.w } });
  if (!s?.driveFileId || s.status === "REJECTED") throw new HttpError(404, "File not found");
  const connection = await connectionFor(t.w);
  let upstream;
  try {
    upstream = await streamFile(driveFor(connection), s.driveFileId, req.get("range"));
  } catch (err) {
    throw driveError(err);
  }
  res.status(upstream.status === 206 ? 206 : 200);
  for (const h of ["content-length", "content-range", "accept-ranges"]) {
    if (upstream.headers[h]) res.setHeader(h, upstream.headers[h]);
  }
  res.setHeader("Content-Type", s.mimeType);
  res.setHeader("Cache-Control", "private, max-age=600");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(s.fileName)}`);
  upstream.data.on("error", () => res.destroy());
  upstream.data.pipe(res);
});
