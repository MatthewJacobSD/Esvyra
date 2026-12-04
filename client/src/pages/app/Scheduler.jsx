import { useEffect, useMemo, useState } from "react";
import { can } from "@esvyra/shared/roles";
import {
  DEFAULT_AI_LABEL,
  isValidTimeZone,
  planQueue,
  rampPreview,
  validateCadence,
} from "@esvyra/shared/scheduler";
import AppShell from "../../components/app/AppShell.jsx";
import { AreaChart, BarList } from "../../components/app/charts.jsx";
import Icon from "../../components/app/icons.jsx";
import Select from "../../components/app/Select.jsx";
import { useMe } from "../../components/app/useMe.js";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { Link } from "../../lib/router.jsx";
import { useSession } from "../../lib/useSession.js";
import { SAMPLE_BRANDS } from "./scheduler-data.js";
import "./Scheduler.css";

const PUBLISHER_LABEL = { DRY_RUN: "Dry run", METRICOOL: "Metricool", META: "Meta Graph API" };
const NETWORK_LABEL = { facebook: "Facebook Page", instagram: "Instagram" };
const num = (v) => new Intl.NumberFormat().format(v);

function dayLabel(local) {
  const d = new Date(`${local.slice(0, 10)}T12:00:00`);
  const today = new Date();
  const diff = Math.round((d - new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

// Ramp: posts per day for the first ten days, as small bars.
function RampBars({ cadence }) {
  const days = rampPreview(cadence, 10);
  return (
    <figure className="ramp" aria-label={`Ramp: ${days.map((d) => d.posts).join(", ")} posts on days 1 to 10`}>
      <div className="ramp__bars" aria-hidden="true">
        {days.map((d) => (
          <span key={d.day} style={{ height: `${(d.posts / cadence.maxPerDay) * 100}%` }}>
            <em>{d.posts}</em>
          </span>
        ))}
      </div>
      <figcaption className="ramp__axis" aria-hidden="true">
        {days.map((d) => <span key={d.day}>D{d.day}</span>)}
      </figcaption>
    </figure>
  );
}

function NumberField({ label, value, onChange, min, max, step = 1, suffix }) {
  return (
    <label className="sched-field">
      <span>{label}</span>
      <span className="sched-field__control">
        <input className="input" type="number" inputMode="decimal" value={value} min={min} max={max} step={step} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />
        {suffix && <small>{suffix}</small>}
      </span>
    </label>
  );
}

function CadenceCard({ brand, onSave, saving }) {
  const [c, setC] = useState(brand.cadence);
  const [ai, setAi] = useState({ on: brand.aiGenerated, label: brand.aiLabel });
  useEffect(() => {
    setC(brand.cadence);
    setAi({ on: brand.aiGenerated, label: brand.aiLabel });
  }, [brand]);
  const errors = validateCadence(c);
  const dirty = JSON.stringify(c) !== JSON.stringify(brand.cadence) || ai.on !== brand.aiGenerated || ai.label !== brand.aiLabel;
  const set = (k) => (v) => setC((x) => ({ ...x, [k]: v }));
  const slots = errors.length
    ? []
    : Array.from({ length: c.maxPerDay }, (_, i) => {
        const [h, m] = c.firstPostAt.split(":").map(Number);
        const mins = h * 60 + m + Math.round(i * c.gapHours * 60);
        return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
      });

  return (
    <section className="box" aria-labelledby="cadence-title">
      <div className="box__head">
        <div>
          <h2 id="cadence-title" className="box__title">Cadence</h2>
          <p className="box__sub">Start small and add posts each day until the daily maximum.</p>
        </div>
      </div>
      <div className="sched-fields">
        <NumberField label="Posts on day one" value={c.startPerDay} min={1} max={24} onChange={set("startPerDay")} />
        <NumberField label="Add per day" value={c.rampBy} min={0} max={24} onChange={set("rampBy")} />
        <NumberField label="Daily maximum" value={c.maxPerDay} min={1} max={24} onChange={set("maxPerDay")} />
        <NumberField label="Gap between posts" value={c.gapHours} min={0.5} max={24} step={0.5} suffix="hours" onChange={set("gapHours")} />
        <label className="sched-field">
          <span>First post</span>
          <input className="input" type="time" value={c.firstPostAt} onChange={(e) => set("firstPostAt")(e.target.value)} />
        </label>
        <label className="sched-field">
          <span>Time zone</span>
          <input className="input" value={c.timezone} spellCheck={false} onChange={(e) => set("timezone")(e.target.value)} aria-invalid={!isValidTimeZone(c.timezone)} />
        </label>
      </div>

      {errors.length > 0 ? (
        <ul className="sched-errors" aria-live="polite">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
      ) : (
        <>
          <RampBars cadence={c} />
          <p className="sched-slots">Daily slots once ramped: {slots.map((s) => <code key={s}>{s}</code>)}</p>
        </>
      )}

      <div className="sched-ai">
        <button type="button" className={`switch${ai.on ? " is-on" : ""}`} role="switch" aria-checked={ai.on} aria-labelledby="ai-label-title" onClick={() => setAi((a) => ({ ...a, on: !a.on }))}>
          <span />
        </button>
        <div>
          <p id="ai-label-title" className="sched-ai__title">Label posts as AI-generated</p>
          <p className="box__sub">Adds <code>#AIgenerated · {ai.label || DEFAULT_AI_LABEL}</code> to every caption. Turn it on for any brand whose images or video are made with AI.</p>
          {ai.on && (
            <label className="sched-field sched-field--inline">
              <span>Label text</span>
              <input className="input" value={ai.label} maxLength={40} onChange={(e) => setAi((a) => ({ ...a, label: e.target.value }))} />
            </label>
          )}
        </div>
      </div>

      <div className="sched-actions">
        <button type="button" className="btn-d btn-sm" disabled={!dirty || errors.length > 0 || saving} onClick={() => onSave({ cadence: c, aiGenerated: ai.on, aiLabel: ai.label })}>
          {saving ? "Saving…" : "Save cadence"}
        </button>
        {dirty && <button type="button" className="btn-g btn-sm" onClick={() => { setC(brand.cadence); setAi({ on: brand.aiGenerated, label: brand.aiLabel }); }}>Reset</button>}
      </div>
    </section>
  );
}

function UpcomingCard({ plan, brand, onSkip }) {
  const groups = useMemo(() => {
    const m = new Map();
    for (const p of plan) {
      const k = p.local.slice(0, 10);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(p);
    }
    return [...m.entries()];
  }, [plan]);

  return (
    <section className="box" aria-labelledby="upcoming-title">
      <div className="box__head">
        <div>
          <h2 id="upcoming-title" className="box__title">Upcoming posts</h2>
          <p className="box__sub">{plan.length ? `${plan.length} queued posts, oldest file first. Times are in ${brand.cadence.timezone}.` : "Nothing queued."}</p>
        </div>
      </div>
      {plan.length === 0 ? (
        <p className="empty">Add files to the Drive folder and captions to the Sheet, then sync.</p>
      ) : (
        <ol className="upcoming">
          {groups.map(([day, posts]) => (
            <li key={day}>
              <p className="upcoming__day">
                {dayLabel(posts[0].local)} <span>Ramp day {posts[0].rampDay} · {posts.length} {posts.length === 1 ? "post" : "posts"}</span>
              </p>
              <ul>
                {posts.map((p) => (
                  <li key={p.id} className="upcoming__post">
                    <time>{p.local.slice(11)}</time>
                    <span className={`upcoming__thumb is-${p.mimeType.startsWith("video/") ? "video" : "image"}`} aria-hidden="true">
                      {p.mimeType.startsWith("video/") ? "▶" : ""}
                    </span>
                    <span className="upcoming__text">
                      <code>{p.fileName}</code>
                      <span className="upcoming__caption">{p.finalCaption}</span>
                    </span>
                    <button type="button" className="icon-btn upcoming__skip" aria-label={`Skip ${p.fileName}`} title="Skip this post" onClick={() => onSkip(p)}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function SourceCard({ brand, report, setup }) {
  const missing = report?.missingCaption ?? brand.missingCaption ?? [];
  const orphans = report?.orphanRows ?? brand.orphanRows ?? [];
  return (
    <section className="box" aria-labelledby="source-title">
      <div className="box__head">
        <div>
          <h2 id="source-title" className="box__title">Source</h2>
          <p className="box__sub">Media from a Drive folder, captions from a Sheet. Column A is the file name, column B the caption.</p>
        </div>
        <span className={`tone tone--${setup.google ? "ok" : "muted"}`}>{setup.google ? "Google connected" : "Google not connected"}</span>
      </div>
      <dl className="sched-kv">
        <dt>Media folder</dt><dd><code>{brand.driveFolderId ?? "Not set"}</code></dd>
        <dt>Caption Sheet</dt><dd><code>{brand.sheetId ?? "Not set"}</code> <span className="muted">{brand.sheetRange}</span></dd>
        <dt>After posting</dt><dd>{brand.postedFolderId ? <>Moved to <code>{brand.postedFolderId}</code></> : "Left in place"}</dd>
        <dt>Last sync</dt><dd>{brand.lastSyncedAt ?? "Never"}</dd>
      </dl>
      {(missing.length > 0 || orphans.length > 0) && (
        <div className="sched-report">
          {missing.length > 0 && (
            <p><span className="tone tone--warn">{missing.length} without caption</span> {missing.join(", ")}. These stay out of the queue until the Sheet has a row for them.</p>
          )}
          {orphans.length > 0 && (
            <p><span className="tone tone--muted">{orphans.length} unused {orphans.length === 1 ? "row" : "rows"}</span> {orphans.map((o) => `row ${o.row} (${o.file})`).join(", ")} {orphans.length === 1 ? "names a file that isn't" : "name files that aren't"} in the folder.</p>
          )}
        </div>
      )}
      {setup.googleServiceEmail && <p className="box__sub">Share the folders and Sheet with <code>{setup.googleServiceEmail}</code> as Editor.</p>}
    </section>
  );
}

function PublisherCard({ brand, setup, accounts, onLinkAccount, linking }) {
  const instagramAccounts = (accounts ?? []).filter((a) => a.provider === "instagram");
  const linked = instagramAccounts.find((a) => a.id === brand.accountId);
  const p = setup.publishers[brand.publisher];
  return (
    <section className="box" aria-labelledby="pub-title">
      <div className="box__head">
        <div>
          <h2 id="pub-title" className="box__title">Publisher</h2>
          <p className="box__sub">
            {brand.publisher === "METRICOOL" && "Each post goes to Metricool with its time slot, and Metricool publishes it."}
            {brand.publisher === "META" && "Esvyra publishes each post through Meta's Graph API when its slot comes up."}
            {brand.publisher === "DRY_RUN" && "Records what would be posted and when. Nothing is sent anywhere."}
          </p>
        </div>
        <span className={`tone tone--${p.configured ? "ok" : "warn"}`}>{p.configured ? `${p.label} ready` : `${p.label} not connected`}</span>
      </div>
      <dl className="sched-kv">
        <dt>Posts to</dt><dd>{brand.networks.map((n) => NETWORK_LABEL[n]).join(" + ")}</dd>
        {brand.publisher === "METRICOOL" && (<><dt>Metricool brand</dt><dd><code>{brand.metricoolBlogId ?? "Not set"}</code></dd></>)}
        {brand.publisher === "META" && (<><dt>Facebook Page id</dt><dd><code>{brand.metaPageId ?? "Not set"}</code></dd></>)}
        {brand.publisher === "META" && brand.networks.includes("instagram") && accounts && (
          <>
            <dt>Instagram account</dt>
            <dd>
              {onLinkAccount ? (
                <Select
                  size="sm"
                  ariaLabel="Instagram account for this brand"
                  value={brand.accountId ?? ""}
                  disabled={linking}
                  onChange={(v) => onLinkAccount(v || null)}
                  options={[
                    { value: "", label: brand.metaPageId ? "Server token, via the Facebook Page" : "None" },
                    ...instagramAccounts.map((a) => ({ value: a.id, label: `@${a.username}${a.status === "CONNECTED" ? "" : " (needs reconnect)"}` })),
                  ]}
                />
              ) : (
                linked ? `@${linked.username}` : "Server token, via the Facebook Page"
              )}
              {!instagramAccounts.length && <span className="small muted"> <Link to="/app/accounts">Connect an account</Link></span>}
            </dd>
          </>
        )}
        <dt>AI label</dt><dd>{brand.aiGenerated ? <span className="tone tone--info">On</span> : <span className="tone tone--muted">Off</span>}</dd>
      </dl>
      <p className="sched-policy">
        For Pages and accounts you run openly under your own business. Esvyra posts through official APIs only. It doesn't create or warm up accounts, and it doesn't hide automation or AI content from platforms or viewers.
      </p>
    </section>
  );
}

function Overview({ brands, picked }) {
  const b = brands.find((x) => x.id === picked);
  const days = b.viewsByDay ?? [];
  const chart = days.map((v, i) => {
    const d = new Date(Date.now() - (days.length - 1 - i) * 86400000);
    return { m: d.toLocaleDateString(undefined, { day: "numeric", month: "short" }), v };
  });
  return (
    <>
      <section className="box" aria-labelledby="brands-title">
        <div className="box__head">
          <div>
            <h2 id="brands-title" className="box__title">All brands</h2>
            <p className="box__sub">Last 7 days. Views come from the publisher's analytics.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Brand</th><th>Publisher</th><th className="num">Posts</th><th className="num">Views</th><th className="num">Views per post</th><th>Queue</th></tr>
            </thead>
            <tbody>
              {brands.map((x) => {
                const views = x.stats?.viewsLast7Days ?? (x.viewsByDay ?? []).slice(-7).reduce((s, v) => s + v, 0);
                const posts = x.stats?.postedLast7Days ?? x.posted7 ?? 0;
                return (
                  <tr key={x.id}>
                    <td><strong>{x.name}</strong></td>
                    <td>{PUBLISHER_LABEL[x.publisher]}</td>
                    <td className="num">{num(posts)}</td>
                    <td className="num">{views ? num(views) : "–"}</td>
                    <td className="num">{posts && views ? num(Math.round(views / posts)) : "–"}</td>
                    <td>{x.paused ? <span className="tone tone--muted">Paused</span> : <span className="tone tone--ok">{x.stats?.QUEUED ?? x.files?.length ?? 0} queued</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {chart.length > 1 && (
        <div className="grid-2">
          <section className="box" aria-labelledby="views-title">
            <div className="box__head">
              <div>
                <h2 id="views-title" className="box__title">Views per day · {b.name}</h2>
                <p className="box__sub">Last 14 days · hover for daily values</p>
              </div>
            </div>
            <AreaChart data={chart} format={num} label="Views per day" step={500} tick={(t) => (t >= 1000 ? `${t / 1000}k` : String(t))} tipLabel={(d) => d.m} />
          </section>
          <section className="box" aria-labelledby="format-title">
            <div className="box__head">
              <div>
                <h2 id="format-title" className="box__title">Views by format</h2>
                <p className="box__sub">Test a mix and keep what works for this brand.</p>
              </div>
            </div>
            <BarList items={b.byFormat} format={num} />
          </section>
        </div>
      )}
    </>
  );
}

const SAMPLE_SETUP = {
  google: false,
  googleServiceEmail: null,
  publishers: {
    DRY_RUN: { label: "Dry run", configured: true },
    METRICOOL: { label: "Metricool", configured: false },
    META: { label: "Meta Graph API", configured: false },
  },
};

// Sample brands become queued posts with ids, so the preview plans like the server does.
function sampleQueue(brand) {
  return brand.files.map((f, i) => ({ id: `${brand.id}-${i}`, fileName: f.name, mimeType: f.mimeType, caption: f.caption }));
}

export default function Scheduler() {
  const session = useSession();
  const { me } = useMe(Boolean(session));
  const workspace = me?.workspaces?.[0];
  const [live, setLive] = useState(null); // { setup, brands } from the API, or null for the preview
  const [brands, setBrands] = useState(SAMPLE_BRANDS);
  const [picked, setPicked] = useState(SAMPLE_BRANDS[0].id);
  const [skipped, setSkipped] = useState(() => new Set());
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState(null);
  const [livePlan, setLivePlan] = useState(null);
  const [accounts, setAccounts] = useState(null);

  // Use the workspace's own brands when the API has some; otherwise stay on samples.
  useEffect(() => {
    if (!workspace?.id) return;
    api(`/workspaces/${workspace.id}/scheduler`)
      .then((data) => {
        if (!data.brands.length) return;
        setLive(data);
        setBrands(data.brands);
        setPicked(data.brands[0].id);
        return api(`/workspaces/${workspace.id}/accounts`).then((a) => setAccounts(a.accounts));
      })
      .catch(() => {});
  }, [workspace?.id]);

  const brand = brands.find((b) => b.id === picked) ?? brands[0];
  const setup = live?.setup ?? SAMPLE_SETUP;
  const base = live ? `/workspaces/${workspace.id}/scheduler` : null;

  useEffect(() => {
    setReport(null);
    setLivePlan(null);
    if (!base) return;
    api(`${base}/brands/${brand.id}/plan`, { method: "POST", body: {} })
      .then((d) => setLivePlan(d.plan.map((p) => ({ ...p, finalCaption: p.caption, mimeType: /\.(mp4|mov|m4v|webm)$/i.test(p.fileName) ? "video/mp4" : "image/jpeg" }))))
      .catch((e) => toast.error("Couldn't load the queue", { body: e.message }));
  }, [base, brand.id]);

  const plan = useMemo(() => {
    if (live) return livePlan ?? [];
    const queue = sampleQueue(brand).filter((p) => !skipped.has(p.id));
    return planQueue(queue, {
      cadence: brand.cadence,
      from: new Date(),
      rampStart: brand.rampStartedOn,
      aiGenerated: brand.aiGenerated,
      aiLabel: brand.aiLabel,
    });
  }, [live, livePlan, brand, skipped]);

  const queued = live ? brand.stats?.QUEUED ?? 0 : plan.length;
  const scheduled = live ? brand.stats?.SCHEDULED ?? 0 : 0;
  const posted7 = brand.stats?.postedLast7Days ?? brand.posted7 ?? 0;
  const views7 = brand.stats?.viewsLast7Days ?? (brand.viewsByDay ?? []).slice(-7).reduce((s, v) => s + v, 0);
  const today = plan.filter((p) => dayLabel(p.local) === "Today").length;

  async function saveCadence(patch) {
    if (!live) {
      setBrands((bs) => bs.map((b) => (b.id === brand.id ? { ...b, ...patch } : b)));
      toast.success("Cadence saved for this preview", { body: "Sample data: nothing is stored." });
      return;
    }
    setBusy("save");
    try {
      const { brand: saved } = await api(`${base}/brands/${brand.id}`, { method: "PATCH", body: patch });
      setBrands((bs) => bs.map((b) => (b.id === saved.id ? { ...b, ...saved } : b)));
      toast.success("Cadence saved");
    } catch (e) {
      toast.error("Couldn't save the cadence", { body: e.message });
    } finally {
      setBusy("");
    }
  }

  async function linkAccount(accountId) {
    setBusy("account");
    try {
      const { brand: saved } = await api(`${base}/brands/${brand.id}`, { method: "PATCH", body: { accountId } });
      setBrands((bs) => bs.map((b) => (b.id === saved.id ? { ...b, ...saved } : b)));
      toast.success(accountId ? "Instagram account linked" : "Instagram account unlinked", { body: accountId ? "Instagram posts for this brand use that account's own sign-in." : "Instagram posts go through the server token and the Facebook Page." });
    } catch (e) {
      toast.error("Couldn't link the account", { body: e.message });
    } finally {
      setBusy("");
    }
  }

  async function sync() {
    if (!live) {
      toast.info("Synced the sample folder", { body: `${brand.files.length} files matched a caption. Connect Google to read a real folder.` });
      return;
    }
    setBusy("sync");
    try {
      const { report: r } = await api(`${base}/brands/${brand.id}/sync`, { method: "POST" });
      setReport(r);
      toast.success(`Synced ${r.filesInFolder} files`, { body: `${r.added} new in the queue, ${r.missingCaption.length} without a caption.` });
      const data = await api(base);
      setBrands(data.brands);
      setLive(data);
    } catch (e) {
      toast.error("Sync failed", { body: e.message });
    } finally {
      setBusy("");
    }
  }

  async function schedule() {
    if (!live) {
      toast.success(`Dry run: ${plan.length} posts would be scheduled`, {
        body: plan.length ? `First at ${plan[0].local.replace("T", " ")}, last at ${plan.at(-1).local.replace("T", " ")}. Nothing was sent.` : "The queue is empty.",
      });
      return;
    }
    setBusy("schedule");
    try {
      const r = await api(`${base}/brands/${brand.id}/schedule`, { method: "POST", body: {} });
      if (r.failed) toast.error(`${r.scheduled} scheduled, ${r.failed} failed`, { body: r.posts.find((p) => p.error)?.error });
      else toast.success(`${r.scheduled} posts scheduled`, { body: `Through ${PUBLISHER_LABEL[brand.publisher]}.` });
      const data = await api(base);
      setBrands(data.brands);
      setLive(data);
      setLivePlan([]);
    } catch (e) {
      toast.error("Couldn't schedule", { body: e.message });
    } finally {
      setBusy("");
    }
  }

  async function skip(p) {
    if (!live) {
      setSkipped((s) => new Set(s).add(p.id));
      toast.info("Skipped", { body: p.fileName, action: { label: "Undo", onClick: () => setSkipped((s) => { const n = new Set(s); n.delete(p.id); return n; }) } });
      return;
    }
    try {
      await api(`${base}/posts/${p.id}/skip`, { method: "POST" });
      setLivePlan((pl) => pl.filter((x) => x.id !== p.id));
      toast.info("Skipped", { body: p.fileName });
    } catch (e) {
      toast.error("Couldn't skip", { body: e.message });
    }
  }

  const kpis = [
    { label: "In the queue", value: num(queued) },
    { label: "Posting today", value: num(live ? scheduled : today), note: live ? "scheduled" : `of ${plan.length ? Math.min(brand.cadence.maxPerDay, plan.length) : 0} max` },
    { label: "Posted, 7 days", value: num(posted7) },
    { label: "Views, 7 days", value: views7 ? num(views7) : "–" },
  ];

  return (
    <AppShell
      eyebrow={<><Link to="/app/automations">Automations</Link> · {live ? "Post scheduler" : "Post scheduler · preview with sample data"}</>}
      title="Post scheduler"
      actions={
        <>
          <button type="button" className="btn-g" onClick={sync} disabled={busy !== ""}>
            {busy === "sync" ? "Syncing…" : "Sync from Drive"}
          </button>
          <button type="button" className="btn-d" onClick={schedule} disabled={busy !== "" || plan.length === 0}>
            <Icon name="check" size={16} /> {busy === "schedule" ? "Scheduling…" : live ? `Schedule ${plan.length} posts` : `Schedule ${plan.length} (dry run)`}
          </button>
        </>
      }
    >
      <div className="sched-brands" role="tablist" aria-label="Brands">
        {brands.map((b) => (
          <button key={b.id} type="button" role="tab" aria-selected={b.id === brand.id} className={b.id === brand.id ? "is-active" : ""} onClick={() => setPicked(b.id)}>
            <strong>{b.name}</strong>
            <span>{b.networks.map((n) => NETWORK_LABEL[n]).join(" + ")} · {PUBLISHER_LABEL[b.publisher]}</span>
          </button>
        ))}
      </div>

      <div className="grid-4">
        {kpis.map((k) => (
          <section key={k.label} className="box kpi">
            <p className="kpi__label">{k.label}</p>
            <p className="kpi__value">{k.value}</p>
            {k.note && <p className="kpi__delta">{k.note}</p>}
          </section>
        ))}
      </div>

      <div className="sched-main">
        <UpcomingCard plan={plan} brand={brand} onSkip={skip} />
        <CadenceCard brand={brand} onSave={saveCadence} saving={busy === "save"} />
      </div>

      <div className="sched-split">
        <SourceCard brand={brand} report={report} setup={setup} />
        <PublisherCard brand={brand} setup={setup} accounts={live ? accounts : null} onLinkAccount={live && workspace && can(workspace.role, "scheduler.publish") ? linkAccount : null} linking={busy === "account"} />
      </div>

      <Overview brands={brands} picked={brand.id} />
    </AppShell>
  );
}
