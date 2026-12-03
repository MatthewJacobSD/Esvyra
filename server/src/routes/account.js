import { randomBytes } from "node:crypto";
import { Router } from "express";
import { getPlan } from "@esvyra/shared/plans";
import { prisma } from "../db.js";
import { requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { syncStripeSeats } from "../lib/seats.js";

export const account = Router();
account.use(requireUser);

function toWorkspaceDto(workspace, role) {
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    role,
    plan: workspace.plan,
    planDetails: getPlan(workspace.plan),
    subscriptionStatus: workspace.subscriptionStatus,
    billingInterval: workspace.billingInterval,
    trialEndsAt: workspace.trialEndsAt,
    currentPeriodEnd: workspace.currentPeriodEnd,
    cancelAtPeriodEnd: workspace.cancelAtPeriodEnd,
    hasBillingAccount: Boolean(workspace.stripeCustomerId),
  };
}

// Turns open invites for this person's email into memberships.
async function acceptInvites(user) {
  const invites = await prisma.invite.findMany({
    where: { email: { equals: user.email, mode: "insensitive" } },
  });
  for (const invite of invites) {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.invite.deleteMany({ where: { id: invite.id } });
      if (!claimed.count) return; // another request got there first
      await tx.membership.upsert({
        where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: user.id } },
        update: {},
        create: { workspaceId: invite.workspaceId, userId: user.id, role: invite.role },
      });
      await tx.auditEvent.create({
        data: {
          workspaceId: invite.workspaceId,
          actorId: user.id,
          action: "invite.accepted",
          targetUserId: user.id,
          targetLabel: user.name || user.email,
          detail: { role: invite.role },
        },
      });
    });
    await syncStripeSeats(invite.workspaceId);
  }
}

account.get("/me", async (req, res) => {
  await acceptInvites(req.user);
  const memberships = await prisma.membership.findMany({
    where: { userId: req.user.id },
    include: { workspace: true },
    orderBy: { createdAt: "asc" },
  });
  res.json({
    user: { id: req.user.id, email: req.user.email, name: req.user.name },
    workspaces: memberships.map((m) => toWorkspaceDto(m.workspace, m.role)),
  });
});

account.patch("/me", async (req, res) => {
  const raw = req.body?.name;
  if (typeof raw !== "string") throw new HttpError(422, "Name is required");
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) {
    throw new HttpError(422, "Name must be 1 to 80 characters");
  }
  const user = await prisma.user.update({ where: { id: req.user.id }, data: { name } });
  res.json({ user: { id: user.id, email: user.email, name: user.name } });
});

function slugify(name) {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${base || "workspace"}-${randomBytes(3).toString("hex")}`;
}

account.post("/workspaces", async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (name.length < 2 || name.length > 80) {
    throw new HttpError(422, "Workspace name must be 2 to 80 characters");
  }
  const workspace = await prisma.workspace.create({
    data: {
      name,
      slug: slugify(name),
      members: { create: { userId: req.user.id, role: "CEO" } },
    },
  });
  res.status(201).json({ workspace: toWorkspaceDto(workspace, "CEO") });
});
