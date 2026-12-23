import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "test",
  forbidOnly: !!process.env.CI,
  use: { baseURL: "http://127.0.0.1:4607" },
  // Our cloud containers cannot download Firefox, so CI is the one that checks it.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    ...(process.env.CI ? [{ name: "firefox", use: { ...devices["Desktop Firefox"] } }] : []),
  ],
  webServer: {
    command: "bun test/serve-storybook.ts",
    url: "http://127.0.0.1:4607/index.json",
    reuseExistingServer: false,
  },
});
