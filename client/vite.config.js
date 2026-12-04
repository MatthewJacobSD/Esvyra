import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const serverDir = fileURLToPath(new URL("../server", import.meta.url));

export default defineConfig(({ mode }) => {
  // Read PORT from server/.env so the proxy always targets the running API.
  const serverEnv = loadEnv(mode, serverDir, "");
  const api = `http://localhost:${serverEnv.PORT || 3001}`;

  return {
    plugins: [react()],
    build: { chunkSizeWarningLimit: 600 },
    server: {
      port: 5173,
      // In development, /api and the /ws socket go to the Node server.
      proxy: {
        "/api": api,
        "/ws": { target: api, ws: true },
      },
    },
  };
});
