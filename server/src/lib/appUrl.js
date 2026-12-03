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
