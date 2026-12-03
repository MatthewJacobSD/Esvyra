// Metricool scheduler API (Advanced or Custom plan). The token is the account's
// API token from Metricool > Account settings > API.
// Docs: https://help.metricool.com/basic-guide-for-api-integration-r97af

const BASE = "https://app.metricool.com/api";

export const metricoolConfigured = Boolean(process.env.METRICOOL_API_TOKEN && process.env.METRICOOL_USER_ID);

async function call(path, { method = "GET", blogId, body } = {}) {
  if (!metricoolConfigured) throw new PublishError("Metricool isn't connected. Set METRICOOL_API_TOKEN and METRICOOL_USER_ID.", { retry: false });
  const q = new URLSearchParams({ userId: process.env.METRICOOL_USER_ID, ...(blogId ? { blogId } : {}) });
  const res = await fetch(`${BASE}${path}${path.includes("?") ? "&" : "?"}${q}`, {
    method,
    headers: { "X-Mc-Auth": process.env.METRICOOL_API_TOKEN, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.message ?? data.error ?? `HTTP ${res.status}`;
    // 4xx means the request itself is wrong; retrying won't help.
    throw new PublishError(`Metricool: ${msg}`, { retry: res.status >= 500 || res.status === 429 });
  }
  return data;
}

export class PublishError extends Error {
  constructor(message, { retry }) {
    super(message);
    this.retry = retry;
  }
}

// Brands in the Metricool account, to pick a blogId from.
export async function listMetricoolBrands() {
  const data = await call("/admin/simpleProfiles");
  return (Array.isArray(data) ? data : data.data ?? []).map((b) => ({ blogId: String(b.id ?? b.blogId), name: b.label ?? b.title ?? b.name }));
}

// Hands the post to Metricool with its time. Metricool publishes it.
export async function scheduleWithMetricool({ brand, post, caption, mediaUrl, local, timezone }) {
  const kind = post.mimeType.startsWith("video/") ? "video" : "image";
  const body = {
    publicationDate: { dateTime: `${local}:00`, timezone },
    text: caption,
    providers: brand.networks.map((network) => ({ network })),
    media: [mediaUrl],
    saveExternalMediaFiles: true,
    autoPublish: true,
    draft: false,
    ...(brand.networks.includes("facebook") ? { facebookData: { type: kind === "video" ? "REEL" : "POST" } } : {}),
    ...(brand.networks.includes("instagram") ? { instagramData: { type: kind === "video" ? "REEL" : "POST" } } : {}),
  };
  const data = await call("/v2/scheduler/posts", { method: "POST", blogId: brand.metricoolBlogId, body });
  const id = data.data?.id ?? data.id;
  if (!id) throw new PublishError("Metricool accepted the post but returned no id.", { retry: false });
  return { externalId: String(id) };
}

// PENDING | PUBLISHING | PUBLISHED | ERROR across the post's networks.
export async function metricoolStatus({ brand, externalId }) {
  const data = await call(`/v2/scheduler/posts/${encodeURIComponent(externalId)}`, { blogId: brand.metricoolBlogId });
  const post = data.data ?? data;
  const states = (post.providers ?? []).map((p) => ({ network: p.network, status: p.status, detail: p.detailedStatus }));
  if (states.some((s) => s.status === "ERROR")) {
    const bad = states.find((s) => s.status === "ERROR");
    return { status: "ERROR", detail: `${bad.network}: ${bad.detail ?? "failed"}` };
  }
  if (states.length && states.every((s) => s.status === "PUBLISHED")) return { status: "PUBLISHED" };
  return { status: "PENDING" };
}
