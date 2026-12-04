import { Router } from "express";
import { can, rankOf, ROLE_IDS, roleName } from "@esvyra/shared/roles";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { assertCan, audit } from "../lib/permissions.js";
import { broadcastToWorkspace } from "../realtime.js";

// Task board. Rules, by role rank (CEO 5 … Member 1):
// - Mentors and above create tasks. They can assign to themselves or to anyone
//   ranked below them.
// - Anyone can pick an unassigned task if their role is at least its minRole,
//   and can drop a task they picked themselves.
// - A task's minRole is a hard floor: nobody ranked below it can pick it, be
//   assigned it, or move it between columns. Creators can't set it above their
//   own role.
// - The assignee moves their task between To do, In progress and In review.
//   Done is set by the creator, by anyone ranked above the assignee, or by a
//   Manager and above. Managers and above can change anything.
// - The assignee can ask for support; Mentors and above are alerted live.
export const tasks = Router({ mergeParams: true });
tasks.use(requireUser, requireMember());

export const COLUMNS = ["pending", "in_progress", "review", "done"];
const PRIORITIES = ["low", "medium", "high"];
const include = { assignee: true, createdBy: true };

function dto(t, roles) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    blockedReason: t.blockedReason,
    assignedTo: t.assignee ? { id: t.assignee.id, name: t.assignee.name || t.assignee.email, role: roles.get(t.assignee.id) ?? null } : null,
    selfAssigned: t.selfAssigned,
    minRole: t.minRole,
    support: t.supportRequestedAt ? { at: t.supportRequestedAt, byId: t.supportRequestedById } : null,
    dueDate: t.dueDate,
    priority: t.priority,
    status: t.status === "blocked" ? "in_progress" : t.status,
    createdBy: t.createdBy ? { id: t.createdBy.id, name: t.createdBy.name || t.createdBy.email } : null,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

async function roleMap(workspaceId) {
  const members = await prisma.membership.findMany({ where: { workspaceId }, select: { userId: true, role: true } });
  return new Map(members.map((m) => [m.userId, m.role]));
}

const manageAll = (req) => can(req.membership.role, "tasks.manageAll");

// May the current user hand a task to `userId`?
function assertCanAssign(req, roles, userId, minRole = "MEMBER") {
  const target = roles.get(userId);
  if (!target) throw new HttpError(422, "That person isn't in this workspace");
  if (rankOf(target) < rankOf(minRole)) throw new HttpError(403, "That person's role is below this task's minimum role");
  if (userId === req.user.id) return;
  // Work flows down: even people who can edit every task only hand it to lower ranks.
  if (rankOf(target) >= rankOf(req.membership.role)) {
    throw new HttpError(403, "You can only assign tasks to people ranked below you");
  }
}

// The floor can't be set above your own role, or you'd lock yourself out.
function cleanMinRole(req, v) {
  if (v === undefined || v === null || v === "") return "MEMBER";
  if (!ROLE_IDS.includes(v)) throw new HttpError(422, "Unknown role");
  if (rankOf(v) > rankOf(req.membership.role)) throw new HttpError(403, "You can't set a minimum role above your own");
  return v;
}

function cleanDate(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new HttpError(422, "Due date isn't a valid date");
  return d;
}

async function load(req) {
  if (!UUID.test(req.params.taskId ?? "")) throw new HttpError(404, "Task not found");
  const t = await prisma.task.findFirst({ where: { id: req.params.taskId, workspaceId: req.workspace.id }, include });
  if (!t) throw new HttpError(404, "Task not found");
  return t;
}

async function send(req, res, task, status = 200) {
  const roles = await roleMap(req.workspace.id);
  const out = dto(task, roles);
  broadcastToWorkspace(req.workspace.id, "task.changed", { task: out });
  res.status(status).json({ task: out });
}

tasks.get("/", async (req, res) => {
  const [items, roles] = await Promise.all([
    prisma.task.findMany({ where: { workspaceId: req.workspace.id }, include, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], take: 1000 }),
    roleMap(req.workspace.id),
  ]);
  res.json({ tasks: items.map((t) => dto(t, roles)) });
});

tasks.post("/", async (req, res) => {
  assertCan(req, "tasks.create", "Mentors and above can create tasks");
  const title = String(req.body?.title ?? "").trim().slice(0, 200);
  if (!title) throw new HttpError(422, "Title is required");
  const roles = await roleMap(req.workspace.id);
  const minRole = cleanMinRole(req, req.body?.minRole);
  const assignedTo = req.body?.assignedTo || null;
  if (assignedTo) assertCanAssign(req, roles, assignedTo, minRole);
  const t = await prisma.task.create({
    data: {
      workspaceId: req.workspace.id,
      title,
      description: String(req.body?.description ?? "").trim().slice(0, 5000),
      assignedTo,
      selfAssigned: assignedTo === req.user.id,
      minRole,
      dueDate: cleanDate(req.body?.dueDate),
      priority: PRIORITIES.includes(req.body?.priority) ? req.body.priority : "medium",
      status: "pending",
      createdById: req.user.id,
    },
    include,
  });
  await audit(null, req, "task.created", { targetLabel: title });
  await send(req, res, t, 201);
});

