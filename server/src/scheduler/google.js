import { createSign } from "node:crypto";

// Google Drive + Sheets through a service account. Share the brand's Drive
// folders and caption Sheet with the service account's email (as Editor, so it
// can move posted files). No Google SDK: three REST calls and a signed JWT.

const SCOPES = "https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets.readonly";

function loadServiceAccount() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const json = JSON.parse(text);
    if (!json.client_email || !json.private_key) throw new Error("missing fields");
    return json;
  } catch (err) {
    console.error("[google] GOOGLE_SERVICE_ACCOUNT_JSON is not valid service-account JSON:", err.message);
    return null;
  }
}

const account = loadServiceAccount();
let cached = null; // { token, exp }

export const googleConfigured = Boolean(account);
export const googleServiceEmail = account?.client_email ?? null;

export class GoogleError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "GoogleError";
    this.status = status;
  }
}

async function accessToken() {
  if (!account) throw new GoogleError(503, "Google isn't connected. Set GOOGLE_SERVICE_ACCOUNT_JSON on the server.");
  if (cached && cached.exp - 60 > Date.now() / 1000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: account.client_email,
    scope: SCOPES,
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new GoogleError(502, `Google sign-in failed: ${body.error_description ?? body.error ?? res.status}`);
  cached = { token: body.access_token, exp: now + (body.expires_in ?? 3600) };
  return cached.token;
}

async function google(url, init = {}) {
  const token = await accessToken();
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (res.ok) return res;
  const body = await res.json().catch(() => ({}));
  const msg = body.error?.message ?? `HTTP ${res.status}`;
  if (res.status === 404) {
    throw new GoogleError(422, `Google can't find that file or folder. Share it with ${account.client_email}. (${msg})`);
  }
  if (res.status === 403) throw new GoogleError(422, `Google refused access: ${msg}`);
  throw new GoogleError(502, `Google API error: ${msg}`);
}

const DRIVE = "https://www.googleapis.com/drive/v3/files";
const SHARED = { supportsAllDrives: "true" };

// Media files directly inside a folder, oldest first (the order they go out in).
export async function listFolder(folderId) {
  const files = [];
  let pageToken;
  do {
    const q = new URLSearchParams({
      ...SHARED,
      includeItemsFromAllDrives: "true",
      q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`,
      fields: "nextPageToken, files(id, name, mimeType, createdTime, size)",
      orderBy: "createdTime",
      pageSize: "1000",
      ...(pageToken ? { pageToken } : {}),
    });
    const body = await (await google(`${DRIVE}?${q}`)).json();
    files.push(...body.files);
    pageToken = body.nextPageToken;
  } while (pageToken);
  return files;
}

// Column A: file name, column B: caption. Row numbers are 1-based like the Sheet.
export async function readCaptionSheet(sheetId, range = "A2:B") {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(range)}`;
  const body = await (await google(url)).json();
  const firstRow = Number(/\d+/.exec(range.split(":")[0])?.[0] ?? 1);
  return (body.values ?? []).map((cells, i) => ({ file: cells[0] ?? "", caption: cells[1] ?? "", row: firstRow + i }));
}

export async function moveFile(fileId, fromFolderId, toFolderId) {
  const q = new URLSearchParams({ ...SHARED, addParents: toFolderId, removeParents: fromFolderId, fields: "id" });
  await google(`${DRIVE}/${encodeURIComponent(fileId)}?${q}`, { method: "PATCH" });
}

// Streams a file's bytes, for the signed media URL Metricool and Meta fetch from.
export async function downloadFile(fileId) {
  const q = new URLSearchParams({ ...SHARED, alt: "media" });
  return google(`${DRIVE}/${encodeURIComponent(fileId)}?${q}`);
}
