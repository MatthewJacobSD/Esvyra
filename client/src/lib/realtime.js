import { useEffect, useState } from "react";
import { supabase } from "./supabase.js";

// One shared WebSocket to the Esvyra API for the whole tab.
// Vercel can't proxy WebSockets, so production connects to the API host
// directly: VITE_WS_ORIGIN, else VITE_API_ORIGIN, else the Render service.
const ORIGIN = (
  import.meta.env.VITE_WS_ORIGIN ||
  import.meta.env.VITE_API_ORIGIN ||
  (import.meta.env.PROD ? "https://esvyra.onrender.com" : window.location.origin)
).replace(/\/$/, "");
const URL_WS = `${ORIGIN.replace(/^http/, "ws")}/ws`;

const listeners = new Set();
const statusListeners = new Set();
const rooms = new Set();
let ws = null;
let status = "idle"; // idle | connecting | open | closed
let retry = 0;
let retryTimer = null;
let pingTimer = null;

function setStatus(next) {
  status = next;
  for (const fn of statusListeners) fn(next);
}

function raw(msg) {
  if (ws?.readyState === 1 && ws.ready) ws.send(JSON.stringify(msg));
}

async function open() {
  if (ws || !listeners.size) return;
  const { data } = (await supabase?.auth.getSession()) ?? { data: {} };
  const token = data?.session?.access_token;
  if (!token || ws || !listeners.size) return;
  setStatus("connecting");
  const sock = new WebSocket(URL_WS);
  ws = sock;
  sock.onopen = () => sock.send(JSON.stringify({ type: "auth", token }));
  sock.onmessage = (e) => {
    let msg;
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    if (msg.type === "ready") {
      sock.ready = true;
      retry = 0;
      setStatus("open");
      for (const r of rooms) raw({ type: "join", roomId: r });
      clearInterval(pingTimer);
      pingTimer = setInterval(() => raw({ type: "ping" }), 25_000);
    }
    for (const fn of listeners) fn(msg);
  };
  sock.onclose = () => {
    if (ws === sock) ws = null;
    clearInterval(pingTimer);
    setStatus("closed");
    if (!listeners.size) return;
    // Back off: 1s, 2s, 4s … up to 30s. Render's free tier sleeps, so keep trying.
    clearTimeout(retryTimer);
    retryTimer = setTimeout(open, Math.min(30_000, 1000 * 2 ** retry++));
  };
}

function close() {
  clearTimeout(retryTimer);
  clearInterval(pingTimer);
  const sock = ws;
  ws = null;
  sock?.close();
  setStatus("idle");
}

// Listen to every server event. Returns a cleanup function.
export function connectRealtime(onEvent) {
  listeners.add(onEvent);
  open();
  return () => {
    listeners.delete(onEvent);
    if (!listeners.size) close();
  };
}

export function joinRoom(roomId) {
  rooms.add(roomId);
  raw({ type: "join", roomId });
}

export function leaveRoom(roomId) {
  rooms.delete(roomId);
  raw({ type: "leave", roomId });
}

export function sendTyping(roomId) {
  raw({ type: "typing", roomId });
}

// "open" while live updates are flowing.
export function useRealtimeStatus() {
  const [s, setS] = useState(status);
  useEffect(() => {
    statusListeners.add(setS);
    return () => statusListeners.delete(setS);
  }, []);
  return s;
}

// Reconnect when the user signs in again or their token refreshes.
supabase?.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") return close();
  if ((event === "SIGNED_IN" || event === "TOKEN_REFRESHED") && listeners.size && !ws) open();
});
