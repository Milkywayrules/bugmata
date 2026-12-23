import tailwind from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { devEnv, PORTS } from "../../scripts/dev-env.ts";
import { securityHeaders } from "./security-headers.ts";

// The API answers on the same address, as it does on a real server.
const proxy = { "/api": `http://127.0.0.1:${PORTS.api}` };

const { S3_ENDPOINT, S3_BUCKET } = devEnv();

export default defineConfig({
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwind()],
  server: { port: PORTS.web, strictPort: true, proxy },
  // The browser tests use this server, so they also prove that the headers fit.
  preview: {
    port: PORTS.web,
    strictPort: true,
    proxy,
    headers: securityHeaders(`${S3_ENDPOINT}/${S3_BUCKET}/`),
  },
  build: { assetsInlineLimit: 0 },
});
