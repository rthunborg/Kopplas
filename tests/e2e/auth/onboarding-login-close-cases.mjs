import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const recoveryFile = "onboarding-login-close-native.e2e.spec.ts";
const nativeStates = ["passed", "failed", "timedOut", "skipped", "interrupted"];
export const onboardingCases = Object.freeze([Object.freeze({
  id:"SYNTHETIC_UPDATED_RECIPIENT_LOGIN_CLOSE_DIAGNOSTIC",file:recoveryFile,prefix:"ERA_LOGIN_CLOSE_PROVED:",
  steps:Object.freeze(["FIXTURE_SEEDED", "LOGIN_AND_ROLE_VERIFIED", "GUARDED_CLOSE_RETURNED", "OWNED_FIXTURE_ABSENT"])
})]);
export const onboardingTestMatch = Object.freeze([recoveryFile]);
export const onboardingProject = "chromium";
const sourcePins = Object.freeze({
  "tests/e2e/auth/receiver-boundary-preflight.ts": [
    6359,
    "3fc647fef7ad835156a93946a17f236e271fa876929ff2e55bbcc5d07a8219f4"
  ],
  "tests/e2e/auth/receiver-boundary.mjs": [
    7902,
    "293f2a0272d22949b7638953c29b9b8875dafb02b94f2f4b3146fb0a92eca2e3"
  ],
  "tests/e2e/auth/native-recipient-auth-page-guard.mjs": [
    26835,
    "0350455d0228b9e71ba35471e0d42a634a4e77b735cd1981b6f25c3f8e86c883"
  ],
  "tests/e2e/auth/native-recipient-exact-app.mjs": [
    7145,
    "2318d44087471673c57d265aa2efeb3986bfbb3b78fded4bf2351acecb2ef6bb"
  ],
  "tests/e2e/auth/native-recipient-runtime-metadata.mjs": [
    1665,
    "b853aeebd39d8ed652104622a328aa6f95c86b476a9a06522fda300f6e8a997e"
  ],
  "tests/e2e/auth/onboarding-build-policy.mjs": [
    6337,
    "b3e24492b70198f36dccf544ab7efc0bc97029d7a90edf2a6f64328074e95ee6"
  ],
  "tests/e2e/auth/onboarding-local-profile.mjs": [
    2169,
    "6633cacd76f2f950eb250045ca9b9681b9547f438d4a66c84536adbae35e8126"
  ],
  "tests/e2e/auth/onboarding-local-recovery.html": [
    619,
    "630a7d956d45573b98ce181b5f85aab58447b5a6d35f33e7a2c36cfc2fecef96"
  ],
  "tests/e2e/auth/onboarding-native-admission.mjs": [
    144,
    "dc61e89277523470916615ca5de3ef239c74c72faa74c1e0855c8cfd181ddff8"
  ],
  "tests/e2e/auth/onboarding-native-closed-reporter.ts": [
    5940,
    "e73e1c2415b5f18547a9df85c424d5330af4e692aff1f6f2db6aa48f8cf871a9"
  ],
  "tests/e2e/auth/onboarding-owned-issuer.ts": [
    7037,
    "34fc8c4ccfdee65f91c97b957d7677276b90e2876cc00f7cfb1e8f021a63e429"
  ],
  "tests/e2e/auth/onboarding-renewal-native.e2e.spec.ts": [
    44159,
    "4b68cd5bcc5ee5dfaf1b2bd12be9935397c5fec4823f23201723330e287084fd"
  ],
  "tests/e2e/auth/onboarding-root-denial.mjs": [
    4235,
    "078c20f509ea6549ab658584bc3d09bfa791767182b3267ea69311234fa7975c"
  ],
  "tests/e2e/auth/playwright.native-recipient-https.config.ts": [
    2982,
    "7581e92d4c8c24109812212d24b77416a8692bf57e19f291555ce758add48c4c"
  ],
  "tests/e2e/auth/renewal-age-owned-fixture.sql": [
    8952,
    "55c773c4bc5c20ee3259f383032f59fe3556e3e91d5b6eb0ad23429339bea57a"
  ],
  "tests/e2e/auth/renewal-auth-source-chain.json": [
    1347,
    "bb5e4791d974fa8ab171310ae25e8557c601e046c4cb3be63cbd6961b11a5f6a"
  ],
  "tests/e2e/auth/renewal-closed-proof.mjs": [
    4486,
    "907ba9bd480f84a8271dc14eef2c794278ec3f924da7e1d0a29f9dd03dc36736"
  ],
  "tests/e2e/auth/renewal-isolated-status.sql": [
    4584,
    "46ee1ce2eac8a62266c4a447f091941e739d29bc2c2451c09fd4f2713fd26fbe"
  ],
  "tests/e2e/auth/renewal-runtime-source.mjs": [
    6941,
    "97d095c092ec12f3c66d1754a806e1462fdfa0ebee24f3abcd4bd713d851e3aa"
  ],
  "tests/factories/platform-operators.ts": [
    62220,
    "cdf0bfb48d5b0ad7806f7bf7c8fa116ea189325ef7b5deec849c86dbb331c5e7"
  ],
  "tests/e2e/auth/native-recipient-network-fixture.ts": [
    3314,
    "14b37663cba29679a5b6a369b67c27f41570fc80f4e42ba99068d3424ede7979"
  ],
  "tests/e2e/auth/native-recipient-carrier.pure.test.mjs": [
    4062,
    "9ae2c3fff41b84220e05634e5b98f4d88a243236eceaf4ac184882c5cb90bc43"
  ],
  "tests/e2e/auth/onboarding-login-close-native.e2e.spec.ts": [
    15150,
    "9e666192144038f91466451d1f91cca9719a93a3fbb5eadff21d31a61302e165"
  ],
  "tests/e2e/auth/onboarding-login-close-closed-reporter.ts": [
    5812,
    "2419f9ae2b32760601e9a368fbcd5d6c1acf21572586fc4be899b27d5f906d55"
  ]
});

