import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { PLANS, YEARLY_DISCOUNT } from "@esvyra/shared/plans";
import { prisma } from "./db.js";
import { HttpError } from "./lib/errors.js";
import { account } from "./routes/account.js";
import { billing } from "./routes/billing.js";
import { driveCallback, workspaceDrive } from "./routes/drive.js";
import { files, submissions } from "./routes/submissions.js";
import { stripeWebhook } from "./routes/stripeWebhook.js";
import { team } from "./routes/team.js";
import { scheduler, schedulerMedia } from "./routes/scheduler.js";
import { tasks } from "./routes/tasks.js";
import { creators } from "./routes/creators.js";
import { agent, devices } from "./routes/devices.js";
import { chat } from "./routes/chat.js";
import { integrations } from "./routes/integrations.js";
import { accountCallback, accounts } from "./routes/accounts.js";
import { workflows } from "./routes/workflows.js";
import { toOrigin } from "./lib/appUrl.js";

// The built React app. Present after `npm run build`; absent in local dev,
// where Vite serves the client on its own port.
const clientDist = fileURLToPath(new URL("../../client/dist", import.meta.url));

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });

  // CSRF: state-changing requests must come from an allowed origin.
  // CLIENT_ORIGIN may list several origins separated by commas, with or without
  // "https://" and trailing slashes. The app's own APP_URL is always allowed,
  // because the Vercel site proxies /api to this server from that origin.
  const allowedOrigins = [...(process.env.CLIENT_ORIGIN ?? "http://localhost:5173").split(","), process.env.APP_URL ?? ""]
    .map(toOrigin)
    .filter(Boolean);
  if (process.env.NODE_ENV !== "production") {
    allowedOrigins.push("http://localhost:5173", "http://127.0.0.1:5173");
  }
  app.use((req, res, next) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
    if (!req.path.startsWith("/api")) return next();
    // Webhooks and server-to-server calls have no Origin; allow if no Origin and no Referer.
    const origin = req.get("origin");
    const referer = req.get("referer");
    if (!origin && !referer) return next();
    const requestOrigin = origin || (referer ? new URL(referer).origin : null);
    if (requestOrigin && allowedOrigins.includes(requestOrigin)) return next();
    return res.status(403).json({ error: "Cross-site request blocked" });
  });
  app.use(cors({ origin: allowedOrigins }));

  // Stripe needs the raw body to check signatures, so mount before express.json().
  app.use("/api/stripe/webhook", stripeWebhook);

  app.use(express.json());

  // Liveness: the process is up.
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Readiness: the database answers.
  app.get("/api/health/db", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok", database: "connected" });
    } catch (err) {
      console.error("[health/db] database check failed:", err.message);
      res.status(503).json({ status: "error", database: "unreachable" });
    }
  });

  app.get("/api/plans", (_req, res) => {
    res.json({ yearlyDiscount: YEARLY_DISCOUNT, plans: PLANS });
  });

  app.use("/api/workspaces/:workspaceId/billing", billing);
  app.use("/api/workspaces/:workspaceId/drive", workspaceDrive);
  app.use("/api/workspaces/:workspaceId/submissions", submissions);
  app.use("/api/workspaces/:workspaceId/tasks", tasks);
  app.use("/api/workspaces/:workspaceId/creators", creators);
  app.use("/api/workspaces/:workspaceId/devices", devices);
  app.use("/api/workspaces/:workspaceId/chat", chat);
  app.use("/api/workspaces/:workspaceId/integrations", integrations);
  app.use("/api/workspaces/:workspaceId/accounts", accounts);
  app.use("/api/workspaces/:workspaceId/workflows", workflows);
  app.use("/api/workspaces/:workspaceId/scheduler", scheduler);
  app.use("/api/workspaces/:workspaceId", team);
  app.use("/api/scheduler/media", schedulerMedia);
  app.use("/api/drive", driveCallback);
  app.use("/api/accounts", accountCallback);
  app.use("/api/agent", agent);
  app.use("/api/files", files);
  app.use("/api", account);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  if (existsSync(clientDist)) {
    // Hashed assets can be cached forever; index.html must always be fresh.
    app.use(
      express.static(clientDist, {
        index: false,
        setHeaders(res, path) {
          if (path.includes("/assets/")) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      }),
    );
    // Client-side routes (/login, /app/profile, ...) all load the SPA shell.
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile("index.html", { root: clientDist });
    });
  }

  // Express 5 forwards rejected promises here.
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError || err.name === "GoogleError") {
      return res.status(err.status).json({ error: err.message });
    }
    console.error("[error]", err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
