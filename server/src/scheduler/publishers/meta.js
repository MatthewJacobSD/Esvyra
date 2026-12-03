import { PublishError } from "./metricool.js";

// Meta Graph API for Facebook Pages and Instagram professional accounts linked
// to them. META_ACCESS_TOKEN is a system-user token from Meta Business Suite
// with pages_manage_posts, pages_read_engagement and instagram_content_publish.
// Esvyra's worker publishes each post when it falls due, so no Meta-side
// scheduling window applies.

const VERSION = process.env.META_GRAPH_VERSION ?? "v25.0";
const GRAPH = `https://graph.facebook.com/${VERSION}`;

export const metaConfigured = Boolean(process.env.META_ACCESS_TOKEN);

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

// Publishes now to every network on the brand. Returns ids joined by commas.
export async function publishWithMeta({ brand, post, caption, mediaUrl }) {
  if (!brand.metaPageId) throw new PublishError("Add the Facebook Page id to this brand first.", { retry: false });
  const p = await page(brand.metaPageId);
  const isVideo = post.mimeType.startsWith("video/");
  const ids = [];
  if (brand.networks.includes("facebook")) {
    const r = isVideo
      ? await graph(`/${brand.metaPageId}/videos`, { token: p.token, method: "POST", params: { file_url: mediaUrl, description: caption } })
      : await graph(`/${brand.metaPageId}/photos`, { token: p.token, method: "POST", params: { url: mediaUrl, message: caption } });
    ids.push(`fb:${r.post_id ?? r.id}`);
  }
  if (brand.networks.includes("instagram")) {
    ids.push(`ig:${await publishInstagram(p, { caption, mediaUrl, isVideo })}`);
  }
  return { externalId: ids.join(",") };
}
