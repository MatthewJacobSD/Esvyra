import { publishBlocker } from "@esvyra/shared/accounts";
import { automationStages, contentBlock, normalizeSettings } from "@esvyra/shared/modelAutomation";
import { mediaKind } from "@esvyra/shared/scheduler";
import { prisma } from "../db.js";
import { INTEGRATIONS, isConfigured } from "../lib/integrations.js";
import { googleConfigured } from "./google.js";
import { PUBLISHERS } from "./publishers/index.js";
import { scheduleBrand, syncBrand } from "./service.js";

// Model automations: each AI model can be linked to a scheduler brand and to the
// phones it lives on. Once the brand's integration is on, the worker runs the
// model's sections on their own: pull new content, apply the content rules,
// schedule on the brand's cadence (captions styled at publish time).
// Nothing here drives an app on a phone; posting goes through the publisher.

const integrationIds = new Set(INTEGRATIONS.map((i) => i.id));

// For Meta, the brand's networks (instagram / facebook) must each be turned on in Integrations.
async function integrationState(workspaceId, brand) {
  if (!brand || brand.publisher !== "META") return { name: null, connected: true };
  let needed = brand.networks.filter((id) => integrationIds.has(id));
  // Instagram through a connected account needs that account, not the workspace switch.
  if (brand.accountId && needed.includes("instagram")) {
    const account = await prisma.externalAccount.findUnique({ where: { id: brand.accountId } });
    const blocker = publishBlocker(account);
    if (blocker) return { name: account?.username ? `@${account.username}` : "the linked Instagram account", connected: false, text: blocker };
    needed = needed.filter((id) => id !== "instagram");
  }
  if (!needed.length) return { name: null, connected: true };
  const rows = await prisma.integrationConnection.findMany({ where: { workspaceId, provider: { in: needed } }, select: { provider: true } });
  const on = new Set(rows.map((r) => r.provider));
  const missing = INTEGRATIONS.filter((i) => needed.includes(i.id) && (!on.has(i.id) || !isConfigured(i)));
  return { name: missing.map((i) => i.name).join(" and ") || null, connected: missing.length === 0 };
}

export function nextRunAt(auto, settings) {
  if (!auto?.enabled) return null;
  if (!auto.lastRunAt) return null;
  return new Date(new Date(auto.lastRunAt).getTime() + settings.sync.everyMinutes * 60000);
}

// Everything the stage rail needs, for one model. `creator` must include devices + automation.brand.
export async function describe(creator) {
  const auto = creator.automation;
  const { settings } = normalizeSettings(auto?.settings);
  const brand = auto?.brand ?? null;
  const integ = await integrationState(creator.workspaceId, brand);
  const devices = (creator.devices ?? []).map((l) => l.device);
  const { state, stages } = automationStages({
    enabled: Boolean(auto?.enabled),
    modelStatus: creator.status,
    brand: brand && { ...brand, publisherLabel: PUBLISHERS[brand.publisher]?.label },
    publisherConfigured: brand ? PUBLISHERS[brand.publisher].configured() : false,
    integrationConnected: integ.connected,
    integrationName: integ.name,
    integrationText: integ.text,
    devices,
    lastRunAt: auto?.lastRunAt ?? null,
    lastResult: auto?.lastResult ?? null,
    nextRunAt: nextRunAt(auto, settings),
  });
  return {
    state,
    stages,
    enabled: Boolean(auto?.enabled),
    brandId: brand?.id ?? null,
    brandName: brand?.name ?? null,
    deviceIds: devices.map((d) => d.id),
    settings,
    lastRunAt: auto?.lastRunAt ?? null,
    lastResult: auto?.lastResult ?? null,
    nextRunAt: nextRunAt(auto, settings),
  };
}

export const creatorInclude = {
  devices: { include: { device: true }, orderBy: { createdAt: "asc" } },
  automation: { include: { brand: true } },
};

