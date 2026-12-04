import { useCallback, useEffect, useState } from "react";
import { daysLeft, providerById, STATUSES } from "@esvyra/shared/accounts";
import AppShell from "../../components/app/AppShell.jsx";
import BrandIcon from "../../components/app/BrandIcon.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { Link } from "../../lib/router.jsx";
import { useSession } from "../../lib/useSession.js";
import "./Devices.css";
import "./Accounts.css";

// External accounts, each signed in on its own through the provider's official
// login. This page shows the API connection only: it says nothing about apps
// on phones, because Esvyra doesn't drive social apps on devices.

const TONE = { ok: "tone--live", warn: "tone--warning", bad: "tone--danger", muted: "tone--muted" };
const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const timeFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function expiryText(a) {
  if (a.status !== "CONNECTED" || !a.tokenExpiresAt) return null;
  const d = daysLeft(a);
  return d <= 0 ? "Sign-in expires today" : `Sign-in renews automatically · ${d} ${d === 1 ? "day" : "days"} left`;
}

export default function Accounts() {
  const session = useSession();
  const { me, workspace, error: meError } = useWorkspace(Boolean(session));
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/accounts`)
      .then(setData)
      .catch((err) => {
        toast.error("Couldn't load accounts", { body: err.message });
        setData({ accounts: [], providers: [], canManage: false });
      });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);

  // Coming back from the provider's sign-in.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const s = q.get("account");
    if (!s) return;
    if (s === "connected") toast.success("Account connected", { body: `${q.get("message") ?? "The account"} is ready to use.` });
    else if (s === "cancelled") toast.info("Sign-in cancelled");
    else toast.error("Account not connected", { body: q.get("message") ?? "Please try again." });
    window.history.replaceState({}, "", "/app/accounts");
  }, []);

  async function connect(providerId) {
    setBusy(`connect:${providerId}`);
    try {
      const r = await api(`/workspaces/${workspace.id}/accounts/connect/${providerId}`, { method: "POST" });
      window.location.assign(r.url);
    } catch (err) {
      toast.error("Can't connect yet", { body: err.message });
      setBusy("");
    }
  }

  async function verify(a) {
    setBusy(a.id);
    try {
      const r = await api(`/workspaces/${workspace.id}/accounts/${a.id}/verify`, { method: "POST" });
      if (r.account.status === "CONNECTED") toast.success(`@${r.account.username} checked`, { body: "The sign-in works." });
      else toast.error(`@${r.account.username} needs attention`, { body: r.account.lastError ?? STATUSES[r.account.status].label });
      load();
    } catch (err) {
      toast.error("Couldn't check the account", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function disconnect(a, remove) {
    const brands = a.brands.length ? ` ${a.brands.map((b) => b.name).join(", ")} will stop posting to it.` : "";
    const ok = await confirmAction(
      remove
        ? { title: `Remove @${a.username}?`, body: `Its record and stored sign-in are deleted.${brands}`, action: "Remove", danger: true }
        : { title: `Disconnect @${a.username}?`, body: `Esvyra deletes its stored sign-in.${brands} You can connect it again at any time.`, action: "Disconnect", danger: true },
    );
    if (!ok) return;
    setBusy(a.id);
    try {
      await api(`/workspaces/${workspace.id}/accounts/${a.id}${remove ? "?remove=1" : ""}`, { method: "DELETE" });
      toast.info(remove ? `@${a.username} removed` : `@${a.username} disconnected`);
      load();
    } catch (err) {
      toast.error("Couldn't update the account", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  const providers = data?.providers ?? [];
  const canManage = Boolean(data?.canManage);
  const ig = providers.find((p) => p.id === "instagram");

  const shell = (children) => (
    <AppShell
      eyebrow={workspace?.name ?? "Accounts"}
      title="Accounts"
      actions={canManage && ig ? (
        <button type="button" className="btn-d" onClick={() => connect("instagram")} disabled={!ig.configured || busy === "connect:instagram"} title={!ig.configured ? "Add the server keys first" : undefined}>
          <Icon name="plus" size={15} /> Connect Instagram account
        </button>
      ) : null}
    >
      {children}
    </AppShell>
  );
  if (meError) return shell(<p className="alert alert--error">{meError}</p>);
  if (!me || !data) return shell(<div className="device-grid">{[0, 1, 2].map((n) => <div key={n} className="box"><Skeleton h={44} w={44} /><Skeleton h={14} w="60%" style={{ marginTop: 14 }} /></div>)}</div>);

  const list = data.accounts;
  const n = (s) => list.filter((a) => a.status === s).length;
  const attention = list.filter((a) => ["EXPIRED", "REVOKED", "ERROR"].includes(a.status)).length;

  return shell(
    <>
      <div className="stat-strip rise">
        <div><p className="label">Accounts</p><strong>{list.length}</strong></div>
        <div><p className="label">Connected</p><strong>{n("CONNECTED")}</strong></div>
        <div><p className="label">Need attention</p><strong>{attention}</strong></div>
      </div>

      {providers.filter((p) => !p.configured).map((p) => (
        <div key={p.id} className="box acct-setup rise" style={{ "--i": 1 }}>
          <p><strong>{p.name} sign-in isn't set up on the server yet.</strong> Accounts can't be connected until it is.</p>
          {p.missing.length > 0 && (
            <p className="small muted">
              Add {p.missing.map((k, i) => <span key={k}>{i ? ", " : ""}<code>{k}</code></span>)} to the API server's environment (Render › Esvyra › Environment), then redeploy.
              {" "}The Instagram app id and secret come from the Meta app dashboard under Instagram › API setup with Instagram login.
            </p>
          )}
        </div>
      ))}

      {list.length === 0 ? (
        <div className="box empty-hero rise">
          <span className="empty-hero__icon"><BrandIcon id="instagram" size={22} /></span>
          <h2>No accounts yet</h2>
          <p className="muted">{ig?.note ?? "Connect each account with its own sign-in."} Connect as many as you run; each keeps its own sign-in, so there's no logging in and out to switch.</p>
          {!canManage && <p className="small muted">A Manager or above connects accounts.</p>}
        </div>
      ) : (
        <div className="device-grid">
          {list.map((a, i) => {
            const s = STATUSES[a.status] ?? STATUSES.ERROR;
            const p = providerById(a.provider);
            const expiry = expiryText(a);
            return (
              <article key={a.id} className="dcard rise" style={{ "--i": i }}>
                <div className="dcard__head">
                  <span className="acct-face">
                    {a.avatarUrl ? <img src={a.avatarUrl} alt="" referrerPolicy="no-referrer" /> : <BrandIcon id={a.provider} size={22} />}
                    <span className="acct-face__badge"><BrandIcon id={a.provider} size={11} /></span>
                  </span>
                  <div className="dcard__id">
                    <h2 className="dcard__name" title={a.username}>@{a.username || a.externalId}</h2>
                    <p className="dcard__model"><span>{a.displayName || p?.name}{a.accountType ? ` · ${a.accountType === "MEDIA_CREATOR" ? "Creator" : a.accountType === "BUSINESS" ? "Business" : a.accountType}` : ""}</span></p>
                  </div>
                  <span className={`tone ${TONE[s.tone]} dcard__status`}>{s.label}</span>
                </div>

                <dl className="acct-facts">
                  <div><dt>Sign-in</dt><dd>{p?.method ?? a.authType}</dd></div>
                  <div><dt>Permissions</dt><dd>{a.scopes.length ? a.scopes.map((x) => x.replace(/^instagram_business_/, "")).join(", ") : "None"}</dd></div>
                  <div><dt>Last checked</dt><dd>{a.lastVerifiedAt ? timeFmt.format(new Date(a.lastVerifiedAt)) : "Never"}</dd></div>
                  <div><dt>Added</dt><dd>{dateFmt.format(new Date(a.createdAt))}{a.connectedBy ? ` by ${a.connectedBy}` : ""}</dd></div>
                </dl>

                {expiry && <p className="small muted acct-line"><Icon name="lock" size={13} /> {expiry}</p>}
                {a.lastError && a.status !== "CONNECTED" && <p className="small acct-error">{a.lastError}</p>}

                <p className="dcard__models">
                  <span className="label">Brands</span>
                  {a.brands.length
                    ? a.brands.map((b) => <Link key={b.id} to="/app/scheduler" className="dcard__model-chip">{b.name}</Link>)
                    : <span className="small muted">Not linked. Pick it on a brand in the Post scheduler.</span>}
                </p>

                {canManage && (
                  <div className="dcard__actions">
                    {a.status === "CONNECTED" || a.status === "ERROR" ? (
                      <button type="button" className="btn-q" onClick={() => verify(a)} disabled={busy === a.id}>{busy === a.id ? "Checking…" : "Check"}</button>
                    ) : null}
                    {a.status !== "CONNECTED" && (
                      <button type="button" className="btn-d btn-sm" onClick={() => connect(a.provider)} disabled={!providers.find((x) => x.id === a.provider)?.configured}>Reconnect</button>
                    )}
                    <span style={{ flex: 1 }} />
                    {a.status !== "DISCONNECTED" ? (
                      <button type="button" className="btn-q" onClick={() => disconnect(a, false)} disabled={busy === a.id}>Disconnect</button>
                    ) : (
                      <button type="button" className="btn-q" onClick={() => disconnect(a, true)} aria-label={`Remove @${a.username}`} disabled={busy === a.id}><Icon name="trash" size={13} /></button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <p className="small muted acct-foot">
        Accounts connect through the provider's official API. Esvyra publishes through that API; it doesn't sign in to apps on phones.
        {" "}Each connection asks for an Instagram sign-in, so pick the account you mean to add.
      </p>
    </>,
  );
}
