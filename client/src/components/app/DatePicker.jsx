import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { floatingHost, useAnchoredPosition } from "./floating.js";

/**
 * Date field with a themed calendar. Value and onChange use "YYYY-MM-DD" (or "").
 * Keyboard: arrows move a day/week, PageUp/PageDown a month, Home/End the week,
 * Enter picks, Escape closes.
 */
const pad = (n) => String(n).padStart(2, "0");
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k ?? "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d, n) => {
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), last));
};
// Weeks start on Monday.
const startOfWeek = (d) => addDays(d, -((d.getDay() + 6) % 7));

const fieldFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(2024, 0, 1 + i)).slice(0, 2));

export default function DatePicker({ value, onChange, placeholder = "No date", ariaLabel, id, min, max, disabled = false, clearable = true }) {
  const autoId = useId();
  const btnId = id ?? `date-${autoId}`;
  const [open, setOpen] = useState(false);
  const selected = fromKey(value);
  const today = new Date();
  const [focus, setFocus] = useState(selected ?? today);
  const root = useRef(null);
  const pop = useRef(null);
  const grid = useRef(null);
  const pos = useAnchoredPosition(open, root, pop, { gap: 6 });
  const minD = fromKey(min);
  const maxD = fromKey(max);
  const blocked = (d) => (minD && d < minD) || (maxD && d > maxD);

  useEffect(() => {
    if (open) setFocus(selected ?? new Date());
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !root.current?.contains(e.target) && !pop.current?.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  // Keep keyboard focus on the focused day.
  useEffect(() => {
    if (open) grid.current?.querySelector(`[data-day="${toKey(focus)}"]`)?.focus({ preventScroll: true });
  }, [open, focus]);

  const days = useMemo(() => {
    const first = new Date(focus.getFullYear(), focus.getMonth(), 1);
    const start = startOfWeek(first);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [focus.getFullYear(), focus.getMonth()]); // eslint-disable-line react-hooks/exhaustive-deps

  function pick(d) {
    if (!d || blocked(d)) return;
    onChange?.(toKey(d));
    setOpen(false);
    root.current?.querySelector("button")?.focus();
  }

  function onGridKey(e) {
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (moves[e.key]) {
      e.preventDefault();
      setFocus((f) => addDays(f, moves[e.key]));
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      setFocus((f) => addMonths(f, (e.key === "PageUp" ? -1 : 1) * (e.shiftKey ? 12 : 1)));
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocus((f) => startOfWeek(f));
    } else if (e.key === "End") {
      e.preventDefault();
      setFocus((f) => addDays(startOfWeek(f), 6));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(focus);
    }
  }

  const todayKey = toKey(today);
  const rows = Array.from({ length: 6 }, (_, r) => days.slice(r * 7, r * 7 + 7));

  return (
    <div
      ref={root}
      className={`datep${open ? " is-open" : ""}`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation(); // don't close the surrounding dialog
          setOpen(false);
          root.current?.querySelector("button")?.focus();
        }
      }}
    >
      <button
        type="button"
        id={btnId}
        className="datep__btn sel__btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${selected ? dayFmt.format(selected) : placeholder}` : undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <svg className="datep__icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <span className={`sel__value${selected ? "" : " is-placeholder"}`}>{selected ? fieldFmt.format(selected) : placeholder}</span>
      </button>
      {clearable && selected && !disabled && (
        <button type="button" className="datep__clear" aria-label="Clear date" onClick={() => onChange?.("")}>
          <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
      )}

      {open &&
        createPortal(
          <div
            ref={pop}
            className={`datep__pop${pos.up ? " is-up" : ""}`}
            style={pos.style}
            role="dialog"
            aria-modal="false"
            aria-label="Choose a date"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                root.current?.querySelector("button")?.focus();
              }
            }}
          >
            <div className="datep__head">
              <button type="button" className="datep__nav" onClick={() => setFocus((f) => addMonths(f, -1))} aria-label="Previous month">
                <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <strong className="datep__month" aria-live="polite">{monthFmt.format(focus)}</strong>
              <button type="button" className="datep__nav" onClick={() => setFocus((f) => addMonths(f, 1))} aria-label="Next month">
                <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </div>

            <table ref={grid} className="datep__grid" role="grid" onKeyDown={onGridKey}>
              <thead>
                <tr>{WEEKDAYS.map((w) => <th key={w} scope="col" abbr={w}>{w}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((d) => {
                      const k = toKey(d);
                      const outside = d.getMonth() !== focus.getMonth();
                      const isSel = value === k;
                      const off = blocked(d);
                      return (
                        <td key={k} role="gridcell" aria-selected={isSel}>
                          <button
                            type="button"
                            data-day={k}
                            tabIndex={k === toKey(focus) ? 0 : -1}
                            className={`datep__day${outside ? " is-outside" : ""}${k === todayKey ? " is-today" : ""}${isSel ? " is-selected" : ""}`}
                            disabled={off}
                            aria-label={dayFmt.format(d)}
                            aria-current={k === todayKey ? "date" : undefined}
                            onClick={() => pick(d)}
                          >
                            {d.getDate()}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="datep__foot">
              {[
                ["Today", 0],
                ["Tomorrow", 1],
                ["Next week", 7],
              ].map(([label, n]) => (
                <button key={label} type="button" className="datep__quick" onClick={() => pick(addDays(new Date(), n))} disabled={blocked(addDays(new Date(), n))}>
                  {label}
                </button>
              ))}
              {clearable && selected && (
                <button
                  type="button"
                  className="datep__quick datep__quick--clear"
                  onClick={() => {
                    onChange?.("");
                    setOpen(false);
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>,
          floatingHost(root.current),
        )}
    </div>
  );
}
