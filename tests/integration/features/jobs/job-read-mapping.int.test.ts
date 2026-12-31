/**
 * Story 7.3 — PURE projection/mapping coverage for the job read layer (`readJobList` +
 * `readJobDetail`, src/features/jobs/read.ts) driven through an INJECTED fake RLS client. This is
 * the fast, DB-INDEPENDENT companion to `job-source-of-truth.int.test.ts` (which proves the R-708
 * source-of-truth invariant against the REAL local stack and SKIPS when it is down). Those DB proofs
 * establish that the read pulls from the immutable refs; THIS spec pins the deterministic mapping
 * BELOW that — the shape normalization and coercion the DB tests never discriminate:
 *
 *   - `readJobList` had NO dedicated test at all (the INT source-of-truth suite exercises only
 *     `readJobDetail`). Here every branch of the list projection + the four AC2 filters is covered.
 *   - PostgREST returns an embedded to-one relationship as EITHER a single object OR a one-element
 *     ARRAY depending on the query; both `read.ts` normalizers (`Array.isArray(...) ? [0] : obj`) are
 *     exercised, so a PostgREST shape change is caught.
 *   - `bigint` öre + the quote number arrive as STRINGS from PostgREST — the `oreNumber`/`num`
 *     coercion at the read boundary (AC1 money HIGH) is asserted to yield JS numbers, with the
 *     `?? 0` default on a missing acceptance row.
 *   - the file-links projection asserts the `owner_type === "job"` guard (a same-UUID owner of a
 *     DIFFERENT owner_type could never surface on the job detail — R-711 surface hygiene) and the
 *     `file_id`-present filter.
 *   - the generic-error path (`readJobList` on a query error ⇒ `{ rows: [], error: GENERIC }`, never
 *     a leaked detail) and the not-found path (`readJobDetail` ⇒ null on an empty/foreign job row).
 *
 * Runs under Vitest because `read.ts` transitively imports `next/headers` (which the `node --test`
 * runner cannot resolve). It uses a hand-built fake client ONLY — NO local Supabase stack, NO DB,
 * NO PII/orgnr, NO clock — so it runs UNCONDITIONALLY in the `test:int` gate (it never skips).
 *
 * [Source: src/features/jobs/read.ts (readJobList / readJobDetail projection + coercion + filters);
 *  src/features/jobs/types.ts; story 7.3 AC1/AC2 + Task 1; test-design-epic-7.md#7.3-INT-01 (the
 *  mapping half the DB proof does not discriminate)]
 */
import { describe, it, expect } from "vitest";
import {
  readJobList,
  readJobDetail,
  type JobReadClient,
} from "@/features/jobs/read";
import { readAllJobListPages, JOB_LIST_PAGE_BUDGET, type JobListPageResponse } from "@/features/jobs/job-list-pages";
import { RLS_PAGE_SIZE } from "@/server/read-models/pagination";

// ── Fake RLS client ──────────────────────────────────────────────────────────────────────────────
// A minimal, table-keyed builder that structurally satisfies `JobReadClient` (and the write-narrowed
// call chains `readJobDetail` uses). Each table maps to a canned `{ data, error }`. The builder
// records the terminal call so the mapping is exercised exactly as `read.ts` calls it — no DB.

type Canned = { data: unknown[] | null; error: unknown; count?: unknown };
type ListQuery = {
  table: string; columns: string; count?: "exact";
  equals: { column: string; value: unknown }[]; nulls: string[];
  orders: { column: string; ascending: boolean }[]; from: number; to: number;
};

