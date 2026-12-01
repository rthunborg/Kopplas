import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, rmSync, existsSync, lstatSync, writeFileSync, readFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Reporter, { createReportContext, projectEnd, validateReport, readReportContext, sourceAssociation, qualifyProjectSources, REPORT_LEAF, INDEX_SHA256 } from "../../../../scripts/ci/reporters/closed-integration-errors.mjs";
const root = process.env.CLOSED_REPORTER_UNIT_SOURCE_ROOT ?? process.cwd();
// Own one fresh test-only scratch directory; never remove a caller-provided parent.
const privateRoot = mkdtempSync(join(tmpdir(), "kopplas-closed-reporter-unit-"));
after(() => {
  const stat = lstatSync(privateRoot);
  assert.ok(stat.isDirectory());
  assert.equal(stat.isSymbolicLink(), false);
  rmSync(privateRoot, { recursive: true });
  assert.equal(existsSync(privateRoot), false);
});
function context() {
  const result = createReportContext({ mode: "SYNTH", root, parentDirectory: privateRoot });
  assert.ok(result);
  return result;
}
type ClosedReport = NonNullable<ReturnType<typeof projectEnd>>;
const rawSentinel="SYNTH_PRIVATE_NEVER_OUTPUT";
function error(extra: object={}) { return {type:"Unhandled Rejection",name:"TypeError",code:"ETIMEDOUT",message:rawSentinel,stack:rawSentinel,cause:{message:rawSentinel},...extra}; }
function privacy(value: unknown) { const text=JSON.stringify(value);assert.ok(!text.includes(rawSentinel));assert.ok(!text.includes("VITEST_TEST_PATH"));assert.ok(!text.includes("VITEST_TEST_NAME"));assert.ok(!text.includes("http://")); }

test("closed reporter taxonomy is fixed and raw fields are never read or serialized",()=>{
 const c=context(),input=error();for(const key of ["message","stack","cause","VITEST_TEST_NAME"])Object.defineProperty(input,key,{get(){throw Error("NO_READ");},enumerable:true});
 const value=projectEnd([input],"passed",c.identity,root);assert.ok(value);assert.equal(value.lifecycle.reason,"passed");assert.equal(value.rows[0].kind,"Unhandled Rejection");assert.equal(value.rows[0].exception,"TypeError");assert.equal(value.rows[0].code,"ETIMEDOUT");assert.equal(value.rows[0].association,"UNKNOWN");assert.equal(value.shapeUnknown,true);privacy(value);assert.deepEqual(validateReport(value,c.identity),value);
});
test("closed reporter source association checks exact candidate code bytes and never emits paths",()=>{
 const c=context(),path=join(root,"tests/integration/commands/calendar-feed.int.test.ts"),id=sourceAssociation(path,root);assert.match(id,/^INT\d{4}$/);assert.equal(sourceAssociation(path+"?private=1",root),"UNKNOWN");assert.equal(sourceAssociation(root+"-other/tests/integration/commands/calendar-feed.int.test.ts",root),"UNKNOWN");assert.equal(sourceAssociation("http://foreign.invalid/",root),"UNKNOWN");
 const value=projectEnd([error({VITEST_TEST_PATH:path,VITEST_TEST_NAME:rawSentinel})],"passed",c.identity,root,new Map([[id,"ended"]]));assert.ok(value);assert.equal(value.rows[0].association,id);assert.equal(value.rows[0].moduleStateAtEnd,"ended");assert.equal(value.shapeUnknown,false);privacy(value);
});
test("closed reporter caps errors and unknown primitive values without native success credit",()=>{
 const c=context();for(const errors of [Array.from({length:33},()=>error()),Array.from({length:1025},()=>error())]){const value=projectEnd(errors,"passed",c.identity,root);assert.ok(value);assert.equal(value.rows.length,32);assert.equal(value.saturated,true);assert.ok(value.errorsReported<=1024);assert.equal(value.acceptance,0);privacy(value);}
 const value=projectEnd([null,"arbitrary",{type:rawSentinel,name:rawSentinel,code:rawSentinel}],"foreign",c.identity,root);assert.ok(value);assert.equal(value.lifecycle.reason,"unknown");for(const row of value.rows){assert.equal(row.kind,"UNKNOWN");assert.equal(row.code,"UNKNOWN");}privacy(value);
});
test("closed reporter stale identity unknown schema and arbitrary codes are refused",()=>{
 const c=context(),value=projectEnd([error()],"passed",c.identity,root);assert.ok(value);for(const mutate of [(r:ClosedReport)=>r.schema=2,(r:ClosedReport)=>r.identity.invocationSha256="0".repeat(64),(r:ClosedReport)=>r.identity.reporterSha256="1".repeat(64),(r:ClosedReport)=>r.rows[0].code=rawSentinel,(r:ClosedReport)=>r.rows[0].association="INT9999",(r:ClosedReport)=>Object.assign(r,{extra:true})]){const copy: ClosedReport=structuredClone(value);mutate(copy);assert.equal(validateReport(copy,c.identity),null);}assert.equal(validateReport(value,{...c.identity,indexSha256:"0".repeat(64)}),null);
});
test("closed reporter one atomic end file is missing unavailable until same settled owner reads",()=>{
 const c=context();assert.deepEqual(readReportContext(c,true),{status:"UNAVAILABLE",record:null});const before=process.exitCode;
 const keys=["CALENDAR_FEED_RUNNER_REPORT_BINDING","CALENDAR_FEED_RUNNER_REPORT_NONCE"],prior=Object.fromEntries(keys.map(k=>[k,process.env[k]]));Object.assign(process.env,c.env);
 try{const r=new Reporter();r.onInit();r.onTestRunStart();r.onTestRunEnd([], [error()], "passed");r.onTestRunEnd([], [], "failed");const text=readFileSync(join(c.directory,REPORT_LEAF),"utf8");privacy(JSON.parse(text));assert.equal(JSON.parse(text).errorsReported,1);assert.deepEqual(readReportContext(c,false),{status:"UNAVAILABLE",record:null});assert.equal(readReportContext(c,true).status,"AVAILABLE_END_SNAPSHOT");assert.equal(process.exitCode,before);}finally{for(const k of keys)if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k];}
});
test("closed reporter duplicate invocation stale file partial oversized and symlink never qualify",()=>{
 const c=context(),v=projectEnd([error()],"passed",c.identity,root);assert.ok(v);const file=join(c.directory,REPORT_LEAF);writeFileSync(file,JSON.stringify(v)+"\n",{flag:"wx"});assert.equal(readReportContext({...c,identity:{...c.identity,invocationSha256:"1".repeat(64)}},true).status,"UNAVAILABLE");writeFileSync(file,"{");assert.equal(readReportContext(c,true).status,"UNAVAILABLE");writeFileSync(file," ".repeat(16385));assert.equal(readReportContext(c,true).status,"UNAVAILABLE");
 const d=context(),target=join(privateRoot!,"synthetic-target.json");writeFileSync(target,JSON.stringify(v)+"\n");try{symlinkSync(target,join(d.directory,REPORT_LEAF));assert.equal(readReportContext(d,true).status,"UNAVAILABLE");}catch(e){if((e as NodeJS.ErrnoException).code!=="EPERM")throw e;}
});
test("closed reporter no-end lifecycle and invalid binding never create a success record",()=>{
 const c=context(),prior=process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING,priorNonce=process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE;
 try{process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING=JSON.stringify({...JSON.parse(c.env.CALENDAR_FEED_RUNNER_REPORT_BINDING),identity:{...c.identity,invocationSha256:"0".repeat(64)}});process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE=c.env.CALENDAR_FEED_RUNNER_REPORT_NONCE;const r=new Reporter();r.onInit();r.onTestRunStart();r.onProcessTimeout();r.onTestRunEnd([],[],"passed");assert.equal(readReportContext(c,true).status,"UNAVAILABLE");}finally{if(prior===undefined)delete process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING;else process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING=prior;if(priorNonce===undefined)delete process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE;else process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE=priorNonce;}
});


