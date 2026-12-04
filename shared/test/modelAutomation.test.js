import assert from "node:assert/strict";
import { test } from "node:test";
import { automationStages, contentBlock, DEFAULT_SETTINGS, normalizeSettings, styleCaption } from "../modelAutomation.js";
import { planQueue, DEFAULT_CADENCE } from "../scheduler.js";

test("missing settings fall back to defaults", () => {
  const { settings, errors } = normalizeSettings(undefined);
  assert.deepEqual(errors, []);
  assert.deepEqual(settings, DEFAULT_SETTINGS);
});

test("bad settings are reported and clamped", () => {
  const { settings, errors } = normalizeSettings({ sync: { everyMinutes: 5 }, content: { mediaTypes: [] }, posting: { maxPerRun: 99 } });
  assert.equal(errors.length, 3);
  assert.equal(settings.sync.everyMinutes, 60);
  assert.deepEqual(settings.content.mediaTypes, ["image", "video"]);
  assert.equal(settings.posting.maxPerRun, 50);
});

test("hashtags are cleaned and deduplicated", () => {
  const { settings } = normalizeSettings({ captions: { hashtags: "#gaming, gaming  #fit-life ##aiart" } });
  assert.deepEqual(settings.captions.hashtags, ["gaming", "fitlife", "aiart"]);
});

test("captions get prefix, suffix and only new hashtags", () => {
  const out = styleCaption("Late night run #Gaming", { prefix: "New drop", suffix: "Link in bio", hashtags: ["gaming", "aiart"] });
  assert.equal(out, "New drop\n\nLate night run #Gaming\n\nLink in bio\n\n#aiart");
});

test("AI label still goes last when a caption is styled", () => {
  const [p] = planQueue([{ id: "1", caption: "hi" }], {
    cadence: { ...DEFAULT_CADENCE, timezone: "UTC" },
    from: new Date("2026-12-04T00:00:00Z"),
    taken: [],
    aiGenerated: true,
    aiLabel: "Made with AI",
    captions: { prefix: "", suffix: "", hashtags: ["aiart"] },
  });
  assert.equal(p.finalCaption, "hi\n\n#aiart\n\n#AIgenerated · Made with AI");
});

test("content rules block turned-off media and empty captions", () => {
  const c = { mediaTypes: ["image"], skipEmptyCaptions: true };
  assert.match(contentBlock({ caption: "x" }, c, "video"), /Videos/);
  assert.equal(contentBlock({ caption: "" }, c, "image"), "No caption");
  assert.equal(contentBlock({ caption: "x" }, c, "image"), null);
});

const base = {
  enabled: true,
  modelStatus: "active",
  brand: { name: "Vonny IG", publisher: "META", publisherLabel: "Meta Graph API", paused: false, aiGenerated: true, driveFolderId: "f", sheetId: "s" },
  publisherConfigured: true,
  integrationConnected: true,
  integrationName: null,
  devices: [{ name: "Reno14", status: "online" }],
  lastRunAt: null,
  lastResult: null,
  nextRunAt: null,
};

test("goes live once the integration is on", () => {
  const off = automationStages({ ...base, integrationConnected: false, integrationName: "Instagram" });
  assert.equal(off.state, "waiting");
  assert.match(off.stages[0].text, /Turn on Instagram/);
  assert.equal(automationStages(base).state, "live");
  assert.deepEqual(automationStages(base).stages.map((s) => s.letter).join(""), "ESVYRA");
});

test("dry run brands, inactive models and switched-off automations", () => {
  assert.equal(automationStages({ ...base, brand: { ...base.brand, publisher: "DRY_RUN" } }).state, "dry-run");
  assert.equal(automationStages({ ...base, modelStatus: "draft" }).state, "waiting");
  assert.equal(automationStages({ ...base, enabled: false }).state, "off");
  assert.equal(automationStages({ ...base, brand: null }).state, "waiting");
});
