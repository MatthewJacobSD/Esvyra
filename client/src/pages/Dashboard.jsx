import { useCallback, useEffect, useState } from "react";
import { PLANS, priceFor } from "@esvyra/shared/plans";
import { api } from "../lib/api.js";
import { Link, navigate } from "../lib/router.jsx";
import { supabase } from "../lib/supabase.js";
import { useSession } from "../lib/useSession.js";
import "./App.css";

const STATUS_LABEL = {
  TRIALING: "Trial",
  ACTIVE: "Active",
  PAST_DUE: "Payment due",
  CANCELED: "Canceled",
};

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" }) : null;
}

function CreateWorkspace({ onCreated }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/workspaces", { method: "POST", body: { name } });
      onCreated();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2 className="card__title">Name your workspace</h2>
      <p className="muted">Usually your agency or team name. You can have teammates join it later.</p>
      <form className="form form--inline" onSubmit={onSubmit}>
        <label className="field field--grow">
          <span>Workspace name</span>
          <input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="button button--primary" disabled={busy}>
          {busy ? "Creating…" : "Create workspace"}
        </button>
      </form>
      {error && <p className="alert alert--error">{error}</p>}
    </div>
  );
}

function PlanPicker({ workspace }) {
  const intended = JSON.parse(sessionStorage.getItem("esvyra:intendedPlan") ?? "null");
  const [billing, setBilling] = useState(intended?.interval === "yearly" ? "yearly" : "monthly");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const canManage = workspace.role === "OWNER" || workspace.role === "ADMIN";
  const subscribed = workspace.plan !== "FREE";

  async function go(path, body, key) {
    setBusy(key);
    setError("");
    try {
      const { url } = await api(`/workspaces/${workspace.id}/billing/${path}`, { method: "POST", body });
      sessionStorage.removeItem("esvyra:intendedPlan");
      window.location.assign(url);
    } catch (err) {
      setError(err.message);
      setBusy("");
    }
  }

  return (
    <div className="card">
      <div className="card__head">
        <h2 className="card__title">Plans</h2>
        {!subscribed && (
          <div className="toggle" role="group" aria-label="Billing period">
            {["monthly", "yearly"].map((b) => (
              <button
                key={b}
                type="button"
                className={billing === b ? "is-active" : ""}
                aria-pressed={billing === b}
                onClick={() => setBilling(b)}
              >
                {b === "monthly" ? "Monthly" : "Yearly −20%"}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="plan-grid">
        {PLANS.map((plan) => {
          const current = plan.id === workspace.plan;
          const selfServe = typeof plan.priceMonthly === "number" && plan.priceMonthly > 0;
          const contactOnly = typeof plan.priceMonthly !== "number";
          const highlight = intended?.plan === plan.id && !current;
          return (
            <div key={plan.id} className={`plan-tile${current ? " is-current" : ""}${highlight ? " is-intended" : ""}`}>
              <div className="plan-tile__name">{plan.name}</div>
              <div className="plan-tile__price">
                {contactOnly ? "Custom" : `€${priceFor(plan, billing)}`}
                <span>{selfServe ? " /user/mo" : ""}</span>
              </div>
              {current ? (
                <span className="pill">Current plan</span>
              ) : contactOnly ? (
                <a className="button button--ghost button--small" href={plan.contactUrl ?? "mailto:sales@esvyra.com"}>
                  Contact sales
                </a>
              ) : !selfServe || subscribed ? null : (
                <button
                  className="button button--primary button--small"
                  disabled={!canManage || Boolean(busy)}
                  onClick={() => go("checkout", { plan: plan.id, interval: billing.toUpperCase() }, plan.id)}
                >
                  {busy === plan.id ? "Opening…" : `Upgrade to ${plan.name}`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {subscribed && canManage && (
        <p className="muted">
          To switch plans, change seats, update your card or cancel, use{" "}
          <button className="linklike" disabled={Boolean(busy)} onClick={() => go("portal", undefined, "portal")}>
            Manage billing
          </button>
          .
        </p>
      )}
      {!canManage && <p className="muted">Only workspace owners and admins can change the plan.</p>}
      {error && <p className="alert alert--error">{error}</p>}
    </div>
  );
}

export default function Dashboard() {
  const session = useSession();
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");
  const checkout = new URLSearchParams(window.location.search).get("checkout");

  const load = useCallback(() => {
    api("/me").then(setMe).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (session === null) navigate("/login", { replace: true });
    if (session) load();
  }, [session, load]);

  // Stripe's webhook can land a moment after the redirect; refresh once.
  useEffect(() => {
    if (checkout === "success") {
      const t = setTimeout(load, 2500);
      return () => clearTimeout(t);
    }
  }, [checkout, load]);

  if (!session) return null;

  const workspace = me?.workspaces?.[0];
  const status = workspace && STATUS_LABEL[workspace.subscriptionStatus];

  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="brand brand--small">
          <span className="brand__logo">E</span> Esvyra
        </Link>
        <div className="topbar__right">
          <span className="muted">{session.user.email}</span>
          <button className="button button--ghost button--small" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </div>
      </header>

      <main className="dash">
        {checkout === "success" && (
          <p className="alert alert--ok">Thanks! Your subscription is being set up. This page updates in a moment.</p>
        )}
        {checkout === "canceled" && <p className="alert">Checkout was canceled. You're still on your current plan.</p>}
        {error && <p className="alert alert--error">{error}</p>}

        {!me && !error && <p className="muted">Loading…</p>}

        {me && !workspace && <CreateWorkspace onCreated={load} />}

        {workspace && (
          <>
            <div className="card">
              <p className="muted small">Workspace</p>
              <h1 className="card__title card__title--big">{workspace.name}</h1>
              <div className="facts">
                <div>
                  <span className="muted small">Plan</span>
                  <strong>{workspace.planDetails.name}</strong>
                </div>
                {workspace.plan !== "FREE" && (
                  <div>
                    <span className="muted small">Status</span>
                    <strong>{status}</strong>
                  </div>
                )}
                {workspace.subscriptionStatus === "TRIALING" && workspace.trialEndsAt && (
                  <div>
                    <span className="muted small">Trial ends</span>
                    <strong>{formatDate(workspace.trialEndsAt)}</strong>
                  </div>
                )}
                {workspace.plan !== "FREE" && workspace.currentPeriodEnd && (
                  <div>
                    <span className="muted small">{workspace.cancelAtPeriodEnd ? "Ends on" : "Renews on"}</span>
                    <strong>{formatDate(workspace.currentPeriodEnd)}</strong>
                  </div>
                )}
                <div>
                  <span className="muted small">Your role</span>
                  <strong>{workspace.role.charAt(0) + workspace.role.slice(1).toLowerCase()}</strong>
                </div>
              </div>
            </div>
            <PlanPicker workspace={workspace} />
          </>
        )}
      </main>
    </div>
  );
}
