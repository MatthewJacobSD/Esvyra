import { providerById } from "@esvyra/shared/accounts";
import { appUrl } from "../appUrl.js";

// Instagram API with Instagram Login (Business Login for Instagram).
// Each Instagram professional account signs in on its own and gets its own
// long-lived token (about 60 days, refreshable). No Facebook Page is needed.
// Docs: developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login

const VERSION = process.env.INSTAGRAM_GRAPH_VERSION ?? process.env.META_GRAPH_VERSION ?? "v25.0";
const GRAPH = "https://graph.instagram.com";
const PROVIDER = providerById("instagram");

export class ProviderError extends Error {
  // kind: "revoked" (token no longer valid), "transient" (try later), "other"
  constructor(message, { kind = "other", retry = false } = {}) {
    super(message);
    this.kind = kind;
    this.retry = retry;
  }
}

export const instagramEnv = ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET"];
export const instagramConfigured = () => instagramEnv.every((k) => String(process.env[k] ?? "").trim());

export function redirectUri() {
  return process.env.INSTAGRAM_REDIRECT_URI ?? `${appUrl()}/api/accounts/callback/instagram`;
}

export function authUrl(state) {
  const q = new URLSearchParams({
    client_id: process.env.INSTAGRAM_APP_ID,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: PROVIDER.scopes.join(","),
    state,
    // Show the Instagram sign-in even when the browser is signed in to another
    // account, so each connection is a deliberate choice of account.
    force_reauth: "true",
  });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

// Turns an error body from Instagram into a ProviderError.
function fail(res, data) {
  const e = data?.error ?? {};
  const message = e.message ?? data?.error_message ?? `HTTP ${res.status}`;
  // 190 = invalid or expired token; 10/200-299 = permission removed.
  if (e.code === 190 || e.code === 10 || (e.code >= 200 && e.code < 300)) {
    return new ProviderError(`Instagram: ${message}`, { kind: "revoked" });
  }
  const retry = res.status >= 500 || [1, 2, 4, 17, 32, 613].includes(e.code);
  return new ProviderError(`Instagram: ${message}`, { kind: retry ? "transient" : "other", retry });
}

async function call(url, init) {
  let res;
  try {
    res = await fetch(url, init);
  } catch (err) {
    throw new ProviderError(`Instagram unreachable: ${err.message}`, { kind: "transient", retry: true });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || data.error_message) throw fail(res, data);
  return data;
}

const scopeList = (v) => (Array.isArray(v) ? v : String(v ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean);

// code -> long-lived token and the account's profile.
export async function exchangeCode(code) {
  const body = new URLSearchParams({
    client_id: process.env.INSTAGRAM_APP_ID,
    client_secret: process.env.INSTAGRAM_APP_SECRET,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(),
    code,
  });
  const short = await call("https://api.instagram.com/oauth/access_token", { method: "POST", body });
  const s = Array.isArray(short.data) ? short.data[0] : short;
  if (!s?.access_token) throw new ProviderError("Instagram didn't return an access token.");
  const long = await call(
    `${GRAPH}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: process.env.INSTAGRAM_APP_SECRET, access_token: s.access_token })}`,
  );
  const profile = await fetchProfile(long.access_token);
  return {
    accessToken: long.access_token,
    expiresAt: new Date(Date.now() + Number(long.expires_in ?? 0) * 1000),
    scopes: scopeList(s.permissions),
    profile,
  };
}

export async function fetchProfile(token) {
  const q = new URLSearchParams({ fields: "user_id,username,name,account_type,profile_picture_url", access_token: token });
  const p = await call(`${GRAPH}/${VERSION}/me?${q}`);
  return {
    externalId: String(p.user_id ?? p.id),
    username: p.username ?? "",
    displayName: p.name ?? "",
    avatarUrl: p.profile_picture_url ?? "",
    accountType: p.account_type ?? null,
  };
}

export async function refreshToken(token) {
  const r = await call(`${GRAPH}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token })}`);
  return { accessToken: r.access_token, expiresAt: new Date(Date.now() + Number(r.expires_in ?? 0) * 1000) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Publishes one image or reel to the account. Returns the Instagram media id.
export async function publish({ token, igUserId, caption, mediaUrl, isVideo }) {
  const post = (path, params) => call(`${GRAPH}/${VERSION}${path}`, { method: "POST", body: new URLSearchParams({ ...params, access_token: token }) });
  const container = await post(`/${igUserId}/media`, isVideo ? { media_type: "REELS", video_url: mediaUrl, caption } : { image_url: mediaUrl, caption });
  for (let i = 0; isVideo && i < 30; i++) {
    const s = await call(`${GRAPH}/${VERSION}/${container.id}?${new URLSearchParams({ fields: "status_code", access_token: token })}`);
    if (s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR") throw new ProviderError("Instagram couldn't process the video.");
    await sleep(5000);
  }
  const done = await post(`/${igUserId}/media_publish`, { creation_id: container.id });
  return done.id;
}
