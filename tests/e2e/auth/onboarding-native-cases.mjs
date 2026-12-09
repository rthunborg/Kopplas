import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const inviteFile = "onboarding-password-native.e2e.spec.ts";
const recoveryFile = "onboarding-recovery-native.e2e.spec.ts";
const cleanup = ["OWNED_CONTEXTS_CLOSED", "OWNED_FIXTURE_CLOSED", "OWNED_MAIL_CLOSED"];
const invites = ["ISSUED_REAL_INVITE", "VERIFIED_PROVIDER_OTP", "SAVED_PASSWORD_WHILE_PENDING"];
const activation = ["EXPLICIT_SINGLE_ACTIVATION", "FRESH_UI_LOGIN_COMPANY_ROLE"];
const nativeStates = ["passed", "failed", "timedOut", "skipped", "interrupted"];

const oneCase = (id, file, prefix, steps) => Object.freeze({ id, file, prefix, steps: Object.freeze([...steps, ...cleanup]) });
export const onboardingCases = Object.freeze([
  oneCase("FIRST_ADMIN_PASSWORD_LOGIN", inviteFile, "ERA_ONBOARDING_PROVED:", [...invites, ...activation]),
  oneCase("PROJEKTLEDARE_INTERRUPTED_PASSWORD_LOGIN", inviteFile, "ERA_ONBOARDING_PROVED:",
    [...invites, "RESUMED_UNCHANGED_INVITATION", ...activation]),
  oneCase("ADMIN_RESET_FRESH_RECIPIENT_LOGIN", recoveryFile, "ERA_ONBOARDING_RECOVERY_PROVED:",
    ["ADMIN_NATIVE_MAIL", "ADMIN_NATIVE_ORIGIN", "ADMIN_AMBIENT_SESSION_PRESERVED", "ADMIN_ONE_DURABLE_SAVE_AND_REPLAY_REFUSED", "FRESH_UI_LOGIN_COMPANY_ROLE"]),
  oneCase("SELF_RESET_NO_OLD_SESSION_LOGIN", recoveryFile, "ERA_ONBOARDING_RECOVERY_PROVED:",
    ["SELF_SIGNED_OUT_AND_RELOAD_VERIFIER", "SELF_PASSWORD_SAVED", "FRESH_UI_LOGIN_COMPANY_ROLE"]),
]);

