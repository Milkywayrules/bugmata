import { defineConfig, devices } from "@playwright/test";
import { PORTS } from "../../scripts/dev-env.ts";

export default defineConfig({
  testDir: "test",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORTS.web}`,
    // A half-shown dialog has too little contrast, and would fail by chance.
    contextOptions: { reducedMotion: "reduce" },
  },
  webServer: {
    command: "bun test/serve.ts",
    url: `http://localhost:${PORTS.web}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