function makeFakeClient(
  byTable: Record<string, Canned>,
  filters: {table:string;column:string;value:unknown}[] = [],
  pages: ListQuery[] = [],
  pageResult?: (query: ListQuery, normal: Canned) => PromiseLike<Canned>,
): JobReadClient {
  return {
    auth: {getClaims:async()=>({data:{claims:{sub:"mapping-actor"}},error:null})},
    from(table: string) {
      let columns = "", count: "exact" | undefined, from: number | undefined, to: number | undefined;
      const equals: { column: string; value: unknown }[] = [], nulls: string[] = [];
      const orders: { column: string; ascending: boolean }[] = [];
      const reply = async (): Promise<Canned> => {
        const source: Canned = table === "tenant_memberships"
          ? {data:[{id:"membership-a",tenant_id:"tenant-a",role:"tenant_admin",status:"active"}],error:null}
          : table === "membership_roles" ? {data:[],error:null} : byTable[table] ?? {data:[],error:null};
        if (source.data === null) return { ...source, ...(count ? { count: source.count ?? 0 } : {}) };
        let data = source.data.filter(raw => {
          // Legacy mapping fixtures omit scope columns; expanded fixtures include
          // them so genuine builder predicates can be checked without changing assertions.
          const row = raw as Record<string, unknown>;
          return equals.every(f => !Object.hasOwn(row, f.column) || row[f.column] === f.value)
            && nulls.every(column => !Object.hasOwn(row, column) || row[column] === null);
        });
        data = [...data].sort((a, b) => {
          const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
          for (const order of orders) {
            const l = left[order.column], r = right[order.column];
            if (typeof l === "string" && typeof r === "string" && l !== r) return (l < r ? -1 : 1) * (order.ascending ? 1 : -1);
          }
          return 0;
        });
        const total = Object.hasOwn(source, "count") ? source.count : data.length;
        return { data: from === undefined ? data : data.slice(from, (to ?? from) + 1), error: source.error,
          ...(count ? { count: total } : {}) };
      };
      const builder = {
        select:(value: string, options?: {count?: "exact"})=>{columns=value;count=options?.count;return builder;},
        eq:(column:string,value:unknown)=>{filters.push({table,column,value});equals.push({column,value});return builder;},
        is:(column:string)=>{nulls.push(column);return builder;},
        limit:()=>reply(),
        order:(column:string,options:{ascending:boolean})=>{orders.push({column,ascending:options.ascending});return builder;},
        range:async(start:number,end:number)=>{
          from=start;to=end;
          const query: ListQuery={table,columns,count,equals:[...equals],nulls:[...nulls],orders:[...orders],from:start,to:end};
          pages.push(query);const normal=await reply();return pageResult ? pageResult(query,normal) : normal;
        },
        then:(resolve:(value:Canned)=>unknown)=>reply().then(resolve),
      };
      return builder;
    },
  } as unknown as JobReadClient;
}

