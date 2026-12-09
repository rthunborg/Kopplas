import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const recoveryFile = "onboarding-isolated-old-password-native.e2e.spec.ts";
const nativeStates = ["passed", "failed", "timedOut", "skipped", "interrupted"];
export const onboardingCases = Object.freeze([Object.freeze({
  id:"SYNTHETIC_ROTATED_RECIPIENT_OLD_PASSWORD_REJECTION",file:recoveryFile,prefix:"ERA_ISOLATED_OLD_PASSWORD_PROVED:",
  steps:Object.freeze(["FIXTURE_SEEDED", "SAME_USER_ROTATION_CONFIRMED", "OWNED_AUTH_400", "INVALID_CREDENTIALS", "SIGNED_OUT_LOGIN_ALERT", "GUARDED_CLOSE_RETURNED", "OWNED_FIXTURE_ABSENT"])
})]);
export const onboardingTestMatch = Object.freeze([recoveryFile]);
export const onboardingProject = "chromium";
const sourcePins = Object.freeze({
  "tests/e2e/auth/receiver-boundary-preflight.ts": [
    6371,
    "4fba0b55b18e943b22ac7be4c4c1289104b01fdbdedfc3e1d047e31ba33ad5fe"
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
    7155,
    "df6dc8482f71d1d417bd5475f64827fea20396821a6f7c8814123b81c232d515"
  ],
  "tests/e2e/auth/native-recipient-runtime-metadata.mjs": [
    1675,
    "893482b91f2eb51862558ab86f77fda9d1030f788bb746da3050db39a0c006bc"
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
    3002,
    "dfaa08f9f0533537a028021bf6ef1c45868244d66ceff3183f77e83d06a16613"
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
    "f90dbe514b3f5e7f5deef7f85d069350fa6e378f536dcbe4ea3917d1c9f320ef"
  ],
  "tests/e2e/auth/onboarding-login-close-closed-reporter.ts": [
    5812,
    "2419f9ae2b32760601e9a368fbcd5d6c1acf21572586fc4be899b27d5f906d55"
  ],
  "tests/e2e/auth/onboarding-native-cases.mjs": [
    52593,
    "01710e713e9bedf3fc70ae2a1b2425a03dfd4a2c035540ae710edbdcabf64acb"
  ],
  "tests/e2e/auth/onboarding-isolated-old-password-native.e2e.spec.ts": [
    17691,
    "6c19d53fbd256969c770e21f7d72218d7b5181317de95a309e0297211a9a12b4"
  ],
  "tests/e2e/auth/onboarding-isolated-old-password-closed-reporter.ts": [
    5656,
    "f3a8578745b54c6e911954ab1360b09054d04afa19644993e4db1b19b7d0595b"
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
      if (finished || failed || seen.has(marker) || seen.has("OWNED_FIXTURE_ABSENT") || (marker !== "OWNED_FIXTURE_ABSENT" && marker !== item.steps[seen.size])) { invalid = true; return; }
      seen.add(marker);
    },
    finish({ status, retry, duration, errorCount, attachmentCount }) {
      need(!finished && !invalid, "ONBOARDING_NATIVE_RESULT_OR_MARKER_ORDER_REFUSED");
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
