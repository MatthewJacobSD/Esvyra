import { SALES_CONTACT_URL } from "@esvyra/shared/plans";
import { Link, useLocation } from "../lib/router.jsx";
import { useSession } from "../lib/useSession.js";
import "./site.css";

// Site footer. `compact` shows only the slim bottom row (used inside the app).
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
              <Link to="/" className="footer__wordmark" aria-label="Esvyra home">
                Esvyra<em>.</em>
              </Link>
              <p>Engage, Strategize, Visualize, Yield, Report, Automate. One workspace for every client campaign.</p>
            </div>
            <div className="footer__groups">
              <div className="footer__col">
                <h2 className="footer__heading">Product</h2>
                <ul>
                  <li><a className="ulink" href={section("method")}>Method</a></li>
                  <li><a className="ulink" href={section("demo")}>Live demo</a></li>
                  <li><a className="ulink" href={section("features")}>Features</a></li>
                  <li><a className="ulink" href={section("pricing")}>Pricing</a></li>
                </ul>
              </div>
              <div className="footer__col">
                <h2 className="footer__heading">Account</h2>
                <ul>
                  {session ? (
                    <>
                      <li><Link className="ulink" to="/app">Workspace</Link></li>
                      <li><Link className="ulink" to="/app/profile">Profile</Link></li>
                    </>
                  ) : (
                    <>
                      <li><Link className="ulink" to="/login">Log in</Link></li>
                      <li><Link className="ulink" to="/signup">Sign up</Link></li>
                    </>
                  )}
                </ul>
              </div>
              <div className="footer__col">
                <h2 className="footer__heading">Company</h2>
                <ul>
                  <li><Link className="ulink" to="/about">About</Link></li>
                  <li><a className="ulink" href={SALES_CONTACT_URL}>Sales</a></li>
                  <li><a className="ulink" href="mailto:support@esvyra.com">Support</a></li>
                </ul>
              </div>
            </div>
          </div>
        )}
        <div className="footer__bottom">
          <span>© {year} Esvyra · Campaign operations</span>
          <nav className="footer__legal" aria-label="Legal">
            <a className="ulink" href="/privacy">Privacy</a>
            <a className="ulink" href="/terms">Terms</a>
            <a className="ulink" href="mailto:support@esvyra.com">Contact</a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
