import assert from "node:assert/strict";
import { test } from "node:test";
import { bearerToken, hashPairingCode, newAgentToken, parseAgentReport, sha256, tooManyAttempts } from "../src/lib/deviceAgent.js";

test("agent tokens are random, prefixed, and stored only as a hash", () => {
  const a = newAgentToken();
  const b = newAgentToken();
  assert.match(a.token, /^esv_dev_[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a.token, b.token);
  assert.equal(a.hash, sha256(a.token));
  assert.ok(!a.hash.includes(a.token));
});

test("pairing codes hash the same however they're typed", () => {
  assert.equal(hashPairingCode("abcd-ef12"), hashPairingCode("ABCDEF12"));
  assert.notEqual(hashPairingCode("ABCDEF12"), hashPairingCode("ABCDEF13"));
  assert.notEqual(hashPairingCode("ABCDEF12"), sha256("ABCDEF12"), "domain-separated from token hashes");
});

test("only device tokens are accepted as agent bearer tokens", () => {
  const req = (h) => ({ get: () => h });
  assert.equal(bearerToken(req("Bearer esv_dev_abc")), "esv_dev_abc");
  assert.equal(bearerToken(req("Bearer eyJhbGciOi.supabase.jwt")), null);
  assert.equal(bearerToken(req("")), null);
});

test("agent reports keep known fields in safe shapes", () => {
  const r = parseAgentReport({
    agentVersion: "1.2.3",
    osVersion: "Android 15",
    screen: { width: 1080, height: 2400 },
    capabilities: { adb: 1, appium: false, rootShell: true },
    status: "online",
    workspaceId: "x",
  });
  assert.deepEqual(r, { agentVersion: "1.2.3", osVersion: "Android 15", screenWidth: 1080, screenHeight: 2400, capabilities: { adb: true, appium: false } });
  assert.deepEqual(parseAgentReport({ screen: { width: 5, height: 99999 } }), {});
  assert.deepEqual(parseAgentReport({ capabilities: ["adb"] }), {});
  assert.equal(parseAgentReport({ agentVersion: "x".repeat(100) }).agentVersion.length, 40);
});

test("pairing attempts are limited per caller per minute", () => {
  const t = 1_000_000;
  for (let i = 0; i < 10; i++) assert.equal(tooManyAttempts("ip-1", { now: t + i }), false);
  assert.equal(tooManyAttempts("ip-1", { now: t + 11 }), true);
  assert.equal(tooManyAttempts("ip-2", { now: t + 11 }), false);
  assert.equal(tooManyAttempts("ip-1", { now: t + 61_000 }), false);
});
