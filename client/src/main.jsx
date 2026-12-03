import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SpeedInsights } from "@vercel/speed-insights/react";
import App from "./App.jsx";
import CommandPalette from "./components/feedback/CommandPalette.jsx";
import Toaster from "./components/feedback/Toaster.jsx";
import { ConfirmHost } from "./components/feedback/confirm.jsx";
import { installEffects } from "./components/feedback/effects.js";
import "./index.css";
import "./components/brand/brand.css";
import "./components/feedback/feedback.css";
import "./styles/themes.css";

installEffects();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
    <Toaster />
    <CommandPalette />
    <ConfirmHost />
    <SpeedInsights />
  </StrictMode>,
);
