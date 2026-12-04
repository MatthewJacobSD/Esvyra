import { ACTIVE_STATUSES, LIMITS, nextRunFor, shouldRetry } from "@esvyra/shared/workflows";
import { prisma } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { STEPS } from "./steps.js";

// The workflow engine. Runs are rows in workflow_runs; the scheduler worker
// calls tick() every minute. Postgres enforces one active run per workflow and
// per device (partial unique indexes), so double starts can't happen even with
// two workers. Steps run inside the worker process.

export const workflowInclude = { brand: true, account: true, device: true, room: { select: { id: true, name: true } } };

class RunTimeout extends Error {}
class Cancelled extends Error {}

const isUniqueViolation = (err) => err?.code === "P2002" || /Unique constraint/i.test(err?.message ?? "");

export async function addLog(runId, level, message) {
  await prisma.workflowRunLog.create({ data: { runId, level, message: String(message).slice(0, 2000) } });
}

// Queues a run. Throws 409 when one is already queued or running.
export async function enqueue(workflow, { trigger = "manual", userId = null, attempt = 1 } = {}) {
  try {
    const run = await prisma.workflowRun.create({
      data: { workflowId: workflow.id, workspaceId: workflow.workspaceId, trigger, attempt, deviceId: workflow.deviceId, startedById: userId },
    });
    await addLog(run.id, "info", trigger === "retry" ? `Queued attempt ${attempt}.` : trigger === "schedule" ? "Queued by its schedule." : "Queued by hand.");
    return run;
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, workflow.deviceId ? "This workflow, or another one on its device, is already queued or running." : "This workflow is already queued or running.");
    throw err;
  }
}

// Preflight only: what would block a run right now. Writes nothing.
export async function preflight(workflow) {
  const step = STEPS[workflow.type];
  if (!step) return [{ ok: false, text: `Unknown workflow type ${workflow.type}.` }];
  const checks = [];
  if (workflow.deviceId) {
    // No step type uses a device yet, and devices don't accept work, so a linked device always blocks.
    checks.push({ ok: false, text: "This workflow is linked to a device, but devices can't run workflow steps yet." });
  }
  try {
    checks.push(...(await step.preflight({ workflow, settings: workflow.settings ?? {} })));
  } catch (err) {
    checks.push({ ok: false, text: `Preflight failed: ${err.message}` });
  }
  return checks;
}

// Moves a run to a final state, only if it is still in one of `from`. Returns true if it moved.
async function finish(runId, from, data) {
  const r = await prisma.workflowRun.updateMany({ where: { id: runId, status: { in: from } }, data: { ...data, endedAt: new Date() } });
  return r.count === 1;
}

function withTimeout(promise, ms) {
  let t;
  return Promise.race([promise, new Promise((_, reject) => (t = setTimeout(() => reject(new RunTimeout(`Timed out after ${Math.round(ms / 1000)} seconds.`)), ms)))]).finally(() => clearTimeout(t));
}

const retryable = (err) => !(err instanceof Cancelled) && err.retry !== false && !(err.status >= 400 && err.status < 500);

