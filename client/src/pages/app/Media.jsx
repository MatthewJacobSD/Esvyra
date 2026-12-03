import { useCallback, useEffect, useRef, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import { Skeleton } from "../../components/brand/Loader.jsx";
import { toast } from "../../components/feedback/toast.js";
import MediaAttach from "../../components/MediaAttach.jsx";
import { BUCKETS, formatBytes, friendlyStorageError, kindOf, listAttachments, removeObject } from "../../lib/storage.js";
import { useSession } from "../../lib/useSession.js";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "image", label: "Images" },
  { id: "video", label: "Videos" },
];

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" }) : "";
}

function Lightbox({ item, count, onClose, onStep }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowLeft") onStep(-1);
      if (e.key === "ArrowRight") onStep(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStep]);

  return (
    <dialog ref={ref} className="lightbox" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()} aria-label={item.name}>
      <div className="lightbox__frame">
        {kindOf(item.type) === "video" ? (
          <video key={item.path} src={item.url} controls autoPlay playsInline />
        ) : (
          <img key={item.path} src={item.url} alt={item.name} />
        )}
      </div>
      <div className="lightbox__bar">
        <span className="lightbox__name">{item.name}</span>
        <span className="lightbox__size">{formatBytes(item.size)}</span>
        <span className="lightbox__nav">
          {count > 1 && (
            <>
              <button type="button" className="lightbox__btn" onClick={() => onStep(-1)} aria-label="Previous">←</button>
              <button type="button" className="lightbox__btn" onClick={() => onStep(1)} aria-label="Next">→</button>
            </>
          )}
          <a className="lightbox__btn" href={item.url} target="_blank" rel="noreferrer">Open original</a>
          <button type="button" className="lightbox__btn" onClick={() => ref.current.close()}>Close</button>
        </span>
      </div>
    </dialog>
  );
}

export default function Media() {
  const session = useSession();
  const userId = session?.user?.id;
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(-1);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setItems(await listAttachments(userId));
      setError("");
    } catch (err) {
      setError(friendlyStorageError(err));
      setItems((v) => v ?? []);
    }
  }, [userId]);
  useEffect(() => {
    load();
  }, [load]);

  const all = items ?? [];
  const shown = all.filter((it) => filter === "all" || kindOf(it.type) === filter);
  const count = (k) => (k === "all" ? all.length : all.filter((i) => kindOf(i.type) === k).length);
  const used = all.reduce((sum, i) => sum + (i.size || 0), 0);

  async function remove(item) {
    if (!window.confirm(`Delete ${item.name}? This can't be undone.`)) return;
    setItems((list) => list.filter((i) => i.path !== item.path));
    try {
      await removeObject(BUCKETS.attachments, item.path);
      toast.success("Deleted", { body: item.name });
    } catch (err) {
      toast.error("Couldn't delete that file", { body: friendlyStorageError(err) });
      load();
    }
  }

  const step = useCallback((d) => setOpen((i) => (i + d + shown.length) % shown.length), [shown.length]);

  return (
    <AppShell eyebrow="Library" title="Media">
      <section className="box rise">
        <div className="media-head">
          <div>
            <h2 className="box__title">Attach images and videos</h2>
            <p className="box__sub">Creative, screenshots and clips for campaigns and reports. Only you can see your files.</p>
          </div>
          <p className="media-usage">
            <strong>{formatBytes(used)}</strong> in {all.length} {all.length === 1 ? "file" : "files"}
          </p>
        </div>
        {userId && <MediaAttach userId={userId} onUploaded={load} />}
      </section>

      <section className="box rise" style={{ "--i": 1 }}>
        <div className="media-head">
          <h2 className="box__title">Your uploads</h2>
          <div className="toggle" role="group" aria-label="Filter uploads">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} className={filter === f.id ? "is-active" : ""} onClick={() => setFilter(f.id)}>
                {f.label} <span className="media-count">{count(f.id)}</span>
              </button>
            ))}
          </div>
        </div>

        {error && <p className="alert alert--error">{error}</p>}
        {items === null && (
          <div className="media-grid">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} h={150} />)}
          </div>
        )}
        {items && shown.length === 0 && !error && (
          <div className="media-empty">
            <svg viewBox="0 0 120 80" width="120" height="80" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="10" y="10" width="100" height="60" rx="8" />
              <circle cx="80" cy="30" r="7" />
              <path d="M10 60 L40 34 L62 52 L74 44 L110 66" />
            </svg>
            <p>{filter === "all" ? "Nothing here yet. Drop your first image or video above." : `No ${filter}s yet.`}</p>
          </div>
        )}
        {shown.length > 0 && (
          <ul className="media-grid">
            {shown.map((it, i) => (
              <li key={it.path} className="media-tile">
                <button type="button" className="media-tile__open" onClick={() => setOpen(i)} aria-label={`Open ${it.name}`}>
                  {kindOf(it.type) === "video" ? (
                    <>
                      <video src={`${it.url}#t=0.1`} muted preload="metadata" playsInline />
                      <span className="media-tile__play" aria-hidden="true" />
                    </>
                  ) : (
                    <img src={it.url} alt="" loading="lazy" />
                  )}
                </button>
                <div className="media-tile__meta">
                  <span className="media-tile__name" title={it.name}>{it.name}</span>
                  <span className="media-tile__info">{formatBytes(it.size)} · {formatDate(it.createdAt)}</span>
                </div>
                <button type="button" className="media-tile__delete" onClick={() => remove(it)} aria-label={`Delete ${it.name}`} title="Delete">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open >= 0 && shown[open] && <Lightbox item={shown[open]} count={shown.length} onClose={() => setOpen(-1)} onStep={step} />}
    </AppShell>
  );
}
