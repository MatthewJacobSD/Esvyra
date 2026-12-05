import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

// Approved uploads -> brand post queue. Runs against a real Postgres with all
// migrations applied (TEST_DATABASE_URL); skipped without it.
const url = process.env.TEST_DATABASE_URL;
const opts = { skip: url ? false : "set TEST_DATABASE_URL to run" };
if (url) {
  process.env.DATABASE_URL = url;
  process.env.MEDIA_URL_SECRET ??= "test-media-secret";
  process.env.PUBLIC_API_URL ??= "http://127.0.0.1";
  process.env.MOCK_DRIVE_DIR = mkdtempSync(join(tmpdir(), "esv-drive-"));
  process.env.SUPABASE_URL ??= "http://localhost:54321";
  process.env.SUPABASE_PUBLISHABLE_KEY ??= "test";
}

let ctx;
async function setup() {
  ctx ??= {
    prisma: (await import("../src/db.js")).prisma,
    uploads: await import("../src/scheduler/uploads.js"),
    eng: await import("../src/workflows/engine.js"),
    mockDrive: (await import("../src/lib/mockDrive.js")).mockDrive,
  };
  const { prisma, mockDrive } = ctx;
  const ws = await prisma.workspace.create({ data: { name: "Uploads test", slug: `up-test-${Date.now()}-${Math.random().toString(36).slice(2)}` } });
  await prisma.driveConnection.create({ data: { workspaceId: ws.id, googleEmail: "mock", refreshToken: "mock", folderId: "mock_root", pendingFolderId: "mock_pending" } });
  const brand = await prisma.socialBrand.create({ data: { workspaceId: ws.id, name: "Brand A", cadence: {} } });
  const file = async (body) => (await mockDrive().files.create({ requestBody: { name: "a.jpg", mimeType: "image/jpeg" }, media: { mimeType: "image/jpeg", body: Readable.from([Buffer.from(body)]) } })).data.id;
  const sub = async (data) => prisma.submission.create({
    data: { workspaceId: ws.id, title: "Shoot", kind: "PHOTO", fileName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 3n, driveFileId: await file("abc"), ...data },
  });
  return { ...ctx, ws, brand, sub };
}

after(async () => {
  if (ctx) await ctx.prisma.$disconnect();
});

test("only approved uploads are queued, once per brand, captioned from the note", opts, async () => {
  const { prisma, uploads, brand, sub } = await setup();
  const ok = await sub({ status: "APPROVED", note: "Spring drop", reviewedAt: new Date() });
  const pending = await sub({});
  const r = await uploads.queueUploads(brand, { submissionIds: [ok.id, pending.id] });
  assert.equal(r.added, 1);
  assert.deepEqual(r.skipped.map((s) => s.reason), ["Only approved uploads can be queued"]);
  const post = await prisma.socialPost.findFirst({ where: { brandId: brand.id } });
  assert.equal(post.submissionId, ok.id);
  assert.equal(post.caption, "Spring drop");
  assert.equal(post.status, "QUEUED");

  const again = await uploads.queueUploads(brand, { submissionIds: [ok.id], caption: "Other" });
  assert.equal(again.added, 0);
  assert.equal(again.skipped[0].reason, "Already in this brand's queue");
});

test("an upload from another workspace reads as not found", opts, async () => {
  const { uploads, brand } = await setup();
  const other = await setup();
  const foreign = await other.sub({ status: "APPROVED", reviewedAt: new Date() });
  const r = await uploads.queueUploads(brand, { submissionIds: [foreign.id] });
  assert.equal(r.added, 0);
  assert.equal(r.skipped[0].reason, "Upload not found");
});

test("the media.queue workflow only picks uploads approved after it was made", opts, async () => {
  const { prisma, eng, ws, brand, sub } = await setup();
  await sub({ status: "APPROVED", reviewedAt: new Date(Date.now() - 3600_000) });
  const wf = await prisma.workflow.create({ data: { workspaceId: ws.id, name: "Queue", type: "media.queue", settings: { maxPerRun: 5 }, brandId: brand.id } });
  const fresh = await sub({ status: "APPROVED", title: "New one", reviewedAt: new Date(Date.now() + 1000) });
  const run = await eng.enqueue(wf);
  await eng.processQueue();
  const done = await prisma.workflowRun.findUnique({ where: { id: run.id } });
  assert.equal(done.status, "COMPLETED", done.error ?? "");
  assert.deepEqual(done.result, { added: 1, skipped: 0 });
  const posts = await prisma.socialPost.findMany({ where: { brandId: brand.id } });
  assert.deepEqual(posts.map((p) => p.submissionId), [fresh.id]);
});

test("the signed media link streams an upload through the workspace Drive", opts, async () => {
  const { prisma, uploads, brand, sub } = await setup();
  const s = await sub({ status: "APPROVED", reviewedAt: new Date() });
  const { posts } = await uploads.queueUploads(brand, { submissionIds: [s.id] });
  const { signedMediaUrl } = await import("../src/scheduler/media.js");
  const { createApp } = await import("../src/app.js");
  const server = createApp().listen(0);
  try {
    const { port } = server.address();
    const path = new URL(signedMediaUrl(posts[0].id)).pathname + new URL(signedMediaUrl(posts[0].id)).search;
    const res = await fetch(`http://127.0.0.1:${port}${path}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/jpeg");
    assert.equal(await res.text(), "abc");
    const bad = await fetch(`http://127.0.0.1:${port}/api/scheduler/media/${posts[0].id}?exp=1&sig=x`);
    assert.equal(bad.status, 403);
  } finally {
    server.close();
  }
  await prisma.socialPost.deleteMany({ where: { brandId: brand.id } });
});
