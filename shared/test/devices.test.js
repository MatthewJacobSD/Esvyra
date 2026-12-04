import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceState, makePairingCode, normalizePairingCode, STALE_AFTER_MS } from "../devices.js";

const now = new Date("2026-12-04T12:00:00Z");
const ago = (ms) => new Date(now.getTime() - ms);

test("a device that never paired is a profile, whatever its status says", () => {
  assert.equal(deviceState({ pairedAt: null, status: "online", lastSeenAt: now }, now), "profile");
});

test("a paired device is online only while heartbeats arrive", () => {
  const d = { pairedAt: ago(86400000), status: "online" };
  assert.equal(deviceState({ ...d, lastSeenAt: ago(30_000) }, now), "online");
  assert.equal(deviceState({ ...d, lastSeenAt: ago(STALE_AFTER_MS + 1) }, now), "offline");
  assert.equal(deviceState({ ...d, lastSeenAt: null }, now), "offline");
  assert.equal(deviceState({ ...d, status: "busy", lastSeenAt: ago(10_000) }, now), "busy");
});

test("pairing codes look like XXXX-XXXX and survive how people type them", () => {
  let i = 0;
  const code = makePairingCode(() => (i++ % 32) / 32);
  assert.match(code, /^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  assert.equal(normalizePairingCode(" abcd-ef12 "), "ABCDEF12");
  assert.equal(normalizePairingCode("O0IL-1lo0"), "00111100");
  assert.equal(normalizePairingCode(code.toLowerCase()), normalizePairingCode(code));
});
