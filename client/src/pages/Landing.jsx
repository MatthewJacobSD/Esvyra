import { useEffect, useRef, useState } from "react";
import SiteFooter from "../components/SiteFooter.jsx";
import LandingDemo from "./LandingDemo.jsx";
import Marquee from "./Marquee.jsx";
import "./pages.css";
import SiteNav from "../components/SiteNav.jsx";
import { Link } from "../lib/router.jsx";
import "./Landing.css";
import Pricing from "./Pricing.jsx";

// Unsplash photo, hotlinked as Unsplash's guidelines require, with credit shown on the hero.
const HERO_PHOTO = {
  src: "https://images.unsplash.com/photo-1470329508532-be27fda94658?auto=format&fit=crop&w=2400&q=75",
  author: "Quino Al",
  authorUrl: "https://unsplash.com/@quinoal",
};

const STATEMENT =
  "Agency work moves fast. Esvyra keeps every client, brief and result in the same *current*, so nothing drifts out of sight.";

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

const FEATURES = [
  { tag: "Clients", title: "Client hub", text: "Every client's contacts, files, campaigns and history in one place." },
  { tag: "Campaigns", title: "Campaign planner", text: "Timelines, budgets and deliverables with a clear owner for each." },
  { tag: "Team", title: "Team tasks", text: "Assign work, set due dates and see who is overloaded before it hurts." },
  { tag: "Results", title: "Performance tracking", text: "Spend, reach and results per campaign, rolled up per client." },
  { tag: "Reports", title: "Client reports", text: "Turn live data into a polished report without copy and paste." },
  { tag: "Automation", title: "Workflow automation", text: "Recurring tasks, approvals and nudges that happen without you." },
];

const CAMPAIGNS = [
  { name: "Spring launch", client: "Northwind", pct: 82 },
  { name: "Rebrand rollout", client: "Lumen Co.", pct: 54 },
  { name: "Holiday promo", client: "Atlas Foods", pct: 31 },
  { name: "Creator series", client: "Harbor & Co.", pct: 67 },
];

const STEP_MS = 5000;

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

