import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";
import { Link } from "../lib/router.jsx";
import "./Landing.css";
import "./pages.css";

export default function NotFound() {
  return (
    <div className="landing">
      <SiteNav />
      <main className="lost">
        <svg className="lost__scene" viewBox="0 0 800 400" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
          <defs>
            <linearGradient id="lost-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#110c27" />
              <stop offset="0.6" stopColor="#4a3483" />
              <stop offset="1" stopColor="#f2708a" />
            </linearGradient>
          </defs>
          <rect width="800" height="400" fill="url(#lost-sky)" />
          <circle className="lost__sun" cx="400" cy="300" r="46" fill="#ffd39a" />
          <path d="M0 300 C 160 270 260 320 400 300 S 640 270 800 295 V400 H0Z" fill="#6c3a86" />
          <path d="M0 340 C 200 310 330 360 520 335 S 720 320 800 340 V400 H0Z" fill="#2a1d5c" />
        </svg>
        <div className="lost__copy">
          <p className="kicker">Error 404</p>
          <h1 className="lost__title">Off the map.</h1>
          <p className="lost__lead">This page drifted past the horizon. It may have moved, or the link may be mistyped.</p>
          <p className="lost__path">{window.location.pathname}</p>
          <div className="lost__actions">
            <Link to="/" className="hero-btn hero-btn--solid">Back to home</Link>
            <Link to="/app" className="hero-btn">Open the app</Link>
          </div>
        </div>
      </main>
      <SiteFooter compact />
    </div>
  );
}
