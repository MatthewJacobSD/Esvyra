import { Router } from "express";
import { CREATOR_STATUSES } from "@esvyra/shared/creators";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { normalizeSettings } from "@esvyra/shared/modelAutomation";
import { PUBLISHERS } from "../scheduler/publishers/index.js";
import { creatorInclude, describe, runAutomation, syncDeviceStatus } from "../scheduler/automations.js";

// Creators are AI models: the personas the team produces content for.
// Everyone can see them; Managers and above add and edit them.
export const creators = Router({ mergeParams: true });
creators.use(requireUser, requireMember());
const canEdit = requirePermission("creators.manage");

const STATUS_IDS = CREATOR_STATUSES.map((s) => s.id);
const text = (v, max) => String(v ?? "").trim().slice(0, max);

function dto(c, automation) {
  return {
    ...(automation ? { automation } : {}),
    id: c.id,
    name: c.name,
    platform: c.platform,
    handle: c.handle,
    persona: c.persona,
    niche: c.niche,
    generator: c.generator,
    avatarUrl: c.avatarUrl,
    status: c.status === "archived" ? "paused" : c.status,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

// Avatars are uploaded to Supabase Storage by the browser; only accept https URLs.
function avatar(v) {
  const s = text(v, 600);
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:") throw new Error();
    return u.toString();
  } catch {
    throw new HttpError(422, "Avatar must be an https link");
  }
}

function fields(body, partial) {
  const out = {};
  const set = (k, max, required) => {
    if (body[k] === undefined) {
      if (required && !partial) throw new HttpError(422, `${k[0].toUpperCase()}${k.slice(1)} is required`);
      return;
    }
    out[k] = text(body[k], max);
    if (required && !out[k]) throw new HttpError(422, `${k[0].toUpperCase()}${k.slice(1)} is required`);
  };
  set("name", 80, true);
  set("platform", 40, true);
  set("handle", 80, false);
  set("persona", 2000, false);
  set("niche", 60, false);
  set("generator", 60, false);
  if (out.handle) out.handle = out.handle.replace(/^@+/, "");
  if (body.avatarUrl !== undefined) out.avatarUrl = avatar(body.avatarUrl);
  if (body.status !== undefined) {
    if (!STATUS_IDS.includes(body.status)) throw new HttpError(422, "Unknown status");
    out.status = body.status;
  }
  return out;
}

async function load(req) {
  if (!UUID.test(req.params.creatorId ?? "")) throw new HttpError(404, "Model not found");
  const c = await prisma.creator.findFirst({ where: { id: req.params.creatorId, workspaceId: req.workspace.id } });
  if (!c) throw new HttpError(404, "Model not found");
  return c;
}

creators.get("/", async (req, res) => {
  const items = await prisma.creator.findMany({ where: { workspaceId: req.workspace.id }, include: creatorInclude, orderBy: [{ status: "asc" }, { name: "asc" }] });
  res.json({ creators: await Promise.all(items.map(async (c) => dto(c, await describe(c)))) });
});

// What a model can be linked to: the workspace's scheduler brands and phones.
creators.get("/automation-options", async (req, res) => {
  const [brands, devices] = await Promise.all([
    prisma.socialBrand.findMany({ where: { workspaceId: req.workspace.id }, include: { automation: { include: { creator: { select: { id: true, name: true } } } } }, orderBy: { createdAt: "asc" } }),
    prisma.device.findMany({ where: { workspaceId: req.workspace.id }, orderBy: { createdAt: "desc" } }),
  ]);
  res.json({
    brands: brands.map((b) => ({
      id: b.id,
      name: b.name,
      publisher: b.publisher,
      publisherLabel: PUBLISHERS[b.publisher]?.label,
      networks: b.networks,
      paused: b.paused,
      linkedTo: b.automation?.creator ?? null,
    })),
    devices: devices.map((d) => ({ id: d.id, name: d.name, os: d.platform, brand: d.brand, model: d.model, serial: d.serial, status: d.status })),
  });
});

async function loadFull(req) {
  const c = await load(req);
  return prisma.creator.findUnique({ where: { id: c.id }, include: creatorInclude });
}

creators.get("/:creatorId/automation", async (req, res) => {
  res.json({ automation: await describe(await loadFull(req)) });
});

// Link the model to a brand and phones, set each section, turn it on or off.
creators.put("/:creatorId/automation", canEdit, async (req, res) => {
  const c = await load(req);
  const body = req.body ?? {};
  const { settings, errors } = normalizeSettings(body.settings);
  if (errors.length) throw new HttpError(422, errors.join(" "));
  if (body.enabled !== undefined && typeof body.enabled !== "boolean") throw new HttpError(422, "enabled must be true or false");

  let brandId = null;
  if (body.brandId) {
    if (!UUID.test(String(body.brandId))) throw new HttpError(422, "Unknown brand");
    const brand = await prisma.socialBrand.findFirst({ where: { id: body.brandId, workspaceId: req.workspace.id }, include: { automation: { include: { creator: true } } } });
    if (!brand) throw new HttpError(422, "Unknown brand");
    if (brand.automation && brand.automation.creatorId !== c.id) throw new HttpError(409, `${brand.name} is already linked to ${brand.automation.creator.name}`);
    brandId = brand.id;
  }

  const ids = Array.isArray(body.deviceIds) ? [...new Set(body.deviceIds.map(String))] : [];
  if (ids.length > 100 || ids.some((id) => !UUID.test(id))) throw new HttpError(422, "Unknown phone");
  const found = ids.length ? await prisma.device.count({ where: { workspaceId: req.workspace.id, id: { in: ids } } }) : 0;
  if (found !== ids.length) throw new HttpError(422, "Unknown phone");

  const enabled = Boolean(body.enabled) && Boolean(brandId);
  await prisma.$transaction([
    prisma.creatorAutomation.upsert({
      where: { creatorId: c.id },
      create: { creatorId: c.id, brandId, enabled, settings },
      update: { brandId, enabled, settings },
    }),
    prisma.creatorDevice.deleteMany({ where: { creatorId: c.id, deviceId: { notIn: ids } } }),
    prisma.creatorDevice.createMany({ data: ids.map((deviceId) => ({ creatorId: c.id, deviceId })), skipDuplicates: true }),
  ]);
  await syncDeviceStatus(req.workspace.id);
  await audit(null, req, enabled ? "creator.automation.on" : "creator.automation.saved", { targetLabel: c.name });
  res.json({ automation: await describe(await loadFull(req)) });
});

creators.post("/:creatorId/automation/run", requirePermission("scheduler.publish"), async (req, res) => {
  const c = await load(req);
  const result = await runAutomation(c.id);
  if (!result) throw new HttpError(409, "Set up this model's automation first");
  res.json({ result, automation: await describe(await loadFull(req)) });
});

creators.post("/", canEdit, async (req, res) => {
  const data = fields(req.body ?? {}, false);
  const c = await prisma.creator.create({ data: { workspaceId: req.workspace.id, status: "draft", ...data }, include: creatorInclude });
  await audit(null, req, "creator.created", { targetLabel: c.name });
  res.status(201).json({ creator: dto(c, await describe(c)) });
});

creators.patch("/:creatorId", canEdit, async (req, res) => {
  const existing = await load(req);
  await prisma.creator.update({ where: { id: existing.id }, data: fields(req.body ?? {}, true) });
  await syncDeviceStatus(req.workspace.id);
  const full = await loadFull(req);
  res.json({ creator: dto(full, await describe(full)) });
});

creators.delete("/:creatorId", canEdit, async (req, res) => {
  const existing = await load(req);
  await prisma.creator.delete({ where: { id: existing.id } });
  await syncDeviceStatus(req.workspace.id);
  await audit(null, req, "creator.deleted", { targetLabel: existing.name });
  res.status(204).end();
});

export default creators;
