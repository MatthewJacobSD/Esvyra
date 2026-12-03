import { createServer } from "node:http";
import { createApp } from "./app.js";
import { prisma } from "./db.js";
import { startWorker } from "./scheduler/service.js";
import { attachRealtime } from "./realtime.js";

const port = Number(process.env.PORT ?? 3001);
const app = createApp();
const server = createServer(app);
attachRealtime(server);

server.listen(port, () => {
  console.log(`[server] listening on http://localhost:${port}`);
});

// Publishes due posts every minute. Set SCHEDULER_WORKER=off on extra instances.
const worker = startWorker();

async function shutdown(signal) {
  console.log(`[server] ${signal} received, shutting down`);
  if (worker) clearInterval(worker);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
