import { pingReason, pingsIn, plainText } from "@esvyra/shared/chatPings";
import { can } from "@esvyra/shared/roles";
import { Router } from "express";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { addToRoom, broadcastToRoom, onlineUsers, sendToUsers } from "../realtime.js";

// Team chat. Three kinds of room:
//   team   one per workspace, everyone in the workspace is in it
//   group  named room with chosen members
//   direct one-to-one, one room per pair
// Messages are saved over HTTP, then pushed to everyone in the room over /ws.
export const chat = Router({ mergeParams: true });
chat.use(requireUser, requireMember());

const userName = (u) => u?.name || u?.email || "Unknown";

function roomDto(r, me) {
  const members = r.members?.map((m) => ({ id: m.userId, name: userName(m.user) })) ?? [];
  const other = r.kind === "direct" ? members.find((m) => m.id !== me) : null;
  const last = r.messages?.[0];
  return {
    id: r.id,
    name: other ? other.name : r.name,
    kind: r.kind,
    members,
    lastMessage: last ? { body: last.body.slice(0, 140), at: last.createdAt, sender: userName(last.sender) } : null,
    createdAt: r.createdAt,
  };
}

function messageDto(m) {
  return {
    id: m.id,
    roomId: m.roomId,
    body: m.body,
    sender: m.sender ? { id: m.sender.id, name: userName(m.sender) } : null,
    createdAt: m.createdAt,
  };
}

const roomInclude = {
  members: { include: { user: true } },
  messages: { orderBy: { createdAt: "desc" }, take: 1, include: { sender: true } },
};

// The one team room. Created on first use.
async function teamRoom(workspaceId) {
  const found = await prisma.chatRoom.findFirst({ where: { workspaceId, kind: "team" } });
  return found ?? prisma.chatRoom.create({ data: { workspaceId, kind: "team", name: "Team" } });
}

async function roomFor(req) {
  if (!UUID.test(req.params.roomId ?? "")) throw new HttpError(404, "Room not found");
  const room = await prisma.chatRoom.findFirst({
    where: {
      id: req.params.roomId,
      workspaceId: req.workspace.id,
      OR: [{ kind: "team" }, { members: { some: { userId: req.user.id } } }],
    },
  });
  if (!room) throw new HttpError(404, "Room not found");
  return room;
}

async function workspaceUserIds(workspaceId, ids) {
  const found = await prisma.membership.findMany({ where: { workspaceId, userId: { in: ids } }, select: { userId: true } });
  return found.map((m) => m.userId);
}

chat.get("/rooms", async (req, res) => {
  await teamRoom(req.workspace.id);
  const rooms = await prisma.chatRoom.findMany({
    where: { workspaceId: req.workspace.id, OR: [{ kind: "team" }, { members: { some: { userId: req.user.id } } }] },
    include: roomInclude,
    orderBy: { updatedAt: "desc" },
  });
  // Team room first, then by latest activity.
  rooms.sort((a, b) => (a.kind === "team" ? -1 : b.kind === "team" ? 1 : 0));
  res.json({ rooms: rooms.map((r) => roomDto(r, req.user.id)), online: onlineUsers(req.workspace.id) });
});

chat.post("/rooms", async (req, res) => {
  const kind = req.body?.kind === "direct" ? "direct" : "group";
  const asked = Array.isArray(req.body?.memberIds) ? req.body.memberIds.filter((id) => UUID.test(String(id))) : [];
  const others = (await workspaceUserIds(req.workspace.id, [...new Set(asked)])).filter((id) => id !== req.user.id);

  if (kind === "direct") {
    if (others.length !== 1) throw new HttpError(422, "Pick one person to message");
    const [other] = others;
    // Reuse the existing conversation between these two people.
    const existing = await prisma.chatRoom.findFirst({
      where: { workspaceId: req.workspace.id, kind: "direct", AND: [{ members: { some: { userId: req.user.id } } }, { members: { some: { userId: other } } }] },
      include: roomInclude,
    });
    if (existing) return res.json({ room: roomDto(existing, req.user.id) });
  } else if (!String(req.body?.name ?? "").trim()) {
    throw new HttpError(422, "Name the room");
  }

  const ids = [req.user.id, ...others];
  const room = await prisma.chatRoom.create({
    data: {
      workspaceId: req.workspace.id,
      name: kind === "direct" ? "Direct message" : String(req.body.name).trim().slice(0, 80),
      kind,
      members: { create: ids.map((uid) => ({ userId: uid, role: uid === req.user.id ? "owner" : "member" })) },
    },
    include: roomInclude,
  });
  addToRoom(ids, room.id);
  broadcastToRoom(room.id, "chat.room", { roomId: room.id });
  res.status(201).json({ room: roomDto(room, req.user.id) });
});

