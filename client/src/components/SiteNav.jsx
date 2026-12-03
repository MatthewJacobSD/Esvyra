import { useEffect, useState } from "react";
import { Link, useLocation } from "../lib/router.jsx";
import { useSession } from "../lib/useSession.js";
import { LogoMark } from "./brand/Logo.jsx";
import "./site.css";

const SECTIONS = [
  { id: "demo", label: "Demo" },
  { id: "product", label: "Product" },
  { id: "method", label: "How it works" },
  { id: "pricing", label: "Pricing" },
];

// Public navigation bar for the landing and sign-in pages.
export default function SiteNav() {
  const { pathname } = useLocation();
  const session = useSession();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const onLanding = pathname === "/";
  const overlay = true; // every public page opens on a dark hero

  // Over the landing photo the bar starts transparent and firms up on scroll.
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const close = () => setOpen(false);

  // Scroll-spy: underline the section currently in view on the landing page.
  const [current, setCurrent] = useState("");
  useEffect(() => {
    if (!onLanding) return setCurrent("");
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean);
    if (!els.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setCurrent(e.target.id);
          else setCurrent((c) => (c === e.target.id ? "" : c));
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [onLanding]);
  const linkClass = (id) => `ulink${current === id ? " is-active" : ""}`;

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
    <Link to="/app" className="nav__cta" onClick={close}>Open app</Link>
  ) : (
    <>
      <Link to="/login" className="ulink" onClick={close}>Log in</Link>
      <Link to="/signup" className="nav__cta" onClick={close}>Start free</Link>
    </>
  );

  return (
    <header
      className={`nav${open ? " is-open" : ""}${overlay ? " nav--overlay" : ""}${scrolled ? " is-scrolled" : ""}`}
    >
      <div className="container">
        <div className="nav__inner">
          <Link to="/" className="nav__brand" onClick={close}>
            <LogoMark size={30} /> Esvyra
          </Link>
          <nav className="nav__links" aria-label="Main">
            {SECTIONS.map((s) => (
              <a
                key={s.id}
                href={sectionHref(s.id)}
                className={linkClass(s.id)}
                aria-current={current === s.id ? "location" : undefined}
              >
                {s.label}
              </a>
            ))}
            <Link to="/about" className={`ulink${pathname === "/about" ? " is-active" : ""}`}>About</Link>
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
            <a key={s.id} href={sectionHref(s.id)} className={current === s.id ? "is-active" : undefined} onClick={close}>
              {s.label}
            </a>
          ))}
          <Link to="/about" onClick={close}>About</Link>
          <div className="nav__panel-actions">{actions}</div>
        </nav>
      </div>
    </header>
  );
}
