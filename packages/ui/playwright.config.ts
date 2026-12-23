import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "test",
  forbidOnly: !!process.env.CI,
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:4607" },
  webServer: {
    command: "bun test/serve-storybook.ts",
    url: "http://127.0.0.1:4607/index.json",
    reuseExistingServer: false,
  },
});
