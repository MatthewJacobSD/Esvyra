import { useId } from "react";
import "./brand.css";

// The Esvyra mark: an "E" built from three horizon lines, with the sun
// resting on the middle one. Dusk sky behind it.
export function LogoMark({ size = 32, className = "", animated = false }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      className={`logo-mark${animated ? " logo-mark--animated" : ""} ${className}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a1d6e" />
          <stop offset="0.55" stopColor="#8a3f8f" />
          <stop offset="1" stopColor="#f2708a" />
        </linearGradient>
        <linearGradient id={`line-${id}`} gradientUnits="userSpaceOnUse" x1="14" y1="0" x2="34" y2="0">
          <stop offset="0" stopColor="#fff6e6" />
          <stop offset="1" stopColor="#ffd39a" />
        </linearGradient>
        <radialGradient id={`sun-${id}`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="0.6" stopColor="#ffd39a" />
          <stop offset="1" stopColor="#f6b36b" />
        </radialGradient>
      </defs>
      <rect className="logo-mark__tile" width="48" height="48" rx="13" fill={`url(#sky-${id})`} />
      <g fill="none" stroke={`url(#line-${id})`} strokeWidth="4" strokeLinecap="round">
        <path className="logo-mark__stem" d="M14 13 V35" />
        <path className="logo-mark__bar logo-mark__bar--1" d="M14 13 H32" />
        <path className="logo-mark__bar logo-mark__bar--2" d="M14 24 H24" />
        <path className="logo-mark__bar logo-mark__bar--3" d="M14 35 H34" />
      </g>
      <circle className="logo-mark__sun" cx="32" cy="24" r="4.6" fill={`url(#sun-${id})`} />
    </svg>
  );
}

export default function Logo({ size = 30, wordmark = true, className = "" }) {
  return (
    <span className={`logo ${className}`}>
      <LogoMark size={size} />
      {wordmark && <span className="logo__word">Esvyra</span>}
    </span>
  );
}
