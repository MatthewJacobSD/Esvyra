import { useEffect, useRef, useState } from "react";
import { loadImage, renderFrame } from "../lib/image.js";
import "./media.css";

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Crop dialog: drag to reposition, slider / wheel / +- keys to zoom.
 * Any image size works: zoom goes from "fit" (the whole image shows, with a
 * blurred copy behind it) up to 4x "fill". `aspect` is width / height.
 * Calls onConfirm(blob) with the framed image at outputWidth pixels wide.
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

  // Scale at zoom 1: the image just covers the frame. minZoom: it just fits inside.
  const base = img && stage.w ? Math.max(stage.w / img.naturalWidth, stage.h / img.naturalHeight) : 1;
  const fit = img && stage.w ? Math.min(stage.w / img.naturalWidth, stage.h / img.naturalHeight) : 1;
  const minZoom = Math.min(1, fit / base);
  const scale = base * zoom;
  const dispW = img ? img.naturalWidth * scale : 0;
  const dispH = img ? img.naturalHeight * scale : 0;
  const maxX = Math.abs(dispW - stage.w) / 2;
  const maxY = Math.abs(dispH - stage.h) / 2;
  const setZ = (fn) => setZoom((z) => clamp(typeof fn === "function" ? fn(z) : fn, minZoom, 4));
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
    setZ((z) => z - e.deltaY * 0.0015);
  }
  function onKeyDown(e) {
    const step = e.shiftKey ? 30 : 10;
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      setOffset({ x: ox + moves[e.key][0], y: oy + moves[e.key][1] });
    } else if (e.key === "+" || e.key === "=") setZ((z) => z + 0.1);
    else if (e.key === "-") setZ((z) => z - 0.1);
  }

  async function confirm() {
    if (!img) return;
    // Where the image sits inside the frame, in frame pixels.
    const left = (stage.w - dispW) / 2 + ox;
    const top = (stage.h - dispH) / 2 + oy;
    // Never upscale past the source's own resolution, but keep a sensible floor.
    const outW = Math.round(clamp(stage.w / scale, Math.min(outputWidth, 320), outputWidth));
    const blob = await renderFrame(img, { left, top, width: dispW, height: dispH, frameW: stage.w, frameH: stage.h }, outW, Math.round(outW / aspect));
    onConfirm(blob);
  }

  return (
    <dialog ref={dialogRef} className="cropper" onCancel={(e) => (busy ? e.preventDefault() : onCancel())} aria-labelledby="cropper-title">
      <div className="cropper__head">
        <h2 id="cropper-title" className="cropper__title">{title}</h2>
        <p className="cropper__hint">Drag to reposition. Zoom out to fit the whole image, or in to fill the frame.</p>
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
        {img && zoom < 1 && <img className="cropper__backdrop" src={src} alt="" draggable="false" aria-hidden="true" />}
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

      <div className="cropper__zoom">
        <button type="button" className="btn-g btn-sm" onClick={() => { setZ(minZoom); setOffset({ x: 0, y: 0 }); }} disabled={!img}>Fit</button>
        <input type="range" aria-label="Zoom" min={minZoom} max="4" step="0.01" value={Math.max(zoom, minZoom)} onChange={(e) => setZ(Number(e.target.value))} />
        <button type="button" className="btn-g btn-sm" onClick={() => { setZ(1); setOffset({ x: 0, y: 0 }); }} disabled={!img}>Fill</button>
      </div>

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
