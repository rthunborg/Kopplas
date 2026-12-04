import { createHash } from "node:crypto";
import { normalizeDiagnostic } from "./native-recipient-case-diagnostic.mjs";
export const CASES = Object.freeze(["renewed-current", "legacy-expired"]);
export const IMAGE_CAP = 2 * 1024 * 1024;
export const TOTAL_CAP = 12 * 1024 * 1024;
const need = (condition, code) => { if (!condition) throw new Error(code); };
const titles = CASES.map(mode => `[P0] ${mode}: native short code, guarded deadline and intended first-admin outcome`);
/** Pure projection only. Trusted app PNG inspector is supplied by the fixed reporter. */
export function selectedNativeMode(test, expectedFile) {
  const mode = CASES[titles.indexOf(test.title)];
  need(mode && test.expectedStatus === "passed" && test.location.file === expectedFile && test.parent.project()?.name === "chromium" && test.titlePath().includes("Era native recipient first-admin supplement"), "EXACT_NATIVE_CASE_REQUIRED");
  return mode;
}
/** Recognize metadata shape only. Never read a path value or body bytes. */
function ignoredErrorContext(a, result) {
  if (a === null || typeof a !== "object" || !["failed", "timedOut", "interrupted"].includes(result.status) || result.errors.length === 0 || a.name !== "error-context" || a.contentType !== "text/markdown") return false;
  const keys = Object.keys(a), path = Object.getOwnPropertyDescriptor(a, "path"), body = Object.getOwnPropertyDescriptor(a, "body");
  return keys.every(k => ["name", "contentType", "path", "body"].includes(k)) && keys.includes("path") && path !== undefined && Object.hasOwn(path, "value") && (body === undefined || Object.hasOwn(body, "value") && body.value === undefined);
}
export function projectNativeFrames(test, result, inspectPng, expectedFile, diagnostic) {
  const mode = selectedNativeMode(test, expectedFile);
  need(result.retry === 0 && ["passed", "failed", "timedOut", "skipped", "interrupted"].includes(result.status) && Number.isSafeInteger(result.duration) && result.duration >= 0 && result.duration <= (mode === "renewed-current" ? 360_000 : 180_000) && Array.isArray(result.errors) && result.errors.length <= 20, "CLOSED_NATIVE_RESULT_REQUIRED");
  need(Array.isArray(result.attachments) && result.attachments.length <= (mode === "renewed-current" ? 6 : 2) + (result.status !== "passed" && result.errors.length > 0 ? 1 : 0), "CLOSED_NATIVE_ATTACHMENTS_REQUIRED");
  const frames = [], names = new Set(); let ignoredErrorContexts = 0;
  for (const a of result.attachments) {
    if (ignoredErrorContext(a, result)) { need(++ignoredErrorContexts <= 1, "DUPLICATE_ERROR_CONTEXT_METADATA"); continue; }
    const match = /^era-native-recipient-(code-error|code-entry|current|expired)-(desktop|phone)$/.exec(a.name);
    need(match && !names.has(a.name) && a.path === undefined && a.contentType === "image/png", "CLOSED_NATIVE_FRAME_REQUIRED");
    const b = a.body;
    need(Buffer.isBuffer(b) && b.length > 60 && b.length <= IMAGE_CAP, "CLOSED_NATIVE_FRAME_REQUIRED");
    need(mode === "legacy-expired" ? match[1] === "expired" : match[1] !== "expired", "NATIVE_FRAME_MODE_REQUIRED");
    let at = 8, count = 0;
    while (at < b.length) { need(++count <= 256 && at + 12 <= b.length, "NATIVE_PNG_CHUNK_BOUND"); const n = b.readUInt32BE(at), type = b.toString("ascii", at + 4, at + 8); need(["IHDR", "PLTE", "tRNS", "IDAT", "IEND", "sRGB", "gAMA", "cHRM", "pHYs"].includes(type) && n <= b.length - at - 12, "NATIVE_PNG_PRIVATE_METADATA_REFUSED"); at += n + 12; }
    need(at === b.length, "NATIVE_PNG_CLOSED_END_REQUIRED");
    const dims = inspectPng(b), wanted = match[2] === "desktop" ? [1440, 900] : [360, 640];
    need(dims.width === wanted[0] && dims.height === wanted[1] && [2, 6].includes(b[25]), "NATIVE_FRAME_VIEWPORT_REQUIRED");
    names.add(a.name); frames.push({ name: a.name, mediaType: "image/png", width: dims.width, height: dims.height, bytes: b.length, sha256: createHash("sha256").update(b).digest("hex"), body: b.toString("base64") });
  }
  if (result.status === "passed") need(result.errors.length === 0 && frames.length === (mode === "renewed-current" ? 6 : 2), "NATIVE_PASS_INCOMPLETE");
  return { mode, status: result.status, retry: 0, durationMs: result.duration, nativeErrors: result.errors.length, frames, ignoredErrorContexts, diagnostic: normalizeDiagnostic(diagnostic) };
}
export function closeNativeFrames(rows, facts) {
  const valid = facts.binding === true && facts.globalErrors === 0 && facts.unexpectedOutput === false && facts.invalid === false && rows.length === 2 && new Set(rows.map(r => r.mode)).size === 2 && CASES.every(mode => rows.some(r => r.mode === mode)) && rows.reduce((n, r) => n + r.frames.reduce((m, f) => m + f.bytes, 0), 0) <= TOTAL_CAP;
  const passed = valid && facts.nativeRunStatus === "passed" && rows.every(r => r.status === "passed" && r.nativeErrors === 0 && r.frames.length === (r.mode === "renewed-current" ? 6 : 2)) && /^[a-f0-9]{64}$/.test(facts.buildIdSHA256 ?? "");
  return { producerValid: valid, status: passed ? "passed" : "failed", originalPNGs: passed ? 8 : 0, selectedCases: rows.map(row => ({ ...row, frames: passed ? row.frames : [] })) };
}
