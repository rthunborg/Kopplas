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
  [`tests/e2e/auth/${inviteFile}`]: [28991, "b078a6c19d7e2a28bd902257271c2f42d471773da5ef95d8ecfbcaaed3774f3b"],
  [`tests/e2e/auth/${recoveryFile}`]: [30805, "fe0ade41e85105f00f75c1709a2ecf4bb9ba583c66127deb7956a46260708f10"],
  "tests/e2e/auth/onboarding-owned-issuer.ts": [7_037, "34fc8c4ccfdee65f91c97b957d7677276b90e2876cc00f7cfb1e8f021a63e429"],
  "tests/e2e/auth/native-recipient-auth-page-guard.mjs": [9359, "5165a50e183b1b8433f00d101c7326ead113bc6aa8c97dd73a55d65fb049cd4f"],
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
export const onboardingProgramPoints = Object.freeze(["UNAVAILABLE", "ENTRY", "ENTRY_HARNESS", "ENTRY_DENIAL", "ENTRY_GUARD", "SETUP", "RECIPIENT_ABSENCE", "MAILBOX_OPEN", "ISSUER_ENROLL", "ISSUER_LOGIN", "RECIPIENT_CREATE", "MEMBERSHIP_SETUP", "INVITATION_ISSUE", "PASSWORD", "OTP_WAIT", "RESET_PAGE_NAVIGATION", "RESET_FORM_READY", "RESET_REQUEST", "RESET_REQUEST_ACK", "RECOVERY_MAIL", "RECOVERY_MAIL_RECEIVED", "FRESH_VERIFY", "FRESH_VERIFIED", "PASSWORD_FORM", "PASSWORD_SAVE", "PASSWORD_SAVED", "PENDING_MEMBERSHIP_READ", "ACCEPTANCE", "FRESH_UI_LOGIN", "ADMIN_RESET", "SELF_RESET", "BODY_COMPLETE"]);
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
