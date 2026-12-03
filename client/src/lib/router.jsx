import { useEffect, useState } from "react";

// A tiny router: enough for a handful of pages without another dependency.
export function navigate(to, { replace = false } = {}) {
  window.history[replace ? "replaceState" : "pushState"]({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

export function useLocation() {
  const [loc, setLoc] = useState(() => ({ ...window.location }));
  useEffect(() => {
    const onPop = () => setLoc({ ...window.location });
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return loc;
}

export function Link({ to, onClick, ...props }) {
  return (
    <a
      href={to}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        if (to.startsWith("#")) return;
        e.preventDefault();
        navigate(to);
      }}
      {...props}
    />
  );
}
