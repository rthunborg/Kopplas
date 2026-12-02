/** Dedicated default-off field evidence config; --list has no runtime effects. */
import { defineConfig, devices } from "@playwright/test";
import {
  LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_ROLE_KEY,
  LOCAL_TEST_BOOKING_CONFLICT_KEY_ID, LOCAL_TEST_BOOKING_CONFLICT_SECRET,
} from "./tests/support/test-env";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "shared-field-surfaces.e2e.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  outputDir: "test-results/shared-fields-private",
  reporter: [["list"], ["json", { outputFile: "test-results/shared-fields-native.private.json" }]],
  // Only the existing preload handshake; no unrelated Auth/global fixture or .auth file.
  globalSetup: "./tests/support/job-events-fetch-fault.cjs",
  use: { baseURL: "http://127.0.0.1:3100", actionTimeout: 15_000, navigationTimeout: 30_000,
    trace: "off", video: "off", screenshot: "off" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node node_modules/next/dist/bin/next build && node --require ./tests/support/job-events-fetch-fault.cjs node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100", timeout: 240_000, reuseExistingServer: false,
    env: {
      NODE_DISABLE_COMPILE_CACHE: "1", NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_SUPABASE_URL: LOCAL_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: LOCAL_SUPABASE_ANON_KEY,
      NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3100",
      SUPABASE_SERVICE_ROLE_KEY: LOCAL_SUPABASE_SERVICE_ROLE_KEY,
      BOOKING_CONFLICT_ATTESTATION_KEY_ID: LOCAL_TEST_BOOKING_CONFLICT_KEY_ID,
      BOOKING_CONFLICT_ATTESTATION_HMAC_SECRET: LOCAL_TEST_BOOKING_CONFLICT_SECRET,
      E2E_JOB_EVENTS_FETCH_FAULT_STARTUP: "true",
      E2E_JOB_EVENTS_FETCH_FAULT_OWNER_PID: String(process.pid),
    },
  },
});
