import { useEffect, useRef, useState } from "react";
import { getPlan } from "@esvyra/shared/plans";
import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";
import { Link } from "../lib/router.jsx";
import LandingDemo from "./LandingDemo.jsx";
import Pricing from "./Pricing.jsx";
import "./pages.css";
import "./Landing.css";

// Homepage. Structure and rules: design.md at the repo root.

// Unsplash photo, hotlinked as Unsplash's guidelines require, with credit shown beside it.
const PHOTO = {
  src: "https://images.unsplash.com/photo-1596124006538-6d7594009d37?auto=format&fit=crop&w=2000&q=70",
  alt: "The sun setting on a calm, rippled sea under violet clouds",
  author: "Explore with Joshua",
  authorUrl: "https://unsplash.com/@explorewithjoshua",
};

const METHOD = [
  {
    letter: "E",
    word: "Engage",
    text: "Bring every client, brief and contact into one shared workspace from day one.",
    points: ["Client hub with contacts and files", "Briefs captured in one place", "Shared context for the whole team"],
  },
  {
    letter: "S",
    word: "Strategize",
    text: "Plan campaigns with goals, budgets and owners agreed before work starts.",
    points: ["Goals and budgets per campaign", "Clear owner for every deliverable", "Timelines everyone can see"],
  },
  {
    letter: "V",
    word: "Visualize",
    text: "See every campaign, deadline and task on one live board.",
    points: ["Board, list and timeline views", "Deadlines and blockers surfaced", "Workload across the team"],
  },
  {
    letter: "Y",
    word: "Yield",
    text: "Track spend against results so you know what each campaign returns.",
    points: ["Spend, reach and results", "Return per campaign and client", "Trends over time"],
  },
  {
    letter: "R",
    word: "Report",
    text: "Send clients clear, branded progress reports in a couple of clicks.",
    points: ["Branded reports from live data", "No copy and paste", "Client portal for sharing"],
  },
  {
    letter: "A",
    word: "Automate",
    text: "Let reminders, hand-offs and recurring work run on their own.",
    points: ["Recurring tasks and nudges", "Approvals that route themselves", "A record of everything that ran"],
  },
];

const STEP_MS = 3800;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Sets data-in on every [data-reveal] (and [data-reveal-group]) element once it scrolls into view.
export function useReveal(rootRef) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const targets = root.querySelectorAll("[data-reveal], [data-reveal-group]");
    if (prefersReducedMotion()) {
      targets.forEach((el) => el.setAttribute("data-in", ""));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            // An attribute, not a class: React rewrites className on re-render and
            // would drop it, hiding the element again (e.g. the method stepper on hover).
            entry.target.setAttribute("data-in", "");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.18, rootMargin: "0px 0px -8% 0px" },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [rootRef]);
}


// Counts from 0 to `to` once the element is visible.
export function CountUp({ to, decimals = 0, prefix = "", suffix = "" }) {
  const ref = useRef(null);
  const [value, setValue] = useState(prefersReducedMotion() ? to : 0);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const el = ref.current;
    let raf = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min((now - start) / 1400, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        setValue(to * eased);
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to]);

  return (
    <strong ref={ref}>
      {prefix}
      {value.toFixed(decimals)}
      {suffix}
    </strong>
  );
}

