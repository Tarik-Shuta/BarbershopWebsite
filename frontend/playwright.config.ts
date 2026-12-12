import { defineConfig, devices } from "@playwright/test";
import { BACKEND_PORT, FRONTEND_PORT, FRONTEND_URL, backendEnv } from "./e2e/env.ts";

// Needs Postgres on localhost:54329 (see "npm run e2e:db") or E2E_DATABASE_URL.
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // The tests share one database and build on each other's bookings.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: FRONTEND_URL,
    locale: "bs-BA",
    // Far from the shop, so anything that slips into the browser's own zone shows up.
    timezoneId: "America/New_York",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npx tsx src/server.ts",
      cwd: "../backend",
      url: `http://localhost:${BACKEND_PORT}/api/health`,
      env: backendEnv,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite --port ${FRONTEND_PORT} --strictPort`,
      url: FRONTEND_URL,
      env: { API_PROXY_TARGET: `http://localhost:${BACKEND_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
