import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

process.env.DATABASE_URL ??= "postgresql://test@localhost:5432/test";
process.env.DRIVE_TOKEN_KEY = "test-key";
process.env.INSTAGRAM_APP_ID = "123";
process.env.INSTAGRAM_APP_SECRET = "shh";
process.env.APP_URL = "https://app.example.com";
delete process.env.META_ACCESS_TOKEN;

const { prisma } = await import("../src/db.js");
const ig = await import("../src/lib/accounts/instagram.js");
const { encrypt, decrypt, sign, verify } = await import("../src/lib/secrets.js");
const { accountDto } = await import("../src/lib/accounts/index.js");
const { publishWithMeta } = await import("../src/scheduler/publishers/meta.js");

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

// Replies to each request with the first route whose pattern matches its URL.
function stubFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push({ url: u, method: init.method ?? "GET", body: init.body ? String(init.body) : "" });
    const hit = routes.find(([re]) => re.test(u));
    if (!hit) throw new Error(`unexpected fetch ${u}`);
    const [status, body] = typeof hit[1] === "function" ? hit[1](u, init) : [200, hit[1]];
    return new Response(JSON.stringify(body), { status });
  };
  return calls;
}

const future = new Date(Date.now() + 40 * 86400000);
const account = {
  id: "11111111-1111-4111-8111-111111111111",
  provider: "instagram",
  externalId: "1789",
  username: "studio",
  status: "CONNECTED",
  scopes: ["instagram_business_basic", "instagram_business_content_publish"],
  tokenExpiresAt: future,
};

function stubAccount(a, token = "ig-token") {
  prisma.externalAccount = { findUnique: async () => a, update: async () => a };
  prisma.accountCredential = { findUnique: async () => (token ? { accountId: a.id, accessToken: encrypt(token) } : null) };
}

