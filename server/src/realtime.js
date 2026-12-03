import { WebSocketServer } from "ws";
import { supabase } from "./lib/supabase.js";

const clients = new Set();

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
      clients.add(ws);
      ws.send(JSON.stringify({ type: "hello", user: { id: user.id, email: user.email } }));
      ws.on("close", () => clients.delete(ws));
      ws.on("error", () => clients.delete(ws));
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