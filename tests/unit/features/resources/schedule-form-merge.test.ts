import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeRenderedSchedule } from "../../../../src/features/resources/schedule-form-merge";
import { validateWorkHoursInput, type WorkShift } from "../../../../src/features/resources/work-hours";

test("[P0] preserves non-rendered same-day shifts and breaks when editing the compact schedule form", () => {
  const merged = mergeRenderedSchedule(
    [{ weekday: 1, start: "08:00", end: "16:00", breaks: [{ start: "12:00", end: "12:30" }] }],
    [
      { weekday: 1, start: "07:00", end: "16:00", breaks: [{ start: "10:00", end: "10:15" }, { start: "13:00", end: "13:15" }] },
      { weekday: 1, start: "17:00", end: "20:00", breaks: [] },
    ],
  );

  assert.deepEqual(merged, [
    { weekday: 1, start: "08:00", end: "16:00", breaks: [{ start: "12:00", end: "12:30" }, { start: "13:00", end: "13:15" }] },
    { weekday: 1, start: "17:00", end: "20:00", breaks: [] },
  ]);
});

test("[P0] treats a fully blank rendered schedule as an explicit clear", () => {
  assert.deepEqual(mergeRenderedSchedule([], [{ weekday: 1, start: "07:00", end: "16:00", breaks: [] }]), []);
});

test("[P0] retains hidden later shifts when the rendered first shift is cleared during a partial edit", () => {
  const merged = mergeRenderedSchedule(
    [{ weekday: 2, start: "07:00", end: "16:00", breaks: [] }],
    [
      { weekday: 1, start: "07:00:00", end: "10:00:00", breaks: [] },
      { weekday: 1, start: "13:00:00", end: "16:00:00", breaks: [{ start: "14:00:00", end: "14:15:00" }] },
      { weekday: 2, start: "07:00:00", end: "16:00:00", breaks: [] },
    ],
  );

  assert.deepEqual(merged, [
    { weekday: 1, start: "13:00:00", end: "16:00:00", breaks: [{ start: "14:00:00", end: "14:15:00" }] },
    { weekday: 2, start: "07:00:00", end: "16:00:00", breaks: [] },
  ]);
});

test("[P0] preserves unchanged PostgreSQL time precision instead of rewriting it to the compact form value", () => {
  const stored = [{ weekday: 1, start: "07:00:30.123456", end: "16:00:30.123456", breaks: [{ start: "12:00:30.123456", end: "12:30:30.123456" }] }];
  const merged = mergeRenderedSchedule([{ weekday: 1, start: "07:00", end: "16:00", breaks: [{ start: "12:00", end: "12:30" }] }], stored);
  assert.deepEqual(merged, stored);
});

test("[P0] fails closed when the stored preservation baseline is malformed", () => {
  assert.equal(mergeRenderedSchedule([{ weekday: 1, start: "07:00", end: "16:00", breaks: [] }], [{ weekday: 1, start: "invalid", end: "16:00", breaks: [] }]), null);
});

const preciseShift: WorkShift = {
  weekday: 1,
  start: "07:00:30.123456",
  end: "16:00:45.654321",
  breaks: [{ start: "12:00:10.000001", end: "12:30:20.999999" }],
};
const compactShift: WorkShift = {
  weekday: 1, start: "07:00", end: "16:00", breaks: [{ start: "12:00", end: "12:30" }],
};

test("[P0] preserves every untouched endpoint independently when one compact field changes", () => {
  const cases: { label: string; submitted: WorkShift; expected: WorkShift }[] = [
    {
      label: "shift start", submitted: { ...compactShift, start: "08:00" },
      expected: { ...preciseShift, start: "08:00" },
    },
    {
      label: "shift end", submitted: { ...compactShift, end: "17:00" },
      expected: { ...preciseShift, end: "17:00" },
    },
    {
      label: "break start",
      submitted: { ...compactShift, breaks: [{ start: "12:05", end: "12:30" }] },
      expected: { ...preciseShift, breaks: [{ start: "12:05", end: preciseShift.breaks[0]!.end }] },
    },
    {
      label: "break end",
      submitted: { ...compactShift, breaks: [{ start: "12:00", end: "12:35" }] },
      expected: { ...preciseShift, breaks: [{ start: preciseShift.breaks[0]!.start, end: "12:35" }] },
    },
  ];
  for (const { label, submitted, expected } of cases) {
    const merged = mergeRenderedSchedule([submitted], [preciseShift]);
    assert.deepEqual(merged, [expected], label);
    assert.equal(validateWorkHoursInput({ shifts: merged }).ok, true, label);
  }
});