// Runs one queued run through preflight and its step.
export async function execute(runId) {
  // Claim it: only one worker moves QUEUED -> VALIDATING.
  const claimed = await prisma.workflowRun.updateMany({ where: { id: runId, status: "QUEUED" }, data: { status: "VALIDATING" } });
  if (!claimed.count) return null;
  const run = await prisma.workflowRun.findUnique({ where: { id: runId }, include: { workflow: { include: workflowInclude } } });
  const wf = run.workflow;
  const log = (level, message) => addLog(runId, level, message).catch((e) => console.warn("[workflows] log failed:", e.message));

  const checks = await preflight(wf);
  for (const c of checks) await log(c.ok ? "info" : "error", `${c.ok ? "✓" : "✗"} ${c.text}`);
  if (checks.some((c) => !c.ok)) {
    await finish(runId, ["VALIDATING"], { status: "FAILED", checks, error: checks.find((c) => !c.ok).text });
    return "FAILED";
  }
  const started = await prisma.workflowRun.updateMany({ where: { id: runId, status: "VALIDATING" }, data: { status: "RUNNING", checks, startedAt: new Date() } });
  if (!started.count) return "CANCELLED";
  await log("info", "Running.");

  try {
    const result = await withTimeout(STEPS[wf.type].run({ workflow: wf, settings: wf.settings ?? {}, log }), wf.timeoutSeconds * 1000);
    if (!(await finish(runId, ["RUNNING"], { status: "COMPLETED", result }))) {
      await log("warn", "Finished after it was cancelled; the result was not kept.");
      return "CANCELLED";
    }
    await log("info", "Completed.");
    return "COMPLETED";
  } catch (err) {
    const moved = await finish(runId, ["RUNNING"], { status: "FAILED", error: String(err.message).slice(0, 1000) });
    if (!moved) return "CANCELLED";
    await log("error", err.message);
    if (shouldRetry({ attempt: run.attempt, maxAttempts: wf.maxAttempts, retryable: retryable(err) })) {
      await enqueue(wf, { trigger: "retry", attempt: run.attempt + 1 }).catch((e) => log("warn", `Couldn't queue a retry: ${e.message}`));
    }
    return "FAILED";
  }
}

export async function cancelRun(run) {
  const moved = await finish(run.id, ACTIVE_STATUSES, { status: "CANCELLED" });
  if (!moved) throw new HttpError(409, "This run has already finished.");
  await addLog(run.id, "warn", run.status === "RUNNING" ? "Cancelled while running. A step already in progress finishes, but its result is discarded." : "Cancelled.");
}

// Queue interval workflows that are due.
export async function scheduleDue(now = new Date()) {
  const due = await prisma.workflow.findMany({ where: { paused: false, nextRunAt: { lte: now } }, orderBy: { nextRunAt: "asc" }, take: 50 });
  for (const wf of due) {
    // Move the schedule first so a failed enqueue doesn't retry every minute.
    await prisma.workflow.update({ where: { id: wf.id }, data: { nextRunAt: nextRunFor(wf.trigger, now) } });
    await enqueue(wf, { trigger: "schedule" }).catch((err) => {
      if (err.status !== 409) console.warn(`[workflows] couldn't queue ${wf.name}:`, err.message);
    });
  }
}

// Runs left RUNNING or VALIDATING by a restart are failed so they don't block the workflow forever.
export async function failInterrupted(now = new Date()) {
  const stuck = await prisma.workflowRun.findMany({
    where: { status: { in: ["RUNNING", "VALIDATING"] }, updatedAt: { lt: new Date(now.getTime() - (LIMITS.timeoutSeconds.max + 120) * 1000) } },
    select: { id: true },
    take: 100,
  });
  for (const r of stuck) {
    if (await finish(r.id, ["RUNNING", "VALIDATING"], { status: "FAILED", error: "Interrupted: the server restarted while this run was going." })) {
      await addLog(r.id, "error", "Interrupted: the server restarted while this run was going.");
    }
  }
}

// Start queued runs, oldest first, keeping each workspace under its limit.
export async function processQueue({ max = 5 } = {}) {
  const queued = await prisma.workflowRun.findMany({ where: { status: "QUEUED" }, orderBy: { createdAt: "asc" }, take: 50, select: { id: true, workspaceId: true } });
  let started = 0;
  for (const r of queued) {
    if (started >= max) break;
    const busy = await prisma.workflowRun.count({ where: { workspaceId: r.workspaceId, status: { in: ["VALIDATING", "RUNNING"] } } });
    if (busy >= LIMITS.concurrentRuns) continue;
    const outcome = await execute(r.id);
    if (outcome) {
      started++;
      await prisma.workflow.updateMany({ where: { runs: { some: { id: r.id } } }, data: { lastRunAt: new Date() } });
    }
  }
  return started;
}

export async function tick(now = new Date()) {
  await failInterrupted(now);
  await scheduleDue(now);
  return processQueue();
}
