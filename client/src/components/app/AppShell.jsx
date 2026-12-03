import { useEffect, useState } from "react";
import { Link, navigate, useLocation } from "../../lib/router.jsx";
import { supabase } from "../../lib/supabase.js";
import { useSession } from "../../lib/useSession.js";
import Avatar from "../Avatar.jsx";
import ThemeToggle from "../ThemeToggle.jsx";
import { LogoMark } from "../brand/Logo.jsx";
import { PageLoader } from "../brand/Loader.jsx";
import { toast } from "../feedback/toast.js";
import Icon from "./icons.jsx";
import { useMe } from "./useMe.js";
import "./app.css";

const NAV = [
  { to: "/app", label: "Dashboard", icon: "dashboard" },
  { to: "/app/clients", label: "Clients", icon: "clients" },
  { to: "/app/integrations", label: "Integrations", icon: "integrations" },
  { to: "/app/automations", label: "Automations", icon: "automations", badge: "2" },
  { to: "/app/revenue", label: "Revenue", icon: "revenue" },
  { to: "/app/media", label: "Media", icon: "media" },
];
const NAV_BOTTOM = [
  { to: "/app/workspace", label: "Workspace", icon: "workspace" },
  { to: "/app/profile", label: "Profile", icon: "profile" },
];

function NavItem({ item, active, onClick }) {
  return (
    <Link to={item.to} className={`side__link${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick}>
      <Icon name={item.icon} />
      <span>{item.label}</span>
      {item.badge && <span className="side__badge" aria-label={`${item.badge} need attention`}>{item.badge}</span>}
    </Link>
  );
}

// The signed-in layout: sidebar, top bar, page header and animated content.
export default function AppShell({ title, eyebrow, actions, children }) {
  const session = useSession();
  const { pathname } = useLocation();
  const { me } = useMe(Boolean(session));
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (session === null) navigate("/login", { replace: true });
  }, [session]);
  useEffect(() => setOpen(false), [pathname]);

  if (session === undefined) return <div className="app"><PageLoader label="Loading your workspace" /></div>;
  if (!session) return null;

  const name = me?.user?.name || session.user.user_metadata?.full_name || session.user.email;
  const workspace = me?.workspaces?.[0];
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
        <div className="side__ws">
          <span className="side__ws-dot" aria-hidden="true" />
          <div>
            <strong>{workspace?.name ?? "Your workspace"}</strong>
            <span>{workspace?.planDetails?.name ?? "Free"} plan</span>
          </div>
        </div>
        <nav className="side__nav">
          <p className="side__label">Operate</p>
          {NAV.map((n) => <NavItem key={n.to} item={n} active={isActive(n.to)} />)}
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
            <button type="button" className="icon-btn" aria-label="Notifications" onClick={() => toast.info("You're all caught up", { body: "3 updates were read earlier today." })}>
              <Icon name="bell" />
              <span className="icon-btn__dot" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="page-body" key={pathname}>
          {(title || actions) && (
            <div className="page-head">
              <div>
                {eyebrow && <p className="page-head__eyebrow">{eyebrow}</p>}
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
