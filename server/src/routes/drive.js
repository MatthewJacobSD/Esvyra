import { Router } from "express";
import { can } from "@esvyra/shared/roles";
import { prisma } from "../db.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import {
  authUrl,
  createFolders,
  driveConfigured,
  driveError,
  driveMockMode,
  isMockConnection,
  driveWithToken,
  exchangeCode,
  folderUrl,
  revoke,
} from "../lib/drive.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { MOCK_EMAIL, MOCK_TOKEN, mockDrive } from "../lib/mockDrive.js";
import { encrypt, sign, verify } from "../lib/secrets.js";

const appUrl = () => (process.env.APP_URL ?? "http://localhost:5173").replace(/\/$/, "");

// /api/workspaces/:workspaceId/drive
export const workspaceDrive = Router({ mergeParams: true });
workspaceDrive.use(requireUser, requireMember());

workspaceDrive.get("/", async (req, res) => {
  const c = await prisma.driveConnection.findUnique({
    where: { workspaceId: req.workspace.id },
    include: { connectedBy: true },
  });
  const manager = can(req.membership.role, "drive.manage");
  res.json({
    configured: driveConfigured() || driveMockMode(),
    mockMode: driveMockMode(),
    connected: Boolean(c),
    mock: isMockConnection(c),
    canManage: manager,
    // Only people who can manage Drive see which account and folder it uses.
    ...(c && manager
      ? {
          googleEmail: c.googleEmail,
          folderUrl: folderUrl(c.folderId),
          pendingFolderUrl: folderUrl(c.pendingFolderId),
          connectedBy: c.connectedBy?.name || c.connectedBy?.email || null,
          connectedAt: c.createdAt,
        }
      : {}),
  });
});

workspaceDrive.post("/connect", requirePermission("drive.manage"), async (req, res) => {
  if (driveMockMode()) {
    // No Google credentials: connect the mock Drive straight away, no OAuth.
    const folders = await createFolders(mockDrive(), req.workspace.name);
    const data = { connectedById: req.user.id, googleEmail: MOCK_EMAIL, refreshToken: MOCK_TOKEN, ...folders };
    await prisma.driveConnection.upsert({
      where: { workspaceId: req.workspace.id },
      create: { workspaceId: req.workspace.id, ...data },
      update: data,
    });
    await audit(null, req, "drive.connected", { targetLabel: MOCK_EMAIL });
    return res.json({ connected: true, mock: true });
  }
  const state = sign("drive-connect", { w: req.workspace.id, u: req.user.id }, 10 * 60);
  res.json({ url: authUrl(state, req.user.email) });
});

workspaceDrive.delete("/", requirePermission("drive.manage"), async (req, res) => {
  const c = await prisma.driveConnection.findUnique({ where: { workspaceId: req.workspace.id } });
  if (c) {
    await prisma.driveConnection.delete({ where: { workspaceId: req.workspace.id } });
    await revoke(c.refreshToken);
    await audit(null, req, "drive.disconnected", { targetLabel: c.googleEmail });
  }
  res.status(204).end();
});

// /api/drive/callback: Google sends the browser here after consent. No bearer
// token on this request, so the signed state says who started it.
export const driveCallback = Router();

driveCallback.get("/callback", async (req, res) => {
  const back = (status, message) => {
    const q = new URLSearchParams({ drive: status, ...(message ? { message } : {}) });
    res.redirect(303, `${appUrl()}/app/submissions?${q}`);
  };
  if (req.query.error) return back("cancelled");

  const state = verify("drive-connect", req.query.state);
  if (!state || !UUID.test(state.w ?? "") || !UUID.test(state.u ?? "")) {
    return back("error", "That link expired. Start the connection again.");
  }
  try {
    const membership = await prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId: state.w, userId: state.u } },
      include: { workspace: true, user: true },
    });
    if (!membership || !can(membership.role, "drive.manage")) {
      return back("error", "Only a CEO or Co-CEO can connect Google Drive.");
    }
    const { refreshToken, email } = await exchangeCode(String(req.query.code ?? ""));
    const drive = driveWithToken(refreshToken);
    const folders = await createFolders(drive, membership.workspace.name);

    const previous = await prisma.driveConnection.findUnique({ where: { workspaceId: state.w } });
    const data = { connectedById: state.u, googleEmail: email, refreshToken: encrypt(refreshToken), ...folders };
    await prisma.driveConnection.upsert({
      where: { workspaceId: state.w },
      create: { workspaceId: state.w, ...data },
      update: data,
    });
    // Revoking a token for the same Google account would also kill the new one.
    if (previous && previous.googleEmail !== email) await revoke(previous.refreshToken);
    await audit(null, { workspace: membership.workspace, user: membership.user }, "drive.connected", { targetLabel: email });
    back("connected");
  } catch (err) {
    const e = driveError(err);
    back("error", e.message);
  }
});
