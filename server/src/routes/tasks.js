import { Router } from "express";
import { prisma } from "../db.js";
import { requireMember, requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit } from "../lib/permissions.js";

export const tasks = Router({ mergeParams: true });
tasks.use(requireUser, requireMember());

const canEdit = requireMember("OWNER", "ADMIN", "MANAGER", "MENTOR");

function dto(t) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    blockedReason: t.blockedReason,
    campaignId: t.campaignId,
    campaign: t.campaign?.name ?? null,
    assignedTo: t.assignee ? { id: t.assignee.id, name: t.assignee.name || t.assignee.email } : null,
    dueDate: t.dueDate,
    priority: t.priority,
    status: t.status,
    createdBy: t.createdBy?.name || t.createdBy?.email || null,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

tasks.get("/", async (req, res) => {
  const items = await prisma.task.findMany({
    where: { workspaceId: req.workspace.id },
    include: { campaign: true, assignee: true, createdBy: true },
    orderBy: { createdAt: "desc" },
  });
  res.json({ tasks: items.map(dto) });
});

tasks.post("/", canEdit, async (req, res) => {
  const title = String(req.body?.title ?? "").trim().slice(0, 200);
  if (!title) throw new HttpError(422, "Title is required");
  const t = await prisma.task.create({
    data: {
      workspaceId: req.workspace.id,
      title,
      description: String(req.body?.description ?? "").trim().slice(0, 5000),
      blockedReason: String(req.body?.blockedReason ?? "").trim().slice(0, 2000),
      campaignId: req.body?.campaignId || null,
      assignedTo: req.body?.assignedTo || null,
      dueDate: req.body?.dueDate ? new Date(req.body.dueDate) : null,
      priority: ["low", "medium", "high"].includes(req.body?.priority) ? req.body.priority : "medium",
      status: ["pending", "in_progress", "blocked", "done"].includes(req.body?.status) ? req.body.status : "pending",
      createdById: req.user.id,
    },
    include: { campaign: true, assignee: true, createdBy: true },
  });
  await audit(null, req, "task.created", { targetLabel: title });
  res.status(201).json({ task: dto(t) });
});

tasks.patch("/:taskId", canEdit, async (req, res) => {
  const existing = await prisma.task.findFirst({ where: { id: req.params.taskId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Task not found");
  const data = {};
  if (req.body?.title !== undefined) {
    const title = String(req.body.title).trim().slice(0, 200);
    if (!title) throw new HttpError(422, "Title is required");
    data.title = title;
  }
  if (req.body?.description !== undefined) data.description = String(req.body.description).trim().slice(0, 5000);
  if (req.body?.blockedReason !== undefined) data.blockedReason = String(req.body.blockedReason).trim().slice(0, 2000);
  if (req.body?.campaignId !== undefined) data.campaignId = req.body.campaignId || null;
  if (req.body?.assignedTo !== undefined) data.assignedTo = req.body.assignedTo || null;
  if (req.body?.dueDate !== undefined) data.dueDate = req.body.dueDate ? new Date(req.body.dueDate) : null;
  if (req.body?.priority !== undefined && ["low", "medium", "high"].includes(req.body.priority)) data.priority = req.body.priority;
  if (req.body?.status !== undefined && ["pending", "in_progress", "blocked", "done"].includes(req.body.status)) data.status = req.body.status;
  const updated = await prisma.task.update({ where: { id: existing.id }, data, include: { campaign: true, assignee: true, createdBy: true } });
  res.json({ task: dto(updated) });
});

tasks.delete("/:taskId", canEdit, async (req, res) => {
  const existing = await prisma.task.findFirst({ where: { id: req.params.taskId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Task not found");
  await prisma.task.delete({ where: { id: existing.id } });
  await audit(null, req, "task.deleted", { targetLabel: existing.title });
  res.status(204).end();
});

export default tasks;