import assert from "node:assert/strict";
import { test } from "node:test";
import { selectDirectory } from "@/components/crm/directory-selection";
import { readCustomerWorkspace } from "@/features/crm/workspace-read";

const customer = (id: string, display_name: string) => ({
  id, display_name, customer_type: "company", org_nr: null, archived_at: null,
  email: null, phone: null, city: null, created_at: "2026-12-15",
});
const list = [customer("a", "Alfa"), customer("b", "Beta"), customer("other", "Other tenant")];
const facility = (id: string, customer_id: string, name: string) => ({
  id, customer_id, name, address_line1: "Rosvägen 4", city: "Göteborg",
  tenant_id: "one", archived_at: null,
});
const job = (id: string, facility_id: string | null, customer_id = "a") => ({
  id, customer_id, facility_id, tenant_id: "one", archived_at: null,
  title: "Arbete", status: "in_progress", privateNote: "unrelated",
});
const selection = { query: "", sort: "name-asc", typeFilter: "all", checkedId: null, facilityId: null };

// In-memory request client. Apply the actual reader's filters so removing a
// company, archive or personal predicate changes the observed rows.
function fixture(roles = ["tenant_admin"], options: {
  lead?: boolean; failure?: string; truncated?: string; personalCount?: number;
} = {}) {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    tenant_memberships: [{ tenant_id: "one", user_id: "u", id: "m", status: "active", role: roles[0] }],
    membership_roles: roles.map(role => ({ role, tenant_id: "one", membership_id: "m" })),
    customers: list.map(row => ({ ...row, tenant_id: row.id === "other" ? "two" : "one" })),
    facilities: [
      facility("f1", "a", "Lager"), facility("f2", "a", "Verkstad"), facility("f3", "b", "Kontor"),
      { ...facility("foreign", "a", "Other tenant"), tenant_id: "two" },
      { ...facility("archived", "a", "Closed"), archived_at: "yesterday" },
    ],
    jobs: [
      job("j1", "f1"), job("j2", "f2"), job("j3", "f3", "b"), job("unlinked", null),
      job("wrong-pair", "f1", "b"), job("unknown", "missing"),
      { ...job("foreign", "f1"), tenant_id: "two" },
      { ...job("archived", "f1"), archived_at: "yesterday" },
    ],
  };
  const calls: string[] = [];
  const client = {
    auth: { getClaims: async () => ({ data: { claims: { sub: "u" } } }) },
    from(table: string) {
      calls.push(table);
      let data = tables[table];
      return {
        select() { return this; },
        order() { return this; },
        limit(n: number) { data = data.slice(0, n); return this; },
        eq(key: string, value: unknown) { data = data.filter(row => row[key] === value); return this; },
        is(key: string, value: unknown) { return this.eq(key, value); },
        in(key: string, ids: string[]) { data = data.filter(row => ids.includes(String(row[key]))); return this; },
        then(resolve: (result: unknown) => void) {
          resolve({ data, count: data.length + Number(options.truncated === table),
            error: options.failure === table ? "internal failure" : null });
        },
      };
    },
    async rpc(name: string, args: Record<string, unknown>, config?: { count: string }) {
      calls.push(name);
      if (options.failure === name || args.p_tenant_id !== "one") return { error: "internal failure" };
      if (name === "read_job_lead_admission") return { data: options.lead ?? false };
      if (name === "read_job_cards" && args.p_personal === true && args.p_job_id === null) {
        const data = options.personalCount === undefined
          ? [{ id: "j2", customerId: "a" }, { id: "j3", customerId: "a" }]
          : Array.from({ length: options.personalCount }, (_, id) => ({ id: String(id), customerId: "a" }));
        return { data, count: config?.count === "exact" ? data.length + Number(options.truncated === name) : null };
      }
      return { error: "unexpected RPC" };
    },
  };
  return {
    calls,
    load: () => readCustomerWorkspace(async () => {
      calls.push("list");
      return { rows: list, error: options.failure === "list" ? "failed" : null };
    }, client as unknown as Parameters<typeof readCustomerWorkspace>[1]),
  };
}

