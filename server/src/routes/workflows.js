import { Router } from "express";
import { can } from "@esvyra/shared/roles";
import { ACTIVE_STATUSES, nextRunFor, validateWorkflow, WORKFLOW_TYPES, workflowType } from "@esvyra/shared/workflows";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { cancelRun, enqueue, preflight, processQueue, workflowInclude } from "../workflows/engine.js";

// /api/workspaces/:workspaceId/workflows
export const workflows = Router({ mergeParams: true });
workflows.use(requireUser, requireMember());
const canManage = requirePermission("workflows.manage");
const canRun = requirePermission("workflows.run");

const runDto = (r) => ({
  id: r.id,
  status: r.status,
  trigger: r.trigger,
  attempt: r.attempt,
  checks: r.checks,
  result: r.result,
  error: r.error,
  startedBy: r.startedBy ? r.startedBy.name || r.startedBy.email : null,
  startedAt: r.startedAt,
  endedAt: r.endedAt,
  createdAt: r.createdAt,
});

function dto(w) {
  return {
    id: w.id,
    name: w.name,
    type: w.type,
    settings: w.settings ?? {},
    trigger: w.trigger,
    paused: w.paused,
    brand: w.brand ? { id: w.brand.id, name: w.brand.name } : null,
    account: w.account ? { id: w.account.id, username: w.account.username, provider: w.account.provider } : null,
    room: w.room ? { id: w.room.id, name: w.room.name } : null,
    device: w.device ? { id: w.device.id, name: w.device.name } : null,
    maxAttempts: w.maxAttempts,
    timeoutSeconds: w.timeoutSeconds,
    nextRunAt: w.paused ? null : w.nextRunAt,
    lastRunAt: w.lastRunAt,
    lastRun: w.runs?.[0] ? runDto(w.runs[0]) : null,
    createdAt: w.createdAt,
  };
}

const listInclude = { ...workflowInclude, runs: { orderBy: { createdAt: "desc" }, take: 1, include: { startedBy: { select: { name: true, email: true } } } } };

// Rooms a report may go to: the team room and group rooms the person is in.
const roomWhere = (req) => ({ workspaceId: req.workspace.id, kind: { not: "direct" }, OR: [{ kind: "team" }, { members: { some: { userId: req.user.id } } }] });

async function load(req) {
  if (!UUID.test(req.params.workflowId ?? "")) throw new HttpError(404, "Workflow not found");
  const w = await prisma.workflow.findFirst({ where: { id: req.params.workflowId, workspaceId: req.workspace.id }, include: workflowInclude });
  if (!w) throw new HttpError(404, "Workflow not found");
  return w;
}

// Checks every linked id belongs to this workspace, and that the type gets what it needs.
async function links(req, body, type, existing) {
  const out = {};
  const pick = (k) => (body[k] === undefined ? existing?.[k] ?? null : body[k] || null);
  const id = (k) => {
    const v = pick(k);
    if (v !== null && !UUID.test(String(v))) throw new HttpError(422, `${k} isn't a valid id`);
    return v;
  };
  const ws = req.workspace.id;
  const brandId = id("brandId");
  const accountId = id("accountId");
  const roomId = id("roomId");
  if (brandId && !(await prisma.socialBrand.findFirst({ where: { id: brandId, workspaceId: ws }, select: { id: true } }))) throw new HttpError(422, "That brand isn't in this workspace");
  if (accountId && !(await prisma.externalAccount.findFirst({ where: { id: accountId, workspaceId: ws }, select: { id: true } }))) throw new HttpError(422, "That account isn't in this workspace");
  if (roomId && !(await prisma.chatRoom.findFirst({ where: { id: roomId, ...roomWhere(req) }, select: { id: true } }))) throw new HttpError(422, "Choose a team or group room you're in");
  const needs = type.needs;
  if (needs.brand === true && !brandId) throw new HttpError(422, "Choose a brand for this workflow");
  if (needs.room === true && !roomId) throw new HttpError(422, "Choose a chat room for this workflow");
  // Only keep the links this type uses.
  out.brandId = needs.brand ? brandId : null;
  out.accountId = needs.account ? accountId : null;
  out.roomId = needs.room ? roomId : null;
  return out;
}

