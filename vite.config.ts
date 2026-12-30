import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    port: 5176,
    strictPort: true,
    proxy: {
      "/api/codex-agent/v1/library/presentation-templates": {
        target: process.env.CHATALLIN_WORK_TARGET || "http://127.0.0.1:8194",
        changeOrigin: false,
        rewrite: (path) => path.replace(/^\/api\/codex-agent/, ""),
      },
      "/api": { target: process.env.DEERFLOW_PROXY_TARGET || "http://127.0.0.1:8001", changeOrigin: false },
    },
  },
});
