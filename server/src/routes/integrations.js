import { Router } from "express";
import { providerById } from "@esvyra/shared/accounts";
import { can } from "@esvyra/shared/roles";
import { prisma } from "../db.js";
import { requireMember, requireUser } from "../lib/auth.js";
import { driveError, isMockConnection } from "../lib/drive.js";
import { HttpError } from "../lib/errors.js";
import { INTEGRATIONS, integrationById, isConfigured, missingEnv } from "../lib/integrations.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { syncDeviceStatus } from "../scheduler/automations.js";
import { scheduleSyncState, syncScheduleToDrive } from "../lib/scheduleSync.js";
import { stripe } from "../lib/stripe.js";

// /api/workspaces/:workspaceId/integrations
export const integrations = Router({ mergeParams: true });
integrations.use(requireUser, requireMember());

integrations.get("/", async (req, res) => {
  const [rows, drive, scheduleSync, accountCounts] = await Promise.all([
    prisma.integrationConnection.findMany({ where: { workspaceId: req.workspace.id }, include: { connectedBy: true } }),
    prisma.driveConnection.findUnique({ where: { workspaceId: req.workspace.id } }),
    scheduleSyncState(req.workspace.id),
    prisma.externalAccount.groupBy({ by: ["provider"], where: { workspaceId: req.workspace.id, status: "CONNECTED" }, _count: true }),
  ]);
  const accountsBy = new Map(accountCounts.map((r) => [r.provider, r._count]));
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
        ...(i.id === "google-drive" ? { scheduleSync } : {}),
        // Providers whose accounts are connected one by one on the Accounts page.
        ...(providerById(i.id) ? { accounts: accountsBy.get(i.id) ?? 0 } : {}),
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
  const label = await verifyKey(i.id);
  await prisma.integrationConnection.upsert({
    where: { workspaceId_provider: { workspaceId: req.workspace.id, provider: i.id } },
    create: { workspaceId: req.workspace.id, provider: i.id, accountLabel: label, connectedById: req.user.id },
    update: { accountLabel: label, connectedById: req.user.id },
  });
  await audit(null, req, "integration.connected", { targetLabel: i.name });
  // Models linked to a brand on this integration start running on their own.
  await syncDeviceStatus(req.workspace.id).catch((err) => console.warn("[automations] device status:", err.message));
  res.json({ connected: true });
});

integrations.delete("/:id", requirePermission("integrations.manage"), async (req, res) => {
  const i = integrationById(req.params.id);
  if (!i) throw new HttpError(404, "Unknown integration");
  const { count } = await prisma.integrationConnection.deleteMany({ where: { workspaceId: req.workspace.id, provider: i.id } });
  if (count) await audit(null, req, "integration.disconnected", { targetLabel: i.name });
  if (count) await syncDeviceStatus(req.workspace.id).catch((err) => console.warn("[automations] device status:", err.message));
  res.status(204).end();
});

// Copy this workspace's post schedule to its Google Drive team folder now.
integrations.post("/google-drive/sync-schedule", requirePermission("scheduler.publish"), async (req, res) => {
  const result = await syncScheduleToDrive(req.workspace.id).catch((err) => {
    throw driveError(err);
  });
  if (!result) throw new HttpError(409, "Connect Google Drive in Uploads first");
  res.json(result);
});
