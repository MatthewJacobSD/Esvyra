// Post scheduler logic shared by the API and the web app.
//
// A brand's queue comes from a Drive folder (the media) and a Sheet (one caption
// per file name). The cadence ramps posting up gradually: N posts on the first
// day, a few more each day after, up to a daily maximum, a fixed gap apart.
//
// Everything here is pure: no network, no clock reads except the `from` you pass.

import { styleCaption } from "./modelAutomation.js";

export const DEFAULT_CADENCE = {
  startPerDay: 1, // posts on the first day of the ramp
  rampBy: 1, // extra posts per day after that
  maxPerDay: 6, // ceiling once the ramp has finished
  gapHours: 3, // hours between posts on the same day
  firstPostAt: "08:00", // local time of the first post each day
  timezone: "Europe/Amsterdam",
};

// Shown on a post when the brand marks its content as AI-generated.
export const DEFAULT_AI_LABEL = "Made with AI";

// Meta rejects scheduled times less than 10 minutes ahead, so keep a margin.
export const MIN_LEAD_MINUTES = 15;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function validateCadence(c) {
  const errors = [];
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!int(c.startPerDay, 1, 24)) errors.push("Posts on day one must be a whole number from 1 to 24.");
  if (!int(c.rampBy, 0, 24)) errors.push("Daily increase must be a whole number from 0 to 24.");
  if (!int(c.maxPerDay, 1, 24)) errors.push("Daily maximum must be a whole number from 1 to 24.");
  if (!(typeof c.gapHours === "number" && c.gapHours >= 0.5 && c.gapHours <= 24)) {
    errors.push("Gap between posts must be between 0.5 and 24 hours.");
  }
  if (!TIME_RE.test(c.firstPostAt ?? "")) errors.push("First post time must look like 08:00.");
  if (!isValidTimeZone(c.timezone)) errors.push("Time zone is not recognised.");
  if (errors.length) return errors;

  if (c.startPerDay > c.maxPerDay) errors.push("Posts on day one can't be more than the daily maximum.");
  const [h, m] = c.firstPostAt.split(":").map(Number);
  const lastMinute = h * 60 + m + (c.maxPerDay - 1) * c.gapHours * 60;
  if (lastMinute >= 24 * 60) {
    errors.push(
      `${c.maxPerDay} posts ${c.gapHours}h apart starting at ${c.firstPostAt} run past midnight. ` +
        "Start earlier, lower the maximum, or shorten the gap.",
    );
  }
  return errors;
}

