import { useMemo, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { toast } from "../../components/feedback/toast.js";
import { CLIENTS, HEALTH, euro } from "../../data/demo.js";

const SORTS = { name: (a, b) => a.name.localeCompare(b.name), mrr: (a, b) => b.mrr - a.mrr, progress: (a, b) => b.progress - a.progress };

export default function Clients() {
  const [q, setQ] = useState("");
  const [health, setHealth] = useState("all");
  const [sort, setSort] = useState("mrr");
  const [view, setView] = useState("cards");
  const [open, setOpen] = useState(null);

  const list = useMemo(
    () => CLIENTS.filter((c) => (health === "all" || c.health === health) && `${c.name} ${c.industry} ${c.owner}`.toLowerCase().includes(q.toLowerCase())).sort(SORTS[sort]),
    [q, health, sort],
  );
  const client = CLIENTS.find((c) => c.id === open);

  return (
    <AppShell sample
      eyebrow="Clients"
      title="Every client, one view."
      actions={<button type="button" className="btn-d" onClick={() => toast.info("Add client", { body: "Client creation arrives with real data. This is test data for now." })}><Icon name="plus" size={16} /> Add client</button>}
    >
      <div className="toolbar rise">
        <input className="input toolbar__search" type="search" placeholder="Search clients, industries, owners…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" />
        <div className="seg" role="group" aria-label="Filter by health">
          {[["all", "All"], ...Object.entries(HEALTH).map(([k, h]) => [k, h.label])].map(([k, l]) => (
            <button key={k} type="button" className={health === k ? "is-active" : ""} aria-pressed={health === k} onClick={() => setHealth(k)}>{l}</button>
          ))}
        </div>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort clients">
          <option value="mrr">Sort: revenue</option>
          <option value="progress">Sort: progress</option>
          <option value="name">Sort: name</option>
        </select>
        <div className="seg" role="group" aria-label="View">
          {["cards", "table"].map((v) => (
            <button key={v} type="button" className={view === v ? "is-active" : ""} aria-pressed={view === v} onClick={() => setView(v)}>{v === "cards" ? "Cards" : "Table"}</button>
          ))}
        </div>
      </div>

      {list.length === 0 && <div className="box empty">No clients match “{q}”. Try another search or filter.</div>}

      {view === "cards" ? (
        <div className="client-grid">
          {list.map((c, i) => (
            <button key={c.id} type="button" className="box client-card rise" style={{ "--i": i }} onClick={() => setOpen(c.id)}>
              <span className="client-card__top">
                <span className="dot-avatar dot-avatar--lg" style={{ background: c.color }}>{c.name[0]}</span>
                <span className={`tone tone--${HEALTH[c.health].tone}`}>{HEALTH[c.health].label}</span>
              </span>
              <strong className="client-card__name">{c.name}</strong>
              <span className="client-card__meta">{c.industry} · {c.owner}</span>
              <span className="client-card__row"><span>Stage</span><strong>{c.stage}</strong></span>
              <span className="client-card__row"><span>Revenue</span><strong>{euro(c.mrr)}/mo</strong></span>
              <span className="progress" aria-label={`${c.progress}% complete`}><span style={{ width: `${c.progress}%` }} /></span>
            </button>
          ))}
        </div>
      ) : (
        <div className="box rise table-wrap">
          <table className="table">
            <thead><tr><th>Client</th><th>Industry</th><th>Owner</th><th>Stage</th><th>Health</th><th className="num">Campaigns</th><th className="num">Revenue</th></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} onClick={() => setOpen(c.id)} style={{ cursor: "pointer" }}>
                  <td><span className="cell-client"><span className="dot-avatar" style={{ background: c.color }}>{c.name[0]}</span>{c.name}</span></td>
                  <td>{c.industry}</td>
                  <td>{c.owner}</td>
                  <td>{c.stage}</td>
                  <td><span className={`tone tone--${HEALTH[c.health].tone}`}>{HEALTH[c.health].label}</span></td>
                  <td className="num">{c.campaigns}</td>
                  <td className="num">{euro(c.mrr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {client && (
        <div className="drawer" role="dialog" aria-modal="true" aria-label={client.name} onMouseDown={(e) => e.target === e.currentTarget && setOpen(null)} onKeyDown={(e) => e.key === "Escape" && setOpen(null)}>
          <aside className="drawer__panel">
            <button type="button" className="icon-btn drawer__close" aria-label="Close" onClick={() => setOpen(null)} autoFocus>×</button>
            <span className="dot-avatar dot-avatar--xl" style={{ background: client.color }}>{client.name[0]}</span>
            <h2 className="drawer__title">{client.name}</h2>
            <p className="box__sub">{client.industry} · client since {client.since}</p>
            <dl className="drawer__facts">
              <div><dt>Owner</dt><dd>{client.owner}</dd></div>
              <div><dt>Stage</dt><dd>{client.stage}</dd></div>
              <div><dt>Campaigns</dt><dd>{client.campaigns}</dd></div>
              <div><dt>Revenue</dt><dd>{euro(client.mrr)}/mo</dd></div>
            </dl>
            <p className="box__sub">Campaign progress</p>
            <span className="progress"><span style={{ width: `${client.progress}%` }} /></span>
            <div className="drawer__actions">
              <button type="button" className="btn-d" onClick={() => toast.success("Report queued", { body: `${client.name} will get it within a minute.` })}>Send report</button>
              <button type="button" className="btn-g" onClick={() => toast.info("Reminder set", { body: `We'll nudge ${client.owner.split(" ")[0]} on Monday.` })}>Remind owner</button>
            </div>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
