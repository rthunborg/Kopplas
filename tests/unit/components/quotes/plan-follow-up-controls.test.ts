/**
 * Source contract for the planning dialog's local draft. React native form actions reset
 * uncontrolled controls after a returned action, including a returned server error. The note
 * must therefore have the same local ownership as the due date. Browser retry coverage verifies
 * the React behavior; these checks keep its field/reset wiring from regressing without JSX tooling.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const source = readFileSync(
  path.join(process.cwd(), "src/components/quotes/PlanFollowUpButton.tsx"),
  "utf8",
);

function field(tag: string, testId: string): string {
  const match = source.match(new RegExp(`<${tag}\\b(?:(?!/>)[\\s\\S])*?data-testid="${testId}"(?:(?!/>)[\\s\\S])*?/>`));
  assert.ok(match, `${testId} must remain a native ${tag}`);
  return match[0];
}

test("planning draft note survives returned action errors and remains editable for retry", () => {
  assert.match(source, /const \[note, setNote\] = useState<string>\(""\)/);
  const note = field("textarea", "plan-follow-up-note");
  assert.match(note, /name="note"/);
  assert.match(note, /value=\{note\}/);
  assert.match(note, /onChange=\{\(e\) => setNote\(e\.target\.value\)\}/);
  assert.doesNotMatch(note, /\b(?:disabled|defaultValue)\b/);
  assert.match(note, /readOnly=\{pending\}/);
  assert.equal((note.match(/readOnly/g) ?? []).length, 1);
  assert.doesNotMatch(note, /state\./);
  // Only edits and explicit close may change the note; no submit/effect/error reset.
  assert.equal((source.match(/setNote\(/g) ?? []).length, 2);
});

test("explicit close resets both draft fields and retires the stale error banner", () => {
  const close = source.match(/const closeDialog = \(\) => \{([\s\S]*?)\n  \};/);
  assert.ok(close);
  assert.match(close[1], /setOpen\(false\)/);
  assert.match(close[1], /setDueDate\(""\)/);
  assert.match(close[1], /setNote\(""\)/);
  assert.match(close[1], /setBannerDismissed\(true\)/);
  assert.match(source, /onClose=\{closeDialog\} busy=\{pending\}/);
  assert.match(source, /onClick=\{closeDialog\}\s+disabled=\{pending\}/);
});

test("planning retains native action, due-date gating and server-derived success", () => {
  assert.match(source, /action=\{formAction\}/);
  assert.match(source, /onSubmit=\{\(\) => setBannerDismissed\(false\)\}/);
  assert.match(source, /const dialogOpen = open && state\.status !== "success"/);
  assert.match(source, /const confirmDisabled = pending \|\| dueDate\.length === 0/);
  const due = field("input", "plan-follow-up-due-date");
  assert.match(due, /name="due_date"/);
  assert.match(due, /value=\{dueDate\}/);
  assert.match(due, /min=\{minDate\}/);
  assert.match(due, /readOnly=\{pending\}/);
  assert.equal((due.match(/readOnly/g) ?? []).length, 1);
  assert.doesNotMatch(due, /\b(?:disabled|defaultValue)\b/);
  assert.match(source, /name="quote_id" value=\{quoteId\}/);
  assert.match(source, /name="quote_version_id" value=\{quoteVersionId\}/);
});

test("completion outcome freezes only during pending and retains controlled retry values", () => {
  const completion = readFileSync(path.join(process.cwd(), "src/components/quotes/FollowUpSheet.tsx"), "utf8");
  const outcome = completion.match(/<textarea\b[\s\S]*?data-testid="complete-follow-up-outcome"[\s\S]*?\/>/);
  assert.ok(outcome);
  assert.match(outcome[0], /name="outcome"/);
  assert.match(outcome[0], /value=\{outcome\}/);
  assert.match(outcome[0], /onChange=\{\(e\) => setOutcome\(e\.target\.value\)\}/);
  assert.match(outcome[0], /readOnly=\{pending\}/);
  assert.equal((outcome[0].match(/readOnly/g) ?? []).length, 1);
  assert.doesNotMatch(outcome[0], /\b(?:disabled|defaultValue)\b|state\./);
  assert.equal((completion.match(/setOutcome\(/g) ?? []).length, 2);
  assert.match(completion, /action=\{formAction\}/);
  assert.match(completion, /onClose=\{closeDialog\} busy=\{pending\}/);
});
