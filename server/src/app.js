import cors from "cors";
import express from "express";
import { PLANS, YEARLY_DISCOUNT } from "@esvyra/shared/plans";
import { prisma } from "./db.js";

export function createApp() {
  const app = express();

  app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173" }));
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

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Express 5 forwards rejected promises here.
  app.use((err, _req, res, _next) => {
    console.error("[error]", err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
