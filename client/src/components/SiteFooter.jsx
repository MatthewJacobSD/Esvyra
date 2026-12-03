import { SALES_CONTACT_URL } from "@esvyra/shared/plans";
import { Link, useLocation } from "../lib/router.jsx";
import { useSession } from "../lib/useSession.js";
import "./site.css";

// Site footer. `compact` shows only the bottom row (used inside the app).
export default function SiteFooter({ compact = false }) {
  const { pathname } = useLocation();
  const session = useSession();
  const year = new Date().getFullYear();
  const section = (id) => (pathname === "/" ? `#${id}` : `/#${id}`);

  return (
    <footer className={`footer${compact ? " footer--compact" : ""}`}>
      <div className="container">
        {!compact && (
          <div className="footer__top">
            <div className="footer__about">
              <Link to="/" className="nav__brand">
                <span className="nav__logo">E</span> Esvyra
              </Link>
              <p>Engage, Strategize, Visualize, Yield, Report, Automate. One workspace for every client campaign.</p>
            </div>
            <div className="footer__col">
              <h2 className="footer__heading">Product</h2>
              <ul>
                <li><a href={section("method")}>The ESVYRA method</a></li>
                <li><a href={section("features")}>Features</a></li>
                <li><a href={section("pricing")}>Pricing</a></li>
              </ul>
            </div>
            <div className="footer__col">
              <h2 className="footer__heading">Account</h2>
              <ul>
                {session ? (
                  <>
                    <li><Link to="/app">Your workspace</Link></li>
                    <li><Link to="/app/profile">Profile</Link></li>
                  </>
                ) : (
                  <>
                    <li><Link to="/login">Log in</Link></li>
                    <li><Link to="/signup">Create an account</Link></li>
                    <li><Link to="/forgot-password">Forgot password</Link></li>
                  </>
                )}
              </ul>
            </div>
            <div className="footer__col">
              <h2 className="footer__heading">Company</h2>
              <ul>
                <li><a href={SALES_CONTACT_URL}>Contact sales</a></li>
                <li><a href="mailto:support@esvyra.com">Support</a></li>
              </ul>
            </div>
          </div>
        )}
        <div className="footer__bottom">
          <span>© {year} Esvyra. All rights reserved.</span>
          <nav className="footer__legal" aria-label="Legal">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="mailto:support@esvyra.com">Contact</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
