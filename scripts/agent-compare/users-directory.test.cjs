/* eslint-disable @typescript-eslint/no-require-imports -- offline built-in source contracts. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const registry=require('./scenarios.cjs'),fault=require('./read-fault.cjs');
const actor='413c1994-11c1-4996-a962-716ead8a1111',tenant='413c1994-11c1-4996-a962-716ead8a2222';
const control={kind:'COMPARE_DENY_OWN_READ_V1',run:'123',scenario:'users-directory',nonce:actor,actorId:actor,tenantId:tenant,membershipId:null,expiresAt:1100};
test('Users is a distinct fixed read recipe with nearest-only controls and bounded images',()=>{
 const r=registry.get('users-directory');assert.equal(r.recipe,'users-directory');
 assert.equal(registry.route('users-directory',{}),'/admin/users');
 assert.equal(r.reference,'nearest-controls-only');assert.equal(registry.receipt('users-directory').exactReference,'absent');
 assert.equal(r.fields.length,10);assert.ok(r.fields.every(f=>!/(Pending|Saved|Invitation|Success)/.test(f)));
 assert.match(r.coverage,/unsent invitation preservation, pending timing and late replies UNVERIFIED/);
 assert.throws(()=>registry.get('users'));assert.throws(()=>registry.get('/admin/users'));
});
test('exact pinned real PostgREST builder shape is the only denied membership read',()=>{
 const appRequire=createRequire(path.join(process.cwd(),'package.json'));
 const fromSupabase=createRequire(appRequire.resolve('@supabase/supabase-js'));
 const {PostgrestClient}=fromSupabase('@supabase/postgrest-js');
 const client=new PostgrestClient('http://127.0.0.1:54321/rest/v1',{fetch:()=>{throw Error('Network forbidden');}});
 const query=client.from('tenant_memberships').select('id, invited_email, status, role, created_at, invitation_expires_at').eq('tenant_id',tenant).order('created_at',{ascending:false}).order('id',{ascending:false}).range(0,499);
 fault.validate(control,1000,'123');assert.equal(query.url.searchParams.get('select'),fault.projections['users-directory']);
 assert.equal(fault.matches(query.url,'GET',{sub:actor,aud:'authenticated'},control),true);
 assert.equal(fault.matches(query.url,'POST',{sub:actor,aud:'authenticated'},control),false);
 assert.equal(fault.matches(query.url,'GET',{sub:tenant,aud:'authenticated'},control),false);
 for(const [key,value] of [['offset','500'],['limit','1000'],['order','id.desc'],['select','id'],['tenant_id','eq.'+actor],['id','eq.'+actor]]){
  const u=new URL(query.url);u.searchParams.set(key,value);assert.equal(fault.matches(u,'GET',{sub:actor,aud:'authenticated'},control),false);
 }
 const duplicate=new URL(query.url);duplicate.searchParams.append('tenant_id','eq.'+tenant);assert.equal(fault.matches(duplicate,'GET',{sub:actor,aud:'authenticated'},control),false);
 const remote=new URL(query.url);remote.hostname='other.invalid';assert.equal(fault.matches(remote,'GET',{sub:actor,aud:'authenticated'},control),false);
 for(const patch of [{membershipId:actor},{scenario:'custom'},{expiresAt:1000},{run:'other'}])assert.throws(()=>fault.validate({...control,...patch},1000,'123'));
});
test('new browser scope retains the global no-write boundary and real keyboard recovery only',()=>{
 const all=fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8');
 const s=all.slice(all.indexOf('async function captureUsersDirectory('),all.indexOf('module.exports = async function captureRegistered'));
 assert.match(s,/offerRequestAllowed\(request.url\(\),request.method\(\),signedIn\)/);
 assert.match(s,/fault.arm\('users-directory',fixture,null\)/);assert.match(s,/release\(\);release=null/);
 assert.match(s,/retry.press\('Enter'\)/);assert.match(s,/response\).finished\(\)/);
 assert.match(s,/request\(\).method\(\)==='GET'/);assert.match(s,/pathname===route/);assert.match(s,/r.ok\(\)/);
 assert.match(s,/toHaveText\(fixture.tenantA.name\)/);assert.match(s,/resourceProfileMembershipId/);
 assert.match(s,/aria-selected/);assert.match(s,/Aktiva medlemmar/);
 assert.doesNotMatch(s,/\.fill\((?!fixture.adminA\.)|\.submit\(|requestSubmit|route\.fetch|route\.fulfill|force:|setContent|waitForTimeout/);
 assert.match(s,/finally \{try\{if\(release\)release\(\);\}finally\{if\(context\)await context.close\(\);\}\}/);
 assert.ok(all.includes("if(recipe.recipe==='users-directory')return captureUsersDirectory(browser)"));
});

test('Users root follows actual JSX section nesting, not the h1 toolbar parent',()=>{
 const appRequire=createRequire(path.join(process.cwd(),'package.json'));
 const ts=appRequire('typescript');
 const source=fs.readFileSync(path.join(__dirname,'../../src/components/admin-users/UsersPage.tsx'),'utf8');
 const jsx=ts.createSourceFile('UsersPage.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const found=[];const visit=n=>{if(ts.isJsxElement(n))found.push(n);ts.forEachChild(n,visit);};visit(jsx);
 const tag=n=>n.openingElement.tagName.getText(jsx);
 const attr=(n,key)=>n.openingElement.attributes.properties.some(a=>ts.isJsxAttribute(a)&&a.name.getText(jsx)===key&&a.initializer&&ts.isStringLiteral(a.initializer)&&a.initializer.text==='users-heading');
 const sections=found.filter(n=>tag(n)==='section'&&attr(n,'aria-labelledby'));assert.equal(sections.length,1);
 const section=sections[0],children=section.children.filter(ts.isJsxElement);
 assert.equal(tag(children[0]),'div');
 const descendants=n=>found.filter(x=>x.pos>=n.pos&&x.end<=n.end);
 assert.ok(descendants(children[0]).some(n=>tag(n)==='h1'&&attr(n,'id')));
 const tablist=n=>tag(n)==='div'&&n.openingElement.attributes.properties.some(a=>ts.isJsxAttribute(a)&&a.name.getText(jsx)==='role'&&a.initializer&&ts.isStringLiteral(a.initializer)&&a.initializer.text==='tablist');
 assert.ok(children.slice(1).some(tablist));assert.ok(!descendants(children[0]).some(tablist));
 const all=fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8');
 const s=all.slice(all.indexOf('async function captureUsersDirectory('),all.indexOf('module.exports = async function captureRegistered'));
 assert.ok(s.includes('const section=page.locator(\'section[aria-labelledby="users-heading"]\');'));
 assert.ok(s.includes('await expect(section).toHaveCount(1);await expect(section).toBeVisible();'));
 assert.ok(!s.includes("level:1}).locator('..')"));
});