test("the sign-in link asks for both scopes, forces a fresh sign-in and returns to the callback", () => {
  const url = new URL(ig.authUrl("state-1"));
  assert.equal(url.origin + url.pathname, "https://www.instagram.com/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "123");
  assert.equal(url.searchParams.get("redirect_uri"), "https://app.example.com/api/accounts/callback/instagram");
  assert.equal(url.searchParams.get("scope"), "instagram_business_basic,instagram_business_content_publish");
  assert.equal(url.searchParams.get("force_reauth"), "true");
  assert.equal(url.searchParams.get("state"), "state-1");
});

test("exchanging a code gives a long-lived token, granted scopes and the profile", async () => {
  const calls = stubFetch([
    [/api\.instagram\.com\/oauth\/access_token/, { data: [{ access_token: "short", user_id: "1789", permissions: "instagram_business_basic,instagram_business_content_publish" }] }],
    [/graph\.instagram\.com\/access_token/, { access_token: "long", token_type: "bearer", expires_in: 5184000 }],
    [/graph\.instagram\.com\/v[\d.]+\/me/, { user_id: "1789", username: "studio", name: "Studio", account_type: "BUSINESS", profile_picture_url: "https://cdn/x.jpg" }],
  ]);
  const r = await ig.exchangeCode("the-code");
  assert.equal(r.accessToken, "long");
  assert.deepEqual(r.scopes, ["instagram_business_basic", "instagram_business_content_publish"]);
  assert.equal(r.profile.externalId, "1789");
  assert.equal(r.profile.username, "studio");
  assert.ok(Math.abs(r.expiresAt - (Date.now() + 5184000000)) < 5000);
  assert.equal(calls[0].method, "POST");
  assert.match(calls[0].body, /code=the-code/);
  assert.match(calls[1].url, /grant_type=ig_exchange_token/);
  assert.match(calls[2].url, /access_token=long/);
});

test("an invalid token is reported as revoked, a server error as transient", async () => {
  stubFetch([[/me/, () => [400, { error: { message: "Invalid OAuth access token", type: "OAuthException", code: 190 } }]]]);
  await assert.rejects(ig.fetchProfile("bad"), (e) => e.kind === "revoked" && /Invalid OAuth/.test(e.message));
  stubFetch([[/me/, () => [503, { error: { message: "down", code: 2 } }]]]);
  await assert.rejects(ig.fetchProfile("x"), (e) => e.kind === "transient" && e.retry === true);
});

test("tokens are encrypted at rest and never in the account the app sees", () => {
  const stored = encrypt("ig-token");
  assert.ok(!stored.includes("ig-token"));
  assert.equal(decrypt(stored), "ig-token");
  const dto = accountDto({ ...account, createdAt: new Date(), updatedAt: new Date(), credential: { accessToken: stored }, meta: {} });
  assert.equal(JSON.stringify(dto).includes(stored), false);
  assert.equal("credential" in dto, false);
});

test("connect state is signed for its purpose only", () => {
  const s = sign("account-connect", { w: "a", u: "b", pr: "instagram" }, 60);
  assert.equal(verify("account-connect", s).pr, "instagram");
  assert.equal(verify("drive-connect", s), null);
  assert.equal(verify("account-connect", s.replace(/.$/, (c) => (c === "A" ? "B" : "A"))), null);
});

test("a brand linked to a connected account publishes to Instagram with that account's token", async () => {
  stubAccount(account);
  const calls = stubFetch([
    [/\/1789\/media_publish/, { id: "media-9" }],
    [/\/1789\/media/, { id: "container-1" }],
  ]);
  const brand = { accountId: account.id, networks: ["instagram"], metaPageId: null };
  const r = await publishWithMeta({ brand, post: { mimeType: "image/jpeg" }, caption: "hi", mediaUrl: "https://media/x.jpg" });
  assert.equal(r.externalId, "ig:media-9");
  assert.ok(calls.every((c) => c.url.startsWith("https://graph.instagram.com/")), "no Facebook Graph calls");
  assert.match(calls[0].body, /access_token=ig-token/);
  assert.match(calls[0].body, /image_url=https%3A%2F%2Fmedia%2Fx.jpg/);
  assert.match(calls[1].body, /creation_id=container-1/);
});

test("an expired or unauthorised account fails the post without retrying or calling Instagram", async () => {
  const calls = stubFetch([]);
  const brand = { accountId: account.id, networks: ["instagram"] };
  stubAccount({ ...account, tokenExpiresAt: new Date(Date.now() - 1000) });
  await assert.rejects(publishWithMeta({ brand, post: { mimeType: "image/jpeg" }, caption: "", mediaUrl: "u" }), (e) => e.retry === false && /sign-in expired/.test(e.message));
  stubAccount({ ...account, scopes: ["instagram_business_basic"] });
  await assert.rejects(publishWithMeta({ brand, post: { mimeType: "image/jpeg" }, caption: "", mediaUrl: "u" }), /didn't grant publishing/);
  stubAccount(account, null);
  await assert.rejects(publishWithMeta({ brand, post: { mimeType: "image/jpeg" }, caption: "", mediaUrl: "u" }), /no stored sign-in/);
  assert.equal(calls.length, 0);
});

test("a revoked token during publishing marks the account and does not retry", async () => {
  let updated = null;
  stubAccount(account);
  prisma.externalAccount.update = async (q) => (updated = q);
  stubFetch([[/\/media/, () => [400, { error: { message: "Session has been invalidated", code: 190 } }]]]);
  await assert.rejects(
    publishWithMeta({ brand: { accountId: account.id, networks: ["instagram"] }, post: { mimeType: "image/jpeg" }, caption: "", mediaUrl: "u" }),
    (e) => e.retry === false,
  );
  assert.equal(updated.data.status, "REVOKED");
});

test("brands without a linked account keep the existing Facebook Page path", async () => {
  const calls = stubFetch([]);
  await assert.rejects(publishWithMeta({ brand: { accountId: null, networks: ["instagram"], metaPageId: null }, post: { mimeType: "image/jpeg" }, caption: "", mediaUrl: "u" }), /Facebook Page id/);
  await assert.rejects(publishWithMeta({ brand: { accountId: null, networks: ["instagram"], metaPageId: "555" }, post: { mimeType: "image/jpeg" }, caption: "", mediaUrl: "u" }), /META_ACCESS_TOKEN/);
  assert.equal(calls.length, 0);
});
