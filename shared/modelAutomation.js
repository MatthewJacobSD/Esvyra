// Model automation: an AI model linked to the devices it lives on and to a
// scheduler brand (which posts through Metricool or Meta's official API).
// When the linked integration is active the automation picks up on its own and
// produces what each section below is set to. Used by the API (validation and
// the worker) and the app (forms and the stage rail).
//
// Out of scope by design: driving apps on the phones, creating or warming
// accounts, or anything that imitates a person using a phone. Devices are
// assigned so the team knows which phone runs which model; posting goes
// through the publisher's API.

export const SECTIONS = [
  { id: "sync", name: "Content intake", hint: "Pull new files and captions from the Drive folder and caption Sheet." },
  { id: "content", name: "Content rules", hint: "What kinds of posts the automation is allowed to schedule." },
  { id: "captions", name: "Captions", hint: "Text added around every caption before it goes out." },
  { id: "posting", name: "Posting", hint: "Schedule queued posts on the brand's cadence without anyone clicking." },
  { id: "devices", name: "Devices", hint: "How the assigned phones are shown while the model runs." },
];

export const RUN_INTERVALS = [30, 60, 180, 360, 720, 1440]; // minutes
export const MAX_HASHTAGS = 30;

export const DEFAULT_SETTINGS = {
  sync: { autoSync: true, everyMinutes: 60 },
  content: { mediaTypes: ["image", "video"], skipEmptyCaptions: true },
  captions: { prefix: "", suffix: "", hashtags: [] },
  posting: { autoSchedule: true, maxPerRun: 10 },
  devices: { markInUse: true },
};

const clip = (v, max) => String(v ?? "").trim().slice(0, max);

function tag(raw) {
  const t = String(raw ?? "").trim().replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
  return t ? t.slice(0, 60) : "";
}

// Turns any input into complete, valid settings. Returns { settings, errors }.
export function normalizeSettings(input = {}) {
  const errors = [];
  const src = input && typeof input === "object" ? input : {};
  const d = DEFAULT_SETTINGS;
  const pick = (k) => (src[k] && typeof src[k] === "object" ? src[k] : {});
  const bool = (v, fallback) => (typeof v === "boolean" ? v : fallback);

  const sync = pick("sync");
  const every = Number(sync.everyMinutes ?? d.sync.everyMinutes);
  if (!RUN_INTERVALS.includes(every)) errors.push(`Run every must be one of ${RUN_INTERVALS.join(", ")} minutes.`);

  const content = pick("content");
  const types = Array.isArray(content.mediaTypes) ? [...new Set(content.mediaTypes)].filter((t) => t === "image" || t === "video") : d.content.mediaTypes;
  if (!types.length) errors.push("Allow at least one of photos or videos.");

  const captions = pick("captions");
  const rawTags = Array.isArray(captions.hashtags) ? captions.hashtags : String(captions.hashtags ?? "").split(/[\s,]+/);
  const hashtags = [...new Set(rawTags.map(tag).filter(Boolean))];
  if (hashtags.length > MAX_HASHTAGS) errors.push(`Use ${MAX_HASHTAGS} hashtags or fewer.`);

  const posting = pick("posting");
  const maxPerRun = Number(posting.maxPerRun ?? d.posting.maxPerRun);
  if (!Number.isInteger(maxPerRun) || maxPerRun < 1 || maxPerRun > 50) errors.push("Posts per run must be between 1 and 50.");

  const devices = pick("devices");

  return {
    errors,
    settings: {
      sync: { autoSync: bool(sync.autoSync, d.sync.autoSync), everyMinutes: RUN_INTERVALS.includes(every) ? every : d.sync.everyMinutes },
      content: { mediaTypes: types.length ? types : d.content.mediaTypes, skipEmptyCaptions: bool(content.skipEmptyCaptions, d.content.skipEmptyCaptions) },
      captions: { prefix: clip(captions.prefix, 300), suffix: clip(captions.suffix, 300), hashtags: hashtags.slice(0, MAX_HASHTAGS) },
      posting: { autoSchedule: bool(posting.autoSchedule, d.posting.autoSchedule), maxPerRun: Number.isInteger(maxPerRun) ? Math.min(50, Math.max(1, maxPerRun)) : d.posting.maxPerRun },
      devices: { markInUse: bool(devices.markInUse, d.devices.markInUse) },
    },
  };
}

