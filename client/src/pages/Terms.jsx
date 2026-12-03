import SiteFooter from "../components/SiteFooter.jsx";
import SiteNav from "../components/SiteNav.jsx";

export default function Terms() {
  return (
    <>
      <SiteNav />
      <main className="container" style={{ padding: "4rem 1rem", maxWidth: 760 }}>
        <h1>Terms of service</h1>
        <p>By using Esvyra you agree to use it lawfully and to keep your account secure. The service is provided as-is. Paid plans renew according to the selected billing interval.</p>
        <h2>Acceptable use</h2>
        <p>Do not upload unlawful or infringing content. You are responsible for the files your team uploads.</p>
        <h2>Billing</h2>
        <p>Subscriptions can be changed or cancelled through the billing portal.</p>
      </main>
      <SiteFooter />
    </>
  );
}
