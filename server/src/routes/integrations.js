import { Router } from "express";
import { can } from "@esvyra/shared/roles";
import { prisma } from "../db.js";
import { appUrl } from "../lib/appUrl.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { isMockConnection } from "../lib/drive.js";
import { HttpError } from "../lib/errors.js";
import { INTEGRATIONS, integrationById, isConfigured, missingEnv } from "../lib/integrations.js";
import { onedriveAccess, onedriveAuthUrl, onedriveExchange, onedriveFolderUrl, onedrivePut } from "../lib/onedrive.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { sign, verify } from "../lib/secrets.js";
import { stripe } from "../lib/stripe.js";

// /api/workspaces/:workspaceId/integrations
export const integrations = Router({ mergeParams: true });
integrations.use(requireUser, requireMember());

integrations.get("/", async (req, res) => {
  const [rows, drive] = await Promise.all([
    prisma.integrationConnection.findMany({ where: { workspaceId: req.workspace.id }, include: { connectedBy: true } }),
    prisma.driveConnection.findUnique({ where: { workspaceId: req.workspace.id } }),
  ]);
  const byId = new Map(rows.map((r) => [r.provider, r]));
  const manager = can(req.membership.role, "integrations.manage");
  res.json({
    canManage: manager,
    integrations: INTEGRATIONS.map((i) => {
      const configured = isConfigured(i);
      const row = byId.get(i.id);
      const connected = i.id === "google-drive" ? Boolean(drive && !isMockConnection(drive)) : Boolean(row) && configured;
      return {
        id: i.id,
        name: i.name,
        category: i.category,
        kind: i.kind,
        description: i.description,
        configured,
        connected,
        account: i.id === "google-drive" ? (connected ? drive.googleEmail : null) : row?.accountLabel || null,
        connectedAt: i.id === "google-drive" ? drive?.createdAt ?? null : row?.createdAt ?? null,
        // Variable names, never values, and only for people who can act on them.
        missing: manager && !configured ? missingEnv(i) : [],
      };
    }),
  });
});

// Cheap live checks for providers where one is available.
async function verifyKey(id) {
  if (id === "stripe" && stripe) {
    await stripe.balance.retrieve().catch((err) => {
      throw new HttpError(502, `Stripe rejected the key: ${err.message}`);
    });
  }
  if (id === "telegram") {
    const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/getMe`).then((x) => x.json()).catch(() => null);
    if (!r?.ok) throw new HttpError(502, "Telegram rejected the bot token");
    return `@${r.result.username}`;
  }
  return "";
}

integrations.post("/:id/connect", requirePermission("integrations.manage"), async (req, res) => {
  const i = integrationById(req.params.id);
  if (!i) throw new HttpError(404, "Unknown integration");
  if (!isConfigured(i)) {
    throw new HttpError(409, `${i.name} isn't set up on the server yet. Add ${missingEnv(i).join(", ")} to the server environment, then try again.`);
  }
  if (i.id === "google-drive") throw new HttpError(409, "Connect Google Drive from Uploads.");
  if (i.id === "onedrive") {
    const state = sign("onedrive-connect", { w: req.workspace.id, u: req.user.id }, 10 * 60);
    return res.json({ url: onedriveAuthUrl(state, req.user.email) });
  }
  const label = await verifyKey(i.id);
  await prisma.integrationConnection.upsert({
    where: { workspaceId_provider: { workspaceId: req.workspace.id, provider: i.id } },
    create: { workspaceId: req.workspace.id, provider: i.id, accountLabel: label, connectedById: req.user.id },
    update: { accountLabel: label, connectedById: req.user.id },
  });
  await audit(null, req, "integration.connected", { targetLabel: i.name });
  res.json({ connected: true });
});

integrations.delete("/:id", requirePermission("integrations.manage"), async (req, res) => {
  const i = integrationById(req.params.id);
  if (!i) throw new HttpError(404, "Unknown integration");
  const { count } = await prisma.integrationConnection.deleteMany({ where: { workspaceId: req.workspace.id, provider: i.id } });
  if (count) await audit(null, req, "integration.disconnected", { targetLabel: i.name });
  res.status(204).end();
});