describe("7.3 read-mapping: readJobList projection + filters (pure, injected client)", () => {
  // A tenant-scoped list row as PostgREST returns it: öre-as-string is not in the list projection,
  // but the quote_number arrives as a STRING, the embedded customer is an OBJECT and the embedded
  // version is a one-element ARRAY (both PostgREST embed shapes covered in one fixture).
  const listRows = [
    {
      id: "job-1",
      title: "Elinstallation",
      status: "in_progress",
      planned_start_date: "2026-08-01",
      planned_end_date: "2026-08-10",
      customer_id: "cust-1",
      updated_at: "2026-07-07T10:00:00.000Z",
      quote_version_id: "ver-1",
      customers: { display_name: "Kund AB" }, // embed as OBJECT
      quote_versions: [{ quote_number: "1042", quote_id: "quote-1" }], // embed as ARRAY, number-as-STRING
    },
    {
      id: "job-2",
      title: null,
      status: "created",
      planned_start_date: null,
      planned_end_date: null,
      customer_id: "cust-2",
      updated_at: "2026-07-06T10:00:00.000Z",
      quote_version_id: "ver-2",
      customers: [{ display_name: "Annan Kund" }], // embed as ARRAY
      quote_versions: { quote_number: 1043, quote_id: "quote-2" }, // embed as OBJECT, number-as-NUMBER
    },
  ];

  const client = makeFakeClient({ jobs: { data: listRows, error: null } });

  it("[P1] projects the thin index columns, normalizes BOTH embed shapes, and coerces the string quote_number to a number", async () => {
    const { rows, error } = await readJobList(undefined, client);
    expect(error).toBeNull();
    expect(rows).toHaveLength(2);

    const [r1, r2] = rows;
    // Row 1 — embed-as-object customer + embed-as-array version, quote_number arrived as "1042".
    expect(r1.id).toBe("job-1");
    expect(r1.title).toBe("Elinstallation");
    expect(r1.status).toBe("in_progress");
    expect(r1.customerDisplayName).toBe("Kund AB");
    expect(r1.quoteId).toBe("quote-1");
    expect(r1.quoteVersionId).toBe("ver-1");
    expect(r1.quoteNumber).toBe(1042); // STRING → number at the boundary
    expect(typeof r1.quoteNumber).toBe("number");

    // Row 2 — embed-as-array customer + embed-as-object version, null title/dates preserved.
    expect(r2.customerDisplayName).toBe("Annan Kund");
    expect(r2.quoteId).toBe("quote-2");
    expect(r2.quoteNumber).toBe(1043);
    expect(r2.title).toBeNull();
    expect(r2.plannedStartDate).toBeNull();
  });

  it("[P1] status defaults to 'created' when the raw status is absent (defensive projection)", async () => {
    const c = makeFakeClient({
      jobs: {
        data: [{ id: "j", updated_at: "2026-07-07T00:00:00.000Z", quote_version_id: "v" }],
        error: null,
      },
    });
    const { rows } = await readJobList(undefined, c);
    expect(rows[0].status).toBe("created");
    expect(rows[0].customerDisplayName).toBeNull();
    expect(rows[0].quoteNumber).toBeNull();
  });

  it("[P1] AC2 filter — customerId narrows to the matching rows", async () => {
    const { rows } = await readJobList({ customerId: "cust-1" }, client);
    expect(rows.map((r) => r.id)).toEqual(["job-1"]);
  });

  it("[P1] AC2 filter — status narrows to the matching rows", async () => {
    const { rows } = await readJobList({ status: "created" }, client);
    expect(rows.map((r) => r.id)).toEqual(["job-2"]);
  });

  it("[P1] AC2 filter — source quote (quoteId) narrows to the matching rows", async () => {
    const { rows } = await readJobList({ quoteId: "quote-2" }, client);
    expect(rows.map((r) => r.id)).toEqual(["job-2"]);
  });

  it("[P1] AC2 filter — planned-date range excludes rows with NO planned start (cannot match a bound)", async () => {
    // job-1 has a planned start of 2026-08-01; job-2 has none → excluded by any date-range filter.
    const inRange = await readJobList({ plannedFrom: "2026-07-01", plannedTo: "2026-08-31" }, client);
    expect(inRange.rows.map((r) => r.id)).toEqual(["job-1"]);
    const before = await readJobList({ plannedTo: "2026-07-31" }, client);
    expect(before.rows.map((r) => r.id)).toEqual([]); // job-1 starts 08-01 (after the bound), job-2 has no start
  });

  it("[P1] a query error returns the GENERIC message + zero rows (never a leaked detail)", async () => {
    const failing = makeFakeClient({
      jobs: { data: null, error: { code: "57014", message: "statement timeout on jobs" } },
    });
    const { rows, error } = await readJobList(undefined, failing);
    expect(rows).toEqual([]);
    expect(error).toBeTruthy();
    // Generic, user-safe — never the raw pg text.
    expect(error).not.toMatch(/57014|statement timeout|jobs/);
  });
});

