import { useEffect, useState } from "react";
import { dismiss, subscribe } from "./toast.js";
import "./feedback.css";

const ICON = {
  success: <path d="M5 12.5l4.2 4.2L19 7" />,
  error: <path d="M12 7v6m0 4h.01" />,
  info: <path d="M12 11v6m0-10h.01" />,
};

export default function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => subscribe(setItems), []);

  return (
    <div className="toaster" aria-live="polite" aria-relevant="additions">
      {items.map((t) => (
        <div key={t.id} className={`toast toast--${t.type}${t.leaving ? " is-leaving" : ""}`} role={t.type === "error" ? "alert" : "status"}>
          <span className="toast__icon" aria-hidden="true">
            {t.type === "loading" ? (
              <span className="toast__spin" />
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                {ICON[t.type]}
              </svg>
            )}
          </span>
          <div className="toast__text">
            <strong>{t.title}</strong>
            {t.body && <span>{t.body}</span>}
          </div>
          {t.action && (
            <button type="button" className="toast__action" onClick={() => { t.action.onClick(); dismiss(t.id); }}>
              {t.action.label}
            </button>
          )}
          <button type="button" className="toast__close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>×</button>
          {t.duration > 0 && <span className="toast__bar" style={{ animationDuration: `${t.duration}ms` }} />}
        </div>
      ))}
    </div>
  );
}
