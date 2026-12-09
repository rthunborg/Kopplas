import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const recoveryFile = "onboarding-renewal-native.e2e.spec.ts";
const nativeStates = ["passed", "failed", "timedOut", "skipped", "interrupted"];
export const onboardingCases = Object.freeze([Object.freeze({
  id:"ADMIN_EXPIRED_LINK_PUBLIC_RENEWAL_FRESH_LOGIN",file:recoveryFile,prefix:"ERA_RENEWAL_PROVED:",
  steps:Object.freeze(["AUTH_SOURCE_BOUND", "EXPIRY_STATE_BOUND", "ownedActorAndRecipient", "firstAdminMailCaptured", "twoDistinctOwnedMailPhases", "originalLinkHasNoSessionExchange", "expiredGuidanceVisible", "shortFormAbsent", "publicLinkNoReferrer", "publicLandingNoOldContext", "passiveLandingNoAuthOrMail", "oneDeliberateRecoveryRequest", "sameBrowserPKCERetained", "freshMailBoundToCurrentRecipient", "oneFreshVerificationAndHttpsCallback", "passwordSaved", "separateSignedOutPasswordLogin", "unchangedCompanyAndAdminRole", "oldPasswordRejected", "identityAndAuditHistoryPreserved", "allOwnedContextsClosed", "bothOwnedMailsCleaned", "ownedFixtureCleaned"])
})]);
export const onboardingTestMatch = Object.freeze([recoveryFile]);
export const onboardingProject = "chromium";
const sourcePins = Object.freeze({
  "tests/e2e/auth/receiver-boundary-preflight.ts": [
    6341,
    "0f97607cb97b7c0ca6b6118a1fd43f4c1cf3df19828451c94d11fee91baa688f"
  ],
  "tests/e2e/auth/receiver-boundary.mjs": [
    7902,
    "293f2a0272d22949b7638953c29b9b8875dafb02b94f2f4b3146fb0a92eca2e3"
  ],
  "tests/e2e/auth/native-recipient-auth-page-guard.mjs": [
    24700,
    "e4b3981e1e8d1049c5f644103d68b02e4743f10de89b1ed96c15cca90f6a312d"
  ],
  "tests/e2e/auth/native-recipient-exact-app.mjs": [
    7148,
    "87ed9e464fd465735bebf26ccffdb0c6f9d8cc14788218d249381ae8b13438de"
  ],
  "tests/e2e/auth/native-recipient-runtime-metadata.mjs": [
    1668,
    "465a0aee3edca664030ea9d0c5f08f7689f7e71765a2121d2d0260352b85fa44"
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
    41426,
    "2a7a5060eb866783455f4c82795da1fdbedf41ce6c65a12ed1b4b95aefce20fc"
  ],
  "tests/e2e/auth/onboarding-root-denial.mjs": [
    4235,
    "078c20f509ea6549ab658584bc3d09bfa791767182b3267ea69311234fa7975c"
  ],
  "tests/e2e/auth/playwright.native-recipient-https.config.ts": [
    2972,
    "5cafdafe8349889b9f0a6cfc46574383760d53b3706dbe5ed3be7ecba38bea0b"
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
      if (finished || failed || !item.steps.includes(marker) || seen.has(marker)) { invalid = true; return; }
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

// Optional closed diagnostic only: a program point is not a failure cause or assertion result.
export const renewalSetupPoints = Object.freeze(["UNAVAILABLE", "AFTER_AUTH_SOURCE", "GUARD_LOAD", "RECIPIENT_ABSENCE", "MAILBOX_OPEN", "ISSUER_ENROLL", "RECIPIENT_CREATE", "MEMBERSHIP_INSERT", "ROLE_INSERT", "ACTIVE_RECIPIENT", "ACTOR_ASSERT", "SETUP_COMPLETE", "ISSUER_OPEN", "ISSUER_LOGIN", "ISSUER_SIGNED_OUT", "ISSUER_SUBMIT_READY", "ISSUER_INPUTS_READY", "ISSUER_CLICK_RETURNED", "ISSUER_LANDING", "ISSUER_TENANT", "ISSUER_IDENTITY", "ISSUER_ADMIN_NAVIGATION", "ISSUER_ADMIN_HEADING", "ISSUER_DETAIL", "ISSUER_ADMIN_TIMEOUT_NOT_OBSERVED", "ISSUER_ADMIN_TIMEOUT_ADMITTED", "ISSUER_ADMIN_TIMEOUT_REFUSED", "ISSUER_ADMIN_TIMEOUT_UNAVAILABLE", "ISSUER_ADMIN_OTHER_REJECTION_NOT_OBSERVED", "ISSUER_ADMIN_OTHER_REJECTION_ADMITTED", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED", "ISSUER_ADMIN_OTHER_REJECTION_UNAVAILABLE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_EVENT_BUDGET", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_UNEXPECTED_CONTEXT_CLOSE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_UNEXPECTED_CDP_CLOSE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_NETWORK_ID_REJECTED", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_ID_REJECTED", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_TASK_FAILURE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_UNAVAILABLE", "ISSUER_ADMIN_TIMEOUT_REFUSED_EVENT_BUDGET", "ISSUER_ADMIN_TIMEOUT_REFUSED_LIFECYCLE", "ISSUER_ADMIN_TIMEOUT_REFUSED_POLICY_FALLBACK", "ISSUER_ADMIN_TIMEOUT_REFUSED_UNAVAILABLE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_EVENT_BUDGET", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_UNEXPECTED_CONTEXT_CLOSE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_UNEXPECTED_CDP_CLOSE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_NETWORK_ID_REJECTED", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_ID_REJECTED", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_TASK_FAILURE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_UNAVAILABLE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_EVENT_BUDGET", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_LIFECYCLE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_POLICY_FALLBACK", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_UNAVAILABLE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_LIFECYCLE_GATE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_FOREIGN_FRAME", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_RESPONSE_STAGE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_INVALID_URL", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_STATIC_NAMESPACE_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_STATIC_NAMESPACE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_NOTIFICATIONS", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_LOGIN", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_LANDING", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_ADMIN_USERS", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_MEMBER_DETAIL", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FIXED_AUTH_ROUTE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_OTHER_PATH", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_PASSWORD_OPTIONS", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_PASSWORD_POST", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_OTHER", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_OUTSIDE_ORIGIN", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_UNAVAILABLE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_LIFECYCLE_GATE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_FOREIGN_FRAME", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_RESPONSE_STAGE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_INVALID_URL", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_STATIC_NAMESPACE_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_STATIC_NAMESPACE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_NOTIFICATIONS", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_LOGIN", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_LANDING", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_ADMIN_USERS", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_MEMBER_DETAIL", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FIXED_AUTH_ROUTE", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_OTHER_PATH", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_PASSWORD_OPTIONS", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_PASSWORD_POST", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_AUTH_OTHER", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_OUTSIDE_ORIGIN", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_UNAVAILABLE", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_OTHER_METHOD", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_OTHER_METHOD", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_OTHER_METHOD", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_OTHER_METHOD", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_OTHER_METHOD", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_OTHER_METHOD", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_OTHER_METHOD", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_OTHER_METHOD", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_EMPTY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_RSC", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_OTHER_QUERY", "ISSUER_ADMIN_TIMEOUT_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CUSTOMERS_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_CALCULATIONS_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_QUOTES_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_JOBS_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SCHEDULING_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_TIME_REPORTS_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FILES_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_SETTINGS_OTHER_METHOD", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_EMPTY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_RSC", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_GET_OTHER_QUERY", "ISSUER_ADMIN_OTHER_REJECTION_REFUSED_PRIOR_INVALID_FETCH_REFUSAL_APP_FAVICON_OTHER_METHOD", "DETAIL_NAV_RETURNED", "RESET_READY", "RESET_CLICK_RETURNED", "ACK_VISIBLE", "MAIL_AND_AUDIT_PROVED", "RECEIVER_SIGNED_OUT", "RECEIVER_OLD_NAV_RETURNED", "RECEIVER_GUIDANCE_VISIBLE", "RECEIVER_HTTP_200", "RECEIVER_BAD_HTTP_NO_RESPONSE", "RECEIVER_BAD_HTTP_400", "RECEIVER_BAD_HTTP_OTHER_2XX", "RECEIVER_BAD_HTTP_OTHER_3XX", "RECEIVER_BAD_HTTP_OTHER_4XX", "RECEIVER_BAD_HTTP_OTHER_5XX", "RECEIVER_BAD_HTTP_UNCLASSIFIED", "RECEIVER_HTTP200_CONFIRM_ROUTE", "RECEIVER_HTTP200_BAD_PATH", "RECEIVER_HTTP200_BAD_ORIGIN", "RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_UNAVAILABLE", "RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_EXPECTED_EXPIRED", "RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_GENERIC_INVALID", "RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_ORIGINAL_GUIDANCE_EXPIRED", "RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_SHORT_FORM", "RECEIVER_HTTP200_CONFIRM_AFTER_FAILURE_AMBIGUOUS_OR_UNAVAILABLE", "POST_SAVE_RECIPIENT_CLOSED", "POST_SAVE_FRESH_CONTEXT_OPENED", "POST_SAVE_LOGIN_RETURNED"]);
const pointType = "ERA_RENEWAL_SETUP_POINT";
export function createRenewalSetupPoint(info) {
  const row = { type: pointType, description: "AFTER_AUTH_SOURCE" };
  try { info.annotations.push(row); } catch { /* Missing metadata must not change native behavior. */ }
  return value => { row.description = renewalSetupPoints.includes(value) ? value : "UNAVAILABLE"; };
}
export function readRenewalSetupPoint(annotations) {
  if (!Array.isArray(annotations) || annotations.length > 256) return "UNAVAILABLE";
  const own = (row, key) => row && typeof row === "object" ? Object.getOwnPropertyDescriptor(row, key)?.value : undefined;
  try {
    const selected = annotations.filter(row => own(row, "type") === pointType);
    const value = selected.length === 1 ? own(selected[0], "description") : undefined;
    return renewalSetupPoints.includes(value) ? value : "UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}

// Diagnostic only. One exact issuer password request; no route, request, await or body read is created.
export const issuerPasswordTransportStates = Object.freeze(["UNAVAILABLE", "NOT_OBSERVED", "REQUEST_OBSERVED", "BLOCKED_BY_CLIENT", "TRANSPORT_FAILED", "HEADERS_2XX", "HEADERS_4XX", "HEADERS_5XX", "HEADERS_OTHER", "FINISHED_2XX", "FINISHED_4XX", "FINISHED_5XX", "FINISHED_OTHER"]);
const issuerPasswordType = "ERA_RENEWAL_ISSUER_PASSWORD_TRANSPORT";
export function observeRenewalIssuerPasswordTransport(page, info, expectedEmail) {
  const row = { type: issuerPasswordType, description: "NOT_OBSERVED" };
  let selected = null, count = 0, stopped = false, ambiguous = false, failed = false, finished = false, headersClass = null;
  const set = value => { row.description = issuerPasswordTransportStates.includes(value) ? value : "UNAVAILABLE"; };
  const unavailable = () => { ambiguous = true; set("UNAVAILABLE"); };
  const match = request => {
    try {
      if (request.frame() !== page.mainFrame() || request.serviceWorker() || request.method() !== "POST") return false;
      const url = new URL(request.url());
      return url.origin === "http://127.0.0.1:54321" && url.pathname === "/auth/v1/token"
        && !url.username && !url.password && !url.hash && url.searchParams.size === 1
        && url.searchParams.get("grant_type") === "password"
        && request.headers().origin === "https://localhost:58343"
        && typeof expectedEmail === "string" && request.postDataJSON()?.email === expectedEmail;
    } catch { return false; }
  };
  const onRequest = request => {
    try {
      if (stopped || ambiguous || !match(request)) return;
      if (++count !== 1) { unavailable(); return; }
      selected = request; set("REQUEST_OBSERVED");
    } catch { unavailable(); }
  };
  const onResponse = response => {
    try {
      if (stopped || ambiguous || selected === null || response.request() !== selected) return;
      if (failed || finished || count !== 1 || headersClass !== null) { unavailable(); return; }
      const status = response.status();
      headersClass = Number.isInteger(status) && status >= 200 && status <= 299 ? "2XX"
        : Number.isInteger(status) && status >= 400 && status <= 499 ? "4XX"
          : Number.isInteger(status) && status >= 500 && status <= 599 ? "5XX" : "OTHER";
      set(`HEADERS_${headersClass}`);
    } catch { unavailable(); }
  };
  const onFinished = request => {
    try {
      if (stopped || ambiguous || selected === null || request !== selected) return;
      if (failed || finished || count !== 1 || headersClass === null) { unavailable(); return; }
      finished = true; set(`FINISHED_${headersClass}`);
    } catch { unavailable(); }
  };
  const onFailed = request => {
    try {
      if (stopped || ambiguous || selected === null || request !== selected) return;
      if (failed || finished || count !== 1) { unavailable(); return; }
      failed = true;
      set(request.failure()?.errorText === "net::ERR_BLOCKED_BY_CLIENT" ? "BLOCKED_BY_CLIENT" : "TRANSPORT_FAILED");
    } catch { unavailable(); }
  };
  const handlers = [["request", onRequest], ["response", onResponse], ["requestfinished", onFinished], ["requestfailed", onFailed]];
  try { info.annotations.push(row); for (const [event, fn] of handlers) page.on(event, fn); }
  catch { unavailable(); }
  return () => {
    if (stopped) return;
    stopped = true;
    for (const [event, fn] of handlers) { try { page.off(event, fn); } catch { set("UNAVAILABLE"); } }
    selected = null;
  };
}
export function readRenewalIssuerPasswordTransport(annotations) {
  if (!Array.isArray(annotations) || annotations.length > 256) return "UNAVAILABLE";
  const own = (row, key) => row && typeof row === "object" ? Object.getOwnPropertyDescriptor(row, key)?.value : undefined;
  try {
    const rows = annotations.filter(row => own(row, "type") === issuerPasswordType);
    const value = rows.length === 1 ? own(rows[0], "description") : undefined;
    return issuerPasswordTransportStates.includes(value) ? value : "UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}
