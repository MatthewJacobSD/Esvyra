import { Router } from "express";
import { prisma } from "../db.js";
import { requireMember, requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";

export const campaigns = Router({ mergeParams: true });
campaigns.use(requireUser, requireMember());

const canEdit = requireMember("OWNER", "ADMIN", "MANAGER", "MENTOR");

function dto(c) {
  return {
    id: c.id,
    name: c.name,
    brief: c.brief,
    clientName: c.clientName,
    budget: c.budget,
    startDate: c.startDate,
    endDate: c.endDate,
    status: c.status,
    createdBy: c.createdBy?.name || c.createdBy?.email || null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    submissions: c._count?.submissions ?? c.submissions?.length ?? 0,
  };
}

campaigns.get("/", async (req, res) => {
  const items = await prisma.campaign.findMany({
    where: { workspaceId: req.workspace.id },
    include: { createdBy: true, _count: { select: { submissions: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json({ campaigns: items.map(dto) });
});

campaigns.post("/", canEdit, async (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 200);
  if (!name) throw new HttpError(422, "Name is required");
  const c = await prisma.campaign.create({
    data: {
      workspaceId: req.workspace.id,
      name,
      brief: String(req.body?.brief ?? "").trim().slice(0, 5000),
      clientName: String(req.body?.clientName ?? "").trim().slice(0, 200),
      budget: Number(req.body?.budget ?? 0) || 0,
      startDate: req.body?.startDate ? new Date(req.body.startDate) : null,
      endDate: req.body?.endDate ? new Date(req.body.endDate) : null,
      status: ["DRAFT", "ACTIVE", "COMPLETED", "ARCHIVED"].includes(req.body?.status) ? req.body.status : "DRAFT",
      createdById: req.user.id,
    },
    include: { createdBy: true, _count: { select: { submissions: true } } },
  });
  await audit(null, req, "campaign.created", { targetLabel: name });
  res.status(201).json({ campaign: dto(c) });
});

campaigns.get("/:campaignId", async (req, res) => {
  const c = await prisma.campaign.findFirst({
    where: { id: req.params.campaignId, workspaceId: req.workspace.id },
    include: { createdBy: true, _count: { select: { submissions: true } } },
  });
  if (!c) throw new HttpError(404, "Campaign not found");
  res.json({ campaign: dto(c) });
});

campaigns.patch("/:campaignId", canEdit, async (req, res) => {
  const existing = await prisma.campaign.findFirst({ where: { id: req.params.campaignId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Campaign not found");
  const data = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 200);
    if (!name) throw new HttpError(422, "Name is required");
    data.name = name;
  }
  if (req.body?.brief !== undefined) data.brief = String(req.body.brief).trim().slice(0, 5000);
  if (req.body?.clientName !== undefined) data.clientName = String(req.body.clientName).trim().slice(0, 200);
  if (req.body?.budget !== undefined) data.budget = Number(req.body.budget) || 0;
  if (req.body?.startDate !== undefined) data.startDate = req.body.startDate ? new Date(req.body.startDate) : null;
  if (req.body?.endDate !== undefined) data.endDate = req.body.endDate ? new Date(req.body.endDate) : null;
  if (req.body?.status !== undefined && ["DRAFT", "ACTIVE", "COMPLETED", "ARCHIVED"].includes(req.body.status)) data.status = req.body.status;
  const updated = await prisma.campaign.update({ where: { id: existing.id }, data, include: { createdBy: true, _count: { select: { submissions: true } } } });
  res.json({ campaign: dto(updated) });
});

campaigns.delete("/:campaignId", canEdit, async (req, res) => {
  const existing = await prisma.campaign.findFirst({ where: { id: req.params.campaignId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Campaign not found");
  await prisma.campaign.delete({ where: { id: existing.id } });
  await audit(null, req, "campaign.deleted", { targetLabel: existing.name });
  res.status(204).end();
});

export default campaigns;