// Gentle parallax on the hero photo, and the glowing bridge line once it scrolls into view.
function useHeroMotion() {
  const heroImg = useRef(null);
  const bridge = useRef(null);
  const [bridgeVisible, setBridgeVisible] = useState(false);

  useEffect(() => {
    const reduce = prefersReducedMotion();
    let frame = 0;
    const onScroll = () => {
      if (reduce || !heroImg.current) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const shift = Math.min(window.scrollY, window.innerHeight) * 0.18;
        heroImg.current.style.setProperty("--parallax", `${shift.toFixed(1)}px`);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setBridgeVisible(true),
      { threshold: 0.4 },
    );
    if (bridge.current) observer.observe(bridge.current);

    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return { heroImg, bridge, bridgeVisible };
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

function Statement() {
  const words = STATEMENT.split(" ");
  return (
    <section className="statement" data-reveal-group>
      <div className="container">
        <p className="kicker">Why Esvyra</p>
        <p className="statement__text">
          {words.map((w, i) => {
            const accent = w.startsWith("*");
            return (
              <span
                key={i}
                className={`statement__word${accent ? " statement__word--accent" : ""}`}
                style={{ "--i": i }}
              >
                {w.replace(/\*/g, "")}
              </span>
            );
          })}
        </p>
        <div className="statement__facts">
          <div className="statement__fact" data-reveal style={{ "--d": 200 }}>
            <strong>6</strong>
            <span>steps from brief to results</span>
          </div>
          <div className="statement__fact" data-reveal style={{ "--d": 300 }}>
            <strong>1</strong>
            <span>workspace for every client</span>
          </div>
          <div className="statement__fact" data-reveal style={{ "--d": 400 }}>
            <strong>0</strong>
            <span>spreadsheets to keep in sync</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Method() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  // Once someone picks a step, it stays put: no more auto-advance.
  const [picked, setPicked] = useState(false);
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
    if (picked || paused || !inView || reduce) return;
    const t = setTimeout(() => setActive((a) => (a + 1) % METHOD.length), STEP_MS);
    return () => clearTimeout(t);
  }, [active, picked, paused, inView, reduce]);

  const pick = (i) => {
    setPicked(true);
    setActive(i);
  };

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
          <p className="kicker" data-reveal>The ESVYRA method</p>
          <h2 className="section__title" data-reveal style={{ "--d": 80 }}>
            Six steps. <em>One name.</em>
          </h2>
          <p className="section__lead" data-reveal style={{ "--d": 160 }}>
            Every letter in Esvyra is a stage of the campaign lifecycle. The product is built around
            moving work through each one.
          </p>
        </header>

        <div
          ref={ref}
          className={`method${paused ? " is-paused" : ""}${picked ? " is-picked" : ""}`}
          style={{ "--step-ms": `${STEP_MS}ms` }}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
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
                  {!reduce && !picked && <span className="method__progress" aria-hidden="true" />}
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

function Showcase() {
  return (
    <section id="product" className="section section--alt">
      <div className="container">
        <header className="section__head">
          <p className="kicker" data-reveal>Inside the workspace</p>
          <h2 className="section__title" data-reveal style={{ "--d": 80 }}>
            See what needs attention, <em>at a glance.</em>
          </h2>
        </header>

        <div className="showcase" data-reveal-group data-reveal style={{ "--d": 120 }}>
          <div className="showcase__bar">
            <span className="showcase__dots" aria-hidden="true"><i /><i /><i /></span>
            <span>Workspace overview</span>
            <span className="showcase__badge">Illustrative</span>
          </div>
          <div className="showcase__body">
            <div className="panel">
              <h3 className="panel__title">Active campaigns</h3>
              <div className="row row--head">
                <span>Campaign</span>
                <span className="row__client">Client</span>
                <span>Progress</span>
              </div>
              {CAMPAIGNS.map((c, i) => (
                <div className="row" key={c.name}>
                  <span className="row__name">{c.name}</span>
                  <span className="row__client">{c.client}</span>
                  <span className="bar" aria-label={`${c.pct}% complete`}>
                    <span className="bar__fill" style={{ "--w": `${c.pct}%`, "--d": 300 + i * 150 }} />
                  </span>
                </div>
              ))}
            </div>
            <div className="kpis">
              <div className="kpi">
                <CountUp to={12} />
                <span>Active campaigns</span>
              </div>
              <div className="kpi">
                <CountUp to={3.4} decimals={1} suffix="×" />
                <span>Average return on spend</span>
              </div>
              <div className="panel">
                <h3 className="panel__title">Needs attention</h3>
                <ul className="attention">
                  <li><span>Approve Spring launch visuals</span><span className="chip">Today</span></li>
                  <li><span>Holiday promo is over budget</span><span className="chip chip--rose">Budget</span></li>
                  <li><span>Send Lumen Co. monthly report</span><span className="chip">Fri</span></li>
                </ul>
              </div>
            </div>
          </div>
        </div>
        <p className="showcase__note" data-reveal>Illustrative interface with sample data.</p>
      </div>
    </section>
  );
}

function Features() {
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <section id="features" className="section">
      <div className="container">
        <header className="section__head">
          <p className="kicker" data-reveal>Features</p>
          <h2 className="section__title" data-reveal style={{ "--d": 80 }}>
            Everything a campaign needs, <em>nothing it doesn't.</em>
          </h2>
        </header>
        <div className="features">
          {FEATURES.map((f, i) => (
            <article
              key={f.title}
              className="feature"
              onMouseMove={onMove}
              data-reveal
              style={{ "--d": (i % 3) * 90 }}
            >
              <div className="feature__top">
                <span className="feature__tag">{f.tag}</span>
                <span className="feature__index">{String(i + 1).padStart(2, "0")}</span>
              </div>
              <h3 className="feature__title">{f.title}</h3>
              <p className="feature__text">{f.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section id="start" className="closing">
      <div className="closing__sun" aria-hidden="true" />
      <div className="container closing__inner">
        <p className="kicker" data-reveal>Start today</p>
        <h2 className="closing__title" data-reveal style={{ "--d": 80 }}>
          Bring your clients and campaigns <em>together.</em>
        </h2>
        <p className="closing__lead" data-reveal style={{ "--d": 160 }}>
          Set up your workspace in minutes. The Free plan needs no credit card.
        </p>
        <div className="hero__cta" data-reveal style={{ "--d": 240 }}>
          <Link to="/signup" className="hero-btn hero-btn--solid">Create your workspace</Link>
          <a href="#pricing" className="hero-btn">Compare plans</a>
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  const root = useRef(null);
  const { heroImg, bridge, bridgeVisible } = useHeroMotion();
  useReveal(root);

  return (
    <div className="landing" ref={root}>
      <SiteNav />

      <section className="hero" aria-labelledby="hero-title">
        <img
          ref={heroImg}
          className="hero__img"
          src={HERO_PHOTO.src}
          alt="Rocks on a beach under a violet and gold sunset sky"
          fetchPriority="high"
        />
        <div className="hero__copy">
          <p className="hero__eyebrow">Client campaign operations · brought together</p>
          <h1 id="hero-title" className="hero__title">
            Esvyra
            <em>Every campaign, moving as one.</em>
          </h1>
          <p className="hero__lead">
            Esvyra brings your clients, campaigns, team and results into one calm workspace, so
            you can see where every piece of work stands, what changed, and what to do next.
          </p>
          <div className="hero__cta">
            <Link to="/signup" className="hero-btn hero-btn--solid">Start free</Link>
            <a href="#demo" className="hero-btn">Try the live demo</a>
          </div>
          <p className="hero__note">Free plan · No credit card · Cancel any time</p>
        </div>
        <div className="hero__rail" aria-hidden="true">
          <span>Plan</span>
          <span>Run</span>
          <span>Prove</span>
        </div>
        <p className="hero__credit">
          Photo by{" "}
          <a href={`${HERO_PHOTO.authorUrl}?utm_source=esvyra&utm_medium=referral`} target="_blank" rel="noreferrer">
            {HERO_PHOTO.author}
          </a>{" "}
          on{" "}
          <a href="https://unsplash.com/?utm_source=esvyra&utm_medium=referral" target="_blank" rel="noreferrer">
            Unsplash
          </a>
        </p>
      </section>

      <div ref={bridge} className={`bridge${bridgeVisible ? " is-visible" : ""}`}>
        <div className="bridge__glow" />
        <div className="bridge__line" />
      </div>

      <Marquee />


      <Statement />
      <Method />
      <Showcase />
      <LandingDemo />
      <Features />
      <div data-reveal>
        <Pricing />
      </div>
      <Closing />

      <SiteFooter />
    </div>
  );
}
