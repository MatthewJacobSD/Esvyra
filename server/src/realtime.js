import { WebSocketServer } from "ws";
import { prisma } from "./db.js";
import { supabase } from "./lib/supabase.js";

// Live updates over one WebSocket per browser tab, at /ws.
//
// The browser opens the socket and sends {type:"auth", token} first; the token
// never goes in the URL, so it doesn't end up in proxy logs. After that:
//   {type:"join", roomId}   subscribe to a chat room you are a member of
//   {type:"leave", roomId}
//   {type:"typing", roomId} tell the room you are typing
//   {type:"ping"}           keepalive (Render closes idle sockets)
// The server sends events scoped to the user's workspaces and chat rooms only.

const sockets = new Set();
const byWorkspace = new Map(); // workspaceId -> Set<ws>
const byRoom = new Map(); // roomId -> Set<ws>
const AUTH_TIMEOUT_MS = 10_000;

const add = (map, key, ws) => (map.get(key) ?? map.set(key, new Set()).get(key)).add(ws);
const remove = (map, key, ws) => {
  const set = map.get(key);
  if (!set) return;
  set.delete(ws);
  if (!set.size) map.delete(key);
};
const send = (ws, type, payload = {}) => ws.readyState === 1 && ws.send(JSON.stringify({ type, payload, at: new Date().toISOString() }));

function online(workspaceId) {
  const ids = new Set();
  for (const ws of byWorkspace.get(workspaceId) ?? []) ids.add(ws.user.id);
  return [...ids];
}

function announcePresence(workspaceIds) {
  for (const w of workspaceIds) broadcastToWorkspace(w, "presence", { workspaceId: w, online: online(w) });
}

async function authenticate(ws, token) {
  if (!supabase || !token) return false;
  // Same check as the REST API (lib/auth.js): verify the access token's claims.
  const { data, error } = await supabase.auth.getClaims(token).catch(() => ({ data: null, error: true }));
  const claims = error ? null : data?.claims;
  if (!claims?.sub || claims.is_anonymous) return false;
  const memberships = await prisma.membership.findMany({ where: { userId: claims.sub }, select: { workspaceId: true } });
  const user = await prisma.user.findUnique({ where: { id: claims.sub }, select: { id: true, name: true, email: true } });
  if (!user) return false;
  ws.user = { id: user.id, name: user.name || user.email };
  ws.workspaces = new Set(memberships.map((m) => m.workspaceId));
  for (const w of ws.workspaces) add(byWorkspace, w, ws);
  return true;
}

async function join(ws, roomId) {
  if (typeof roomId !== "string" || ws.rooms.has(roomId)) return;
  const room = await prisma.chatRoom
    .findFirst({ where: { id: roomId }, select: { workspaceId: true, kind: true, members: { where: { userId: ws.user.id }, select: { id: true } } } })
    .catch(() => null);
  // Team rooms are open to everyone in the workspace; others need a seat in the room.
  const allowed = room && ws.workspaces.has(room.workspaceId) && (room.kind === "team" || room.members.length > 0);
  if (!allowed) return send(ws, "error", { message: "Not a member of that room" });
  ws.rooms.add(roomId);
  add(byRoom, roomId, ws);
  send(ws, "joined", { roomId });
}

function cleanup(ws) {
  sockets.delete(ws);
  for (const r of ws.rooms ?? []) remove(byRoom, r, ws);
  for (const w of ws.workspaces ?? []) remove(byWorkspace, w, ws);
  if (ws.workspaces?.size) announcePresence(ws.workspaces);
}

export function attachRealtime(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on("upgrade", (req, socket, head) => {
    const { pathname } = new URL(req.url, "http://x");
    if (pathname !== "/ws") return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.rooms = new Set();
      ws.alive = true;
      const timer = setTimeout(() => !ws.user && ws.close(4401, "auth timeout"), AUTH_TIMEOUT_MS);

      ws.on("pong", () => (ws.alive = true));
      ws.on("message", async (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          return;
        }
        if (!ws.user) {
          if (msg.type !== "auth") return ws.close(4401, "auth first");
          const ok = await authenticate(ws, msg.token);
          clearTimeout(timer);
          if (!ok) return ws.close(4401, "bad token");
          sockets.add(ws);
          send(ws, "ready", { user: ws.user });
          announcePresence(ws.workspaces);
          return;
        }
        if (msg.type === "join") return join(ws, msg.roomId);
        if (msg.type === "leave") {
          ws.rooms.delete(msg.roomId);
          return remove(byRoom, msg.roomId, ws);
        }
        if (msg.type === "typing" && ws.rooms.has(msg.roomId)) {
          for (const other of byRoom.get(msg.roomId) ?? []) {
            if (other !== ws) send(other, "chat.typing", { roomId: msg.roomId, user: ws.user });
          }
        }
        if (msg.type === "ping") send(ws, "pong");
      });
      ws.on("close", () => {
        clearTimeout(timer);
        cleanup(ws);
      });
      ws.on("error", () => cleanup(ws));
    });
  });

  // Drop sockets that stopped answering pings.
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      ws.ping();
    }
  }, 30_000);
  wss.on("close", () => clearInterval(beat));
  return wss;
}

// A member joined or left a workspace after their socket opened.
export function refreshMembership(userId, workspaceId, isMember) {
  for (const ws of sockets) {
    if (ws.user?.id !== userId) continue;
    if (isMember) {
      ws.workspaces.add(workspaceId);
      add(byWorkspace, workspaceId, ws);
    } else {
      ws.workspaces.delete(workspaceId);
      remove(byWorkspace, workspaceId, ws);
    }
  }
}

// A user was added to a chat room: subscribe their open sockets right away.
export function addToRoom(userIds, roomId) {
  const set = new Set(userIds);
  for (const ws of sockets) {
    if (set.has(ws.user?.id) && !ws.rooms.has(roomId)) {
      ws.rooms.add(roomId);
      add(byRoom, roomId, ws);
    }
  }
}

export function broadcastToWorkspace(workspaceId, type, payload = {}) {
  for (const ws of byWorkspace.get(workspaceId) ?? []) send(ws, type, payload);
}

export function broadcastToRoom(roomId, type, payload = {}) {
  for (const ws of byRoom.get(roomId) ?? []) send(ws, type, payload);
}

export function onlineUsers(workspaceId) {
  return online(workspaceId);
}

// Send to particular people, on every tab they have open in this workspace.
export function sendToUsers(workspaceId, userIds, type, payload = {}) {
  const set = new Set(userIds);
  for (const ws of byWorkspace.get(workspaceId) ?? []) if (set.has(ws.user?.id)) send(ws, type, payload);
}
