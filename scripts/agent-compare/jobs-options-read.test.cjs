/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const registry=require('./scenarios.cjs');
const id=n=>`20000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const fixture={adminA:{id:id(1)},tenantA:{id:id(2)}};
const control={kind:'COMPARE_DENY_OWN_JOB_OPTIONS_READ_V1',scenario:'jobs-options-read',run:'123',actorId:id(1),tenantId:id(2),nonce:id(3),expiresAt:20000};
const claims={sub:id(1),aud:'authenticated',role:'authenticated'};
const url=new URL('http://127.0.0.1:54321/rest/v1/rpc/read_job_card_options');
const body=JSON.stringify({p_tenant_id:id(2)});
function metadata(type='application/json'){
 const h=new Headers({'content-profile':'public'});if(type!==null)h.set('content-type',type);return h;
}
function isolated(preload=false){
 const files=new Map(),calls=[];let ino=0;
 const fakeFs={
  lstatSync(p){const v=files.get(p);if(!v)throw Error('Absent');return {isFile:()=>true,isSymbolicLink:()=>false,nlink:1,uid:7,mode:0o100600,size:Buffer.byteLength(v.body),ino:v.ino,dev:1};},
  readFileSync(p){if(!files.has(p))throw Error('Absent');return files.get(p).body;},
  writeFileSync(p,value,options){if(options.flag!=='wx'||files.has(p))throw Error('Exclusive write refused');files.set(p,{body:value,ino:++ino});},
  unlinkSync(p){if(!files.delete(p))throw Error('Absent');},
 };
 const tag=Symbol('normalized'),fakeNet={_normalizeArgs(){const a=[{},undefined];a[tag]=true;return a;},Socket:{prototype:{connect(){throw Error('No socket allowed');}}}};
 const sandboxModule={exports:{}};
 const sandbox={module:sandboxModule,require:n=>n==='./scenarios.cjs'?registry:n==='node:fs'?fakeFs:n==='node:net'?fakeNet:n==='node:crypto'?{randomUUID:()=>id(3)}:require(n),process:{env:{RUNNER_TEMP:'/private',GITHUB_RUN_ID:'123',AGENT_COMPARE_SERVER_PRELOAD:preload?'1':undefined},argv:['/fixed/next','start'],getuid:()=>7},Date,Buffer,URL,Headers,Request,Response,fetch:async(...a)=>{calls.push(a);return {transportSeen:true};}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'read-fault.cjs'),'utf8'),sandbox,{filename:'read-fault.cjs'});
 return {api:sandboxModule.exports,files,calls,sandbox};
}
function appHelpers(){
 const sandboxModule={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8'),{module:sandboxModule,require:n=>n==='./scenarios.cjs'?registry:n==='./read-fault.cjs'?{}:n==='./phase.cjs'?()=>{}:require(n),URL,process:{env:{}}},{filename:'registered-app.cjs'});
 return sandboxModule.exports;
}
const fault=isolated().api,app=appHelpers();
test('new fixed recipe is bounded and retains explicit nearest-only scope',()=>{
 const r=registry.get('jobs-options-read');assert.equal(r.recipe,'jobs-options-read');assert.equal(r.reference,'nearest-job-conversion-controls');assert.equal(r.fields.length,10);
 assert.equal(registry.route('jobs-options-read',{}),'/jobs?create=1');
 assert.match(r.coverage,/No post-login browser POST/);assert.match(r.coverage,/planning-card/);assert.match(r.referenceReason,/NO EXACT/);
});
test('separate fault control rejects stale, foreign and open shapes',()=>{
 assert.equal(fault.validate({...control},1000,'123').kind,control.kind);
 for(const p of [{kind:'COMPARE_DENY_OWN_READ_V1'},{scenario:'work-hours'},{run:'124'},{nonce:null},{actorId:7},{tenantId:null},{expiresAt:true},{expiresAt:1000},{expiresAt:31001},{membershipId:null},{body:'untrusted'}])assert.throws(()=>fault.validate({...control,...p},1000,'123'));
 assert.throws(()=>fault.validate({...control},NaN,'123'));
});
test('only canonical existing POST with own authenticated actor, tenant and JSON media type can be denied',()=>{
 assert.equal(fault.matchesJobOptions(url,'POST',claims,control,body,metadata()),true);
 for(const raw of [body+' ',body+'\n',' '+body,body.replace(':',': '),body.replace('p_tenant_id','p_tenant_\\u0069d'),`{"p_tenant_id":"${id(2)}","p_tenant_id":"${id(2)}"}`,JSON.stringify({p_tenant_id:id(9)}),JSON.stringify({p_tenant_id:id(2),extra:null}),JSON.stringify({p_tenant_id:id(2),p_personal:true}),{},Buffer.from(body),null,undefined])assert.equal(fault.matchesJobOptions(url,'POST',claims,control,raw,metadata()),false);
 for(const type of [null,'text/plain','application/json; charset=utf-8','Application/JSON'])assert.equal(fault.matchesJobOptions(url,'POST',claims,control,body,metadata(type)),false);
 for(const method of ['GET','HEAD','PATCH','DELETE','post'])assert.equal(fault.matchesJobOptions(url,method,claims,control,body,metadata()),false);
 for(const c of [{...claims,sub:id(9)},{...claims,aud:'anon'},{...claims,role:'service_role'},{sub:id(1),aud:'authenticated'},null])assert.equal(fault.matchesJobOptions(url,'POST',c,control,body,metadata()),false);
});
test('only the exact public schema is denied and override/alternate profile headers never match',()=>{
 for(const value of [null,'','private','PUBLIC','public, public']){const h=metadata();if(value===null)h.delete('content-profile');else h.set('content-profile',value);assert.equal(fault.matchesJobOptions(url,'POST',claims,control,body,h),false);}
 for(const key of ['accept-profile','x-http-method-override','x-http-method','x-method-override'])for(const value of ['','public','GET','POST']){const h=metadata();h.set(key,value);assert.equal(fault.matchesJobOptions(url,'POST',claims,control,body,h),false);}
 for(const key of ['content-profile','content-type']){const h=metadata();h.append(key,h.get(key));assert.equal(fault.matchesJobOptions(url,'POST',claims,control,body,h),false);}
 assert.equal(fault.matchesJobOptions(url,'POST',claims,control,body,{}),false);
});
test('alternate origin, URL/body identity, query, trailing path and RPC name are refused',()=>{
 for(const u of [url.href+'?',url.href+'?x=1',url.href+'?p_tenant_id=eq.'+id(2),url.href+'#x',url.href+'/',url.href.replace('127.0.0.1','localhost'),url.href.replace('54321','3000'),url.href.replace('http:','https:'),url.href.replace('http://','http://x@'),url.href.replace('read_job_card_options','read_job_cards')])assert.equal(fault.matchesJobOptions(new URL(u),'POST',claims,control,body,metadata()),false,u);
 assert.equal(fault.matchesJobOptions(url,'POST',claims,{...control,kind:'COMPARE_DENY_OWN_READ_V1'},body,metadata()),false);
});
test('preload denial occurs before original transport and opaque Request bodies are never inspected',async()=>{
 const s=isolated(true),release=s.api.armJobOptions(fixture);
 const token='e30.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.sig';
 const init={method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json','content-profile':'public'},body};
 const denied=await s.sandbox.fetch(url.href,init);assert.equal(denied.status,400);assert.equal(s.calls.length,0);
 const sent=new Request(url.href,init);
 const response=await s.sandbox.fetch(sent);assert.equal(response.transportSeen,true);assert.equal(s.calls.length,1);assert.equal(s.calls[0][0],sent);assert.equal(sent.bodyUsed,false);
 const extra={...init,body:body+' '};await s.sandbox.fetch(url.href,extra);assert.equal(s.calls.length,2);assert.equal(s.calls[1][1],extra);
 release();assert.equal(s.files.size,0);
 await s.sandbox.fetch(url.href,init);assert.equal(s.calls.length,3);
});
test('arm retains exact exclusive hit custody and never deletes foreign evidence',()=>{
 const p=path.join('/private','compare-read-control.json'),hit=path.join('/private','compare-read-hit.json');
 const a=isolated(),release=a.api.armJobOptions(fixture),saved=JSON.parse(a.files.get(p).body);
 assert.equal(saved.actorId,fixture.adminA.id);assert.equal(saved.tenantId,fixture.tenantA.id);assert.throws(()=>a.api.armJobOptions(fixture));
 assert.throws(release);assert.equal(a.files.has(p),false);
 const b=isolated(),foreignRelease=b.api.armJobOptions(fixture);b.files.set(hit,{ino:99,body:JSON.stringify({kind:'COMPARE_OWN_READ_DENIED',nonce:id(9),scenario:'jobs-options-read'})});assert.throws(foreignRelease);assert.equal(b.files.has(hit),true);
 const c=isolated(),changedRelease=c.api.armJobOptions(fixture);c.files.get(p).ino+=1;assert.throws(changedRelease);assert.equal(c.files.has(p),true);
});
test('existing GET parser and denied browser write boundary remain intact',()=>{
 const c={kind:'COMPARE_DENY_OWN_READ_V1',run:'123',scenario:'notifications',nonce:id(3),actorId:id(1),tenantId:id(2),membershipId:null,expiresAt:20000};fault.validate(c,1000,'123');
 const u=new URL('http://127.0.0.1:54321/rest/v1/notifications');for(const[k,v]of Object.entries({select:fault.projections.notifications,tenant_id:'eq.'+id(2),recipient_user_id:'eq.'+id(1),limit:'100',order:'created_at.desc'}))u.searchParams.set(k,v);
 assert.equal(fault.matches(u,'GET',claims,c),true);assert.equal(fault.matches(u,'POST',claims,c),false);
 for(const method of ['POST','PATCH','PUT','DELETE'])assert.equal(app.offerRequestAllowed('http://127.0.0.1:3000/jobs?create=1',method,true),false);
 assert.equal(app.offerRequestAllowed('http://127.0.0.1:3000/jobs?create=1','GET',true),true);
});
test('native refresh selection only admits the exact non-prefetched create-page GET',()=>{
 const u='http://127.0.0.1:3000/jobs?create=1';assert.equal(app.jobOptionsRefreshAllowed(u,'GET',{rsc:'1'}),true);assert.equal(app.jobOptionsRefreshAllowed(u+'&_rsc=a12-b','GET',{rsc:'1'}),true);
 for(const value of [u+'&create=1',u+'&x=1',u+'&_rsc=',u+'&_rsc=a&_rsc=b',u.replace('create=1','create=0'),u.replace('/jobs','/jobs/'+id(4)),u.replace('127.0.0.1','localhost'),u+'#x'])assert.equal(app.jobOptionsRefreshAllowed(value,'GET',{rsc:'1'}),false,value);
 assert.equal(app.jobOptionsRefreshAllowed(u,'POST',{rsc:'1'}),false);assert.equal(app.jobOptionsRefreshAllowed(u,'GET',{rsc:'1','next-router-prefetch':'1'}),false);
});
test('capture requires real options error, healthy seeded list, disabled create, keyboard GET and retained title',()=>{
 const s=fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8'),capture=s.slice(s.indexOf('async function captureJobOptions'),s.indexOf('async function captureOffers'));
 for(const expected of ["getByTestId('job-list-error')).toHaveCount(0)","fixture.acceptedJob.jobId","toHaveText('Kunderna kunde inte läsas.')","await expect(save).toBeDisabled()","const disarm=release;release=null;disarm()","await page.keyboard.press('Enter')","await response.finished()!==null","fixture.crm.company.id","await expect(title).toHaveValue('COMPARE UNSENT JOB TITLE')"])assert.ok(capture.includes(expected),expected);
 for(const forbidden of ["save.click",'.submit(','.request.post(',"method:'POST'",'route.fulfill','Response.json','card-form','job-card-retry'])assert.equal(capture.includes(forbidden),false,forbidden);
 const preload=fs.readFileSync(path.join(__dirname,'read-fault.cjs'),'utf8');assert.equal(preload.includes('.clone('),false);assert.equal(preload.includes('.text('),false);assert.equal(preload.includes('body:body'),false);
});
test('nearest reference only navigates to the existing inquiry form and anchors the actual customer control',()=>{
 const s=fs.readFileSync(path.join(__dirname,'design.cjs'),'utf8');
 const branch=s.slice(s.indexOf("} else if (recipe.reference === 'nearest-job-conversion-controls')"),s.indexOf("} else if (recipe.reference === 'nearest-offer-controls')"));
 assert.ok(branch.includes("page.getByRole('button').filter({has:page.getByText('Förfrågningar',{exact:true})})"));
 assert.ok(branch.includes('await nav.count()!==1'));assert.ok(branch.includes('await nav.click()'));
 for(const label of ['Kund','Ärende','Önskad start','Önskat slut'])assert.ok(branch.includes("getByText('"+label+"',{exact:true})"));
 assert.ok(branch.includes("name:'Skapa jobb',exact:true}).waitFor"));
 for(const forbidden of ["name:'Skapa jobb',exact:true}).click",'fill(','evaluate(','addForfragan','skapaProjekt','localStorage'])assert.equal(branch.includes(forbidden),false,forbidden);
 assert.ok(s.includes("await expect(form.locator('select').nth(1)).toBeInViewport()"));
});
