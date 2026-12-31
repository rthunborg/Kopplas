import assert from "node:assert/strict";
import { test } from "node:test";
import { selectDirectory } from "../../../../src/components/crm/directory-selection";
import type { CustomerDirectory, DirectoryJob } from "../../../../src/features/crm/workspace-read";

const directory: CustomerDirectory = {
  error: null,
  rows: [
    { id: "a", customer_type: "company", display_name: "Alpha", org_nr: null, email: "alpha@example.invalid", phone: null, city: "CustomerTown", archived_at: null, created_at: "2026-01-01" },
    { id: "b", customer_type: "private", display_name: "Beta", org_nr: null, email: null, phone: null, city: null, archived_at: null, created_at: "2026-01-01" },
  ],
  // Deliberately interleaved and non-alphabetical: each customer's original facility order wins.
  facilities: [
    { id: "a-default", customerId: "a", name: "Ordinary site", address: "First road" },
    { id: "b-match", customerId: "b", name: "Needle foreign site", address: "Other road" },
    { id: "a-first-match", customerId: "a", name: "Needle Z", address: "Third road" },
    { id: "a-second-match", customerId: "a", name: "Needle A", address: "Harbour 12" },
  ],
  jobs: { state: "ready", rows: [
    { id: "a-default-job", customerId: "a", facilityId: "a-default", title: "Synthetic ordinary job", status: "created" },
    { id: "a-first-job", customerId: "a", facilityId: "a-first-match", title: "Synthetic first match job", status: "created" },
    { id: "a-second-job", customerId: "a", facilityId: "a-second-match", title: "Synthetic second match job", status: "created" },
    { id: "b-job", customerId: "b", facilityId: "b-match", title: "Synthetic other job", status: "created" },
  ] },
};
const defaults = { query: "", typeFilter: "all", sort: "name-asc", checkedId: null, facilityId: null };
type Selection = Parameters<typeof selectDirectory>[1];
function view(change: Partial<Selection> = {}, source: CustomerDirectory = directory) {
  const before = JSON.stringify(source);
  const result = selectDirectory(source, { ...defaults, ...change });
  assert.equal(JSON.stringify(source), before, "selection never mutates the input projection");
  return result;
}
const ids = (rows: readonly { id: string }[]) => rows.map(row => row.id);

test("facility-only name search focuses first matching facility in its original customer order", () => {
  const result = view({ query: "needle" });
  assert.deepEqual(ids(result.filtered), ["a", "b"]);
  assert.equal(result.current?.id, "a");
  assert.equal(result.facility?.id, "a-first-match");
  assert.deepEqual(ids(result.jobs), ["a-first-job"]);
  assert.equal(result.facilityActive, false, "automatic search focus is not an explicit facility choice");
  assert.deepEqual(ids(result.facilities), ["a-default", "a-first-match", "a-second-match"]);
  assert.deepEqual(ids(result.items), ["a", "b"]);
  assert.deepEqual(ids(result.byCustomer.get("a") ?? []), ids(result.facilities));
});

test("facility-only address uses existing trim/case matching and its own jobs", () => {
  const result = view({ query: "  HARBOUR 12  " });
  assert.deepEqual(ids(result.filtered), ["a"]);
  assert.equal(result.current?.id, "a");
  assert.equal(result.facility?.id, "a-second-match");
  assert.deepEqual(ids(result.jobs), ["a-second-job"]);
  assert.equal(result.facilityActive, false);
});

test("valid explicit facility still wins but a missing or other-customer ID cannot become active", () => {
  const explicit = view({ query: "needle", facilityId: "a-default" });
  assert.equal(explicit.facility?.id, "a-default");
  assert.equal(explicit.facilityActive, true);
  assert.deepEqual(ids(explicit.jobs), ["a-default-job"]);
  for (const facilityId of ["absent", "b-match"]) {
    const result = view({ query: "needle", facilityId });
    assert.equal(result.facility?.id, "a-first-match");
    assert.equal(result.facility?.customerId, result.current?.id);
    assert.equal(result.facilityActive, false);
    assert.deepEqual(ids(result.jobs), ["a-first-job"]);
  }
});

