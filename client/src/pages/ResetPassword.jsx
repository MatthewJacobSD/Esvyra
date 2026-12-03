import { useEffect, useState } from "react";
import { friendlyAuthError, readRedirectError } from "../lib/authErrors.js";
import { Link, navigate } from "../lib/router.jsx";
import { supabase } from "../lib/supabase.js";
import { useSession } from "../lib/useSession.js";
import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";
import "./App.css";

// Reached from the reset email. supabase-js turns the link's code into a session.
export default function ResetPassword() {
  const session = useSession();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => readRedirectError() ?? "");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => navigate("/app", { replace: true }), 1500);
    return () => clearTimeout(t);
  }, [done]);

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("Use at least 8 characters.");
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) setError(friendlyAuthError(err));
    else setDone(true);
  }

  return (
    <div className="page">
      <SiteNav />
      <main className="auth">
      <div className="card auth__card">
        <h1 className="card__title">Choose a new password</h1>
        {session === undefined && <p className="muted">Checking your link…</p>}
        {session === null && (
          <>
            <p className="alert alert--error" role="alert">
              {error || "This reset link is invalid or has expired."}
            </p>
            <Link to="/forgot-password" className="button button--primary auth__block">Request a new link</Link>
          </>
        )}
        {session && (
          <form className="form form--tight" onSubmit={onSubmit}>
            <label className="field">
              <span>New password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <small className="muted">At least 8 characters.</small>
            </label>
            <div aria-live="polite">
              {error && <p className="alert alert--error" role="alert">{error}</p>}
              {done && <p className="alert alert--ok">Password updated. Taking you to your workspace…</p>}
            </div>
            <button className="button button--primary" disabled={busy || done}>
              {busy ? "Saving…" : "Save password"}
            </button>
          </form>
        )}
      </div>
      </main>
      <SiteFooter />
    </div>
  );
}
