import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_CADENCE,
  buildSlots,
  matchCaptions,
  planQueue,
  postsOnDay,
  validateCadence,
  withDisclosure,
  zonedToUtc,
} from "../scheduler.js";

const C = { ...DEFAULT_CADENCE, timezone: "Europe/Amsterdam" };

test("ramp goes 1, 2, 3 ... up to the maximum", () => {
  assert.deepEqual([0, 1, 2, 5, 6, 30].map((d) => postsOnDay(C, d)), [1, 2, 3, 6, 6, 6]);
});

test("cadence that runs past midnight is rejected", () => {
  assert.equal(validateCadence(C).length, 0);
  const errs = validateCadence({ ...C, firstPostAt: "10:00" });
  assert.match(errs[0], /past midnight/);
  assert.ok(validateCadence({ ...C, startPerDay: 8 }).some((e) => /day one/.test(e)));
  assert.ok(validateCadence({ ...C, timezone: "Mars/Base" }).length);
});

test("zonedToUtc handles summer and winter time", () => {
  assert.equal(zonedToUtc("2026-07-01T08:00", "Europe/Amsterdam").toISOString(), "2026-07-01T06:00:00.000Z");
  assert.equal(zonedToUtc("2026-12-01T08:00", "Europe/Amsterdam").toISOString(), "2026-12-01T07:00:00.000Z");
});

test("slots follow the ramp, 3 hours apart, starting tomorrow when today is over", () => {
  const from = new Date("2026-12-03T22:00:00Z"); // 23:00 in Amsterdam
  const slots = buildSlots(C, { from, count: 6 });
  assert.deepEqual(slots.map((s) => s.local), [
    "2026-12-04T08:00", // day 1: one post
    "2026-12-05T08:00", // day 2: two
    "2026-12-05T11:00",
    "2026-12-06T08:00", // day 3: three
    "2026-12-06T11:00",
    "2026-12-06T14:00",
  ]);
});

test("slots skip taken times and respect the 15 minute lead", () => {
  const from = new Date("2026-12-04T06:50:00Z"); // 07:50 local, 08:00 slot is only 10 min away
  const slots = buildSlots(C, { from, count: 3, rampStart: "2026-12-02", taken: ["2026-12-04T10:00:00.000Z"] });
  // ramp day 3 allows 3 posts: 08:00 (too soon), 11:00 (taken), 14:00
  assert.deepEqual(slots.map((s) => [s.local, s.day]), [
    ["2026-12-04T14:00", 3],
    ["2026-12-05T08:00", 4],
    ["2026-12-05T11:00", 4],
  ]);
});

test("captions match by file name, with or without the extension", () => {
  const files = [
    { id: "1", name: "Beach 01.JPG", mimeType: "image/jpeg" },
    { id: "2", name: "clip.mp4", mimeType: "video/mp4" },
    { id: "3", name: "notes.pdf", mimeType: "application/pdf" },
    { id: "4", name: "no-caption.png", mimeType: "image/png" },
  ];
  const rows = [
    { file: "beach 01", caption: "Sun's out", row: 2 },
    { file: "clip.mp4", caption: "Behind the scenes", row: 3 },
    { file: "ghost.jpg", caption: "Nobody home", row: 4 },
    { file: "no-caption.png", caption: "  ", row: 5 },
  ];
  const r = matchCaptions(files, rows);
  assert.deepEqual(r.matched.map((m) => m.file.id), ["1", "2"]);
  assert.deepEqual(r.missingCaption.map((f) => f.id), ["4"]);
  assert.deepEqual(r.unsupported.map((f) => f.id), ["3"]);
  assert.deepEqual(r.orphanRows.map((x) => x.row), [4]);
});

test("AI label is added once and only when on", () => {
  assert.equal(withDisclosure("Hi", { aiGenerated: false }), "Hi");
  assert.equal(withDisclosure("Hi", { aiGenerated: true }), "Hi\n\n#AIgenerated · Made with AI");
  assert.equal(withDisclosure("Hi #AIgenerated", { aiGenerated: true }), "Hi #AIgenerated");
});

test("planQueue assigns slots in order", () => {
  const plan = planQueue([{ id: "a", caption: "x" }, { id: "b", caption: "y" }], {
    cadence: C, from: new Date("2026-12-03T22:00:00Z"), aiGenerated: true,
  });
  assert.equal(plan.length, 2);
  assert.equal(plan[0].local, "2026-12-04T08:00");
  assert.match(plan[1].finalCaption, /#AIgenerated/);
});
