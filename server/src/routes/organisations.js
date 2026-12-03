import { Router } from "express";
import { prisma } from "../db.js";
import { requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";

function slugify(name) {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "org";
}

export const organisations = Router();
organisations.use(requireUser);

function dto(o) {
  return {
    id: o.id,
    name: o.name,
    slug: o.slug,
    parentId: o.parentId,
    parent: o.parent?.name ?? null,
    ownerId: o.ownerId,
    isRoot: o.isRoot,
    members: o.members?.map((m) => ({ id: m.id, userId: m.userId, name: m.user?.name || m.user?.email, role: m.role })) ?? [],
    children: o.children?.map((c) => ({ id: c.id, name: c.name, slug: c.slug })) ?? [],
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

const include = { parent: true, children: true, members: { include: { user: true } } };

organisations.get("/", async (req, res) => {
  const items = await prisma.organisation.findMany({
    where: { members: { some: { userId: req.user.id } } },
    include,
    orderBy: { createdAt: "desc" },
  });
  // Also include owned orgs without membership (safety).
  res.json({ organisations: items.map(dto) });
});

organisations.post("/", async (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 200);
  if (!name) throw new HttpError(422, "Name is required");
  const parentId = req.body?.parentId || null;
  if (parentId) {
    const parent = await prisma.organisation.findUnique({ where: { id: parentId } });
    if (!parent) throw new HttpError(404, "Parent organisation not found");
  }
  const base = slugify(name);
  let slug = base;
  let i = 2;
  while (await prisma.organisation.findUnique({ where: { slug } })) slug = `${base}-${i++}`;
  const o = await prisma.organisation.create({
    data: {
      name,
      slug,
      parentId,
      ownerId: req.user.id,
      isRoot: !parentId,
      members: { create: { userId: req.user.id, role: "owner" } },
    },
    include,
  });
  res.status(201).json({ organisation: dto(o) });
});

organisations.get("/:id", async (req, res) => {
  const o = await prisma.organisation.findFirst({ where: { id: req.params.id, members: { some: { userId: req.user.id } } }, include });
  if (!o) throw new HttpError(404, "Organisation not found");
  res.json({ organisation: dto(o) });
});

organisations.patch("/:id", async (req, res) => {
  const existing = await prisma.organisation.findFirst({ where: { id: req.params.id, members: { some: { userId: req.user.id, role: { in: ["owner", "admin"] } } } } });
  if (!existing) throw new HttpError(404, "Organisation not found");
  const data = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 200);
    if (!name) throw new HttpError(422, "Name is required");
    data.name = name;
  }
  if (req.body?.parentId !== undefined) data.parentId = req.body.parentId || null;
  const updated = await prisma.organisation.update({ where: { id: existing.id }, data, include });
  res.json({ organisation: dto(updated) });
});

organisations.delete("/:id", async (req, res) => {
  const existing = await prisma.organisation.findFirst({ where: { id: req.params.id, ownerId: req.user.id } });
  if (!existing) throw new HttpError(404, "Organisation not found");
  await prisma.organisation.delete({ where: { id: existing.id } });
  res.status(204).end();
});

organisations.post("/:id/members", async (req, res) => {
  const org = await prisma.organisation.findFirst({ where: { id: req.params.id, members: { some: { userId: req.user.id, role: { in: ["owner", "admin"] } } } } });
  if (!org) throw new HttpError(404, "Organisation not found");
  const userId = req.body?.userId;
  if (!userId) throw new HttpError(422, "userId is required");
  const m = await prisma.organisationMember.create({ data: { orgId: org.id, userId, role: req.body?.role ?? "member" }, include: { user: true } });
  res.status(201).json({ member: { id: m.id, userId: m.userId, name: m.user?.name || m.user?.email, role: m.role } });
});

export default organisations;