import { Router } from "express";
import { prisma } from "../db.js";
import { requireMember, requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit } from "../lib/permissions.js";

export const payouts = Router({ mergeParams: true });
payouts.use(requireUser, requireMember());

const canEdit = requireMember("OWNER", "ADMIN", "MANAGER");

function dto(p) {
  return {
    id: p.id,
    creatorId: p.creatorId,
    creator: p.creator?.name ?? null,
    amount: p.amount,
    currency: p.currency,
    description: p.description,
    status: p.status,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

payouts.get("/", async (req, res) => {
  const items = await prisma.payout.findMany({ where: { workspaceId: req.workspace.id }, include: { creator: true }, orderBy: { createdAt: "desc" } });
  res.json({ payouts: items.map(dto) });
});

payouts.post("/", canEdit, async (req, res) => {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(422, "Amount must be greater than zero");
  const p = await prisma.payout.create({
    data: {
      workspaceId: req.workspace.id,
      creatorId: req.body?.creatorId || null,
      amount,
      currency: String(req.body?.currency ?? "usd").trim().slice(0, 10),
      description: String(req.body?.description ?? "").trim().slice(0, 500),
      status: ["pending", "paid", "cancelled"].includes(req.body?.status) ? req.body.status : "pending",
    },
    include: { creator: true },
  });
  await audit(null, req, "payout.created", { targetLabel: `${amount} ${p.currency}` });
  res.status(201).json({ payout: dto(p) });
});

payouts.patch("/:payoutId", canEdit, async (req, res) => {
  const existing = await prisma.payout.findFirst({ where: { id: req.params.payoutId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Payout not found");
  const data = {};
  if (req.body?.status !== undefined && ["pending", "paid", "cancelled"].includes(req.body.status)) data.status = req.body.status;
  if (req.body?.description !== undefined) data.description = String(req.body.description).trim().slice(0, 500);
  const updated = await prisma.payout.update({ where: { id: existing.id }, data, include: { creator: true } });
  res.json({ payout: dto(updated) });
});

payouts.delete("/:payoutId", canEdit, async (req, res) => {
  const existing = await prisma.payout.findFirst({ where: { id: req.params.payoutId, workspaceId: req.workspace.id } });
  if (!existing) throw new HttpError(404, "Payout not found");
  await prisma.payout.delete({ where: { id: existing.id } });
  res.status(204).end();
});

export default payouts;