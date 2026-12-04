import assert from "node:assert/strict";
import { test } from "node:test";
import { daysLeft, effectiveStatus, publishBlocker, shouldRefresh } from "../accounts.js";

const now = new Date("2026-12-04T12:00:00Z");
const day = 86400000;
const at = (ms) => new Date(now.getTime() + ms);
const base = {
  provider: "instagram",
  username: "studio",
  status: "CONNECTED",
  scopes: ["instagram_business_basic", "instagram_business_content_publish"],
  tokenExpiresAt: at(50 * day),
  lastRefreshedAt: at(-10 * day),
};

test("a connected account whose token ran out counts as expired", () => {
  assert.equal(effectiveStatus(base, now), "CONNECTED");
  assert.equal(effectiveStatus({ ...base, tokenExpiresAt: at(-1) }, now), "EXPIRED");
  assert.equal(effectiveStatus({ ...base, status: "REVOKED", tokenExpiresAt: at(-1) }, now), "REVOKED");
  assert.equal(effectiveStatus(null, now), "PENDING");
});

test("tokens refresh only inside the window and once they are a day old", () => {
  assert.equal(shouldRefresh(base, now), false, "50 days left is too early");
  assert.equal(shouldRefresh({ ...base, tokenExpiresAt: at(5 * day) }, now), true);
  assert.equal(shouldRefresh({ ...base, tokenExpiresAt: at(5 * day), lastRefreshedAt: at(-2 * 3600000) }, now), false, "refreshed 2 h ago");
  assert.equal(shouldRefresh({ ...base, tokenExpiresAt: at(-day) }, now), false, "already expired");
  assert.equal(shouldRefresh({ ...base, status: "ERROR", tokenExpiresAt: at(day) }, now), false);
  assert.equal(shouldRefresh({ ...base, tokenExpiresAt: null }, now), false);
});

test("publishing needs a connected account with the publish permission", () => {
  assert.equal(publishBlocker(base, now), null);
  assert.match(publishBlocker(null, now), /No account/);
  assert.match(publishBlocker({ ...base, tokenExpiresAt: at(-1) }, now), /@studio's sign-in expired/);
  assert.match(publishBlocker({ ...base, status: "REVOKED" }, now), /no longer gives Esvyra access/);
  assert.match(publishBlocker({ ...base, scopes: ["instagram_business_basic"] }, now), /didn't grant publishing/);
});

test("days left rounds down and is null without an expiry", () => {
  assert.equal(daysLeft({ tokenExpiresAt: at(2.5 * day) }, now), 2);
  assert.equal(daysLeft({ tokenExpiresAt: null }, now), null);
});
