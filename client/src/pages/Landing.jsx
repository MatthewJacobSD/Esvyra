import { useEffect, useRef, useState } from "react";
import "./Landing.css";
import { Link } from "../lib/router.jsx";
import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";
import Pricing from "./Pricing.jsx";

// Unsplash photo, hotlinked as Unsplash's guidelines require, with credit shown on the hero.
const HERO_PHOTO = {
  src: "https://images.unsplash.com/photo-1470329508532-be27fda94658?auto=format&fit=crop&w=2400&q=75",
  author: "Quino Al",
  authorUrl: "https://unsplash.com/@quinoal",
};

const METHOD = [
  { letter: "E", word: "Engage", text: "Bring every client, brief and contact into one shared workspace." },
  { letter: "S", word: "Strategize", text: "Plan campaigns with goals, budgets and owners agreed up front." },
  { letter: "V", word: "Visualize", text: "See every campaign, deadline and task on one live board." },
  { letter: "Y", word: "Yield", text: "Track spend against results so you know what each campaign returns." },
  { letter: "R", word: "Report", text: "Send clients clear, branded progress reports in a couple of clicks." },
  { letter: "A", word: "Automate", text: "Let reminders, hand-offs and recurring work run on their own." },
];

const FEATURES = [
  { title: "Client hub", text: "Every client's contacts, files, campaigns and history in one place." },
  { title: "Campaign planner", text: "Timelines, budgets and deliverables with a clear owner for each." },
  { title: "Team tasks", text: "Assign work, set due dates and see who is overloaded before it hurts." },
  { title: "Performance tracking", text: "Spend, reach and results per campaign, rolled up per client." },
  { title: "Client reports", text: "Turn live data into a polished report without copy and paste." },
  { title: "Workflow automation", text: "Recurring tasks, approvals and nudges that happen without you." },
];

const STATS = [
  { value: "6", label: "steps from brief to results" },
  { value: "1", label: "workspace for every client" },
  { value: "0", label: "spreadsheets to keep in sync" },
];

function HeroPreview() {
  return (
    <div className="preview" aria-hidden="true">
      <div className="preview__bar">
        <span /><span /><span />
      </div>
      <div className="preview__body">
        <div className="preview__row preview__row--head">
          <span>Campaign</span><span>Client</span><span>Progress</span>
        </div>
        {[
          ["Spring launch", "Northwind", 82],
          ["Rebrand rollout", "Lumen Co.", 54],
          ["Holiday promo", "Atlas Foods", 31],
        ].map(([name, client, pct]) => (
          <div className="preview__row" key={name}>
            <span className="preview__name">{name}</span>
            <span className="preview__client">{client}</span>
            <span className="preview__progress">
              <span className="preview__fill" style={{ width: `${pct}%` }} />
            </span>
          </div>
        ))}
        <div className="preview__kpis">
          <div><strong>12</strong><span>Active campaigns</span></div>
          <div><strong>3.4×</strong><span>Average return</span></div>
          <div><strong>98%</strong><span>On-time delivery</span></div>
        </div>
      </div>
    </div>
  );
}

// Gentle parallax on the hero photo, and the glowing bridge line once it scrolls into view.
function useHeroMotion() {
  const heroImg = useRef(null);
  const bridge = useRef(null);
  const [bridgeVisible, setBridgeVisible] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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

export default function Landing() {
  const { heroImg, bridge, bridgeVisible } = useHeroMotion();
  return (
    <div className="landing">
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
            <a href="#method" className="hero-btn">Explore the method</a>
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
        <span className="bridge__label">Engage · Strategize · Visualize · Yield · Report · Automate</span>
      </div>

      <section className="peek">
        <div className="container">
          <HeroPreview />
        </div>
      </section>

      <section className="stats">
        <div className="container stats__inner">
          {STATS.map((s) => (
            <div className="stat" key={s.label}>
              <span className="stat__value">{s.value}</span>
              <span className="stat__label">{s.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section id="method" className="section">
        <div className="container">
          <p className="eyebrow eyebrow--dark">The ESVYRA method</p>
          <h2 className="section__title">Six steps, one name.</h2>
          <p className="section__lead">
            Every letter in Esvyra is a stage of the campaign lifecycle. The product is built
            around moving work through each one.
          </p>
          <ol className="method">
            {METHOD.map((m) => (
              <li className="method__item" key={m.letter}>
                <span className="method__letter">{m.letter}</span>
                <h3 className="method__word">{m.word}</h3>
                <p className="method__text">{m.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="features" className="section section--alt">
        <div className="container">
          <p className="eyebrow eyebrow--dark">Features</p>
          <h2 className="section__title">Everything a campaign needs.</h2>
          <div className="features">
            {FEATURES.map((f) => (
              <article className="feature" key={f.title}>
                <h3 className="feature__title">{f.title}</h3>
                <p className="feature__text">{f.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <Pricing />

      <section id="start" className="cta">
        <div className="container cta__inner">
          <h2 className="cta__title">Bring your clients and campaigns together.</h2>
          <p className="cta__lead">Set up your workspace in minutes. The Free plan needs no credit card.</p>
          <Link to="/signup" className="btn btn--light btn--lg">Create your workspace</Link>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
