/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const {createRequire}=require('node:module');
const registry=require('./scenarios.cjs');const fault=require('./read-fault.cjs');const {bind,surfaces}=require('./bind.cjs');
const admit=require('./admit.cjs');const vm=require('node:vm');
const id='413c1994-11c1-4996-a962-716ead8a1111';const other='413c1994-11c1-4996-a962-716ead8a2222';
const fixture={adminUserManagement:{resourceProfileMembershipId:id,deactivatedResourceProfileMembershipId:other}};
test('only registered frozen bounded recipes and routes, no runtime URLs/args',()=>{
 assert.deepEqual(Object.keys(registry.targets),['jobs-options-read','jobs-workspace-read','users-directory','crm','kalkyl','notifications','offers','offer-follow-up','work-hours','document-owner-read','person-schedule-draft']);
 for(const name of Object.keys(registry.targets))assert.ok(Object.isFrozen(registry.get(name)));
 for(const bad of ['__proto__','constructor','https://other.invalid','../crm',{},['crm'],null])assert.throws(()=>registry.get(bad));
 assert.equal(registry.route('notifications',fixture),'/notifications');
 assert.equal(registry.route('work-hours',fixture),'/admin/users/'+other);
 assert.equal(registry.route('work-hours',fixture,true),'/admin/users/'+id);
 assert.throws(()=>registry.route('work-hours',{adminUserManagement:{deactivatedResourceProfileMembershipId:'../login'}}));
});
test('new scenarios have bounded state pairs and explicit absent state references',()=>{
 for(const name of ['notifications','work-hours']){
  const recipe=registry.get(name);assert.equal(recipe.fields.length,name==='notifications'?18:12);assert.equal(new Set(recipe.fields).size,recipe.fields.length);
  const receipt=registry.receipt(name);assert.equal(receipt.exactReference,'absent');assert.match(receipt.recipeDigest,/^[a-f0-9]{64}$/);
  assert.notEqual(receipt.referenceCoverage,'matched-workflow');assert.ok(receipt.referenceReason.length>30);
 }
 assert.deepEqual(registry.dimensions('appMobileEmpty'),{width:360,height:640});
});
test('a third registered feature and nonvisual recipe require no repeated admission/renderer lists',async()=>{
 const third={version:1,recipe:'read-page',route:'/work-orders',heading:'Arbetsorder',fields:['appDesktopOrdinary','appMobileOrdinary'],reference:'none',referenceReason:'No exact canonical reference; UNVERIFIED visual parity.',coverage:'Ordinary own-tenant read only; other states UNVERIFIED.'};
 const added=registry.create({...registry.targets,'third-feature':third,nonvisual:{version:1,recipe:'nonvisual',fields:[],reference:'none',referenceReason:'NOT APPLICABLE: no visual surface.',coverage:'No capture.'}});
 const env={PR:'1',TARGET:'third-feature',CANDIDATE:'a'.repeat(40),REVIEWED_MAIN:'b'.repeat(40),GITHUB_SHA:'b'.repeat(40)};
 const repo={full_name:'rthunborg/Kopplas'};
 const read=endpoint=>endpoint==='git/ref/heads/main'?{object:{sha:env.GITHUB_SHA}}:{state:'open',number:1,base:{ref:'main',repo},head:{repo,sha:env.CANDIDATE}};
 assert.equal(admit(env,read,added).visual,true);assert.equal(admit({...env,TARGET:'nonvisual'},read,added).status,'NOT_APPLICABLE_NONVISUAL_RECIPE');
 assert.equal(added.route('third-feature',{}),'/work-orders');
 assert.throws(()=>registry.create({bad:{...third,route:'https://outside.invalid'}}));
 assert.throws(()=>registry.create({bad:{...third,script:'arbitrary'}}));
 const context={module:{exports:{}},process:{env:{TARGET:'third-feature',CANDIDATE:env.CANDIDATE},cwd:()=>'/not-read'},require(name){
  if(name==='./scenarios.cjs')return added;
  if(name==='node:child_process')return {execFileSync(_cmd,args){return args[1].endsWith('/handoff')?added.TREE+'\n':added.DESIGN+'\n';}};
  if(name==='./phase.cjs')return ()=>{};
  return require(name);
 }};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'design.cjs'),'utf8'),context);
 const result=await context.module.exports({newContext(){throw Error('No fake reference renderer');}});
 assert.equal(Object.keys(result).length,0);assert.equal(added.receipt('third-feature').referenceCoverage,'none');
});
test('dependency/schema/fixture bindings require identical modes and objects before installation',()=>{
 const read=(_side,name)=>'100644 blob '+'a'.repeat(40)+'\t'+name;
 bind(read);
 for(const changed of ['pnpm-lock.yaml','supabase','tests/factories','playwright.config.ts'])assert.throws(()=>bind((side,name)=>side==='candidate'&&name===changed?'100644 blob '+'b'.repeat(40)+'\t'+name:read(side,name)));
 assert.throws(()=>bind(()=>''));assert.throws(()=>bind((_s,n)=>'120000 blob '+'a'.repeat(40)+'\t'+n));
 assert.ok(surfaces.includes('.pnpmfile.cjs'));assert.ok(surfaces.includes('next.config.ts'));
});
function control(scenario){return {kind:'COMPARE_DENY_OWN_READ_V1',run:'123',scenario,nonce:id,actorId:id,tenantId:other,membershipId:scenario==='notifications'?null:id,expiresAt:1100};}
test('controlled failure never admits stale/foreign/POST/nonlocal read or arbitrary category',()=>{
 const c=control('notifications');fault.validate(c,1000,'123');
 const u=new URL('http://127.0.0.1:54321/rest/v1/notifications');u.searchParams.set('tenant_id','eq.'+other);u.searchParams.set('recipient_user_id','eq.'+id);u.searchParams.set('select',fault.projections.notifications);u.searchParams.set('limit','100');u.searchParams.set('order','created_at.desc');
 assert.equal(fault.matches(u,'GET',{sub:id,aud:'authenticated'},c),true);
 assert.equal(fault.matches(u,'POST',{sub:id,aud:'authenticated'},c),false);
 assert.equal(fault.matches(u,'GET',{sub:other,aud:'authenticated'},c),false);
 const foreign=new URL(u);foreign.searchParams.set('tenant_id','eq.'+id);assert.equal(fault.matches(foreign,'GET',{sub:id,aud:'authenticated'},c),false);
 const duplicate=new URL(u);duplicate.searchParams.append('tenant_id','eq.'+other);assert.equal(fault.matches(duplicate,'GET',{sub:id,aud:'authenticated'},c),false);
 for(const patch of [{expiresAt:1000},{expiresAt:40000},{scenario:'custom'},{run:'other'},{nonce:'../x'},{extra:'secret'}])assert.throws(()=>fault.validate({...c,...patch},1000,'123'));
});
test('actual pinned PostgREST builder cleans Work Hours projection and matches exact read',()=>{
 // Lazy query construction only: no then/await/fetch or connection is performed.
 const appRequire=createRequire(path.join(process.cwd(),'package.json'));
 const fromSupabase=createRequire(appRequire.resolve('@supabase/supabase-js'));
 const {PostgrestClient}=fromSupabase('@supabase/postgrest-js');
 const root=path.dirname(path.dirname(fromSupabase.resolve('@supabase/postgrest-js')));
 const candidates=[path.join(root,'package.json'),path.join(root,'..','package.json')];
 const version=candidates.filter(x=>fs.existsSync(x)).map(x=>JSON.parse(fs.readFileSync(x,'utf8'))).find(x=>x.name==='@supabase/postgrest-js')?.version;
 assert.equal(version,'2.108.2');
 const client=new PostgrestClient('http://127.0.0.1:54321/rest/v1',{fetch:()=>{throw Error('Network forbidden');}});
 const query=client.from('person_profiles').select('id, default_work_role_id, employment_percentage, person_work_hours(weekday, starts_at, ends_at, entry_kind, local_date, exception_kind)').eq('tenant_id',other).eq('membership_id',id).maybeSingle();
 assert.equal(query.url.searchParams.get('select'),fault.projections['work-hours']);
 assert.equal(fault.matches(query.url,'GET',{sub:id,aud:'authenticated'},control('work-hours')),true);
});
test('server outbound guard only admits app/API loopback, not remote, DB, CDP or socket files',()=>{
 for(const args of [[54321,'127.0.0.1'],[{host:'localhost',port:3000}]])fault.loopbackConnect(args);
 for(const args of [[443,'example.com'],[9222,'127.0.0.1'],[54322,'127.0.0.1'],[{path:'/var/run/docker.sock'}]])assert.throws(()=>fault.loopbackConnect(args));
});
test('real net.createConnection pre-normalized call is checked without opening a socket',()=>{
 const net=require('node:net');const original=net.Socket.prototype.connect;let calls=0;
 try{
  net.Socket.prototype.connect=fault.checkedConnect(function(){calls++;return this;});
  const socket=net.createConnection({host:'127.0.0.1',port:54321});socket.destroy();assert.equal(calls,1);
  for(const options of [{host:'example.com',port:443},{host:'127.0.0.1',port:9222},{path:'/var/run/docker.sock'}])assert.throws(()=>net.createConnection(options));
  assert.equal(calls,1);
  assert.throws(()=>fault.loopbackConnect([[{host:'127.0.0.1',port:54321},null]]));
  assert.throws(()=>fault.loopbackConnect([{host:'127.0.0.1',port:54321,lookup:()=>{}}]));
 }finally{net.Socket.prototype.connect=original;}
});
test('registered browser uses real read CTA and never invokes save/acknowledgement/lifecycle',()=>{
 const text=fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8');
 for(const name of ['Försök hämta notiser igen','Försök läsa arbetstid igen','resource-weekday-1-start','resource-profile-status'])assert.ok(text.includes(name));
 assert.doesNotMatch(text,/name:\s*['"](?:Spara|Inaktivera|Markera som läst|Ändra roller)['"]/);
 assert.match(text,/toHaveText\(fixture\.tenantA\.name\)/);assert.ok(text.includes("tenant.isVisible()?'PASSED':'OBSERVED'"));
});
