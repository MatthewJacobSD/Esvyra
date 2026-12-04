import { randomInt } from "node:crypto";
import { Router } from "express";
import { brandById, DEVICE_KINDS, deviceState, makePairingCode, makeSerial, OS, PAIRING_TTL_MINUTES } from "@esvyra/shared/devices";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { bearerToken, hashPairingCode, newAgentToken, parseAgentReport, sha256, tooManyAttempts } from "../lib/deviceAgent.js";

// Phones the team runs accounts on. Managers and above add and edit them.
export const devices = Router({ mergeParams: true });
devices.use(requireUser, requireMember());
const canEdit = requirePermission("devices.manage");

const OS_IDS = OS.map((o) => o.id);
const KIND_IDS = DEVICE_KINDS.map((k) => k.id);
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
    // profile (never paired), online, busy or offline. Use this for display.
    state: deviceState(d),
    kind: d.kind,
    paired: Boolean(d.pairedAt),
    pairedAt: d.pairedAt,
    pairingPending: Boolean(d.pairingCodeHash && d.pairingExpiresAt > new Date()),
    osVersion: d.osVersion,
    screen: d.screenWidth && d.screenHeight ? { width: d.screenWidth, height: d.screenHeight } : null,
    agentVersion: d.agentVersion,
    capabilities: d.capabilities ?? {},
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

function parseKind(body) {
  if (body.kind === undefined) return {};
  if (!KIND_IDS.includes(body.kind)) throw new HttpError(422, "Choose physical or virtual");
  return { kind: body.kind };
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
  const fields = { ...parse(req.body ?? {}), ...parseKind(req.body ?? {}) };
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
  Object.assign(data, parseKind(body));
  if (body.name !== undefined) {
    data.name = text(body.name, 80);
    if (!data.name) throw new HttpError(422, "Name can't be empty");
  }
  if (body.status !== undefined && STATUSES.includes(body.status)) {
    // A paired device reports online/offline itself; only "in use" can be set by hand.
    if (existing.pairedAt && !["busy", "online"].includes(body.status)) throw new HttpError(409, "This device reports online and offline through its agent.");
    data.status = body.status;
  }
  if (body.regenerateSerial) data.serial = await uniqueSerial(req.workspace.id, data.brand ?? existing.brand);
  const updated = await prisma.device.update({ where: { id: existing.id }, data, include: withModels });
  res.json({ device: dto(updated) });
});

// One-time code an agent on the device exchanges for its own token. Starting a
// new pairing doesn't revoke the current agent until the new one pairs.
devices.post("/:deviceId/pairing", canEdit, async (req, res) => {
  const existing = await load(req);
  const code = makePairingCode(() => randomInt(0, 2 ** 30) / 2 ** 30);
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MINUTES * 60_000);
  await prisma.device.update({ where: { id: existing.id }, data: { pairingCodeHash: hashPairingCode(code), pairingExpiresAt: expiresAt } });
  await audit(null, req, "device.pairing_started", { targetLabel: `${existing.name} (${existing.serial})` });
  res.json({ code, expiresAt });
});

// Revokes the agent token. The device goes back to being a profile.
devices.post("/:deviceId/unpair", canEdit, async (req, res) => {
  const existing = await load(req);
  const updated = await prisma.device.update({
    where: { id: existing.id },
    data: { agentTokenHash: null, pairingCodeHash: null, pairingExpiresAt: null, pairedAt: null, status: "offline" },
    include: withModels,
  });
  await audit(null, req, "device.unpaired", { targetLabel: `${existing.name} (${existing.serial})` });
  res.json({ device: dto(updated) });
});

devices.delete("/:deviceId", canEdit, async (req, res) => {
  const existing = await load(req);
  await prisma.device.delete({ where: { id: existing.id } });
  await audit(null, req, "device.removed", { targetLabel: `${existing.name} (${existing.serial})` });
  res.status(204).end();
});

// ---------- /api/agent: called by the agent running on a device ----------

export const agent = Router();

// Exchange a pairing code for this device's token. The token is shown once.
agent.post("/pair", async (req, res) => {
  if (tooManyAttempts(`pair:${req.ip}`)) throw new HttpError(429, "Too many attempts. Wait a minute and try again.");
  const code = String(req.body?.code ?? "");
  const d = await prisma.device.findUnique({ where: { pairingCodeHash: hashPairingCode(code) } });
  if (!d || !d.pairingExpiresAt || d.pairingExpiresAt <= new Date()) throw new HttpError(404, "That pairing code is wrong or has expired. Make a new one in Esvyra.");
  const { token, hash } = newAgentToken();
  const now = new Date();
  // Claim the code atomically so it can only be used once.
  const claimed = await prisma.device.updateMany({
    where: { id: d.id, pairingCodeHash: d.pairingCodeHash },
    data: { ...parseAgentReport(req.body), agentTokenHash: hash, pairingCodeHash: null, pairingExpiresAt: null, pairedAt: now, lastSeenAt: now, status: d.status === "busy" ? "busy" : "online" },
  });
  if (!claimed.count) throw new HttpError(409, "That pairing code was just used. Make a new one in Esvyra.");
  await prisma.auditEvent.create({ data: { workspaceId: d.workspaceId, action: "device.paired", targetLabel: `${d.name} (${d.serial})` } });
  res.status(201).json({ deviceId: d.id, name: d.name, serial: d.serial, token, heartbeatSeconds: 60 });
});

async function requireAgent(req, _res, next) {
  const token = bearerToken(req);
  if (!token) return next(new HttpError(401, "Device token required"));
  const d = await prisma.device.findUnique({ where: { agentTokenHash: sha256(token) } });
  if (!d) return next(new HttpError(401, "This device isn't paired. Pair it again in Esvyra."));
  req.device = d;
  next();
}

// Send every minute. Updates what the agent reports and marks the device online.
agent.post("/heartbeat", requireAgent, async (req, res) => {
  const d = req.device;
  const updated = await prisma.device.update({
    where: { id: d.id },
    data: { ...parseAgentReport(req.body), lastSeenAt: new Date(), status: d.status === "busy" ? "busy" : "online" },
  });
  res.json({ deviceId: updated.id, name: updated.name, status: updated.status });
});

// Paired devices that stop sending heartbeats go offline. Called by the scheduler worker.
export async function markStaleDevicesOffline(now = new Date(), staleMs = 3 * 60_000) {
  const { count } = await prisma.device.updateMany({
    where: { pairedAt: { not: null }, status: { in: ["online", "busy"] }, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(now.getTime() - staleMs) } }] },
    data: { status: "offline" },
  });
  if (count) console.info(`[devices] ${count} paired device(s) went offline`);
  return count;
}

export default devices;
