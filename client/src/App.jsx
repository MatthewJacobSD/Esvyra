import { useLocation } from "./lib/router.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Landing from "./pages/Landing.jsx";

export default function App() {
  const { pathname } = useLocation();

  if (pathname === "/login") return <AuthPage mode="login" />;
  if (pathname === "/signup") return <AuthPage mode="signup" />;
  if (pathname.startsWith("/app")) return <Dashboard />;
  return <Landing />;
}