function Method() {
  const [active, setActive] = useState(0);
  const [inView, setInView] = useState(false);
  const ref = useRef(null);
  const reduce = prefersReducedMotion();
  const step = METHOD[active];

  // Only auto-play while the section is on screen.
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.3 });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView || reduce) return;
    const t = setTimeout(() => setActive((a) => (a + 1) % METHOD.length), STEP_MS);
    return () => clearTimeout(t);
  }, [active, inView, reduce]);

  // Picking a step jumps there; auto-play carries on from it.
  const pick = (i) => setActive(i);

  // Arrow keys move between steps, as in any tablist.
  const onTabKey = (e) => {
    const n = METHOD.length;
    const next = { ArrowDown: active + 1, ArrowRight: active + 1, ArrowUp: active - 1, ArrowLeft: active - 1, Home: 0, End: n - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const i = (next + n) % n;
    pick(i);
    document.getElementById(`method-tab-${i}`)?.focus();
  };

  return (
    <section id="method" className="section">
      <div className="container">
        <header className="section__head">
          <p className="kicker">How work moves</p>
          <h2 className="section__title">Six stages, one per letter of the name</h2>
          <p className="section__lead">
            Esvyra follows a campaign from first brief to the report you send the client. Each
            page in the app belongs to one of these stages.
          </p>
        </header>

        <div
          ref={ref}
          className={`method${inView ? "" : " is-paused"}`}
          style={{ "--step-ms": `${STEP_MS}ms` }}
          data-reveal
        >
          <ol className="method__list" role="tablist" aria-label="ESVYRA method steps">
            {METHOD.map((m, i) => (
              <li key={m.letter} role="presentation">
                <button
                  type="button"
                  role="tab"
                  id={`method-tab-${i}`}
                  aria-selected={i === active}
                  aria-controls="method-panel"
                  className={`method__tab${i === active ? " is-active" : ""}`}
                  tabIndex={i === active ? 0 : -1}
                  onClick={() => pick(i)}
                  onKeyDown={onTabKey}
                >
                  <span className="method__tab-letter">{m.letter}</span>
                  <span>{m.word}</span>
                  {!reduce && <span key={`${active}-${inView}`} className="method__progress" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ol>

          <div
            className="method__panel"
            id="method-panel"
            role="tabpanel"
            aria-labelledby={`method-tab-${active}`}
            aria-live="polite"
          >
            <span className="method__big" aria-hidden="true">{step.letter}</span>
            <div key={active} className="method__swap">
              <span className="method__step">
                STEP {String(active + 1).padStart(2, "0")} / {String(METHOD.length).padStart(2, "0")}
              </span>
              <h3 className="method__word">{step.word}</h3>
              <p className="method__text">{step.text}</p>
              <ul className="method__points">
                {step.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}


const SAMPLE_CAMPAIGNS = [
  { name: "Spring launch", client: "Northwind", pct: 82, owner: "Manager" },
  { name: "Rebrand rollout", client: "Lumen Co.", pct: 54, owner: "Manager" },
  { name: "Creator series", client: "Harbor & Co.", pct: 67, owner: "Mentor" },
  { name: "Holiday promo", client: "Atlas Foods", pct: 31, owner: "Mentor" },
];

const SAMPLE_REVIEW = [
  { file: "storefront_take3.jpg", who: "Member", kind: "Photo" },
  { file: "unboxing_cut_v2.mp4", who: "Member", kind: "Video" },
];

// The hero's right-hand side: a still of the real app layout with sample data.
function HeroPanel() {
  return (
    <figure className="hpanel" aria-label="Sample workspace">
      <div className="hpanel__bar">
        <span>Northlight Studio</span>
        <span className="hpanel__tag">Sample data</span>
      </div>
      <div className="hpanel__body">
        <p className="hpanel__label">Active campaigns</p>
        <table className="hpanel__table">
          <tbody>
            {SAMPLE_CAMPAIGNS.map((c) => (
              <tr key={c.name}>
                <td>
                  <span className="hpanel__name"><strong>{c.name}</strong><span>{c.client}</span></span>
                </td>
                <td className="hpanel__progress">
                  <span className="hbar" aria-label={`${c.pct}% complete`}><span style={{ width: `${c.pct}%` }} /></span>
                  <span className="hpanel__pct">{c.pct}%</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hpanel__label">Waiting for review · goes to Google Drive when approved</p>
        <ul className="hpanel__review">
          {SAMPLE_REVIEW.map((r) => (
            <li key={r.file}>
              <span className="hpanel__file">{r.file}</span>
              <span className="hpanel__meta">{r.kind} · from a {r.who}</span>
              <span className="hpanel__actions"><b>Approve</b><i>Send back</i></span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

const OFFER = [
  {
    title: "Clients and campaigns",
    text: "One record per client with their contacts, briefs and campaigns.",
    points: ["Campaign board with an owner and due date on every task", "Budget and spend tracked per campaign", "Everything a client has had from you, in one history"],
  },
  {
    title: "Team roles and approvals",
    text: "Five roles, from CEO to Member. Each role manages only the roles below it.",
    points: ["Members upload photos and videos; a Mentor or above approves them", "Approved files land in your team's Google Drive folder", "An activity log records every role change and review"],
  },
  {
    title: "Client reports",
    text: "Progress reports built from the work already in Esvyra.",
    points: ["Spend, reach and results per campaign", "Export to send, or share a read-only client view", "No copying numbers between spreadsheets"],
  },
];

function Offer() {
  return (
    <section id="product" className="section">
      <div className="container">
        <header className="section__head">
          <p className="kicker">What you get</p>
          <h2 className="section__title">The work, the people and the proof in one place</h2>
        </header>
        <div className="offer">
          {OFFER.map((o) => (
            <article key={o.title} className="offer__item">
              <h3 className="offer__title">{o.title}</h3>
              <p className="offer__text">{o.text}</p>
              <ul className="offer__points">
                {o.points.map((p) => <li key={p}>{p}</li>)}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function PhotoCredit() {
  return (
    <p className="hero__credit">
        Photo by{" "}
        <a href={`${PHOTO.authorUrl}?utm_source=esvyra&utm_medium=referral`} target="_blank" rel="noreferrer">{PHOTO.author}</a>{" "}
        on <a href="https://unsplash.com/?utm_source=esvyra&utm_medium=referral" target="_blank" rel="noreferrer">Unsplash</a>
    </p>
  );
}

function Closing() {
  const free = getPlan("FREE");
  return (
    <section id="start" className="closing">
      <div className="container closing__inner">
        <h2 className="closing__title">Set up a workspace for your team</h2>
        <p className="closing__lead">The Free plan covers {free.limits.seats} people and {free.limits.clients} clients, with no card needed.</p>
        <Link to="/signup" className="hero-btn hero-btn--solid">Start free</Link>
      </div>
    </section>
  );
}

export default function Landing() {
  const root = useRef(null);
  useReveal(root);
  // If Unsplash can't be reached, drop the photo (and its credit) rather than show alt text.
  const [photoOk, setPhotoOk] = useState(true);

  return (
    <div className="landing" ref={root}>
      <SiteNav />

      <section className="hero" aria-labelledby="hero-title">
        {photoOk && <img className="hero__photo" src={PHOTO.src} alt={PHOTO.alt} fetchPriority="high" onError={() => setPhotoOk(false)} />}
        <div className="container hero__grid">
          <div className="hero__copy">
            <p className="kicker">Esvyra for agencies and creative teams</p>
            <h1 id="hero-title" className="hero__title">Run every client campaign from one workspace</h1>
            <p className="hero__lead">
              Clients, campaigns, your team's roles and their uploads, and the reports you send, in
              one place. See what is due, who owns it and what is waiting for approval.
            </p>
            <div className="hero__cta">
              <Link to="/signup" className="hero-btn hero-btn--solid">Start free</Link>
              <a href="#demo" className="hero-btn">Try the demo</a>
            </div>
            <p className="hero__note">Free for up to {getPlan("FREE").limits.seats} people. No card needed.</p>
          </div>
          <HeroPanel />
        </div>
        {photoOk && <PhotoCredit />}
      </section>

      <LandingDemo />
      <Offer />
      <Method />
      <Pricing />
      <Closing />

      <SiteFooter />
    </div>
  );
}
