import { Router } from "express";
import { prisma } from "../db.js";
import { requireMember, requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit } from "../lib/permissions.js";

export const creators = Router({ mergeParams: true });
creators.use(requireUser, requireMember());

const canEdit = requireMember("OWNER", "ADMIN", "MANAGER", "MENTOR");

function dto(c) {
  return {
    id: c.id,
    name: c.name,
    platform: c.platform,
    handle: c.handle,
    email: c.email,
    revenueShare: c.revenueShare,
    status: c.status,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

creators.get("/", async (req, res) => {
  const items = await prisma.creator.findMany({ where: { workspaceId: req.workspace.id }, orderBy: { createdAt: "desc" } });
  res.json({ creators: items.map(dto) });
});

creators.post("/", canEdit, async (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 200);
  const platform = String(req.body?.platform ?? "").trim().slice(0, 50);
  const handle = String(req.body?.handle ?? "").trim().slice(0, 200);
  if (!name || !platform || !handle) throw new HttpError(422, "Name, platform and handle are required");
  const c = await prisma.creator.create({
    data: {
      workspaceId: req.workspace.id,
      name,
      platform,
      handle,
      email: String(req.body?.email ?? "").trim().slice(0, 200),
      revenueShare: Number(req.body?.revenueShare ?? 0.7) || 0.7,
      status: ["active", "paused", "archived"].includes(req.body?.status) ? req.body.status : "active",
    },
  });
  await audit(null, req, "creator.created", { targetLabel: name });
  res.status(201).json({ creator: dto(c) });
});

creators.patch("/:creatorId", canEdit, async (req, res) => {
  const existing = await prisma.creator.findFirst({ where: { id: req.params.creatorId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Creator not found");
  const data = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 200);
    if (!name) throw new HttpError(422, "Name is required");
    data.name = name;
  }
  if (req.body?.platform !== undefined) data.platform = String(req.body.platform).trim().slice(0, 50);
  if (req.body?.handle !== undefined) data.handle = String(req.body.handle).trim().slice(0, 200);
  if (req.body?.email !== undefined) data.email = String(req.body.email).trim().slice(0, 200);
  if (req.body?.revenueShare !== undefined) data.revenueShare = Number(req.body.revenueShare) || existing.revenueShare;
  if (req.body?.status !== undefined && ["active", "paused", "archived"].includes(req.body.status)) data.status = req.body.status;
  const updated = await prisma.creator.update({ where: { id: existing.id }, data });
  res.json({ creator: dto(updated) });
});

creators.delete("/:creatorId", canEdit, async (req, res) => {
  const existing = await prisma.creator.findFirst({ where: { id: req.params.creatorId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Creator not found");
  await prisma.creator.delete({ where: { id: existing.id } });
  await audit(null, req, "creator.deleted", { targetLabel: existing.name });
  res.status(204).end();
});

export default creators;