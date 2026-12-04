export const PREFIX = "ERA_RECIPIENT_CLOSED:";
export const BODY_STAGES = Object.freeze(["SETUP", "NATIVE_CODE_ENTRY", "REAL_NONMATCHING_CODE_REFUSAL", "EXPLICIT_NEW_CODE_CLEARS_STALE_ERROR", "RESTART_CLEARS_NATIVE_ATTEMPT", "ACTUAL_CODE_VERIFIED_GUARDED_METADATA", "VERIFIED_EXPIRED_NO_ACTIVATION", "VERIFIED_CURRENT_INTENDED_FIRST_ADMIN", "FINAL_ACCEPT_REVALIDATES_ROLE_IDENTITY_AND_READY"]);
const PRETRY = ["PRETRY_GUARDS_ENTERED", "PRETRY_ORIGIN_ENTERED", "PRETRY_FACTORY_IMPORT_ENTERED", "PRETRY_BASELINE_ENTERED", "PRETRY_BASELINE_PASSED", "PRETRY_LOCATORS_ENTERED"];
export const TAGS = Object.freeze(["CASE_ENTRY", ...PRETRY, ...BODY_STAGES.map(s => `BODY_ENTER_${s}`), ...BODY_STAGES.map(s => `BODY_FAILURE_${s}`), "BODY_PATH_COMPLETED", "CASE_RETURNED", "FIXTURE_CERTIFICATE_ENTERED", "FIXTURE_TLS_HEALTH_ENTERED", "FIXTURE_TLS_HEALTH_PASSED", "FIXTURE_POLICY_ENTERED", "FIXTURE_POLICY_PASSED", "FIXTURE_CONTEXT_USE_ENTERED", "FIXTURE_CONTEXT_TEARDOWN_ENTERED", "FIXTURE_POLICY_CLEANUP_PASSED", "FIXTURE_POLICY_CLEANUP_FAILED", ...["COOKIE", "OWNED", "CAPTURE"].flatMap(s => ["ENTERED", "PASSED", "FAILED"].map(v => `${s}_CLEANUP_${v}`)), "OWNED_CLEANUP_NOT_CREATED"]);
/** Fixed no-op marker only. Observation failure cannot replace any original error/cleanup. */
/** @param {{step: (title: string, callback: () => Promise<void>) => Promise<unknown>}} runner @param {string} tag */
export async function witness(runner, tag) {
  try { if (TAGS.includes(tag)) await runner.step(PREFIX + tag, async () => {}); } catch { /* No raw fallback and no rethrow. */ }
}
const frozen = value => { for (const v of Object.values(value)) if (v !== null && typeof v === "object") frozen(v); return Object.freeze(value); };
export function unknownDiagnostic(availability = "UNKNOWN") {
  return frozen({ schemaVersion: 1, availability, runnerBegin: "UNKNOWN", actualEntry: "UNKNOWN", lastCaseRegion: "UNKNOWN", firstFailure: { origin: "UNKNOWN", stage: "UNKNOWN" }, failureCause: "UNKNOWN", bodyPathCompleted: "UNKNOWN", caseReturned: "UNKNOWN", fixture: { certificate: "UNKNOWN", tlsHealth: "UNKNOWN", policySetup: "UNKNOWN", contextUse: "UNKNOWN", policyTeardown: "UNKNOWN" }, cleanup: { cookie: "UNKNOWN", owned: "UNKNOWN", capture: "UNKNOWN" }, markerCount: 0, rawMessagesStepsPathsOrErrorsRetained: false });
}
const sameKeys = (x, expected) => x !== null && typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === expected.length && expected.every(k => Object.hasOwn(x, k));
/** Invalid instrumentation is UNAVAILABLE; it does not change the native verdict. */
export function normalizeDiagnostic(x) {
  try {
    const base = unknownDiagnostic();
    if (!sameKeys(x, Object.keys(base)) || x.schemaVersion !== 1 || !["UNKNOWN", "AVAILABLE", "UNAVAILABLE"].includes(x.availability) || !["UNKNOWN", "OBSERVED"].includes(x.runnerBegin) || !["UNKNOWN", "OBSERVED"].includes(x.actualEntry) || !["UNKNOWN", "OBSERVED"].includes(x.bodyPathCompleted) || !["UNKNOWN", "OBSERVED"].includes(x.caseReturned) || !["UNKNOWN", "CASE_ENTRY", ...PRETRY, ...BODY_STAGES.map(s => `BODY_ENTER_${s}`)].includes(x.lastCaseRegion) || x.failureCause !== "UNKNOWN" || !Number.isInteger(x.markerCount) || x.markerCount < 0 || x.markerCount > 64 || x.rawMessagesStepsPathsOrErrorsRetained !== false) return unknownDiagnostic("UNAVAILABLE");
    if (!sameKeys(x.firstFailure, ["origin", "stage"]) || !["UNKNOWN", "BODY_CATCH", "CLEANUP", "CONTEXT_POLICY"].includes(x.firstFailure.origin)) return unknownDiagnostic("UNAVAILABLE");
    const stages = { UNKNOWN: ["UNKNOWN"], BODY_CATCH: BODY_STAGES, CLEANUP: ["COOKIE", "OWNED", "CAPTURE"], CONTEXT_POLICY: ["OWNED_CONTEXT_POLICY"] };
    if (!stages[x.firstFailure.origin].includes(x.firstFailure.stage) || !sameKeys(x.fixture, Object.keys(base.fixture)) || !sameKeys(x.cleanup, Object.keys(base.cleanup))) return unknownDiagnostic("UNAVAILABLE");
    if (!["UNKNOWN", "ENTERED"].includes(x.fixture.certificate) || !["UNKNOWN", "ENTERED", "PASSED"].includes(x.fixture.tlsHealth) || !["UNKNOWN", "ENTERED", "PASSED"].includes(x.fixture.policySetup) || !["UNKNOWN", "ENTERED"].includes(x.fixture.contextUse) || !["UNKNOWN", "ENTERED", "PASSED", "FAILED"].includes(x.fixture.policyTeardown) || !["UNKNOWN", "ENTERED", "PASSED", "FAILED"].includes(x.cleanup.cookie) || !["UNKNOWN", "ENTERED", "PASSED", "FAILED", "NOT_CREATED"].includes(x.cleanup.owned) || !["UNKNOWN", "ENTERED", "PASSED", "FAILED"].includes(x.cleanup.capture)) return unknownDiagnostic("UNAVAILABLE");
    return frozen(JSON.parse(JSON.stringify(x)));
  } catch { return unknownDiagnostic("UNAVAILABLE"); }
}
/** Reporter-local per-case state; no raw step/error/path/body is retained. */
export function createCaseDiagnosticTracker() {
  const data = JSON.parse(JSON.stringify(unknownDiagnostic("AVAILABLE")));
  let invalid = false, firstBody = "NONE", firstCleanup = "NONE", currentBody = "NONE", sealed = null;
  const safe = work => { if (!sealed) try { work(); } catch { invalid = true; } };
  const complete = (object, key, result) => { if (object[key] !== "ENTERED") invalid = true; else object[key] = result; };
  return {
    unavailable() { safe(() => { invalid = true; }); },
    runnerBegin() { safe(() => { if (data.runnerBegin !== "UNKNOWN") invalid = true; else data.runnerBegin = "OBSERVED"; }); },
    observe(category, title, markerFailed) { safe(() => {
      if (category !== "test.step" || typeof title !== "string" || !title.startsWith(PREFIX)) return;
      const tag = title.slice(PREFIX.length); data.markerCount++;
      if (data.markerCount > 64 || !TAGS.includes(tag) || markerFailed !== false) { invalid = true; return; }
      if (tag === "CASE_ENTRY") { if (data.actualEntry !== "UNKNOWN") invalid = true; else { data.actualEntry = "OBSERVED"; data.lastCaseRegion = tag; } }
      else if (PRETRY.includes(tag)) { if (data.actualEntry !== "OBSERVED") invalid = true; else data.lastCaseRegion = tag; }
      else if (tag.startsWith("BODY_ENTER_")) { if (data.actualEntry !== "OBSERVED" || firstBody !== "NONE") invalid = true; else { currentBody = tag.slice(11); data.lastCaseRegion = tag; } }
      else if (tag.startsWith("BODY_FAILURE_")) { if (firstBody !== "NONE") return; const stage = tag.slice(13); if (currentBody !== stage) invalid = true; else firstBody = stage; }
      else if (tag === "BODY_PATH_COMPLETED") { if (currentBody === "NONE" || firstBody !== "NONE") invalid = true; else data.bodyPathCompleted = "OBSERVED"; }
      else if (tag === "CASE_RETURNED") { if (data.bodyPathCompleted !== "OBSERVED" || data.cleanup.cookie !== "PASSED" || !["PASSED", "NOT_CREATED"].includes(data.cleanup.owned) || data.cleanup.capture !== "PASSED") invalid = true; else data.caseReturned = "OBSERVED"; }
      else if (tag === "FIXTURE_CERTIFICATE_ENTERED") data.fixture.certificate = "ENTERED";
      else if (tag === "FIXTURE_TLS_HEALTH_ENTERED") data.fixture.tlsHealth = "ENTERED";
      else if (tag === "FIXTURE_TLS_HEALTH_PASSED") complete(data.fixture, "tlsHealth", "PASSED");
      else if (tag === "FIXTURE_POLICY_ENTERED") data.fixture.policySetup = "ENTERED";
      else if (tag === "FIXTURE_POLICY_PASSED") complete(data.fixture, "policySetup", "PASSED");
      else if (tag === "FIXTURE_CONTEXT_USE_ENTERED") data.fixture.contextUse = "ENTERED";
      else if (tag === "FIXTURE_CONTEXT_TEARDOWN_ENTERED") data.fixture.policyTeardown = "ENTERED";
      else if (tag === "FIXTURE_POLICY_CLEANUP_PASSED") complete(data.fixture, "policyTeardown", "PASSED");
      else if (tag === "FIXTURE_POLICY_CLEANUP_FAILED") complete(data.fixture, "policyTeardown", "FAILED");
      else {
        const match = /^(COOKIE|OWNED|CAPTURE)_CLEANUP_(ENTERED|PASSED|FAILED|NOT_CREATED)$/.exec(tag);
        if (!match) { invalid = true; return; }
        const key = match[1].toLowerCase();
        if (match[2] === "ENTERED") data.cleanup[key] = "ENTERED";
        else { complete(data.cleanup, key, match[2]); if (match[2] === "FAILED" && firstCleanup === "NONE") firstCleanup = match[1]; }
      }
    }); },
    snapshot() {
      if (sealed) return sealed;
      try {
        if (invalid) return sealed = unknownDiagnostic("UNAVAILABLE");
        if (firstBody !== "NONE") data.firstFailure = { origin: "BODY_CATCH", stage: firstBody };
        else if (data.bodyPathCompleted === "OBSERVED" && firstCleanup !== "NONE") data.firstFailure = { origin: "CLEANUP", stage: firstCleanup };
        else if (data.caseReturned === "OBSERVED" && data.fixture.policyTeardown === "FAILED") data.firstFailure = { origin: "CONTEXT_POLICY", stage: "OWNED_CONTEXT_POLICY" };
        if (JSON.stringify(data).length > 4096) return sealed = unknownDiagnostic("UNAVAILABLE");
        return sealed = normalizeDiagnostic(data);
      } catch { return sealed = unknownDiagnostic("UNAVAILABLE"); }
    },
  };
}