test("[P0] honors explicit second and microsecond input even within the same displayed minute", () => {
  for (const submitted of [
    {
      ...compactShift, start: "07:00:31.123457", end: "16:00:46.654322",
      breaks: [{ start: "12:00:11.000002", end: "12:30:21.999998" }],
    },
    {
      ...compactShift, start: "07:00:00", end: "16:00:00",
      breaks: [{ start: "12:00:00", end: "12:30:00" }],
    },
  ]) {
    const merged = mergeRenderedSchedule([submitted], [preciseShift]);
    assert.deepEqual(merged, [submitted]);
    assert.equal(validateWorkHoursInput({ shifts: merged }).ok, true);
  }
});

test("[P0] clearing the first break preserves shift precision, later breaks and hidden split shifts", () => {
  const laterBreak = { start: "14:00:01.123456", end: "14:15:02.654321" };
  const laterShift: WorkShift = {
    weekday: 1, start: "18:00:03.123456", end: "20:00:04.654321", breaks: [],
  };
  const stored = [{ ...preciseShift, breaks: [...preciseShift.breaks, laterBreak] }, laterShift];
  const merged = mergeRenderedSchedule([{ ...compactShift, breaks: [] }], stored);
  assert.deepEqual(merged, [{ ...preciseShift, breaks: [laterBreak] }, laterShift]);
  assert.equal(validateWorkHoursInput({ shifts: merged }).ok, true);
  assert.deepEqual(mergeRenderedSchedule([], stored), [], "Blank-all remains an explicit clear");
});

test("[P0] does not repair malformed submitted endpoint suffixes using a valid stored prefix", () => {
  const cases: { submitted: WorkShift; value: (shift: WorkShift) => string; invalid: string }[] = [
    { submitted: { ...compactShift, start: "07:00:99" }, value: shift => shift.start, invalid: "07:00:99" },
    { submitted: { ...compactShift, end: "16:00garbage" }, value: shift => shift.end, invalid: "16:00garbage" },
    {
      submitted: { ...compactShift, breaks: [{ start: "12:00:10.1234567", end: "12:30" }] },
      value: shift => shift.breaks[0]!.start, invalid: "12:00:10.1234567",
    },
    {
      submitted: { ...compactShift, breaks: [{ start: "12:00", end: "12:30:99" }] },
      value: shift => shift.breaks[0]!.end, invalid: "12:30:99",
    },
  ];
  for (const { submitted, value, invalid } of cases) {
    const merged = mergeRenderedSchedule([submitted], [preciseShift]);
    assert.ok(merged);
    assert.equal(value(merged[0]!), invalid);
    assert.equal(validateWorkHoursInput({ shifts: merged }).ok, false);
  }
});

test("[P0] restored precision does not bypass range or overlap validation", () => {
  const merged = mergeRenderedSchedule([
    { ...compactShift, breaks: [{ start: "12:00", end: "12:00" }] },
  ], [preciseShift]);
  assert.deepEqual(merged, [{
    ...preciseShift, breaks: [{ start: preciseShift.breaks[0]!.start, end: "12:00" }],
  }]);
  assert.equal(validateWorkHoursInput({ shifts: merged }).ok, false, "A changed end cannot precede a retained precise start");

  const hidden: WorkShift = { weekday: 1, start: "17:00:00.000001", end: "18:00:00.000001", breaks: [] };
  const overlap = mergeRenderedSchedule([{ ...compactShift, end: "17:30" }], [preciseShift, hidden]);
  assert.deepEqual(overlap, [{ ...preciseShift, end: "17:30" }, hidden]);
  assert.equal(validateWorkHoursInput({ shifts: overlap }).ok, false, "Hidden split shifts still participate in overlap validation");
});
