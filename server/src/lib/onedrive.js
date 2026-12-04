import { appUrl } from "./appUrl.js";
import { HttpError } from "./errors.js";
import { decrypt, encrypt, hasSecretKey } from "./secrets.js";

// OneDrive through Microsoft Graph, with plain fetch.
// We ask for Files.ReadWrite.AppFolder only: Esvyra writes inside its own
// "Apps/Esvyra" folder in the person's OneDrive and can't see anything else.
const TENANT = () => process.env.MICROSOFT_TENANT_ID || "common";
const AUTH = () => `https://login.microsoftonline.com/${TENANT()}/oauth2/v2.0`;
const GRAPH = "https://graph.microsoft.com/v1.0";
export const ONEDRIVE_SCOPES = ["offline_access", "User.Read", "Files.ReadWrite.AppFolder"];

export function onedriveConfigured() {
  return Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET && hasSecretKey());
}

export function onedriveRedirectUri() {
  return process.env.MICROSOFT_REDIRECT_URI ?? `${appUrl()}/api/onedrive/callback`;
}

export function onedriveAuthUrl(state, loginHint) {
  const q = new URLSearchParams({
    client_id: process.env.MICROSOFT_CLIENT_ID,
    response_type: "code",
    redirect_uri: onedriveRedirectUri(),
    response_mode: "query",
    scope: ONEDRIVE_SCOPES.join(" "),
    state,
    prompt: "select_account",
    ...(loginHint ? { login_hint: loginHint } : {}),
  });
  return `${AUTH()}/authorize?${q}`;
}

async function token(params) {
  const res = await fetch(`${AUTH()}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.MICROSOFT_CLIENT_ID,
      client_secret: process.env.MICROSOFT_CLIENT_SECRET,
      redirect_uri: onedriveRedirectUri(),
      scope: ONEDRIVE_SCOPES.join(" "),
      ...params,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `Microsoft sign-in failed: ${body.error_description?.split("\r\n")[0] ?? body.error ?? res.status}`);
  return body;
}

// Exchanges the callback code. Returns { refreshToken (encrypted), account }.
export async function onedriveExchange(code) {
  const t = await token({ grant_type: "authorization_code", code });
  if (!t.refresh_token) throw new HttpError(502, "Microsoft didn't return a refresh token. Try connecting again.");
  const me = await graph(t.access_token, "/me");
  return { secret: encrypt(t.refresh_token), account: me.userPrincipalName || me.mail || me.displayName || "OneDrive" };
}

// Fresh access token from a stored (encrypted) refresh token. Microsoft rotates
// refresh tokens, so the caller gets the new one back to store.
export async function onedriveAccess(secret) {
  const t = await token({ grant_type: "refresh_token", refresh_token: decrypt(secret) });
  return { accessToken: t.access_token, secret: t.refresh_token ? encrypt(t.refresh_token) : secret };
}

async function graph(accessToken, path, init = {}) {
  const res = await fetch(`${GRAPH}${path}`, { ...init, headers: { Authorization: `Bearer ${accessToken}`, ...(init.headers ?? {}) } });
  if (res.status === 204) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `OneDrive: ${body.error?.message ?? res.status}`);
  return body;
}

const safe = (s) => String(s).replace(/[\\/:*?"<>|#%]+/g, "-").trim().slice(0, 120) || "Untitled";

// Writes a small file (under 4 MB) to Apps/Esvyra/<folder>/<name>, replacing it.
export async function onedrivePut(accessToken, folder, name, content, type = "application/octet-stream") {
  const path = [folder, name].map(safe).map(encodeURIComponent).join("/");
  return graph(accessToken, `/me/drive/special/approot:/${path}:/content?@microsoft.graph.conflictBehavior=replace`, {
    method: "PUT",
    headers: { "Content-Type": type },
    body: content,
  });
}

export async function onedriveFolderUrl(accessToken) {
  const root = await graph(accessToken, "/me/drive/special/approot");
  return root?.webUrl ?? null;
}
