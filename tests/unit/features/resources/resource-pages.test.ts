import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readResourcePages, resourceReadError, RESOURCE_PAGE_BUDGET,
  type ResourcePageReads, type ResourceReadResponse,
} from "../../../../src/features/resources/resource-pages";
import { RLS_PAGE_SIZE } from "../../../../src/server/read-models/pagination";

const TENANT = "10000000-0000-0000-0000-000000000001";
const FOREIGN = "20000000-0000-0000-0000-000000000001";
const PROFILE_ID = "30000000-0000-0000-0000-000000000001";
const MEMBER_ID = "40000000-0000-0000-0000-000000000001";
const id = (value: number) => `00000000-0000-0000-0000-${String(value).padStart(12, "0")}`;
const date = (offset: number) => new Date(Date.UTC(2026, 0, offset + 1)).toISOString().slice(0, 10);
const PROFILE = { id: PROFILE_ID, tenant_id: TENANT, membership_id: MEMBER_ID, default_work_role_id: id(1), employment_percentage: 80 };
const exception = (value: number) => ({
  id: id(value), tenant_id: TENANT, person_profile_id: PROFILE_ID, entry_kind: "exception", weekday: null,
  local_date: date(value), exception_kind: "leave", starts_at: null, ends_at: null,
});
const weekly = (value: number, profileId: string | null = PROFILE_ID) => ({
  id: id(value), tenant_id: TENANT, person_profile_id: profileId, entry_kind: "weekly_shift", weekday: 1,
  local_date: null, exception_kind: null, starts_at: "07:00:00.123456", ends_at: "10:00:00.654321",
});
const role = (value: number, name = `Role ${String(value).padStart(6, "0")}`) => ({ id: id(value), tenant_id: TENANT, display_name: name, is_active: true });
const day = (value: number) => ({ id: id(value), tenant_id: TENANT, local_date: date(value), variant: "closed", reduction_percent: null });
const response = (data: unknown, count?: number): ResourceReadResponse => ({ data, count, error: null });
type Kind = "hours" | "template" | "roles" | "days";
type FixtureData = { readonly profile?: unknown } & Partial<Record<Kind, readonly unknown[]>>;

function fixture(data: FixtureData = {}) {
  const calls: { kind: Kind; tenantId: string; from: number; to: number; profileId?: string }[] = [];
  let profileCalls = 0;
  const rows: Record<Kind, readonly unknown[]> = { hours: data.hours ?? [], template: data.template ?? [], roles: data.roles ?? [], days: data.days ?? [] };
  const page = async (kind: Kind, tenantId: string, from: number, to: number, profileId?: string) => {
    assert.equal(tenantId, TENANT);
    if (kind === "hours") assert.equal(profileId, PROFILE_ID);
    calls.push({ kind, tenantId, from, to, profileId });
    return response(rows[kind].slice(from, to + 1), rows[kind].length);
  };
  const reads: ResourcePageReads = {
    readProfile: async (tenantId, membershipId) => {
      profileCalls += 1; assert.equal(tenantId, TENANT); assert.equal(membershipId, MEMBER_ID);
      return response(data.profile === undefined ? PROFILE : data.profile);
    },
    readProfileHours: (tenantId, profileId, from, to) => page("hours", tenantId, from, to, profileId),
    readTemplateHours: (tenantId, from, to) => page("template", tenantId, from, to),
    readWorkRoles: (tenantId, from, to) => page("roles", tenantId, from, to),
    readCalendarDays: (tenantId, from, to) => page("days", tenantId, from, to),
  };
  return { reads, calls, profileCalls: () => profileCalls };
}
const read = (reads: ResourcePageReads) => readResourcePages(reads, TENANT, MEMBER_ID);

function replacePage(reads: ResourcePageReads, kind: Kind, readPage: (from: number, to: number) => PromiseLike<ResourceReadResponse>): ResourcePageReads {
  if (kind === "hours") return { ...reads, readProfileHours: (_tenantId, _profileId, from, to) => readPage(from, to) };
  if (kind === "template") return { ...reads, readTemplateHours: (_tenantId, from, to) => readPage(from, to) };
  if (kind === "roles") return { ...reads, readWorkRoles: (_tenantId, from, to) => readPage(from, to) };
  return { ...reads, readCalendarDays: (_tenantId, from, to) => readPage(from, to) };
}

