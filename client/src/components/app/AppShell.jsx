import { useEffect, useState } from "react";
import { can, roleName } from "@esvyra/shared/roles";
import { api } from "../../lib/api.js";
import { Link, navigate, useLocation } from "../../lib/router.jsx";
import { supabase } from "../../lib/supabase.js";
import { useSession } from "../../lib/useSession.js";
import Avatar from "../Avatar.jsx";
import ThemeToggle from "../ThemeToggle.jsx";
import { LogoMark } from "../brand/Logo.jsx";
import { PageLoader } from "../brand/Loader.jsx";
import { toast } from "../feedback/toast.js";
import Icon from "./icons.jsx";
import Select from "./Select.jsx";
import { usePings } from "./usePings.js";
import { selectWorkspace, useWorkspace } from "./useMe.js";
import "./app.css";
import "./app-v2.css";

const NAV = [
  { to: "/app", label: "Dashboard", icon: "dashboard" },
  { to: "/app/clients", label: "Clients", icon: "clients" },
  { to: "/app/creators", label: "AI models", icon: "spark" },
  { to: "/app/scheduler", label: "Post scheduler", icon: "calendar" },
  { to: "/app/automations", label: "Automations", icon: "automations" },
  { to: "/app/revenue", label: "Revenue", icon: "revenue" },
];
const NAV_TEAM = [
  { to: "/app/tasks", label: "Task board", icon: "board" },
  { to: "/app/chat", label: "Chat", icon: "chat" },
  { to: "/app/submissions", label: "Uploads", icon: "upload", pending: true },
  { to: "/app/accounts", label: "Accounts", icon: "profile" },
  { to: "/app/devices", label: "Devices", icon: "phone" },
  { to: "/app/team", label: "Team and roles", icon: "team" },
];
const NAV_BOTTOM = [
  { to: "/app/integrations", label: "Integrations", icon: "plug" },
  { to: "/app/workspace", label: "Workspace", icon: "workspace" },
  { to: "/app/profile", label: "Profile", icon: "profile" },
];

