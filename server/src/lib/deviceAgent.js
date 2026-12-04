import { createHash, randomBytes } from "node:crypto";
import { normalizePairingCode } from "@esvyra/shared/devices";

// Device agents authenticate with a bearer token issued at pairing. Only a
// SHA-256 hash of the token (and of the one-time pairing code) is stored.

export const TOKEN_PREFIX = "esv_dev_";

export const sha256 = (value) => createHash("sha256").update(String(value)).digest("hex");

export const hashPairingCode = (code) => sha256(`pair:${normalizePairingCode(code)}`);

export function newAgentToken() {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, hash: sha256(token) };
}

export function bearerToken(req) {
  const header = req.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  return token.startsWith(TOKEN_PREFIX) ? token : null;
}

const text = (v, max) => String(v ?? "").trim().slice(0, max);
const dim = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 100 && n <= 10000 ? n : undefined;
};

// Known capability flags an agent may report; anything else is dropped.
export const CAPABILITY_KEYS = ["adb", "uiautomator", "xcuitest", "appium", "screenshots", "installApps", "launchApps"];

// Keeps only the fields an agent may set, in safe shapes. Missing fields are left out.
export function parseAgentReport(body = {}) {
  const out = {};
  if (body.agentVersion !== undefined) out.agentVersion = text(body.agentVersion, 40);
  if (body.osVersion !== undefined) out.osVersion = text(body.osVersion, 40);
  if (body.screen && typeof body.screen === "object") {
    const w = dim(body.screen.width);
    const h = dim(body.screen.height);
    if (w && h) Object.assign(out, { screenWidth: w, screenHeight: h });
  }
  if (body.capabilities && typeof body.capabilities === "object" && !Array.isArray(body.capabilities)) {
    out.capabilities = Object.fromEntries(CAPABILITY_KEYS.filter((k) => k in body.capabilities).map((k) => [k, Boolean(body.capabilities[k])]));
  }
  return out;
}

// Small fixed-window limiter for the unauthenticated pairing route.
const attempts = new Map();
export function tooManyAttempts(key, { limit = 10, windowMs = 60_000, now = Date.now() } = {}) {
  const entry = attempts.get(key);
  if (!entry || now - entry.start > windowMs) {
    attempts.set(key, { start: now, n: 1 });
    if (attempts.size > 5000) attempts.clear();
    return false;
  }
  entry.n += 1;
  return entry.n > limit;
}
