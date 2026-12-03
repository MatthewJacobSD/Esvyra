import { Link, useLocation } from "../lib/router.jsx";
import { supabase } from "../lib/supabase.js";
import Avatar from "./Avatar.jsx";

const NAV = [
  { to: "/app", label: "Workspace" },
  { to: "/app/automations", label: "Automations" },
  { to: "/app/profile", label: "Profile" },
];

export default function AppHeader({ session, name }) {
  const { pathname } = useLocation();
  return (
    <header className="topbar">
      <div className="topbar__left">
        <Link to="/" className="brand brand--small">
          <span className="brand__logo">E</span> Esvyra
        </Link>
        <nav className="topnav" aria-label="App">
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`topnav__link${pathname === item.to ? " is-active" : ""}`}
              aria-current={pathname === item.to ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="topbar__right">
        <Link to="/app/profile" className="topbar__me" aria-label="Your profile">
          <Avatar user={session.user} name={name} size={32} />
          <span className="topbar__email">{name || session.user.email}</span>
        </Link>
        <button className="button button--ghost button--small" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </div>
    </header>
  );
}
