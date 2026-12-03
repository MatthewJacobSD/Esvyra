import assert from "node:assert/strict";
import { test } from "node:test";

process.env.MEDIA_URL_SECRET = "test-secret";
process.env.PUBLIC_API_URL = "https://api.example.com/";
const { signedMediaUrl, verifyMediaSignature } = await import("../src/scheduler/media.js");

test("signed media links verify, and expire or break when changed", () => {
  const url = new URL(signedMediaUrl("post-1", 1));
  assert.equal(url.origin + url.pathname, "https://api.example.com/api/scheduler/media/post-1");
  const exp = url.searchParams.get("exp");
  const sig = url.searchParams.get("sig");
  assert.ok(verifyMediaSignature("post-1", exp, sig));
  assert.ok(!verifyMediaSignature("post-2", exp, sig));
  assert.ok(!verifyMediaSignature("post-1", String(Number(exp) + 1), sig));
  assert.ok(!verifyMediaSignature("post-1", "100", sig));
  assert.ok(!verifyMediaSignature("post-1", exp, undefined));
});
