import assert from "node:assert/strict";
import { test } from "node:test";
import { jobCalculationHelp, readJobSourceLinks } from "@/features/jobs/source-links";

const detail = {
  id: "00000000-0000-4000-8000-000000000001",
  quoteAcceptanceId: "00000000-0000-4000-8000-000000000002",
  quoteVersionId: "00000000-0000-4000-8000-000000000003",
  quoteId: "00000000-0000-4000-8000-000000000004",
  entitlement: { protectedMoney: true, canEdit: false },
};
const calculationId = "00000000-0000-4000-8000-000000000005";
const quoteHref = `/quotes/${detail.quoteId}/versions/${detail.quoteVersionId}`;
const empty = { calculationId: null, calculationHref: null, quoteHref: null, unavailable: false };
const quoteOnly = { ...empty, quoteHref };
const both = { ...quoteOnly, calculationId, calculationHref: `/calculations/${calculationId}` };

// Model only the request client's read operations. Use the real membership,
// route and capability resolvers, and apply the filters sent by the reader.
function fixture(roles = ["projektledare"], lead: boolean | null = false) {
  const active = { tenant_id: "current", archived_at: null };
  const rows: Record<string, Record<string, unknown>> = {
    jobs: { ...active, id: detail.id, quote_acceptance_id: detail.quoteAcceptanceId, quote_version_id: detail.quoteVersionId },
    quotes: { ...active, id: detail.quoteId },
    quote_versions: { ...active, id: detail.quoteVersionId, quote_id: detail.quoteId, calculation_id: calculationId },
    calculations: { ...active, id: calculationId },
  };
  const reads: string[] = [];
  const errors = new Set<string>();
  const client = {
    auth: { getClaims: async () => ({ data: { claims: { sub: "member" } } }) },
    rpc: async (name: string, args: { p_tenant_id: string }) => ({
      data: name === "read_job_lead_admission" && args.p_tenant_id === "current" ? lead : null,
    }),
    from(table: string) {
      return {
        select(columns: string) {
          if (table === "tenant_memberships") {
            return {
              eq() { return this; }, order() { return this; },
              limit: async () => ({ data: [{ id: "m", tenant_id: "current", role: roles[0], status: "active" }] }),
            };
          }
          if (table === "membership_roles") {
            return { eq: () => ({ eq: async () => ({ data: roles.slice(1).map(role => ({ role })) }) }) };
          }
          reads.push(`${table}:${columns}`);
          const filters = new Map<string, unknown>();
          return {
            eq(key: string, value: unknown) { filters.set(key, value); return this; },
            is(key: string, value: null) { filters.set(key, value); return this; },
            async maybeSingle() {
              if (errors.has(table)) return { error: new Error("private diagnostic") };
              const row = rows[table];
              if (!row || [...filters].some(([key, value]) => row[key] !== value)) return { data: null };
              return { data: Object.fromEntries(columns.split(",").map(key => [key.trim(), row[key.trim()]])) };
            },
          };
        },
      };
    },
  } as unknown as Parameters<typeof readJobSourceLinks>[1];
  return { client, rows, reads, errors };
}

test("35.8 links only the selected accepted version and its calculation, without financial payloads", async () => {
  for (const role of ["tenant_admin", "projektledare"]) {
    const f = fixture([role]);
    assert.deepEqual(await readJobSourceLinks(detail, f.client), both);
    assert.deepEqual(f.reads, ["jobs:id", "quotes:id", "quote_versions:id, calculation_id", "calculations:id"]);
  }
});

test("35.8 standalone and withheld sources stay empty, incomplete source pairs fail closed", async () => {
  const f = fixture();
  assert.deepEqual(await readJobSourceLinks({ ...detail, quoteId: null, quoteVersionId: null, quoteAcceptanceId: null }, f.client), empty);
  assert.deepEqual(await readJobSourceLinks({ ...detail, quoteId: null }, f.client), empty);
  assert.deepEqual(await readJobSourceLinks({ ...detail, quoteAcceptanceId: null }, f.client), { ...empty, unavailable: true });
  assert.deepEqual(f.reads, []);
});

