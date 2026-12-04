import { effectiveStatus, REFRESH_WINDOW_DAYS, shouldRefresh } from "@esvyra/shared/accounts";
import { prisma } from "../../db.js";
import { decrypt, encrypt, hasSecretKey } from "../secrets.js";
import * as instagram from "./instagram.js";

export { ProviderError } from "./instagram.js";

// Provider adapters. Each one: configured(), env, authUrl(state), exchangeCode(code),
// fetchProfile(token), refreshToken(token).
export const ADAPTERS = {
  instagram: {
    configured: () => instagram.instagramConfigured() && hasSecretKey(),
    env: [...instagram.instagramEnv, "DRIVE_TOKEN_KEY"],
    authUrl: instagram.authUrl,
    exchangeCode: instagram.exchangeCode,
    fetchProfile: instagram.fetchProfile,
    refreshToken: instagram.refreshToken,
  },
};

export const adapterFor = (provider) => ADAPTERS[provider] ?? null;

export function missingEnv(provider) {
  const a = adapterFor(provider);
  if (!a) return [];
  return a.env.filter((k) => !String(process.env[k] ?? "").trim());
}

// What the app sees. Tokens never leave the server.
export function accountDto(a, now = new Date()) {
  return {
    id: a.id,
    provider: a.provider,
    externalId: a.externalId,
    username: a.username,
    displayName: a.displayName,
    avatarUrl: a.avatarUrl,
    authType: a.authType,
    status: effectiveStatus(a, now),
    scopes: a.scopes ?? [],
    accountType: a.meta?.accountType ?? null,
    tokenExpiresAt: a.tokenExpiresAt,
    lastVerifiedAt: a.lastVerifiedAt,
    lastRefreshedAt: a.lastRefreshedAt,
    lastError: a.lastError,
    connectedBy: a.connectedBy ? a.connectedBy.name || a.connectedBy.email : null,
    brands: (a.brands ?? []).map((b) => ({ id: b.id, name: b.name })),
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

// Stores the result of a successful sign-in. The same account signing in again
// updates its row, so it is never listed twice.
export async function saveConnection({ workspaceId, userId, provider, result }) {
  const { profile } = result;
  const now = new Date();
  const fields = {
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    status: "CONNECTED",
    scopes: result.scopes,
    tokenExpiresAt: result.expiresAt,
    lastVerifiedAt: now,
    lastRefreshedAt: now,
    lastError: null,
    meta: { accountType: profile.accountType },
    connectedById: userId,
  };
  const accessToken = encrypt(result.accessToken);
  return prisma.$transaction(async (tx) => {
    const account = await tx.externalAccount.upsert({
      where: { workspaceId_provider_externalId: { workspaceId, provider, externalId: profile.externalId } },
      create: { workspaceId, provider, externalId: profile.externalId, authType: "oauth", ...fields },
      update: fields,
    });
    await tx.accountCredential.upsert({
      where: { accountId: account.id },
      create: { accountId: account.id, accessToken },
      update: { accessToken, refreshToken: null },
    });
    return account;
  });
}

export async function accessTokenFor(accountId) {
  const c = await prisma.accountCredential.findUnique({ where: { accountId } });
  return c ? decrypt(c.accessToken) : null;
}

// Records a provider failure. A revoked token flips the status; anything else
// keeps it and notes the error, so one network blip doesn't disconnect an account.
export async function recordFailure(accountId, err) {
  const data = { lastError: String(err.message).slice(0, 500) };
  if (err.kind === "revoked") data.status = "REVOKED";
  else if (err.kind !== "transient") data.status = "ERROR";
  await prisma.externalAccount.update({ where: { id: accountId }, data });
}

// Checks the token still works and refreshes the profile.
export async function verifyAccount(account) {
  const adapter = adapterFor(account.provider);
  const token = await accessTokenFor(account.id);
  if (!adapter || !token) {
    return prisma.externalAccount.update({ where: { id: account.id }, data: { status: "DISCONNECTED", lastError: "No stored sign-in. Connect the account again." } });
  }
  if (effectiveStatus(account) === "EXPIRED") {
    return prisma.externalAccount.update({ where: { id: account.id }, data: { status: "EXPIRED", lastError: "The sign-in expired. Connect the account again." } });
  }
  try {
    const p = await adapter.fetchProfile(token);
    if (p.externalId !== account.externalId) throw Object.assign(new Error("The stored sign-in belongs to a different account."), { kind: "other" });
    return prisma.externalAccount.update({
      where: { id: account.id },
      data: { username: p.username, displayName: p.displayName, avatarUrl: p.avatarUrl, status: "CONNECTED", lastVerifiedAt: new Date(), lastSyncedAt: new Date(), lastError: null, meta: { ...(account.meta ?? {}), accountType: p.accountType } },
    });
  } catch (err) {
    await recordFailure(account.id, err);
    return prisma.externalAccount.findUnique({ where: { id: account.id } });
  }
}

export async function disconnectAccount(account) {
  await prisma.$transaction([
    prisma.accountCredential.deleteMany({ where: { accountId: account.id } }),
    prisma.socialBrand.updateMany({ where: { accountId: account.id }, data: { accountId: null } }),
    prisma.externalAccount.update({ where: { id: account.id }, data: { status: "DISCONNECTED", tokenExpiresAt: null, lastError: null } }),
  ]);
}

// Worker step: mark run-out tokens expired and refresh those close to expiry.
let lastRefreshRun = 0;
export async function refreshDueAccounts(now = new Date(), { force = false } = {}) {
  if (!force && now.getTime() - lastRefreshRun < 60 * 60000) return { refreshed: 0, expired: 0, failed: 0 };
  lastRefreshRun = now.getTime();
  const { count: expired } = await prisma.externalAccount.updateMany({
    where: { status: "CONNECTED", tokenExpiresAt: { lte: now } },
    data: { status: "EXPIRED", lastError: "The sign-in expired. Connect the account again." },
  });
  const soon = new Date(now.getTime() + REFRESH_WINDOW_DAYS * 86400000);
  const due = await prisma.externalAccount.findMany({
    where: { status: "CONNECTED", tokenExpiresAt: { lte: soon } },
    take: 100,
  });
  let refreshed = 0;
  let failed = 0;
  for (const a of due) {
    if (!shouldRefresh(a, now)) continue;
    const adapter = adapterFor(a.provider);
    if (!adapter?.refreshToken || !adapter.configured()) continue;
    try {
      const token = await accessTokenFor(a.id);
      if (!token) continue;
      const r = await adapter.refreshToken(token);
      await prisma.$transaction([
        prisma.accountCredential.update({ where: { accountId: a.id }, data: { accessToken: encrypt(r.accessToken) } }),
        prisma.externalAccount.update({ where: { id: a.id }, data: { tokenExpiresAt: r.expiresAt, lastRefreshedAt: now, lastError: null } }),
      ]);
      refreshed++;
    } catch (err) {
      failed++;
      console.warn(`[accounts] refresh failed for ${a.provider}:${a.username}:`, err.message);
      await recordFailure(a.id, err).catch(() => {});
    }
  }
  if (refreshed || expired || failed) console.info(`[accounts] ${refreshed} refreshed, ${expired} expired, ${failed} failed`);
  return { refreshed, expired, failed };
}
