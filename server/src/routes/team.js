import { Router } from "express";
import { canGrantRole, canManageRole, can, ROLE_IDS, roleName } from "@esvyra/shared/roles";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { assertSeatAvailable, syncStripeSeats } from "../lib/seats.js";
import { refreshMembership } from "../realtime.js";
import { driveFor, renameTeamFolder } from "../lib/drive.js";

// Team management for one workspace: members, roles, invites, audit log.
export const team = Router({ mergeParams: true });
team.use(requireUser, requireMember());

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const label = (user) => user?.name || user?.email || "Someone";

function memberDto(m) {
  return {
    userId: m.userId,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
    joinedAt: m.createdAt,
  };
}

function parseRole(value) {
  const role = String(value ?? "").toUpperCase();
  if (!ROLE_IDS.includes(role)) throw new HttpError(422, "Unknown role");
  return role;
}

async function findMember(workspaceId, userId) {
  if (!UUID.test(userId ?? "")) throw new HttpError(404, "Member not found");
  const m = await prisma.membership.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    include: { user: true },
  });
  if (!m) throw new HttpError(404, "Member not found");
  return m;
}

// Everyone in the workspace can see who's on the team.
team.get("/members", async (req, res) => {
  const members = await prisma.membership.findMany({
    where: { workspaceId: req.workspace.id },
    include: { user: true },
    orderBy: { createdAt: "asc" },
  });
  const invites = can(req.membership.role, "members.invite")
    ? await prisma.invite.findMany({
        where: { workspaceId: req.workspace.id },
        include: { invitedBy: true },
        orderBy: { createdAt: "desc" },
      })
    : [];
  res.json({
    me: { userId: req.user.id, role: req.membership.role },
    members: members.map(memberDto),
    invites: invites.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      invitedBy: i.invitedBy ? label(i.invitedBy) : null,
      createdAt: i.createdAt,
    })),
  });
});

// Invite by email. People who already have an Esvyra account join straight away;
// everyone else joins the first time they sign in with that email.
team.post("/invites", requirePermission("members.invite"), async (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw new HttpError(422, "Enter a valid email address");
  const role = parseRole(req.body?.role ?? "MEMBER");
  if (!canGrantRole(req.membership.role, role)) {
    throw new HttpError(403, `You can't give people the ${roleName(role)} role`);
  }

  const result = await prisma.$transaction(async (tx) => {
    const existingUser = await tx.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
    if (existingUser) {
      const already = await tx.membership.findUnique({
        where: { workspaceId_userId: { workspaceId: req.workspace.id, userId: existingUser.id } },
      });
      if (already) throw new HttpError(409, `${email} is already on the team`);
    }
    if (await tx.invite.findUnique({ where: { workspaceId_email: { workspaceId: req.workspace.id, email } } })) {
      throw new HttpError(409, `${email} already has an invite`);
    }
    await assertSeatAvailable(req.workspace, tx);

    if (existingUser) {
      const m = await tx.membership.create({
        data: { workspaceId: req.workspace.id, userId: existingUser.id, role },
        include: { user: true },
      });
      await audit(tx, req, "member.added", { targetUserId: existingUser.id, targetLabel: label(existingUser), detail: { role } });
      return { member: memberDto(m) };
    }
    const invite = await tx.invite.create({
      data: { workspaceId: req.workspace.id, email, role, invitedById: req.user.id },
    });
    await audit(tx, req, "invite.created", { targetLabel: email, detail: { role } });
    return { invite: { id: invite.id, email, role, invitedBy: label(req.user), createdAt: invite.createdAt } };
  });

  if (result.member) await syncStripeSeats(req.workspace.id);
  res.status(201).json(result);
});

team.patch("/invites/:inviteId", requirePermission("members.invite"), async (req, res) => {
  const invite = await findInvite(req);
  const role = parseRole(req.body?.role);
  if (!canManageRole(req.membership.role, invite.role) || !canGrantRole(req.membership.role, role)) {
    throw new HttpError(403, `You can't give people the ${roleName(role)} role`);
  }
  const updated = await prisma.invite.update({ where: { id: invite.id }, data: { role } });
  await audit(null, req, "invite.role_changed", { targetLabel: invite.email, detail: { from: invite.role, to: role } });
  res.json({ invite: { id: updated.id, email: updated.email, role: updated.role, createdAt: updated.createdAt } });
});

team.delete("/invites/:inviteId", requirePermission("members.invite"), async (req, res) => {
  const invite = await findInvite(req);
  if (!canManageRole(req.membership.role, invite.role)) {
    throw new HttpError(403, "You can't cancel invites for this role");
  }
  await prisma.invite.delete({ where: { id: invite.id } });
  await audit(null, req, "invite.cancelled", { targetLabel: invite.email, detail: { role: invite.role } });
  res.status(204).end();
});

async function findInvite(req) {
  const id = req.params.inviteId;
  const invite = UUID.test(id ?? "")
    ? await prisma.invite.findFirst({ where: { id, workspaceId: req.workspace.id } })
    : null;
  if (!invite) throw new HttpError(404, "Invite not found");
  return invite;
}

