import { Router } from "express";
import { CREATOR_STATUSES } from "@esvyra/shared/creators";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";

// Creators are AI models: the personas the team produces content for.
// Everyone can see them; Managers and above add and edit them.
export const creators = Router({ mergeParams: true });
creators.use(requireUser, requireMember());
const canEdit = requirePermission("creators.manage");

const STATUS_IDS = CREATOR_STATUSES.map((s) => s.id);
const text = (v, max) => String(v ?? "").trim().slice(0, max);

function dto(c) {
  return {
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
  const items = await prisma.creator.findMany({ where: { workspaceId: req.workspace.id }, orderBy: [{ status: "asc" }, { name: "asc" }] });
  res.json({ creators: items.map(dto) });
});

creators.post("/", canEdit, async (req, res) => {
  const data = fields(req.body ?? {}, false);
  const c = await prisma.creator.create({ data: { workspaceId: req.workspace.id, status: "draft", ...data } });
  await audit(null, req, "creator.created", { targetLabel: c.name });
  res.status(201).json({ creator: dto(c) });
});

creators.patch("/:creatorId", canEdit, async (req, res) => {
  const existing = await load(req);
  const updated = await prisma.creator.update({ where: { id: existing.id }, data: fields(req.body ?? {}, true) });
  res.json({ creator: dto(updated) });
});

creators.delete("/:creatorId", canEdit, async (req, res) => {
  const existing = await load(req);
  await prisma.creator.delete({ where: { id: existing.id } });
  await audit(null, req, "creator.deleted", { targetLabel: existing.name });
  res.status(204).end();
});

export default creators;
