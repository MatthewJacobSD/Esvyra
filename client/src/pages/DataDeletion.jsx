import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";

export default function DataDeletion() {
  return (
    <>
      <SiteNav />
      <main className="container" style={{ padding: "4rem 1rem", maxWidth: 760 }}>
        <h1>Data deletion</h1>
        <p>To delete your account and data, contact support@esvyra.com. Workspace owners can delete a workspace from the Workspace page, which removes its members, uploads history and activity log.</p>
      </main>
      <SiteFooter />
    </>
  );
}
