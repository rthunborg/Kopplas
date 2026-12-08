import assert from "node:assert/strict";
import { loadingSignalJoinRefusals } from "../../tests/support/loading-signal-tape-03.mjs";
import { constants } from "node:fs";
import { lstat, open, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TITLE = "E35-8-T-loading / AC6: held authoritative detail navigation retains selected identity until the real response";
export const SUITE = "Story 35.8 presentation 1280x900";
export const GREP = "Story 35[.]8 presentation 1280x900 E35-8-T-loading / AC6:";
const REF = "refs/heads/codex/35-8-desktop-passive-terminal-markers-20261208";
const SPEC = "calculation-editor-design.e2e.spec.ts";
export const snapshotDispositions = Object.freeze(["UNAVAILABLE", "SKIPPED_PAGE_CLOSED", "SKIPPED_INITIAL_EPOCH", "TAPE_ABSENT", "RETURNED_ABSENT", "RETURNED_PRESENT", "READ_TIMEOUT", "READ_REJECTED"]);
const SIGNAL_KEYS = ["cancellationSource", "inputKind", "observedSignalAbort", "ordering", "relation", "suppliedSignal"];
const UNKNOWN = Object.freeze({ relation: "unknown", inputKind: "unknown", suppliedSignal: "unknown",
  observedSignalAbort: "unknown", ordering: "not-established", cancellationSource: "unknown" });
const UNKNOWN_PASSIVE_TERMINAL = Object.freeze({ availability: "unavailable", phase: "unknown", terminal: "unknown" });
const PASSIVE_EVENTS = ["requestfinished", "requestfailed", "document-request-issued", "main-frame-commit", "release-published",
  "terminal-assertion-settled", "cleanup-started", "owned-routes-attempt-ended", "owned-handler-removal-attempt-ended",
  "owned-page-close-started", "owned-page-close-attempt-ended", "client-collection-attempt-ended", "owned-observer-detach-attempt-ended"];

/** Existing selected-request public events only; never Response.finished(), initiator or cause. */
export function projectPassiveTerminal(value) {
  try {
    if (!value || Array.isArray(value) || Object.keys(value).sort().join(",") !== "availability,cleanupOnly,detached,firstPostInputMainFrameCommit,preCleanup"
      || value.availability !== "available" || value.detached !== true) return UNKNOWN_PASSIVE_TERMINAL;
    const phases = [value.preCleanup, value.cleanupOnly], terminals = [];
    for (const [index, phase] of phases.entries()) {
      if (!phase || Array.isArray(phase) || Object.keys(phase).sort().join(",") !== "availability,commitsTruncated,documentRequests,documentRequestsTruncated,events,eventsTruncated,exactRequestSelected,exactTerminal,firstPostInputDocumentRequest,mainFrameCommits,selectedKind"
        || phase.availability !== "available" || phase.exactRequestSelected !== true
        || !["document", "client-rsc"].includes(phase.selectedKind) || phase.eventsTruncated !== false || phase.commitsTruncated !== false
        || !Array.isArray(phase.events) || phase.events.length > 16) return UNKNOWN_PASSIVE_TERMINAL;
      const current = [];
      for (const row of phase.events) {
        if (!row || Array.isArray(row) || !PASSIVE_EVENTS.includes(row.event)
          || Object.keys(row).sort().join(",") !== (row.event === "requestfailed" ? "event,failure" : "event")
          || row.event === "requestfailed" && !["aborted", "blocked-by-client", "other", "unavailable"].includes(row.failure)) return UNKNOWN_PASSIVE_TERMINAL;
        if (["requestfinished", "requestfailed"].includes(row.event)) current.push(row.event);
      }
      const control = phase.events.map(row => row.event).filter(event => ![
        "requestfinished", "requestfailed", "document-request-issued", "main-frame-commit",
      ].includes(event)).join(",");
      if (index === 0 && !["", "release-published", "release-published,terminal-assertion-settled"].includes(control))
        return UNKNOWN_PASSIVE_TERMINAL;
      if (index === 1) {
        const start = "cleanup-started,owned-routes-attempt-ended,owned-handler-removal-attempt-ended,";
        const end = "client-collection-attempt-ended,owned-observer-detach-attempt-ended";
        if (phase.events[0]?.event !== "cleanup-started" || phase.events.at(-1)?.event !== "owned-observer-detach-attempt-ended"
          || ![start + end, start + "owned-page-close-started,owned-page-close-attempt-ended," + end].includes(control)
          || phase.selectedKind !== phases[0].selectedKind) return UNKNOWN_PASSIVE_TERMINAL;
      }
      terminals.push(current);
      const cumulative = terminals.flat();
      const expected = cumulative.length === 0 ? "not-observed" : cumulative.length === 1 ? cumulative[0] : "multiple-events";
      if (phase.exactTerminal !== expected) return UNKNOWN_PASSIVE_TERMINAL;
    }
    const positions = phase => phase.events.flatMap((row, index) => row.event === "main-frame-commit" ? [index] : []);
    const terminalPosition = rows => rows.findIndex(row => row.event === "requestfinished" || row.event === "requestfailed");
    const relation = (position, terminal) => terminal < 0 ? "exact-terminal-not-observed" : position < terminal ? "before" : "after";
    const beforeRows = phases[0].events, finalRows = beforeRows.concat(phases[1].events);
    const beforeTerminal = terminalPosition(beforeRows), finalTerminal = terminalPosition(finalRows);
    const [beforeCommits, cleanupCommits] = phases.map(positions);
    if (beforeCommits.length + cleanupCommits.length > 4) return UNKNOWN_PASSIVE_TERMINAL;
    const commitRowsMatch = (phase, expected) => Array.isArray(phase.mainFrameCommits)
      && phase.mainFrameCommits.length === expected.length
      && phase.mainFrameCommits.every((row, index) => row && Object.keys(row).join(",") === "relativeToExactTerminal"
        && row.relativeToExactTerminal === expected[index]);
    if (!commitRowsMatch(phases[0], beforeCommits.map(position => relation(position, beforeTerminal)))
      || !commitRowsMatch(phases[1], cleanupCommits.map(position => relation(position + beforeRows.length, finalTerminal))))
      return UNKNOWN_PASSIVE_TERMINAL;
    const firstInBody = beforeCommits.length > 0;
    const firstCommit = firstInBody ? beforeCommits[0] : cleanupCommits.length ? beforeRows.length + cleanupCommits[0] : -1;
    const first = value.firstPostInputMainFrameCommit;
    if (firstCommit < 0 ? first !== "not-observed"
      : !first || Object.keys(first).sort().join(",") !== "relativeToCleanup,relativeToExactTerminal"
        || first.relativeToCleanup !== (firstInBody ? "before-cleanup" : "cleanup-only")
        || first.relativeToExactTerminal !== relation(firstCommit, finalTerminal)) return UNKNOWN_PASSIVE_TERMINAL;
    const all = terminals.flat();
    if (all.length > 1) return { availability: "ambiguous", phase: "unknown", terminal: "unknown" };
    return all.length === 0 ? { availability: "available", phase: "not-observed", terminal: "not-observed" }
      : { availability: "available", phase: terminals[0].length ? "before-cleanup" : "cleanup-only", terminal: all[0] };
  } catch { return UNKNOWN_PASSIVE_TERMINAL; }
}

const NULL_NATIVE = { report: "unavailable", nativeCase: "unknown", response: "unknown", strictTerminal: "unknown", signal: UNKNOWN, joinRefusal: "UNAVAILABLE", snapshotDisposition: "UNAVAILABLE", passiveTerminal: UNKNOWN_PASSIVE_TERMINAL };

function fixed(value, allowed) { return allowed.includes(value) ? value : "unknown"; }

function readBody(attachments, name, cap) {
  if (!Array.isArray(attachments)) return undefined;
  const items = attachments.filter(item => item?.name === name);
  if (items.length !== 1) return undefined;
  const item = items[0];
  if (item.contentType !== "application/json" || item.path !== undefined || typeof item.body !== "string"
    || item.body.length === 0 || item.body.length > cap * 2 || !/^[A-Za-z0-9+/]+={0,2}$/.test(item.body)) return undefined;
  const bytes = Buffer.from(item.body, "base64");
  if (bytes.length > cap || bytes.toString("base64") !== item.body) return undefined;
  try { return JSON.parse(bytes.toString("utf8")); } catch { return undefined; }
}

function parseSignal(value) {
  if (!value || Object.keys(value).sort().join(",") !== SIGNAL_KEYS.join(",")) return UNKNOWN;
  if (value.ordering !== "not-established" || value.cancellationSource !== "unknown") return UNKNOWN;
  if (value.relation !== "unique-exact-url-and-owned-request"
    || !["native-url","string"].includes(value.inputKind)
    || !["absent", "present", "aborted-at-read"].includes(value.suppliedSignal)
    || !["observed", "unknown"].includes(value.observedSignalAbort)
    || (value.suppliedSignal === "absent" && value.observedSignalAbort !== "unknown")
    || (value.suppliedSignal === "aborted-at-read" && value.observedSignalAbort !== "observed")) return UNKNOWN;
  return { relation: value.relation, inputKind: value.inputKind, suppliedSignal: value.suppliedSignal,
    observedSignalAbort: value.observedSignalAbort, ordering: "not-established", cancellationSource: "unknown" };
}


function parseSignalRecord(value) {
  const unavailable = { signal: UNKNOWN, joinRefusal: "UNAVAILABLE", snapshotDisposition: "UNAVAILABLE" };
  const keys = [...SIGNAL_KEYS, "joinRefusal", "snapshotDisposition"].sort();
  if (!value || Object.keys(value).sort().join(",") !== keys.join(",")
    || !loadingSignalJoinRefusals.includes(value.joinRefusal) || !snapshotDispositions.includes(value.snapshotDisposition)) return unavailable;
  const signal = parseSignal(Object.fromEntries(SIGNAL_KEYS.map(key => [key, value[key]])));
  if ((value.joinRefusal === "NONE") !== (signal.relation === "unique-exact-url-and-owned-request")) return unavailable;
  if (value.snapshotDisposition === "UNAVAILABLE") return unavailable;
  if (value.snapshotDisposition === "RETURNED_PRESENT" && value.joinRefusal === "SNAPSHOT_ABSENT") return unavailable;
  if (!["RETURNED_PRESENT", "UNAVAILABLE"].includes(value.snapshotDisposition) && value.joinRefusal !== "SNAPSHOT_ABSENT") return unavailable;
  return { signal, joinRefusal: value.joinRefusal, snapshotDisposition: value.snapshotDisposition };
}

export function projectNative(report) {
  try {
    let traversed = 0, selected;
    function visit(suite, ancestry, depth) {
      if (++traversed > 32 || depth > 10) throw Error("shape");
      if (!suite || !Array.isArray(suite.specs) || (suite.suites !== undefined && !Array.isArray(suite.suites))) throw Error("shape");
      const titles = [...ancestry, suite.title];
      for (const spec of suite.specs) {
        if (selected || spec.title !== TITLE || !titles.includes(SUITE)
          || ![SPEC, "calculations/" + SPEC, "tests/e2e/calculations/" + SPEC].includes(spec.file)
          || !Array.isArray(spec.tests) || spec.tests.length !== 1) throw Error("selection");
        selected = spec.tests[0];
      }
      for (const child of suite.suites ?? []) visit(child, titles, depth + 1);
    }
    if (!report || !Array.isArray(report.suites) || !Array.isArray(report.errors) || report.errors.length > 0) return NULL_NATIVE;
    for (const suite of report.suites) visit(suite, [], 0);
    if (!selected || selected.projectName !== "chromium" || !Array.isArray(selected.results) || selected.results.length !== 1) return NULL_NATIVE;
    const run = selected.results[0];
    if (run.retry !== 0) return NULL_NATIVE;
    const state = fixed(run.status, ["passed", "failed", "timedOut", "skipped", "interrupted"]);
    if (state === "unknown") return NULL_NATIVE;
    const old = readBody(run.attachments, "loading-navigation-correlation.json", 65_536);
    const strictTerminal = fixed(old?.terminalState, ["finished", "pending", "returned-error", "rejected", "not-started"]);
    const response = fixed(old?.responseState, ["received", "null", "pending", "rejected", "not-started"]);
    const { signal, joinRefusal, snapshotDisposition } = response === "received"
      ? parseSignalRecord(readBody(run.attachments, "loading-exact-input-signal.json", 2048))
      : { signal: UNKNOWN, joinRefusal: "UNAVAILABLE", snapshotDisposition: "UNAVAILABLE" };
    return { report: "available", nativeCase: state, response, strictTerminal, signal, joinRefusal, snapshotDisposition,
      passiveTerminal: projectPassiveTerminal(old?.passiveRequestLifecycle) };
  } catch { return NULL_NATIVE; }
}

async function readNative(path) {
  try {
    const expected = await lstat(path);
    if (!expected.isFile() || expected.size > 16 * 1024 * 1024 || expected.size === 0) return undefined;
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const actual = await handle.stat();
      if (!actual.isFile() || actual.ino !== expected.ino || actual.dev !== expected.dev || actual.size !== expected.size) return undefined;
      const bytes = Buffer.alloc(actual.size + 1);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      if (offset !== expected.size) return undefined;
      return JSON.parse(bytes.subarray(0, offset).toString("utf8"));
    } finally { await handle.close(); }
  } catch { return undefined; }
}

