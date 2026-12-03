import { WebSocketServer } from "ws";
import { prisma } from "./db.js";
import { supabase } from "./lib/supabase.js";

const clients = new Set();
const roomMembers = new Map(); // roomId -> Set<ws>

export function attachRealtime(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", async (req, socket, head) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname !== "/ws") {
      socket.destroy();
      return;
    }
    const token = url.searchParams.get("token");
    let user = null;
    if (token && supabase) {
      try {
        const { data } = await supabase.auth.getUser(token);
        user = data?.user ?? null;
      } catch {
        user = null;
      }
    }
    if (!user) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.user = user;
      ws.rooms = new Set();
      clients.add(ws);
      ws.send(JSON.stringify({ type: "hello", user: { id: user.id, email: user.email } }));
      ws.on("message", async (raw) => {
        let msg;
        try { msg = JSON.parse(raw.toString()); } catch { return; }
        if (msg.type === "join" && msg.roomId) {
          if (!roomMembers.has(msg.roomId)) roomMembers.set(msg.roomId, new Set());
          roomMembers.get(msg.roomId).add(ws);
          ws.rooms.add(msg.roomId);
          ws.send(JSON.stringify({ type: "joined", roomId: msg.roomId }));
        }
        if (msg.type === "leave" && msg.roomId) {
          roomMembers.get(msg.roomId)?.delete(ws);
          ws.rooms.delete(msg.roomId);
        }
      });
      ws.on("close", () => {
        clients.delete(ws);
        for (const r of ws.rooms) roomMembers.get(r)?.delete(ws);
      });
      ws.on("error", () => {
        clients.delete(ws);
        for (const r of ws.rooms) roomMembers.get(r)?.delete(ws);
      });
    });
  });

  return wss;
}

export function broadcast(type, payload = {}) {
  const message = JSON.stringify({ type, payload, at: new Date().toISOString() });
  for (const ws of clients) {
    if (ws.readyState === 1) ws.send(message);
  }
}

export function broadcastToRoom(roomId, type, payload = {}) {
  const set = roomMembers.get(roomId);
  if (!set) return;
  const message = JSON.stringify({ type, payload, at: new Date().toISOString() });
  for (const ws of set) {
    if (ws.readyState === 1) ws.send(message);
  }
}