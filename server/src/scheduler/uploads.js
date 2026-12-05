import { prisma } from "../db.js";
import { HttpError } from "../lib/errors.js";

// Approved uploads (Submissions, in the workspace's own Google Drive) can be
// added to a brand's post queue. The post keeps a link to the upload, its media
// is read through the workspace's Drive connection, and it then follows the
// brand's normal plan → schedule → publish path through the brand's linked account.

export const CAPTION_MAX = 2200; // Instagram's caption limit

export function captionForUpload(submission, override) {
  const text = String(override ?? "").trim() || submission.note?.trim() || submission.title?.trim() || "";
  return text.slice(0, CAPTION_MAX);
}

// Adds the given approved uploads to the brand's queue. Uploads already in this
// brand's queue (same Drive file) are left as they are and reported as skipped.
// Returns { added, skipped: [{ id, reason }], posts }.
export async function queueUploads(brand, { submissionIds, caption } = {}) {
  const connection = await prisma.driveConnection.findUnique({ where: { workspaceId: brand.workspaceId } });
  if (!connection) throw new HttpError(409, "Google Drive isn't connected for this workspace, so uploads can't be read.");

  const ids = [...new Set(submissionIds ?? [])];
  const found = await prisma.submission.findMany({
    where: { id: { in: ids }, workspaceId: brand.workspaceId },
    select: { id: true, title: true, note: true, fileName: true, mimeType: true, driveFileId: true, status: true },
  });
  const byId = new Map(found.map((s) => [s.id, s]));
  const skipped = [];
  const posts = [];
  for (const id of ids) {
    const s = byId.get(id);
    if (!s) { skipped.push({ id, reason: "Upload not found" }); continue; }
    if (s.status !== "APPROVED") { skipped.push({ id, reason: "Only approved uploads can be queued" }); continue; }
    if (!s.driveFileId) { skipped.push({ id, reason: "The upload has no file in Drive" }); continue; }
    const text = captionForUpload(s, caption);
    if (!text) { skipped.push({ id, reason: "Add a caption, title or note first" }); continue; }
    try {
      const post = await prisma.socialPost.create({
        data: { brandId: brand.id, submissionId: s.id, driveFileId: s.driveFileId, fileName: s.fileName, mimeType: s.mimeType, caption: text },
        select: { id: true, fileName: true, caption: true, status: true, submissionId: true },
      });
      posts.push(post);
    } catch (err) {
      if (err.code === "P2002") { skipped.push({ id, reason: "Already in this brand's queue" }); continue; }
      throw err;
    }
  }
  return { added: posts.length, skipped, posts };
}

// Approved uploads not yet in this brand's queue, oldest approval first.
// `since` limits it to uploads approved at or after that time.
export async function unqueuedUploads(brand, { since, take = 20 } = {}) {
  return prisma.submission.findMany({
    where: {
      workspaceId: brand.workspaceId,
      status: "APPROVED",
      driveFileId: { not: null },
      ...(since ? { reviewedAt: { gte: since } } : {}),
      posts: { none: { brandId: brand.id } },
    },
    orderBy: { reviewedAt: "asc" },
    take,
    select: { id: true },
  });
}
