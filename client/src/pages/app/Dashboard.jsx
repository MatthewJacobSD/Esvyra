import { useEffect, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import { AreaChart, Donut, Sparkline } from "../../components/app/charts.jsx";
import Icon from "../../components/app/icons.jsx";
import { useMe } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { toast } from "../../components/feedback/toast.js";
import { CLIENTS, FEED, HEALTH, REVENUE_MONTHS, TASKS, euro } from "../../data/demo.js";
import { Link } from "../../lib/router.jsx";
import { useSession } from "../../lib/useSession.js";

const STAGES = ["Engage", "Strategize", "Visualize", "Yield", "Report", "Automate"];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function useFakeLoad(ms = 650) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = setTimeout(() => setReady(true), ms); return () => clearTimeout(t); }, [ms]);
  return ready;
}

export default function Dashboard() {
  const session = useSession();
  const { me } = useMe(Boolean(session));
  const ready = useFakeLoad();
  const [tasks, setTasks] = useState(TASKS);
  const first = (me?.user?.name || "").split(" ")[0];
  const mrr = REVENUE_MONTHS.at(-1).v;
  const prev = REVENUE_MONTHS.at(-2).v;

  function toggleTask(id) {
    const t = tasks.find((x) => x.id === id);
    setTasks((ts) => ts.map((x) => (x.id === id ? { ...x, done: !x.done } : x)));
    if (!t.done) {
      toast.success("Task done", {
        body: t.text,
        action: { label: "Undo", onClick: () => setTasks((ts) => ts.map((x) => (x.id === id ? { ...x, done: false } : x))) },
      });
    }
  }

  const kpis = [
    { label: "Monthly revenue", value: euro(mrr), delta: ((mrr - prev) / prev) * 100, spark: REVENUE_MONTHS.map((d) => d.v) },
    { label: "Active clients", value: CLIENTS.length, delta: 16.7, spark: [3, 4, 4, 5, 5, 6, 7] },
    { label: "Campaigns live", value: CLIENTS.reduce((s, c) => s + c.campaigns, 0), delta: 9.1, spark: [9, 11, 10, 12, 13, 14, 16] },
    { label: "Automation success", value: "97.4%", delta: -0.8, spark: [98.8, 98.4, 98.9, 97.9, 98.2, 97.6, 97.4] },
  ];
  const byHealth = Object.entries(HEALTH).map(([k, h]) => ({
    label: h.label,
    v: CLIENTS.filter((c) => c.health === k).length,
    color: { ok: "#8fe0b0", warn: "#ffc56b", bad: "#ff8a8a" }[h.tone],
  }));

  return (
    <AppShell sample
      eyebrow={new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
      title={`${greeting()}${first ? `, ${first}` : ""}.`}
      actions={
        <>
          <button type="button" className="btn-g" onClick={() => window.dispatchEvent(new Event("esvyra:command"))}>
            <Icon name="search" size={16} /> Quick actions
          </button>
          <Link to="/app/clients" className="btn-d"><Icon name="plus" size={16} /> New campaign</Link>
        </>
      }
    >
      <div className="grid-4">
        {kpis.map((k, i) => (
          <section key={k.label} className="box kpi rise" style={{ "--i": i }}>
            <p className="kpi__label">{k.label}</p>
            {ready ? (
              <>
                <p className="kpi__value">{k.value}</p>
                <p className={`kpi__delta ${k.delta >= 0 ? "is-up" : "is-down"}`}>
                  <Icon name={k.delta >= 0 ? "arrowUp" : "arrowDown"} size={14} />
                  {Math.abs(k.delta).toFixed(1)}%<span>vs last month</span>
                </p>
                <Sparkline values={k.spark} />
              </>
            ) : (
              <>
                <Skeleton h={30} w="60%" style={{ marginTop: 10 }} />
                <Skeleton h={12} w="45%" style={{ marginTop: 10 }} />
              </>
            )}
          </section>
        ))}
      </div>

      <div className="grid-2">
        <section className="box rise" style={{ "--i": 4 }}>
          <div className="box__head">
            <div>
              <h2 className="box__title">Revenue this year</h2>
              <p className="box__sub">Recurring revenue across all clients · hover for monthly values</p>
            </div>
            <Link to="/app/revenue" className="btn-g btn-sm">Open revenue</Link>
          </div>
          {ready ? <AreaChart data={REVENUE_MONTHS} /> : <Skeleton h={220} r={12} />}
        </section>

        <section className="box rise" style={{ "--i": 5 }}>
          <div className="box__head">
            <h2 className="box__title">Client health</h2>
            <Link to="/app/clients" className="btn-g btn-sm">All clients</Link>
          </div>
          <Donut parts={byHealth} />
        </section>
      </div>

      <section className="box rise" style={{ "--i": 6 }}>
        <div className="box__head">
          <div>
            <h2 className="box__title">Campaign pipeline</h2>
            <p className="box__sub">Where each client sits on the ESVYRA path</p>
          </div>
        </div>
        <div className="pipeline">
          {STAGES.map((s) => {
            const here = CLIENTS.filter((c) => c.stage === s);
            return (
              <div key={s} className="pipeline__col">
                <p className="pipeline__head"><span>{s[0]}</span>{s}<em>{here.length}</em></p>
                {here.map((c) => (
                  <Link key={c.id} to="/app/clients" className="pipeline__card">
                    <span className="dot-avatar" style={{ background: c.color }}>{c.name[0]}</span>
                    <span>
                      <strong>{c.name}</strong>
                      <span className={`tone tone--${HEALTH[c.health].tone}`}>{HEALTH[c.health].label}</span>
                    </span>
                  </Link>
                ))}
                {here.length === 0 && <p className="pipeline__empty">No clients</p>}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid-2">
        <section className="box rise" style={{ "--i": 7 }}>
          <div className="box__head">
            <h2 className="box__title">Needs your attention</h2>
            <span className="chip">{tasks.filter((t) => !t.done).length} open</span>
          </div>
          <ul className="tasks">
            {tasks.map((t) => (
              <li key={t.id} className={t.done ? "is-done" : ""}>
                <button type="button" className="tasks__check" aria-pressed={t.done} aria-label={`Mark "${t.text}" ${t.done ? "not done" : "done"}`} onClick={() => toggleTask(t.id)}>
                  {t.done && <Icon name="check" size={14} />}
                </button>
                <span className="tasks__text">{t.text}<small>{t.client}</small></span>
                <span className={`chip${t.due === "Today" ? " chip--hot" : ""}`}>{t.due}</span>
              </li>
            ))}
            {tasks.length === 0 && <p className="empty">No tasks right now.</p>}
          </ul>
        </section>

        <section className="box rise" style={{ "--i": 8 }}>
          <div className="box__head"><h2 className="box__title">Activity</h2></div>
          <ol className="feed">
            {FEED.map((f) => (
              <li key={f.t + f.text}>
                <p><strong>{f.who}</strong> {f.text}</p>
                <time>{f.t}</time>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </AppShell>
  );
}