test("[P0] all four collections retain complete data beyond row 1000 under one tenant and actual profile", async () => {
  const hours = Array.from({ length: 1001 }, (_, index) => exception(index + 1));
  const template = Array.from({ length: 1001 }, (_, index) => ({ ...weekly(index + 1, null),
    starts_at: `07:00:00.${String(index * 500).padStart(6, "0")}`,
    ends_at: `07:00:00.${String(index * 500 + 250).padStart(6, "0")}` }));
  const roles = Array.from({ length: 1001 }, (_, index) => role(index + 1));
  const days = Array.from({ length: 1001 }, (_, index) => index === 1000
    ? { ...day(index + 1), variant: "reduced_capacity", reduction_percent: 25 } : day(index + 1));
  const f = fixture({ profile: { ...PROFILE, default_work_role_id: id(1001) }, hours, template, roles, days });
  const result = await read(f.reads);
  assert.equal(result.error, null); assert.equal(result.profile?.exceptions.length, 1001);
  assert.equal(result.defaultSchedule.length, 1001); assert.equal(result.workRoles.length, 1001);
  assert.equal(result.profile?.calendarDays.length, 1001);
  assert.equal(result.profile?.exceptions[1000]?.date, date(1001));
  assert.deepEqual(result.workRoles[1000], { id: id(1001), name: "Role 001001" });
  assert.equal(result.profile?.defaultWorkRoleId, result.workRoles[1000]?.id);
  assert.equal(result.profile?.calendarDays.find((value) => value.variant === "reduced_capacity")?.date, date(1001));
  for (const kind of ["hours", "template", "roles", "days"]) assert.deepEqual(f.calls.filter((call) => call.kind === kind).map((call) => call.from), [0, 500, 1000]);
  assert.ok(f.calls.every((call) => call.tenantId === TENANT && call.to - call.from + 1 === RLS_PAGE_SIZE));
  assert.equal(JSON.stringify(result).includes("tenant_id"), false);
  assert.equal(JSON.stringify(result).includes("person_profile_id"), false);
});

test("[P0] exact count certifies empty and full final pages without an unnecessary out-of-range request", async () => {
  for (const size of [0, 500, 1000]) {
    const f = fixture({ hours: Array.from({ length: size }, (_, index) => exception(index + 1)) });
    const result = await read(f.reads);
    assert.equal(result.error, null); assert.equal(result.profile?.exceptions.length, size);
    assert.equal(f.calls.filter((call) => call.kind === "hours").length, Math.max(1, size / 500));
  }
});

test("[P0] absent profile never queries a fabricated child identity and preserves template and role DTOs", async () => {
  const f = fixture({ profile: null, template: [weekly(1, null)], roles: [role(1)] });
  const result = await read(f.reads);
  assert.equal(result.profile, null); assert.equal(result.error, null);
  assert.equal(result.defaultSchedule[0]?.start, "07:00:00.123456");
  assert.deepEqual(result.workRoles, [{ id: id(1), name: "Role 000001" }]);
  assert.equal(f.calls.filter((call) => call.kind === "hours").length, 0);
});

test("[P0] wrong, foreign, malformed or failed root profile never creates an editable baseline", async () => {
  for (const profile of [{ ...PROFILE, tenant_id: FOREIGN }, { ...PROFILE, membership_id: id(8) }, { ...PROFILE, id: "bad" },
    { ...PROFILE, employment_percentage: 101 }, { ...PROFILE, default_work_role_id: 123 }, {}, []]) {
    const f = fixture({ profile });
    assert.deepEqual(await read(f.reads), resourceReadError()); assert.equal(f.calls.length, 0);
  }
  for (const value of [{ data: PROFILE, error: new Error("private") }, { data: undefined, error: null }]) {
    const f = fixture();
    assert.deepEqual(await read({ ...f.reads, readProfile: async () => value }), resourceReadError());
    assert.equal(f.calls.length, 0);
  }
});

