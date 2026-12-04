import assert from "node:assert/strict";
import { after, test } from "node:test";

// Runs against a real Postgres with all migrations applied:
//   TEST_DATABASE_URL=postgresql://... npm test -w server
// Skipped without it.
const url = process.env.TEST_DATABASE_URL;
const opts = { skip: url ? false : "set TEST_DATABASE_URL to run" };
if (url) process.env.DATABASE_URL = url;

const load = async () => ({
  prisma: (await import("../src/db.js")).prisma,
  eng: await import("../src/workflows/engine.js"),
  STEPS: (await import("../src/workflows/steps.js")).STEPS,
});

let ctx;
async function setup() {
  ctx ??= await load();
  const { prisma } = ctx;
  const ws = await prisma.workspace.create({ data: { name: "WF test", slug: `wf-test-${Date.now()}-${Math.random().toString(36).slice(2)}` } });
  const room = await prisma.chatRoom.create({ data: { workspaceId: ws.id, name: "Team", kind: "team" } });
  return { ...ctx, ws, room };
}

after(async () => {
  if (ctx) await ctx.prisma.$disconnect();
});

test("a report run posts to chat, logs each stage and blocks a second start", opts, async () => {
  const { prisma, eng, ws, room } = await setup();
  await prisma.socialBrand.create({ data: { workspaceId: ws.id, name: "Brand A", cadence: {} } });
  const wf = await prisma.workflow.create({ data: { workspaceId: ws.id, name: "Weekly", type: "chat.report", settings: { days: 7 }, roomId: room.id } });
  const run = await eng.enqueue(wf);
  await assert.rejects(eng.enqueue(wf), (e) => e.status === 409);
  await eng.processQueue();
  const done = await prisma.workflowRun.findUnique({ where: { id: run.id }, include: { logs: true } });
  assert.equal(done.status, "COMPLETED");
  assert.ok(done.logs.some((l) => /Posted the report/.test(l.message)));
  const msg = await prisma.chatMessage.findFirst({ where: { roomId: room.id } });
  assert.match(msg.body, /Brand A: 0 published, 0 scheduled, 0 failed/);
});

test("failed preflight never runs the step", opts, async () => {
  const { prisma, eng, ws } = await setup();
  const wf = await prisma.workflow.create({ data: { workspaceId: ws.id, name: "Verify", type: "accounts.verify" } });
  const run = await eng.enqueue(wf);
  await eng.processQueue();
  const r = await prisma.workflowRun.findUnique({ where: { id: run.id } });
  assert.equal(r.status, "FAILED");
  assert.equal(r.startedAt, null);
  assert.match(r.error, /No connected accounts/);
});

test("a failing step retries up to its attempts and a slow one times out", opts, async () => {
  const { prisma, eng, STEPS, ws, room } = await setup();
  const original = STEPS["chat.report"].run;
  let calls = 0;
  STEPS["chat.report"].run = async () => {
    calls++;
    if (calls === 1) throw new Error("transient");
    await new Promise((r) => setTimeout(r, 1500));
    return {};
  };
  try {
    const wf = await prisma.workflow.create({ data: { workspaceId: ws.id, name: "Retry", type: "chat.report", roomId: room.id, maxAttempts: 2, timeoutSeconds: 1 } });
    await eng.enqueue(wf);
    await eng.processQueue();
    await eng.processQueue();
    const runs = await prisma.workflowRun.findMany({ where: { workflowId: wf.id }, orderBy: { attempt: "asc" } });
    assert.deepEqual(runs.map((r) => [r.attempt, r.status]), [[1, "FAILED"], [2, "FAILED"]]);
    assert.match(runs[1].error, /Timed out/);
  } finally {
    STEPS["chat.report"].run = original;
  }
});

test("queued runs cancel once, and one device can't have two active runs", opts, async () => {
  const { prisma, eng, ws, room } = await setup();
  const wf = await prisma.workflow.create({ data: { workspaceId: ws.id, name: "C", type: "chat.report", roomId: room.id } });
  const run = await eng.enqueue(wf);
  await eng.cancelRun(run);
  assert.equal((await prisma.workflowRun.findUnique({ where: { id: run.id } })).status, "CANCELLED");
  await assert.rejects(eng.cancelRun(run), (e) => e.status === 409);

  const dev = await prisma.device.create({ data: { workspaceId: ws.id, name: "P", platform: "android" } });
  const a = await prisma.workflow.create({ data: { workspaceId: ws.id, name: "A", type: "accounts.verify", deviceId: dev.id } });
  const b = await prisma.workflow.create({ data: { workspaceId: ws.id, name: "B", type: "accounts.verify", deviceId: dev.id } });
  await eng.enqueue(a);
  await assert.rejects(eng.enqueue(b), (e) => e.status === 409);
});

test("interval workflows queue when due and move their next run forward", opts, async () => {
  const { prisma, eng, ws } = await setup();
  const now = new Date();
  const wf = await prisma.workflow.create({ data: { workspaceId: ws.id, name: "S", type: "accounts.verify", trigger: { kind: "interval", everyMinutes: 60 }, nextRunAt: new Date(now.getTime() - 1000) } });
  await eng.scheduleDue(now);
  assert.equal(await prisma.workflowRun.count({ where: { workflowId: wf.id, trigger: "schedule" } }), 1);
  const after1 = await prisma.workflow.findUnique({ where: { id: wf.id } });
  assert.equal(after1.nextRunAt.getTime(), now.getTime() + 3600000);
});
