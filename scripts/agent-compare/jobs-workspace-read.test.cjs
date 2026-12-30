/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const registry=require('./scenarios.cjs');
const id=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const fixture={adminA:{id:id(1)},tenantA:{id:id(2)},acceptedJob:{jobId:id(3),quoteId:id(4),sentVersionId:id(5)}};
const control={kind:'COMPARE_DENY_OWN_JOB_SOURCE_READ_V1',run:'123',scenario:'jobs-workspace-read',nonce:id(6),actorId:id(1),tenantId:id(2),jobId:id(3),quoteId:id(4),sentVersionId:id(5),expiresAt:20000};
function inertFault(){
 const files=new Map();let ino=0;
 const fake={
  writeFileSync(p,body,options){if(options.flag!=='wx'||files.has(p))throw Error('Exclusive write refused');files.set(p,{body,ino:++ino});},
  lstatSync(p){const x=files.get(p);if(!x)throw Error('Absent');return {isFile:()=>true,isSymbolicLink:()=>false,nlink:1,size:Buffer.byteLength(x.body),uid:7,mode:0o100600,ino:x.ino,dev:1};},
  readFileSync(p){if(!files.has(p))throw Error('Absent');return files.get(p).body;},
  unlinkSync(p){if(!files.delete(p))throw Error('Absent');},
 };
 const sandboxModule={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'read-fault.cjs'),'utf8'),{module:sandboxModule,require:n=>n==='node:fs'?fake:n==='./scenarios.cjs'?registry:n==='node:crypto'?{randomUUID:()=>id(6)}:require(n),process:{env:{RUNNER_TEMP:'/private',GITHUB_RUN_ID:'123'},getuid:()=>7},Date,Buffer,URL,Headers,Request,Response},{filename:'read-fault.cjs'});
 return {api:sandboxModule.exports,files};
}
function appHelpers(){
 const sandboxModule={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8'),{module:sandboxModule,require:n=>n==='./scenarios.cjs'?registry:n==='./read-fault.cjs'?{}:n==='./phase.cjs'?()=>{}:require(n),URL,process:{env:{}},setTimeout,clearTimeout},{filename:'registered-app.cjs'});
 return sandboxModule.exports;
}
const {api:fault}=inertFault(),app=appHelpers();
const claims={sub:id(1),aud:'authenticated'};
function target(){const u=new URL('http://127.0.0.1:54321/rest/v1/quote_versions');for(const [k,v]of Object.entries({select:'id,calculation_id',tenant_id:'eq.'+id(2),id:'eq.'+id(5),quote_id:'eq.'+id(4),archived_at:'is.null'}))u.searchParams.set(k,v);return u;}
test('registry binds only the existing accepted job and fixed nearest-reference coverage',()=>{
 const r=registry.get('jobs-workspace-read');assert.equal(r.recipe,'jobs-workspace-read');assert.equal(r.reference,'nearest-jobs-workspace');assert.equal(r.fields.length,12);
 assert.equal(registry.route('jobs-workspace-read',fixture),'/jobs/'+id(3)+'?tab=overview');
 assert.throws(()=>registry.route('jobs-workspace-read',{...fixture,acceptedJob:{...fixture.acceptedJob,jobId:'../jobs'}}));
 assert.equal(registry.get('crm').recipe,'legacy-crm');assert.equal(registry.get('person-schedule-draft').recipe,'person-schedule-draft');
 assert.match(r.coverage,/No POST/);assert.match(r.referenceReason,/NO EXACT FIXTURE/);
});
test('new fault control is exact, typed, identity- and expiry-bound',()=>{
 assert.equal(fault.validate({...control},1000,'123').kind,control.kind);
 for(const patch of [{extra:1},{expiresAt:true},{expiresAt:1000},{expiresAt:31001},{jobId:null},{quoteId:id(4)+'x'},{sentVersionId:null},{actorId:7},{tenantId:null},{nonce:'x'},{run:'124'},{scenario:'work-hours'},{kind:'COMPARE_DENY_OWN_READ_V1'}])assert.throws(()=>fault.validate({...control,...patch},1000,'123'));
 assert.throws(()=>fault.validate({...control},NaN,'123'));
});
test('unique own accepted-version GET matches only the exact ID-only projection',()=>{
 assert.equal(fault.matches(target(),'GET',claims,control),true);
 for(const [key,value]of [['select','id'],['select','id, calculation_id'],['select','*'],['select','id,calculation_id,total_ore'],['tenant_id','eq.'+id(9)],['id','eq.'+id(9)],['quote_id','eq.'+id(9)],['archived_at','not.is.null'],['job_id','eq.'+id(3)],['limit','1']]){
  const u=target();u.searchParams.set(key,value);assert.equal(fault.matches(u,'GET',claims,control),false,key);
 }
 for(const key of ['select','tenant_id','id','quote_id','archived_at']){const u=target();u.searchParams.append(key,u.searchParams.get(key));assert.equal(fault.matches(u,'GET',claims,control),false,key+' duplicate');}
});
test('wrong authority, origin, method and endpoint never consume the fault',()=>{
 for(const method of ['POST','PATCH','DELETE','HEAD'])assert.equal(fault.matches(target(),method,claims,control),false);
 for(const c of [{sub:id(9),aud:'authenticated'},{sub:id(1),aud:'anon'},{sub:id(1),aud:['authenticated']},null])assert.equal(fault.matches(target(),'GET',c,control),false);
 for(const change of [u=>u.hostname='localhost',u=>u.protocol='https:',u=>u.port='3000',u=>u.username='x',u=>u.hash='x',u=>u.pathname='/rest/v1/rpc/read_job_workspace',u=>u.pathname='/rest/v1/quotes']){const u=target();change(u);assert.equal(fault.matches(u,'GET',claims,control),false);}
 assert.equal(fault.matches(target(),'GET',claims,{...control,kind:'COMPARE_DENY_OWN_READ_V1'}),false);
});
test('new exclusive arm uses the exact fixture and requires an actual matching hit before release',()=>{
 const {api,files}=inertFault(),release=api.armJobs(fixture);
 const p=path.join('/private','compare-read-control.json'),hit=path.join('/private','compare-read-hit.json'),saved=JSON.parse(files.get(p).body);
 for(const key of ['jobId','quoteId','sentVersionId'])assert.equal(saved[key],fixture.acceptedJob[key]);
 assert.equal(saved.actorId,fixture.adminA.id);assert.equal(saved.tenantId,fixture.tenantA.id);
 assert.throws(()=>api.armJobs(fixture));
 files.set(hit,{ino:99,body:JSON.stringify({kind:'COMPARE_OWN_READ_DENIED',nonce:saved.nonce,scenario:saved.scenario})});release();assert.equal(files.size,0);
});
test('missing, foreign and replaced evidence is never cleanup success',()=>{
 const a=inertFault(),releaseA=a.api.armJobs(fixture);assert.throws(releaseA);assert.equal(a.files.size,0);
 const b=inertFault(),releaseB=b.api.armJobs(fixture),hit=path.join('/private','compare-read-hit.json');b.files.set(hit,{ino:99,body:JSON.stringify({kind:'COMPARE_OWN_READ_DENIED',nonce:id(9),scenario:'jobs-workspace-read'})});assert.throws(releaseB);assert.equal(b.files.has(hit),true);
 const c=inertFault(),releaseC=c.api.armJobs(fixture),p=path.join('/private','compare-read-control.json');c.files.get(p).ino+=1;assert.throws(releaseC);assert.equal(c.files.has(p),true);
});
test('held GET selector is only the selected native non-prefetch overview refresh',()=>{
 const url='http://127.0.0.1:3000/jobs/'+id(3)+'?tab=overview';
 assert.equal(app.jobsRefreshRequestAllowed(url,'GET',{rsc:'1'},id(3)),true);
 assert.equal(app.jobsRefreshRequestAllowed(url+'&_rsc=a12-b','GET',{rsc:'1'},id(3)),true);
 for(const u of [url+'&tab=overview',url+'&x=1',url+'&_rsc=',url+'&_rsc=a&_rsc=b',url.replace('overview','work-orders'),url.replace(id(3),id(9)),url.replace('127.0.0.1','localhost'),url+'#x',url.replace('http://','http://x@')])assert.equal(app.jobsRefreshRequestAllowed(u,'GET',{rsc:'1'},id(3)),false,u);
 for(const headers of [{},{rsc:'0'},{rsc:'1','next-router-prefetch':'1'}])assert.equal(app.jobsRefreshRequestAllowed(url,'GET',headers,id(3)),false);
 assert.equal(app.jobsRefreshRequestAllowed(url,'POST',{rsc:'1'},id(3)),false);
});
test('read-only request boundary is preserved after actual login',()=>{
 for(const method of ['POST','PATCH','PUT','DELETE'])assert.equal(app.offerRequestAllowed('http://127.0.0.1:3000/jobs/'+id(3),method,true),false);
 assert.equal(app.offerRequestAllowed('http://127.0.0.1:3000/jobs/'+id(3),'GET',true),true);
 assert.equal(app.offerRequestAllowed('https://outside.invalid/','GET',true),false);
});
test('held flow requires genuine response, native pending, exact tab and settled recovery; unmatched requests retain guard',()=>{
 const s=fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8');
 const jobs=s.slice(s.indexOf('async function captureJobsWorkspace'),s.indexOf('function jobOptionsRefreshAllowed'));
 for(const expected of ["return r.fallback()","r.fetch({maxRedirects:0,timeout:10000})","reply.href!==sent.href","r.fulfill({response:actual})","toHaveAttribute('aria-disabled','true')","await boundary('work-orders')","await recovered('work-orders')","jobsBound(settled,12000)","await page.unroute('**/*',handler)","const disarm=release;release=null;disarm();","await page.keyboard.press('Enter')"])assert.ok(jobs.includes(expected),expected);
 assert.ok(jobs.indexOf('jobsBound(settled,12000)',jobs.indexOf('}finally{'))<jobs.indexOf("await page.unroute('**/*',handler)"));
 for(const forbidden of ['.text()','.json()','.body()','route.continue','method:\'POST\'','setInputFiles','request.post','fulfill({body:'])assert.equal(jobs.includes(forbidden),false,forbidden);
 assert.ok(jobs.includes("observations[view+'lateReplies']='PASSED'"));assert.equal(jobs.includes("lateCancellation']='PASSED'"),false);
});
