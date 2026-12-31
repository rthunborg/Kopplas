import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeRenderedException, normalizeStoredExceptions } from "../../../../src/features/resources/resource-form-inputs";
import { validateCapacityInputs } from "../../../../src/features/resources/capacity-inputs";

test("[P0] accepts read-model serialized full-day exception history for a subsequent form save", () => {
  const normalized = normalizeStoredExceptions([{ kind: "blocked_time", date: "2026-10-16", start: null, end: null }]);
  assert.deepEqual(normalized, [{ kind: "blocked_time", date: "2026-10-16" }]);
  assert.equal(validateCapacityInputs({ exceptions: normalized }).ok, true);
});

test("[P0] retains malformed persisted exception entries so command validation rejects them", () => {
  const normalized = normalizeStoredExceptions([null]);
  assert.deepEqual(normalized, [null]);
  assert.equal(validateCapacityInputs({ exceptions: normalized }).ok, false);
});

test("[P0] preserves seconds and microseconds when the compact rendered exception is unchanged", () => {
  const existing = [{ kind: "blocked_time", date: "2026-10-16", start: "09:00:30.123456", end: "12:00:30.123456" }];
  assert.deepEqual(mergeRenderedException({ kind: "blocked_time", date: "2026-10-16", start: "09:00", end: "12:00" }, existing), existing);
});

const preciseException = {
  kind: "blocked_time", date: "2026-10-16", start: "09:00:30.123456", end: "12:00:45.654321",
};
const compactException = {
  kind: "blocked_time", date: "2026-10-16", start: "09:00", end: "12:00",
};
const hiddenException = Object.freeze({ kind: "leave", date: "2026-10-19" });

test("[P0] preserves the untouched endpoint independently when only exception start or end changes", () => {
  const cases = [
    {
      submitted: { ...compactException, start: "10:00" },
      expected: { ...preciseException, start: "10:00" },
    },
    {
      submitted: { ...compactException, end: "13:00" },
      expected: { ...preciseException, end: "13:00" },
    },
  ];
  const stored = Object.freeze({ ...preciseException });
  for (const { submitted, expected } of cases) {
    const merged = mergeRenderedException(submitted, [stored, hiddenException]);
    assert.deepEqual(merged, [expected, hiddenException]);
    assert.equal(merged[1], hiddenException, "The non-rendered tail is not rewritten");
    assert.equal(validateCapacityInputs({ exceptions: merged }).ok, true);
  }
  assert.deepEqual(stored, preciseException, "The original read-model object is not mutated");
});

test("[P0] honors explicit exception seconds and microseconds within the same displayed minute", () => {
  const cases = [
    {
      submitted: { ...compactException, start: "09:00:31.123457" },
      expected: { ...preciseException, start: "09:00:31.123457" },
    },
    {
      submitted: { ...compactException, end: "12:00:46.654322" },
      expected: { ...preciseException, end: "12:00:46.654322" },
    },
    {
      submitted: { ...compactException, start: "09:00:00", end: "12:00:00" },
      expected: { ...compactException, start: "09:00:00", end: "12:00:00" },
    },
  ];
  for (const { submitted, expected } of cases) {
    const merged = mergeRenderedException(submitted, [preciseException, hiddenException]);
    assert.deepEqual(merged, [expected, hiddenException]);
    assert.equal(validateCapacityInputs({ exceptions: merged }).ok, true);
  }
});

test("[P0] does not carry exception precision across a changed date or kind", () => {
  for (const submitted of [
    { ...compactException, date: "2026-10-17" },
    { ...compactException, kind: "absence" },
    { ...compactException, date: "2026-10-17", kind: "training" },
  ]) {
    const merged = mergeRenderedException(submitted, [preciseException, hiddenException]);
    assert.deepEqual(merged, [submitted, hiddenException]);
    assert.equal(merged[0], submitted);
    assert.equal(merged[1], hiddenException);
    assert.equal(validateCapacityInputs({ exceptions: merged }).ok, true);
  }
});

test("[P0] preserves full-day transitions without restoring omitted times or changing the hidden tail", () => {
  const fullDay = { kind: "blocked_time", date: "2026-10-16" };
  const normalized = normalizeStoredExceptions([{ ...fullDay, start: null, end: null }, hiddenException]);
  const toFullDay = mergeRenderedException(fullDay, [preciseException, hiddenException]);
  assert.deepEqual(toFullDay, [fullDay, hiddenException]);
  assert.equal(toFullDay[0], fullDay);
  assert.equal(validateCapacityInputs({ exceptions: toFullDay }).ok, true);

  const toTimed = mergeRenderedException(compactException, normalized);
  assert.deepEqual(toTimed, [compactException, hiddenException]);
  assert.equal(toTimed[0], compactException);
  assert.equal(validateCapacityInputs({ exceptions: toTimed }).ok, true);

  const unchanged = mergeRenderedException(fullDay, normalized);
  assert.deepEqual(unchanged, normalized);
  assert.equal(unchanged[0], normalized[0], "An unchanged full day retains its prior object");
  assert.equal(unchanged[1], normalized[1]);
});

test("[P0] leaves malformed or partial exception submissions invalid instead of restoring a valid prefix", () => {
  const cases = [
    {
      submitted: { ...compactException, start: "09:00:99" },
      expected: { ...preciseException, start: "09:00:99" },
    },
    {
      submitted: { ...compactException, end: "12:00garbage" },
      expected: { ...preciseException, end: "12:00garbage" },
    },
    {
      submitted: { ...compactException, start: "09:00:30.1234567" },
      expected: { ...preciseException, start: "09:00:30.1234567" },
    },
    {
      submitted: { ...compactException, end: "12:00:45.1234567" },
      expected: { ...preciseException, end: "12:00:45.1234567" },
    },
    {
      submitted: { ...compactException, start: "" },
      expected: { ...preciseException, start: "" },
    },
    {
      submitted: { ...compactException, end: undefined },
      expected: { ...compactException, end: undefined },
    },
    {
      submitted: { ...compactException, start: null },
      expected: { ...compactException, start: null },
    },
  ];
  for (const { submitted, expected } of cases) {
    const merged = mergeRenderedException(submitted, [preciseException, hiddenException]);
    assert.deepEqual(merged, [expected, hiddenException]);
    assert.equal(merged[1], hiddenException);
    assert.equal(validateCapacityInputs({ exceptions: merged }).ok, false);
  }
});

test("[P0] merged precision and retained history still pass through actual exception validation", () => {
  const reversed = mergeRenderedException({ ...compactException, end: "09:00" }, [preciseException, hiddenException]);
  assert.deepEqual(reversed, [{ ...preciseException, end: "09:00" }, hiddenException]);
  assert.equal(validateCapacityInputs({ exceptions: reversed }).ok, false);

  const invalidTail = { kind: "absence", date: "2026-10-20", start: "invalid", end: "12:00" };
  const retained = mergeRenderedException({ ...compactException, end: "13:00" }, [preciseException, invalidTail]);
  assert.equal(retained[1], invalidTail);
  assert.equal(validateCapacityInputs({ exceptions: retained }).ok, false, "Hidden invalid history is not removed or repaired");

  for (const submitted of [null, "invalid", { ...compactException, kind: "unknown" }]) {
    const merged = mergeRenderedException(submitted, [preciseException, hiddenException]);
    assert.deepEqual(merged, [submitted, hiddenException]);
    assert.equal(validateCapacityInputs({ exceptions: merged }).ok, false);
  }
});
