import { useEffect } from "react";
import { supabase } from "./supabase.js";

// Opens a WebSocket to the Esvyra API and calls onEvent for each server message.
// Returns a cleanup function.
export function connectRealtime(onEvent) {
  let ws;
  let closed = false;
  (async () => {
    const { data } = (await supabase?.auth.getSession()) ?? { data: {} };
    const token = data?.session?.access_token;
    if (!token || closed) return;
    const base = (import.meta.env.VITE_API_ORIGIN ?? window.location.origin).replace(/\/$/, "").replace(/^http/, "ws");
    ws = new WebSocket(`${base}/ws?token=${encodeURIComponent(token)}`);
    ws.onmessage = (e) => {
      try { onEvent(JSON.parse(e.data)); } catch {}
    };
    ws.onclose = () => {};
  })();
  return () => { closed = true; ws?.close(); };
}