export const onboardingTestMatch = Object.freeze([inviteFile, recoveryFile]);
export const onboardingProject = "chromium";
const sourcePins = Object.freeze({
  "tests/e2e/auth/onboarding-native-admission.mjs": [144, "dc61e89277523470916615ca5de3ef239c74c72faa74c1e0855c8cfd181ddff8"],
  "tests/e2e/auth/onboarding-build-policy.mjs": [6337, "367d3e9b89326353c4b7b1c49e4c3a07df0d0b8327ca1b64d01d35ae8f5755e9"],
  "tests/e2e/auth/onboarding-root-denial.mjs": [4235, "078c20f509ea6549ab658584bc3d09bfa791767182b3267ea69311234fa7975c"],
  [`tests/e2e/auth/${inviteFile}`]: [31492, "185b096bbba1d0e46681f3294d05a5c8d5f8b7a897e5053e5eae9a9a5abbe97f"],
  [`tests/e2e/auth/${recoveryFile}`]: [30841, "af495f93d9c87a85ea694cb4f98c58cdae74bb923f6ef4c061441eb3ea57f9b7"],
  "tests/e2e/auth/onboarding-owned-issuer.ts": [7_037, "34fc8c4ccfdee65f91c97b957d7677276b90e2876cc00f7cfb1e8f021a63e429"],
  "tests/e2e/auth/native-recipient-auth-page-guard.mjs": [39705, "5b9f66279ecde5babf024a0d15ce17e29d646e3bb5efb5eca36aec47a1a89ab5"],
  "tests/factories/platform-operators.ts": [62_220, "cdf0bfb48d5b0ad7806f7bf7c8fa116ea189325ef7b5deec849c86dbb331c5e7"],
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
export const onboardingProgramPoints = Object.freeze(["UNAVAILABLE", "ENTRY", "ENTRY_HARNESS", "ENTRY_DENIAL", "ENTRY_GUARD", "SETUP", "RECIPIENT_ABSENCE", "MAILBOX_OPEN", "ISSUER_ENROLL", "ISSUER_LOGIN", "RECIPIENT_CREATE", "MEMBERSHIP_SETUP", "INVITATION_ISSUE", "PASSWORD", "OTP_WAIT", "RESET_PAGE_NAVIGATION", "RESET_FORM_READY", "RESET_REQUEST", "RESET_REQUEST_ACK", "RECOVERY_MAIL", "RECOVERY_MAIL_RECEIVED", "FRESH_VERIFY", "FRESH_VERIFIED", "PASSWORD_FORM", "PASSWORD_SAVE", "PASSWORD_SAVED", "PENDING_MEMBERSHIP_READ", "ACCEPTANCE", "ACCEPTANCE_SIGNED_OUT", "ACCEPTANCE_LANDING", "ACCEPTANCE_FORM_READY", "ACCEPTANCE_EMAIL_ENTERED", "ACCEPTANCE_REAUTH", "ACCEPTANCE_ACTIVATE", "ACCEPTANCE_READBACK", "ACCEPTANCE_CLOSE_CONTEXT", "ACCEPTANCE_CLOSE_GUARD", "ACCEPTANCE_CLOSE_GUARD_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_SETTLEMENT_PENDING", "ACCEPTANCE_CLOSE_GUARD_BUILD_POLICY_PENDING", "ACCEPTANCE_CLOSE_GUARD_SETTLEMENT_REFUSED", "ACCEPTANCE_CLOSE_GUARD_INVALID_REFUSED", "ACCEPTANCE_CLOSE_GUARD_INVALID_APP_FAVICON_POLICY_REFUSED", "ACCEPTANCE_CLOSE_GUARD_INVALID_EVENT_BUDGET", "ACCEPTANCE_CLOSE_GUARD_INVALID_UNEXPECTED_CONTEXT_CLOSE", "ACCEPTANCE_CLOSE_GUARD_INVALID_UNEXPECTED_CDP_CLOSE", "ACCEPTANCE_CLOSE_GUARD_INVALID_NETWORK_ID_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_ID_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_ENTRY_LIFECYCLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_WRONG_FRAME", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_RESPONSE_STAGE", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_INVALID_URL", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_STATIC_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_STATIC_QUERY", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_INVITE_ACCEPT", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_LOGIN", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_FIXED_AUTH_ROUTE", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_MEMBER_DETAIL", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_APP_OTHER_PATH", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_AUTH_ORIGIN", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_OTHER_ORIGIN", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_COMMAND_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_LOCAL_DEADLINE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_FETCH_DISABLED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_BOOTSTRAP_SCRIPT_FINISHED_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_BOOTSTRAP_SCRIPT_FAILED_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_BOOTSTRAP_SCRIPT_NO_TERMINAL_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FINISHED_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_TRUE_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_TRUE_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_TRUE_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_FALSE_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_FALSE_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_FALSE_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_TRUE_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_TRUE_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_TRUE_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_FALSE_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_FALSE_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_FALSE_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_NET_ABORTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_OTHER_PRESENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_CANCELED_UNSPECIFIED_ERROR_EMPTY", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_FAILED_BEFORE_SEND_DETAILS_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_FAILED_BY_CATCH_NO_TERMINAL_BEFORE_SEND_DETAILS_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_NO_TERMINAL_BY_CATCH", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_SCRIPT_GET_NETWORK_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_STYLESHEET_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_FONT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_IMAGE_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_STATIC_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_INVITE_ACCEPT_DOCUMENT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_INVITE_ACCEPT_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_INVITE_ACCEPT_POST", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_LOGIN_DOCUMENT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_LOGIN_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_FIXED_AUTH_DOCUMENT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_FIXED_AUTH_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_FIXED_AUTH_POST", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_APP_OTHER_DOCUMENT_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_APP_OTHER_FETCH_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_APP_OTHER_OTHER_GET", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_APP_OTHER_POST", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_OUTSIDE_BOOTSTRAP_COHORT_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_BEFORE_BEGIN_CLOSE_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_AFTER_BEGIN_CLOSE_NO_OWNED_CLOSE_EVENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_NO_INTERCEPTION_JOB_AFTER_OWNED_CLOSE_EVENT", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_SEND_INVALID_STATE", "ACCEPTANCE_CLOSE_GUARD_INVALID_CONTINUE_WAIT_UNAVAILABLE", "ACCEPTANCE_CLOSE_GUARD_INVALID_FAIL_COMMAND_REJECTED", "ACCEPTANCE_CLOSE_GUARD_INVALID_FETCH_TASK_FAILURE", "ACCEPTANCE_CLOSE_GUARD_OTHER_REFUSED", "ACCEPTANCE_CLOSE_OUTER", "FRESH_UI_LOGIN", "FRESH_CONTEXT_READY", "FRESH_SIGNED_OUT", "FRESH_FORM_READY", "FRESH_INPUTS_READY", "FRESH_SUBMIT_RETURNED", "FRESH_TENANT_CONFIRMED", "FRESH_ACTOR_COOKIE_CONFIRMED", "FRESH_ADMIN_NAVIGATION", "FRESH_ROLE_CONFIRMED", "ADMIN_RESET", "SELF_RESET", "BODY_COMPLETE"]);
const pointType = "ERA_ONBOARDING_PROGRAM_POINT";
export function createOnboardingProgramPoint(info) {
  const row = { type: pointType, description: "ENTRY" };
  try { info.annotations.push(row); } catch { /* Missing metadata must not change native behavior. */ }
  return value => { row.description = onboardingProgramPoints.includes(value) ? value : "UNAVAILABLE"; };
}
export function readOnboardingProgramPoint(annotations) {
  if (!Array.isArray(annotations) || annotations.length > 256) return "UNAVAILABLE";
  const own = (row, key) => row && typeof row === "object" ? Object.getOwnPropertyDescriptor(row, key)?.value : undefined;
  try {
    const selected = annotations.filter(row => own(row, "type") === pointType);
    const value = selected.length === 1 ? own(selected[0], "description") : undefined;
    return onboardingProgramPoints.includes(value) ? value : "UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}

// One passive, first-administrator recovery POST observation. No route or request is created.
export const recoveryTransportStates = Object.freeze(["UNAVAILABLE", "NOT_OBSERVED", "REQUEST_OBSERVED", "BLOCKED_BY_CLIENT", "TRANSPORT_FAILED", "HTTP_2XX", "HTTP_4XX", "HTTP_5XX", "HTTP_OTHER"]);
const recoveryTransportType = "ERA_FIRST_ADMIN_RECOVERY_TRANSPORT";
export function observeFirstAdminRecoveryTransport(page, info) {
  const row = { type: recoveryTransportType, description: "NOT_OBSERVED" };
  let selected = null, count = 0, stopped = false, ambiguous = false, failed = false;
  const set = value => { row.description = recoveryTransportStates.includes(value) ? value : "UNAVAILABLE"; };
  const match = request => {
    try {
      if (request.frame() !== page.mainFrame() || request.serviceWorker() || request.method() !== "POST") return false;
      const url = new URL(request.url());
      return url.origin === "http://127.0.0.1:54321" && url.pathname === "/auth/v1/recover"
        && !url.username && !url.password && !url.hash && url.searchParams.size === 1
        && url.searchParams.get("redirect_to") === "https://127.0.0.1:58343/auth/invite/confirm"
        && request.headers().origin === "https://127.0.0.1:58343"
        && request.postDataJSON()?.email === "era-seven-day-capture-20261204@example.test";
    } catch { return false; }
  };
  const onRequest = request => {
    try {
      if (stopped || ambiguous || !match(request)) return;
      if (++count !== 1) { ambiguous = true; set("UNAVAILABLE"); return; }
      selected = request; set("REQUEST_OBSERVED");
    } catch { ambiguous = true; set("UNAVAILABLE"); }
  };
  const onResponse = response => {
    try {
      if (stopped || ambiguous || response.request() !== selected || selected === null) return;
      if (failed || count !== 1) { ambiguous = true; set("UNAVAILABLE"); return; }
      const status = response.status();
      set(Number.isInteger(status) && status >= 200 && status <= 299 ? "HTTP_2XX"
        : Number.isInteger(status) && status >= 400 && status <= 499 ? "HTTP_4XX"
          : Number.isInteger(status) && status >= 500 && status <= 599 ? "HTTP_5XX" : "HTTP_OTHER");
    } catch { ambiguous = true; set("UNAVAILABLE"); }
  };
  const onFailed = request => {
    try {
      if (stopped || ambiguous || request !== selected || selected === null) return;
      failed = true;
      set(request.failure()?.errorText === "net::ERR_BLOCKED_BY_CLIENT" ? "BLOCKED_BY_CLIENT" : "TRANSPORT_FAILED");
    } catch { ambiguous = true; set("UNAVAILABLE"); }
  };
  const handlers = [["request", onRequest], ["response", onResponse], ["requestfailed", onFailed]];
  try { info.annotations.push(row); for (const [event, fn] of handlers) page.on(event, fn); }
  catch { ambiguous = true; set("UNAVAILABLE"); }
  return () => {
    if (stopped) return;
    stopped = true;
    for (const [event, fn] of handlers) { try { page.off(event, fn); } catch { set("UNAVAILABLE"); } }
    selected = null;
  };
}
export function readFirstAdminRecoveryTransport(annotations) {
  if (!Array.isArray(annotations) || annotations.length > 256) return "UNAVAILABLE";
  const own = (row, key) => row && typeof row === "object" ? Object.getOwnPropertyDescriptor(row, key)?.value : undefined;
  try {
    const rows = annotations.filter(row => own(row, "type") === recoveryTransportType);
    const value = rows.length === 1 ? own(rows[0], "description") : undefined;
    return recoveryTransportStates.includes(value) ? value : "UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}

// Closed first-admin getter result only. It never authorizes or sends a request.
export const firstAdminRecoveryGuardDecisions = Object.freeze(["UNAVAILABLE", "NO_RECOVER_CANDIDATE", "PREFLIGHT_ADMITTED", "POST_ADMITTED", "METHOD_REFUSED", "CALLBACK_REFUSED", "ORIGIN_REFUSED", "EMAIL_OR_BODY_REFUSED", "OWNER_OR_ORDER_REFUSED", "GUARD_REFUSED"]);
const firstAdminRecoveryGuardType = "ERA_FIRST_ADMIN_RECOVERY_GUARD_DECISION";
export function recordFirstAdminRecoveryGuardDecision(info, value) {
  try { info.annotations.push({ type: firstAdminRecoveryGuardType,
    description: firstAdminRecoveryGuardDecisions.includes(value) ? value : "UNAVAILABLE" }); } catch { /* Optional metadata only. */ }
}
export function readFirstAdminRecoveryGuardDecision(annotations) {
  if (!Array.isArray(annotations) || annotations.length > 256) return "UNAVAILABLE";
  const own = (row, key) => row && typeof row === "object" ? Object.getOwnPropertyDescriptor(row, key)?.value : undefined;
  try {
    const rows = annotations.filter(row => own(row, "type") === firstAdminRecoveryGuardType);
    const value = rows.length === 1 ? own(rows[0], "description") : undefined;
    return firstAdminRecoveryGuardDecisions.includes(value) ? value : "UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}

// Diagnostic only. One exact issuer password request; no route, request, await or body read is created.
export const firstAdminFreshLoginTransportStates = Object.freeze(["UNAVAILABLE", "NOT_OBSERVED", "REQUEST_OBSERVED", "BLOCKED_BY_CLIENT", "TRANSPORT_FAILED", "HEADERS_2XX", "HEADERS_4XX", "HEADERS_5XX", "HEADERS_OTHER", "FINISHED_2XX", "FINISHED_4XX", "FINISHED_5XX", "FINISHED_OTHER"]);
const firstAdminFreshLoginType = "ERA_FIRST_ADMIN_FRESH_LOGIN_TRANSPORT";
export function observeFirstAdminFreshLoginTransport(page, info, expectedEmail) {
  const row = { type: firstAdminFreshLoginType, description: "NOT_OBSERVED" };
  let selected = null, count = 0, stopped = false, ambiguous = false, failed = false, finished = false, headersClass = null;
  const set = value => { row.description = firstAdminFreshLoginTransportStates.includes(value) ? value : "UNAVAILABLE"; };
  const unavailable = () => { ambiguous = true; set("UNAVAILABLE"); };
  const match = request => {
    try {
      if (request.frame() !== page.mainFrame() || request.serviceWorker() || request.method() !== "POST") return false;
      const url = new URL(request.url());
      return url.origin === "http://127.0.0.1:54321" && url.pathname === "/auth/v1/token"
        && !url.username && !url.password && !url.hash && url.searchParams.size === 1
        && url.searchParams.get("grant_type") === "password"
        && request.headers().origin === "https://127.0.0.1:58343"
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
export function readFirstAdminFreshLoginTransport(annotations) {
  if (!Array.isArray(annotations) || annotations.length > 256) return "UNAVAILABLE";
  const own = (row, key) => row && typeof row === "object" ? Object.getOwnPropertyDescriptor(row, key)?.value : undefined;
  try {
    const rows = annotations.filter(row => own(row, "type") === firstAdminFreshLoginType);
    const value = rows.length === 1 ? own(rows[0], "description") : undefined;
    return firstAdminFreshLoginTransportStates.includes(value) ? value : "UNAVAILABLE";
  } catch { return "UNAVAILABLE"; }
}