test("closed reporter effective project overlap and unknown membership fail closed",()=>{
 const parallel={name:"integration-parallel",matchesTestGlob:()=>true};
 const serial={name:"integration-audit-ddl",matchesTestGlob:()=>false};
 const mapping=qualifyProjectSources([parallel,serial],root);assert.ok(mapping);assert.ok(mapping.size>0);
 assert.equal(qualifyProjectSources([parallel,{...serial,matchesTestGlob:()=>true}],root),null);
 assert.equal(qualifyProjectSources([parallel,{...serial,name:"integration-parallel"}],root),null);
 assert.equal(qualifyProjectSources([parallel,{...serial,matchesTestGlob:()=>Promise.resolve(true)}],root),null);
});

test("closed reporter conflicting module objects never grant a source association",()=>{
 const c=context(),prior=process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING,priorNonce=process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE;
 try{Object.assign(process.env,c.env);const r=new Reporter();r.onInit();r.onTestRunStart();const moduleId=join(root,"tests/integration/commands/calendar-feed.int.test.ts");r.onTestModuleStart({moduleId,project:{name:"integration-parallel"}});r.onTestModuleEnd({moduleId,project:{name:"integration-audit-ddl"}});r.onTestRunEnd([],[error({VITEST_TEST_PATH:moduleId})],"passed");const closed=readReportContext(c,true);assert.ok(closed.record);assert.equal(closed.record.rows[0].association,"UNKNOWN");assert.equal(closed.record.shapeUnknown,true);}finally{if(prior===undefined)delete process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING;else process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING=prior;if(priorNonce===undefined)delete process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE;else process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE=priorNonce;}
});


test("closed reporter recreated callback objects with the same stable source and project retain attribution",()=>{
 const c=context(),prior=process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING,priorNonce=process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE;
 try{Object.assign(process.env,c.env);const r=new Reporter();r.onInit();r.onTestRunStart();const moduleId=join(root,"tests/integration/commands/calendar-feed.int.test.ts");r.onTestModuleQueued({moduleId,project:{name:"integration-parallel"}});r.onTestModuleCollected({moduleId,project:{name:"integration-parallel"}});r.onTestModuleStart({moduleId,project:{name:"integration-parallel"}});r.onTestModuleEnd({moduleId,project:{name:"integration-parallel"}});r.onTestRunEnd([],[error({VITEST_TEST_PATH:moduleId})],"passed");const closed=readReportContext(c,true);assert.ok(closed.record);assert.match(closed.record.rows[0].association,/^INT\d{4}$/);assert.equal(closed.record.rows[0].moduleStateAtEnd,"ended");assert.equal(closed.record.shapeUnknown,false);}finally{if(prior===undefined)delete process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING;else process.env.CALENDAR_FEED_RUNNER_REPORT_BINDING=prior;if(priorNonce===undefined)delete process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE;else process.env.CALENDAR_FEED_RUNNER_REPORT_NONCE=priorNonce;}
});
