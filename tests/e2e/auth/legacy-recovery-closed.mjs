import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const LEGACY_FILE = "legacy-expiry-notice.e2e.spec.ts";
export const LEGACY_CASE = "LEGACY_RECOVERY_EXPIRY_NOTICE_REDIRECTS";
export const LEGACY_ATTACHMENT = "era-legacy-expiry-notice-closed";
export const LEGACY_RESULT = "legacy-recovery-result.json";
export const LEGACY_RUNTIME = "legacy-recovery-runtime.json";
export const LEGACY_RECIPIENT = "era-legacy-passwordless-recovery-20261207@example.test";
const ACTIVE = true;
export function requireLegacyAdmission() {
  if (!ACTIVE) throw new Error("LEGACY_EXACT_ADMISSION_PENDING");
}

const refuse = () => { throw new Error("LEGACY_CLOSED_CONTRACT_REFUSED"); };
export const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const keys = (value, names) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const int = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const has = (values, value) => values.includes(value);
const noticeRoles = ["RECOVERY_UNAVAILABLE", "INVITE_STAYS_GENERIC"];
const noticePhases = ["SIGNED_OUT", "NAVIGATION", "REDIRECT", "INHERITANCE", "COPY_AND_SCRUB", "AUTH_QUIET", "PAGE_CLOSE", "COMPLETE"];
const noticeBooleans = ["redirect307", "inheritedBeforeHydration", "fixedCopyAndScrub", "browserAuthQuiet", "pageClosed"];
export const testStatuses = ["passed", "failed", "timedOut", "skipped", "interrupted", "unavailable"];
export const runStatuses = ["passed", "failed", "timedout", "interrupted"];

export function readClosed(raw, maximum = 4096) {
  if (!Buffer.isBuffer(raw) || raw.length < 1 || raw.length > maximum) refuse();
  const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  if (!Buffer.from(JSON.stringify(value)).equals(raw)) refuse();
  return value;
}

export function readLegacyTrace(raw) {
  const trace = readClosed(raw, 2048);
  if (!keys(trace, ["schemaVersion", "observations"]) || trace.schemaVersion !== 1
      || !Array.isArray(trace.observations) || trace.observations.length !== noticeRoles.length) refuse();
  for (const [index, observation] of trace.observations.entries()) {
    if (!keys(observation, ["role", "phase", ...noticeBooleans]) || observation.role !== noticeRoles[index]
        || !has(noticePhases, observation.phase) || !noticeBooleans.every(name => typeof observation[name] === "boolean")
        || (observation.phase === "COMPLETE") !== noticeBooleans.every(name => observation[name])) refuse();
  }
  return trace;
}

const legacyStepPrefix = "ERA_LEGACY_TRACE:";
const fixtureStepPrefix = "ERA_RECIPIENT_CLOSED:";
const fixtureTraceStages = ["NONE_OBSERVED", "FIXTURE_CERTIFICATE_ENTERED", "FIXTURE_TLS_HEALTH_ENTERED", "FIXTURE_TLS_HEALTH_PASSED",
  "FIXTURE_POLICY_ENTERED", "FIXTURE_POLICY_PASSED", "FIXTURE_CONTEXT_USE_ENTERED"];
const bodyTraceStages = ["NONE_OBSERVED", "BODY_ENTERED", "HARNESS_PASSED", "ENTRY_GUARDS_PASSED",
  "PROTECTED_BODY_ENTERED", "CLEANUP_ENTERED", "TRACE_ATTACH_ENTERED", "TRACE_ATTACH_RETURNED"];
const traceTransports = ["RESULT_UNAVAILABLE", "ATTACHMENT_ABSENT", "ATTACHMENT_MULTIPLE", "IDENTITY_REFUSED", "SCHEMA_REFUSED", "ACCEPTED"];

/** @param {{step: (title: string, callback: () => Promise<void>) => Promise<unknown>}} runner @param {string} stage */
export async function witnessLegacyTrace(runner, stage) {
  try { if (bodyTraceStages.indexOf(stage) > 0) await runner.step(legacyStepPrefix + stage, async () => {}); }
  catch { /* Optional evidence never replaces a native result or cleanup. */ }
}

export function createLegacyTraceObservation() {
  let fixture = 0, body = 0;
  const advance = (previous, list, title, prefix) => {
    if (!title.startsWith(prefix)) return previous;
    const next = list.indexOf(title.slice(prefix.length));
    return next < 1 ? previous : next === previous + 1 ? next : -1;
  };
  return {
    step(category, title, failed) {
      if (category !== "test.step" || typeof title !== "string" || failed !== false) return;
      if (fixture >= 0) fixture = advance(fixture, fixtureTraceStages, title, fixtureStepPrefix);
      if (body >= 0) body = advance(body, bodyTraceStages, title, legacyStepPrefix);
    },
    snapshot(attachment) {
      return { fixture: fixture < 0 ? "UNAVAILABLE" : fixtureTraceStages[fixture],
        body: body < 0 ? "UNAVAILABLE" : bodyTraceStages[body], attachment };
    },
  };
}

export function observeLegacyAttachment(attachments) {
  let item;
  for (const candidate of attachments) {
    if (candidate.name !== LEGACY_ATTACHMENT) continue;
    if (item !== undefined) return { state: "ATTACHMENT_MULTIPLE", trace: null };
    item = candidate;
  }
  if (item === undefined) return { state: "ATTACHMENT_ABSENT", trace: null };
  if (item.contentType !== "application/json" || item.path !== undefined || !Buffer.isBuffer(item.body))
    return { state: "IDENTITY_REFUSED", trace: null };
  try { return { state: "ACCEPTED", trace: readLegacyTrace(item.body) }; }
  catch { return { state: "SCHEMA_REFUSED", trace: null }; }
}