test("35.8 job admission, source quote access and protected calculations are independent", async () => {
  for (const roles of [["saljare"], ["montor"], ["ekonomi", "montor"]]) {
    const f = fixture(roles);
    assert.deepEqual(await readJobSourceLinks(detail, f.client), empty);
    assert.deepEqual(f.reads, []);
  }
  for (const f of [fixture(["saljare"], true), fixture(["montor", "saljare"])]) {
    assert.deepEqual(await readJobSourceLinks(detail, f.client), quoteOnly);
    assert.deepEqual(f.reads, ["jobs:id", "quotes:id", "quote_versions:id"]);
    delete f.rows.jobs; // A current lead or assignee can still lack this specific job.
    assert.deepEqual(await readJobSourceLinks(detail, f.client), empty);
  }
  const f = fixture();
  assert.deepEqual(await readJobSourceLinks({ ...detail, entitlement: { protectedMoney: false, canEdit: true } }, f.client), quoteOnly);
  assert.deepEqual(f.reads, ["jobs:id", "quotes:id", "quote_versions:id"]);
});

test("35.8 every source must be active in the current company and match the exact relationship", async () => {
  for (const table of ["jobs", "quotes", "quote_versions", "calculations"]) {
    for (const change of [{ tenant_id: "other" }, { archived_at: "archived" }, { id: "unrelated" }]) {
      const f = fixture();
      Object.assign(f.rows[table], change);
      assert.deepEqual(await readJobSourceLinks(detail, f.client), table === "calculations" ? quoteOnly : empty);
    }
  }
  for (const [table, key] of [["jobs", "quote_acceptance_id"], ["jobs", "quote_version_id"], ["quote_versions", "quote_id"]]) {
    const f = fixture();
    f.rows[table][key] = "unrelated";
    assert.deepEqual(await readJobSourceLinks(detail, f.client), empty);
  }
  const f = fixture();
  f.rows.quote_versions.calculation_id = null;
  assert.deepEqual(await readJobSourceLinks(detail, f.client), quoteOnly);
  assert.ok(!f.reads.includes("calculations:id"));
});

test("35.8 indeterminate access and reads give a safe failure, retaining only an independently verified quote", async () => {
  assert.deepEqual(await readJobSourceLinks(detail, fixture(["saljare"], null).client), { ...empty, unavailable: true });
  for (const table of ["jobs", "quotes", "quote_versions", "calculations"]) {
    const f = fixture();
    f.errors.add(table);
    assert.deepEqual(await readJobSourceLinks(detail, f.client), { ...(table === "calculations" ? quoteOnly : empty), unavailable: true });
  }
  const f = fixture();
  f.rows.quote_versions.calculation_id = "malformed";
  assert.deepEqual(await readJobSourceLinks(detail, f.client), { ...quoteOnly, unavailable: true });
});

test("35.8 independent calculation guidance requires job entitlement, route access and a known source state", () => {
  const standalone = { ...detail, quoteId: null, quoteVersionId: null, quoteAcceptanceId: null };
  assert.equal(jobCalculationHelp(standalone, empty, ["tenant_admin"]), "standalone");
  assert.equal(jobCalculationHelp(detail, quoteOnly, ["projektledare"]), "quote");
  for (const role of ["saljare", "montor", "ekonomi"] as const) {
    assert.equal(jobCalculationHelp(standalone, empty, [role]), null);
    assert.equal(jobCalculationHelp(detail, quoteOnly, [role]), null);
  }
  assert.equal(jobCalculationHelp(standalone, empty, []), null);
  assert.equal(jobCalculationHelp({ ...standalone, entitlement: undefined }, empty, ["tenant_admin"]), null);
  assert.equal(jobCalculationHelp({ ...detail, entitlement: { protectedMoney: false, canEdit: true } }, quoteOnly, ["tenant_admin"]), null);
  assert.equal(jobCalculationHelp(detail, both, ["tenant_admin"]), null);
  assert.equal(jobCalculationHelp(detail, empty, ["tenant_admin"]), null);
  assert.equal(jobCalculationHelp(detail, { ...quoteOnly, unavailable: true }, ["tenant_admin"]), null);
});
