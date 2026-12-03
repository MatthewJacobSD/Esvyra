import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";

// Shared /api/me result so pages don't refetch on every navigation.
let cache = null;
let inflight = null;
const subs = new Set();

export function refreshMe() {
  inflight = api("/me")
    .then((me) => { cache = { me, error: "" }; })
    .catch((err) => { cache = { me: null, error: err.message }; })
    .finally(() => { inflight = null; subs.forEach((s) => s(cache)); });
  return inflight;
}

export function setMeCache(updater) {
  if (!cache?.me) return;
  cache = { ...cache, me: updater(cache.me) };
  subs.forEach((s) => s(cache));
}

export function useMe(enabled) {
  const [state, setState] = useState(cache);
  useEffect(() => {
    if (!enabled) return;
    subs.add(setState);
    if (!cache && !inflight) refreshMe();
    return () => subs.delete(setState);
  }, [enabled]);
  return state ?? { me: null, error: "" };
}

// The workspace the person is working in. Remembered per browser; falls back to the first.
const WS_KEY = "esvyra:workspace";

export function selectWorkspace(id) {
  localStorage.setItem(WS_KEY, id);
  subs.forEach((s) => s({ ...cache }));
}

export function currentWorkspace(me) {
  const list = me?.workspaces ?? [];
  const saved = localStorage.getItem(WS_KEY);
  return list.find((w) => w.id === saved) ?? list[0] ?? null;
}

export function useWorkspace(enabled) {
  const state = useMe(enabled);
  return { ...state, workspace: currentWorkspace(state.me) };
}