test("direct customer matches and empty query retain original first-facility default", () => {
  for (const query of ["alpha", "CustomerTown", "alpha@example.invalid", "", "  "]) {
    const result = view({ query });
    assert.equal(result.current?.id, "a");
    assert.equal(result.facility?.id, "a-default");
    assert.deepEqual(ids(result.jobs), ["a-default-job"]);
    assert.equal(result.facilityActive, false);
  }
  // Even a facility matching the same text must not replace a directly matching customer's default.
  const source = { ...directory, facilities: [...directory.facilities!, { id: "a-name-match", customerId: "a", name: "Alpha site", address: "Fourth road" }] };
  assert.equal(view({ query: "alpha" }, source).facility?.id, "a-default");
});

test("checked, sorted and type-filtered customer selection never borrows a different customer's match", () => {
  for (const change of [{ checkedId: "b" }, { sort: "name-desc" }, { typeFilter: "private" }]) {
    const result = view({ query: "needle", ...change });
    assert.equal(result.current?.id, "b");
    assert.equal(result.facility?.id, "b-match");
    assert.deepEqual(ids(result.jobs), ["b-job"]);
    assert.equal(result.facilityActive, false);
  }
  const noQuery = view({ checkedId: "b", facilityId: "a-default" });
  assert.equal(noQuery.current?.id, "b");
  assert.equal(noQuery.facility?.id, "b-match");
  assert.equal(noQuery.facilityActive, false);
});

test("deep-linked customer takes precedence, and a filtered-out deep link stays empty", () => {
  const current = view({ query: "needle", checkedId: "b", currentCustomerId: "a" });
  assert.equal(current.current?.id, "a");
  assert.equal(current.facility?.id, "a-first-match");
  for (const change of [{ query: "Beta" }, { query: "needle", typeFilter: "private" }, { query: "needle", currentCustomerId: "absent" }]) {
    const result = view({ currentCustomerId: "a", checkedId: "b", ...change });
    assert.equal(result.current, undefined);
    assert.equal(result.facility, undefined);
    assert.deepEqual(result.facilities, []);
    assert.deepEqual(result.jobs, []);
  }
});

test("denied/failed/empty jobs and absent customer/facility projections do not manufacture results", () => {
  for (const state of ["denied", "failed"] as const) {
    const result = view({ query: "needle" }, { ...directory, jobs: { state } });
    assert.equal(result.facility?.id, "a-first-match");
    assert.deepEqual(result.jobs, []);
    assert.equal(result.byFacility.size, 0);
  }
  assert.deepEqual(view({ query: "needle" }, { ...directory, jobs: { state: "ready", rows: [] } }).jobs, []);
  for (const source of [{ ...directory, rows: [] }, { ...directory, facilities: null }, { ...directory, facilities: [] }]) {
    const result = view({ query: "needle" }, source);
    assert.equal(result.current, undefined);
    assert.equal(result.facility, undefined);
    assert.deepEqual(result.jobs, []);
  }
});

test("selected jobs retain both current customer and focused facility boundaries", () => {
  const mismatched: DirectoryJob[] = [
    { id: "wrong-customer", customerId: "b", facilityId: "a-first-match", title: "Synthetic mismatch", status: "created" },
    { id: "wrong-facility", customerId: "a", facilityId: "b-match", title: "Synthetic mismatch", status: "created" },
  ];
  const jobs = directory.jobs;
  assert.equal(jobs.state, "ready");
  if (jobs.state !== "ready") throw new Error("Synthetic setup must have ready jobs");
  const result = view({ query: "needle" }, { ...directory, jobs: { state: "ready", rows: [...jobs.rows, ...mismatched] } });
  assert.deepEqual(ids(result.jobs), ["a-first-job"]);
  assert.ok(result.jobs.every(job => job.customerId === result.current?.id && job.facilityId === result.facility?.id));
});
