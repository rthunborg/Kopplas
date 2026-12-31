import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ONBOARDING_MEMBERSHIP_PAGE_BUDGET,
  readAdditionalRoleBearingMember,
  type OnboardingMembershipRead,
  type OnboardingMembershipReads,
} from "../../../src/server/read-models/onboarding-memberships";
import { RLS_ID_BATCH_SIZE, RLS_PAGE_SIZE } from "../../../src/server/read-models/pagination";

const TENANT = "10000000-0000-0000-0000-000000000001";
const FOREIGN = "20000000-0000-0000-0000-000000000001";
const NOW = Date.parse("2026-12-31T12:00:00Z");
const id = (value: number) => `00000000-0000-0000-0000-${String(value).padStart(12, "0")}`;
const SELF = id(0);
const member = (value: number, status = "active", expiry: string | null = null) => ({
  id: id(value), tenant_id: TENANT, status, invitation_expires_at: expiry,
});
const role = (membershipId: string, tenantId = TENANT) => ({ tenant_id: tenantId, membership_id: membershipId });
const result = (data: unknown[], count = data.length): OnboardingMembershipRead => ({ data, count, error: null });

function fixture(rows: readonly unknown[], roleIds: readonly string[] = []) {
  const pages: { tenantId: string; from: number; to: number }[] = [];
  const groups: { tenantId: string; ids: readonly string[] }[] = [];
  const reads: OnboardingMembershipReads = {
    readMembershipPage: async (tenantId, from, to) => {
      pages.push({ tenantId, from, to });
      return result(rows.slice(from, to + 1), rows.length);
    },
    readRoleBatch: async (tenantId, ids) => {
      groups.push({ tenantId, ids: [...ids] });
      return result(roleIds.filter((candidate) => ids.includes(candidate)).map((candidate) => role(candidate)));
    },
  };
  return { reads, pages, groups };
}

const read = (reads: OnboardingMembershipReads, now: () => number = () => NOW) =>
  readAdditionalRoleBearingMember(reads, TENANT, SELF, now);

test("[P0] 12.3 AC2 finds the only role-bearing member after the 1000-row prefix with bounded tenant-scoped reads", async () => {
  const rows = Array.from({ length: 1002 }, (_, index) => member(index));
  const f = fixture(rows, [id(1001)]);
  assert.deepEqual(await read(f.reads), { ok: true, exists: true });
  assert.deepEqual(f.pages.map((page) => page.from), [0, 500, 1000]);
  assert.ok(f.pages.every((page) => page.tenantId === TENANT && page.to - page.from + 1 === RLS_PAGE_SIZE));
  assert.ok(f.groups.length > 1);
  assert.ok(f.groups.every((group) => group.tenantId === TENANT && group.ids.length <= RLS_ID_BATCH_SIZE && !group.ids.includes(SELF)));
});

test("[P0] exact page boundaries and an empty tenant require complete count-backed negatives", async () => {
  for (const size of [0, RLS_PAGE_SIZE, RLS_PAGE_SIZE * 2]) {
    const f = fixture(Array.from({ length: size }, (_, index) => member(index + 1)));
    assert.deepEqual(await read(f.reads), { ok: true, exists: false });
    assert.equal(f.pages.length, Math.max(1, size / RLS_PAGE_SIZE));
    assert.ok(f.groups.every((group) => group.ids.length <= 50));
  }
});

test("[P0] existence stops after the first checked witness without collecting the rest of the tenant", async () => {
  const f = fixture(Array.from({ length: 1500 }, (_, index) => member(index + 1)), [id(1)]);
  assert.deepEqual(await read(f.reads), { ok: true, exists: true });
  assert.equal(f.pages.length, 1);
  assert.equal(f.groups.length, 1);
});

test("[P0] self, expired, revoked, disabled, ended and roleless memberships do not complete invitation", async () => {
  const rows = [member(0), member(1, "invited", "2026-12-31T11:59:59Z"), member(2, "invited", "2026-12-31T12:00:00Z"),
    member(3, "revoked"), member(4, "disabled"), member(5, "ended"), member(6, "active"), member(7, "invited", null),
    member(8, "invited", "not-a-date"), member(9, "expired")];
  const f = fixture(rows, rows.filter((row) => row.id !== id(6)).map((row) => row.id));
  assert.deepEqual(await read(f.reads), { ok: true, exists: false });
  assert.deepEqual(f.groups.map((group) => group.ids), [[id(6)]]);
});

test("[P0] active and genuinely unexpired invited memberships require a matching role", async () => {
  for (const row of [member(1), member(1, "invited", "2026-12-31T13:00:00Z")]) {
    assert.deepEqual(await read(fixture([row], [id(1)]).reads), { ok: true, exists: true });
    assert.deepEqual(await read(fixture([row]).reads), { ok: true, exists: false });
  }
});

test("[P0] malformed future dates cannot be normalized into an invitation witness", async () => {
  for (const expiry of ["2099", "2099-02-30T12:00:00Z", "2099-13-01T12:00:00Z", "2099-01-01T25:00:00Z", "2099-01-01T12:00:00"]) {
    const f = fixture([member(1, "invited", expiry)], [id(1)]);
    assert.deepEqual(await read(f.reads), { ok: true, exists: false });
    assert.equal(f.groups.length, 0);
  }
  const f = fixture([member(1, "invited", "2028-02-29T12:00:00.123456+00:00")], [id(1)]);
  assert.deepEqual(await read(f.reads), { ok: true, exists: true });
});

