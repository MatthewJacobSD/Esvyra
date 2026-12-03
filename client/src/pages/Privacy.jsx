import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";

export default function Privacy() {
  return (
    <>
      <SiteNav />
      <main className="container" style={{ padding: "4rem 1rem", maxWidth: 760 }}>
        <h1>Privacy policy</h1>
        <p>Esvyra stores the account, workspace, upload and billing information needed to run the service. We do not sell personal data. Uploads go to your connected Google Drive. You can request deletion of your account and data at any time.</p>
        <h2>Data we store</h2>
        <p>Account details, workspace membership, uploads, audit events and billing records.</p>
        <h2>Your rights</h2>
        <p>You can access, correct or delete your data. Contact support@esvyra.com.</p>
      </main>
      <SiteFooter />
    </>
  );
}
