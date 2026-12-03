import { useEffect, useState } from "react";
import { friendlyAuthError, readRedirectError } from "../lib/authErrors.js";
import { Link, navigate } from "../lib/router.jsx";
import { supabase, supabaseConfigured } from "../lib/supabase.js";
import { useSession } from "../lib/useSession.js";
import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";
import "./App.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const COPY = {
  login: {
    title: "Welcome back",
    lead: "Log in to your Esvyra workspace.",
    submit: "Log in",
    busy: "Logging in…",
  },
  signup: {
    title: "Create your account",
    lead: "Start on the Free plan. Upgrade any time.",
    submit: "Create account",
    busy: "Creating account…",
  },
  forgot: {
    title: "Reset your password",
    lead: "Enter your email and we'll send you a link to choose a new password.",
    submit: "Send reset link",
    busy: "Sending…",
  },
};

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function AuthPage({ mode }) {
  const copy = COPY[mode];
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState({});
  const [busy, setBusy] = useState(""); // "", "form", "google", "resend"
  const [error, setError] = useState(() => readRedirectError() ?? "");
  const [notice, setNotice] = useState("");
  const [canResend, setCanResend] = useState(false);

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

  // Signed in (including straight after Google): go to the app.
  useEffect(() => {
    if (session) navigate("/app", { replace: true });
  }, [session]);

  // Reset messages when switching between login / signup / forgot.
  useEffect(() => {
    setNotice("");
    setCanResend(false);
    setTouched({});
  }, [mode]);

  const fieldErrors = {
    email: !email ? "Enter your email." : !EMAIL_RE.test(email) ? "That email doesn't look right." : "",
    password:
      mode === "forgot"
        ? ""
        : !password
          ? "Enter your password."
          : mode === "signup" && password.length < 8
            ? "Use at least 8 characters."
            : "",
    confirm: mode === "signup" && confirm !== password ? "Passwords don't match." : "",
  };
  const show = (name) => (touched[name] || touched.submit) && fieldErrors[name];

  async function onGoogle() {
    setError("");
    setNotice("");
    setBusy("google");
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/login` },
    });
    // On success the browser leaves for Google, so only errors land here.
    if (err) {
      setError(friendlyAuthError(err));
      setBusy("");
    }
  }

  async function onResend() {
    setBusy("resend");
    setError("");
    const { error: err } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    });
    setBusy("");
    if (err) setError(friendlyAuthError(err));
    else setNotice(`We sent a new confirmation link to ${email}.`);
  }

  async function onSubmit(e) {
    e.preventDefault();
    setTouched((t) => ({ ...t, submit: true }));
    setError("");
    setNotice("");
    setCanResend(false);
    if (Object.values(fieldErrors).some(Boolean)) return;

    setBusy("form");
    try {
      if (mode === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/login` },
        });
        if (err) throw err;
        // With "Confirm email" on, Supabase returns a user with no session, and
        // returns no identities if the email is already registered.
        if (data.user && data.user.identities?.length === 0) {
          throw { code: "user_already_exists" };
        }
        if (!data.session) {
          setNotice(`Almost there! We sent a confirmation link to ${email}. Open it to finish signing up.`);
          setCanResend(true);
        }
      } else if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) {
          if (err.code === "email_not_confirmed") setCanResend(true);
          throw err;
        }
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (err) throw err;
        setNotice(`If an account exists for ${email}, a reset link is on its way.`);
      }
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="page">
      <SiteNav />
      <main className="auth">
      <div className="card auth__card">
        <h1 className="card__title">{copy.title}</h1>
        <p className="muted">{copy.lead}</p>

        {!supabaseConfigured ? (
          <p className="alert alert--error" role="alert">
            Sign-in isn't configured. Copy client/.env.example to client/.env and restart.
          </p>
        ) : (
          <>
            {mode !== "forgot" && (
              <>
                <button
                  type="button"
                  className="button button--google"
                  onClick={onGoogle}
                  disabled={Boolean(busy)}
                >
                  <GoogleIcon />
                  {busy === "google" ? "Opening Google…" : "Continue with Google"}
                </button>
                <div className="divider"><span>or with email</span></div>
              </>
            )}

            <form className="form form--tight" onSubmit={onSubmit} noValidate>
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  aria-invalid={Boolean(show("email"))}
                  onChange={(e) => setEmail(e.target.value.trim())}
                  onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                />
                {show("email") && <small className="field__error">{fieldErrors.email}</small>}
              </label>

              {mode !== "forgot" && (
                <label className="field">
                  <span className="field__row">
                    Password
                    {mode === "login" && (
                      <Link to="/forgot-password" className="field__link">Forgot password?</Link>
                    )}
                  </span>
                  <span className="field__password">
                    <input
                      type={showPassword ? "text" : "password"}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      value={password}
                      aria-invalid={Boolean(show("password"))}
                      onChange={(e) => setPassword(e.target.value)}
                      onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                    />
                    <button
                      type="button"
                      className="field__toggle"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </span>
                  {show("password") ? (
                    <small className="field__error">{fieldErrors.password}</small>
                  ) : (
                    mode === "signup" && <small className="muted">At least 8 characters.</small>
                  )}
                </label>
              )}

              {mode === "signup" && (
                <label className="field">
                  <span>Confirm password</span>
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirm}
                    aria-invalid={Boolean(show("confirm"))}
                    onChange={(e) => setConfirm(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, confirm: true }))}
                  />
                  {show("confirm") && <small className="field__error">{fieldErrors.confirm}</small>}
                </label>
              )}

              <div aria-live="polite">
                {error && <p className="alert alert--error" role="alert">{error}</p>}
                {notice && <p className="alert alert--ok">{notice}</p>}
              </div>

              {canResend && (
                <button type="button" className="linklike" onClick={onResend} disabled={Boolean(busy)}>
                  {busy === "resend" ? "Sending…" : "Resend confirmation email"}
                </button>
              )}

              <button className="button button--primary" disabled={Boolean(busy)}>
                {busy === "form" ? copy.busy : copy.submit}
              </button>
            </form>
          </>
        )}

        <p className="muted auth__switch">
          {mode === "signup" && (
            <>Already have an account? <Link to="/login">Log in</Link></>
          )}
          {mode === "login" && (
            <>New to Esvyra? <Link to="/signup">Create an account</Link></>
          )}
          {mode === "forgot" && (
            <>Remembered it? <Link to="/login">Back to log in</Link></>
          )}
        </p>
      </div>
      </main>
      <SiteFooter />
    </div>
  );
}
