import { useEffect, useRef, useState } from "react";
import { loadImage, renderCrop } from "../lib/image.js";
import "./media.css";

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Crop dialog: drag to reposition, slider / wheel / +- keys to zoom.
 * `aspect` is width / height (1 for avatars, 3.5 for banners).
 * Calls onConfirm(blob) with the cropped image at outputWidth pixels wide.
 */
export default function ImageCropper({ file, aspect = 1, shape = "rect", outputWidth = 512, title, busy, progress, error, onCancel, onConfirm }) {
  const dialogRef = useRef(null);
  const stageRef = useRef(null);
  const drag = useRef(null);
  const [img, setImg] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [src, setSrc] = useState("");

  // Object URL lives exactly as long as this effect (safe under StrictMode re-runs).
  useEffect(() => {
    const url = URL.createObjectURL(file);
    let alive = true;
    setSrc(url);
    loadImage(url).then((i) => alive && setImg(i), (e) => alive && setLoadError(e.message));
    return () => {
      alive = false;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      setStage({ w, h: w / aspect });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect]);

  // Scale at zoom 1: the image just covers the frame.
  const base = img && stage.w ? Math.max(stage.w / img.naturalWidth, stage.h / img.naturalHeight) : 1;
  const scale = base * zoom;
  const dispW = img ? img.naturalWidth * scale : 0;
  const dispH = img ? img.naturalHeight * scale : 0;
  const maxX = Math.max(0, (dispW - stage.w) / 2);
  const maxY = Math.max(0, (dispH - stage.h) / 2);
  const ox = clamp(offset.x, -maxX, maxX);
  const oy = clamp(offset.y, -maxY, maxY);

  function onPointerDown(e) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX - ox, y: e.clientY - oy };
  }
  function onPointerMove(e) {
    if (!drag.current) return;
    setOffset({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y });
  }
  function onPointerUp() {
    drag.current = null;
  }
  function onWheel(e) {
    setZoom((z) => clamp(z - e.deltaY * 0.0015, 1, 4));
  }
  function onKeyDown(e) {
    const step = e.shiftKey ? 30 : 10;
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      setOffset({ x: ox + moves[e.key][0], y: oy + moves[e.key][1] });
    } else if (e.key === "+" || e.key === "=") setZoom((z) => clamp(z + 0.1, 1, 4));
    else if (e.key === "-") setZoom((z) => clamp(z - 0.1, 1, 4));
  }

  async function confirm() {
    if (!img) return;
    // Frame position in the image's own pixels.
    const left = (stage.w - dispW) / 2 + ox;
    const top = (stage.h - dispH) / 2 + oy;
    const crop = { sx: -left / scale, sy: -top / scale, sw: stage.w / scale, sh: stage.h / scale };
    const outW = Math.min(outputWidth, Math.round(crop.sw));
    const blob = await renderCrop(img, crop, outW, Math.round(outW / aspect));
    onConfirm(blob);
  }

  return (
    <dialog ref={dialogRef} className="cropper" onCancel={(e) => (busy ? e.preventDefault() : onCancel())} aria-labelledby="cropper-title">
      <div className="cropper__head">
        <h2 id="cropper-title" className="cropper__title">{title}</h2>
        <p className="cropper__hint">Drag to reposition. Scroll or use the slider to zoom.</p>
      </div>

      <div
        ref={stageRef}
        className={`cropper__stage cropper__stage--${shape}`}
        style={{ aspectRatio: aspect }}
        tabIndex={0}
        role="application"
        aria-label="Image position. Use arrow keys to move and plus or minus to zoom."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
      >
        {img && (
          <img
            src={src}
            alt=""
            draggable="false"
            style={{ width: dispW, height: dispH, transform: `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))` }}
          />
        )}
        {!img && !loadError && <span className="cropper__loading">Loading image…</span>}
        {shape === "circle" && <span className="cropper__ring" aria-hidden="true" />}
        <span className="cropper__grid" aria-hidden="true" />
      </div>

      <label className="cropper__zoom">
        <span className="mono">Zoom</span>
        <input type="range" min="1" max="4" step="0.01" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
      </label>

      <div aria-live="polite">
        {(loadError || error) && <p className="alert alert--error">{loadError || error}</p>}
        {busy && (
          <div className="upbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((progress ?? 0) * 100)}>
            <span style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
          </div>
        )}
      </div>

      <div className="cropper__actions">
        <button type="button" className="btn-g" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="btn-d" onClick={confirm} disabled={!img || busy}>
          {busy ? "Uploading…" : "Save"}
        </button>
      </div>
    </dialog>
  );
}
