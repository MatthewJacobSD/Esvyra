import { Readable } from "node:stream";
import { prisma } from "../db.js";
import { driveFor, folderUrl } from "./drive.js";

// Keeps a copy of every brand's post schedule in the workspace's Google Drive team
// folder: "Esvyra · {workspace}/Post scheduler/{brand}.csv" and ".json".
// File ids are remembered (integration_connections, provider "drive-schedule") so
// each sync overwrites the same files instead of piling up copies.
const PROVIDER = "drive-schedule";
const FOLDER = "application/vnd.google-apps.folder";
const status = (err) => err?.response?.status ?? err?.status ?? err?.code;

const csvCell = (v) => {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const safeName = (name) => String(name).replace(/[\\/:*?"<>|]+/g, "-").trim() || "Brand";

function brandFiles(b) {
  const header = ["Scheduled for (UTC)", "Status", "File", "Caption", "Published at", "Views", "Error"];
  const rows = b.posts.map((p) => [p.scheduledFor?.toISOString() ?? "", p.status, p.fileName, p.caption, p.publishedAt?.toISOString() ?? "", p.views ?? "", p.error ?? ""]);
  const csv = "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const json = JSON.stringify(
    {
      brand: b.name,
      networks: b.networks,
      cadence: b.cadence,
      exportedAt: new Date().toISOString(),
      posts: b.posts.map(({ id, fileName, caption, status: s, scheduledFor, publishedAt, views }) => ({ id, fileName, caption, status: s, scheduledFor, publishedAt, views })),
    },
    null,
    2,
  );
  return [
    { key: `${b.id}.csv`, name: `${safeName(b.name)}.csv`, mimeType: "text/csv", content: csv },
    { key: `${b.id}.json`, name: `${safeName(b.name)}.json`, mimeType: "application/json", content: json },
  ];
}

const media = (f) => ({ mimeType: f.mimeType, body: Readable.from([Buffer.from(f.content, "utf8")]) });

async function writeFile(drive, folderId, fileId, f) {
  if (fileId) {
    try {
      await drive.files.update({ fileId, requestBody: { name: f.name, trashed: false }, media: media(f), fields: "id" });
      return fileId;
    } catch (err) {
      if (status(err) !== 404) throw err; // deleted in Drive: write a fresh one
    }
  }
  const res = await drive.files.create({ requestBody: { name: f.name, mimeType: f.mimeType, parents: [folderId] }, media: media(f), fields: "id" });
  return res.data.id;
}

async function runSync(workspaceId) {
  const conn = await prisma.driveConnection.findUnique({ where: { workspaceId } });
  if (!conn) return null;
  const drive = driveFor(conn);
  const row = await prisma.integrationConnection.findUnique({ where: { workspaceId_provider: { workspaceId, provider: PROVIDER } } });
  // A reconnected Drive gets a new team folder, so start over there.
  const prev = row?.meta?.rootId === conn.folderId ? row.meta : {};
  const files = { ...(prev.files ?? {}) };

  const brands = await prisma.socialBrand.findMany({
    where: { workspaceId },
    include: { posts: { orderBy: [{ scheduledFor: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take: 2000 } },
  });

  let folderId = prev.folderId;
  const ensureFolder = async () => {
    const res = await drive.files.create({ requestBody: { name: "Post scheduler", mimeType: FOLDER, parents: [conn.folderId] }, fields: "id" });
    folderId = res.data.id;
    for (const k of Object.keys(files)) delete files[k];
  };
  if (!folderId) await ensureFolder();

  const write = async (f) => {
    try {
      files[f.key] = await writeFile(drive, folderId, files[f.key], f);
    } catch (err) {
      if (status(err) !== 404) throw err;
      await ensureFolder(); // the folder itself was deleted
      files[f.key] = await writeFile(drive, folderId, null, f);
    }
  };
  for (const b of brands) for (const f of brandFiles(b)) await write(f);

  // Brands that were deleted: move their files to the Drive trash.
  const live = new Set(brands.flatMap((b) => [`${b.id}.csv`, `${b.id}.json`]));
  for (const [key, fileId] of Object.entries(files)) {
    if (live.has(key)) continue;
    await drive.files.update({ fileId, requestBody: { trashed: true }, fields: "id" }).catch(() => {});
    delete files[key];
  }

  const syncedAt = new Date().toISOString();
  const meta = { rootId: conn.folderId, folderId, files, lastSyncedAt: syncedAt, brands: brands.length };
  await prisma.integrationConnection.upsert({
    where: { workspaceId_provider: { workspaceId, provider: PROVIDER } },
    create: { workspaceId, provider: PROVIDER, accountLabel: conn.googleEmail, meta },
    update: { accountLabel: conn.googleEmail, meta },
  });
  return { brands: brands.length, syncedAt, folderUrl: folderUrl(folderId) };
}

// One sync at a time per workspace. Changes that land mid-sync trigger one more run.
const running = new Map();
export function syncScheduleToDrive(workspaceId) {
  const cur = running.get(workspaceId);
  if (cur) {
    cur.again = true;
    return cur.promise;
  }
  const entry = { again: false };
  entry.promise = (async () => {
    try {
      let result;
      do {
        entry.again = false;
        result = await runSync(workspaceId);
      } while (entry.again);
      return result;
    } finally {
      running.delete(workspaceId);
    }
  })();
  running.set(workspaceId, entry);
  return entry.promise;
}

// Fire-and-forget hook for scheduler changes.
export function queueScheduleSync(workspaceId) {
  syncScheduleToDrive(workspaceId).catch((err) => console.error("[drive] schedule sync failed:", err?.message ?? err));
}

export async function scheduleSyncState(workspaceId) {
  const row = await prisma.integrationConnection.findUnique({ where: { workspaceId_provider: { workspaceId, provider: PROVIDER } } });
  if (!row?.meta?.folderId) return null;
  return { lastSyncedAt: row.meta.lastSyncedAt ?? null, brands: row.meta.brands ?? 0, folderUrl: folderUrl(row.meta.folderId) };
}