test("[P0] an invitation expiring during its role read is not a positive witness", async () => {
  const f = fixture([member(1, "invited", "2026-12-31T12:00:01Z")], [id(1)]);
  let tick = 0;
  assert.deepEqual(await read(f.reads, () => NOW + tick++ * 1000), { ok: true, exists: false });
});

test("[P0] returned, thrown and missing membership-page responses fail closed including later-page errors", async () => {
  const failures: (() => Promise<OnboardingMembershipRead>)[] = [
    async () => ({ data: [], count: 0, error: new Error("private detail") }),
    async () => { throw new Error("private detail"); },
    async () => ({ data: null, count: 0, error: null }),
    async () => ({ data: [], error: null }),
    async () => ({ data: [], count: -1, error: null }),
    async () => ({ data: [], count: 1, error: null }),
    async () => ({ data: [], count: 0.5, error: null }),
  ];
  for (const fail of failures) {
    const f = fixture([]);
    assert.deepEqual(await read({ ...f.reads, readMembershipPage: fail }), { ok: false });
  }
  const f = fixture(Array.from({ length: 501 }, (_, index) => member(index + 1, "disabled")));
  assert.deepEqual(await read({ ...f.reads, readMembershipPage: (tenantId, from, to) => from === 0
    ? f.reads.readMembershipPage(tenantId, from, to) : Promise.resolve({ data: null, count: 501, error: null }) }), { ok: false });
});

test("[P0] count drift, repeated IDs and unsorted pages cannot establish a negative or positive", async () => {
  const f = fixture(Array.from({ length: 501 }, (_, index) => member(index + 1, "disabled")));
  assert.deepEqual(await read({ ...f.reads, readMembershipPage: async (tenantId, from, to) => {
    const page = await f.reads.readMembershipPage(tenantId, from, to);
    return from === 0 ? page : { ...page, count: 502 };
  } }), { ok: false });
  for (const rows of [[member(1), member(1)], [member(2), member(1)]]) {
    assert.deepEqual(await read(fixture(rows, [id(1)]).reads), { ok: false });
  }
});

test("[P0] malformed and foreign membership rows cannot create any role lookup or positive", async () => {
  const badRows: unknown[] = [null, [], { ...member(1), id: "bad" }, { ...member(1), tenant_id: FOREIGN },
    { ...member(1), status: "unknown" }, { ...member(1), invitation_expires_at: 123 }, { id: id(1), status: "active" }];
  for (const row of badRows) {
    const f = fixture([row], [id(1)]);
    assert.deepEqual(await read(f.reads), { ok: false });
    assert.equal(f.groups.length, 0);
  }
});

test("[P0] role read errors, missing responses and incomplete counts stay generic failures", async () => {
  const failures: (() => Promise<OnboardingMembershipRead>)[] = [
    async () => ({ data: [], count: 0, error: new Error("private detail") }),
    async () => { throw new Error("private detail"); },
    async () => ({ data: null, count: 0, error: null }),
    async () => ({ data: [], error: null }),
    async () => ({ data: [], count: 1, error: null }),
  ];
  for (const fail of failures) {
    const f = fixture([member(1)]);
    assert.deepEqual(await read({ ...f.reads, readRoleBatch: fail }), { ok: false });
  }
  const f = fixture(Array.from({ length: 51 }, (_, index) => member(index + 1)));
  assert.deepEqual(await read({ ...f.reads, readRoleBatch: (tenantId, ids) => ids[0] === id(51)
    ? Promise.reject(new Error("later group")) : f.reads.readRoleBatch(tenantId, ids) }), { ok: false });
});

test("[P0] foreign, nonmatching and malformed role rows never count even beside a valid row", async () => {
  for (const invalid of [role(id(1), FOREIGN), role(id(2)), null, [], { membership_id: id(1) }, role("bad")]) {
    const f = fixture([member(1)]);
    assert.deepEqual(await read({ ...f.reads, readRoleBatch: async () => result([role(id(1)), invalid]) }), { ok: false });
  }
});

test("[P0] invocations retain no completion or traversal state and invalid clocks fail closed", async () => {
  assert.deepEqual(await read(fixture([member(1)], [id(1)]).reads), { ok: true, exists: true });
  assert.deepEqual(await read(fixture([]).reads), { ok: true, exists: false });
  assert.deepEqual(await read(fixture([member(1)], [id(1)]).reads, () => Number.NaN), { ok: false });
  assert.deepEqual(await readAdditionalRoleBearingMember(fixture([]).reads, FOREIGN, "invalid", () => NOW), { ok: false });
});

test("[P0] finite traversal exhaustion refuses instead of returning a capped negative", async () => {
  let calls = 0;
  const reads: OnboardingMembershipReads = {
    readMembershipPage: async (tenantId, from, to) => {
      assert.equal(tenantId, TENANT);
      calls += 1;
      return result(Array.from({ length: to - from + 1 }, (_, index) => member(from + index + 1, "disabled")),
        ONBOARDING_MEMBERSHIP_PAGE_BUDGET * RLS_PAGE_SIZE + 1);
    },
    readRoleBatch: async () => { throw new Error("no eligible member"); },
  };
  assert.deepEqual(await read(reads), { ok: false });
  assert.equal(calls, ONBOARDING_MEMBERSHIP_PAGE_BUDGET);
});