test("[P0] late errors in each collection discard all accumulated rows", async () => {
  for (const kind of ["hours", "template", "roles", "days"] as const) {
    const make = kind === "hours" ? exception : kind === "template" ? (n: number) => weekly(n, null) : kind === "roles" ? role : day;
    const rows = Array.from({ length: 501 }, (_, index) => make(index + 1));
    const f = fixture();
    assert.deepEqual(await read(replacePage(f.reads, kind, async (from, to) => from === 0
      ? response(rows.slice(from, to + 1), rows.length) : { data: [], count: 501, error: new Error("private later-page failure") })), resourceReadError());
  }
});

test("[P0] missing, thrown, malformed or capped page responses never become empty-as-success", async () => {
  const failures: (() => Promise<ResourceReadResponse>)[] = [
    async () => { throw new Error("private"); },
    async () => ({ data: null, count: 0, error: null }),
    async () => ({ data: [], error: null }),
    async () => ({ data: [], count: -1, error: null }),
    async () => ({ data: [], count: 0.5, error: null }),
    async () => ({ data: [], count: 1, error: null }),
    async () => ({ data: [exception(1), exception(2)], count: 1, error: null }),
    async () => ({ data: [], count: 0, error: undefined }),
  ];
  for (const fail of failures) assert.deepEqual(await read(replacePage(fixture().reads, "hours", fail)), resourceReadError());
  const rows = Array.from({ length: 501 }, (_, index) => exception(index + 1));
  assert.deepEqual(await read(replacePage(fixture().reads, "hours", async (from, to) => response(rows.slice(from, to + 1), from === 0 ? 501 : 502))), resourceReadError());
});

test("[P0] repeated IDs, cross-page loops and ID disorder are refused", async () => {
  for (const rows of [[exception(1), exception(1)], [exception(2), exception(1)]]) {
    assert.deepEqual(await read(fixture({ hours: rows }).reads), resourceReadError());
  }
  const first = Array.from({ length: 500 }, (_, index) => exception(index + 1));
  assert.deepEqual(await read(replacePage(fixture().reads, "hours", async (from) => response(from === 0 ? first : [first[499]], 501))), resourceReadError());
});

test("[P0] profile/template association, tenant identity and precise time shapes are required", async () => {
  const badHours = [{ ...weekly(1), person_profile_id: null }, { ...weekly(1), person_profile_id: id(99) },
    { ...weekly(1), tenant_id: FOREIGN }, { ...weekly(1), starts_at: "07:00garbage" }, { ...weekly(1), ends_at: null },
    { ...weekly(1), weekday: 8 }, { ...exception(1), local_date: "2026-02-30" }, { ...exception(1), ends_at: "12:00" },
    { ...exception(1), exception_kind: "unknown" }];
  for (const row of badHours) assert.deepEqual(await read(fixture({ hours: [row] }).reads), resourceReadError());
  for (const row of [weekly(1), { ...exception(1), person_profile_id: null }]) {
    assert.deepEqual(await read(fixture({ template: [row] }).reads), resourceReadError());
  }
});

test("[P0] inactive or malformed role/calendar rows cannot leak a partial option or calendar list", async () => {
  for (const value of [{ ...role(1), is_active: false }, { ...role(1), tenant_id: FOREIGN }, { ...role(1), display_name: 123 }]) {
    assert.deepEqual(await read(fixture({ roles: [value] }).reads), resourceReadError());
  }
  for (const value of [{ ...day(1), tenant_id: FOREIGN }, { ...day(1), local_date: "not-a-date" },
    { ...day(1), variant: "reduced_capacity", reduction_percent: 0 }, { ...day(1), reduction_percent: 50 }]) {
    assert.deepEqual(await read(fixture({ days: [value] }).reads), resourceReadError());
  }
});

