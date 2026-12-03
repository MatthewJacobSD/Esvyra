import { useEffect, useState } from "react";

const KEY = "esvyra:theme";
const listeners = new Set();

function systemTheme() {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function savedTheme() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function getTheme() {
  return document.documentElement.dataset.theme || savedTheme() || systemTheme();
}

function apply(theme) {
  document.documentElement.dataset.theme = theme;
  listeners.forEach((fn) => fn(theme));
}

/**
 * Switches theme. When the browser supports the View Transitions API the new
 * theme is revealed as a circle growing from `origin` (the toggle). Otherwise the
 * colours cross-fade through a short CSS transition. Reduced motion: instant.
 */
export function setTheme(theme, origin) {
  if (theme === getTheme()) return;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* private mode: the choice just won't persist */
  }

  const root = document.documentElement;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return apply(theme);

  if (!document.startViewTransition) {
    root.classList.add("theme-fading");
    apply(theme);
    window.setTimeout(() => root.classList.remove("theme-fading"), 520);
    return;
  }

  const x = origin?.x ?? window.innerWidth - 40;
  const y = origin?.y ?? 40;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  root.style.setProperty("--reveal-x", `${x}px`);
  root.style.setProperty("--reveal-y", `${y}px`);
  root.style.setProperty("--reveal-r", `${radius}px`);
  root.classList.add("theme-revealing");

  const transition = document.startViewTransition(() => apply(theme));
  transition.finished.finally(() => root.classList.remove("theme-revealing"));
}

export function useTheme() {
  const [theme, setLocal] = useState(getTheme);
  useEffect(() => {
    listeners.add(setLocal);
    // Follow the OS setting until the person picks a theme themselves.
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onSystem = (e) => !savedTheme() && apply(e.matches ? "dark" : "light");
    mq?.addEventListener?.("change", onSystem);
    return () => {
      listeners.delete(setLocal);
      mq?.removeEventListener?.("change", onSystem);
    };
  }, []);
  return [theme, setTheme];
}