// Push this workspace's post schedule to OneDrive now.
integrations.post("/onedrive/sync", requirePermission("scheduler.publish"), async (req, res) => {
  const result = await syncScheduleToOneDrive(req.workspace.id);
  if (!result) throw new HttpError(409, "Connect OneDrive first");
  res.json(result);
});

// /api/onedrive/callback: Microsoft sends the browser here after consent.
export const onedriveCallback = Router();
onedriveCallback.get("/callback", async (req, res) => {
  const back = (status, message) => res.redirect(303, `${appUrl()}/app/integrations?${new URLSearchParams({ onedrive: status, ...(message ? { message } : {}) })}`);
  if (req.query.error) return back("cancelled");
  const state = verify("onedrive-connect", req.query.state);
  if (!state || !UUID.test(state.w ?? "") || !UUID.test(state.u ?? "")) return back("error", "That link expired. Start the connection again.");
  try {
    const m = await prisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId: state.w, userId: state.u } } });
    if (!m || !can(m.role, "integrations.manage")) return back("error", "Only a CEO or Co-CEO can connect OneDrive.");
    const { secret, account } = await onedriveExchange(String(req.query.code ?? ""));
    await prisma.integrationConnection.upsert({
      where: { workspaceId_provider: { workspaceId: state.w, provider: "onedrive" } },
      create: { workspaceId: state.w, provider: "onedrive", accountLabel: account, secret, connectedById: state.u },
      update: { accountLabel: account, secret, connectedById: state.u },
    });
    await prisma.auditEvent.create({ data: { workspaceId: state.w, actorId: state.u, action: "integration.connected", targetLabel: "OneDrive" } });
    syncScheduleToOneDrive(state.w).catch((err) => console.error("[onedrive] first sync failed:", err.message));
    back("connected");
  } catch (err) {
    console.error("[onedrive] callback failed:", err.message);
    back("error", err.message);
  }
});

const csvCell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Writes one CSV and one JSON file per brand to Apps/Esvyra/Post scheduler.
// Best effort from the scheduler: returns null when OneDrive isn't connected.
export async function syncScheduleToOneDrive(workspaceId) {
  const conn = await prisma.integrationConnection.findUnique({ where: { workspaceId_provider: { workspaceId, provider: "onedrive" } } });
  if (!conn?.secret) return null;
  const { accessToken, secret } = await onedriveAccess(conn.secret);
  if (secret !== conn.secret) await prisma.integrationConnection.update({ where: { id: conn.id }, data: { secret } });

  const brands = await prisma.socialBrand.findMany({
    where: { workspaceId },
    include: { posts: { orderBy: [{ scheduledFor: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: 2000 } },
  });
  const header = ["Scheduled for (UTC)", "Status", "File", "Caption", "Published at", "Views", "Error"];
  for (const b of brands) {
    const rows = b.posts.map((p) => [p.scheduledFor?.toISOString() ?? "", p.status, p.fileName, p.caption, p.publishedAt?.toISOString() ?? "", p.views ?? "", p.error ?? ""]);
    const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    await onedrivePut(accessToken, "Post scheduler", `${b.name}.csv`, `﻿${csv}`, "text/csv; charset=utf-8");
    await onedrivePut(
      accessToken,
      "Post scheduler",
      `${b.name}.json`,
      JSON.stringify({ brand: b.name, networks: b.networks, cadence: b.cadence, exportedAt: new Date().toISOString(), posts: b.posts.map(({ id, fileName, caption, status, scheduledFor, publishedAt, views }) => ({ id, fileName, caption, status, scheduledFor, publishedAt, views })) }, null, 2),
      "application/json",
    );
  }
  const folderUrl = await onedriveFolderUrl(accessToken).catch(() => null);
  const syncedAt = new Date();
  await prisma.integrationConnection.update({ where: { id: conn.id }, data: { meta: { lastSyncedAt: syncedAt.toISOString(), folderUrl, brands: brands.length } } });
  return { brands: brands.length, syncedAt, folderUrl };
}

// Fire-and-forget hook for scheduler changes.
export function queueOneDriveSync(workspaceId) {
  syncScheduleToOneDrive(workspaceId).catch((err) => console.error("[onedrive] sync failed:", err.message));
}
