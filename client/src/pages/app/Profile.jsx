import { useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import { setMeCache, useMe } from "../../components/app/useMe.js";
import Avatar from "../../components/Avatar.jsx";
import { AvatarEditor, CoverEditor } from "../../components/ProfileMedia.jsx";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { friendlyAuthError } from "../../lib/authErrors.js";
import { supabase } from "../../lib/supabase.js";
import { useSession } from "../../lib/useSession.js";
import "../App.css";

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
      setMsg({ type: "", text: "" });
      toast.success("Name saved", { body: user.name });
    } catch (err) {
      setMsg({ type: "error", text: err.message });
      toast.error("Couldn't save your name", { body: err.message });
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
    setMsg({ type: "", text: "" });
    toast.success(hasPassword ? "Password changed" : "Password set", { body: hasPassword ? undefined : "You can now also log in with email." });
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
  const { me, error } = useMe(Boolean(session));
  if (!session) return <AppShell />;

  const user = session.user;
  const providers = [...new Set((user.identities ?? []).map((i) => i.provider))];
  const hasPassword = providers.includes("email");

  return (
    <AppShell>
      {error && <p className="alert alert--error" role="alert">{error}</p>}

      {/* Banner + avatar header. Both can be changed; see components/ProfileMedia.jsx. */}
      <section className="profile-hero rise">
        <div className="profile-hero__banner profile-hero__banner--editable"><CoverEditor user={user} /></div>
        <div className="profile-hero__body">
          <span className="profile-hero__avatar profile-hero__avatar--editable">
            <Avatar user={user} name={me?.user?.name} size={96} />
            <AvatarEditor user={user} />
          </span>
          <div className="profile-hero__text">
            {me ? <h1 className="profile-hero__name">{me.user.name || "Add your name"}</h1> : <Skeleton h={28} w={220} />}
            <p className="muted profile-head__email">{user.email}</p>
            <p className="muted small">Member since {formatDate(user.created_at)}</p>
          </div>
          <div className="profile-hero__stats">
            <div><strong>{me?.workspaces?.length ?? "–"}</strong><span>Workspaces</span></div>
            <div><strong>{providers.length}</strong><span>Sign-in methods</span></div>
          </div>
        </div>
      </section>

      {!me && !error && <div className="card"><Skeleton h={18} w="30%" /><Skeleton h={40} style={{ marginTop: 16 }} /><Skeleton h={40} style={{ marginTop: 12 }} /></div>}

      {me && (
        <div className="profile-grid">
          <section className="card rise" style={{ "--i": 1 }}>
            <h2 className="card__title">Personal details</h2>
            <NameForm me={me} onSaved={(u) => setMeCache((m) => ({ ...m, user: u }))} />
          </section>

          <section className="card rise" style={{ "--i": 2 }}>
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

          <section className="card rise" style={{ "--i": 3 }}>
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
        </div>
      )}
    </AppShell>
  );
}
