import { publishBlocker } from "@esvyra/shared/accounts";
import { prisma } from "../../db.js";
import { accessTokenFor, recordFailure } from "../../lib/accounts/index.js";
import { instagramConfigured, publish as publishToInstagramAccount } from "../../lib/accounts/instagram.js";
import { PublishError } from "./metricool.js";

// Meta Graph API for Facebook Pages and Instagram professional accounts linked
// to them. META_ACCESS_TOKEN is a system-user token from Meta Business Suite
// with pages_manage_posts, pages_read_engagement and instagram_content_publish.
// Esvyra's worker publishes each post when it falls due, so no Meta-side
// scheduling window applies.

const VERSION = process.env.META_GRAPH_VERSION ?? "v25.0";
const GRAPH = `https://graph.facebook.com/${VERSION}`;

export const metaConfigured = Boolean(process.env.META_ACCESS_TOKEN);
// Brands can also publish to Instagram through an account connected in Accounts.
export const metaUsable = () => metaConfigured || instagramConfigured();

async function graph(path, { token, method = "GET", params = {} } = {}) {
  const body = new URLSearchParams({ ...params, access_token: token });
  const url = method === "GET" ? `${GRAPH}${path}?${body}` : `${GRAPH}${path}`;
  const res = await fetch(url, method === "GET" ? {} : { method, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const e = data.error ?? {};
    // Code 4/17/32/613 are rate limits and 1/2 are transient; the rest need a person.
    const retry = res.status >= 500 || [1, 2, 4, 17, 32, 613].includes(e.code);
    throw new PublishError(`Meta: ${e.message ?? `HTTP ${res.status}`}`, { retry });
  }
  return data;
}

const pageCache = new Map(); // pageId -> { token, igUserId, at }

async function page(pageId) {
  if (!metaConfigured) throw new PublishError("Meta isn't connected. Set META_ACCESS_TOKEN.", { retry: false });
  const hit = pageCache.get(pageId);
  if (hit && Date.now() - hit.at < 30 * 60000) return hit;
  const data = await graph(`/${encodeURIComponent(pageId)}`, {
    token: process.env.META_ACCESS_TOKEN,
    params: { fields: "access_token,instagram_business_account" },
  });
  const entry = { token: data.access_token, igUserId: data.instagram_business_account?.id ?? null, at: Date.now() };
  pageCache.set(pageId, entry);
  return entry;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function publishInstagram(p, { caption, mediaUrl, isVideo }) {
  if (!p.igUserId) throw new PublishError("This Facebook Page has no linked Instagram professional account.", { retry: false });
  const container = await graph(`/${p.igUserId}/media`, {
    token: p.token,
    method: "POST",
    params: isVideo ? { media_type: "REELS", video_url: mediaUrl, caption } : { image_url: mediaUrl, caption },
  });
  // Videos need processing before they can be published.
  for (let i = 0; isVideo && i < 30; i++) {
    const s = await graph(`/${container.id}`, { token: p.token, params: { fields: "status_code" } });
    if (s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR") throw new PublishError("Instagram couldn't process the video.", { retry: false });
    await sleep(5000);
  }
  const done = await graph(`/${p.igUserId}/media_publish`, { token: p.token, method: "POST", params: { creation_id: container.id } });
  return done.id;
}

// Instagram through the brand's own connected account (Accounts page).
async function publishWithAccount(brand, { caption, mediaUrl, isVideo }) {
  const account = await prisma.externalAccount.findUnique({ where: { id: brand.accountId } });
  const blocker = publishBlocker(account);
  if (blocker) throw new PublishError(blocker, { retry: false });
  if (account.provider !== "instagram") throw new PublishError("The linked account isn't an Instagram account.", { retry: false });
  const token = await accessTokenFor(account.id);
  if (!token) throw new PublishError(`@${account.username} has no stored sign-in. Reconnect it in Accounts.`, { retry: false });
  try {
    return await publishToInstagramAccount({ token, igUserId: account.externalId, caption, mediaUrl, isVideo });
  } catch (err) {
    if (err.kind === "revoked") await recordFailure(account.id, err).catch(() => {});
    throw new PublishError(err.message, { retry: Boolean(err.retry) });
  }
}

// Publishes now to every network on the brand. Returns ids joined by commas.
// Instagram goes through the brand's connected account when it has one, and
// otherwise through the server token and the brand's Facebook Page (as before).
export async function publishWithMeta({ brand, post, caption, mediaUrl }) {
  const isVideo = post.mimeType.startsWith("video/");
  const viaAccount = Boolean(brand.accountId);
  const needsPage = brand.networks.includes("facebook") || (brand.networks.includes("instagram") && !viaAccount);
  let p = null;
  if (needsPage) {
    if (!brand.metaPageId) throw new PublishError("Add the Facebook Page id to this brand first.", { retry: false });
    p = await page(brand.metaPageId);
  }
  const ids = [];
  if (brand.networks.includes("facebook")) {
    const r = isVideo
      ? await graph(`/${brand.metaPageId}/videos`, { token: p.token, method: "POST", params: { file_url: mediaUrl, description: caption } })
      : await graph(`/${brand.metaPageId}/photos`, { token: p.token, method: "POST", params: { url: mediaUrl, message: caption } });
    ids.push(`fb:${r.post_id ?? r.id}`);
  }
  if (brand.networks.includes("instagram")) {
    const id = viaAccount ? await publishWithAccount(brand, { caption, mediaUrl, isVideo }) : await publishInstagram(p, { caption, mediaUrl, isVideo });
    ids.push(`ig:${id}`);
  }
  return { externalId: ids.join(",") };
}
