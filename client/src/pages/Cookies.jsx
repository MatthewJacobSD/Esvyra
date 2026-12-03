import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";

export default function Cookies() {
  return (
    <>
      <SiteNav />
      <main className="container" style={{ padding: "4rem 1rem", maxWidth: 760 }}>
        <h1>Cookie policy</h1>
        <p>Esvyra uses essential cookies and local storage to keep you signed in and remember your workspace and theme. No advertising or tracking cookies are used.</p>
      </main>
      <SiteFooter />
    </>
  );
}