const need = (condition, code) => { if (!condition) throw new Error(code); };

export function requireOnboardingCaseSources(tooling) {
  for (const [file, [bytes, digest]] of Object.entries(sourcePins)) {
    const raw = Buffer.from(readFileSync(join(tooling, file), "utf8").replaceAll("\r\n", "\n"));
    need(raw.length === bytes && createHash("sha256").update(raw).digest("hex") === digest, "ONBOARDING_CASE_SOURCE_REFUSED");
  }
}

export function requireOnboardingCaseListing(report) {
  need(Array.isArray(report?.errors) && report.errors.length === 0 && Array.isArray(report.suites), "ONBOARDING_LIST_REFUSED");
  const found = new Set();
  function visit(suites) {
    for (const suite of suites) {
      for (const spec of suite.specs ?? []) {
        const row = onboardingCases.find(item => item.id === spec.title && item.file === spec.file);
        need(row && !found.has(row.id) && spec.tests?.length === 1, "ONBOARDING_EXACT_CASE_LIST_REFUSED");
        const test = spec.tests[0];
        need(test.projectName === onboardingProject && test.expectedStatus === "passed" && Array.isArray(test.results)
          && test.results.length === 0, "ONBOARDING_LIST_PROJECT_OR_EXECUTION_REFUSED");
        found.add(row.id);
      }
      if (suite.suites) visit(suite.suites);
    }
  }
  visit(report.suites);
  need(found.size === onboardingCases.length, "ONBOARDING_MISSING_CASE_REFUSED");
  return onboardingCases.map(item => item.id);
}

export function selectOnboardingNativeCase(test, tooling) {
  const item = onboardingCases.find(row => row.id === test.title && join(tooling, "tests/e2e/auth", row.file) === test.location.file);
  if (!item || test.parent.project()?.name !== onboardingProject || test.expectedStatus !== "passed") {
    throw new Error("ONBOARDING_NATIVE_CASE_REFUSED");
  }
  return item;
}