test("[P0] complete shaping preserves split breaks, fractional times and null full-day exceptions", async () => {
  const hours = [weekly(1), { ...weekly(2), entry_kind: "weekly_break", starts_at: "08:00:00.123456", ends_at: "08:15:00.654321" },
    { ...weekly(3), starts_at: "13:00:00.123456", ends_at: "16:00:00.654321" },
    { ...weekly(4), entry_kind: "weekly_break", starts_at: "14:00:00.123456", ends_at: "14:15:00.654321" },
    { ...exception(5), local_date: "2026-10-19" },
    { ...exception(6), local_date: "2026-10-16", starts_at: "09:00:30.123456", ends_at: "12:00:45.654321" }];
  const result = await read(fixture({ hours, days: [{ ...day(1), variant: "reduced_capacity", reduction_percent: 25 }] }).reads);
  assert.equal(result.error, null);
  assert.deepEqual(result.profile?.shifts, [
    { weekday: 1, start: "07:00:00.123456", end: "10:00:00.654321", breaks: [{ start: "08:00:00.123456", end: "08:15:00.654321" }] },
    { weekday: 1, start: "13:00:00.123456", end: "16:00:00.654321", breaks: [{ start: "14:00:00.123456", end: "14:15:00.654321" }] },
  ]);
  assert.deepEqual(result.profile?.exceptions, [
    { kind: "leave", date: "2026-10-16", start: "09:00:30.123456", end: "12:00:45.654321" },
    { kind: "leave", date: "2026-10-19", start: null, end: null },
  ]);
  assert.deepEqual(result.profile?.calendarDays, [{ date: date(1), variant: "reduced_capacity", reductionPercent: 25 }]);
});

test("[P0] regenerated UUIDs do not rotate the first semantic exception or lose the hidden tail", async () => {
  const older = { ...exception(2), local_date: "2026-10-16", starts_at: "09:00:30.123456", ends_at: "10:00:45.654321" };
  const later = { ...exception(1), local_date: "2026-10-19" };
  const first = await read(fixture({ hours: [later, older] }).reads);
  const second = await read(fixture({ hours: [{ ...older, id: id(50) }, { ...later, id: id(200) }] }).reads);
  assert.equal(first.error, null); assert.equal(second.error, null);
  assert.deepEqual(first.profile?.exceptions, second.profile?.exceptions);
  assert.equal(first.profile?.exceptions[0]?.date, "2026-10-16");
  assert.equal(first.profile?.exceptions.length, 2);
});

test("[P0] same-date exception order uses exact time semantics before regenerated UUIDs", async () => {
  const early = { ...exception(2), local_date: "2026-10-16", starts_at: "09:00:30.123456", ends_at: "10:00:45.654321" };
  const late = { ...exception(1), local_date: "2026-10-16", starts_at: "11:00:30.123456", ends_at: "12:00:45.654321" };
  const before = await read(fixture({ hours: [late, early] }).reads);
  const after = await read(fixture({ hours: [{ ...early, id: id(5) }, { ...late, id: id(6) }] }).reads);
  assert.deepEqual(before.profile?.exceptions, after.profile?.exceptions);
  assert.equal(before.profile?.exceptions[0]?.start, "09:00:30.123456");
  assert.equal(before.profile?.exceptions[1]?.start, "11:00:30.123456");
});

test("[P0] tied role labels and calendar dates retain UUID tie order, not an unstable page split", async () => {
  const roles = Array.from({ length: 501 }, (_, index) => role(index + 1, "Elektriker"));
  const f = fixture({ roles, days: [day(1), { ...day(2), local_date: date(1) }] });
  assert.equal((await read(f.reads)).workRoles[500]?.id, id(501));
  assert.deepEqual(await read(fixture({ roles: [role(2, "Same"), role(1, "Same")] }).reads), resourceReadError());
  assert.deepEqual(await read(fixture({ days: [day(2), day(1)] }).reads), resourceReadError());
});

test("[P0] an impossible full-read budget refuses early and separate invocations retain no prior baseline", async () => {
  let calls = 0;
  const f = fixture();
  const reads = replacePage(f.reads, "roles", async (from, to) => {
    calls += 1;
    return response(Array.from({ length: to - from + 1 }, (_, index) => role(from + index + 1, "Same")), RESOURCE_PAGE_BUDGET * RLS_PAGE_SIZE + 1);
  });
  assert.deepEqual(await read(reads), resourceReadError()); assert.equal(calls, 1, "Do not scan a known over-budget baseline");
  assert.equal((await read(fixture({ hours: [exception(1)] }).reads)).profile?.exceptions.length, 1);
  assert.equal((await read(fixture().reads)).profile?.exceptions.length, 0);
  const invalid = fixture();
  assert.deepEqual(await readResourcePages(invalid.reads, TENANT, "invalid"), resourceReadError());
  assert.equal(invalid.profileCalls(), 0);
});
