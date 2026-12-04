import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// One server secret (DRIVE_TOKEN_KEY) encrypts stored Google refresh tokens and
// signs short-lived tokens (OAuth state, file preview links).
function key() {
  const raw = process.env.DRIVE_TOKEN_KEY;
  if (!raw) return null;
  return createHash("sha256").update(raw).digest();
}

export function hasSecretKey() {
  return Boolean(key());
}

// Signing only needs a key that lives as long as the tokens (minutes), so without
// DRIVE_TOKEN_KEY (say, while using the mock Drive) a per-process key is used.
const fallbackSignKey = randomBytes(32);
const signKey = () => key() ?? fallbackSignKey;

function requireKey() {
  const k = key();
  if (!k) throw new Error("DRIVE_TOKEN_KEY is not set");
  return k;
}

const b64u = (buf) => Buffer.from(buf).toString("base64url");

export function encrypt(text) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", requireKey(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ["v1", b64u(iv), b64u(cipher.getAuthTag()), b64u(data)].join(".");
}

export function decrypt(payload) {
  const [v, iv, tag, data] = String(payload).split(".");
  if (v !== "v1") throw new Error("Unknown token format");
  const decipher = createDecipheriv("aes-256-gcm", requireKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

// Signed, expiring token: base64url(JSON).signature. `purpose` stops a token
// minted for one use (say, a preview link) being replayed as another.
export function sign(purpose, data, ttlSeconds) {
  const body = b64u(JSON.stringify({ ...data, p: purpose, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  const sig = b64u(createHmac("sha256", signKey()).update(body).digest());
  return `${body}.${sig}`;
}

export function verify(purpose, token) {
  const [body, sig] = String(token ?? "").split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", signKey()).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (data.p !== purpose || !(data.exp > Date.now() / 1000)) return null;
  return data;
}
