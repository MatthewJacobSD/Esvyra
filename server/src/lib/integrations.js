import { driveConfigured } from "./drive.js";
import { onedriveConfigured } from "./onedrive.js";

// Every integration Esvyra offers. An integration can only be turned on once
// the server has the keys it needs (`env`). Until then it shows as
// "Needs setup" and lists the variables to add.
//
// kind:
//   key    server-wide API key; connecting just turns it on for the workspace
//   oauth  someone signs in to the provider (Drive, OneDrive)
export const INTEGRATIONS = [
  { id: "google-drive", name: "Google Drive", category: "Storage", kind: "oauth", env: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "DRIVE_TOKEN_KEY"], configured: driveConfigured, description: "Approved uploads land in a team folder." },
  { id: "onedrive", name: "OneDrive", category: "Storage", kind: "oauth", env: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET", "DRIVE_TOKEN_KEY"], configured: onedriveConfigured, description: "Keeps a copy of every post schedule in OneDrive." },
  { id: "dropbox", name: "Dropbox", category: "Storage", kind: "key", env: ["DROPBOX_ACCESS_TOKEN"], description: "Pull finished media from a shared Dropbox folder." },
  { id: "instagram", name: "Instagram", category: "Social", kind: "key", env: ["META_APP_ID", "META_APP_SECRET"], description: "Publish posts and reels, read reach." },
  { id: "facebook", name: "Facebook Pages", category: "Social", kind: "key", env: ["META_APP_ID", "META_APP_SECRET"], description: "Publish to Pages you manage." },
  { id: "tiktok", name: "TikTok", category: "Social", kind: "key", env: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"], description: "Upload videos and read views." },
  { id: "x", name: "X", category: "Social", kind: "key", env: ["X_API_KEY", "X_API_SECRET"], description: "Post and schedule on X." },
  { id: "youtube", name: "YouTube", category: "Social", kind: "key", env: ["YOUTUBE_API_KEY"], description: "Shorts uploads and channel stats." },
  { id: "reddit", name: "Reddit", category: "Social", kind: "key", env: ["REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET"], description: "Post to subreddits on a schedule." },
  { id: "onlyfans", name: "OnlyFans", category: "Creator platforms", kind: "key", env: ["ONLYFANS_API_KEY"], description: "Track subscribers and earnings per model." },
  { id: "telegram", name: "Telegram", category: "Messaging", kind: "key", env: ["TELEGRAM_BOT_TOKEN"], description: "Send alerts and approvals to a channel." },
  { id: "discord", name: "Discord", category: "Messaging", kind: "key", env: ["DISCORD_WEBHOOK_URL"], description: "Post team updates to a server channel." },
  { id: "slack", name: "Slack", category: "Messaging", kind: "key", env: ["SLACK_BOT_TOKEN"], description: "Post updates and alerts to channels." },
  { id: "stripe", name: "Stripe", category: "Payments", kind: "key", env: ["STRIPE_SECRET_KEY"], description: "Subscriptions, invoices and payouts." },
  { id: "paypal", name: "PayPal", category: "Payments", kind: "key", env: ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET"], description: "Pay creators and contractors." },
  { id: "google-analytics", name: "Google Analytics", category: "Analytics", kind: "key", env: ["GA4_PROPERTY_ID", "GA4_CREDENTIALS_JSON"], description: "Traffic and conversion reports." },
  { id: "notion", name: "Notion", category: "Docs", kind: "key", env: ["NOTION_API_KEY"], description: "Briefs, scripts and model bibles." },
  { id: "zapier", name: "Zapier", category: "Automation", kind: "key", env: ["ZAPIER_WEBHOOK_URL"], description: "Trigger Zaps from Esvyra events." },
];

export const integrationById = (id) => INTEGRATIONS.find((i) => i.id === id);

// Which of the integration's variables are missing on this server.
export function missingEnv(integration) {
  return integration.env.filter((k) => !String(process.env[k] ?? "").trim());
}

export function isConfigured(integration) {
  return integration.configured ? integration.configured() : missingEnv(integration).length === 0;
}
