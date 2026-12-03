import { useEffect, useRef, useState } from "react";
import Loader from "../components/brand/Loader.jsx";
import { LogoMark } from "../components/brand/Logo.jsx";
import { toast } from "../components/feedback/toast.js";

const STAGES = ["Engage", "Strategize", "Visualize", "Yield", "Report", "Automate"];
const START = [
  { id: 1, name: "Lumen Co.", stage: 3, color: "#f29ab6" },
  { id: 2, name: "Harbor & Pine", stage: 1, color: "#ffd39a" },
  { id: 3, name: "Orbit Fitness", stage: 2, color: "#b79cff" },
  { id: 4, name: "Nova Audio", stage: 0, color: "#8fe0b0" },
];
const AUTOS = [
  { id: "report", name: "Weekly client report", where: "Cloud" },
  { id: "stock", name: "Low-stock alert to Slack", where: "Cloud" },
  { id: "qa", name: "Nightly app check on Pixel 8", where: "Device" },
];
const BARS = [38, 52, 47, 63, 71, 66, 84];

function Board() {
  const [cards, setCards] = useState(START);
  function advance(id) {
    setCards((cs) => cs.map((c) => {
      if (c.id !== id) return c;
      const next = Math.min(c.stage + 1, STAGES.length - 1);
      if (next === STAGES.length - 1 && c.stage !== next) toast.success(`${c.name} is on autopilot`, { body: "It reached Automate. Reports now send themselves." });
      return { ...c, stage: next, bump: Date.now() };
    }));
  }
  const done = cards.filter((c) => c.stage === STAGES.length - 1).length;
  return (
    <div className="demo__pane">
      <p className="demo__hint">Click a client to move it to the next stage. {done > 0 && <strong>{done} on autopilot.</strong>}</p>
      <div className="demo__board">
        {STAGES.map((s, i) => (
          <div key={s} className="demo__col">
            <p className="demo__col-head"><span>{s[0]}</span>{s}</p>
            {cards.filter((c) => c.stage === i).map((c) => (
              <button key={c.id + "-" + (c.bump ?? 0)} type="button" className="demo__card" onClick={() => advance(c.id)} disabled={i === STAGES.length - 1}>
                <span className="demo__dot" style={{ background: c.color }}>{c.name[0]}</span>
                <span>{c.name}</span>
                {i < STAGES.length - 1 && <span className="demo__next" aria-hidden="true">→</span>}
              </button>
            ))}
          </div>
        ))}
      </div>
      {done === cards.length && (
        <button type="button" className="demo__reset" onClick={() => setCards(START)}>Reset the board</button>
      )}
    </div>
  );
}

function Automations() {
  const [on, setOn] = useState({ report: true, stock: false, qa: false });
  const [run, setRun] = useState(-1);
  const t = useRef();
  useEffect(() => () => clearTimeout(t.current), []);
  function dry() {
    const step = (i) => { setRun(i); if (i < 6) t.current = setTimeout(() => step(i + 1), 420); else toast.success("Dry run passed", { body: "All six stages checked. Nothing was executed." }); };
    step(0);
  }
  return (
    <div className="demo__pane">
      <p className="demo__hint">Switch automations on, then try a dry run.</p>
      <ul className="demo__autos">
        {AUTOS.map((a) => (
          <li key={a.id}>
            <span><strong>{a.name}</strong><small>{a.where === "Device" ? "Needs a device" : "Runs in the cloud"}</small></span>
            <button type="button" role="switch" aria-checked={on[a.id]} aria-label={a.name} className={`demo__switch${on[a.id] ? " is-on" : ""}`} onClick={() => { setOn((o) => ({ ...o, [a.id]: !o[a.id] })); toast.info(`${a.name} ${on[a.id] ? "paused" : "switched on"}`); }}>
              <span />
            </button>
          </li>
        ))}
      </ul>
      <div className="demo__rail" aria-label="Dry run progress">
        {STAGES.map((s, i) => (
          <span key={s} className={i < run ? "is-done" : i === run ? "is-run" : ""} title={s}>{s[0]}</span>
        ))}
      </div>
      <button type="button" className="demo__btn" onClick={dry} disabled={run >= 0 && run < 6}>{run >= 0 && run < 6 ? `Checking ${STAGES[run]}…` : "Dry run"}</button>
    </div>
  );
}

function Report() {
  const [state, setState] = useState("idle");
  function make() {
    setState("loading");
    setTimeout(() => setState("ready"), 1600);
  }
  return (
    <div className="demo__pane">
      <p className="demo__hint">Build this month's report for Lumen Co.</p>
      {state === "idle" && <div className="demo__empty"><LogoMark size={44} /><button type="button" className="demo__btn" onClick={make}>Generate report</button></div>}
      {state === "loading" && <div className="demo__empty"><Loader size={56} label="Building the report" /></div>}
      {state === "ready" && (
        <div className="demo__report">
          <div className="demo__kpis">
            <div><small>Reach</small><strong>184k</strong><em>+22%</em></div>
            <div><small>Conversions</small><strong>2,940</strong><em>+15%</em></div>
            <div><small>Cost per result</small><strong>€3.10</strong><em>−9%</em></div>
          </div>
          <div className="demo__bars" aria-label="Weekly conversions, rising from 38 to 84">
            {BARS.map((b, i) => <span key={i} style={{ height: `${b}%`, animationDelay: `${i * 70}ms` }} />)}
          </div>
          <div className="demo__row">
            <button type="button" className="demo__btn" onClick={() => toast.success("Report sent to Lumen Co.", { body: "They'll get a branded link by email." })}>Send to client</button>
            <button type="button" className="demo__ghost" onClick={() => setState("idle")}>Start over</button>
          </div>
        </div>
      )}
    </div>
  );
}

const TABS = [["Board", Board], ["Automations", Automations], ["Report", Report]];

export default function LandingDemo() {
  const [tab, setTab] = useState(0);
  const Pane = TABS[tab][1];
  return (
    <section id="demo" className="section">
      <div className="container">
        <header className="section__head">
          <p className="kicker" data-reveal>Try it here</p>
          <h2 className="section__title" data-reveal style={{ "--d": 80 }}>Take Esvyra <em>for a spin.</em></h2>
          <p className="section__lead" data-reveal style={{ "--d": 160 }}>A working slice of the product with sample data. Nothing you do here is saved.</p>
        </header>
        <div className="demo" data-reveal style={{ "--d": 200 }}>
          <div className="demo__chrome" aria-hidden="true"><span /><span /><span /><em>app.esvyra.com</em></div>
          <div className="demo__body">
            <nav className="demo__nav" role="tablist" aria-label="Demo">
              <span className="demo__brand"><LogoMark size={26} /> Esvyra</span>
              {TABS.map(([name], i) => (
                <button key={name} type="button" role="tab" aria-selected={tab === i} className={tab === i ? "is-active" : ""} onClick={() => setTab(i)}>{name}</button>
              ))}
            </nav>
            <div role="tabpanel" className="demo__main" key={tab}><Pane /></div>
          </div>
        </div>
      </div>
    </section>
  );
}
