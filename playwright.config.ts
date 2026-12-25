import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    // For environments with a preinstalled browser of another version.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100/login",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      DATABASE_URL: "postgresql://zeitlotse:build-only@127.0.0.1:5432/zeitlotse",
      AUTH_SECRET: "build-only-secret-not-for-runtime-use-0123456789",
      BETTER_AUTH_URL: "http://127.0.0.1:3100",
      WEBAUTHN_RP_ID: "127.0.0.1",
    },
  },
});