describe("7.3 read-mapping: readJobDetail projection (pure, injected client)", () => {
  const jobRow = {
    id: "job-1",
    title: "Elinstallation",
    status: "done",
    planned_start_date: "2026-08-01",
    planned_end_date: "2026-08-10",
    quote_acceptance_id: "acc-1",
    quote_version_id: "ver-1",
    customer_id: "cust-1",
    customers: [{ display_name: "Nuvarande Kund" }], // live-CRM link (ARRAY embed)
  };
  const acceptanceRow = {
    id: "acc-1",
    quote_id: "quote-1",
    accepted_price_ore: "125000", // bigint-as-STRING from PostgREST
    source_sent_total_ore: "130000",
    channel: "verbal",
    accepted_at: "2026-07-10T08:30:00.000Z",
    adjustment_reason: null,
    evidence_file_id: null,
    evidence_reference: "Signerad PDF i DMS",
    notes: null,
  };
  const versionRow = {
    id: "ver-1",
    quote_id: "quote-1",
    quote_number: "1042",
    customer_display_name: "Frusen Kund (vid accept)", // FROZEN commitment name
    facility_name: "Anläggning 1",
    contact_name: "Kontakt A",
  };
  const fileLinkRows = [
    { id: "fl-1", file_id: "file-1", owner_type: "job", purpose: "job_evidence", files: { display_name: "evidence.pdf" } },
    // A same-owner_id link of a DIFFERENT owner_type must NOT surface (owner_type guard, R-711).
    { id: "fl-2", file_id: "file-2", owner_type: "quote_acceptance", purpose: "acceptance_evidence", files: [{ display_name: "leak.pdf" }] },
    // A link with a null file_id is dropped by the file_id-present filter.
    { id: "fl-3", file_id: null, owner_type: "job", purpose: "job_evidence", files: null },
  ];
  const eventRows = [
    { id: "ev-1", event_type: "created", occurred_at: "2026-07-10T09:00:00.000Z", channel: "system", reference: null },
    { id: "ev-2", event_type: "done", occurred_at: "2026-07-11T09:00:00.000Z", channel: null, reference: "ref-x" },
  ];

  function detailClient(overrides: Partial<Record<string, Canned>> = {}): JobReadClient {
    return makeFakeClient({
      jobs: { data: [jobRow], error: null },
      quote_acceptances: { data: [acceptanceRow], error: null },
      quote_versions: { data: [versionRow], error: null },
      file_links: { data: fileLinkRows, error: null },
      job_events: { data: eventRows, error: null },
      ...overrides,
    });
  }

  it("[P1] assembles the detail from the job + immutable refs, coercing öre STRINGS to numbers", async () => {
    const detail = await readJobDetail(detailClient(), "job-1");
    expect(detail).not.toBeNull();
    // Money: bigint-as-string coerced to a JS number at the boundary (AC1 money HIGH).
    expect(detail!.acceptedPriceOre).toBe(125000);
    expect(detail!.sourceSentTotalOre).toBe(130000);
    expect(typeof detail!.acceptedPriceOre).toBe("number");
    // The live-CRM link name vs the FROZEN commitment name are DISTINCT and both surfaced.
    expect(detail!.currentCustomerName).toBe("Nuvarande Kund");
    expect(detail!.commitmentCustomerName).toBe("Frusen Kund (vid accept)");
    expect(detail!.commitmentFacilityName).toBe("Anläggning 1");
    expect(detail!.commitmentContactName).toBe("Kontakt A");
    expect(detail!.quoteNumber).toBe(1042);
    expect(detail!.evidenceReference).toBe("Signerad PDF i DMS");
    expect(detail!.channel).toBe("verbal");
  });

  it("[P1] the file-links projection surfaces ONLY owner_type='job' links WITH a file_id (surface hygiene)", async () => {
    const detail = await readJobDetail(detailClient(), "job-1");
    expect(detail!.files).toHaveLength(1);
    expect(detail!.files[0].fileId).toBe("file-1");
    expect(detail!.files[0].displayName).toBe("evidence.pdf");
    // The quote_acceptance-owned link (fl-2) and the null-file_id link (fl-3) are excluded.
    expect(detail!.files.map((f) => f.fileId)).not.toContain("file-2");
  });

  it("[P1] the job_events history is mapped in order with nullable channel/reference preserved", async () => {
    const detail = await readJobDetail(detailClient(), "job-1");
    expect(detail!.events.map((e) => e.eventType)).toEqual(["created", "done"]);
    expect(detail!.events[0].channel).toBe("system");
    expect(detail!.events[1].channel).toBeNull();
    expect(detail!.events[1].reference).toBe("ref-x");
  });

  it("[P1] a missing (RLS-invisible/absent) job row returns null — a generic not-found, no existence leak", async () => {
    const detail = await readJobDetail(detailClient({ jobs: { data: [], error: null } }), "job-x");
    expect(detail).toBeNull();
  });

  it("[P1] a missing acceptance row defaults the money to 0 (the ?? 0 boundary), never NaN/undefined", async () => {
    const detail = await readJobDetail(detailClient({ quote_acceptances: { data: [], error: null } }), "job-1");
    expect(detail).not.toBeNull();
    expect(detail!.acceptedPriceOre).toBe(0);
    expect(detail!.sourceSentTotalOre).toBe(0);
  });

  it("[P1] a BROKEN immutable source ref (EXACTLY ONE of the two null) throws, never a fabricated 0 kr (epic-7 review fix)", async () => {
    // An acceptance-created job sets BOTH refs atomically (the 7.2 RPC), so exactly one null is a
    // data-integrity anomaly. It must surface LOUDLY (the page-level generic failure) rather than
    // coercing the id to the literal string "null" — which would match zero rows on the dependent
    // reads and fabricate a "0 kr" accepted price + null names on a money-critical surface (R-708
    // "never re-derive, never mask"). BOTH null is the legitimate STANDALONE branch (below).
    const brokenAcceptance = { ...jobRow, quote_acceptance_id: null };
    await expect(
      readJobDetail(detailClient({ jobs: { data: [brokenAcceptance], error: null } }), "job-1"),
    ).rejects.toThrow();

    const brokenVersion = { ...jobRow, quote_version_id: null };
    await expect(
      readJobDetail(detailClient({ jobs: { data: [brokenVersion], error: null } }), "job-1"),
    ).rejects.toThrow();
  });

  it("[P1] a STANDALONE job (BOTH source refs null — owner decision 2026-07-14) returns a detail with NULL money and SKIPS the acceptance/version reads", async () => {
    const standalone = {
      ...jobRow,
      quote_acceptance_id: null,
      quote_version_id: null,
      title: "Fristående jobb",
    };
    // POISON the acceptance/version tables: if the standalone branch issued either read, the
    // canned error would throw — proving both reads are SKIPPED, not just tolerated.
    const detail = await readJobDetail(
      detailClient({
        jobs: { data: [standalone], error: null },
        quote_acceptances: { data: null, error: { code: "57014" } },
        quote_versions: { data: null, error: { code: "57014" } },
      }),
      "job-1",
    );
    expect(detail).not.toBeNull();
    expect(detail!.title).toBe("Fristående jobb");
    // The source refs stay null (standalone) and NO commitment/money value is fabricated —
    // null, NEVER a 0 that would render as a money-looking "0 kr" (R-708 never-mask).
    expect(detail!.quoteAcceptanceId).toBeNull();
    expect(detail!.quoteVersionId).toBeNull();
    expect(detail!.quoteId).toBeNull();
    expect(detail!.quoteNumber).toBeNull();
    expect(detail!.acceptedPriceOre).toBeNull();
    expect(detail!.sourceSentTotalOre).toBeNull();
    expect(detail!.commitmentCustomerName).toBeNull();
    // The live-CRM customer link + files + events still surface as usual.
    expect(detail!.currentCustomerName).toBe("Nuvarande Kund");
    expect(detail!.files).toHaveLength(1);
    expect(detail!.events.map((e) => e.eventType)).toEqual(["created", "done"]);
  });

  it("[P1] a query error on any dependent read throws (surfaced as the page-level generic failure)", async () => {
    await expect(
      readJobDetail(detailClient({ job_events: { data: null, error: { code: "57014" } } }), "job-1"),
    ).rejects.toThrow();
  });
});

