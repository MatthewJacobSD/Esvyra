import { useLocation } from "./lib/router.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import Automations from "./pages/Automations.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Landing from "./pages/Landing.jsx";
import Profile from "./pages/Profile.jsx";
import ResetPassword from "./pages/ResetPassword.jsx";

export default function App() {
  const { pathname } = useLocation();

  if (pathname === "/login") return <AuthPage mode="login" />;
  if (pathname === "/signup") return <AuthPage mode="signup" />;
  if (pathname === "/forgot-password") return <AuthPage mode="forgot" />;
  if (pathname === "/reset-password") return <ResetPassword />;
  if (pathname === "/app/profile") return <Profile />;
  if (pathname === "/app/automations") return <Automations />;
  if (pathname.startsWith("/app")) return <Dashboard />;
  return <Landing />;
}
