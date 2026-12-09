import { isAbsolute, join } from "node:path";
export const REF = "refs/heads/codex/diagnostic-era-renewal-fresh-context-close-first-invalid-20261209";
export const ORIGIN = "https://localhost:58343";
export function assertHosted(env = process.env, platform = process.platform) {
  if (["DEBUG", "PWDEBUG", "PW_TEST_CONNECT_HEADERS", "NODE_OPTIONS", "NODE_EXTRA_CA_CERTS", "NODE_USE_ENV_PROXY"].some(k => Boolean(env[k])) || env.PW_TEST_REPORTER !== undefined || env.PW_TEST_CONNECT_EXPOSE_NETWORK !== undefined || env.NODE_TLS_REJECT_UNAUTHORIZED === "0" || (env.PW_TEST_CONNECT_WS_ENDPOINT && env.PW_TEST_CONNECT_WS_ENDPOINT !== "ws://127.0.0.1:33171/")) throw new Error("CARRIER_LOG_TRUST_OR_ENDPOINT_OVERRIDE_REFUSED");
  if (platform !== "linux" || env.CI !== "true" || env.GITHUB_ACTIONS !== "true" || env.RUNNER_ENVIRONMENT !== "github-hosted" || env.GITHUB_REPOSITORY !== "rthunborg/Kopplas" || env.GITHUB_EVENT_NAME !== "push" || env.GITHUB_REF !== REF || env.GITHUB_RUN_ATTEMPT !== "1" || env.GITHUB_JOB !== "recipient" || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") || !/^\d+$/.test(env.GITHUB_RUN_ID ?? "")) throw new Error("EXACT_HOSTED_PUSH_REQUIRED");
}
export function requireNativeBrowserEndpoint(env = process.env) {
  if (env.PW_TEST_CONNECT_WS_ENDPOINT !== "ws://127.0.0.1:33171/" || env.PW_TEST_REPORTER !== undefined || env.PW_TEST_CONNECT_EXPOSE_NETWORK !== undefined) {
    throw new Error("ONBOARDING_EXACT_BROWSER_ENDPOINT_REFUSED");
  }
}
export function runtimeRoot() {
  if (!process.env.RUNNER_TEMP || !isAbsolute(process.env.RUNNER_TEMP)) throw new Error("RUNNER_TEMP_REQUIRED");
  return join(process.env.RUNNER_TEMP, "era-native-recipient-20261204");
}
