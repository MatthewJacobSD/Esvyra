import { createHmac, timingSafeEqual } from "node:crypto";

// Signed, expiring links to a post's media, served by this API from Drive.
// Metricool and Meta need a public URL to fetch the file; this gives them one
// without making the Drive folder public.

const secret = process.env.MEDIA_URL_SECRET;
export const mediaUrlsConfigured = Boolean(secret && process.env.PUBLIC_API_URL);

function sign(postId, exp) {
  return createHmac("sha256", secret).update(`${postId}.${exp}`).digest("base64url");
}

export function signedMediaUrl(postId, ttlHours = 48) {
  if (!mediaUrlsConfigured) {
    throw Object.assign(new Error("Set PUBLIC_API_URL and MEDIA_URL_SECRET so Metricool and Meta can fetch media."), { status: 503 });
  }
  const exp = Math.floor(Date.now() / 1000) + ttlHours * 3600;
  const base = process.env.PUBLIC_API_URL.replace(/\/+$/, "");
  return `${base}/api/scheduler/media/${postId}?exp=${exp}&sig=${sign(postId, exp)}`;
}

export function verifyMediaSignature(postId, exp, sig) {
  if (!secret || !/^\d+$/.test(exp ?? "") || typeof sig !== "string") return false;
  if (Number(exp) < Date.now() / 1000) return false;
  const want = Buffer.from(sign(postId, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
