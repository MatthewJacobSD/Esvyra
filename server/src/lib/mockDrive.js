import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

// A stand-in for Google Drive, used when the server has no Google credentials.
// It answers the same few calls drive.js makes (files.create, files.update,
// files.get) and keeps files on the server's disk, so uploads, review and
// previews all work end to end. Render's disk is wiped on each deploy, so this
// is for trying the flow, not for keeping files.
export const MOCK_TOKEN = "mock";
export const MOCK_EMAIL = "Mock Drive (on the server)";

const root = () => process.env.MOCK_DRIVE_DIR || join(tmpdir(), "esvyra-mock-drive");
const ID = /^mock_[0-9a-f-]{36}$/;

function notFound() {
  const err = new Error("File not found");
  err.status = 404;
  return err;
}

const metaPath = (id) => join(root(), `${id}.json`);
const blobPath = (id) => join(root(), `${id}.bin`);

async function readMeta(id) {
  if (!ID.test(String(id))) throw notFound();
  try {
    return JSON.parse(await readFile(metaPath(id), "utf8"));
  } catch {
    throw notFound();
  }
}

const writeMeta = (id, meta) => writeFile(metaPath(id), JSON.stringify(meta));

export function mockDrive() {
  return {
    files: {
      async create({ requestBody = {}, media }) {
        await mkdir(root(), { recursive: true });
        const id = `mock_${randomUUID()}`;
        const meta = {
          name: requestBody.name ?? "Untitled",
          mimeType: requestBody.mimeType ?? media?.mimeType ?? "application/octet-stream",
          parents: requestBody.parents ?? [],
          description: requestBody.description ?? null,
          trashed: false,
          createdAt: new Date().toISOString(),
        };
        if (media?.body) {
          try {
            await pipeline(media.body, createWriteStream(blobPath(id)));
          } catch (err) {
            await rm(blobPath(id), { force: true });
            throw err;
          }
        }
        await writeMeta(id, meta);
        return { data: { id } };
      },

      async update({ fileId, addParents, removeParents, requestBody = {}, media }) {
        const meta = await readMeta(fileId);
        if (typeof requestBody.name === "string") meta.name = requestBody.name;
        if (media?.body) await pipeline(media.body, createWriteStream(blobPath(fileId)));
        if (removeParents) meta.parents = meta.parents.filter((p) => !String(removeParents).split(",").includes(p));
        if (addParents) meta.parents.push(...String(addParents).split(","));
        if (typeof requestBody.trashed === "boolean") meta.trashed = requestBody.trashed;
        await writeMeta(fileId, meta);
        return { data: { id: fileId } };
      },

      async get({ fileId }, opts = {}) {
        const meta = await readMeta(fileId);
        if (meta.trashed) throw notFound();
        let size;
        try {
          size = (await stat(blobPath(fileId))).size;
        } catch {
          throw notFound();
        }
        const range = /^bytes=(\d*)-(\d*)$/.exec(opts.headers?.Range ?? "");
        if (range && size > 0 && (range[1] || range[2])) {
          let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
          let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
          if (start < size && start <= end) {
            return {
              status: 206,
              headers: {
                "content-length": String(end - start + 1),
                "content-range": `bytes ${start}-${end}/${size}`,
                "accept-ranges": "bytes",
              },
              data: createReadStream(blobPath(fileId), { start, end }),
            };
          }
        }
        return {
          status: 200,
          headers: { "content-length": String(size), "accept-ranges": "bytes" },
          data: createReadStream(blobPath(fileId)),
        };
      },
    },
  };
}
