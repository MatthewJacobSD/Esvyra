import { prisma } from "../db.js";
import { adapterFor, verifyAccount } from "../lib/accounts/index.js";
import { broadcastToRoom } from "../realtime.js";
import { googleConfigured } from "../scheduler/google.js";
import { PUBLISHERS } from "../scheduler/publishers/index.js";
import { scheduleBrand, syncBrand } from "../scheduler/service.js";
import { queueUploads, unqueuedUploads } from "../scheduler/uploads.js";

// What each workflow type checks before it runs (preflight) and what it does.
// preflight(ctx) -> [{ ok, text }]; run(ctx) -> result JSON. ctx.log(level, message) writes the run log.
// Each step calls the same code the rest of Esvyra uses, so a run does exactly
// what the button for it would do.

const check = (ok, text) => ({ ok: Boolean(ok), text });

async function brandChecks(wf) {
  const b = wf.brand;
  if (!b) return [check(false, "Link a post scheduler brand.")];
  return [check(true, `Brand: ${b.name}`)];
}

export const STEPS = {
  "brand.sync": {
    async preflight({ workflow }) {
      const checks = await brandChecks(workflow);
      if (!workflow.brand) return checks;
      checks.push(check(googleConfigured, googleConfigured ? "Google is connected on the server." : "Google isn't connected on the server, so Drive can't be read."));
      const b = workflow.brand;
      checks.push(check(b.driveFolderId && b.sheetId, b.driveFolderId && b.sheetId ? "Drive folder and caption Sheet are set." : "Add the brand's Drive folder and caption Sheet in the Post scheduler."));
      return checks;
    },
    async run({ workflow, log }) {
      const report = await syncBrand(workflow.brand);
      log("info", `${report.filesInFolder} files in the folder, ${report.added} new in the queue, ${report.captionsUpdated} captions updated.`);
      if (report.missingCaption.length) log("warn", `${report.missingCaption.length} file(s) have no caption row: ${report.missingCaption.slice(0, 5).join(", ")}`);
      return { filesInFolder: report.filesInFolder, added: report.added, captionsUpdated: report.captionsUpdated, missingCaption: report.missingCaption.length };
    },
  },

  "brand.schedule": {
    async preflight({ workflow }) {
      const checks = await brandChecks(workflow);
      const b = workflow.brand;
      if (!b) return checks;
      checks.push(check(!b.paused, b.paused ? `${b.name} is paused in the Post scheduler.` : `${b.name} isn't paused.`));
      const pub = PUBLISHERS[b.publisher];
      checks.push(check(pub.configured(), pub.configured() ? `${pub.label} is connected.` : `${pub.label} isn't connected on the server.`));
      const queued = await prisma.socialPost.count({ where: { brandId: b.id, status: "QUEUED" } });
      checks.push(check(true, `${queued} post(s) waiting in the queue.`));
      return checks;
    },
    async run({ workflow, settings, log }) {
      const brand = await prisma.socialBrand.findUnique({ where: { id: workflow.brand.id }, include: { automation: true } });
      const r = await scheduleBrand(brand, { limit: settings.limit ?? 20 });
      log("info", `${r.scheduled} post(s) scheduled${r.failed ? `, ${r.failed} failed` : ""}.`);
      return { scheduled: r.scheduled, failed: r.failed };
    },
  },

  "media.queue": {
    async preflight({ workflow }) {
      const checks = await brandChecks(workflow);
      const b = workflow.brand;
      if (!b) return checks;
      const drive = await prisma.driveConnection.findUnique({ where: { workspaceId: workflow.workspaceId }, select: { workspaceId: true } });
      checks.push(check(drive, drive ? "Google Drive is connected for uploads." : "Connect Google Drive on the Uploads page first."));
      const waiting = await unqueuedUploads(b, { since: workflow.createdAt, take: 500 });
      checks.push(check(true, `${waiting.length} approved upload(s) waiting to be queued.`));
      return checks;
    },
    async run({ workflow, settings, log }) {
      const b = workflow.brand;
      const pick = await unqueuedUploads(b, { since: workflow.createdAt, take: settings.maxPerRun ?? 10 });
      if (!pick.length) {
        log("info", "No new approved uploads.");
        return { added: 0, skipped: 0 };
      }
      const r = await queueUploads(b, { submissionIds: pick.map((s) => s.id) });
      log("info", `${r.added} upload(s) added to ${b.name}'s queue.`);
      for (const s of r.skipped) log("warn", `Skipped an upload: ${s.reason}`);
      return { added: r.added, skipped: r.skipped.length };
    },
  },

  "accounts.verify": {
    async preflight({ workflow }) {
      if (workflow.accountId && !workflow.account) return [check(false, "The linked account was removed.")];
      const targets = await targetsFor(workflow);
      const checks = [check(targets.length > 0, targets.length ? `${targets.length} account(s) to check.` : "No connected accounts to check.")];
      const providers = [...new Set(targets.map((a) => a.provider))];
      for (const p of providers) {
        const ok = adapterFor(p)?.configured();
        checks.push(check(ok, ok ? `${p} sign-in is set up on the server.` : `${p} sign-in isn't set up on the server.`));
      }
      return checks;
    },
    async run({ workflow, log }) {
      const targets = await targetsFor(workflow);
      const problems = [];
      for (const a of targets) {
        const after = await verifyAccount(a);
        const ok = after?.status === "CONNECTED";
        log(ok ? "info" : "warn", `@${a.username}: ${ok ? "sign-in works" : `${after?.status ?? "missing"}${after?.lastError ? ` (${after.lastError})` : ""}`}`);
        if (!ok) problems.push(`@${a.username}`);
      }
      return { checked: targets.length, ok: targets.length - problems.length, problems };
    },
  },

  "chat.report": {
    async preflight({ workflow }) {
      if (!workflow.room) return [check(false, "Choose a chat room to post to.")];
      const brands = await prisma.socialBrand.count({ where: { workspaceId: workflow.workspaceId } });
      return [check(true, `Posts to #${workflow.room.name}.`), check(true, `${brands} brand(s) to report on.`)];
    },
    async run({ workflow, settings, log }) {
      const days = settings.days ?? 7;
      const since = new Date(Date.now() - days * 86400000);
      const brands = await prisma.socialBrand.findMany({ where: { workspaceId: workflow.workspaceId }, select: { id: true, name: true }, orderBy: { name: "asc" } });
      const ids = brands.map((b) => b.id);
      const [published, failed, scheduled] = await Promise.all([
        prisma.socialPost.groupBy({ by: ["brandId"], where: { brandId: { in: ids }, status: "PUBLISHED", publishedAt: { gte: since } }, _count: true }),
        prisma.socialPost.groupBy({ by: ["brandId"], where: { brandId: { in: ids }, status: "FAILED", updatedAt: { gte: since } }, _count: true }),
        prisma.socialPost.groupBy({ by: ["brandId"], where: { brandId: { in: ids }, status: "SCHEDULED" }, _count: true }),
      ]);
      const n = (rows, id) => rows.find((r) => r.brandId === id)?._count ?? 0;
      const lines = brands.map((b) => `• ${b.name}: ${n(published, b.id)} published, ${n(scheduled, b.id)} scheduled, ${n(failed, b.id)} failed`);
      const body = [`Posting report, last ${days} ${days === 1 ? "day" : "days"} (workflow "${workflow.name}")`, ...(lines.length ? lines : ["No brands in the Post scheduler yet."])].join("\n");
      const msg = await prisma.chatMessage.create({ data: { roomId: workflow.room.id, senderId: null, body } });
      await prisma.chatRoom.update({ where: { id: workflow.room.id }, data: { updatedAt: new Date() } });
      broadcastToRoom(workflow.room.id, "chat.message", { roomId: workflow.room.id, message: { id: msg.id, roomId: msg.roomId, body: msg.body, sender: null, createdAt: msg.createdAt } });
      log("info", `Posted the report to #${workflow.room.name}.`);
      return { brands: brands.length, messageId: msg.id };
    },
  },
};

async function targetsFor(workflow) {
  if (workflow.account) return workflow.account.status === "DISCONNECTED" ? [] : [workflow.account];
  return prisma.externalAccount.findMany({ where: { workspaceId: workflow.workspaceId, status: { not: "DISCONNECTED" } }, orderBy: { createdAt: "asc" }, take: 100 });
}
