import { useEffect, useMemo, useRef, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import { toast } from "../../components/feedback/toast.js";
import { Link } from "../../lib/router.jsx";
import {
  ACTIVITY,
  AUTOMATIONS,
  CONNECTIONS,
  CONNECTION_KINDS,
  DEVICES,
  INDUSTRY_PACKS,
  STAGES,
} from "./automations-data.js";
import "./Automations.css";

const connection = (id) => CONNECTIONS.find((c) => c.id === id);
const device = (id) => DEVICES.find((d) => d.id === id);

const RESULT_LABEL = { passed: "Passed", failed: "Failed", held: "Held", running: "Running" };
const STAGE_LABEL = { done: "Done", warn: "Needs attention", fail: "Failed", idle: "Not reached", run: "Running" };

function StageRail({ states, active, onPick }) {
  return (
    <ol className="rail" aria-label="Run stages">
      {STAGES.map((s, i) => {
        const state = states[i];
        return (
          <li key={s.letter} className={`rail__stage is-${state}${active === i ? " is-picked" : ""}`}>
            <button type="button" onClick={() => onPick(i)} aria-pressed={active === i}>
              <span className="rail__letter">{s.letter}</span>
              <span className="rail__word">{s.word}</span>
              <span className="rail__does">{s.does}</span>
              <span className="sr-only">: {STAGE_LABEL[state]}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function AutomationDetail({ auto }) {
  const [picked, setPicked] = useState(2);
  const [sim, setSim] = useState(null); // index of the stage being simulated, or null
  const timer = useRef();
  const app = connection(auto.app);
  const dev = auto.device ? device(auto.device) : null;

  useEffect(() => {
    setSim(null);
    setPicked(2);
    return () => clearTimeout(timer.current);
  }, [auto.id]);

  // A dry run walks through each stage without executing anything.
  function dryRun() {
    clearTimeout(timer.current);
    // A failing preflight check stops the run at Visualize, as a real run would.
    const blocked = auto.checks.some((c) => !c.ok);
    const step = (i) => {
      if (blocked && i > 2) return setSim("held");
      setSim(i);
      setPicked(i);
      if (i < STAGES.length) timer.current = setTimeout(() => step(i + 1), 650);
    };
    step(0);
    const blockedNow = auto.checks.some((c) => !c.ok);
    setTimeout(() => {
      if (blockedNow) toast.error("Dry run held at preflight", { body: auto.checks.find((c) => !c.ok).text });
      else toast.success("Dry run passed all six stages", { body: "Nothing was executed." });
    }, blockedNow ? 3 * 650 + 50 : STAGES.length * 650 + 50);
  }

  const held = sim === "held";
  const states =
    sim === null
      ? auto.stages
      : held
        ? STAGES.map((_, i) => (i < 2 ? "done" : i === 2 ? "warn" : "idle"))
        : STAGES.map((_, i) => (i < sim ? "done" : i === sim ? "run" : "idle"));
  const simDone = held || (sim !== null && sim >= STAGES.length);

  return (
    <section className="panel detail" aria-labelledby="detail-title">
      <div className="detail__head">
        <div>
          <p className="eyebrow">{auto.pack}</p>
          <h2 id="detail-title" className="detail__title">{auto.name}</h2>
          <div className="detail__meta">
            <span className={`mode mode--${auto.mode}`}>{auto.mode === "device" ? "Device-bound" : "Cloud · no device"}</span>
            <span>{auto.trigger}</span>
            <span>Last run: {auto.lastRun}</span>
          </div>
        </div>
        <button type="button" className="dusk-btn" onClick={dryRun} disabled={sim !== null && !simDone}>
          {sim !== null && !simDone ? "Dry run…" : simDone ? "Run again (dry)" : "Dry run"}
        </button>
      </div>

      <StageRail states={states} active={picked} onPick={setPicked} />
      <p className="rail__caption" aria-live="polite">
        <strong>{STAGES[Math.min(picked, 5)].word}:</strong> {STAGES[Math.min(picked, 5)].detail}
        {simDone && !held && <span className="rail__sim"> Dry run finished. Nothing was executed.</span>}
        {held && <span className="rail__held"> Dry run stopped at preflight: fix the flagged check first.</span>}
      </p>

      <div className="detail__grid">
        <div className="tile">
          <h3 className="tile__title">Resources</h3>
          <dl className="kv">
            <dt>Application</dt>
            <dd>
              <span className="dot" style={{ background: app.color }} /> {app.name}
              {auto.also?.map((id) => (
                <span key={id}> + {connection(id).name}</span>
              ))}
            </dd>
            <dt>Device</dt>
            <dd>{dev ? <><code>{dev.id}</code> · {dev.profile}</> : "Not needed: runs in the cloud"}</dd>
            <dt>Success rate</dt>
            <dd>
              <span className="meter"><span style={{ width: `${auto.successRate}%` }} /></span> {auto.successRate}%
            </dd>
            <dt>Avg. duration</dt>
            <dd>{auto.duration}</dd>
          </dl>
        </div>

        <div className="tile">
          <h3 className="tile__title">Preflight checks</h3>
          <ul className="checks">
            {auto.checks.map((c) => (
              <li key={c.text} className={c.ok ? "is-ok" : "is-warn"}>
                <span aria-hidden="true">{c.ok ? "✓" : "!"}</span> {c.text}
              </li>
            ))}
          </ul>
        </div>

        <div className="tile">
          <h3 className="tile__title">Permission receipt</h3>
          <p className="tile__note">Exactly what this automation may do. Anything else is refused.</p>
          <div className="scopes">
            {[auto.app, ...(auto.also ?? [])].flatMap((id) =>
              connection(id).scopes.map((s) => (
                <code key={id + s} className="scope">{s}</code>
              )),
            )}
          </div>
        </div>

        <div className="tile">
          <h3 className="tile__title">Recent runs</h3>
          <ul className="runs">
            {auto.runs.map((r) => (
              <li key={r.when}>
                <span className={`badge badge--${r.result}`}>{RESULT_LABEL[r.result]}</span>
                <span className="runs__when">{r.when}</span>
                <span className="runs__note">{r.note}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function AutomationsView() {
  const [selected, setSelected] = useState(AUTOMATIONS[0].id);
  const [platform, setPlatform] = useState("all");
  const auto = AUTOMATIONS.find((a) => a.id === selected);
  const devices = useMemo(
    () => DEVICES.filter((d) => platform === "all" || d.platform === platform),
    [platform],
  );
  const online = DEVICES.filter((d) => d.status !== "offline").length;

  return (
    <div className="auto">
      <section className="auto__hero">
        <div className="auto__hero-inner">
          <p className="eyebrow">Automations · preview with sample data</p>
          <h1 className="auto__title">
            Automations that run on your apps and devices
          </h1>
          <p className="auto__lead">
            Connect an application, assign a device only when the work needs one, check that it can run,
            then let Esvyra execute, record and repeat it. Every run follows the same six letters.
          </p>
          <dl className="stats">
            <div><dt>Connected apps</dt><dd>{CONNECTIONS.length}</dd></div>
            <div><dt>Devices online</dt><dd>{online}<small>/{DEVICES.length}</small></dd></div>
            <div><dt>Runs today</dt><dd>128</dd></div>
            <div><dt>Success rate</dt><dd>97.4<small>%</small></dd></div>
          </dl>
        </div>
      </section>

      <div className="auto__body">
        <div className="auto__main">
          <section className="panel" aria-labelledby="list-title">
            <div className="panel__head">
              <h2 id="list-title" className="panel__title">Automations</h2>
              <Link to="/app/scheduler" className="ghost-btn">Post scheduler</Link>
              <button type="button" className="ghost-btn" onClick={() => toast.info("New automation", { body: "The builder arrives with real integrations. This is a preview." })}>+ New automation</button>
            </div>
            <ul className="autolist" role="listbox" aria-label="Automations">
              {AUTOMATIONS.map((a) => {
                const failed = a.stages.includes("fail") || a.stages.includes("warn");
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={a.id === selected}
                      className={`autolist__item${a.id === selected ? " is-active" : ""}`}
                      onClick={() => setSelected(a.id)}
                    >
                      <span className="autolist__name">{a.name}</span>
                      <span className="autolist__sub">
                        <span className={`mode mode--${a.mode}`}>{a.mode === "device" ? "Device" : "Cloud"}</span>
                        {a.trigger}
                      </span>
                      <span className="minirail" aria-hidden="true">
                        {a.stages.map((s, i) => <span key={i} className={`is-${s}`} />)}
                      </span>
                      {failed && <span className="autolist__flag">Needs attention</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <AutomationDetail auto={auto} />
        </div>

        <section className="panel" aria-labelledby="devices-title">
          <div className="panel__head">
            <div>
              <h2 id="devices-title" className="panel__title">Device bay</h2>
              <p className="panel__sub">Esvyra Device IDs are generated here. Hardware serials only come from a real device's agent.</p>
            </div>
            <div className="seg" role="group" aria-label="Filter devices">
              {[["all", "All"], ["android", "Android"], ["ios", "iOS"]].map(([v, l]) => (
                <button key={v} type="button" className={platform === v ? "is-active" : ""} aria-pressed={platform === v} onClick={() => setPlatform(v)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="devices">
            {devices.length === 0 && <p className="empty">No devices match this filter.</p>}
            {devices.map((d) => {
              const using = AUTOMATIONS.filter((a) => a.device === d.id);
              return (
                <article key={d.id} className={`device is-${d.status}`}>
                  <div className="device__screen" aria-hidden="true">
                    <span className="device__notch" />
                    <span className="device__os">{d.platform === "ios" ? "iOS" : "Android"}</span>
                  </div>
                  <div className="device__body">
                    <code className="device__id">{d.id}</code>
                    <h3 className="device__name">{d.profile}</h3>
                    <p className="device__spec">{d.os} · {d.res}</p>
                    <p className="device__spec">{d.kind}</p>
                    <p className="device__spec">Serial: {d.serial}</p>
                    <div className="device__foot">
                      <span className={`status status--${d.status}`}>{d.status}</span>
                      {d.battery !== null && <span className="device__battery">{d.battery}%</span>}
                    </div>
                    {using.length > 0 && (
                      <p className="device__using">Assigned: {using.map((a) => a.name).join(", ")}</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <div className="auto__split">
          <section className="panel" aria-labelledby="conn-title">
            <h2 id="conn-title" className="panel__title">Connections</h2>
            <p className="panel__sub">Three different things, kept separate: an API connection can't do everything a native app can.</p>
            <ul className="conns">
              {CONNECTIONS.map((c) => (
                <li key={c.id}>
                  <span className="conns__icon" style={{ background: c.color }} aria-hidden="true">{c.name[0]}</span>
                  <span className="conns__name">{c.name}</span>
                  <span className={`kind kind--${c.kind}`} title={CONNECTION_KINDS[c.kind].hint}>{CONNECTION_KINDS[c.kind].label}</span>
                  <span className={`status status--${c.status === "healthy" ? "online" : "busy"}`}>{c.status}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel" aria-labelledby="log-title">
            <h2 id="log-title" className="panel__title">Activity</h2>
            <ol className="log">
              {ACTIVITY.map((e) => (
                <li key={e.time + e.text} className={`log__item is-${e.tone}`}>
                  <time>{e.time}</time>
                  <span>{e.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <section className="panel" aria-labelledby="packs-title">
          <h2 id="packs-title" className="panel__title">Industry packs</h2>
          <p className="panel__sub">Same engine underneath. A pack only changes the integrations, templates, permissions and wording.</p>
          <ul className="packs">
            {INDUSTRY_PACKS.map((p) => (
              <li key={p.name} className={p.locked ? "is-locked" : ""}>
                <strong>{p.name}</strong>
                <span>{p.note}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

export default function Automations() {
  return (
    <AppShell sample>
      <AutomationsView />
    </AppShell>
  );
}
