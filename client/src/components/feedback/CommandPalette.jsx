import { useEffect, useMemo, useRef, useState } from "react";
import { navigate } from "../../lib/router.jsx";
import { getTheme, setTheme } from "../../lib/theme.js";
import { toast } from "./toast.js";
import "./feedback.css";

const COMMANDS = [
  { group: "Go to", label: "Dashboard", hint: "G D", run: () => navigate("/app") },
  { group: "Go to", label: "Clients", hint: "G C", run: () => navigate("/app/clients") },
  { group: "Go to", label: "Integrations", hint: "G I", run: () => navigate("/app/integrations") },
  { group: "Go to", label: "Automations", hint: "G A", run: () => navigate("/app/automations") },
  { group: "Go to", label: "Post scheduler", run: () => navigate("/app/scheduler") },
  { group: "Go to", label: "Revenue", hint: "G R", run: () => navigate("/app/revenue") },
  { group: "Go to", label: "Team and roles", hint: "G T", run: () => navigate("/app/team") },
  { group: "Go to", label: "Uploads", hint: "G U", run: () => navigate("/app/submissions") },
  { group: "Go to", label: "Task board", hint: "G B", run: () => navigate("/app/tasks") },
  { group: "Go to", label: "Chat", hint: "G M", run: () => navigate("/app/chat") },
  { group: "Go to", label: "AI models", hint: "G O", run: () => navigate("/app/creators") },
  { group: "Go to", label: "Devices", hint: "G V", run: () => navigate("/app/devices") },
  { group: "Go to", label: "Workspace & billing", hint: "G W", run: () => navigate("/app/workspace") },
  { group: "Go to", label: "Profile", hint: "G P", run: () => navigate("/app/profile") },
  { group: "Quick actions", label: "Switch light / dark theme", run: () => setTheme(getTheme() === "dark" ? "light" : "dark") },
  { group: "Quick actions", label: "Invite a teammate", run: () => navigate("/app/team") },
  { group: "Quick actions", label: "Upload photos or videos", run: () => navigate("/app/submissions") },
  { group: "Quick actions", label: "Connect an integration", run: () => navigate("/app/integrations") },
  { group: "Help", label: "Keyboard shortcuts", run: () => toast.info("Shortcuts", { body: "Ctrl/⌘ K opens this menu. G then a letter jumps to a page." }) },
];

// Quick events: Ctrl/⌘+K opens a command menu, and "G" + letter jumps between pages.
export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef(null);

  useEffect(() => {
    let g = 0;
    const onKey = (e) => {
      const typing = /input|textarea|select/i.test(e.target.tagName) || e.target.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "g") { g = Date.now(); return; }
      if (Date.now() - g < 900) {
        const cmd = COMMANDS.find((c) => c.hint === `G ${e.key.toUpperCase()}`);
        if (cmd) { cmd.run(); g = 0; }
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("esvyra:command", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("esvyra:command", onOpen); };
  }, []);

  useEffect(() => {
    if (open) { setQ(""); setI(0); setTimeout(() => input.current?.focus(), 10); }
  }, [open]);

  const list = useMemo(() => COMMANDS.filter((c) => c.label.toLowerCase().includes(q.toLowerCase())), [q]);
  if (!open) return null;

  const run = (c) => { setOpen(false); c.run(); };
  const onKey = (e) => {
    if (e.key === "Escape") setOpen(false);
    if (e.key === "ArrowDown") { e.preventDefault(); setI((n) => Math.min(n + 1, list.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setI((n) => Math.max(n - 1, 0)); }
    if (e.key === "Enter" && list[i]) run(list[i]);
  };

  let lastGroup = "";
  return (
    <div className="cmdk" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="cmdk__box" role="dialog" aria-modal="true" aria-label="Quick actions">
        <input
          ref={input}
          className="cmdk__input"
          placeholder="Search pages and actions…"
          value={q}
          onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={onKey}
          role="combobox"
          aria-expanded="true"
          aria-controls="cmdk-list"
          aria-activedescendant={list[i] ? `cmdk-${i}` : undefined}
        />
        <ul id="cmdk-list" className="cmdk__list" role="listbox">
          {list.length === 0 && <li className="cmdk__empty">Nothing matches “{q}”.</li>}
          {list.map((c, n) => {
            const head = c.group !== lastGroup ? (lastGroup = c.group) : null;
            return (
              <li key={c.label} role="presentation">
                {head && <p className="cmdk__group">{head}</p>}
                <button
                  id={`cmdk-${n}`}
                  type="button"
                  role="option"
                  aria-selected={n === i}
                  className={`cmdk__item${n === i ? " is-active" : ""}`}
                  onMouseEnter={() => setI(n)}
                  onClick={() => run(c)}
                >
                  <span>{c.label}</span>
                  {c.hint && <kbd>{c.hint}</kbd>}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="cmdk__foot"><kbd>↑</kbd><kbd>↓</kbd> move · <kbd>Enter</kbd> run · <kbd>Esc</kbd> close</p>
      </div>
    </div>
  );
}
