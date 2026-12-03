import { Router } from "express";
import { prisma } from "../db.js";
import { requireMember, requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit } from "../lib/permissions.js";

export const devices = Router({ mergeParams: true });
devices.use(requireUser, requireMember());

const canEdit = requireMember("OWNER", "ADMIN", "MANAGER");

function dto(d) {
  return {
    id: d.id,
    name: d.name,
    platform: d.platform,
    serial: d.serial,
    status: d.status,
    lastSeenAt: d.lastSeenAt,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

devices.get("/", async (req, res) => {
  const items = await prisma.device.findMany({ where: { workspaceId: req.workspace.id }, orderBy: { createdAt: "desc" } });
  res.json({ devices: items.map(dto) });
});

devices.post("/", canEdit, async (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 200);
  const platform = String(req.body?.platform ?? "").trim().slice(0, 50);
  if (!name || !platform) throw new HttpError(422, "Name and platform are required");
  const d = await prisma.device.create({
    data: {
      workspaceId: req.workspace.id,
      name,
      platform,
      serial: String(req.body?.serial ?? "").trim().slice(0, 200),
      status: "offline",
    },
  });
  await audit(null, req, "device.registered", { targetLabel: name });
  res.status(201).json({ device: dto(d) });
});

devices.patch("/:deviceId", canEdit, async (req, res) => {
  const existing = await prisma.device.findFirst({ where: { id: req.params.deviceId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Device not found");
  const data = {};
  if (req.body?.name !== undefined) data.name = String(req.body.name).trim().slice(0, 200);
  if (req.body?.platform !== undefined) data.platform = String(req.body.platform).trim().slice(0, 50);
  if (req.body?.serial !== undefined) data.serial = String(req.body.serial).trim().slice(0, 200);
  if (req.body?.status !== undefined && ["online", "offline", "busy"].includes(req.body.status)) data.status = req.body.status;
  const updated = await prisma.device.update({ where: { id: existing.id }, data });
  res.json({ device: dto(updated) });
});

devices.post("/:deviceId/heartbeat", async (req, res) => {
  const existing = await prisma.device.findFirst({ where: { id: req.params.deviceId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Device not found");
  const updated = await prisma.device.update({ where: { id: existing.id }, data: { status: "online", lastSeenAt: new Date() } });
  res.json({ device: dto(updated) });
});

devices.delete("/:deviceId", canEdit, async (req, res) => {
  const existing = await prisma.device.findFirst({ where: { id: req.params.deviceId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Device not found");
  await prisma.device.delete({ where: { id: existing.id } });
  res.status(204).end();
});

export default devices;