workflows.get("/", async (req, res) => {
  const [rows, brands, accounts, rooms] = await Promise.all([
    prisma.workflow.findMany({ where: { workspaceId: req.workspace.id }, include: listInclude, orderBy: { createdAt: "asc" } }),
    prisma.socialBrand.findMany({ where: { workspaceId: req.workspace.id }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.externalAccount.findMany({ where: { workspaceId: req.workspace.id, status: { not: "DISCONNECTED" } }, select: { id: true, username: true, provider: true }, orderBy: { username: "asc" } }),
    prisma.chatRoom.findMany({ where: roomWhere(req), select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  res.json({
    canManage: can(req.membership.role, "workflows.manage"),
    canRun: can(req.membership.role, "workflows.run"),
    types: WORKFLOW_TYPES,
    options: { brands, accounts, rooms },
    workflows: rows.map(dto),
  });
});

workflows.post("/", canManage, async (req, res) => {
  const body = req.body ?? {};
  const { value, errors } = validateWorkflow({ trigger: { kind: "manual" }, settings: {}, ...body });
  if (errors.length) throw new HttpError(422, errors.join(" "));
  const type = workflowType(value.type);
  const data = { ...value, ...(await links(req, body, type)), workspaceId: req.workspace.id, createdById: req.user.id };
  data.nextRunAt = value.paused ? null : nextRunFor(value.trigger);
  const w = await prisma.workflow.create({ data, include: listInclude });
  await audit(null, req, "workflow.created", { targetLabel: w.name });
  res.status(201).json({ workflow: dto(w) });
});

workflows.patch("/:workflowId", canManage, async (req, res) => {
  const existing = await load(req);
  const body = req.body ?? {};
  if (body.type !== undefined && body.type !== existing.type) throw new HttpError(422, "A workflow's type can't change. Make a new one instead.");
  const { value, errors } = validateWorkflow({ ...body, typeHint: existing.type }, { partial: true });
  if (errors.length) throw new HttpError(422, errors.join(" "));
  const data = { ...value, ...(await links(req, body, workflowType(existing.type), existing)) };
  const trigger = value.trigger ?? existing.trigger;
  const paused = value.paused ?? existing.paused;
  if (value.trigger !== undefined || value.paused !== undefined) data.nextRunAt = paused ? null : nextRunFor(trigger);
  const w = await prisma.workflow.update({ where: { id: existing.id }, data, include: listInclude });
  if (value.paused !== undefined && value.paused !== existing.paused) await audit(null, req, value.paused ? "workflow.paused" : "workflow.resumed", { targetLabel: w.name });
  res.json({ workflow: dto(w) });
});

workflows.delete("/:workflowId", canManage, async (req, res) => {
  const existing = await load(req);
  const active = await prisma.workflowRun.count({ where: { workflowId: existing.id, status: { in: ACTIVE_STATUSES } } });
  if (active) throw new HttpError(409, "Cancel the run in progress first.");
  await prisma.workflow.delete({ where: { id: existing.id } });
  await audit(null, req, "workflow.deleted", { targetLabel: existing.name });
  res.status(204).end();
});

// What would block a run right now. Writes nothing.
workflows.post("/:workflowId/preflight", canRun, async (req, res) => {
  const checks = await preflight(await load(req));
  res.json({ ready: checks.every((c) => c.ok), checks });
});

workflows.post("/:workflowId/run", canRun, async (req, res) => {
  const w = await load(req);
  const run = await enqueue(w, { trigger: "manual", userId: req.user.id });
  res.status(202).json({ run: runDto(run) });
  // Start it now rather than at the next worker tick.
  setImmediate(() => processQueue().catch((err) => console.error("[workflows] run failed:", err)));
});

workflows.get("/:workflowId/runs", async (req, res) => {
  const w = await load(req);
  const runs = await prisma.workflowRun.findMany({ where: { workflowId: w.id }, orderBy: { createdAt: "desc" }, take: 30, include: { startedBy: { select: { name: true, email: true } } } });
  res.json({ runs: runs.map(runDto) });
});

async function loadRun(req) {
  if (!UUID.test(req.params.runId ?? "")) throw new HttpError(404, "Run not found");
  const r = await prisma.workflowRun.findFirst({
    where: { id: req.params.runId, workspaceId: req.workspace.id },
    include: { startedBy: { select: { name: true, email: true } }, logs: { orderBy: { at: "asc" }, take: 500 } },
  });
  if (!r) throw new HttpError(404, "Run not found");
  return r;
}

workflows.get("/runs/:runId", async (req, res) => {
  const r = await loadRun(req);
  res.json({ run: { ...runDto(r), logs: r.logs.map((l) => ({ at: l.at, level: l.level, message: l.message })) } });
});

workflows.post("/runs/:runId/cancel", canRun, async (req, res) => {
  const r = await loadRun(req);
  await cancelRun(r);
  res.json({ ok: true });
});