export function isValidTimeZone(tz) {
  if (typeof tz !== "string" || !tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// Posts allowed on the given day of the ramp (day 0 is the first day).
export function postsOnDay(c, dayIndex) {
  return Math.min(c.maxPerDay, c.startPerDay + c.rampBy * Math.max(0, dayIndex));
}

// The ramp as a list, for previews: [{ day: 1, posts: 1 }, ...].
export function rampPreview(c, days = 10) {
  return Array.from({ length: days }, (_, i) => ({ day: i + 1, posts: postsOnDay(c, i) }));
}

// ---------- Time zones without a library ----------

// Offset of `tz` from UTC at the given instant, in minutes.
function tzOffsetMinutes(date, tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

// "2026-12-04T08:00" in `tz` -> Date (UTC instant). Handles DST changes.
export function zonedToUtc(local, tz) {
  const [d, t] = local.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  let off = tzOffsetMinutes(new Date(guess), tz);
  let utc = guess - off * 60000;
  const off2 = tzOffsetMinutes(new Date(utc), tz);
  if (off2 !== off) utc = guess - off2 * 60000;
  return new Date(utc);
}

// Date (UTC instant) -> "YYYY-MM-DD" in `tz`.
export function localDate(date, tz) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function addDays(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

// ---------- Slots ----------

/**
 * Free posting slots from `from` onwards.
 * - rampStart: "YYYY-MM-DD", the brand's first posting day (defaults to today).
 * - taken: ISO strings of slots already used by scheduled or published posts.
 * Returns [{ at: Date, local: "YYYY-MM-DDTHH:mm", day: 1-based ramp day }].
 */
export function buildSlots(c, { from, count, rampStart, taken = [], maxDays = 400 }) {
  const earliest = from.getTime() + MIN_LEAD_MINUTES * 60000;
  const today = localDate(from, c.timezone);
  let start = rampStart && rampStart <= today ? rampStart : today;
  // A brand that hasn't posted yet starts its ramp on the first day it can still post.
  if (!rampStart && zonedToUtc(`${today}T${c.firstPostAt}`, c.timezone).getTime() < earliest) {
    start = addDays(today, 1);
  }
  const takenSet = new Set(taken.map((t) => new Date(t).toISOString()));
  const [h0, m0] = c.firstPostAt.split(":").map(Number);

  const slots = [];
  for (let offset = daysBetween(start, today); slots.length < count && offset < maxDays; offset++) {
    const day = addDays(start, offset);
    const n = postsOnDay(c, offset);
    for (let i = 0; i < n && slots.length < count; i++) {
      const mins = h0 * 60 + m0 + Math.round(i * c.gapHours * 60);
      const local = `${day}T${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
      const at = zonedToUtc(local, c.timezone);
      if (at.getTime() < earliest || takenSet.has(at.toISOString())) continue;
      slots.push({ at, local, day: offset + 1 });
    }
  }
  return slots;
}

// ---------- Matching media to captions ----------

// "Beach Day 01.JPG" -> "beach day 01". Sheet rows may include or omit the extension.
export function fileKey(name) {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.(jpe?g|png|webp|gif|heic|mp4|mov|m4v|webm)$/i, "")
    .replace(/\s+/g, " ");
}

export function mediaKind(mimeType = "", name = "") {
  if (mimeType.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(name)) return "video";
  if (mimeType.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic)$/i.test(name)) return "image";
  return "other";
}

/**
 * files: [{ id, name, mimeType }], rows: [{ file, caption, row }]
 * Returns which files have a caption, which don't, and which sheet rows point at nothing.
 */
export function matchCaptions(files, rows) {
  const byKey = new Map();
  const duplicateRows = [];
  for (const r of rows) {
    const k = fileKey(r.file);
    if (!k) continue;
    if (byKey.has(k)) duplicateRows.push(r);
    else byKey.set(k, r);
  }
  const matched = [];
  const missingCaption = [];
  const unsupported = [];
  const used = new Set();
  for (const f of files) {
    if (mediaKind(f.mimeType, f.name) === "other") {
      unsupported.push(f);
      continue;
    }
    const r = byKey.get(fileKey(f.name));
    if (r) used.add(fileKey(f.name));
    if (r && String(r.caption ?? "").trim()) {
      matched.push({ file: f, caption: String(r.caption).trim(), row: r.row });
    } else {
      missingCaption.push(f);
    }
  }
  const orphanRows = [...byKey.entries()].filter(([k]) => !used.has(k)).map(([, r]) => r);
  return { matched, missingCaption, unsupported, orphanRows, duplicateRows };
}

// ---------- Disclosure ----------

// Adds the AI label to the end of a caption once. Leaves captions alone when off.
export function withDisclosure(caption, { aiGenerated, label = DEFAULT_AI_LABEL }) {
  const text = String(caption ?? "").trim();
  if (!aiGenerated) return text;
  const tag = `#AIgenerated · ${label || DEFAULT_AI_LABEL}`;
  if (text.toLowerCase().includes("#aigenerated")) return text;
  return text ? `${text}\n\n${tag}` : tag;
}

/**
 * Assigns the next free slots to queued posts, oldest first.
 * captions: a model automation's caption section, applied before the AI label.
 * posts: [{ id, caption, ... }]; returns [{ ...post, scheduledFor: ISO, rampDay, finalCaption }].
 */
export function planQueue(posts, { cadence, from, rampStart, taken, aiGenerated, aiLabel, captions }) {
  const slots = buildSlots(cadence, { from, count: posts.length, rampStart, taken });
  return posts.slice(0, slots.length).map((p, i) => ({
    ...p,
    scheduledFor: slots[i].at.toISOString(),
    local: slots[i].local,
    rampDay: slots[i].day,
    finalCaption: withDisclosure(captions ? styleCaption(p.caption, captions) : p.caption, { aiGenerated, label: aiLabel }),
  }));
}
