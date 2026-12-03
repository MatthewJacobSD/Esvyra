import { Router } from "express";
import { prisma } from "../db.js";
import { requireMember, requireUser } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { broadcastToRoom } from "../realtime.js";

export const chat = Router({ mergeParams: true });
chat.use(requireUser, requireMember());

function roomDto(r) {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    members: r.members?.map((m) => ({ userId: m.userId, name: m.user?.name || m.user?.email, role: m.role })) ?? [],
    createdAt: r.createdAt,
  };
}

function messageDto(m) {
  return {
    id: m.id,
    roomId: m.roomId,
    body: m.body,
    sender: m.sender ? { id: m.sender.id, name: m.sender.name || m.sender.email } : null,
    createdAt: m.createdAt,
  };
}

chat.get("/rooms", async (req, res) => {
  const rooms = await prisma.chatRoom.findMany({
    where: { workspaceId: req.workspace.id, members: { some: { userId: req.user.id } } },
    include: { members: { include: { user: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json({ rooms: rooms.map(roomDto) });
});

chat.post("/rooms", async (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 120);
  if (!name) throw new HttpError(422, "Name is required");
  const memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
  const ids = [...new Set([req.user.id, ...memberIds])];
  const room = await prisma.chatRoom.create({
    data: {
      workspaceId: req.workspace.id,
      name,
      kind: req.body?.kind === "direct" ? "direct" : "group",
      members: { create: ids.map((uid) => ({ userId: uid, role: uid === req.user.id ? "owner" : "member" })) },
    },
    include: { members: { include: { user: true } } },
  });
  res.status(201).json({ room: roomDto(room) });
});

chat.get("/rooms/:roomId/messages", async (req, res) => {
  const room = await prisma.chatRoom.findFirst({ where: { id: req.params.roomId, workspaceId: req.workspace.id, members: { some: { userId: req.user.id } } } });
  if (!room) throw new HttpError(404, "Room not found");
  const messages = await prisma.chatMessage.findMany({
    where: { roomId: room.id },
    include: { sender: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  res.json({ messages: messages.map(messageDto) });
});

chat.post("/rooms/:roomId/messages", async (req, res) => {
  const room = await prisma.chatRoom.findFirst({ where: { id: req.params.roomId, workspaceId: req.workspace.id, members: { some: { userId: req.user.id } } } });
  if (!room) throw new HttpError(404, "Room not found");
  const body = String(req.body?.body ?? "").trim().slice(0, 4000);
  if (!body) throw new HttpError(422, "Message is required");
  const msg = await prisma.chatMessage.create({ data: { roomId: room.id, senderId: req.user.id, body }, include: { sender: true } });
  const dto = messageDto(msg);
  broadcastToRoom(room.id, "chat.message", { roomId: room.id, message: dto });
  res.status(201).json({ message: dto });
});

export default chat;