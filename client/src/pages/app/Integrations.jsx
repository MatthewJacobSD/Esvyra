import { useCallback, useEffect, useMemo, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import BrandIcon from "../../components/app/BrandIcon.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api } from "../../lib/api.js";
import { Link, navigate } from "../../lib/router.jsx";
import { useSession } from "../../lib/useSession.js";

const syncedFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const FILTERS = [
  { id: "all", label: "All" },
  { id: "connected", label: "Connected" },
  { id: "ready", label: "Ready to connect" },
  { id: "setup", label: "Needs setup" },
];

function stateOf(i) {
  if (i.connected) return "connected";
  return i.configured ? "ready" : "setup";
}

export default function Integrations() {
  const session = useSession();
  const { me, workspace, error: meError } = useWorkspace(Boolean(session));
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState("");

  const load = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/integrations`)
      .then(setData)
      .catch((err) => {
        toast.error("Couldn't load integrations", { body: err.message });
        setData({ integrations: [], canManage: false });
      });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  const list = data?.integrations ?? [];
  const counts = useMemo(() => {
    const c = { all: list.length, connected: 0, ready: 0, setup: 0 };
    for (const i of list) c[stateOf(i)] += 1;
    return c;
  }, [list]);
  const shown = list.filter((i) => filter === "all" || stateOf(i) === filter);
  const categories = [...new Set(shown.map((i) => i.category))];

  async function connect(i) {
    if (i.id === "google-drive") return navigate("/app/submissions");
    setBusy(i.id);
    try {
      const r = await api(`/workspaces/${workspace.id}/integrations/${i.id}/connect`, { method: "POST" });
      if (r.url) {
        window.location.assign(r.url);
        return;
      }
      toast.success(`${i.name} connected`, { body: i.account ? `Signed in as ${i.account}.` : "It's on for everyone in this workspace." });
      load();
    } catch (err) {
      toast.error(`${i.name} isn't connected`, { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function disconnect(i) {
    if (i.id === "google-drive") return navigate("/app/submissions");
    const ok = await confirmAction({ title: `Disconnect ${i.name}?`, body: "Esvyra stops using it for this workspace. You can connect it again at any time.", action: "Disconnect", danger: true });
    if (!ok) return;
    setBusy(i.id);
    try {
      await api(`/workspaces/${workspace.id}/integrations/${i.id}`, { method: "DELETE" });
      toast.info(`${i.name} disconnected`);
      load();
    } catch (err) {
      toast.error("Couldn't disconnect", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  async function syncSchedule() {
    setBusy("schedule-sync");
    try {
      const r = await api(`/workspaces/${workspace.id}/integrations/google-drive/sync-schedule`, { method: "POST" });
      toast.success("Schedule synced to Google Drive", { body: `${r.brands} ${r.brands === 1 ? "brand" : "brands"} written to the Post scheduler folder.` });
      load();
    } catch (err) {
      toast.error("Google Drive sync failed", { body: err.message });
    } finally {
      setBusy("");
    }
  }

  const shell = (children) => (
    <AppShell eyebrow={workspace?.name ?? "Integrations"} title="Integrations">
      {children}
    </AppShell>
  );
  if (meError) return shell(<p className="alert alert--error">{meError}</p>);
  if (!me || !data) return shell(<div className="integ-grid">{[0, 1, 2, 3, 4, 5].map((n) => <div key={n} className="box"><Skeleton h={36} w={36} /><Skeleton h={14} w="60%" style={{ marginTop: 16 }} /><Skeleton h={12} w="85%" style={{ marginTop: 10 }} /></div>)}</div>);

  return shell(
    <>
      <div className="stat-strip rise">
        <div><p className="label">Connected</p><strong>{counts.connected}</strong></div>
        <div><p className="label">Ready to connect</p><strong>{counts.ready}</strong></div>
        <div><p className="label">Need server keys</p><strong>{counts.setup}</strong></div>
      </div>

      <div className="toolbar rise" style={{ "--i": 1 }}>
        <div className="seg" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className={filter === f.id ? "is-active" : ""} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label} <span className="seg__count">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        {!data.canManage && <p className="small muted" style={{ margin: 0 }}>Only a CEO or Co-CEO can connect integrations.</p>}
      </div>

      {shown.length === 0 && <div className="box empty">Nothing here yet.</div>}

      {categories.map((cat) => (
        <section key={cat} className="integ-section">
          <h2 className="integ-section__title">{cat}</h2>
          <div className="integ-grid">
            {shown.filter((i) => i.category === cat).map((i, n) => {
              const s = stateOf(i);
              return (
                <article key={i.id} className={`integ integ--${s} rise`} style={{ "--i": n }}>
                  <div className="integ__top">
                    <span className="integ__logo"><BrandIcon id={i.id} size={22} title={i.name} /></span>
                    <span className={`tone ${s === "connected" ? "tone--live" : s === "ready" ? "tone--muted" : "tone--warning"}`}>
                      {s === "connected" ? "Connected" : s === "ready" ? "Disconnected" : "Needs setup"}
                    </span>
                  </div>
                  <h3 className="integ__name">{i.name}</h3>
                  <p className="integ__desc">{i.description}</p>
                  {i.connected && i.account && <p className="integ__account"><Icon name="profile" size={13} /> {i.account}</p>}
                  {i.accounts !== undefined && (
                    <p className="integ__account">
                      <Icon name="profile" size={13} /> {i.accounts} {i.accounts === 1 ? "account" : "accounts"} signed in · <Link to="/app/accounts">Manage accounts</Link>
                    </p>
                  )}
                  {i.id === "google-drive" && i.connected && (
                    <p className="integ__account">
                      <Icon name="calendar" size={13} />{" "}
                      {i.scheduleSync?.lastSyncedAt
                        ? <>Schedule synced {syncedFmt.format(new Date(i.scheduleSync.lastSyncedAt))}{i.scheduleSync.folderUrl && <> · <a href={i.scheduleSync.folderUrl} target="_blank" rel="noreferrer">Open folder</a></>}</>
                        : "Post schedule syncs here after every change"}
                    </p>
                  )}

                  {s === "setup" && data.canManage && (
                    <div className="integ__setup">
                      <button type="button" className="linkish small" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? "" : i.id)}>
                        {open === i.id ? "Hide" : "What's missing?"}
                      </button>
                      {open === i.id && (
                        <div className="integ__env">
                          <p className="small muted">Add these to the API server's environment (Render › Esvyra › Environment), then redeploy:</p>
                          <ul>{i.missing.map((k) => <li key={k}><code>{k}</code></li>)}</ul>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="integ__foot">
                    {i.id === "google-drive" && i.connected && (
                      <button type="button" className="btn-q btn-sm" onClick={syncSchedule} disabled={busy === "schedule-sync"}>
                        {busy === "schedule-sync" ? "Syncing…" : "Sync schedule"}
                      </button>
                    )}
                    {i.id === "google-drive" ? (
                      <Link to="/app/submissions" className="btn-g btn-sm">{i.connected ? "Manage in Uploads" : "Set up in Uploads"}</Link>
                    ) : (
                      <button
                        type="button"
                        className={`switch${i.connected ? " is-on" : ""}`}
                        role="switch"
                        aria-checked={i.connected}
                        aria-label={`${i.name} connection`}
                        title={!i.configured ? "Add the server keys first" : !data.canManage ? "Only a CEO or Co-CEO can change this" : undefined}
                        disabled={!data.canManage || busy === i.id}
                        onClick={() => (i.connected ? disconnect(i) : connect(i))}
                      >
                        <span />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </>,
  );
}
