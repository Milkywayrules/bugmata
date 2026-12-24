import { defineConfig } from "@playwright/test";
import { PORTS } from "../../scripts/dev-env.ts";

export default defineConfig({
  testDir: "test",
  forbidOnly: !!process.env["CI"],
  // CI runs the browser tests of all parts at once, and then the longest one here takes 30 seconds.
  timeout: 90_000,
  // Each test has a browser of its own.
  fullyParallel: true,
  webServer: {
    command: "bun test/serve.ts",
    url: `http://localhost:${PORTS.extensionTest}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
