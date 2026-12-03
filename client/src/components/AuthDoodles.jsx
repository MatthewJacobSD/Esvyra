import { useEffect, useRef } from "react";

// Hand-drawn line doodles scattered around the form side of the auth pages.
// Each one draws itself in, then floats; they drift slightly with the pointer.
const DOODLES = [
  { id: "sparkle", at: { top: "13%", left: "7%" }, size: 44, tone: "gold", depth: 14, d: ["M32 6 C34 24 40 30 58 32 C40 34 34 40 32 58 C30 40 24 34 6 32 C24 30 30 24 32 6Z"] },
  { id: "squiggle", at: { top: "7%", left: "36%" }, size: 60, tone: "rose", depth: 6, d: ["M4 32 C10 20 16 44 22 32 S34 20 40 32 S52 44 60 32"] },
  { id: "sun", at: { top: "15%", right: "12%" }, size: 58, tone: "rose", depth: 10, d: ["M32 22 a10 10 0 1 0 0.01 0Z", "M32 6v8M32 50v8M6 32h8M50 32h8M14 14l6 6M44 44l6 6M14 50l6-6M44 20l6-6"] },
  { id: "plane", at: { top: "33%", left: "4%" }, size: 66, tone: "plum", depth: 18, d: ["M6 30 L58 8 L44 54 L32 38 Z", "M32 38 L58 8", "M32 38 L30 50 L38 43"] },
  { id: "moon", at: { top: "43%", right: "4%" }, size: 42, tone: "lilac", depth: 12, d: ["M40 10 A22 22 0 1 0 54 40 A17 17 0 0 1 40 10Z"] },
  { id: "heart", at: { top: "66%", left: "3%" }, size: 36, tone: "rose", depth: 8, d: ["M32 52 C12 38 8 28 14 20 C20 12 30 16 32 24 C34 16 44 12 50 20 C56 28 52 38 32 52Z"] },
  { id: "envelope", at: { top: "63%", right: "10%" }, size: 50, tone: "gold", depth: 16, d: ["M8 18 H56 V48 H8 Z", "M8 18 L32 36 L56 18"] },
  { id: "birds", at: { bottom: "27%", left: "13%" }, size: 56, tone: "plum", depth: 9, d: ["M8 30 Q16 22 22 30 Q28 22 36 30", "M34 44 Q40 38 44 44 Q48 38 54 44"] },
  { id: "chart", at: { bottom: "16%", right: "5%" }, size: 72, tone: "plum", depth: 14, d: ["M6 8 V58 H60", "M12 50 L24 36 L34 44 L54 18", "M44 18 H54 V28"] },
  { id: "spiral", at: { bottom: "8%", right: "30%" }, size: 40, tone: "lilac", depth: 7, d: ["M32 32 c2 0 3 2 2 4 c-2 3 -7 2 -8 -2 c-1 -6 5 -9 10 -7 c7 3 7 13 1 17 c-8 5 -19 0 -19 -10 c0 -12 13 -18 23 -13"] },
  { id: "cactus", at: { bottom: "5%", left: "7%" }, size: 72, tone: "rose", depth: 11, d: ["M28 58 V16 C28 8 38 8 38 16 V58", "M38 34 H46 C50 34 50 30 50 26 V20", "M28 40 H20 C16 40 16 36 16 32 V28", "M14 58 H52"] },
];

export default function AuthDoodles() {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    const host = el?.parentElement;
    if (!el || !host) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia?.("(pointer: fine)").matches) return;
    let frame = 0;
    const onMove = (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = host.getBoundingClientRect();
        el.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        el.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
    };
    host.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(frame);
      host.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div className="doodles" ref={ref} aria-hidden="true">
      {DOODLES.map((doodle, i) => (
        <span
          key={doodle.id}
          className={`doodle doodle--${doodle.tone} doodle--${doodle.id}`}
          style={{ ...doodle.at, width: doodle.size, height: doodle.size, "--depth": doodle.depth, "--i": i }}
        >
          <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {doodle.d.map((d, j) => (
              <path key={j} d={d} pathLength="1" style={{ "--j": j }} />
            ))}
          </svg>
        </span>
      ))}
    </div>
  );
}