describe("external follow-up trusted tenant read boundary (pure production bindings)",()=>{
  it("scopes the all-list and legacy detail job query to the trusted membership tenant",async()=>{
    const filters:{table:string;column:string;value:unknown}[]=[];
    const client=makeFakeClient({jobs:{data:[],error:null}},filters);
    expect((await readJobList(undefined,client)).error).toBeNull();
    expect(await readJobDetail(client,"other-job")).toBeNull();
    expect(filters.filter(f=>f.table === "jobs" && f.column === "tenant_id"))
      .toEqual([{table:"jobs",column:"tenant_id",value:"tenant-a"},{table:"jobs",column:"tenant_id",value:"tenant-a"}]);
  });
  it("binds operational detail to the request tenant and retains independently entitled quote identity without money",async()=>{
    const client=makeFakeClient({});
    const calls:unknown[]=[];
    client.rpc=async(name,args)=>{
      calls.push({name,args});
      return {error:null,data:[{id:"job",type:"order",title:"Accepted",status:"created",plannedStartDate:null,
        plannedEndDate:null,customerId:"customer",currentCustomerName:"Customer",quoteAcceptanceId:"acceptance",
        quoteVersionId:"version",quoteId:"source",quoteNumber:42,entitlement:{protectedMoney:false,canEdit:false},
        card:{dependencyJobIds:[]},dependencies:[]}]};
    };
    const detail=await readJobDetail(client,"job");
    expect(calls).toEqual([{name:"read_job_cards",args:{p_tenant_id:"tenant-a",p_personal:false,p_job_id:"job"}}]);
    expect(detail).toMatchObject({quoteId:"source",quoteVersionId:"version",quoteNumber:42});
    expect(Object.hasOwn(detail!,"acceptedPriceOre")).toBe(false);
    expect(Object.hasOwn(detail!,"sourceSentTotalOre")).toBe(false);
  });
});


