import { useEffect, useState } from "react";
import { Link, navigate } from "../lib/router.jsx";
import { supabase, supabaseConfigured } from "../lib/supabase.js";
import { useSession } from "../lib/useSession.js";
import "./App.css";

export default function AuthPage({ mode }) {
  const isSignup = mode === "signup";
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Remember a plan picked on the pricing page so the dashboard can offer it.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("plan")) {
      sessionStorage.setItem(
        "esvyra:intendedPlan",
        JSON.stringify({ plan: params.get("plan"), interval: params.get("interval") ?? "monthly" }),
      );
    }
  }, []);

  useEffect(() => {
    if (session) navigate("/app", { replace: true });
  }, [session]);

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (isSignup) {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/app` },
        });
        if (err) throw err;
        if (!data.session) setNotice("Check your email to confirm your account, then log in.");
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <Link to="/" className="brand">
        <span className="brand__logo">E</span> Esvyra
      </Link>
      <div className="card auth__card">
        <h1 className="card__title">{isSignup ? "Create your account" : "Welcome back"}</h1>
        <p className="muted">
          {isSignup ? "Start on the Free plan. Upgrade any time." : "Log in to your workspace."}
        </p>

        {!supabaseConfigured ? (
          <p className="alert alert--error">
            Sign-in isn't configured. Copy client/.env.example to client/.env and restart.
          </p>
        ) : (
          <form className="form" onSubmit={onSubmit}>
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                autoComplete={isSignup ? "new-password" : "current-password"}
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error && <p className="alert alert--error">{error}</p>}
            {notice && <p className="alert alert--ok">{notice}</p>}
            <button className="button button--primary" disabled={busy}>
              {busy ? "Please wait…" : isSignup ? "Create account" : "Log in"}
            </button>
          </form>
        )}

        <p className="muted auth__switch">
          {isSignup ? "Already have an account? " : "New to Esvyra? "}
          <Link to={isSignup ? "/login" : "/signup"}>{isSignup ? "Log in" : "Create an account"}</Link>
        </p>
      </div>
    </main>
  );
}
