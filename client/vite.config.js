import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const serverDir = fileURLToPath(new URL("../server", import.meta.url));

export default defineConfig(({ mode }) => {
  // Read PORT from server/.env so the proxy always targets the running API.
  const serverEnv = loadEnv(mode, serverDir, "");
  const apiPort = serverEnv.PORT || 3001;

  return {
    plugins: [react()],
    server: {
      port: 5173,
      // In development, /api calls go to the Node server.
      proxy: {
        "/api": `http://localhost:${apiPort}`,
      },
    },
  };
});
