import tailwind from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { PORTS } from "../../scripts/dev-env.ts";

// The API answers on the same address, as it does on a real server.
const proxy = { "/api": `http://127.0.0.1:${PORTS.api}` };

export default defineConfig({
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwind()],
  server: { port: PORTS.web, strictPort: true, proxy },
  preview: { port: PORTS.web, strictPort: true, proxy },
});