test("the directory binds active company, customer and facility IDs and sends only projected job data", async () => {
  const f = fixture(["projektledare"]);
  const { directory } = await f.load();
  assert.deepEqual(directory.rows.map(row => row.id), ["a", "b"]);
  assert.deepEqual(directory.facilities?.map(row => row.id), ["f1", "f2", "f3"]);
  assert.equal(directory.jobs.state, "ready");
  assert.deepEqual(directory.jobs.rows.map(row => row.id), ["j1", "j2", "j3"]);
  assert.deepEqual(directory.jobs.rows[0], {
    id: "j1", customerId: "a", facilityId: "f1", title: "Arbete", status: "in_progress",
  });
  assert.equal(f.calls.includes("read_job_cards"), false);
  assert.equal(f.calls.filter(call => call === "jobs").length, 1);
});

test("CRM admission must precede list, facility and job reads", async () => {
  const f = fixture(["montor"]);
  const { tenantId, directory } = await f.load();
  assert.equal(tenantId, null);
  assert.deepEqual(directory.rows, []);
  assert.ok(directory.error);
  assert.deepEqual(f.calls, ["tenant_memberships", "membership_roles"]);
});

test("assigned and current-lead users see only personally authorized matching job/customer pairs", async () => {
  for (const roles of [["saljare", "montor"], ["saljare"]]) {
    const f = fixture(roles, { lead: roles.length === 1 });
    const { directory } = await f.load();
    assert.equal(directory.jobs.state, "ready");
    assert.deepEqual(directory.jobs.rows.map(row => row.id), ["j2"]);
    assert.equal(f.calls.includes("read_job_cards"), true);
  }
});

test("denied or uncertain Jobs access yields neither rows nor a successful empty count", async () => {
  for (const failure of [undefined, "read_job_lead_admission", "read_job_cards"]) {
    const f = fixture(["saljare"], { failure, lead: failure === "read_job_cards" });
    const { directory } = await f.load();
    assert.deepEqual(directory.jobs, { state: failure ? "failed" : "denied" });
    assert.equal(f.calls.includes("jobs"), false);
    assert.equal(directory.facilities?.length, 3);
  }
});

test("a capped personal response cannot establish empty job counts, a complete empty response can", async () => {
  for (const personalCount of [4, 1_000]) {
    const capped = fixture(["saljare", "montor"], { personalCount, truncated: "read_job_cards" });
    assert.deepEqual((await capped.load()).directory.jobs, { state: "failed" });
    assert.equal(capped.calls.includes("jobs"), false);
  }
  const empty = fixture(["saljare", "montor"], { personalCount: 0 });
  assert.deepEqual((await empty.load()).directory.jobs, { state: "ready", rows: [] });
  assert.equal(empty.calls.includes("jobs"), false);
});

test("failed or truncated lists, facilities and jobs stay distinct from successful empty reads", async () => {
  for (const failure of ["list", "customers", "facilities", "jobs"]) {
    const { directory } = await fixture(undefined, { failure }).load();
    assert.equal(Boolean(directory.error), failure === "list" || failure === "customers");
    assert.equal(directory.facilities === null, failure !== "jobs");
    assert.deepEqual(directory.jobs, { state: "failed" });
    assert.doesNotMatch(JSON.stringify(directory), /internal failure/);
  }
  for (const truncated of ["customers", "facilities", "jobs"]) {
    const { directory } = await fixture(undefined, { truncated }).load();
    assert.deepEqual(directory.jobs, { state: "failed" });
  }
});

test("changing customer or facility never reuses another selection's jobs, including filtered deep links", async () => {
  const { directory } = await fixture().load();
  const view = (overrides = {}) => selectDirectory(directory, { ...selection, ...overrides });
  assert.deepEqual(view().jobs.map(j => j.id), ["j1"]);
  assert.deepEqual(view({ facilityId: "f2" }).jobs.map(j => j.id), ["j2"]);
  assert.deepEqual(view({ checkedId: "b", facilityId: "f1" }).jobs.map(j => j.id), ["j3"]);
  assert.deepEqual(view({ query: "kontor" }).filtered.map(c => c.id), ["b"]);
  assert.equal(view({ query: "rosvägen" }).filtered.length, 2);
  assert.deepEqual(view({ currentCustomerId: "a", query: "Beta" }).jobs, []);
  assert.equal(view({ currentCustomerId: "a", checkedId: "b" }).current?.id, "a");
});