// Pick an open task, or drop one you picked.
tasks.post("/:taskId/pick", async (req, res) => {
  const t = await load(req);
  if (t.assignedTo) throw new HttpError(409, "Someone already has this task");
  if (rankOf(req.membership.role) < rankOf(t.minRole)) throw new HttpError(403, "Your role can't pick this task");
  // Claim only if still open, so two people can't take it at once.
  const { count } = await prisma.task.updateMany({ where: { id: t.id, assignedTo: null }, data: { assignedTo: req.user.id, selfAssigned: true } });
  if (!count) throw new HttpError(409, "Someone picked this task just before you");
  await send(req, res, await load(req));
});

tasks.post("/:taskId/drop", async (req, res) => {
  const t = await load(req);
  if (t.assignedTo !== req.user.id) throw new HttpError(403, "This task isn't yours");
  if (!t.selfAssigned && !manageAll(req)) throw new HttpError(403, "Ask whoever assigned this task to reassign it");
  const updated = await prisma.task.update({ where: { id: t.id }, data: { assignedTo: null, selfAssigned: false, status: "pending" }, include });
  await send(req, res, updated);
});

tasks.patch("/:taskId", async (req, res) => {
  const t = await load(req);
  const roles = await roleMap(req.workspace.id);
  const me = req.user.id;
  const isCreator = t.createdById === me;
  const isAssignee = t.assignedTo === me;
  const assigneeRole = t.assignedTo ? roles.get(t.assignedTo) : null;
  const above = assigneeRole ? rankOf(req.membership.role) > rankOf(assigneeRole) : can(req.membership.role, "tasks.create");
  const editor = manageAll(req) || isCreator;
  const body = req.body ?? {};
  const data = {};

  for (const key of ["title", "description", "dueDate", "priority", "minRole"]) {
    if (body[key] !== undefined && !editor) throw new HttpError(403, "Only the person who created this task can edit it");
  }
  if (body.title !== undefined) {
    const title = String(body.title).trim().slice(0, 200);
    if (!title) throw new HttpError(422, "Title is required");
    data.title = title;
  }
  if (body.description !== undefined) data.description = String(body.description).trim().slice(0, 5000);
  if (body.dueDate !== undefined) data.dueDate = cleanDate(body.dueDate);
  if (body.priority !== undefined && PRIORITIES.includes(body.priority)) data.priority = body.priority;
  if (body.minRole !== undefined) data.minRole = cleanMinRole(req, body.minRole);
  const minRole = data.minRole ?? t.minRole;
  const meetsFloor = rankOf(req.membership.role) >= rankOf(minRole);

  if (body.assignedTo !== undefined) {
    if (!(editor || above)) throw new HttpError(403, "Only someone ranked above can reassign this task");
    const next = body.assignedTo || null;
    if (next) assertCanAssign(req, roles, next, minRole);
    data.assignedTo = next;
    data.selfAssigned = next === me && !isCreator ? true : false;
  }

  if (body.blockedReason !== undefined) {
    if (!(meetsFloor && (isAssignee || editor || above))) throw new HttpError(403, "Only the assignee can flag this task");
    data.blockedReason = String(body.blockedReason).trim().slice(0, 2000);
  }

  if (body.status !== undefined) {
    const next = body.status === "blocked" ? "in_progress" : body.status;
    if (!COLUMNS.includes(next)) throw new HttpError(422, "Unknown column");
    if (!meetsFloor) throw new HttpError(403, minRole === "CEO" ? "Only the CEO can move this task" : `Only ${roleName(minRole)}s and above can move this task`);
    if (next === "done" || t.status === "done") {
      if (!(editor || above)) throw new HttpError(403, "Someone ranked above the assignee signs off on Done");
    } else if (!(isAssignee || editor || above)) {
      throw new HttpError(403, t.assignedTo ? "Only the assignee can move this task" : "Pick the task up first");
    }
    data.status = next;
    if (next === "done") {
      data.supportRequestedAt = null;
      data.supportRequestedById = null;
    }
  }

  let supportAsked = false;
  if (body.needsSupport !== undefined) {
    if (!(meetsFloor && (isAssignee || editor || above))) throw new HttpError(403, "Only the assignee can ask for support");
    const on = Boolean(body.needsSupport);
    supportAsked = on && !t.supportRequestedAt;
    data.supportRequestedAt = on ? t.supportRequestedAt ?? new Date() : null;
    data.supportRequestedById = on ? t.supportRequestedById ?? me : null;
  }

  const updated = await prisma.task.update({ where: { id: t.id }, data, include });
  if (data.status === "done") await audit(null, req, "task.done", { targetLabel: t.title });
  if (supportAsked) {
    await audit(null, req, "task.support", { targetLabel: t.title });
    // Mentors and above get an alert; the client filters by role.
    broadcastToWorkspace(req.workspace.id, "task.support", { taskId: t.id, title: t.title, by: { id: me, name: req.user.name || req.user.email } });
  }
  await send(req, res, updated);
});

tasks.delete("/:taskId", async (req, res) => {
  const t = await load(req);
  if (!(manageAll(req) || t.createdById === req.user.id)) throw new HttpError(403, "Only the person who created this task can delete it");
  await prisma.task.delete({ where: { id: t.id } });
  await audit(null, req, "task.deleted", { targetLabel: t.title });
  broadcastToWorkspace(req.workspace.id, "task.deleted", { id: t.id });
  res.status(204).end();
});

export default tasks;
