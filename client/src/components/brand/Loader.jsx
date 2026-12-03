import { useEffect, useState } from "react";
import { LogoMark } from "./Logo.jsx";
import "./brand.css";

const WORDS = ["Engage", "Strategize", "Visualize", "Yield", "Report", "Automate"];

// The loading sticker: the mark draws itself, the sun rises and the caption
// cycles through the six ESVYRA stages.
export default function Loader({ size = 72, label = "Loading", caption = true }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!caption) return;
    const t = setInterval(() => setI((n) => (n + 1) % WORDS.length), 900);
    return () => clearInterval(t);
  }, [caption]);

  return (
    <div className="loader" role="status" aria-live="polite">
      <div className="loader__sticker" style={{ "--s": `${size}px` }}>
        <span className="loader__halo" aria-hidden="true" />
        <LogoMark size={size} animated />
      </div>
      {caption && (
        <p className="loader__caption" aria-hidden="true">
          <span key={i}>{WORDS[i]}</span>
        </p>
      )}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

export function PageLoader({ label }) {
  return (
    <div className="page-loader">
      <Loader label={label} />
    </div>
  );
}

// Shimmering placeholder blocks while data loads.
export function Skeleton({ w = "100%", h = 14, r = 8, style }) {
  return <span className="skeleton" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />;
}