function traceObservationMatches(observation, trace) {
  return keys(observation, ["fixture", "body", "attachment"])
    && (observation.fixture === "UNAVAILABLE" || has(fixtureTraceStages, observation.fixture))
    && (observation.body === "UNAVAILABLE" || has(bodyTraceStages, observation.body)) && has(traceTransports, observation.attachment)
    && (observation.attachment === "ACCEPTED") === (trace !== null);
}

export function positiveLegacyTrace(trace) {
  return Boolean(trace && trace.observations.every(observation => observation.phase === "COMPLETE"));
}

export function requireLegacySources(tooling) {
  for (const [file, bytes, sha] of [[LEGACY_FILE, 7290, "62814787c4bc16c2e9fb589c4671c97688ead65bbb249038123c1ea70774357b"],
    ["onboarding-owned-issuer.ts", 7_037, "34fc8c4ccfdee65f91c97b957d7677276b90e2876cc00f7cfb1e8f021a63e429"]]) {
    const value = readFileSync(join(tooling, "tests/e2e/auth", file));
    if (value.length !== bytes || createHash("sha256").update(value).digest("hex") !== sha) refuse();
  }
}

export function requireLegacyListing(report) {
  if (!Array.isArray(report?.errors) || report.errors.length || !Array.isArray(report.suites)) refuse();
  const specs = [];
  const visit = suites => { for (const suite of suites) { specs.push(...suite.specs ?? []); if (suite.suites) visit(suite.suites); } };
  visit(report.suites);
  const item = specs[0], row = item?.tests?.[0];
  if (specs.length !== 1 || item.file !== LEGACY_FILE || item.title !== LEGACY_CASE || item.tests.length !== 1
      || row.projectName !== "chromium" || row.expectedStatus !== "passed" || !Array.isArray(row.results) || row.results.length) refuse();
}

export function admitLegacyPair(reportRaw, runtimeRaw, intentRaw, source, owner, build) {
  const report = readClosed(reportRaw), runtime = readClosed(runtimeRaw), intent = readClosed(intentRaw);
  if (!/^[a-f0-9]{64}$/.test(build) || !keys(intent, ["owner", "head", "selectedCases", "once", "source", "buildIdSHA256"])
      || intent.owner !== owner || intent.head !== source.carrierHead || intent.selectedCases !== 1 || intent.once !== true
      || !same(intent.source, source) || intent.buildIdSHA256 !== build) refuse();
  if (!keys(runtime, ["schemaVersion", "kind", "source", "buildIdSHA256", "buildUnchanged", "nativeExit", "nativeCloseObserved", "signal",
    "appUnchanged", "deadline", "forced", "groupSettlement", "workflowStops", "rawOutputRetained", "acceptance"])
      || runtime.schemaVersion !== 1 || runtime.kind !== "ERA_LEGACY_RECOVERY_CHILD_RUNTIME" || !same(runtime.source, source)
      || runtime.buildIdSHA256 !== build || runtime.buildUnchanged !== true || runtime.appUnchanged !== true || runtime.nativeCloseObserved !== true
      || !(runtime.signal === null ? int(runtime.nativeExit, 255) : runtime.signal === "PRESENT" && runtime.nativeExit === null)
      || typeof runtime.deadline !== "boolean" || typeof runtime.forced !== "boolean" || (runtime.forced && !runtime.deadline)
      || runtime.groupSettlement !== "UNKNOWN_NOT_INFERRED_FROM_CHILD_CLOSE" || runtime.workflowStops !== "EXTERNAL_PROVIDER_READBACK_REQUIRED"
      || runtime.rawOutputRetained !== false || runtime.acceptance !== false) refuse();
  if (!keys(report, ["schemaVersion", "kind", "source", "buildIdSHA256", "status", "nativeRunStatus", "nativeTestStatus", "retry0", "durationMs",
    "trace", "traceObservation", "sourceBindingVerified", "globalErrors", "unexpectedOutput", "physicalOrReleaseCredit"])
      || report.schemaVersion !== 2 || report.kind !== "ERA_LEGACY_RECOVERY_CLOSED" || !same(report.source, source)
      || report.buildIdSHA256 !== build || report.sourceBindingVerified !== true || !has(["passed", "failed"], report.status)
      || !has(runStatuses, report.nativeRunStatus) || !has(testStatuses, report.nativeTestStatus)
      || typeof report.retry0 !== "boolean" || !(report.durationMs === null || int(report.durationMs, 735_000))
      || !int(report.globalErrors, 20) || typeof report.unexpectedOutput !== "boolean" || report.physicalOrReleaseCredit !== false
      || !traceObservationMatches(report.traceObservation, report.trace)) refuse();
  if (report.trace !== null) readLegacyTrace(Buffer.from(JSON.stringify(report.trace)));
  if (report.status === "passed" && (runtime.nativeExit !== 0 || runtime.deadline || runtime.forced || report.nativeRunStatus !== "passed"
      || report.nativeTestStatus !== "passed" || !report.retry0 || report.durationMs === null || report.globalErrors || report.unexpectedOutput
      || !positiveLegacyTrace(report.trace))) refuse();
  return { report, runtime };
}
