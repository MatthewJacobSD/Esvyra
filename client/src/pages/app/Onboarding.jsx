import { useEffect, useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import Icon from "../../components/app/icons.jsx";
import { useWorkspace } from "../../components/app/useMe.js";
import { toast } from "../../components/feedback/toast.js";
import { Link } from "../../lib/router.jsx";
import { useSession } from "../../lib/useSession.js";

const STEPS = [
  { id: "workspace", title: "Name your workspace", body: "Create the space your team will work in.", to: "/app/workspace" },
  { id: "drive", title: "Connect Google Drive", body: "Approved uploads land in your team Drive folder.", to: "/app/submissions" },
  { id: "team", title: "Invite your team", body: "Add the people who will upload and review work.", to: "/app/team" },
  { id: "profile", title: "Complete your profile", body: "Add your name and photo so teammates recognise you.", to: "/app/profile" },
];

export default function Onboarding() {
  const session = useSession();
  const { workspace } = useWorkspace(Boolean(session));
  const [done, setDone] = useState(() => new Set(JSON.parse(localStorage.getItem("esvyra:onboarding") ?? "[]")));

  function mark(id) {
    const next = new Set(done);
    next.add(id);
    setDone(next);
    localStorage.setItem("esvyra:onboarding", JSON.stringify([...next]));
    toast.success("Step complete");
  }

  return (
    <AppShell eyebrow="Onboarding" title="Get set up in four steps">
      <ol className="onboarding">
        {STEPS.map((s, i) => (
          <li key={s.id} className={`onboarding__step${done.has(s.id) ? " is-done" : ""}`}>
            <span className="onboarding__num">{done.has(s.id) ? "✓" : i + 1}</span>
            <div>
              <h2 className="onboarding__title">{s.title}</h2>
              <p className="onboarding__body">{s.body}</p>
              <div className="onboarding__actions">
                <Link to={s.to} className="btn-g btn-sm">Open</Link>
                {!done.has(s.id) && <button type="button" className="btn-d btn-sm" onClick={() => mark(s.id)}>Mark done</button>}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {done.size === STEPS.length && (
        <p className="empty">You're all set. Head to the dashboard to start working.</p>
      )}
    </AppShell>
  );
}
