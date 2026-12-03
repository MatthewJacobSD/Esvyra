import { useEffect, useState } from "react";
import { Link, useLocation } from "../lib/router.jsx";
import { useSession } from "../lib/useSession.js";
import "./site.css";

const SECTIONS = [
  { id: "method", label: "Method" },
  { id: "features", label: "Features" },
  { id: "pricing", label: "Pricing" },
];

// Public navigation bar for the landing and sign-in pages.
export default function SiteNav() {
  const { pathname } = useLocation();
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const onLanding = pathname === "/";

  // Over the landing photo the bar starts transparent and firms up on scroll.
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const close = () => setOpen(false);

  // Close the mobile menu after navigating or pressing Escape.
  useEffect(close, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const sectionHref = (id) => (onLanding ? `#${id}` : `/#${id}`);

  const actions = session ? (
    <Link to="/app" className="btn btn--primary" onClick={close}>Open app</Link>
  ) : (
    <>
      <Link to="/login" className={`btn ${open ? "btn--outline" : "btn--ghost"}`} onClick={close}>Log in</Link>
      <Link to="/signup" className="btn btn--primary" onClick={close}>Get started</Link>
    </>
  );

  return (
    <header
      className={`nav${open ? " is-open" : ""}${onLanding ? " nav--overlay" : ""}${scrolled ? " is-scrolled" : ""}`}
    >
      <div className="container">
        <div className="nav__inner">
          <Link to="/" className="nav__brand" onClick={close}>
            <span className="nav__logo">E</span> Esvyra
          </Link>
          <nav className="nav__links" aria-label="Main">
            {SECTIONS.map((s) => (
              <a key={s.id} href={sectionHref(s.id)}>{s.label}</a>
            ))}
            <a href="mailto:sales@esvyra.com">Contact</a>
          </nav>
          <div className="nav__actions">{actions}</div>
          <button
            type="button"
            className="nav__toggle"
            aria-expanded={open}
            aria-controls="nav-panel"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="nav__toggle-bars" />
          </button>
        </div>
        <nav id="nav-panel" className="nav__panel" aria-label="Main">
          {SECTIONS.map((s) => (
            <a key={s.id} href={sectionHref(s.id)} onClick={close}>{s.label}</a>
          ))}
          <a href="mailto:sales@esvyra.com" onClick={close}>Contact</a>
          <div className="nav__panel-actions">{actions}</div>
        </nav>
      </div>
    </header>
  );
}
