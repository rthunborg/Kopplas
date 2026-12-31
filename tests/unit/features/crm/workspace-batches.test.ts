import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const root = new URL("../../../../src/", import.meta.url);
type Row = Record<string, unknown>;
type Response = { data: Row[] | null; count: number | null; error: unknown };
type Call = { table: string; ordinal: number; select: string; exact: unknown; filters: [string, unknown][]; ids: [string, string[]] | null; orders: [string, boolean][]; range: [number, number] | null; completed: number };
type Workspace = { tenantId: string | null; directory: { rows: Row[]; error: string | null; facilities: Row[] | null; jobs: { state: string; rows?: Row[] } } };
type Access = "all" | "personal" | "denied" | "unavailable";
type Fault = { table: string; ordinal: number; kind: "error" | "throw" | "count" | "fraction" | "missing-count" | "duplicate" | "empty" | "short" | "null" | "budget" | "cross-batch" };
const tenant = "synthetic-own-tenant", privateDetail = "SYNTHETIC_PRIVATE_DETAIL";
const id = (prefix: string, n: number) => `${prefix}${String(n).padStart(6, "0")}`;
const customer = (n: number) => ({ id: id("c", n), display_name: `Synthetic customer ${n}`, customer_type: "company", org_nr: null, archived_at: null, email: null, phone: null, city: null, created_at: "2026-01-01" });
const facility = (n: number, customerId = id("c", 0)) => ({ id: id("f", n), customer_id: customerId, name: "Tied facility", address_line1: "Synthetic address", address_line2: null, postal_code: null, city: null, tenant_id: tenant, archived_at: null });
const job = (n: number, facilityId = id("f", 0), customerId = id("c", 0)) => ({ id: id("j", n), customer_id: customerId, facility_id: facilityId, title: "Synthetic linked job", status: "in_progress", updated_at: "2026-01-01T00:00:00Z", tenant_id: tenant, archived_at: null, privateNote: privateDetail });
const host = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
function setup(options: { facilities?: number; jobs?: number; customers?: number; access?: Access; contextDenied?: boolean; routeDenied?: boolean; listError?: boolean; personalBadCount?: boolean; personalEmpty?: boolean; fault?: Fault; excluded?: boolean } = {}) {
  const customers = Array.from({ length: options.customers ?? 1 }, (_, n) => customer(n));
  const facilities = Array.from({ length: options.facilities ?? 1 }, (_, n) => facility(n, id("c", n % customers.length)));
  const jobs: Row[] = Array.from({ length: options.jobs ?? 1 }, (_, n) => job(n, id("f", n % facilities.length), id("c", (n % facilities.length) % customers.length)));
  const tables: Record<string, Row[]> = {
    customers: customers.map(c => ({ ...c, tenant_id: tenant })), facilities, jobs,
  };
  if (options.excluded) {
    tables.facilities.push({ ...facility(9001), tenant_id: "synthetic-other-tenant" }, { ...facility(9002), archived_at: "closed" }, facility(9003, "unlisted-customer"));
    tables.jobs.push({ ...job(9001), tenant_id: "synthetic-other-tenant" }, { ...job(9002), archived_at: "closed" }, { ...job(9003), facility_id: null }, job(9004, "unlisted-facility"), job(9005, id("f", 0), "wrong-customer"));
  }
  const calls: Call[] = [], rpcCalls: { name: string; args: Record<string, unknown>; config: Record<string, unknown> | undefined }[] = [];
  const counts = { context: 0, list: 0, personal: 0, lead: 0 };
  const access = options.access ?? "all", roles = ["synthetic-role"];
  class Query {
    readonly call: Call;
    constructor(call: Call) { this.call = call; }
    select(value: string, config: { count?: string }) { this.call.select = value; this.call.exact = config.count; return this; }
    eq(key: string, value: unknown) { this.call.filters.push([key, value]); return this; }
    is(key: string, value: unknown) { return this.eq(key, value); }
    in(key: string, values: string[]) { this.call.ids = [key, [...values]]; return this; }
    order(key: string, config?: { ascending?: boolean }) { this.call.orders.push([key, config?.ascending !== false]); return this; }
    range(from: number, to: number) { assert.equal(this.call.range, null); this.call.range = [from, to]; return this; }
    async execute(): Promise<Response> {
      this.call.completed += 1;
      let data = tables[this.call.table].filter(row => this.call.filters.every(([key, value]) => row[key] === value)
        && (!this.call.ids || this.call.ids[1].includes(String(row[this.call.ids[0]]))));
      data = [...data].sort((a,b) => {
        for (const [key, ascending] of this.call.orders) { const cmp = String(a[key] ?? "").localeCompare(String(b[key] ?? "")); if (cmp) return ascending ? cmp : -cmp; }
        return 0;
      });
      const count = data.length, range = this.call.range ?? [0,999];
      const result: Response = { data: data.slice(range[0],range[1]+1), count, error: null };
      const fault = options.fault;
      if (fault?.table === this.call.table && fault.ordinal === this.call.ordinal) {
        if (fault.kind === "throw") throw new Error(privateDetail);
        if (fault.kind === "error") result.error = privateDetail;
        if (fault.kind === "count") result.count = count + 1;
        if (fault.kind === "fraction") result.count = count + 0.5;
        if (fault.kind === "missing-count") result.count = null;
        if (fault.kind === "empty") result.data = [];
        if (fault.kind === "short") result.data = result.data!.slice(0,-1);
        if (fault.kind === "null") result.data = null;
        if (fault.kind === "budget") result.count = count + 100001;
        if (fault.kind === "duplicate") result.data = [data[0], ...result.data!.slice(1)];
        if (fault.kind === "cross-batch") result.data = result.data!.map(row => ({ ...row, id: id("f",0) }));
      }
      return result;
    }
    then(resolve: (result: Response) => unknown, reject?: (error: unknown) => unknown) { return this.execute().then(resolve,reject); }
  }
  const client = {
    auth: {}, from(table: string) {
      assert.ok(Object.hasOwn(tables,table)); assert.ok(calls.length < 400, "Finite synthetic requests");
      const call: Call = { table, ordinal: calls.filter(c => c.table === table).length, select: "", exact: null, filters: [], ids: null, orders: [], range: null, completed: 0 };
      calls.push(call); return new Query(call);
    },
    async rpc(name: string, args: Record<string, unknown>, config?: Record<string, unknown>) {
      rpcCalls.push({ name, args: {...args}, config: config ? {...config} : undefined });
      const data = options.personalEmpty ? [] : [
        { id: id("j",0), customerId: id("c",0) }, { id: id("j",1), customerId: "wrong-customer" },
      ];
      return { data, error: null, count: data.length + Number(options.personalBadCount === true) };
    },
  };
  function load(relative: string, imports: Record<string,unknown> = {}) {
    assert.ok(["features/crm/workspace-read.ts","features/jobs/types.ts","components/crm/directory-selection.ts","components/crm/customer-presentation.ts"].includes(relative));
    const code = ts.transpileModule(readFileSync(new URL(relative,root),"utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const holder = { exports: {} as Record<string,unknown> };
    runInNewContext(code, { module: holder, exports: holder.exports, require(name: string) { if (Object.hasOwn(imports,name)) return imports[name]; throw new Error("Unapproved workspace batch test import"); } }, { timeout: 1000 });
    return holder.exports;
  }
  const reader = load("features/crm/workspace-read.ts", {
    "@/server/auth/resolve-tenant-context": { resolveTenantContext: async (args: { client: unknown }) => { counts.context++; assert.equal(args.client,client); return options.contextDenied ? { ok:false } : { ok:true,data:{ tenantId:tenant,roles,role:roles[0] } }; } },
    "@/server/authz/phase-a-surface": { canAccessPhaseARoute: (value: unknown, route: string) => { assert.equal(value,roles); assert.equal(route,"/customers"); return !options.routeDenied; } },
    "@/server/authz/job-access": { jobAccess: () => ({ viewAll: access === "all", viewAssigned: access === "personal" }), resolveJobRouteAdmission: (_roles: unknown, admission: { ok:boolean; admitted?:boolean }) => admission.ok ? admission.admitted ? "allowed" : "denied" : "unavailable" },
    "@/server/read-models/job-members": { readJobLeadAdmission: async (value: string, injected: unknown) => { counts.lead++; assert.equal(value,tenant); assert.equal(injected,client); return { ok: access !== "unavailable", admitted:false }; } },
    "@/server/read-models/my-jobs": { readMyJobs: async (counted: { rpc: typeof client.rpc }) => { counts.personal++; const result = await counted.rpc("read_job_cards", { p_tenant_id:tenant,p_personal:true,p_job_id:null }); return { rows:result.data,error:null }; } },
    "@/features/jobs/types": load("features/jobs/types.ts"),
  });
  const presentation = load("components/crm/customer-presentation.ts");
  const selector = load("components/crm/directory-selection.ts", { "./customer-presentation":presentation });
  return {
    read: () => (reader.readCustomerWorkspace as (list: () => Promise<unknown>, client: unknown) => Promise<Workspace>)(async () => { counts.list++; return { rows:customers,error:options.listError ? privateDetail : null }; },client),
    select: (directory: Workspace["directory"], facilityId: string) => (selector.selectDirectory as (directory:unknown,selection:unknown) => { facility?:Row;jobs:Row[];facilityActive:boolean })(directory,{query:"",sort:"name-asc",typeFilter:"all",checkedId:id("c",0),facilityId}),
    calls,rpcCalls,counts,
  };
}
function relationCalls(h: ReturnType<typeof setup>, table: string) { return h.calls.filter(c => c.table === table); }
function assertGuards(h: ReturnType<typeof setup>) {
  assert.equal(h.counts.context,1);
  for (const c of h.calls) {
    assert.equal(c.exact,"exact"); assert.equal(c.completed,1);
    assert.deepEqual(c.filters,[["tenant_id",tenant],["archived_at",null]]);
    if (c.table === "customers") { assert.equal(c.select,"id"); continue; }
    assert.ok(c.ids && c.ids[1].length > 0 && c.ids[1].length <= 80);
    assert.equal(c.select,c.table === "facilities" ? "id,customer_id,name,address_line1,address_line2,postal_code,city" : "id,customer_id,facility_id,title,status");
    assert.deepEqual(c.orders,c.table === "facilities" ? [["name",true],["id",true]] : [["updated_at",false],["id",false]]);
  }
}
function assertFailed(model: Workspace, table: string) {
  assert.equal(model.directory.error,null); assert.deepEqual(host(model.directory.jobs),{state:"failed"});
  assert.equal(model.directory.rows.length,1);
  assert.equal(model.directory.facilities === null,table === "facilities");
  assert.ok(!JSON.stringify(model).includes(privateDetail));
}

test("1001 facilities finish the same customer batch and selectDirectory can use the recovered final facility", async () => {
  const h = setup({facilities:1001,jobs:1001}); const model = await h.read(); assertGuards(h);
  assert.equal(model.directory.facilities?.length,1001); assert.equal(model.directory.jobs.state,"ready");
  const calls = relationCalls(h,"facilities"); assert.deepEqual(calls.map(c=>c.range),[null,[1000,1000]]);
  assert.deepEqual(calls[0].ids,calls[1].ids);
  const selected = h.select(model.directory,id("f",1000));
  assert.equal(selected.facility?.id,id("f",1000)); assert.equal(selected.facilityActive,true);
  assert.deepEqual(host(selected.jobs.map(j=>j.id)),[id("j",1000)]);
});
test("1001 linked jobs retain tied-order completeness and flow into actual directory selection", async () => {
  const h = setup({jobs:1001}); const model = await h.read(); assertGuards(h);
  assert.equal(model.directory.jobs.state,"ready"); assert.equal(model.directory.jobs.rows?.length,1001);
  assert.deepEqual(relationCalls(h,"jobs").map(c=>c.range),[null,[1000,1000]]);
  const selected = h.select(model.directory,id("f",0)); assert.equal(selected.jobs.length,1001);
  assert.equal(selected.jobs[1000].id,id("j",0));
  assert.equal(new Set(selected.jobs.map(j=>j.id)).size,1001);
});
test("small complete results stay unranged and preserve tenant/archive/owner joins and DTO redaction", async () => {
  const h = setup({excluded:true}); const model = await h.read(); assertGuards(h);
  assert.equal(relationCalls(h,"facilities").length,1); assert.equal(relationCalls(h,"jobs").length,1);
  assert.ok(h.calls.every(c=>c.range===null)); assert.equal(model.directory.facilities?.length,1);
  assert.deepEqual(host(model.directory.jobs.rows),[{id:id("j",0),customerId:id("c",0),facilityId:id("f",0),title:"Synthetic linked job",status:"in_progress"}]);
  assert.ok(!JSON.stringify(model).includes(privateDetail));
});
test("multiple80-ID batches never mix owner sets or double count records", async () => {
  const h = setup({customers:81,facilities:81,jobs:81}); const model = await h.read(); assertGuards(h);
  assert.equal(model.directory.facilities?.length,81); assert.equal(model.directory.jobs.rows?.length,81);
  for (const table of ["facilities","jobs"]) assert.deepEqual(relationCalls(h,table).map(c=>c.ids?.[1].length),[80,1]);
});
for (const table of ["facilities","jobs"]) {
  for (const kind of ["error","throw","count","duplicate","empty","null"] as const) {
    test(`${table} ${kind} in continuation withholds every partial relation`,async()=>{
      const h=setup({facilities:table==="facilities"?1001:1,jobs:table==="jobs"?1001:1,fault:{table,ordinal:1,kind}});
      assertFailed(await h.read(),table); assert.equal(relationCalls(h,table).length,2);
    });
  }
  test(`${table} fractional or missing initial count cannot authorize a continuation`,async()=>{
    for (const kind of ["fraction","missing-count"] as const) {
      const h=setup({facilities:table==="facilities"?1001:1,jobs:table==="jobs"?1001:1,fault:{table,ordinal:0,kind}});
      assertFailed(await h.read(),table); assert.equal(relationCalls(h,table).length,1);
    }
  });
  test(`${table} short continuation and excessive advertised work fail closed`,async()=>{
    for (const [kind,ordinal] of [["short",1],["budget",0]] as const) {
      const h=setup({facilities:table==="facilities"?1501:1,jobs:table==="jobs"?1501:1,fault:{table,ordinal,kind}});
      assertFailed(await h.read(),table); assert.equal(relationCalls(h,table).length,ordinal+1);
    }
  });
}
test("duplicate identity across separate owner batches fails the whole facilities result",async()=>{
  const h=setup({customers:81,facilities:81,jobs:0,fault:{table:"facilities",ordinal:1,kind:"cross-batch"}});
  const model=await h.read(); assert.equal(model.directory.facilities,null); assert.equal(model.directory.jobs.state,"failed");
  assert.equal(relationCalls(h,"jobs").length,0);
});
test("personal counted RPC remains exact and relation IDs intersect personal customer ownership",async()=>{
  const h=setup({access:"personal",jobs:3}); const model=await h.read(); assertGuards(h);
  assert.deepEqual(host(model.directory.jobs.rows?.map(j=>j.id)),[id("j",0)]);
  assert.deepEqual(h.rpcCalls,[{name:"read_job_cards",args:{p_tenant_id:tenant,p_personal:true,p_job_id:null},config:{count:"exact"}}]);
  assert.equal(relationCalls(h,"jobs")[0].ids?.[0],"id");
  const bad=setup({access:"personal",personalBadCount:true}); assertFailed(await bad.read(),"jobs"); assert.equal(relationCalls(bad,"jobs").length,0);
  const empty=setup({access:"personal",personalEmpty:true}); assert.deepEqual(host((await empty.read()).directory.jobs),{state:"ready",rows:[]}); assert.equal(relationCalls(empty,"jobs").length,0);
});
test("context and route refusal precede list, and denied/unknown Jobs admission never manufactures ready empty rows",async()=>{
  for (const option of [{contextDenied:true},{routeDenied:true}]) {
    const h=setup(option); const model=await h.read(); assert.equal(model.tenantId,null); assert.ok(model.directory.error); assert.equal(h.counts.list,0); assert.equal(h.calls.length,0);
  }
  for (const access of ["denied","unavailable"] as const) {
    const h=setup({access}); const model=await h.read(); assert.deepEqual(host(model.directory.jobs),{state:access==="denied"?"denied":"failed"}); assert.equal(h.counts.lead,1); assert.equal(h.counts.personal,0); assert.equal(relationCalls(h,"jobs").length,0);
  }
});
test("existing customer/list completeness guards remain outside relation continuation",async()=>{
  for (const options of [{listError:true},{fault:{table:"customers",ordinal:0,kind:"count" as const}}]) {
    const h=setup(options); const model=await h.read(); assert.ok(model.directory.error); assert.equal(model.directory.rows.length,0); assert.equal(model.directory.facilities,null); assert.equal(relationCalls(h,"facilities").length,0);
  }
});
