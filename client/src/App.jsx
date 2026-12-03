import { lazy, Suspense } from "react";
import { PageLoader } from "./components/brand/Loader.jsx";
import { useLocation } from "./lib/router.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import Landing from "./pages/Landing.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";
import Privacy from "./pages/Privacy.jsx";
import Terms from "./pages/Terms.jsx";
import Cookies from "./pages/Cookies.jsx";
import DataDeletion from "./pages/DataDeletion.jsx";

// App and secondary pages load on demand, behind the animated loader.
const About = lazy(() => import("./pages/About.jsx"));
const NotFound = lazy(() => import("./pages/NotFound.jsx"));
const Dashboard = lazy(() => import("./pages/app/Dashboard.jsx"));
const Clients = lazy(() => import("./pages/app/Clients.jsx"));
const Integrations = lazy(() => import("./pages/app/Integrations.jsx"));
const Automations = lazy(() => import("./pages/app/Automations.jsx"));
const Scheduler = lazy(() => import("./pages/app/Scheduler.jsx"));
const Revenue = lazy(() => import("./pages/app/Revenue.jsx"));
const Workspace = lazy(() => import("./pages/app/Workspace.jsx"));
const Profile = lazy(() => import("./pages/app/Profile.jsx"));
const Team = lazy(() => import("./pages/app/Team.jsx"));
const Submissions = lazy(() => import("./pages/app/Submissions.jsx"));
const Campaigns = lazy(() => import("./pages/app/Campaigns.jsx"));
const Tasks = lazy(() => import("./pages/app/Tasks.jsx"));
const Creators = lazy(() => import("./pages/app/Creators.jsx"));
const Payouts = lazy(() => import("./pages/app/Payouts.jsx"));
const Organisations = lazy(() => import("./pages/app/Organisations.jsx"));
const Devices = lazy(() => import("./pages/app/Devices.jsx"));
const Onboarding = lazy(() => import("./pages/app/Onboarding.jsx"));
const Chat = lazy(() => import("./pages/app/Chat.jsx"));

const ROUTES = {
  "/": Landing,
  "/about": About,
  "/login": () => <AuthPage mode="login" />,
  "/signup": () => <AuthPage mode="signup" />,
  "/forgot-password": () => <AuthPage mode="forgot" />,
  "/reset-password": ResetPassword,
  "/privacy": Privacy,
  "/terms": Terms,
  "/cookies": Cookies,
  "/data-deletion": DataDeletion,
  "/app": Dashboard,
  "/app/clients": Clients,
  "/app/integrations": Integrations,
  "/app/automations": Automations,
  "/app/scheduler": Scheduler,
  "/app/revenue": Revenue,
  "/app/team": Team,
  "/app/submissions": Submissions,
  "/app/campaigns": Campaigns,
  "/app/tasks": Tasks,
  "/app/creators": Creators,
  "/app/payouts": Payouts,
  "/app/organisations": Organisations,
  "/app/devices": Devices,
  "/app/onboarding": Onboarding,
  "/app/chat": Chat,
  "/app/workspace": Workspace,
  "/app/profile": Profile,
};

export default function App() {
  const { pathname } = useLocation();
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const Page = ROUTES[path] ?? NotFound;
  return (
    <Suspense fallback={<div className="boot"><PageLoader /></div>}>
      <Page />
    </Suspense>
  );
}
