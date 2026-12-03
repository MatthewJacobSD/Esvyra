import { useId, useMemo, useState } from "react";
import { euro } from "../../data/demo.js";

// Single-series area chart with a crosshair tooltip.
export function AreaChart({ data, height = 220, format = euro, label = "Monthly revenue", step = 5000, tick = (t) => (t ? `€${t / 1000}k` : "0"), tipLabel = (d) => `${d.m} 2026` }) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState(null);
  const W = 640, H = height, P = { l: 48, r: 12, t: 14, b: 26 };
  const max = Math.max(step, Math.ceil(Math.max(...data.map((d) => d.v)) / step) * step);
  const x = (i) => P.l + (i * (W - P.l - P.r)) / (data.length - 1);
  const y = (v) => P.t + (1 - v / max) * (H - P.t - P.b);
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d.v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(data.length - 1)} ${H - P.b} L${x(0)} ${H - P.b} Z`;
  const ticks = [0, max / 2, max];

  function onMove(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - P.l) / (W - P.l - P.r)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  }

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: from ${format(data[0].v)} in ${data[0].m} to ${format(data.at(-1).v)} in ${data.at(-1).m}`} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f29ab6" stopOpacity="0.35" />
            <stop offset="1" stopColor="#f29ab6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`stroke-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffd39a" />
            <stop offset="1" stopColor="#f29ab6" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="chart__grid" />
            <text x={P.l - 8} y={y(t) + 4} className="chart__axis" textAnchor="end">{tick(t)}</text>
          </g>
        ))}
        {data.map((d, i) => (i % 2 === 0 || i === data.length - 1) && (
          <text key={d.m} x={x(i)} y={H - 6} className="chart__axis" textAnchor="middle">{d.m}</text>
        ))}
        <path d={area} fill={`url(#fill-${id})`} className="chart__area" />
        <path d={line} fill="none" stroke={`url(#stroke-${id})`} strokeWidth="2" strokeLinejoin="round" className="chart__line" pathLength="1" />
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} className="chart__cross" />
            <circle cx={x(hover)} cy={y(data[hover].v)} r="5" fill="#ffd39a" stroke="#110c27" strokeWidth="2" />
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="chart__tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <span>{tipLabel(data[hover])}</span>
          <strong>{format(data[hover].v)}</strong>
        </div>
      )}
    </figure>
  );
}

export function Sparkline({ values, width = 84, height = 28 }) {
  const d = useMemo(() => {
    const max = Math.max(...values), min = Math.min(...values);
    return values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * width).toFixed(1)} ${(height - 2 - ((v - min) / (max - min || 1)) * (height - 4)).toFixed(1)}`).join(" ");
  }, [values, width, height]);
  return (
    <svg className="kpi__spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={d} fill="none" stroke="#ffd39a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Horizontal bars, one hue, sorted; value label at the end of each bar.
export function BarList({ items, format = euro }) {
  const max = Math.max(...items.map((i) => i.v));
  return (
    <ul className="barlist">
      {items.map((it, n) => (
        <li key={it.label} title={`${it.label}: ${format(it.v)}`}>
          <span className="barlist__label">{it.label}</span>
          <span className="barlist__track"><span style={{ width: `${(it.v / max) * 100}%`, animationDelay: `${n * 70}ms` }} /></span>
          <span className="barlist__value">{format(it.v)}</span>
        </li>
      ))}
    </ul>
  );
}

// Donut for a part-to-whole with ≤ 4 parts, each labelled in the legend.
export function Donut({ parts, size = 150 }) {
  const total = parts.reduce((s, p) => s + p.v, 0);
  const R = 15.9155;
  let acc = 0;
  return (
    <div className="donut">
      <svg width={size} height={size} viewBox="0 0 42 42" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.v / total) * 100)}%`).join(", ")}>
        <circle cx="21" cy="21" r={R} fill="none" stroke="rgba(251,246,241,0.08)" strokeWidth="5" />
        {parts.map((p) => {
          const pct = (p.v / total) * 100;
          const el = (
            <circle key={p.label} cx="21" cy="21" r={R} fill="none" stroke={p.color} strokeWidth="5" strokeDasharray={`${Math.max(pct - 1, 0)} ${100 - pct + 1}`} strokeDashoffset={25 - acc} className="donut__seg" />
          );
          acc += pct;
          return el;
        })}
        <text x="21" y="20.5" textAnchor="middle" className="donut__total">{total}</text>
        <text x="21" y="26" textAnchor="middle" className="donut__cap">clients</text>
      </svg>
      <ul className="legend">
        {parts.map((p) => (
          <li key={p.label}><span style={{ background: p.color }} />{p.label}<strong>{p.v}</strong></li>
        ))}
      </ul>
    </div>
  );
}