// Uploads waiting for review, for people who can review. Shared across pages.
let pendingCache = { id: null, n: 0, at: 0 };
function usePending(workspace) {
  const reviewer = workspace && can(workspace.role, "submissions.review");
  const [n, setN] = useState(pendingCache.id === workspace?.id ? pendingCache.n : 0);
  useEffect(() => {
    if (!reviewer) return setN(0);
    let live = true;
    const load = (force) => {
      if (!force && pendingCache.id === workspace.id && Date.now() - pendingCache.at < 60_000) return setN(pendingCache.n);
      api(`/workspaces/${workspace.id}/submissions?status=PENDING&count=1`)
        .then((r) => {
          pendingCache = { id: workspace.id, n: r.counts.PENDING, at: Date.now() };
          if (live) setN(r.counts.PENDING);
        })
        .catch(() => {});
    };
    load(false);
    const onChange = () => load(true);
    window.addEventListener("esvyra:submissions", onChange);
    return () => {
      live = false;
      window.removeEventListener("esvyra:submissions", onChange);
    };
  }, [reviewer, workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return n;
}

function WorkspaceSwitch({ me, workspace }) {
  const list = me?.workspaces ?? [];
  const mark = (workspace?.name ?? "E").trim()[0]?.toUpperCase();
  return (
    <div className="side__ws">
      <span className="side__ws-mark" aria-hidden="true">{mark}</span>
      <div className="side__ws-text">
        {list.length > 1 ? (
          <Select
            className="side__ws-select"
            popClassName="side__ws-pop"
            size="sm"
            value={workspace?.id}
            ariaLabel="Switch workspace"
            onChange={(id) => {
              selectWorkspace(id);
              navigate(window.location.pathname);
            }}
            options={list.map((w) => ({ value: w.id, label: w.name, hint: roleName(w.role) }))}
          />
        ) : (
          <strong>{workspace?.name ?? "No workspace yet"}</strong>
        )}
        <span>{workspace ? `${roleName(workspace.role)} · ${workspace.planDetails?.name ?? "Free"}` : "Create one in Workspace"}</span>
      </div>
    </div>
  );
}

function NavItem({ item, active, onClick }) {
  return (
    <Link to={item.to} className={`side__link${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick}>
      <Icon name={item.icon} />
      <span>{item.label}</span>
      {item.badge ? <span className="side__badge" aria-label={`${item.badge} waiting for review`}>{item.badge}</span> : null}
    </Link>
  );
}

// The signed-in layout: sidebar, top bar, page header and animated content.
export default function AppShell({ title, eyebrow, actions, sample = false, wide = false, children }) {
  const session = useSession();
  const { pathname } = useLocation();
  const { me, workspace } = useWorkspace(Boolean(session));
  const pending = usePending(workspace);
  usePings(workspace?.id, me?.user?.id);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (session === null) navigate("/login", { replace: true });
  }, [session]);
  useEffect(() => setOpen(false), [pathname]);

  if (session === undefined) return <div className="app"><PageLoader label="Loading your workspace" /></div>;
  if (!session) return null;

  const name = me?.user?.name || session.user.user_metadata?.full_name || session.user.email;
  const isActive = (to) => (to === "/app" ? pathname === "/app" : pathname.startsWith(to));

  async function signOut() {
    await supabase.auth.signOut();
    toast.info("Signed out", { body: "See you soon." });
    navigate("/");
  }

  return (
    <div className={`app${open ? " is-menu-open" : ""}`}>
      <aside className="side" aria-label="App">
        <Link to="/" className="side__brand">
          <LogoMark size={30} /> <span>Esvyra</span>
        </Link>
        <WorkspaceSwitch me={me} workspace={workspace} />
        <nav className="side__nav">
          <p className="side__label">Operate</p>
          {NAV.map((n) => <NavItem key={n.to} item={n} active={isActive(n.to)} />)}
          <p className="side__label">Team</p>
          {NAV_TEAM.map((n) => <NavItem key={n.to} item={n.pending ? { ...n, badge: pending } : n} active={isActive(n.to)} />)}
          <p className="side__label">Account</p>
          {NAV_BOTTOM.map((n) => <NavItem key={n.to} item={n} active={isActive(n.to)} />)}
        </nav>
        <div className="side__me">
          <Avatar user={session.user} name={me?.user?.name} size={34} />
          <div className="side__me-text">
            <strong>{name}</strong>
            <span>{session.user.email}</span>
          </div>
          <button type="button" className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
            <Icon name="logout" />
          </button>
        </div>
      </aside>
      <button type="button" className="side__scrim" aria-label="Close menu" onClick={() => setOpen(false)} tabIndex={open ? 0 : -1} />

      <div className="app__main">
        <header className="appbar">
          <button type="button" className="icon-btn appbar__menu" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon name="menu" />
          </button>
          <button type="button" className="appbar__search" onClick={() => window.dispatchEvent(new Event("esvyra:command"))}>
            <Icon name="search" size={16} />
            <span>Search or jump to…</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="appbar__right">
            <ThemeToggle className="theme-toggle--app" />
            <Link
              to="/app/submissions"
              className="icon-btn"
              aria-label={pending ? `${pending} uploads waiting for review` : "Nothing waiting for review"}
              title={pending ? `${pending} waiting for review` : "Nothing waiting for review"}
            >
              <Icon name="inbox" />
              {pending > 0 && <span className="icon-btn__dot" aria-hidden="true" />}
            </Link>
          </div>
        </header>

        <main className={`page-body${wide ? " page-body--wide" : ""}`} key={pathname}>
          {(title || actions) && (
            <div className="page-head">
              <div>
                {(eyebrow || sample) && (
                  <p className="page-head__eyebrow">
                    {eyebrow}
                    {sample && <span className="page-head__sample" title="These numbers are examples until your real data is connected">Sample data</span>}
                  </p>
                )}
                {title && <h1 className="page-head__title">{title}</h1>}
              </div>
              {actions && <div className="page-head__actions">{actions}</div>}
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