export function observeOnboardingCase(item) {
  need(onboardingCases.includes(item), "ONBOARDING_OBSERVER_CASE_REFUSED");
  const seen = new Set();
  let invalid = false;
  let finished = false;
  return {
    observe(category, title, failed) {
      if (category !== "test.step" || typeof title !== "string" || !title.startsWith(item.prefix)) return;
      const marker = title.slice(item.prefix.length);
      if (finished || failed || (marker !== "OWNED_FIXTURE_ABSENT" && marker !== item.steps[seen.size]) || seen.has(marker) || seen.has("OWNED_FIXTURE_ABSENT")) { invalid = true; return; }
      seen.add(marker);
    },
    finish({ status, retry, duration, errorCount, attachmentCount }) {
      need(!finished, "ONBOARDING_DUPLICATE_NATIVE_RESULT");
      finished = true;
      const nativeStatus = nativeStates.includes(status) ? status : "unavailable";
      const shape = retry === 0 && Number.isInteger(duration) && duration >= 0 && duration <= 735_000
        && errorCount === 0 && attachmentCount === 0 && nativeStatus !== "unavailable";
      const assertions = Object.fromEntries(item.steps.map(marker => [marker, seen.has(marker)]));
      return Object.freeze({ fixedId: item.id, nativeStatus, retry0: retry === 0,
        durationMs: shape ? duration : null, assertions: Object.freeze(assertions),
        passed: shape && !invalid && nativeStatus === "passed" && item.steps.every(marker => seen.has(marker)) });
    },
  };
}
const FIRST_CLOSE_ANNOTATION = "ERA_ISOLATED_LOGIN_CLOSE_FIRST_REFUSAL";
const SELECTED_PREFIX = "POST_SAVE_FRESH_CLOSE_GUARD_INVALID_BEFORE_BEGIN_CLOSE_FETCH_REFUSAL:";
const REFUSAL_FAMILIES = Object.freeze(["FOREIGN_FRAME", "RESPONSE_STAGE", "INVALID_URL", "APP_STATIC_NAMESPACE_QUERY", "APP_STATIC_NAMESPACE", "APP_NOTIFICATIONS", "APP_LOGIN", "APP_LANDING", "APP_ADMIN_USERS", "APP_MEMBER_DETAIL", "APP_FIXED_AUTH_ROUTE", "APP_OTHER_PATH", "AUTH_PASSWORD_OPTIONS", "AUTH_PASSWORD_POST", "AUTH_OTHER", "OUTSIDE_ORIGIN", "UNAVAILABLE", "APP_CUSTOMERS_GET_EMPTY", "APP_CUSTOMERS_GET_RSC", "APP_CUSTOMERS_GET_OTHER_QUERY", "APP_CUSTOMERS_OTHER_METHOD", "APP_CALCULATIONS_GET_EMPTY", "APP_CALCULATIONS_GET_RSC", "APP_CALCULATIONS_GET_OTHER_QUERY", "APP_CALCULATIONS_OTHER_METHOD", "APP_QUOTES_GET_EMPTY", "APP_QUOTES_GET_RSC", "APP_QUOTES_GET_OTHER_QUERY", "APP_QUOTES_OTHER_METHOD", "APP_JOBS_GET_EMPTY", "APP_JOBS_GET_RSC", "APP_JOBS_GET_OTHER_QUERY", "APP_JOBS_OTHER_METHOD", "APP_SCHEDULING_GET_EMPTY", "APP_SCHEDULING_GET_RSC", "APP_SCHEDULING_GET_OTHER_QUERY", "APP_SCHEDULING_OTHER_METHOD", "APP_TIME_REPORTS_GET_EMPTY", "APP_TIME_REPORTS_GET_RSC", "APP_TIME_REPORTS_GET_OTHER_QUERY", "APP_TIME_REPORTS_OTHER_METHOD", "APP_FILES_GET_EMPTY", "APP_FILES_GET_RSC", "APP_FILES_GET_OTHER_QUERY", "APP_FILES_OTHER_METHOD", "APP_SETTINGS_GET_EMPTY", "APP_SETTINGS_GET_RSC", "APP_SETTINGS_GET_OTHER_QUERY", "APP_SETTINGS_OTHER_METHOD", "APP_FAVICON_GET_EMPTY", "APP_FAVICON_GET_RSC", "APP_FAVICON_GET_OTHER_QUERY", "APP_FAVICON_OTHER_METHOD"]);

export function createLoginCloseObserver(info) {
  const row = { type: FIRST_CLOSE_ANNOTATION, description: "NOT_OBSERVED" };
  try { info.annotations.push(row); } catch { /* diagnostic only */ }
  let seen = false;
  return point => {
    if (seen || typeof point !== "string" || !point.startsWith(SELECTED_PREFIX)) return;
    seen = true;
    const value = point.slice(SELECTED_PREFIX.length);
    row.description = REFUSAL_FAMILIES.includes(value) ? value : "UNAVAILABLE";
  };
}

export function readLoginCloseFamily(rows) {
  if (!Array.isArray(rows) || rows.length > 256) return "UNAVAILABLE";
  function own(row, key) {
    return row && typeof row === "object" ? Object.getOwnPropertyDescriptor(row,key)?.value : undefined;
  }
  try {
    const matches = rows.filter(row => own(row,"type") === FIRST_CLOSE_ANNOTATION);
    if (!matches.length) return "NOT_OBSERVED";
    if (matches.length !== 1) return "UNAVAILABLE";
    const value = own(matches[0],"description");
    return value === "NOT_OBSERVED" || REFUSAL_FAMILIES.includes(value) ? value : "UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}
