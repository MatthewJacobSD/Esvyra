import { useEffect, useState } from "react";
import { PLANS, isContactSales, priceFor } from "@esvyra/shared/plans";
import { api } from "../../lib/api.js";
import AppShell from "../../components/app/AppShell.jsx";
import { refreshMe, useMe } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { toast } from "../../components/feedback/toast.js";
import { TEAM } from "../../data/demo.js";
import { useSession } from "../../lib/useSession.js";
import "../App.css";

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
      toast.success("Workspace created", { body: name });
      onCreated();
    } catch (err) {
      setError(err.message);
      toast.error("Couldn't create the workspace", { body: err.message });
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
          const contactOnly = isContactSales(plan);
          const selfServe = !contactOnly && plan.priceMonthly > 0;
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
                <a className="button button--ghost button--small" href={plan.contactUrl}>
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

export default function Workspace() {
  const session = useSession();
  const { me, error } = useMe(Boolean(session));
  const checkout = new URLSearchParams(window.location.search).get("checkout");

  // Stripe's webhook can land a moment after the redirect; refresh once.
  useEffect(() => {
    if (checkout === "success") {
      toast.success("Thanks for subscribing", { body: "Your plan updates in a moment." });
      const t = setTimeout(refreshMe, 2500);
      return () => clearTimeout(t);
    }
    if (checkout === "canceled") toast.info("Checkout canceled", { body: "You're still on your current plan." });
  }, [checkout]);

  const workspace = me?.workspaces?.[0];
  const status = workspace && STATUS_LABEL[workspace.subscriptionStatus];

  return (
    <AppShell eyebrow="Workspace" title={workspace?.name ?? "Your workspace"}>
      {error && <p className="alert alert--error">{error}</p>}
      {!me && !error && (
        <div className="card"><Skeleton h={22} w="40%" /><Skeleton h={14} w="70%" style={{ marginTop: 14 }} /><Skeleton h={14} w="55%" style={{ marginTop: 10 }} /></div>
      )}
      {me && !workspace && <CreateWorkspace onCreated={refreshMe} />}

      {workspace && (
        <>
          <div className="ws-hero rise">
            <span className="ws-hero__mark" aria-hidden="true">{workspace.name[0]}</span>
            <div className="facts">
              <div><span className="muted small">Plan</span><strong>{workspace.planDetails.name}</strong></div>
              {workspace.plan !== "FREE" && <div><span className="muted small">Status</span><strong>{status}</strong></div>}
              {workspace.subscriptionStatus === "TRIALING" && workspace.trialEndsAt && (
                <div><span className="muted small">Trial ends</span><strong>{formatDate(workspace.trialEndsAt)}</strong></div>
              )}
              {workspace.plan !== "FREE" && workspace.currentPeriodEnd && (
                <div><span className="muted small">{workspace.cancelAtPeriodEnd ? "Ends on" : "Renews on"}</span><strong>{formatDate(workspace.currentPeriodEnd)}</strong></div>
              )}
              <div><span className="muted small">Your role</span><strong>{workspace.role.charAt(0) + workspace.role.slice(1).toLowerCase()}</strong></div>
            </div>
          </div>

          <section className="box rise" style={{ "--i": 1 }}>
            <div className="box__head">
              <div>
                <h2 className="box__title">Team</h2>
                <p className="box__sub">Sample teammates for now. Invites arrive with real data.</p>
              </div>
              <button type="button" className="btn-g btn-sm" onClick={() => toast.info("Invite sent (preview)", { body: "Invitations will be emailed once team invites ship." })}>Invite teammate</button>
            </div>
            <ul className="team">
              {TEAM.map((m) => (
                <li key={m.email}>
                  <span className="dot-avatar" style={{ background: m.color }}>{m.initials}</span>
                  <span className="team__who"><strong>{m.name}</strong><small>{m.email}</small></span>
                  <span className="pill">{m.role}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="rise" style={{ "--i": 2 }}><PlanPicker workspace={workspace} /></div>
        </>
      )}
    </AppShell>
  );
}