function acceptHosted(env) {
  if (process.platform !== "linux" || env.GITHUB_ACTIONS !== "true" || env.CI !== "true"
    || env.RUNNER_ENVIRONMENT !== "github-hosted" || env.GITHUB_EVENT_NAME !== "push"
    || env.GITHUB_REF !== REF || env.GITHUB_RUN_ATTEMPT !== "1" || env.GITHUB_JOB !== "loading-signal"
    || !/^[0-9]+$/.test(env.GITHUB_RUN_ID ?? "") || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "")
    || !isAbsolute(env.RUNNER_TEMP ?? "") || env.CALENDAR_FEED_CI_BROWSER_SUITE !== undefined
    || env.KOPPLAS_35_8_LOADING_SIGNAL_CAPTURE !== undefined
    || env.CALENDAR_FEED_CI_DISPOSABLE_STACK !== env.GITHUB_RUN_ID + ":1:loading-signal") throw Error("admission-refused");
}

async function main() {
  const env = { ...process.env };
  acceptHosted(env);
  const { runCalendarFeedRuntime, launchOwned, BROWSER_ARGS, STORY_35_8_BROWSER_ARGS } =
    await import("../ci/with-calendar-feed-runtime.mjs");
  const cwd = process.cwd(), nativePath = join(env.RUNNER_TEMP, "loading-signal-native.json");
  env.PLAYWRIGHT_JSON_OUTPUT_NAME = nativePath;
  const selectedArgs = [...STORY_35_8_BROWSER_ARGS, "--grep", GREP, "--retries=0"];
  let launches = 0;
  const { receipt, exitCode } = await runCalendarFeedRuntime({ mode: "browser", env, cwd }, {
    launch(command, args, childEnv, observe) {
      // Apply the narrower workload only at this isolated job's one launch seam.
      // The original validation, authority, readiness, and teardown paths are untouched.
      assert.equal(++launches, 1);
      assert.equal(command, "pnpm");
      assert.deepEqual(args, BROWSER_ARGS);
      return launchOwned(command, selectedArgs, { ...childEnv, KOPPLAS_35_8_LOADING_SIGNAL_CAPTURE: "1" }, cwd, observe);
    },
  });
  const native = projectNative(await readNative(nativePath));
  const lifecycle = {
    runnerExit: fixed(exitCode, [0,1]), launches,
    keyOutcome: fixed(receipt.keyOutcome, ["not-attempted","rollback-confirmed","deleted-confirmed","unverified"]),
    keyDeleted: receipt.keyDeleted === true,
    dbClosed: receipt.dbClosed === true,
    custodyRetained: receipt.custody !== null,
    nativeExit: Array.isArray(receipt.childExitCodes) && receipt.childExitCodes.length === 1 && Number.isInteger(receipt.childExitCodes[0])
      ? receipt.childExitCodes[0] : "unknown",
  };
  const report = { schema: 2, head: env.GITHUB_SHA, run: env.GITHUB_RUN_ID, attempt: 1, native, lifecycle, acceptance: 0 };
  await writeFile(join(env.RUNNER_TEMP, "loading-signal-closed.json"), JSON.stringify(report) + "\n", { flag: "wx", mode: 0o600 });
  if (exitCode !== 0 || native.nativeCase !== "passed" || native.response !== "received"
    || native.strictTerminal !== "finished") process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { console.error("loading-signal-control-unavailable"); process.exitCode = 1; });
}
