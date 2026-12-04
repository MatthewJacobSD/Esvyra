import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { floatingHost, useAnchoredPosition } from "./floating.js";

/**
 * Styled dropdown that behaves like a native select for keyboard and screen
 * reader users (button + listbox, arrows, Home/End, type-ahead, Escape).
 *
 * options: [{ value, label, hint?, icon?, disabled? }] or groups:
 *          [{ group: "Android", options: [...] }]
 */
export default function Select({ value, onChange, options, placeholder = "Choose…", ariaLabel, id, disabled = false, size = "md", className = "", searchable = false, align = "start", popClassName = "" }) {
  const autoId = useId();
  const btnId = id ?? `sel-${autoId}`;
  const listId = `${btnId}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [query, setQuery] = useState("");
  const root = useRef(null);
  const pop = useRef(null);
  const list = useRef(null);
  const pos = useAnchoredPosition(open, root, pop, { align, gap: 6, matchWidth: true });
  const typed = useRef({ text: "", at: 0 });

  const flat = [];
  const groups = (options ?? []).some((o) => o.group) ? options : [{ group: null, options: options ?? [] }];
  const q = query.trim().toLowerCase();
  const shown = groups
    .map((g) => ({ ...g, options: g.options.filter((o) => !q || `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(q)) }))
    .filter((g) => g.options.length);
  for (const g of shown) for (const o of g.options) flat.push(o);
  const all = groups.flatMap((g) => g.options);
  const current = all.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !root.current?.contains(e.target) && !pop.current?.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    setActive(Math.max(0, flat.findIndex((o) => o.value === value)));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || active < 0) return;
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function choose(o) {
    if (!o || o.disabled) return;
    onChange?.(o.value);
    setOpen(false);
    setQuery("");
    root.current?.querySelector("button")?.focus();
  }

  function move(delta) {
    if (!flat.length) return;
    let i = active;
    for (let n = 0; n < flat.length; n++) {
      i = (i + delta + flat.length) % flat.length;
      if (!flat[i].disabled) break;
    }
    setActive(i);
  }

  function onKey(e) {
    if (disabled) return;
    if (!open && ["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      return setOpen(true);
    }
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      move(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(-1);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(flat.length - 1);
    } else if (e.key === "Enter" || (e.key === " " && !searchable)) {
      e.preventDefault();
      choose(flat[active]);
    } else if (e.key === "Tab") {
      setOpen(false);
    } else if (!searchable && e.key.length === 1) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at > 700 ? "" : typed.current.text) + e.key.toLowerCase(), at: now };
      const i = flat.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (i >= 0) setActive(i);
    }
  }

  let i = -1;
  return (
    <div ref={root} className={`sel sel--${size}${open ? " is-open" : ""}${disabled ? " is-disabled" : ""} ${className}`} onKeyDown={onKey}>
      <button
        type="button"
        id={btnId}
        className="sel__btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        {current?.icon && <span className="sel__icon" aria-hidden="true">{current.icon}</span>}
        <span className={`sel__value${current ? "" : " is-placeholder"}`}>{current?.label ?? placeholder}</span>
        <svg className="sel__chev" width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
      </button>
      {open && createPortal(
        <div ref={pop} className={`sel__pop${pos.up ? " is-up" : ""} ${popClassName}`} style={pos.style}>
          {searchable && (
            <input
              className="sel__search"
              autoFocus
              placeholder="Search…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              aria-controls={listId}
              aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            />
          )}
          <ul ref={list} id={listId} role="listbox" className="sel__list" aria-labelledby={btnId} tabIndex={-1} aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}>
            {flat.length === 0 && <li className="sel__empty">No matches</li>}
            {shown.map((g, gi) => (
              <li key={g.group ?? gi} role="presentation">
                {g.group && <div className="sel__group">{g.group}</div>}
                <ul role="group" className="sel__sub">
                  {g.options.map((o) => {
                    i += 1;
                    const n = i;
                    return (
                      <li
                        key={o.value}
                        id={`${listId}-${n}`}
                        data-i={n}
                        role="option"
                        aria-selected={o.value === value}
                        aria-disabled={o.disabled || undefined}
                        className={`sel__opt${n === active ? " is-active" : ""}${o.value === value ? " is-selected" : ""}${o.disabled ? " is-disabled" : ""}`}
                        onPointerEnter={() => setActive(n)}
                        onClick={() => choose(o)}
                      >
                        {o.icon && <span className="sel__icon" aria-hidden="true">{o.icon}</span>}
                        <span className="sel__text">
                          <span>{o.label}</span>
                          {o.hint && <small>{o.hint}</small>}
                        </span>
                        {o.value === value && (
                          <svg className="sel__tick" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </div>,
        floatingHost(root.current),
      )}
    </div>
  );
}
