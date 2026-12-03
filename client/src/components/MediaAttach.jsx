import { useEffect, useRef, useState } from "react";
import { BUCKETS, checkFile, formatBytes, friendlyStorageError, kindOf, objectPath, uploadWithProgress } from "../lib/storage.js";
import "./media.css";

function UploadIcon() {
  return (
    <svg viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 34h-2a8 8 0 0 1-1-15.9A12 12 0 0 1 34 15a9.5 9.5 0 0 1 2 18.8" />
      <path d="M24 40V22M17 29l7-7 7 7" />
    </svg>
  );
}

let nextId = 0;

/**
 * Drop zone for images and videos: click, drag and drop, or paste.
 * Shows a preview and progress for each file and uploads to the private
 * attachments bucket. Calls onUploaded(item) after each successful upload.
 */
export default function MediaAttach({ userId, onUploaded, multiple = true }) {
  const input = useRef(null);
  const [items, setItems] = useState([]);
  const [over, setOver] = useState(false);
  const [rejects, setRejects] = useState([]);

  // Free preview URLs when items leave.
  const previews = useRef(new Map());
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const update = (id, patch) => setItems((list) => list.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  async function start(item) {
    const controller = new AbortController();
    update(item.id, { status: "uploading", progress: 0, error: "", controller });
    try {
      const path = objectPath(userId, item.file.name);
      await uploadWithProgress({
        bucket: BUCKETS.attachments,
        path,
        file: item.file,
        signal: controller.signal,
        onProgress: (p) => update(item.id, { progress: p }),
      });
      update(item.id, { status: "done", progress: 1 });
      onUploaded?.({ path, name: item.file.name, type: item.file.type, size: item.file.size });
      // Let the "done" state show briefly, then clear the row.
      setTimeout(() => dismiss(item.id), 1600);
    } catch (err) {
      if (err.cancelled) return dismiss(item.id);
      update(item.id, { status: "error", error: friendlyStorageError(err) });
    }
  }

  function dismiss(id) {
    const url = previews.current.get(id);
    if (url) URL.revokeObjectURL(url);
    previews.current.delete(id);
    setItems((list) => list.filter((it) => it.id !== id));
  }

  function add(fileList) {
    const files = [...(fileList ?? [])].slice(0, multiple ? 20 : 1);
    if (!files.length) return;
    const bad = [];
    const good = [];
    for (const file of files) {
      const problem = checkFile(file);
      if (problem) bad.push(problem);
      else {
        const id = ++nextId;
        const preview = URL.createObjectURL(file);
        previews.current.set(id, preview);
        good.push({ id, file, preview, kind: kindOf(file.type), status: "queued", progress: 0 });
      }
    }
    setRejects(bad);
    setItems((list) => [...good, ...list]);
    good.forEach(start);
  }

  // Paste images from the clipboard anywhere on the page.
  useEffect(() => {
    const onPaste = (e) => {
      if (e.target.closest?.("input, textarea, [contenteditable]")) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) add(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  return (
    <div className="attach">
      <div
        className={`attach__zone${over ? " is-over" : ""}`}
        role="button"
        tabIndex={0}
        aria-describedby="attach-hint"
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), input.current?.click())}
        onDragEnter={(e) => (e.preventDefault(), setOver(true))}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
      >
        <UploadIcon />
        <p className="attach__title">
          <strong>Drop images or videos here</strong>, or <span className="attach__browse">browse</span>
        </p>
        <p id="attach-hint" className="muted attach__hint">
          JPG, PNG, WebP, GIF or AVIF up to 10 MB · MP4, WebM or MOV up to 50 MB · paste works too
        </p>
        <input
          ref={input}
          type="file"
          accept="image/*,video/mp4,video/webm,video/quicktime"
          multiple={multiple}
          hidden
          onChange={(e) => (add(e.target.files), (e.target.value = ""))}
        />
      </div>

      <div aria-live="polite">
        {rejects.map((r) => (
          <p key={r} className="alert alert--error">{r}</p>
        ))}
      </div>

      {items.length > 0 && (
        <ul className="attach__queue">
          {items.map((it) => (
            <li key={it.id} className={`attach__row is-${it.status}`}>
              <span className="attach__thumb">
                {it.kind === "image" ? <img src={it.preview} alt="" /> : <video src={it.preview} muted preload="metadata" />}
                {it.kind === "video" && <span className="attach__badge mono">Video</span>}
              </span>
              <span className="attach__meta">
                <span className="attach__name">{it.file.name}</span>
                <span className="muted mono attach__size">
                  {formatBytes(it.file.size)}
                  {it.status === "uploading" && ` · ${Math.round(it.progress * 100)}%`}
                  {it.status === "done" && " · Uploaded"}
                </span>
                {it.status === "error" ? (
                  <span className="attach__error">{it.error}</span>
                ) : (
                  <span className="upbar" aria-hidden="true">
                    <span style={{ width: `${Math.round(it.progress * 100)}%` }} />
                  </span>
                )}
              </span>
              {it.status === "uploading" && (
                <button type="button" className="btn-g btn-sm" onClick={() => it.controller?.abort()}>Cancel</button>
              )}
              {it.status === "error" && (
                <span className="attach__actions">
                  <button type="button" className="btn-g btn-sm" onClick={() => start(it)}>Retry</button>
                  <button type="button" className="btn-g btn-sm" onClick={() => dismiss(it.id)}>Dismiss</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
