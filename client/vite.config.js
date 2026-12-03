import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development, /api calls go to the Node server.
    proxy: {
      "/api": "http://localhost:3001",
    },
  },
});
