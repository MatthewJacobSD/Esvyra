import { drive as driveApi } from "@googleapis/drive";
import { OAuth2Client } from "google-auth-library";
import { HttpError } from "./errors.js";
import { appUrl } from "./appUrl.js";
import { MOCK_TOKEN, mockDrive } from "./mockDrive.js";
import { decrypt, hasSecretKey } from "./secrets.js";

// Google Drive for team uploads. A CEO or Co-CEO connects their Google account
// once per workspace. We ask only for drive.file: Esvyra can see the folders and
// files it creates, and nothing else in that Drive.
export const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive.file", "openid", "email"];

const FOLDER = "application/vnd.google-apps.folder";

export function driveConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && hasSecretKey());
}

// With no Google credentials the server uses a mock Drive on its own disk, so
// the upload and review flow can be tried before Google is set up.
// DRIVE_MOCK=off turns that off.
{
  const missing = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "DRIVE_TOKEN_KEY"].filter((k) => !process.env[k]?.trim());
  if (missing.length) console.warn(`[drive] ${missing.join(", ")} not set; using the mock Drive instead of Google Drive.`);
}

export function driveMockMode() {
  return !driveConfigured() && process.env.DRIVE_MOCK !== "off";
}

export const isMockConnection = (connection) => connection?.refreshToken === MOCK_TOKEN;

export function redirectUri() {
  return process.env.GOOGLE_REDIRECT_URI ?? `${appUrl()}/api/drive/callback`;
}

function oauth() {
  if (!driveConfigured()) {
    throw new HttpError(503, "Google Drive isn't set up on this server yet");
  }
  return new OAuth2Client({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri: redirectUri(),
  });
}

export function authUrl(state, loginHint) {
  return oauth().generateAuthUrl({
    access_type: "offline",
    prompt: "consent", // always returns a refresh token
    scope: DRIVE_SCOPES,
    state,
    login_hint: loginHint || undefined,
  });
}

// Trades the OAuth code for tokens and returns the refresh token and account email.
export async function exchangeCode(code) {
  const client = oauth();
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) throw new HttpError(400, "Google didn't return offline access. Try connecting again.");
  const granted = String(tokens.scope ?? "").split(" ");
  if (!granted.includes(DRIVE_SCOPES[0])) {
    throw new HttpError(400, "Esvyra needs permission to add files to Drive. Tick the Drive box when connecting.");
  }
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID });
  return { refreshToken: tokens.refresh_token, email: ticket.getPayload()?.email ?? "unknown" };
}

export function driveWithToken(refreshToken) {
  const client = oauth();
  client.setCredentials({ refresh_token: refreshToken });
  return driveApi({ version: "v3", auth: client });
}

export function driveFor(connection) {
  if (!connection) throw new HttpError(409, "Google Drive isn't connected for this workspace yet");
  if (isMockConnection(connection)) return mockDrive();
  return driveWithToken(decrypt(connection.refreshToken));
}

export async function revoke(refreshTokenEncrypted) {
  if (refreshTokenEncrypted === MOCK_TOKEN || !driveConfigured()) return;
  try {
    await oauth().revokeToken(decrypt(refreshTokenEncrypted));
  } catch {
    // Already revoked or expired: nothing to undo.
  }
}

// Turns Google API failures into messages a person can act on.
export function driveError(err) {
  if (err instanceof HttpError) return err;
  const status = err?.response?.status ?? err?.status;
  const reason = err?.response?.data?.error ?? err?.message ?? "";
  if (reason === "invalid_grant" || /invalid_grant/.test(String(reason))) {
    return new HttpError(409, "Google Drive access was removed. A CEO or Co-CEO needs to reconnect Drive.");
  }
  if (status === 404) return new HttpError(404, "That file is no longer in Google Drive");
  if (status === 403) return new HttpError(502, "Google Drive refused the request. Check the connected account still has space.");
  console.error("[drive]", status, reason);
  return new HttpError(502, "Google Drive didn't respond. Try again in a moment.");
}

export const teamFolderName = (workspaceName) => `Esvyra · ${workspaceName}`;

// Keeps the Drive folder name in step with the workspace name.
export async function renameTeamFolder(drive, folderId, workspaceName) {
  await drive.files.update({ fileId: folderId, requestBody: { name: teamFolderName(workspaceName) }, fields: "id" });
}

export async function createFolders(drive, workspaceName) {
  const root = await drive.files.create({
    requestBody: { name: teamFolderName(workspaceName), mimeType: FOLDER },
    fields: "id",
  });
  const pending = await drive.files.create({
    requestBody: { name: "Pending review", mimeType: FOLDER, parents: [root.data.id] },
    fields: "id",
  });
  return { folderId: root.data.id, pendingFolderId: pending.data.id };
}

export async function uploadFile(drive, { name, mimeType, body, parent, description }) {
  const res = await drive.files.create({
    requestBody: { name, mimeType, parents: [parent], description },
    media: { mimeType, body },
    fields: "id",
  });
  return res.data.id;
}

export async function moveFile(drive, fileId, from, to) {
  await drive.files.update({ fileId, addParents: to, removeParents: from, fields: "id" });
}

export async function trashFile(drive, fileId) {
  try {
    await drive.files.update({ fileId, requestBody: { trashed: true }, fields: "id" });
  } catch (err) {
    if ((err?.response?.status ?? err?.status) !== 404) throw err;
  }
}

// Streams a file's bytes, passing Range through so videos can seek.
export async function streamFile(drive, fileId, range) {
  return drive.files.get(
    { fileId, alt: "media" },
    { responseType: "stream", headers: range ? { Range: range } : {} },
  );
}

export function folderUrl(id) {
  if (String(id).startsWith("mock_")) return null;
  return `https://drive.google.com/drive/folders/${id}`;
}
