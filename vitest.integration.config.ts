import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Runs the real route handlers against a disposable PostgreSQL database (TEST_DATABASE_URL).
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
