import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assertHosted, requireNativeBrowserEndpoint, runtimeRoot, ORIGIN } from "./native-recipient-runtime-metadata.mjs";
import { LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_ROLE_KEY, LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET } from "../../../../app/tests/support/test-env";
import { appLocations, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
import { onboardingProject, onboardingTestMatch, requireOnboardingCaseSources } from "./onboarding-isolated-old-password-cases.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
requireOnboardingGuardAdmission();
assertHosted(); requireNativeBrowserEndpoint(); requireSingleDependencyGraph();
const { app, tooling } = appLocations();
requireOnboardingCaseSources(tooling);
const publicCertificate = JSON.parse(readFileSync(join(runtimeRoot(), "certificate.json"), "utf8")) as { spki: string };
if (!/^[A-Za-z0-9+/]{43}=$/.test(publicCertificate.spki) || process.env.NEXT_PUBLIC_APP_URL !== ORIGIN || LOCAL_SUPABASE_URL !== "http://127.0.0.1:54321") throw new Error("NATIVE_RECIPIENT_FIXED_CONFIG_REQUIRED");
export default defineConfig({
  tsconfig: join(app, "tsconfig.json"),
  testDir: ".", testMatch: [...onboardingTestMatch],
  workers: 1, fullyParallel: false, forbidOnly: true, retries: 0,
  timeout: 60_000, expect: { timeout: 15_000 },
  outputDir: join(runtimeRoot(), "private-runner"),
  reporter: [["./onboarding-isolated-old-password-closed-reporter.ts"]],
  use: { baseURL: ORIGIN, actionTimeout: 15_000, navigationTimeout: 30_000,
    trace: "off", video: "off", screenshot: "off", ignoreHTTPSErrors: false,
    serviceWorkers: "block", storageState: { cookies: [], origins: [] },
    launchOptions: { args: [`--ignore-certificate-errors-spki-list=${publicCertificate.spki}`] },
  },
  projects: [{ name: onboardingProject, use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    cwd: app, command: `node "${join(tooling, "tests/e2e/auth/native-recipient-loopback-https.mjs")}" serve`,
    // Owned public listener opens only after authenticated IPC backend-ready. TLS/app proof is the accountless preflight.
    port: 58343, timeout: 240_000, reuseExistingServer: false,
    stdout: "ignore", stderr: "ignore", gracefulShutdown: { signal: "SIGTERM", timeout: 12_000 },
    env: { NEXT_PUBLIC_APP_URL: ORIGIN, NEXT_PUBLIC_SUPABASE_URL: LOCAL_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: LOCAL_SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: LOCAL_SUPABASE_SERVICE_ROLE_KEY,
      TENANT_PROVISIONING_ATTESTATION_KEY_ID: LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID,
      TENANT_PROVISIONING_ATTESTATION_HMAC_SECRET: LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET,
      TENANT_PROVISIONING_ENABLED: "true", INVITATION_SEVEN_DAY_TEMPLATES_READY: "true" },
  },
});
