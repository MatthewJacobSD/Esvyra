// The public address of the web app, used for OAuth and Stripe redirects.
// Accepts APP_URL with or without "https://" and with or without a trailing
// slash, because a bare host ("example.vercel.app") makes every redirect relative.
export function appUrl() {
  let url = (process.env.APP_URL ?? "http://localhost:5173").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(url)) {
    url = /^(localhost|127\.0\.0\.1)(:|$)/.test(url) ? `http://${url}` : `https://${url}`;
  }
  return url;
}

// Turns "example.com", "https://example.com/" or "https://example.com/path"
// into "https://example.com". Returns "" for an empty or unparsable value.
export function toOrigin(value) {
  let v = String(value ?? "").trim();
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) v = /^(localhost|127\.0\.0\.1)(:|\/|$)/.test(v) ? `http://${v}` : `https://${v}`;
  try {
    return new URL(v).origin;
  } catch {
    return "";
  }
}
