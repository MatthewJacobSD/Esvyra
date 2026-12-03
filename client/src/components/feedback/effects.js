// Feedback effects that apply app-wide without touching each button:
// a ripple on press for buttons and buttony links.
const SELECTOR = "button:not(:disabled), .btn, .button, .hero-btn, .nav__cta, [data-ripple]";

export function installEffects() {
  if (window.__esvyraEffects) return;
  window.__esvyraEffects = true;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.addEventListener("pointerdown", (e) => {
    const el = e.target.closest?.(SELECTOR);
    if (!el || el.closest("[data-no-ripple]")) return;
    const rect = el.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2;
    const dot = document.createElement("span");
    dot.className = "ripple";
    dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size / 2}px;top:${e.clientY - rect.top - size / 2}px`;
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    el.style.overflow = "hidden";
    el.appendChild(dot);
    dot.addEventListener("animationend", () => dot.remove());
  });
}
