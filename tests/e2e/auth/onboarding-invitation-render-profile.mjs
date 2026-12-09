import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { onboardingCases, onboardingProject, requireOnboardingCaseSources } from "./onboarding-native-cases.mjs";
const need = (condition, code) => { if (!condition) throw new Error(code); };
const nativeStates = ["passed", "failed", "timedOut", "skipped", "interrupted"];
export const renderCases = Object.freeze([Object.freeze({ id:"INVITATION_SIGNED_OUT_RENDER_ONLY", file:"onboarding-invitation-render-native.e2e.spec.ts", prefix:"ERA_INVITATION_RENDER_PROVED:", steps:Object.freeze(["SIGNED_OUT", "SYNTHETIC_LANDING", "BUTTON_VISIBLE", "RESTART_BUTTON_VISIBLE", "INPUT_BOUND", "RESTART_CLICK_RETURNED", "FRAME_UNCHANGED", "INPUT_REMOUNTED", "FRESH_INPUT_EMPTY", "OWNED_CONTEXT_CLOSED"]) })]);
export const renderNotRun = Object.freeze(onboardingCases.map(item => Object.freeze({fixedId:item.id,status:"NOT_RUN",reason:"NOT_SELECTED_BY_RENDER_ONLY_PROFILE"})));
const sourcePins = {"tests/e2e/auth/onboarding-invitation-render-native.e2e.spec.ts":{"bytes":8880,"sha256":"e5d3e6e157eed25affae61835487b29487c0bf107257ab5de5be49640b2f6f70"},"tests/e2e/auth/onboarding-invitation-render-closed-reporter.ts":{"bytes":6323,"sha256":"5d40a0ee48675259699e3a83aab90abec63cbc231f7f34ed72f933879cf9bdae"},"tests/e2e/auth/playwright.invitation-render-native.config.ts":{"bytes":329,"sha256":"630e49f54efcf6fedda3f5d48c7567b12ff32e1e0eb4fab0c1ee208acda5e778"},"tests/e2e/auth/onboarding-render-bootstrap-observer.mjs":{"bytes":11567,"sha256":"739149f2fc4fa3224969a40d22738dd210ba4a5330f39020d758085636ea39ed"}};
export function requireRenderCaseSources(tooling) {
  requireOnboardingCaseSources(tooling);
  for (const [file, pin] of Object.entries(sourcePins)) {
    const raw=Buffer.from(readFileSync(join(tooling,file),"utf8").replaceAll("\r\n","\n"));
    need(raw.length===pin.bytes&&createHash("sha256").update(raw).digest("hex")===pin.sha256,"RENDER_PROFILE_SOURCE_REFUSED");
  }
}
export function requireRenderCaseListing(report) {
  need(Array.isArray(report?.errors) && report.errors.length === 0 && Array.isArray(report.suites), "ONBOARDING_LIST_REFUSED");
  const found = new Set();
  function visit(suites) {
    for (const suite of suites) {
      for (const spec of suite.specs ?? []) {
        const row = renderCases.find(item => item.id === spec.title && item.file === spec.file);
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
  need(found.size === renderCases.length, "ONBOARDING_MISSING_CASE_REFUSED");
  return renderCases.map(item => item.id);
}
export function selectRenderCase(test, tooling) {
  const item = renderCases.find(row => row.id === test.title && join(tooling, "tests/e2e/auth", row.file) === test.location.file);
  if (!item || test.parent.project()?.name !== onboardingProject || test.expectedStatus !== "passed") {
    throw new Error("ONBOARDING_NATIVE_CASE_REFUSED");
  }
  return item;
}
export function observeRenderCase(item) {
  need(renderCases.includes(item), "ONBOARDING_OBSERVER_CASE_REFUSED");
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
