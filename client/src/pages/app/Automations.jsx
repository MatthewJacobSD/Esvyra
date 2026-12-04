import { useCallback, useEffect, useRef, useState } from "react";
import { describeTrigger, LIMITS, RUN_STATUSES, workflowType } from "@esvyra/shared/workflows";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import Select from "../../components/app/Select.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { Link } from "../../lib/router.jsx";
import { useSession } from "../../lib/useSession.js";
import "./Automations.css";

// Workflows backed by the API: every card, run and log line here is real.

const TONE = { muted: "tone--muted", info: "tone--info", live: "tone--live", ok: "tone--ok", bad: "tone--danger" };
const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" });
const fmt = (d) => (d ? when.format(new Date(d)) : "—");
const EVERY = [
  { value: "manual", label: "By hand only" },
  { value: "15", label: "Every 15 minutes" },
  { value: "60", label: "Every hour" },
  { value: "360", label: "Every 6 hours" },
  { value: "720", label: "Every 12 hours" },
  { value: "1440", label: "Every day" },
  { value: "10080", label: "Every week" },
];

function StatusTag({ status }) {
  const s = RUN_STATUSES[status];
  return s ? <span className={`tone ${TONE[s.tone]}`}>{s.label}</span> : <span className="tone tone--muted">Never run</span>;
}

// The run lifecycle as a short rail: queued, checks, run, result.
function RunRail({ run }) {
  const order = ["QUEUED", "VALIDATING", "RUNNING"];
  const failedAtChecks = run.status === "FAILED" && !run.startedAt;
  const steps = [
    { letter: "Q", word: "Queued", state: "done" },
    { letter: "V", word: "Checks", state: failedAtChecks ? "fail" : order.indexOf(run.status) === 1 ? "run" : order.indexOf(run.status) === 0 ? "idle" : "done" },
    { letter: "Y", word: "Run", state: run.status === "RUNNING" ? "run" : run.startedAt ? (run.status === "FAILED" ? "fail" : "done") : "idle" },
    { letter: "R", word: RUN_STATUSES[run.status]?.label ?? "Result", state: run.status === "COMPLETED" ? "done" : run.status === "FAILED" ? "fail" : run.status === "CANCELLED" ? "warn" : "idle" },
  ];
  return (
    <ol className="wf-rail" aria-label="Run stages">
      {steps.map((s) => (
        <li key={s.letter} className={`wf-rail__step is-${s.state}`}><span className="wf-rail__letter" aria-hidden="true">{s.letter}</span>{s.word}</li>
      ))}
    </ol>
  );
}