chat.get("/rooms/:roomId/messages", async (req, res) => {
  const room = await roomFor(req);
  const before = req.query.before ? new Date(String(req.query.before)) : null;
  const messages = await prisma.chatMessage.findMany({
    where: { roomId: room.id, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
    include: { sender: true },
    orderBy: { createdAt: "desc" },
    take: 60,
  });
  res.json({ messages: messages.reverse().map(messageDto), more: messages.length === 60 });
});

// Everyone who can read a room, with their workspace role: the whole workspace
// for the team room, otherwise the room's members.
async function roomAudience(room) {
  const members = await prisma.membership.findMany({
    where: { workspaceId: room.workspaceId, ...(room.kind === "team" ? {} : { user: { chatMemberships: { some: { roomId: room.id } } } }) },
    select: { userId: true, role: true, user: { select: { name: true, email: true } } },
  });
  return members.map((m) => ({ userId: m.userId, role: m.role, name: userName(m.user) }));
}

// Who a message pings, from the tokens the app wrote for /ping, /pingme,
// /pingrole and /everyone. Explicit pings reach anyone in the room, the sender
// included (that's /pingme). Role and @everyone pings skip the sender.
async function pingTargets(req, room, body) {
  const pings = pingsIn(body);
  if (!pings.users.length && !pings.roles.length && !pings.everyone) return null;
  // Pings that reach every Member (@everyone, @Member, @Member+) are for Mentors and above.
  const broad = pings.everyone || pings.roles.some((r) => r.role === "MEMBER");
  if (broad && !can(req.membership.role, "chat.pingEveryone")) {
    throw new HttpError(403, "Only Mentors and above can ping everyone or all Members");
  }
  const audience = await roomAudience(room);
  const targets = audience
    .map((p) => ({ ...p, reason: pingReason(pings, p) }))
    .filter((p) => p.reason && (p.reason === "you" || p.userId !== req.user.id));
  return { audience, targets };
}

chat.post("/rooms/:roomId/messages", async (req, res) => {
  const room = await roomFor(req);
  const body = String(req.body?.body ?? "").trim().slice(0, 4000);
  if (!body) throw new HttpError(422, "Write a message first");
  const pinged = await pingTargets(req, room, body);
  const [msg] = await prisma.$transaction([
    prisma.chatMessage.create({ data: { roomId: room.id, senderId: req.user.id, body }, include: { sender: true } }),
    prisma.chatRoom.update({ where: { id: room.id }, data: { updatedAt: new Date() } }),
  ]);
  const dto = { ...messageDto(msg), clientId: typeof req.body?.clientId === "string" ? req.body.clientId.slice(0, 40) : undefined };
  broadcastToRoom(room.id, "chat.message", { roomId: room.id, message: dto });
  if (pinged?.targets.length) {
    const nameOf = (id) => pinged.audience.find((p) => p.userId === id)?.name;
    const sender = userName(msg.sender);
    const roomName = room.kind === "direct" ? sender : room.name;
    const preview = plainText(body, nameOf).slice(0, 200);
    for (const reason of ["you", "role", "everyone"]) {
      const ids = pinged.targets.filter((t) => t.reason === reason).map((t) => t.userId);
      if (!ids.length) continue;
      sendToUsers(req.workspace.id, ids, "chat.ping", {
        workspaceId: req.workspace.id,
        roomId: room.id,
        roomName,
        roomKind: room.kind,
        messageId: msg.id,
        from: { id: req.user.id, name: sender },
        reason,
        preview,
      });
    }
  }
  res.status(201).json({ message: dto, pinged: pinged?.targets.length ?? 0 });
});

export default chat;
