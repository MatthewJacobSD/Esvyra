// External accounts: real accounts on other apps (an Instagram professional
// account today), each authorised on its own through the provider's official
// sign-in. Used by the API (rules) and the web app (labels).

export const PROVIDERS = [
  {
    id: "instagram",
    name: "Instagram",
    method: "Business Login for Instagram",
    publishScope: "instagram_business_content_publish",
    scopes: ["instagram_business_basic", "instagram_business_content_publish"],
    note: "Instagram professional (Business or Creator) accounts only. Each one signs in to Instagram on its own.",
  },
];

export const providerById = (id) => PROVIDERS.find((p) => p.id === id) ?? null;

export const STATUSES = {
  PENDING: { label: "Not connected", tone: "muted" },
  CONNECTED: { label: "Connected", tone: "ok" },
  EXPIRED: { label: "Sign-in expired", tone: "warn" },
  REVOKED: { label: "Access removed", tone: "bad" },
  ERROR: { label: "Needs attention", tone: "bad" },
  DISCONNECTED: { label: "Disconnected", tone: "muted" },
};

const DAY = 86400000;
// Refresh a token once it is inside this window before expiry.
export const REFRESH_WINDOW_DAYS = 10;
// Instagram only refreshes tokens at least a day old.
export const MIN_TOKEN_AGE_MS = DAY;

const time = (d) => (d ? new Date(d).getTime() : null);

// The status to show and act on: a connected account whose token has run out is expired.
export function effectiveStatus(account, now = new Date()) {
  if (!account) return "PENDING";
  const exp = time(account.tokenExpiresAt);
  if (account.status === "CONNECTED" && exp !== null && exp <= now.getTime()) return "EXPIRED";
  return account.status;
}

// Whether the worker should refresh this account's long-lived token now.
export function shouldRefresh(account, now = new Date()) {
  if (effectiveStatus(account, now) !== "CONNECTED") return false;
  const exp = time(account.tokenExpiresAt);
  if (exp === null) return false;
  if (exp - now.getTime() > REFRESH_WINDOW_DAYS * DAY) return false;
  const issued = time(account.lastRefreshedAt) ?? time(account.lastVerifiedAt) ?? time(account.createdAt) ?? 0;
  return now.getTime() - issued >= MIN_TOKEN_AGE_MS;
}

// Why this account can't publish right now, or null when it can.
export function publishBlocker(account, now = new Date()) {
  if (!account) return "No account is linked.";
  const handle = account.username ? `@${account.username}` : "This account";
  const status = effectiveStatus(account, now);
  const why = {
    PENDING: `${handle} isn't connected yet.`,
    EXPIRED: `${handle}'s sign-in expired.`,
    REVOKED: `${handle} no longer gives Esvyra access.`,
    ERROR: `${handle} failed its last check.`,
    DISCONNECTED: `${handle} was disconnected.`,
  }[status];
  if (why) return `${why} Reconnect it in Accounts.`;
  const scope = providerById(account.provider)?.publishScope;
  if (scope && !(account.scopes ?? []).includes(scope)) return `${handle} didn't grant publishing permission. Reconnect it in Accounts and allow publishing.`;
  return null;
}

// Days until the token expires (rounded down), or null when unknown.
export function daysLeft(account, now = new Date()) {
  const exp = time(account?.tokenExpiresAt);
  return exp === null ? null : Math.floor((exp - now.getTime()) / DAY);
}
