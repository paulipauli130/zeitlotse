import { defineConfig, devices } from "@playwright/test";

// With a database the tests can sign in; without one those tests are skipped.
const database = process.env.TEST_DATABASE_URL;
const address = "--hostname 127.0.0.1 --port 3100";
process.env.E2E_SETUP_KEY ??= "e".repeat(64);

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
  // The employer mode applies to the whole installation, so its test waits for the others.
  projects: [{ name: "app", testIgnore: "employer.spec.ts" }, { name: "employer", testMatch: "employer.spec.ts", dependencies: ["app"] }],
  webServer: {
    command: database ? "node tests/e2e/server.mjs " + address : "npm run dev -- " + address,
    url: "http://127.0.0.1:3100/login",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ...(database ? { TEST_DATABASE_URL: database, E2E_SETUP_KEY: process.env.E2E_SETUP_KEY } : {}),
      DATABASE_URL: "postgresql://zeitlotse:build-only@127.0.0.1:5432/zeitlotse",
      AUTH_SECRET: "build-only-secret-not-for-runtime-use-0123456789",
      BETTER_AUTH_URL: "http://127.0.0.1:3100",
      WEBAUTHN_RP_ID: "127.0.0.1",
    },
  },
});