function WorkflowDialog({ workflow, data, workspaceId, onClose, onSaved }) {
  const ref = useRef(null);
  const editing = Boolean(workflow?.id);
  const [type, setType] = useState(workflow?.type ?? data.types[0].id);
  const [name, setName] = useState(workflow?.name ?? "");
  const [brandId, setBrandId] = useState(workflow?.brand?.id ?? data.options.brands[0]?.id ?? "");
  const [accountId, setAccountId] = useState(workflow?.account?.id ?? "");
  const [roomId, setRoomId] = useState(workflow?.room?.id ?? data.options.rooms[0]?.id ?? "");
  const [every, setEvery] = useState(workflow?.trigger?.kind === "interval" ? String(workflow.trigger.everyMinutes) : "manual");
  const [settings, setSettings] = useState(workflow?.settings ?? {});
  const [maxAttempts, setMaxAttempts] = useState(workflow?.maxAttempts ?? 1);
  const [timeoutSeconds, setTimeoutSeconds] = useState(workflow?.timeoutSeconds ?? 300);
  const [busy, setBusy] = useState(false);
  useEffect(() => ref.current?.showModal(), []);
  const t = workflowType(type);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = {
        name: name.trim() || t.name,
        settings,
        trigger: every === "manual" ? { kind: "manual" } : { kind: "interval", everyMinutes: Number(every) },
        maxAttempts: Number(maxAttempts),
        timeoutSeconds: Number(timeoutSeconds),
        brandId: t.needs.brand ? brandId || null : null,
        accountId: t.needs.account ? accountId || null : null,
        roomId: t.needs.room ? roomId || null : null,
        ...(editing ? {} : { type }),
      };
      const r = editing
        ? await api(`/workspaces/${workspaceId}/workflows/${workflow.id}`, { method: "PATCH", body })
        : await api(`/workspaces/${workspaceId}/workflows`, { method: "POST", body });
      toast.success(editing ? "Workflow saved" : "Workflow created");
      onSaved(r.workflow);
      ref.current?.close();
    } catch (err) {
      toast.error("Couldn't save the workflow", { body: err.message });
    } finally {
      setBusy(false);
    }
  }

  const missing = (t.needs.brand === true && !data.options.brands.length && "Add a brand in the Post scheduler first.") || (t.needs.room === true && !data.options.rooms.length && "You need to be in a chat room first.");

  return (
    <dialog ref={ref} className="dlg dlg--md" onClose={onClose} aria-labelledby="wf-dlg-title">
      <form className="dlg__body" onSubmit={save}>
        <h2 id="wf-dlg-title" className="dlg__title">{editing ? `Edit ${workflow.name}` : "New workflow"}</h2>

        <div className="field">
          <span className="label">What it does</span>
          {editing ? (
            <p className="small" style={{ margin: 0 }}><strong>{t.name}</strong> · {t.description}</p>
          ) : (
            <div className="wf-types" role="radiogroup" aria-label="Workflow type">
              {data.types.map((x) => (
                <button key={x.id} type="button" role="radio" aria-checked={type === x.id} className={`wf-type${type === x.id ? " is-on" : ""}`} onClick={() => { setType(x.id); setSettings({}); }}>
                  <strong>{x.name}</strong>
                  <span className="small muted">{x.description}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <label className="field">
          <span className="label">Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t.name} />
        </label>

        {t.needs.brand && (
          <div className="field">
            <span className="label">Brand</span>
            <Select ariaLabel="Brand" value={brandId} onChange={setBrandId} placeholder="Choose a brand" options={data.options.brands.map((b) => ({ value: b.id, label: b.name }))} />
          </div>
        )}
        {t.needs.account && (
          <div className="field">
            <span className="label">Account <em className="muted">optional</em></span>
            <Select ariaLabel="Account" value={accountId} onChange={setAccountId} options={[{ value: "", label: "Every connected account" }, ...data.options.accounts.map((a) => ({ value: a.id, label: `@${a.username}` }))]} />
          </div>
        )}
        {t.needs.room && (
          <div className="field">
            <span className="label">Chat room</span>
            <Select ariaLabel="Chat room" value={roomId} onChange={setRoomId} placeholder="Choose a room" options={data.options.rooms.map((r) => ({ value: r.id, label: `#${r.name}` }))} />
          </div>
        )}
        {Object.entries(t.settings).map(([k, spec]) => (
          <label key={k} className="field">
            <span className="label">{spec.label}</span>
            <input className="input" type="number" min={spec.min} max={spec.max} value={settings[k] ?? spec.default} onChange={(e) => setSettings((s) => ({ ...s, [k]: e.target.value }))} />
          </label>
        ))}

        <div className="field-row">
          <div className="field">
            <span className="label">When it runs</span>
            <Select ariaLabel="When it runs" value={every} onChange={setEvery} options={EVERY} />
          </div>
          <label className="field">
            <span className="label">Attempts</span>
            <input className="input" type="number" min={LIMITS.maxAttempts.min} max={LIMITS.maxAttempts.max} value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span className="label">Time limit per run (seconds)</span>
          <input className="input" type="number" min={LIMITS.timeoutSeconds.min} max={LIMITS.timeoutSeconds.max} value={timeoutSeconds} onChange={(e) => setTimeoutSeconds(e.target.value)} />
        </label>

        {missing && <p className="alert alert--error">{missing}</p>}
        <div className="dlg__actions">
          <button type="button" className="btn-g" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn-d" disabled={busy || Boolean(missing)}>{busy ? "Saving…" : editing ? "Save" : "Create workflow"}</button>
        </div>
      </form>
    </dialog>
  );
}

function HistoryDialog({ workflow, workspaceId, canRun, onClose }) {
  const ref = useRef(null);
  const [runs, setRuns] = useState(null);
  const [open, setOpen] = useState(null);
  const base = `/workspaces/${workspaceId}/workflows`;

  const load = useCallback(async () => {
    const r = await api(`${base}/${workflow.id}/runs`);
    setRuns(r.runs);
    const pick = open?.id ?? r.runs[0]?.id;
    if (pick) setOpen((await api(`${base}/runs/${pick}`)).run);
  }, [base, workflow.id, open?.id]);

  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    load().catch((err) => toast.error("Couldn't load runs", { body: err.message }));
  }, [load]);
  // Refresh while anything is still going.
  const active = runs?.some((r) => RUN_STATUSES[r.status]?.active);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => load().catch(() => {}), 3000);
    return () => clearInterval(t);
  }, [active, load]);

  async function cancel(run) {
    try {
      await api(`${base}/runs/${run.id}/cancel`, { method: "POST" });
      toast.info("Run cancelled");
      load();
    } catch (err) {
      toast.error("Couldn't cancel", { body: err.message });
    }
  }

  return (
    <dialog ref={ref} className="dlg wf-history" onClose={onClose} aria-labelledby="wf-hist-title">
      <div className="dlg__body">
        <h2 id="wf-hist-title" className="dlg__title">{workflow.name}: runs</h2>
        {!runs ? (
          <Skeleton h={120} />
        ) : !runs.length ? (
          <p className="muted">No runs yet.</p>
        ) : (
          <div className="wf-history__grid">
            <ul className="wf-runs">
              {runs.map((r) => (
                <li key={r.id}>
                  <button type="button" className={open?.id === r.id ? "is-on" : ""} onClick={async () => setOpen((await api(`${base}/runs/${r.id}`)).run)}>
                    <StatusTag status={r.status} />
                    <span className="small">{fmt(r.createdAt)}</span>
                    <span className="small muted">{r.trigger === "schedule" ? "Scheduled" : r.trigger === "retry" ? `Retry ${r.attempt}` : r.startedBy ? `By ${r.startedBy}` : "By hand"}</span>
                  </button>
                </li>
              ))}
            </ul>
            {open && (
              <section className="wf-run">
                <RunRail run={open} />
                {open.error && <p className="small wf-error">{open.error}</p>}
                {open.result && <p className="small muted">Result: {Object.entries(open.result).filter(([, v]) => typeof v !== "object").map(([k, v]) => `${k} ${v}`).join(" · ")}</p>}
                <ol className="wf-log">
                  {open.logs.map((l, i) => (
                    <li key={i} className={`is-${l.level}`}><time>{clock.format(new Date(l.at))}</time> {l.message}</li>
                  ))}
                </ol>
                {canRun && RUN_STATUSES[open.status]?.active && <button type="button" className="btn-q" onClick={() => cancel(open)}>Cancel run</button>}
              </section>
            )}
          </div>
        )}
        <div className="dlg__actions">
          <button type="button" className="btn-d" onClick={() => ref.current?.close()}>Close</button>
        </div>
      </div>
    </dialog>
  );
}