// Applies the caption section. Hashtags already in the caption aren't repeated.
export function styleCaption(caption, captions) {
  const c = captions ?? {};
  const body = String(caption ?? "").trim();
  const have = new Set((body.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((h) => h.slice(1).toLowerCase()));
  const tags = (c.hashtags ?? []).filter((h) => !have.has(h.toLowerCase())).map((h) => `#${h}`).join(" ");
  return [c.prefix, body, c.suffix, tags].map((s) => String(s ?? "").trim()).filter(Boolean).join("\n\n");
}

// Is a queued post allowed under the content section? Returns a reason when not.
export function contentBlock(post, content, kind) {
  const c = content ?? DEFAULT_SETTINGS.content;
  if (!c.mediaTypes.includes(kind)) return kind === "other" ? "Not a photo or video" : `${kind === "video" ? "Videos" : "Photos"} are turned off for this model`;
  if (c.skipEmptyCaptions && !String(post.caption ?? "").trim()) return "No caption";
  return null;
}

/**
 * The six Esvyra stages for one model automation, from facts the API gathers.
 * facts: { enabled, modelStatus, brand: {name, paused, publisher, aiGenerated, driveFolderId, sheetId} | null,
 *          publisherConfigured, integrationConnected, integrationName, devices: [{name, status}],
 *          lastRunAt, lastResult, nextRunAt }
 * Returns { state, stages: [{ letter, word, status: done|warn|fail|idle, text }] }.
 * state: live | dry-run | waiting | off
 */
export function automationStages(f) {
  const b = f.brand;
  const engage = !b
    ? { status: "fail", text: "Link a scheduler brand to post through." }
    : !f.publisherConfigured
      ? { status: "fail", text: `${b.publisherLabel ?? b.publisher} isn't connected on the server yet.` }
      : b.publisher === "DRY_RUN"
        ? { status: "warn", text: `${b.name} is in dry run: posts are recorded, nothing is published.` }
        : f.integrationName && !f.integrationConnected
          ? { status: "fail", text: f.integrationText ?? `Turn on ${f.integrationName} in Integrations to go live.` }
          : { status: "done", text: `Posting to ${b.name} through ${b.publisherLabel ?? b.publisher}.` };

  const online = f.devices.filter((d) => d.status !== "offline").length;
  const strategize = f.devices.length
    ? { status: online ? "done" : "warn", text: `${f.devices.length} phone${f.devices.length === 1 ? "" : "s"} assigned, ${online} online.` }
    : { status: "done", text: "Runs in the cloud. No phone assigned." };

  const issues = [];
  if (f.modelStatus !== "active") issues.push("set the model to Active");
  if (b?.paused) issues.push(`resume ${b.name} in the Scheduler`);
  if (b && (!b.driveFolderId || !b.sheetId)) issues.push("add the Drive folder and caption Sheet to the brand");
  const visualize = issues.length
    ? { status: "fail", text: `To run: ${issues.join(", ")}.` }
    : b && !b.aiGenerated
      ? { status: "warn", text: "Checks pass. The AI label is off for this brand." }
      : { status: "done", text: "Checks pass. Posts carry the AI label." };

  const r = f.lastResult;
  const yieldStage = !f.lastRunAt
    ? { status: "idle", text: "Hasn't run yet." }
    : r?.error
      ? { status: "fail", text: r.error }
      : { status: "done", text: `Last run: ${r?.added ?? 0} new, ${r?.scheduled ?? 0} scheduled, ${r?.skipped ?? 0} skipped.` };
  const report = f.lastRunAt ? { status: r?.error ? "warn" : "done", text: `Recorded ${new Date(f.lastRunAt).toLocaleString()}.` } : { status: "idle", text: "Results appear after the first run." };

  const blocked = engage.status === "fail" || visualize.status === "fail";
  const automate = !f.enabled
    ? { status: "idle", text: "Automation is off." }
    : blocked
      ? { status: "warn", text: "On, waiting for the checks above." }
      : { status: "done", text: f.nextRunAt ? `Next run ${new Date(f.nextRunAt).toLocaleString()}.` : "Runs on the next worker tick." };

  const state = !f.enabled ? "off" : blocked ? "waiting" : b.publisher === "DRY_RUN" ? "dry-run" : "live";
  const rows = [engage, strategize, visualize, yieldStage, report, automate];
  const words = [["E", "Engage"], ["S", "Strategize"], ["V", "Visualize"], ["Y", "Yield"], ["R", "Report"], ["A", "Automate"]];
  return { state, stages: rows.map((s, i) => ({ letter: words[i][0], word: words[i][1], ...s })) };
}

export const STATE_LABELS = {
  live: "Live",
  "dry-run": "Dry run",
  waiting: "Waiting",
  off: "Off",
};