// Assigned phones show "In use" while a model is actually running on them
// (live or dry run), and go back to "Online" when none is. Offline phones are left alone.
export async function syncDeviceStatus(workspaceId) {
  const creators = await prisma.creator.findMany({ where: { workspaceId, devices: { some: {} } }, include: creatorInclude });
  const busy = new Set();
  const linked = new Set();
  for (const c of creators) {
    const ids = c.devices.map((l) => l.deviceId);
    ids.forEach((id) => linked.add(id));
    if (!c.automation?.enabled) continue;
    const info = await describe(c);
    if ((info.state === "live" || info.state === "dry-run") && info.settings.devices.markInUse) ids.forEach((id) => busy.add(id));
  }
  if (busy.size) await prisma.device.updateMany({ where: { workspaceId, id: { in: [...busy] }, status: "online" }, data: { status: "busy" } });
  const free = [...linked].filter((id) => !busy.has(id));
  if (free.length) await prisma.device.updateMany({ where: { workspaceId, id: { in: free }, status: "busy" }, data: { status: "online" } });
}

// Skip queued posts the content section doesn't allow, so they never get a slot.
async function applyContentRules(brand, content) {
  const queued = await prisma.socialPost.findMany({
    where: { brandId: brand.id, status: "QUEUED" },
    select: { id: true, caption: true, mimeType: true, fileName: true },
    take: 500,
  });
  let skipped = 0;
  for (const p of queued) {
    const reason = contentBlock(p, content, mediaKind(p.mimeType, p.fileName));
    if (!reason) continue;
    const r = await prisma.socialPost.updateMany({ where: { id: p.id, status: "QUEUED" }, data: { status: "SKIPPED", error: `Model automation: ${reason}` } });
    skipped += r.count;
  }
  return skipped;
}

// Runs one model's automation now, if its checks pass. Returns the stored result,
// or { ran: false, reason } when something still blocks it.
export async function runAutomation(creatorId) {
  const creator = await prisma.creator.findUnique({ where: { id: creatorId }, include: creatorInclude });
  if (!creator?.automation) return null;
  const info = await describe(creator);
  const auto = creator.automation;
  if (info.state === "off" || info.state === "waiting") {
    const blocker = info.stages.find((s) => s.status === "fail");
    return { ran: false, reason: blocker?.text ?? "Automation is off." };
  }

  const brand = auto.brand;
  const { settings } = info;
  const result = { ran: true, added: 0, scheduled: 0, skipped: 0, failed: 0, notes: [] };
  try {
    if (settings.sync.autoSync) {
      if (googleConfigured) {
        const report = await syncBrand(brand);
        result.added = report.added;
        if (report.missingCaption.length) result.notes.push(`${report.missingCaption.length} file(s) have no caption row`);
      } else {
        result.notes.push("Google isn't connected on the server, so new files weren't pulled");
      }
    }
    result.skipped = await applyContentRules(brand, settings.content);
    if (settings.posting.autoSchedule) {
      const fresh = await prisma.socialBrand.findUnique({ where: { id: brand.id }, include: { automation: true } });
      const r = await scheduleBrand(fresh, { limit: settings.posting.maxPerRun });
      result.scheduled = r.scheduled;
      result.failed = r.failed;
    }
  } catch (err) {
    result.error = err.message;
  }
  await prisma.creatorAutomation.update({ where: { id: auto.id }, data: { lastRunAt: new Date(), lastResult: result } });
  await syncDeviceStatus(creator.workspaceId).catch((err) => console.warn("[automations] device status:", err.message));
  console.info(`[automations] ${creator.name}: ${result.error ?? `${result.added} new, ${result.scheduled} scheduled, ${result.skipped} skipped`}`);
  return result;
}

// Called from the scheduler worker each minute.
export async function runDueAutomations(now = new Date()) {
  const autos = await prisma.creatorAutomation.findMany({
    where: { enabled: true, brandId: { not: null }, creator: { status: "active" } },
    select: { creatorId: true, settings: true, lastRunAt: true },
    orderBy: { lastRunAt: { sort: "asc", nulls: "first" } },
    take: 50,
  });
  for (const a of autos) {
    const every = normalizeSettings(a.settings).settings.sync.everyMinutes;
    if (a.lastRunAt && now - a.lastRunAt < every * 60000) continue;
    try {
      await runAutomation(a.creatorId);
    } catch (err) {
      console.error("[automations] run failed:", err);
    }
  }
}
