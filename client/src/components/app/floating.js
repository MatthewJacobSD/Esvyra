import { useLayoutEffect, useState } from "react";

// Floating menus (dropdowns, date pickers) render outside their parent so tables,
// cards and dialogs with overflow can't clip them. They go into the nearest open
// <dialog> (to stay in the top layer) or the app root (to keep the theme tokens).
export function floatingHost(anchor) {
  return anchor?.closest("dialog[open]") ?? anchor?.closest(".app") ?? document.body;
}

// Fixed position next to `anchorRef`, flipping above when there's no room below
// and staying inside the viewport. Follows scrolling and resizing while open.
export function useAnchoredPosition(open, anchorRef, popRef, { align = "start", gap = 6, matchWidth = false } = {}) {
  const [pos, setPos] = useState({ style: { position: "fixed", visibility: "hidden" }, up: false });

  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    const place = () => {
      const a = anchorRef.current?.getBoundingClientRect();
      const p = popRef.current;
      if (!a || !p) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = Math.max(p.offsetWidth, matchWidth ? a.width : 0);
      const h = p.offsetHeight;
      const below = vh - a.bottom - gap - 8;
      const above = a.top - gap - 8;
      const up = h > below && above > below;
      let left = align === "end" ? a.right - w : a.left;
      left = Math.min(Math.max(8, left), vw - w - 8);
      const top = up ? Math.max(8, a.top - gap - h) : Math.min(a.bottom + gap, vh - h - 8);
      setPos({
        up,
        style: { position: "fixed", top: Math.round(top), left: Math.round(left), minWidth: matchWidth ? Math.round(a.width) : undefined, maxHeight: Math.max(160, (up ? above : below) + 8), right: "auto", bottom: "auto" },
      });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    place();
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  return pos;
}
