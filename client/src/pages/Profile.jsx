import { useEffect, useState } from "react";
import AppHeader from "../components/AppHeader.jsx";
import SiteFooter from "../components/SiteFooter.jsx";
import Avatar from "../components/Avatar.jsx";
import { api } from "../lib/api.js";
import { friendlyAuthError } from "../lib/authErrors.js";
import { navigate } from "../lib/router.jsx";
import { supabase } from "../lib/supabase.js";
import { useSession } from "../lib/useSession.js";
import "./App.css";

const PROVIDER_LABEL = { google: "Google", email: "Email and password" };

function titleCase(s) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { dateStyle: "long" }) : "";
}

function NameForm({ me, onSaved }) {
  const [name, setName] = useState(me.user.name ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const dirty = name.trim() !== (me.user.name ?? "");

  async function onSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return setMsg({ type: "error", text: "Enter your name." });
    setBusy(true);
    setMsg({ type: "", text: "" });
    try {
      const { user } = await api("/me", { method: "PATCH", body: { name } });
      onSaved(user);
      setName(user.name);
      setMsg({ type: "ok", text: "Name saved." });
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form form--tight" onSubmit={onSubmit}>
      <label className="field">
        <span>Full name</span>
        <input value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>Email</span>
        <input value={me.user.email} readOnly disabled />
        <small className="muted">Your email is the one you signed in with and can't be changed here.</small>
      </label>
      <div aria-live="polite">
        {msg.text && <p className={`alert alert--${msg.type}`}>{msg.text}</p>}
      </div>
      <div>
        <button className="button button--primary" disabled={busy || !dirty}>
          {busy ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}

function PasswordForm({ hasPassword }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  async function onSubmit(e) {
    e.preventDefault();
    if (password.length < 8) return setMsg({ type: "error", text: "Use at least 8 characters." });
    if (password !== confirm) return setMsg({ type: "error", text: "Passwords don't match." });
    setBusy(true);
    setMsg({ type: "", text: "" });
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setMsg({ type: "error", text: friendlyAuthError(error) });
    setPassword("");
    setConfirm("");
    setMsg({ type: "ok", text: hasPassword ? "Password changed." : "Password set. You can now also log in with email." });
  }

  return (
    <form className="form form--tight" onSubmit={onSubmit}>
      <p className="muted small-text">
        {hasPassword
          ? "Choose a new password for logging in with your email."
          : "You sign in with Google. Add a password if you also want to log in with your email."}
      </p>
      <div className="form-row">
        <label className="field">
          <span>New password</span>
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field">
          <span>Confirm password</span>
          <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
      </div>
      <div aria-live="polite">
        {msg.text && <p className={`alert alert--${msg.type}`}>{msg.text}</p>}
      </div>
      <div>
        <button className="button button--ghost" disabled={busy || !password}>
          {busy ? "Saving…" : hasPassword ? "Change password" : "Set password"}
        </button>
      </div>
    </form>
  );
}

export default function Profile() {
  const session = useSession();
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (session === null) navigate("/login", { replace: true });
    if (session) api("/me").then(setMe).catch((err) => setError(err.message));
  }, [session]);

  if (!session) return null;

  const user = session.user;
  const providers = [...new Set((user.identities ?? []).map((i) => i.provider))];
  const hasPassword = providers.includes("email");

  return (
    <div className="shell">
      <AppHeader session={session} name={me?.user?.name} />
      <main className="dash">
        {error && <p className="alert alert--error" role="alert">{error}</p>}
        {!me && !error && <p className="muted">Loading your profile…</p>}

        {me && (
          <>
            <section className="card profile-head">
              <Avatar user={user} name={me.user.name} size={72} />
              <div>
                <h1 className="card__title card__title--big">{me.user.name || "Add your name"}</h1>
                <p className="muted profile-head__email">{me.user.email}</p>
                <p className="muted small">Member since {formatDate(user.created_at)}</p>
              </div>
            </section>

            <section className="card">
              <h2 className="card__title">Personal details</h2>
              <NameForm me={me} onSaved={(u) => setMe((m) => ({ ...m, user: u }))} />
            </section>

            <section className="card">
              <h2 className="card__title">Sign-in methods</h2>
              <ul className="list">
                {providers.map((p) => (
                  <li key={p} className="list__row">
                    <span>{PROVIDER_LABEL[p] ?? titleCase(p)}</span>
                    <span className="pill pill--ok">Connected</span>
                  </li>
                ))}
              </ul>
              <PasswordForm hasPassword={hasPassword} />
            </section>

            <section className="card">
              <h2 className="card__title">Workspaces</h2>
              {me.workspaces.length === 0 ? (
                <p className="muted">You're not in a workspace yet. Create one on the Workspace page.</p>
              ) : (
                <ul className="list">
                  {me.workspaces.map((w) => (
                    <li key={w.id} className="list__row">
                      <span>
                        <strong>{w.name}</strong>
                        <span className="muted"> · {w.planDetails.name} plan</span>
                      </span>
                      <span className="pill">{titleCase(w.role)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
      <SiteFooter compact />
    </div>
  );
}
