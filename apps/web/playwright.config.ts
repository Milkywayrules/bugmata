import { defineConfig, devices } from "@playwright/test";
import { PORTS } from "../../scripts/dev-env.ts";

export default defineConfig({
  testDir: "test",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${PORTS.web}` },
  webServer: {
    command: "bun test/serve.ts",
    url: `http://localhost:${PORTS.web}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
