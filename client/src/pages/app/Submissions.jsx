import { useCallback, useEffect, useRef, useState } from "react";
import { can, roleName, uploadNeedsReview } from "@esvyra/shared/roles";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { confirmAction } from "../../components/feedback/confirm.jsx";
import { toast } from "../../components/feedback/toast.js";
import { api, upload } from "../../lib/api.js";
import { connectRealtime } from "../../lib/realtime.js";
import { useSession } from "../../lib/useSession.js";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/avif,video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-msvideo,video/mpeg,video/3gpp";
const STATUS = {
  PENDING: { label: "Pending review", tone: "warn" },
  APPROVED: { label: "In Drive", tone: "ok" },
  REJECTED: { label: "Sent back", tone: "bad" },
};

const fmtSize = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const fmtWhen = (v) => new Date(v).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Tells the sidebar to refresh its pending count.
const announce = () => window.dispatchEvent(new Event("esvyra:submissions"));

function DriveBar({ workspaceId, drive, onChange }) {
  const [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    try {
      const res = await api(`/workspaces/${workspaceId}/drive/connect`, { method: "POST" });
      if (res.url) return window.location.assign(res.url);
      toast.success("Mock Drive connected", { body: "Uploads are open. Files are kept on the server until Google Drive is set up." });
      setBusy(false);
      onChange();
    } catch (err) {
      toast.error("Couldn't start the Google connection", { body: err.message });
      setBusy(false);
    }
  }
  async function disconnect() {
    const sure = await confirmAction({
      title: "Disconnect Google Drive?",
      body: "Uploads stop until Drive is connected again. Files already in Drive stay where they are.",
      action: "Disconnect",
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    try {
      await api(`/workspaces/${workspaceId}/drive`, { method: "DELETE" });
      toast.info("Google Drive disconnected");
      onChange();
    } catch (err) {
      toast.error("Couldn't disconnect", { body: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (!drive) return <div className="drivebar"><Skeleton h={14} w="40%" /></div>;

  if (!drive.connected) {
    return (
      <div className="drivebar drivebar--off">
        <Icon name="drive" />
        <div className="drivebar__text">
          <strong>Google Drive isn't connected</strong>
          <span>
            {!drive.configured
              ? "The server is missing its Google settings. Add them on Render, then connect."
              : drive.canManage && drive.mockMode
                ? "Google isn't set up on the server yet. You can try uploads and review with a mock Drive that keeps files on the server; they may be wiped when the server redeploys."
                : drive.canManage
                ? "Connect the Google account that should receive the team's photos and videos. Esvyra creates one folder there and can't see anything else in that Drive."
                : "Uploads open once your CEO or Co-CEO connects the team's Google Drive."}
          </span>
        </div>
        {drive.canManage && drive.configured && (
          <button type="button" className="btn-d" onClick={connect} disabled={busy}>
            {drive.mockMode ? (busy ? "Connecting…" : "Use mock Drive") : busy ? "Opening Google…" : "Connect Google Drive"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="drivebar">
      <Icon name="drive" />
      <div className="drivebar__text">
        <strong>{drive.mock ? "Mock Drive connected" : "Google Drive connected"}</strong>
        <span>
          {drive.mock ? (
            "Google isn't set up yet, so approved files go to a team folder on the Esvyra server instead. They may be wiped when the server redeploys."
          ) : drive.canManage ? (
            <>Approved files go to <a href={drive.folderUrl} target="_blank" rel="noreferrer">the team folder</a> in {drive.googleEmail}. Files waiting for review sit in <a href={drive.pendingFolderUrl} target="_blank" rel="noreferrer">Pending review</a>.</>
          ) : (
            "Approved uploads are saved to the team's Google Drive folder."
          )}
        </span>
      </div>
      {drive.canManage && (
        <div className="drivebar__actions">
          <button type="button" className="btn-q" onClick={connect} disabled={busy}>Reconnect</button>
          <button type="button" className="btn-q" onClick={disconnect} disabled={busy}>Disconnect</button>
        </div>
      )}
    </div>
  );
}

function Uploader({ workspaceId, role, maxMb, onUploaded }) {
  const input = useRef(null);
  const [queue, setQueue] = useState([]);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const review = uploadNeedsReview(role);

  function addFiles(list) {
    const files = [...list].filter((f) => /^(image|video)\//.test(f.type));
    if (files.length < list.length) toast.error("Some files were skipped", { body: "Only photos and videos can be uploaded." });
    const tooBig = files.filter((f) => f.size > maxMb * 1024 * 1024);
    if (tooBig.length) toast.error(`Files can be up to ${maxMb} MB`, { body: tooBig.map((f) => f.name).join(", ") });
    const ok = files.filter((f) => f.size <= maxMb * 1024 * 1024);
    if (ok.length) setQueue((q) => [...q, ...ok.map((file) => ({ id: crypto.randomUUID(), file, progress: 0, state: "ready" }))]);
  }

  const patch = (id, p) => setQueue((q) => q.map((x) => (x.id === id ? { ...x, ...p } : x)));

  async function send() {
    const ready = queue.filter((x) => x.state === "ready" || x.state === "error");
    let done = 0;
    for (const item of ready) {
      const fd = new FormData();
      const base = item.file.name.replace(/\.[^.]+$/, "");
      const t = title.trim();
      fd.append("title", ready.length === 1 && t ? t : t ? `${t} · ${base}` : base);
      if (note.trim()) fd.append("note", note.trim());
      fd.append("file", item.file);
      const job = upload(`/workspaces/${workspaceId}/submissions`, fd, (p) => patch(item.id, { progress: p }));
      patch(item.id, { state: "uploading", abort: job.abort, error: "" });
      try {
        await job.promise;
        done += 1;
        patch(item.id, { state: "done", progress: 1 });
      } catch (err) {
        patch(item.id, { state: err.aborted ? "cancelled" : "error", error: err.aborted ? "" : err.message });
      }
    }
    setQueue((q) => q.filter((x) => x.state !== "done" && x.state !== "cancelled"));
    if (done) {
      toast.success(done === 1 ? "Uploaded" : `${done} files uploaded`, {
        body: review ? "A Mentor or above will review it before it goes to Drive." : "Saved straight to Drive.",
      });
      setTitle("");
      setNote("");
      onUploaded();
      announce();
    }
  }

  const busy = queue.some((x) => x.state === "uploading");

  return (
    <section className="box">
      <div className="box__head">
        <div>
          <h2 className="box__title">Upload work</h2>
          <p className="box__sub">
            {review
              ? "Photos and videos you upload wait for a Mentor, Manager or CEO to approve them into the team Drive."
              : `As ${roleName(role)}, your uploads skip review and go straight to Drive.`}
          </p>
        </div>
      </div>
      <div
        className={`drop${over ? " is-over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}
      >
        <Icon name="upload" size={22} />
        <p><strong>Drop photos or videos here</strong> or <button type="button" className="linkish" onClick={() => input.current?.click()}>choose files</button></p>
        <span className="mono-id">JPG, PNG, WebP, HEIC, MP4, MOV, WebM · up to {maxMb} MB each</span>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      </div>

      {queue.length > 0 && (
        <>
          <ul className="queue">
            {queue.map((x) => (
              <li key={x.id} className={`queue__item is-${x.state}`}>
                <Icon name={x.file.type.startsWith("video/") ? "video" : "photo"} />
                <span className="queue__name">{x.file.name}<small>{fmtSize(x.file.size)}{x.error ? ` · ${x.error}` : ""}</small></span>
                <span className="queue__bar" aria-hidden="true"><span style={{ transform: `scaleX(${x.progress})` }} /></span>
                {x.state === "uploading" ? (
                  <button type="button" className="btn-q" onClick={() => x.abort?.()}>Stop</button>
                ) : (
                  <button type="button" className="icon-btn icon-btn--sm" aria-label={`Remove ${x.file.name}`} onClick={() => setQueue((q) => q.filter((y) => y.id !== x.id))}>
                    <Icon name="close" size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="upload-meta">
            <label>
              <span className="label">Title</span>
              <input className="input" maxLength={120} placeholder={queue.length > 1 ? "Optional prefix, e.g. Spring shoot" : "e.g. Product shoot, take 3"} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>
              <span className="label">Note for the reviewer</span>
              <input className="input" maxLength={1000} placeholder="Optional" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button type="button" className="btn-d" onClick={send} disabled={busy}>
              {busy ? "Uploading…" : `Upload ${queue.length} ${queue.length === 1 ? "file" : "files"}`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Thumb({ workspaceId, s }) {
  const [url, setUrl] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    if (s.status === "REJECTED") return;
    const el = ref.current;
    if (!el) return;
    // Only fetch a preview link once the card scrolls into view.
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      api(`/workspaces/${workspaceId}/submissions/${s.id}/preview`).then((r) => setUrl(r.url)).catch(() => {});
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [workspaceId, s.id, s.status]);

  const base = (import.meta.env.VITE_API_ORIGIN ?? "").replace(/\/$/, "");
  return (
    <div className="thumb" ref={ref}>
      {url && s.kind === "PHOTO" && (
        <>
          <img className="thumb__bg" src={base + url} alt="" aria-hidden="true" />
          <img className="thumb__media" src={base + url} alt="" loading="lazy" />
        </>
      )}
      {url && s.kind === "VIDEO" && <video className="thumb__media" src={base + url} preload="metadata" muted controls />}
      {!url && <Icon name={s.kind === "VIDEO" ? "video" : "photo"} size={26} />}
    </div>
  );
}

// Adds an approved upload to a brand's post queue. The brand's linked account
// is shown so it's clear which Instagram account it will post as.
function QueueForm({ workspaceId, s, targets, onDone, onCancel }) {
  const queued = new Set((s.queuedIn ?? []).map((q) => q.brandId));
  const open = targets.filter((t) => !queued.has(t.id));
  const [brandId, setBrandId] = useState(open[0]?.id ?? "");
  const [caption, setCaption] = useState(s.note || s.title || "");
  const [busy, setBusy] = useState(false);
  if (!open.length) {
    return <p className="sub__queue muted">Already in every brand's queue.</p>;
  }
  const brand = open.find((t) => t.id === brandId);
  async function add() {
    setBusy(true);
    try {
      const r = await api(`/workspaces/${workspaceId}/scheduler/brands/${brandId}/queue-uploads`, {
        method: "POST",
        body: { submissionIds: [s.id], caption },
      });
      if (r.added) toast.success(`Added to ${brand.name}'s queue`, { body: "Schedule it from the Post scheduler." });
      else toast.info("Not added", { body: r.skipped[0]?.reason });
      onDone();
    } catch (err) {
      toast.error("Couldn't add it", { body: err.message });
      setBusy(false);
    }
  }
  return (
    <div className="sub__queue">
      <label>
        <span className="label">Brand</span>
        <select className="input" value={brandId} onChange={(e) => setBrandId(e.target.value)}>
          {open.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}{t.account ? ` · @${t.account.username}` : ""}{t.paused ? " (paused)" : ""}
            </option>
          ))}
        </select>
      </label>
      {brand && (
        <p className="muted sub__hint">
          {brand.account
            ? `Posts as @${brand.account.username}${brand.account.status !== "CONNECTED" ? ` (sign-in ${brand.account.status.toLowerCase()})` : ""}.`
            : `No Instagram account linked; posts go through ${brand.publisher === "METRICOOL" ? "Metricool" : brand.publisher === "DRY_RUN" ? "the dry run" : "the brand's Page"}.`}
        </p>
      )}
      <label>
        <span className="label">Caption</span>
        <textarea className="input" rows={3} maxLength={2200} value={caption} onChange={(e) => setCaption(e.target.value)} />
      </label>
      <div className="sub__actions">
        <button type="button" className="btn-d btn-sm" disabled={busy || !caption.trim()} onClick={add}>{busy ? "Adding…" : "Add to queue"}</button>
        <button type="button" className="btn-g btn-sm" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function SubmissionCard({ workspaceId, s, role, targets, onChanged }) {
  const [queueing, setQueueing] = useState(false);
  const [busy, setBusy] = useState(false);
  const reviewer = can(role, "submissions.review") && !s.mine && s.status === "PENDING";
  const removable = (s.mine && s.status === "PENDING") || can(role, "submissions.deleteAny");
  const queueable = s.status === "APPROVED" && can(role, "scheduler.publish") && targets.length > 0;

  async function review(decision) {
    let note;
    if (decision === "reject") {
      note = await confirmAction({
        title: `Send back “${s.title}”?`,
        body: "The file is removed from Drive. Tell the uploader what to change.",
        action: "Send back",
        danger: true,
        input: { label: "Reason", placeholder: "e.g. Out of focus, please reshoot" },
      });
      if (!note) return;
    }
    setBusy(true);
    try {
      await api(`/workspaces/${workspaceId}/submissions/${s.id}/review`, { method: "POST", body: { decision, note } });
      toast.success(decision === "approve" ? "Approved into Drive" : "Sent back", { body: s.title });
      onChanged();
      announce();
    } catch (err) {
      toast.error("Review not saved", { body: err.message });
      setBusy(false);
    }
  }

  async function remove() {
    const own = s.mine && s.status === "PENDING";
    const sure = await confirmAction({
      title: own ? "Withdraw this upload?" : `Remove “${s.title}”?`,
      body: own ? "It's taken out of the review queue and deleted from Drive." : "The file moves to the Drive trash, where it can be restored for 30 days.",
      action: own ? "Withdraw" : "Remove",
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    try {
      await api(`/workspaces/${workspaceId}/submissions/${s.id}`, { method: "DELETE" });
      toast.info(own ? "Upload withdrawn" : "Upload removed");
      onChanged();
      announce();
    } catch (err) {
      toast.error("Couldn't remove it", { body: err.message });
      setBusy(false);
    }
  }

  const st = STATUS[s.status];
  return (
    <article className="sub">
      <Thumb workspaceId={workspaceId} s={s} />
      <div className="sub__body">
        <div className="sub__top">
          <span className={`tone tone--${st.tone}`}>{st.label}</span>
          <span className="mono-id">{s.kind === "VIDEO" ? "Video" : "Photo"} · {fmtSize(s.sizeBytes)}</span>
        </div>
        <h3 className="sub__title" title={s.fileName}>{s.title}</h3>
        <p className="sub__meta">
          {s.mine ? "You" : s.submittedBy?.name ?? "Removed user"} · {fmtWhen(s.createdAt)}
        </p>
        {s.note && <p className="sub__note">“{s.note}”</p>}
        {s.status !== "PENDING" && s.reviewedBy && s.reviewNote !== "Uploaded by a reviewer" && (
          <p className={`sub__review${s.status === "REJECTED" ? " is-bad" : ""}`}>
            {s.status === "APPROVED" ? "Approved" : "Sent back"} by {s.reviewedBy.name}
            {s.reviewNote ? `: ${s.reviewNote}` : ""}
          </p>
        )}
        {s.queuedIn?.length > 0 && (
          <p className="sub__meta">In the post queue for {s.queuedIn.map((q) => q.brandName).join(", ")}</p>
        )}
        {queueing && (
          <QueueForm workspaceId={workspaceId} s={s} targets={targets} onCancel={() => setQueueing(false)} onDone={() => { setQueueing(false); onChanged(); }} />
        )}
        {(reviewer || removable || queueable) && !queueing && (
          <div className="sub__actions">
            {queueable && (
              <button type="button" className="btn-g btn-sm" disabled={busy} onClick={() => setQueueing(true)}>Add to post queue</button>
            )}
            {reviewer && (
              <>
                <button type="button" className="btn-d btn-sm" disabled={busy} onClick={() => review("approve")}>Approve</button>
                <button type="button" className="btn-g btn-sm" disabled={busy} onClick={() => review("reject")}>Send back</button>
              </>
            )}
            {removable && (
              <button type="button" className="btn-q" disabled={busy} onClick={remove}>{s.mine && s.status === "PENDING" ? "Withdraw" : "Remove"}</button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default function Submissions() {
  const session = useSession();
  const { me: account, workspace, error: meError } = useWorkspace(Boolean(session));
  const role = workspace?.role;
  const reviewer = role && can(role, "submissions.viewAll");
  const [filter, setFilter] = useState(reviewer ? "PENDING" : "ALL");
  const [mine, setMine] = useState(false);
  const [data, setData] = useState(null);
  const [drive, setDrive] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => setFilter(reviewer ? "PENDING" : "ALL"), [reviewer]);

  // Coming back from Google's consent screen.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const d = q.get("drive");
    if (!d) return;
    if (d === "connected") toast.success("Google Drive connected", { body: "Uploads are open for the team." });
    else if (d === "cancelled") toast.info("Drive connection cancelled");
    else toast.error("Drive not connected", { body: q.get("message") ?? "Please try again." });
    window.history.replaceState({}, "", "/app/submissions");
  }, []);

  const loadDrive = useCallback(() => {
    if (!workspace) return;
    api(`/workspaces/${workspace.id}/drive`).then(setDrive).catch((err) => { setError(err.message); setDrive({ connected: false, configured: false, canManage: false }); });
  }, [workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(() => {
    if (!workspace) return;
    const q = new URLSearchParams();
    if (filter !== "ALL") q.set("status", filter);
    if (mine) q.set("mine", "1");
    api(`/workspaces/${workspace.id}/submissions?${q}`).then(setData).catch((err) => { setError(err.message); setData({ submissions: [], counts: {}, maxMb: 500 }); });
  }, [workspace?.id, filter, mine]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(loadDrive, [loadDrive]);
  useEffect(load, [load]);
  useEffect(() => {
    return connectRealtime((msg) => {
      if (msg.type === "submission.created" || msg.type === "submission.reviewed") load();
    });
  }, [load]);

  if (meError) {
    return (
      <AppShell eyebrow="Uploads" title="Uploads">
        <p className="alert alert--error">{meError}</p>
      </AppShell>
    );
  }
  if (!account) {
    return (
      <AppShell eyebrow="Uploads" title="Uploads">
        <div className="box"><Skeleton h={16} w="60%" /><Skeleton h={16} w="45%" style={{ marginTop: 14 }} /></div>
      </AppShell>
    );
  }
  if (!workspace) {
    return (
      <AppShell eyebrow="Uploads" title="Uploads">
        <div className="box"><p className="muted">Create a workspace first.</p></div>
      </AppShell>
    );
  }

  const counts = data?.counts ?? {};
  const tabs = [
    ["PENDING", reviewer ? "Review queue" : "Pending"],
    ["APPROVED", "In Drive"],
    ["REJECTED", "Sent back"],
    ["ALL", "All"],
  ];

  return (
    <AppShell eyebrow={workspace?.name ?? "Uploads"} title="Uploads">
      {error && <p className="alert alert--error">{error}</p>}
      {workspace && <DriveBar workspaceId={workspace.id} drive={drive} onChange={loadDrive} />}
      {workspace && drive?.connected && <Uploader workspaceId={workspace.id} role={role} maxMb={data?.maxMb ?? 500} onUploaded={load} />}

      <section className="box box--flush">
        <div className="box__bar">
          <div className="seg" role="tablist" aria-label="Filter uploads">
            {tabs.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={filter === id} className={filter === id ? "is-active" : ""} onClick={() => setFilter(id)}>
                {label}
                {id !== "ALL" && <span className="seg__count">{counts[id] ?? 0}</span>}
              </button>
            ))}
          </div>
          {reviewer && (
            <label className="check">
              <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only mine
            </label>
          )}
        </div>
        {!data ? (
          <div className="sub-grid pad">{[0, 1, 2].map((i) => <Skeleton key={i} h={220} />)}</div>
        ) : data.submissions.length === 0 ? (
          <p className="empty">
            {filter === "PENDING" && reviewer ? "Nothing waiting for review." : "No uploads here yet."}
          </p>
        ) : (
          <div className="sub-grid pad">
            {data.submissions.map((s) => (
              <SubmissionCard key={s.id} workspaceId={workspace.id} s={s} role={role} targets={data.queueTargets ?? []} onChanged={load} />
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
