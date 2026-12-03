import { useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import { toast } from "../../components/feedback/toast.js";
import { INTEGRATIONS } from "../../data/demo.js";

const KINDS = ["All", "Connected", "Virtual instance", "On-device"];

export default function Integrations() {
  const [items, setItems] = useState(INTEGRATIONS);
  const [kind, setKind] = useState("All");
  const [busy, setBusy] = useState("");
  const shown = items.filter((i) => kind === "All" || i.kind === kind);
  const connected = items.filter((i) => i.connected).length;

  function toggle(it) {
    if (it.connected) {
      setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, connected: false } : x)));
      toast.info(`${it.name} disconnected`, { action: { label: "Undo", onClick: () => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, connected: true } : x))) } });
      return;
    }
    setBusy(it.id);
    toast.promise(new Promise((r) => setTimeout(r, 1200)), {
      loading: `Connecting ${it.name}…`,
      success: () => {
        setBusy("");
        setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, connected: true } : x)));
        return `${it.name} connected`;
      },
      error: "Couldn't connect",
    });
  }

  return (
    <AppShell sample eyebrow="Integrations" title="Connect anything.">
      <div className="toolbar rise">
        <p className="box__sub" style={{ margin: 0 }}><strong style={{ color: "var(--foam)" }}>{connected}</strong> of {items.length} connected</p>
        <div className="seg" role="group" aria-label="Integration type">
          {KINDS.map((k) => <button key={k} type="button" className={kind === k ? "is-active" : ""} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}
        </div>
      </div>
      {shown.length === 0 && <div className="box empty">No integrations match this filter.</div>}
      <div className="integ-grid">
        {shown.map((it, i) => (
          <article key={it.id} className={`box integ rise${it.connected ? " is-on" : ""}`} style={{ "--i": i }}>
            <div className="integ__top">
              <span className="integ__logo" style={{ background: it.color }} aria-hidden="true">{it.name[0]}</span>
              <span className="tone tone--muted">{it.kind}</span>
            </div>
            <h2 className="integ__name">{it.name}</h2>
            <p className="box__sub">{it.desc}</p>
            <div className="integ__foot">
              <span className="integ__cat">{it.cat}</span>
              <button type="button" className={`switch${it.connected ? " is-on" : ""}`} role="switch" aria-checked={it.connected} aria-label={`${it.name} connection`} disabled={busy === it.id} onClick={() => toggle(it)}>
                <span />
              </button>
            </div>
          </article>
        ))}
      </div>
    </AppShell>
  );
}
