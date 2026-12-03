import { useRef } from "react";
import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";
import { LogoMark } from "../components/brand/Logo.jsx";
import { Link } from "../lib/router.jsx";
import { CountUp, useReveal } from "./Landing.jsx";
import "./Landing.css";
import "./pages.css";

const LETTERS = [
  ["E", "Engage", "Connect the tools and people a client already uses."],
  ["S", "Strategize", "Assign the right people, devices and budget."],
  ["V", "Visualize", "See the plan and check it can run before it does."],
  ["Y", "Yield", "Do the work: campaigns, automations, deliverables."],
  ["R", "Report", "Show clients what happened, in plain language."],
  ["A", "Automate", "Make the repeatable parts run on their own."],
];

const VALUES = [
  ["Calm over clever", "Operations software should lower the pulse. Fewer screens, clearer states, no surprises."],
  ["Explicit permissions", "Every automation carries a receipt of exactly what it may do, and nothing else."],
  ["One engine, many industries", "Agencies, QA teams and e-commerce share the same core. Packs change the words, not the wiring."],
  ["Honest numbers", "Metrics come with their definitions. If a figure is an estimate, it says so."],
];

const TIMELINE = [
  ["2026 · Q3", "The idea", "A workspace where client campaigns move as one, named after its own six steps."],
  ["2026 · Q4", "Foundation", "Workspaces, plans and billing, Google sign-in, the dusk design system."],
  ["2027 · Q1", "Integrations", "Connected apps, virtual instances and on-device agents for Android and iOS."],
  ["2027 · Q2", "Automation engine", "Preflight checks, dry runs, permission receipts and run history."],
];

export default function About() {
  const root = useRef(null);
  useReveal(root);
  return (
    <div className="landing" ref={root}>
      <SiteNav />
      <header className="about-hero">
        <div className="container">
          <p className="kicker" data-reveal>About Esvyra</p>
          <h1 className="about-hero__title" data-reveal style={{ "--d": 80 }}>
            Built for the hour <em>when everything lands at once.</em>
          </h1>
          <p className="about-hero__lead" data-reveal style={{ "--d": 160 }}>
            Esvyra started from a simple frustration: client work lives in a dozen tools, and nobody can see the whole
            horizon. We're building one calm place to connect those tools, run the work and prove the results.
          </p>
        </div>
        <div className="about-hero__sun" aria-hidden="true" />
      </header>

      <section className="section">
        <div className="container about-split">
          <div data-reveal>
            <p className="kicker">The name</p>
            <h2 className="section__title">Six letters. <em>Six stages.</em></h2>
            <p className="section__lead">Esvyra isn't a made-up word for the sake of it. Each letter is a stage every piece of client work passes through, and the product is organised around exactly those stages.</p>
          </div>
          <ol className="letters" data-reveal-group>
            {LETTERS.map(([l, w, t], i) => (
              <li key={l} data-reveal style={{ "--d": i * 70 }}>
                <span className="letters__l">{l}</span>
                <div><strong>{w}</strong><p>{t}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section--alt">
        <div className="container">
          <header className="section__head">
            <p className="kicker" data-reveal>What we believe</p>
            <h2 className="section__title" data-reveal>Principles we <em>won't trade.</em></h2>
          </header>
          <div className="values">
            {VALUES.map(([t, d], i) => (
              <article key={t} className="value" data-reveal style={{ "--d": i * 80 }}>
                <span className="value__n">0{i + 1}</span>
                <h3>{t}</h3>
                <p>{d}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="about-stats" data-reveal>
            <div><strong><CountUp to={6} /></strong><span>stages in every run</span></div>
            <div><strong><CountUp to={8} /></strong><span>industry packs planned</span></div>
            <div><strong><CountUp to={3} /></strong><span>ways to connect an app</span></div>
            <div><strong><CountUp to={1} /></strong><span>engine underneath</span></div>
          </div>

          <header className="section__head" style={{ marginTop: "5rem" }}>
            <p className="kicker" data-reveal>Where we're going</p>
            <h2 className="section__title" data-reveal>The road <em>to the horizon.</em></h2>
          </header>
          <ol className="timeline">
            {TIMELINE.map(([when, what, text], i) => (
              <li key={when} data-reveal style={{ "--d": i * 90 }}>
                <span className="timeline__when">{when}</span>
                <h3>{what}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="closing">
        <div className="container closing__inner about-cta" data-reveal>
          <LogoMark size={64} animated />
          <h2 className="section__title">Bring your work <em>under one sky.</em></h2>
          <div className="lost__actions">
            <Link to="/signup" className="hero-btn hero-btn--solid">Start free</Link>
            <a href="mailto:hello@esvyra.com" className="hero-btn">Talk to us</a>
          </div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