// Promote or demote. You can only move people below you, to roles below you.
team.patch("/members/:userId", requirePermission("members.manage"), async (req, res) => {
  const target = await findMember(req.workspace.id, req.params.userId);
  if (target.userId === req.user.id) throw new HttpError(403, "You can't change your own role");
  const role = parseRole(req.body?.role);
  if (role === "CEO") throw new HttpError(422, "Use Transfer ownership to make someone CEO");
  if (!canManageRole(req.membership.role, target.role)) {
    throw new HttpError(403, `Only roles above ${roleName(target.role)} can change this person's role`);
  }
  if (!canGrantRole(req.membership.role, role)) {
    throw new HttpError(403, `You can't give people the ${roleName(role)} role`);
  }
  if (role === target.role) return res.json({ member: memberDto(target) });

  const updated = await prisma.$transaction(async (tx) => {
    const m = await tx.membership.update({
      where: { id: target.id },
      data: { role },
      include: { user: true },
    });
    await audit(tx, req, "member.role_changed", {
      targetUserId: target.userId,
      targetLabel: label(target.user),
      detail: { from: target.role, to: role },
    });
    return m;
  });
  res.json({ member: memberDto(updated) });
});

// Remove someone, or leave yourself. The CEO can't leave without handing over.
team.delete("/members/:userId", async (req, res) => {
  const target = await findMember(req.workspace.id, req.params.userId);
  const self = target.userId === req.user.id;
  if (self && target.role === "CEO") {
    throw new HttpError(409, "Transfer ownership to someone else before you leave");
  }
  if (!self && !canManageRole(req.membership.role, target.role)) {
    throw new HttpError(403, "You can't remove this person");
  }
  await prisma.$transaction(async (tx) => {
    await tx.membership.delete({ where: { id: target.id } });
    await audit(tx, req, self ? "member.left" : "member.removed", {
      targetUserId: target.userId,
      targetLabel: label(target.user),
      detail: { role: target.role },
    });
  });
  refreshMembership(target.userId, req.workspace.id, false);
  await syncStripeSeats(req.workspace.id);
  res.status(204).end();
});

// The CEO hands the workspace to another member and becomes Co-CEO.
team.post("/transfer", requirePermission("workspace.transfer"), async (req, res) => {
  const target = await findMember(req.workspace.id, req.body?.userId);
  if (target.userId === req.user.id) throw new HttpError(422, "You're already the CEO");
  await prisma.$transaction(async (tx) => {
    // Re-read inside the transaction so two transfers can't both win.
    const me = await tx.membership.findUnique({ where: { id: req.membership.id } });
    if (me?.role !== "CEO") throw new HttpError(403, "Only the CEO can transfer ownership");
    await tx.membership.update({ where: { id: me.id }, data: { role: "CO_CEO" } });
    await tx.membership.update({ where: { id: target.id }, data: { role: "CEO" } });
    await audit(tx, req, "workspace.transferred", {
      targetUserId: target.userId,
      targetLabel: label(target.user),
      detail: { from: target.role, to: "CEO" },
    });
  });
  res.json({ ok: true });
});

team.patch("/", requirePermission("workspace.rename"), async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) throw new HttpError(422, "Workspace name must be 2 to 80 characters");
  const workspace = await prisma.workspace.update({ where: { id: req.workspace.id }, data: { name } });
  await audit(null, req, "workspace.renamed", { detail: { from: req.workspace.name, to: name } });
  // Rename the team's Drive folder too. A Drive hiccup shouldn't undo the rename.
  let driveFolder = "none";
  const conn = await prisma.driveConnection.findUnique({ where: { workspaceId: workspace.id } });
  if (conn) {
    try {
      await renameTeamFolder(driveFor(conn), conn.folderId, name);
      driveFolder = "renamed";
    } catch (err) {
      console.error("[drive] folder rename failed:", err.message);
      driveFolder = "failed";
    }
  }
  res.json({ workspace: { id: workspace.id, name: workspace.name }, driveFolder });
});

team.delete("/", requirePermission("workspace.delete"), async (req, res) => {
  const w = req.workspace;
  if (w.stripeSubscriptionId && w.subscriptionStatus !== "CANCELED") {
    throw new HttpError(409, "Cancel the subscription in Manage billing before deleting this workspace");
  }
  if (String(req.body?.confirm ?? "") !== w.name) {
    throw new HttpError(422, "Type the workspace name to confirm");
  }
  await prisma.workspace.delete({ where: { id: w.id } });
  res.status(204).end();
});

team.get("/audit", requirePermission("audit.view"), async (req, res) => {
  const events = await prisma.auditEvent.findMany({
    where: { workspaceId: req.workspace.id },
    include: { actor: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  res.json({
    events: events.map((e) => ({
      id: e.id,
      action: e.action,
      actor: e.actor ? label(e.actor) : "Removed user",
      target: e.targetLabel,
      detail: e.detail,
      createdAt: e.createdAt,
    })),
  });
});

