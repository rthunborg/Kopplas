import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as ts from "typescript";
import { readPersonalJobPages, PERSONAL_JOB_PAGE_BUDGET, type PersonalJobRpcClient } from "../../../../src/server/read-models/personal-job-pages";
import { RLS_PAGE_SIZE } from "../../../../src/server/read-models/pagination";
import type { JobCardRpcClient } from "../../../../src/server/read-models/my-jobs";
import type { JobListReadResult } from "../../../../src/features/jobs/types";

const TENANT = "10000000-0000-0000-0000-000000000001";
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12,"0")}`;
const row = (n: number, patch: Record<string, unknown> = {}) => ({ id:id(n),type:"order",title:`Job ${n}`,status:"created",
  plannedStartDate:null,plannedEndDate:null,customerId:id(9000),customerDisplayName:"Synthetic customer",quoteId:null,
  quoteVersionId:null,quoteNumber:null,updatedAt:"2026-12-31T12:00:00.123456Z",...patch });
type Reply = {data:unknown;error:unknown;count?:unknown};
type Call = {name:string;args:Record<string,unknown>|undefined;options:{count:"exact"}|undefined;from:number;to:number};
function paged(rows: unknown[], change?: (reply:Reply, call:Call)=>Reply|Promise<Reply>) {
  const calls:Call[]=[];let rpcCalls=0;
  const client:PersonalJobRpcClient={rpc(name,args,options){
    rpcCalls+=1;
    return {range:async(from:number,to:number)=>{
      const call={name,args,options,from,to};calls.push(call);
      const reply={data:rows.slice(from,to+1),count:rows.length,error:null};return change?change(reply,call):reply;
    }};
  }};
  return {client,calls,rpcCalls:()=>rpcCalls};
}
const complete=(client:PersonalJobRpcClient,injected=false)=>readPersonalJobPages(client,TENANT,injected);
function actualReader() {
  let contexts=0;const compiled:{exports:{readMyJobs?:(client?:JobCardRpcClient)=>Promise<JobListReadResult>}}={exports:{}};
  const source=readFileSync(new URL("../../../../src/server/read-models/my-jobs.ts",import.meta.url),"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{module:compiled,exports:compiled.exports,require(name:string){
    if(name==="./personal-job-pages")return {readPersonalJobPages};
    if(name==="@/server/auth/resolve-tenant-context")return {resolveTenantContext:async()=>{contexts+=1;return {ok:true,data:{tenantId:TENANT,userId:id(7000)}};}};
    throw new Error("Unapproved test import");
  }},{timeout:1000});
  assert.ok(compiled.exports.readMyJobs);
  return {read:compiled.exports.readMyJobs,contexts:()=>contexts};
}

test("[P0] 16.1-AC02 paged personal RPC retains all >1000 rows and exact actor-scope arguments per page",async()=>{
  const f=paged(Array.from({length:1002},(_,i)=>row(i+1)));const result=await complete(f.client);
  assert.equal(result.ok,true);if(result.ok)assert.equal(result.data.length,1002);
  assert.deepEqual(f.calls.map(c=>c.from),[0,500,1000]);
  for(const c of f.calls){assert.equal(c.name,"read_job_cards");assert.deepEqual(c.args,{p_tenant_id:TENANT,p_personal:true,p_job_id:null});assert.deepEqual(c.options,{count:"exact"});assert.equal(c.to-c.from+1,RLS_PAGE_SIZE);}
});

test("[P0] empty/exact500/exact1000 end at exact total with no beyond-total request",async()=>{
  for(const size of [0,500,1000]){const f=paged(Array.from({length:size},(_,i)=>row(i+1)));assert.equal((await complete(f.client)).ok,true);assert.equal(f.calls.length,Math.max(1,size/500));}
});

test("[P0] default nonrange refuses and explicit legacy injection retains its original contract only",async()=>{
  const client={rpc:async()=>({data:[row(1)],error:null})};
  assert.deepEqual(await complete(client),{ok:false});
  const compatible=await complete(client,true);assert.equal(compatible.ok,true);
  // This is interface compatibility, NOT independent proof that arbitrary injected data is complete.
  const malformed={rpc:async()=>({data:null,error:null})};assert.deepEqual(await complete(malformed,true),{ok:false});
});

test("[P0] range-capable injected SDK never downgrades missing count into legacy success",async()=>{
  const f=paged([row(1)],()=>({data:[row(1)],error:null}));assert.deepEqual(await complete(f.client,true),{ok:false});assert.equal(f.rpcCalls(),1);
  const broken={rpc:()=>({range:null,then:()=>{throw new Error("must not await as legacy");}})};assert.deepEqual(await complete(broken,true),{ok:false});
});

test("[P0] later errors/nonarrays/overlaps/count drift discard every prefix",async()=>{
  const rows=Array.from({length:501},(_,i)=>row(i+1));
  const changes:((reply:Reply,call:Call)=>Reply|Promise<Reply>)[]=[
    (r,c)=>c.from===0?r:{...r,error:{message:"private later failure"}},
    (r,c)=>c.from===0?r:{...r,data:null},
    (r,c)=>c.from===0?r:{...r,data:[rows[499]]},
    (r,c)=>c.from===0?r:{...r,count:502},
    (r,c)=>c.from===0?r:Promise.reject(new Error("private")),
  ];
  for(const change of changes){const f=paged(rows,change);assert.deepEqual(await complete(f.client,true),{ok:false});assert.equal(f.calls.length,2);}
});

test("[P0] later disappearance of the ranged interface is not a fallback or second one-shot read",async()=>{
  let calls=0;const rows=Array.from({length:501},(_,i)=>row(i+1));
  const client={rpc:()=>{calls+=1;return calls===1?{range:async()=>({data:rows.slice(0,500),count:501,error:null})}:Promise.resolve({data:rows,error:null});}};
  assert.deepEqual(await complete(client,true),{ok:false});assert.equal(calls,2);
});

test("[P0] truncated/missing/malformed exact counts cannot publish a successful prefix",async()=>{
  const replies:Reply[]=[{data:[row(1)],error:null},{data:[],count:1,error:null},{data:[row(1)],count:2,error:null},
    {data:[],count:-1,error:null},{data:[],count:0.5,error:null},{data:null,count:0,error:null},{data:[],count:0,error:undefined}];
  for(const reply of replies)assert.deepEqual(await complete(paged([],()=>reply).client),{ok:false});
});

test("[P0] duplicates, timestamp reversal and reverse UUID ties fail closed",async()=>{
  for(const rows of [[row(1),row(1)],[row(2),row(1)],[row(1,{updatedAt:"2026-12-30T12:00:00Z"}),row(2)]])assert.deepEqual(await complete(paged(rows).client),{ok:false});
  const data=[row(2,{updatedAt:"2026-12-31T12:00:00.000002Z"}),row(1,{updatedAt:"2026-12-31T12:00:00.000001Z"})];assert.equal((await complete(paged(data).client)).ok,true);
});

test("[P0] malformed paged row identifiers/time and a known impossible budget refuse",async()=>{
  for(const value of [null,[],{...row(1),id:"bad"},{...row(1),updatedAt:"2026-02-30T12:00:00Z"}])assert.deepEqual(await complete(paged([value]).client),{ok:false});
  const f=paged(Array.from({length:500},(_,i)=>row(i+1)),r=>({...r,count:PERSONAL_JOB_PAGE_BUDGET*RLS_PAGE_SIZE+1}));assert.deepEqual(await complete(f.client),{ok:false});assert.equal(f.calls.length,1);
});

test("[P0] actual readMyJobs mapping uses one context and omits raw protected/card fields after all pages",async()=>{
  const rows=Array.from({length:1001},(_,i)=>row(i+1,{acceptedPriceOre:123,card:{hidden:true},dependencies:[id(900)]}));
  const f=paged(rows),reader=actualReader();const result=await reader.read(f.client as unknown as JobCardRpcClient);
  assert.equal(result.error,null);assert.equal(result.rows.length,1001);assert.equal(reader.contexts(),1);assert.equal(f.calls.length,3);
  for(const r of result.rows){assert.equal(Object.hasOwn(r,"acceptedPriceOre"),false);assert.equal(Object.hasOwn(r,"card"),false);assert.equal(Object.hasOwn(r,"dependencies"),false);}
});

test("[P0] retained CRM counted adapter contract validates count before stripping it",async()=>{
  const crm=readFileSync(new URL("../../../../src/features/crm/workspace-read.ts",import.meta.url),"utf8");
  assert.ok(crm.includes('count !== data.length'));assert.ok(crm.includes('return { data, error: null };'));
  const reader=actualReader();let rawCount=1,rawCalls=0;
  const countedClient:JobCardRpcClient={rpc:async(name,args)=>{
    rawCalls+=1;assert.equal(name,"read_job_cards");assert.deepEqual(args,{p_tenant_id:TENANT,p_personal:true,p_job_id:null});
    const reply={data:[row(1)],count:rawCount,error:null};
    if(reply.error||!Array.isArray(reply.data)||reply.count!==reply.data.length)throw new Error("Incomplete personal jobs");
    return {data:reply.data,error:null};
  }};
  assert.equal((await reader.read(countedClient)).error,null);rawCount=1001;
  const rejected=await reader.read(countedClient);assert.equal(rejected.rows.length,0);assert.ok(rejected.error);assert.equal(rejected.error.includes("Incomplete personal jobs"),false);assert.equal(rawCalls,2);
});

test("[P0] calls have no retained traversal/DTO state and public failure contains no raw detail",async()=>{
  assert.equal((await complete(paged([row(1)]).client)).ok,true);assert.deepEqual(await complete(paged([]).client),{ok:true,data:[]});
  const f=paged(Array.from({length:501},(_,i)=>row(i+1)),(r,c)=>c.from===0?r:{...r,error:new Error("private")});
  const reader=actualReader();const failed=await reader.read(f.client as unknown as JobCardRpcClient);assert.equal(failed.rows.length,0);assert.ok(failed.error);assert.equal(failed.error.includes("private"),false);
});