export default function Automations() {
  const session = useSession();
  const { me, workspace, error: meError } = useWorkspace(Boolean(session));
  const [data, setData] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [history, setHistory] = useState(null);
  const [checks, setChecks] = useState({});
  const [busy, setBusy] = useState("");
  const base = workspace ? `/workspaces/${workspace.id}/workflows` : null;

  const load = useCallback(() => {
    if (!base) return;
    api(base)
      .then(setData)
      .catch((err) => {
        toast.error("Couldn't load workflows", { body: err.message });
        setData({ workflows: [], types: [], options: { brands: [], accounts: [], rooms: [] } });
      });
  }, [base]);
  useEffect(load, [load]);

  const anyActive = data?.workflows.some((w) => RUN_STATUSES[w.lastRun?.status]?.active);
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [anyActive, load]);

  const upsert = (w) => setData((d) => ({ ...d, workflows: d.workflows.some((x) => x.id === w.id) ? d.workflows.map((x) => (x.id === w.id ? w : x)) : [...d.workflows, w] }));

  async function runNow(w) {
    setBusy(`run:${w.id}`);
    try {
      await api(`${base}/${w.id}/run`, { method: "POST" });
      toast.success(`${w.name} queued`, { body: "It starts in a moment. Open Runs to follow it." });
      setTimeout(load, 1200);
    } catch (err) {
      toast.error("Couldn't start it", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function preflight(w) {
    setBusy(`check:${w.id}`);
    try {
      const r = await api(`${base}/${w.id}/preflight`, { method: "POST" });
      setChecks((c) => ({ ...c, [w.id]: r }));
    } catch (err) {
      toast.error("Couldn't check it", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function togglePause(w) {
    try {
      const r = await api(`${base}/${w.id}`, { method: "PATCH", body: { paused: !w.paused } });
      upsert(r.workflow);
      toast.info(r.workflow.paused ? `${w.name} paused` : `${w.name} resumed`);
    } catch (err) {
      toast.error("Couldn't update", { body: err.message });
    }
  }

  async function remove(w) {
    if (!(await confirmAction({ title: `Delete ${w.name}?`, body: "Its run history is deleted too.", action: "Delete", danger: true }))) return;
    try {
      await api(`${base}/${w.id}`, { method: "DELETE" });
      setData((d) => ({ ...d, workflows: d.workflows.filter((x) => x.id !== w.id) }));
    } catch (err) {
      toast.error("Couldn't delete", { body: err.message });
    }
  }

  const shell = (children) => (
    <AppShell
      eyebrow={workspace?.name ?? "Automations"}
      title="Automations"
      actions={data?.canManage && data.types.length ? <button type="button" className="btn-d" onClick={() => setDialog({})}><Icon name="plus" size={15} /> New workflow</button> : null}
    >
      {children}
    </AppShell>
  );
  if (meError) return shell(<p className="alert alert--error">{meError}</p>);
  if (!me || !data) return shell(<div className="wf-grid">{[0, 1, 2].map((n) => <div key={n} className="box"><Skeleton h={16} w="50%" /><Skeleton h={12} w="80%" style={{ marginTop: 12 }} /></div>)}</div>);

  const list = data.workflows;
  const n = (f) => list.filter(f).length;

  return shell(
    <>
      <div className="stat-strip rise">
        <div><p className="label">Workflows</p><strong>{list.length}</strong></div>
        <div><p className="label">On a schedule</p><strong>{n((w) => w.trigger?.kind === "interval" && !w.paused)}</strong></div>
        <div><p className="label">Running now</p><strong>{n((w) => RUN_STATUSES[w.lastRun?.status]?.active)}</strong></div>
        <div><p className="label">Last run failed</p><strong>{n((w) => w.lastRun?.status === "FAILED")}</strong></div>
      </div>

      {list.length === 0 ? (
        <div className="box empty-hero rise">
          <span className="empty-hero__icon"><Icon name="automations" size={22} /></span>
          <h2>No workflows yet</h2>
          <p className="muted">A workflow runs one job on Esvyra's worker, by hand or on a schedule, with checks before it starts and a log of every run.</p>
          <ul className="wf-type-list">{data.types.map((t) => <li key={t.id}><strong>{t.name}</strong> <span className="muted">· {t.description}</span></li>)}</ul>
          {data.canManage ? <button type="button" className="btn-d" onClick={() => setDialog({})}>Create the first workflow</button> : <p className="small muted">A Manager or above creates workflows.</p>}
        </div>
      ) : (
        <div className="wf-grid">
          {list.map((w, i) => {
            const t = workflowType(w.type);
            const target = w.brand?.name ?? (w.account ? `@${w.account.username}` : null) ?? (w.room ? `#${w.room.name}` : null) ?? (t?.needs.account ? "Every connected account" : null);
            const c = checks[w.id];
            const active = RUN_STATUSES[w.lastRun?.status]?.active;
            return (
              <article key={w.id} className={`box wf-card rise${w.paused ? " is-paused" : ""}`} style={{ "--i": i }}>
                <div className="wf-card__head">
                  <div>
                    <h2 className="wf-card__name">{w.name}</h2>
                    <p className="small muted">{t?.name ?? w.type}{target ? ` · ${target}` : ""}</p>
                  </div>
                  {w.paused ? <span className="tone tone--muted">Paused</span> : <StatusTag status={w.lastRun?.status} />}
                </div>
                <dl className="wf-facts">
                  <div><dt>Schedule</dt><dd>{describeTrigger(w.trigger)}</dd></div>
                  <div><dt>Next run</dt><dd>{w.paused ? "Paused" : w.nextRunAt ? fmt(w.nextRunAt) : "When started"}</dd></div>
                  <div><dt>Last run</dt><dd>{w.lastRun ? fmt(w.lastRun.createdAt) : "Never"}</dd></div>
                  <div><dt>Attempts · limit</dt><dd>{w.maxAttempts} · {w.timeoutSeconds}s</dd></div>
                </dl>
                {w.lastRun?.status === "FAILED" && w.lastRun.error && <p className="small wf-error">{w.lastRun.error}</p>}
                {c && (
                  <ul className={`wf-checks${c.ready ? " is-ready" : ""}`} aria-label="Preflight checks">
                    {c.checks.map((x, k) => <li key={k} className={x.ok ? "is-ok" : "is-bad"}>{x.ok ? "✓" : "✗"} {x.text}</li>)}
                  </ul>
                )}
                <div className="wf-card__actions">
                  {data.canRun && <button type="button" className="btn-d btn-sm" onClick={() => runNow(w)} disabled={busy === `run:${w.id}` || active}>{active ? "Running…" : "Run now"}</button>}
                  {data.canRun && <button type="button" className="btn-q" onClick={() => preflight(w)} disabled={busy === `check:${w.id}`}>Check</button>}
                  <button type="button" className="btn-q" onClick={() => setHistory(w)}>Runs</button>
                  <span style={{ flex: 1 }} />
                  {data.canManage && <button type="button" className="btn-q" onClick={() => togglePause(w)}>{w.paused ? "Resume" : "Pause"}</button>}
                  {data.canManage && <button type="button" className="btn-q" onClick={() => setDialog(w)}>Edit</button>}
                  {data.canManage && <button type="button" className="btn-q" onClick={() => remove(w)} aria-label={`Delete ${w.name}`}><Icon name="trash" size={13} /></button>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="small muted wf-foot">
        Workflows run on Esvyra's server through official APIs and Esvyra's own features. Paired <Link to="/app/devices">devices</Link> don't take workflow steps yet.
        Model automations stay on <Link to="/app/creators">AI models</Link>.
      </p>

      {dialog && <WorkflowDialog workflow={dialog} data={data} workspaceId={workspace.id} onClose={() => setDialog(null)} onSaved={upsert} />}
      {history && <HistoryDialog workflow={history} workspaceId={workspace.id} canRun={data.canRun} onClose={() => { setHistory(null); load(); }} />}
    </>,
  );
}
