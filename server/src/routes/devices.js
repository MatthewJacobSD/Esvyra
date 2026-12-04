import { Router } from "express";
import { brandById, makeSerial, OS } from "@esvyra/shared/devices";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";

// Phones the team runs accounts on. Managers and above add and edit them.
export const devices = Router({ mergeParams: true });
devices.use(requireUser, requireMember());
const canEdit = requirePermission("devices.manage");

const OS_IDS = OS.map((o) => o.id);
const STATUSES = ["online", "offline", "busy"];

function dto(d) {
  return {
    id: d.id,
    name: d.name,
    os: d.platform,
    brand: d.brand,
    model: d.model,
    serial: d.serial,
    status: d.status,
    lastSeenAt: d.lastSeenAt,
    models: (d.creators ?? []).map((l) => ({ id: l.creator.id, name: l.creator.name, avatarUrl: l.creator.avatarUrl })),
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

// The AI models assigned to each phone (set from the model's automation).
const withModels = { creators: { include: { creator: { select: { id: true, name: true, avatarUrl: true } } }, orderBy: { createdAt: "asc" } } };

const text = (v, max) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

function parse(body, existing) {
  const os = body.os !== undefined ? String(body.os) : existing?.platform;
  if (!OS_IDS.includes(os)) throw new HttpError(422, "Choose Android or iOS");
  const brandId = body.brand !== undefined ? String(body.brand) : existing?.brand;
  const brand = brandById(brandId);
  if (brandId !== "other" && !brand) throw new HttpError(422, "Choose a brand");
  if (brand && brand.os !== os) throw new HttpError(422, `${brand.name} phones run ${brand.os === "ios" ? "iOS" : "Android"}`);
  const model = body.model !== undefined ? text(body.model, 80) : existing?.model;
  if (!model) throw new HttpError(422, "Choose or type a model");
  return { platform: os, brand: brandId, model };
}

async function uniqueSerial(workspaceId, brandId) {
  for (let i = 0; i < 6; i++) {
    const serial = makeSerial(brandId);
    if (!(await prisma.device.findFirst({ where: { workspaceId, serial }, select: { id: true } }))) return serial;
  }
  throw new HttpError(500, "Couldn't generate a unique serial. Try again.");
}

async function load(req) {
  if (!UUID.test(req.params.deviceId ?? "")) throw new HttpError(404, "Device not found");
  const d = await prisma.device.findFirst({ where: { id: req.params.deviceId, workspaceId: req.workspace.id } });
  if (!d) throw new HttpError(404, "Device not found");
  return d;
}

devices.get("/", async (req, res) => {
  const items = await prisma.device.findMany({
    where: { workspaceId: req.workspace.id },
    include: withModels,
    orderBy: { createdAt: "desc" },
  });
  res.json({ devices: items.map(dto) });
});

// Preview the serial the next device would get (the server still makes the real one).
devices.get("/serial", canEdit, async (req, res) => {
  res.json({ serial: await uniqueSerial(req.workspace.id, String(req.query.brand ?? "")) });
});

devices.post("/", canEdit, async (req, res) => {
  const fields = parse(req.body ?? {});
  const count = await prisma.device.count({ where: { workspaceId: req.workspace.id, brand: fields.brand, model: fields.model } });
  const name = text(req.body?.name, 80) || `${fields.model}${count ? ` #${count + 1}` : ""}`;
  const d = await prisma.device.create({
    data: { workspaceId: req.workspace.id, ...fields, name, serial: await uniqueSerial(req.workspace.id, fields.brand), status: "offline" },
  });
  await audit(null, req, "device.registered", { targetLabel: `${name} (${d.serial})` });
  res.status(201).json({ device: dto(d) });
});

devices.patch("/:deviceId", canEdit, async (req, res) => {
  const existing = await load(req);
  const body = req.body ?? {};
  const data = body.os !== undefined || body.brand !== undefined || body.model !== undefined ? parse(body, existing) : {};
  if (body.name !== undefined) {
    data.name = text(body.name, 80);
    if (!data.name) throw new HttpError(422, "Name can't be empty");
  }
  if (body.status !== undefined && STATUSES.includes(body.status)) data.status = body.status;
  if (body.regenerateSerial) data.serial = await uniqueSerial(req.workspace.id, data.brand ?? existing.brand);
  const updated = await prisma.device.update({ where: { id: existing.id }, data, include: withModels });
  res.json({ device: dto(updated) });
});

devices.post("/:deviceId/heartbeat", async (req, res) => {
  const existing = await load(req);
  const updated = await prisma.device.update({ where: { id: existing.id }, data: { status: existing.status === "busy" ? "busy" : "online", lastSeenAt: new Date() }, include: withModels });
  res.json({ device: dto(updated) });
});

devices.delete("/:deviceId", canEdit, async (req, res) => {
  const existing = await load(req);
  await prisma.device.delete({ where: { id: existing.id } });
  await audit(null, req, "device.removed", { targetLabel: `${existing.name} (${existing.serial})` });
  res.status(204).end();
});

export default devices;
