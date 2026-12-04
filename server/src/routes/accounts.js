import { Router } from "express";
import { PROVIDERS, providerById } from "@esvyra/shared/accounts";
import { can } from "@esvyra/shared/roles";
import { prisma } from "../db.js";
import { appUrl } from "../lib/appUrl.js";
import { requireMember, requireUser, UUID } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { audit, requirePermission } from "../lib/permissions.js";
import { sign, verify } from "../lib/secrets.js";
import { accountDto, adapterFor, disconnectAccount, missingEnv, saveConnection, verifyAccount } from "../lib/accounts/index.js";

// /api/workspaces/:workspaceId/accounts
// External accounts (Instagram professional accounts today), each signed in on
// its own through the provider's official login. Tokens never leave the server.
export const accounts = Router({ mergeParams: true });
accounts.use(requireUser, requireMember());
const canManage = requirePermission("accounts.manage");

const include = {
  connectedBy: { select: { name: true, email: true } },
  brands: { select: { id: true, name: true }, orderBy: { createdAt: "asc" } },
};

async function load(req) {
  if (!UUID.test(req.params.accountId ?? "")) throw new HttpError(404, "Account not found");
  const a = await prisma.externalAccount.findFirst({ where: { id: req.params.accountId, workspaceId: req.workspace.id }, include });
  if (!a) throw new HttpError(404, "Account not found");
  return a;
}

const label = (a) => `${providerById(a.provider)?.name ?? a.provider} @${a.username || a.externalId}`;

accounts.get("/", async (req, res) => {
  const rows = await prisma.externalAccount.findMany({
    where: { workspaceId: req.workspace.id },
    include,
    orderBy: [{ provider: "asc" }, { createdAt: "asc" }],
  });
  const manager = can(req.membership.role, "accounts.manage");
  res.json({
    canManage: manager,
    providers: PROVIDERS.map((p) => {
      const configured = adapterFor(p.id)?.configured() ?? false;
      return { id: p.id, name: p.name, method: p.method, note: p.note, configured, missing: manager && !configured ? missingEnv(p.id) : [] };
    }),
    accounts: rows.map((a) => accountDto(a)),
  });
});

// Starts a sign-in. The browser goes to the provider and comes back to the callback.
accounts.post("/connect/:provider", canManage, async (req, res) => {
  const p = providerById(req.params.provider);
  const adapter = p && adapterFor(p.id);
  if (!adapter) throw new HttpError(404, "Unknown provider");
  if (!adapter.configured()) {
    throw new HttpError(409, `${p.name} sign-in isn't set up on the server yet. Add ${missingEnv(p.id).join(", ")} to the server environment, then try again.`);
  }
  const state = sign("account-connect", { w: req.workspace.id, u: req.user.id, pr: p.id }, 10 * 60);
  res.json({ url: adapter.authUrl(state) });
});

accounts.post("/:accountId/verify", canManage, async (req, res) => {
  const a = await load(req);
  if (a.status === "DISCONNECTED") throw new HttpError(409, "This account is disconnected. Connect it again instead.");
  await verifyAccount(a);
  res.json({ account: accountDto(await load(req)) });
});

accounts.delete("/:accountId", canManage, async (req, res) => {
  const a = await load(req);
  // ?remove=1 deletes the record; otherwise it stays, disconnected, for history.
  if (req.query.remove === "1") {
    await prisma.externalAccount.delete({ where: { id: a.id } });
    await audit(null, req, "account.removed", { targetLabel: label(a) });
  } else {
    await disconnectAccount(a);
    await audit(null, req, "account.disconnected", { targetLabel: label(a) });
  }
  res.status(204).end();
});

// /api/accounts/callback/:provider: the provider sends the browser here after
// sign-in. No bearer token on this request, so the signed state says who started it.
export const accountCallback = Router();

accountCallback.get("/callback/:provider", async (req, res) => {
  const back = (status, message) => {
    const q = new URLSearchParams({ account: status, ...(message ? { message } : {}) });
    res.redirect(303, `${appUrl()}/app/accounts?${q}`);
  };
  if (req.query.error) return back("cancelled");
  const state = verify("account-connect", req.query.state);
  if (!state || state.pr !== req.params.provider || !UUID.test(state.w ?? "") || !UUID.test(state.u ?? "")) {
    return back("error", "That sign-in link expired. Start the connection again.");
  }
  const adapter = adapterFor(state.pr);
  if (!adapter?.configured()) return back("error", "This sign-in isn't set up on the server.");
  try {
    const membership = await prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId: state.w, userId: state.u } },
      include: { workspace: true, user: true },
    });
    if (!membership || !can(membership.role, "accounts.manage")) {
      return back("error", "Only Managers and above can connect accounts.");
    }
    const result = await adapter.exchangeCode(String(req.query.code ?? ""));
    const account = await saveConnection({ workspaceId: state.w, userId: state.u, provider: state.pr, result });
    await audit(null, { workspace: membership.workspace, user: membership.user }, "account.connected", { targetLabel: label(account) });
    back("connected", `@${account.username || account.externalId}`);
  } catch (err) {
    console.warn("[accounts] connect failed:", err.message);
    back("error", err.message.slice(0, 200));
  }
});
