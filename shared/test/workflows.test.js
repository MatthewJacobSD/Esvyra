import assert from "node:assert/strict";
import { test } from "node:test";
import { describeTrigger, nextRunFor, shouldRetry, validateWorkflow, workflowType } from "../workflows.js";

test("a new workflow needs a known type and a name", () => {
  assert.deepEqual(validateWorkflow({ name: "Weekly", type: "chat.report" }).errors, []);
  assert.equal(validateWorkflow({ name: "", type: "chat.report" }).errors.length, 1);
  assert.equal(validateWorkflow({ name: "x", type: "instagram.like" }).errors.length, 1);
});

test("settings fall back to defaults and are range-checked for the type", () => {
  assert.deepEqual(validateWorkflow({ name: "a", type: "brand.schedule", settings: {} }).value.settings, { limit: 20 });
  assert.deepEqual(validateWorkflow({ name: "a", type: "brand.schedule", settings: { limit: "50", junk: 1 } }).value.settings, { limit: 50 });
  assert.match(validateWorkflow({ name: "a", type: "brand.schedule", settings: { limit: 999 } }).errors[0], /1 to 200/);
  assert.deepEqual(validateWorkflow({ settings: { days: 3 }, typeHint: "chat.report" }, { partial: true }).value, { settings: { days: 3 } });
});

test("triggers, attempts and timeouts stay inside their limits", () => {
  assert.deepEqual(validateWorkflow({ trigger: { kind: "interval", everyMinutes: 60 } }, { partial: true }).value.trigger, { kind: "interval", everyMinutes: 60 });
  assert.equal(validateWorkflow({ trigger: { kind: "interval", everyMinutes: 1 } }, { partial: true }).errors.length, 1);
  assert.equal(validateWorkflow({ trigger: { kind: "cron" } }, { partial: true }).errors.length, 1);
  assert.equal(validateWorkflow({ maxAttempts: 9, timeoutSeconds: 5 }, { partial: true }).errors.length, 2);
});

test("next run, retry and trigger labels", () => {
  const from = new Date("2026-12-04T12:00:00Z");
  assert.equal(nextRunFor({ kind: "manual" }, from), null);
  assert.equal(nextRunFor({ kind: "interval", everyMinutes: 90 }, from).toISOString(), "2026-12-04T13:30:00.000Z");
  assert.equal(shouldRetry({ attempt: 1, maxAttempts: 3, retryable: true }), true);
  assert.equal(shouldRetry({ attempt: 3, maxAttempts: 3, retryable: true }), false);
  assert.equal(shouldRetry({ attempt: 1, maxAttempts: 3, retryable: false }), false);
  assert.equal(describeTrigger({ kind: "interval", everyMinutes: 1440 }), "Every day");
  assert.equal(describeTrigger({ kind: "interval", everyMinutes: 360 }), "Every 6 hours");
  assert.equal(describeTrigger({ kind: "manual" }), "Run by hand");
});

test("media.queue needs a brand and caps uploads per run at 50", () => {
  const t = workflowType("media.queue");
  assert.equal(t.needs.brand, true);
  assert.deepEqual(validateWorkflow({ name: "Q", type: "media.queue", settings: {} }).value.settings, { maxPerRun: 10 });
  assert.ok(validateWorkflow({ name: "Q", type: "media.queue", settings: { maxPerRun: 51 } }).errors.length);
});
