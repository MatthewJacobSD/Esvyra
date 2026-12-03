// Tiny toast store: call toast.success("Saved") from anywhere.
let items = [];
let nextId = 1;
const listeners = new Set();
const emit = () => listeners.forEach((l) => l(items));

export function subscribe(fn) {
  listeners.add(fn);
  fn(items);
  return () => listeners.delete(fn);
}

export function dismiss(id) {
  items = items.map((t) => (t.id === id ? { ...t, leaving: true } : t));
  emit();
  setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    emit();
  }, 260);
}

function push(type, title, opts = {}) {
  const id = opts.id ?? nextId++;
  const duration = opts.duration ?? (type === "loading" ? 0 : type === "error" ? 6000 : 4000);
  const t = { id, type, title, body: opts.body, action: opts.action, duration, created: Date.now() };
  items = items.some((x) => x.id === id) ? items.map((x) => (x.id === id ? t : x)) : [...items.slice(-3), t];
  emit();
  if (duration) setTimeout(() => dismiss(id), duration);
  return id;
}

export const toast = {
  success: (title, opts) => push("success", title, opts),
  error: (title, opts) => push("error", title, opts),
  info: (title, opts) => push("info", title, opts),
  loading: (title, opts) => push("loading", title, opts),
  // Shows a loading toast, then swaps it for success or error.
  promise(p, { loading, success, error }) {
    const id = push("loading", loading);
    p.then(
      (v) => push("success", typeof success === "function" ? success(v) : success, { id }),
      (e) => push("error", typeof error === "function" ? error(e) : error, { id }),
    );
    return p;
  },
  dismiss,
};
