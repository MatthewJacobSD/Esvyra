import { useTheme } from "../lib/theme.js";
import "./theme-toggle.css";

// Sun/moon switch. The sun's rays fold away and a crescent slides in as it turns dark.
export default function ThemeToggle({ className = "" }) {
  const [theme, setTheme] = useTheme();
  const dark = theme === "dark";

  function onClick(e) {
    const r = e.currentTarget.getBoundingClientRect();
    setTheme(dark ? "light" : "dark", { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }

  return (
    <button
      type="button"
      className={`theme-toggle ${className}`}
      onClick={onClick}
      aria-pressed={dark}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <mask id="theme-toggle-moon">
          <rect width="24" height="24" fill="#fff" />
          <circle className="theme-toggle__bite" cx="24" cy="6" r="7" fill="#000" />
        </mask>
        <circle className="theme-toggle__core" cx="12" cy="12" r="5" mask="url(#theme-toggle-moon)" fill="currentColor" />
        <g className="theme-toggle__rays" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4" />
        </g>
      </svg>
    </button>
  );
}