// Completeness regression: exercise the unchanged list mapper through its real
// injected-reader entry, plus direct page-boundary refusal controls.
describe("7.3 AC2 complete tenant job index before filters", () => {
  const jobId = (value: number) => `00000000-0000-0000-0000-${String(value).padStart(12, "0")}`;
  const job = (value: number, patch: Record<string, unknown> = {}) => ({
    id: jobId(value), tenant_id: "tenant-a", archived_at: null, type: "order", title: `Synthetic job ${value}`,
    status: "created", planned_start_date: null, planned_end_date: null, customer_id: "cust-default",
    updated_at: "2026-12-31T12:00:00.123456Z", quote_version_id: null,
    customers: { display_name: "Synthetic customer" }, quote_versions: null, ...patch,
  });
  const response = (data: unknown[], count = data.length): JobListPageResponse => ({ data, count, error: null });
  const collect = (rows: unknown[]) => readAllJobListPages(async (from, to) => response(rows.slice(from, to + 1), rows.length));

  it("[P0] returns a >1000th matching job only after every tenant/archive-scoped page and preserves the thin DTO", async () => {
    const data = Array.from({length:1002},(_,i)=>job(i+1));
    data[1001] = job(1002,{customer_id:"cust-tail",status:"done",planned_start_date:"2027-01-02",planned_end_date:"2027-01-03",
      quote_version_id:"ver-tail",quote_versions:{quote_number:"2042",quote_id:"quote-tail"}});
    data.push(job(2000,{tenant_id:"tenant-b",customer_id:"cust-tail"}),job(2001,{archived_at:"2026-12-31T00:00:00Z",customer_id:"cust-tail"}));
    const pages: ListQuery[] = [];
    const result = await readJobList({customerId:"cust-tail",status:"done",quoteId:"quote-tail",quoteVersionId:"ver-tail",plannedFrom:"2027-01-01",plannedTo:"2027-01-31"},
      makeFakeClient({jobs:{data,error:null}},[],pages));
    expect(result.error).toBeNull();expect(result.rows.map(row=>row.id)).toEqual([jobId(1002)]);
    expect(result.rows[0]).toMatchObject({customerDisplayName:"Synthetic customer",quoteId:"quote-tail",quoteNumber:2042,status:"done"});
    expect(pages.map(page=>page.from)).toEqual([0,500,1000]);
    for (const page of pages) {
      expect(page.table).toBe("jobs");expect(page.count).toBe("exact");expect(page.to-page.from+1).toBe(RLS_PAGE_SIZE);
      expect(page.equals).toEqual([{column:"tenant_id",value:"tenant-a"}]);expect(page.nulls).toEqual(["archived_at"]);
      expect(page.orders).toEqual([{column:"updated_at",ascending:false},{column:"id",ascending:true}]);
      expect(page.columns).toBe("id, type, title, status, planned_start_date, planned_end_date, customer_id, updated_at, quote_version_id, customers(display_name), quote_versions(quote_number, quote_id)");
    }
    expect(Object.keys(result.rows[0])).not.toContain("tenant_id");expect(Object.keys(result.rows[0])).not.toContain("archived_at");
    expect(Object.keys(result.rows[0])).not.toContain("acceptedPriceOre");expect(Object.keys(result.rows[0])).not.toContain("evidenceReference");
  });

  it("[P0] zero and exact full final pages stop at total without an out-of-range probe", async () => {
    for (const size of [0,500,1000]) {
      const pages: ListQuery[] = [];
      const result = await readJobList(undefined,makeFakeClient({jobs:{data:Array.from({length:size},(_,i)=>job(i+1)),error:null}},[],pages));
      expect(result.error).toBeNull();expect(result.rows).toHaveLength(size);
      expect(pages.map(page=>page.from)).toEqual(size===0?[0]:size===500?[0]:[0,500]);
    }
  });

  it("[P0] a later query error discards earlier pages and cannot leak its details", async () => {
    const data=Array.from({length:501},(_,i)=>job(i+1));const pages: ListQuery[]=[];
    const client=makeFakeClient({jobs:{data,error:null}},[],pages,(query,normal)=>Promise.resolve(query.from===0?normal:
      {data:null,count:501,error:{code:"57014",message:"private later-page detail"}}));
    const result=await readJobList(undefined,client);expect(result.rows).toEqual([]);expect(result.error).toBeTruthy();
    expect(result.error).not.toMatch(/57014|private|later-page/);expect(pages.map(page=>page.from)).toEqual([0,500]);
  });

  it("[P0] count drift, short pages and missing/null responses never become partial success", async () => {
    const data=Array.from({length:501},(_,i)=>job(i+1));
    const cases: ((from:number,to:number)=>Promise<JobListPageResponse>)[]=[
      async()=>({data:[],error:null}),async()=>({data:null,count:0,error:null}),async()=>({data:[],count:-1,error:null}),
      async()=>({data:[],count:0.5,error:null}),async()=>response(data.slice(0,499),501),
      async(from,to)=>response(data.slice(from,to+1),from===0?501:502),
      async()=>{throw new Error("private");},
    ];
    for (const read of cases) expect(await readAllJobListPages(read)).toEqual({ok:false});
  });

  it("[P0] repeated IDs, a repeated page and descending ID ties refuse the complete projection", async () => {
    expect(await collect([job(1),job(1)])).toEqual({ok:false});
    expect(await collect([job(2),job(1)])).toEqual({ok:false});
    const first=Array.from({length:500},(_,i)=>job(i+1));
    expect(await readAllJobListPages(async(from)=>response(from===0?first:[first[499]],501))).toEqual({ok:false});
    expect(await collect([job(1,{updated_at:"2026-12-31T10:00:00Z"}),job(2,{updated_at:"2026-12-31T12:00:00Z"})])).toEqual({ok:false});
  });

  it("[P0] tied timestamps split across pages use stable ID order and retain all jobs", async () => {
    const data=Array.from({length:501},(_,i)=>job(i+1));const pages: ListQuery[]=[];
    const result=await readJobList(undefined,makeFakeClient({jobs:{data:[...data].reverse(),error:null}},[],pages));
    expect(result.error).toBeNull();expect(result.rows.map(row=>row.id)).toEqual(data.map(row=>row.id));
    expect(pages.map(page=>page.from)).toEqual([0,500]);
  });

  it("[P0] microsecond ordering is not collapsed into a false timestamp tie", async () => {
    const result=await collect([job(2,{updated_at:"2026-12-31T12:00:00.000002Z"}),job(1,{updated_at:"2026-12-31T12:00:00.000001Z"})]);
    expect(result.ok).toBe(true);if(result.ok)expect(result.data.map(row=>row.id)).toEqual([jobId(2),jobId(1)]);
    expect(await collect([job(1,{updated_at:"2027-01-01T01:00:00+01:00"}),job(2,{updated_at:"2027-01-01T00:00:00Z"})])).toMatchObject({ok:true});
    expect(await collect([job(2,{updated_at:"2027-01-01T01:00:00+01:00"}),job(1,{updated_at:"2027-01-01T00:00:00Z"})])).toEqual({ok:false});
  });

  it("[P0] malformed identities or timestamps fail closed and calls retain no prior rows", async () => {
    for (const bad of [null,[],{...job(1),id:null},{...job(1),id:""},{...job(1),updated_at:null},
      {...job(1),updated_at:"2026-02-30T12:00:00Z"},{...job(1),updated_at:"not-a-date"}])expect(await collect([bad])).toEqual({ok:false});
    expect(await collect([job(1)])).toMatchObject({ok:true});expect(await collect([])).toEqual({ok:true,data:[]});
  });

  it("[P0] a known over-budget total refuses at the first page without a partial list", async () => {
    let calls=0;
    const result=await readAllJobListPages(async(from,to)=>{
      calls+=1;return response(Array.from({length:to-from+1},(_,i)=>job(from+i+1)),JOB_LIST_PAGE_BUDGET*RLS_PAGE_SIZE+1);
    });
    expect(result).toEqual({ok:false});expect(calls).toBe(1);
  });
});
