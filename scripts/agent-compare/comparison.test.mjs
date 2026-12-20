import {readFileSync} from 'node:fs';
import {Readable} from 'node:stream';
import {EventEmitter} from 'node:events';
import {prove} from './proof.mjs';
import {proofHeaders,identityHeader} from './identity.mjs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {beginComparison, verify, backend} from './attest.mjs';
import {getTarget} from './check.mjs';

const main='e'.repeat(40);
const cases=[
  ['crm',127,8657016059,'3bd06472236c4132991d62ebea8575024c2b4644','577d3f0dc698ecc3f02b52274993b609f6b07f5d',
    '9e09f5ffaf69e974317483cf25f64a5d40111f7b','0a0cbdc08a86f5e848019bc87f8ecb098d2a4225',
    'dpl_BrKKtovXSfvXoeGv3HfwrhzDckVb','kopplas-2wcx85sym-enhancior.vercel.app'],
  ['kalkyl',168,8657016243,'1b726fdfe2bc3ee837031737a689fa70cd168135','659dd16b58e683de67e71665f2c31d96f9ca76ad',
    '71a9cc5a49f027e3ea316f0b7ce9dc63da1ae06b','ba378fbbb76841306991712874c4e785448d5100',
    'dpl_wRc65DKE3gMaiv4wQFyYtwSAmcjY','kopplas-lbe1cwr5k-enhancior.vercel.app']
];
for(const [key,number,deployment,guard,guardTree,sha,tree,id,host] of cases){
 const parent=getTarget(key).sha, ref='codex/compare-'+key+'-20261219', origin='https://'+host;
 const projectId='prj_QYRxEeUBlCStlPL0YZd72y8245rg',repo='rthunborg/Kopplas';
 const creator={login:'vercel[bot]'};
 const facts={
   main:{protected:true,commit:{sha:main}},
   pr:{number,state:'open',base:{ref:'main'},head:{repo:{full_name:repo},sha:parent}},
   deploy:{id:deployment,sha,ref:sha,creator,production_environment:false,environment:'Preview'},
   provider:{context:'Vercel',state:'success',target_url:'https://vercel.com/enhancior/kopplas/'+id.slice(4)},
   status:{creator,state:'success',environment_url:origin},
   branch:{name:ref,commit:{sha}},
   commit:{sha,parents:[{sha:guard}],commit:{tree:{sha:tree}},files:[
     {status:'added',filename:'src/app/(auth)/login/layout.tsx',sha:'4027c7150bd8b068eaf504579a3a0128f5d36309'}]},
   guardCommit:{sha:guard,parents:[{sha:parent}],commit:{tree:{sha:guardTree}},files:[
     {status:'modified',filename:'next.config.ts',sha:'71a9fa8db7d8c5a6d264081f81c774831021288b'},
     {status:'modified',filename:'src/server/db/supabase-env.ts',sha:'edec4a543a1d7c051119ddd379a8272857163b31'}]},
   vercel:{projectId,teamId:'team_jvgtCLGEU7h6atn0TyGLNncd',repo,id,url:host,ref,sha,
     state:'READY',environment:'preview',source:'git',protected:true,gitBuildVerified:true,overrides:false},
 };
 const review={main,sha,ref,id,tree,projectId,parent,origin,deployment,expires:Date.now()+60000,
   company:'Elpro Demo AB',server:backend,browser:backend,receiver:backend+'/auth/v1/token?grant_type=password',
   demoOnly:true,protected:true,machineAccess:true,reviewHash:'a'.repeat(64)};
 const run=(f=facts,r=review)=>beginComparison(key,main,f,r);
 function response({challenge}){
   const digest=createHash('sha256').update(['kopplas-resolver-v1',id,sha,host,'/login',challenge,'true'].join('\n')).digest('hex');
   return {url:origin+'/login',method:'GET',signedOut:true,status:200,followed:false,
     rawHeaders:['Age','0','Cache-Control','private, no-store','Date',new Date().toUTCString(),
       'Content-Type','text/html; charset=utf-8','X-Vercel-Cache','MISS','X-Kopplas-Compare-Build','v1.'+id+'.'+sha],
     html:'<meta name="kopplas-resolver-v1" content="'+digest+'"/>'};
 }
 function sample() {
   const now=Math.floor(Date.now()/1000);
   const workflow='rthunborg/Kopplas/.github/workflows/agent-compare.yml@refs/heads/main';
   const grant={target:key,workflow,environment:'agent-compare-preview',guard,issued:Date.now()-1000,
     receipt:{...review,expires:Date.now()+60000},vercel:{...facts.vercel}};
   const env={GITHUB_REPOSITORY:repo,GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/main',
     GITHUB_REF_PROTECTED:'true',GITHUB_RUN_ATTEMPT:'1',GITHUB_WORKFLOW_REF:workflow,GITHUB_SHA:main,
     GITHUB_WORKFLOW_SHA:main,REVIEWED_MAIN:main,GITHUB_RUN_ID:'123',COMPARE_TARGET:key,GH_TOKEN:'fixture',
     COMPARE_REVIEW:JSON.stringify(grant),ACTIONS_ID_TOKEN_REQUEST_TOKEN:'inert',
     ACTIONS_ID_TOKEN_REQUEST_URL:'https://test.actions.githubusercontent.com/token'};
   const claims={iss:'https://token.actions.githubusercontent.com',aud:'https://github.com/rthunborg',
     sub:'repo:rthunborg/Kopplas:environment:agent-compare-preview',repository_id:'1269069679',
     repository_owner_id:'53317458',repository_owner:'rthunborg',repository:repo,ref:env.GITHUB_REF,sha:main,
     environment:grant.environment,event_name:'workflow_dispatch',workflow_ref:workflow,workflow_sha:main,
     run_id:'123',run_attempt:'1',nbf:now-5,iat:now-5,exp:now+300};
   const records=new Map([
     ['branches/'+ref,facts.branch],['commits/'+sha,facts.commit],['commits/'+guard,facts.guardCommit],
     ['deployments/'+deployment,facts.deploy],['deployments/'+deployment+'/statuses?per_page=1',[facts.status]],
     ['commits/'+sha+'/status',{statuses:[facts.provider]}],['pulls/'+number,facts.pr],['branches/main',facts.main]
   ]);
   const counts={mint:0,send:0};
   const token=()=> 'inert.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.test';
   async function request(url,options){
     assert.equal(options.redirect,'error');
     const base='https://api.github.com/repos/'+repo+'/';
     if(url.startsWith(base)){
       const path=url.slice(base.length);
       assert.equal(options.headers.Authorization,'Bearer fixture');
       assert.ok(records.has(path));
       return {ok:true,json:async()=>records.get(path)};
     }
     counts.mint++;
     assert.equal(new URL(url).origin,'https://test.actions.githubusercontent.com');
     assert.equal(options.headers.Authorization,'Bearer inert');
     return {ok:true,json:async()=>({value:token()})};
   }
   function execute(mutate=()=>{}){
     return prove(env,request,(url,{headers,signal,agent})=>{
       counts.send++;
       assert.equal(url,origin+'/login');
       assert.equal(agent,false);
       assert.equal(signal.aborted,false);
       const challenge=headers['x-kopplas-compare-challenge'];
       assert.match(challenge,/^[0-9a-f]{64}$/);
       assert.deepEqual(headers,{[identityHeader]:token(),'x-kopplas-compare-challenge':challenge});
       const res=response({challenge});
       mutate(res);
       const msg=Object.assign(Readable.from([Buffer.from(res.html)]),{
         complete:true,statusCode:res.status,rawHeaders:res.rawHeaders,rawTrailers:[]});
       const req=new EventEmitter();
       queueMicrotask(()=>req.emit('response',msg));
       return req;
     });
   }
   return {env,counts,execute,claims,grant,records};
 }
 test(key+' proof-only transport uses just the verified child',async()=>{
   const f=sample();
   assert.deepEqual(await f.execute(),{comparison:key,child:sha,resolverVerified:true,loginAllowed:false});
   assert.deepEqual(f.counts,{mint:1,send:1});
 });
 for(const [name,change] of Object.entries({
   missing:f=>delete f.env.COMPARE_REVIEW, stale:f=>f.grant.receipt.expires=Date.now()-1,
   wrongMain:f=>f.grant.receipt.main=sha,wrongProof:f=>f.grant.target='unknown',
   production:f=>f.grant.vercel.environment='production', unprotected:f=>f.grant.vercel.protected=false,
   status:f=>f.records.set('deployments/'+deployment+'/statuses?per_page=1',[]),
   moved:f=>f.records.set('branches/'+ref,{name:ref,commit:{sha:guard}}),
   wrongHost:f=>f.grant.vercel.url=host+'.invalid', retry:f=>f.env.GITHUB_RUN_ATTEMPT='2',
   privateInput:f=>f.env.DEMO_EMAIL='invalid', invalid:f=>f.env.COMPARE_TARGET='other'
 }))test(key+' no identity or send on '+name,async()=>{
   const f=sample(); change(f);
   if(f.env.COMPARE_REVIEW)f.env.COMPARE_REVIEW=JSON.stringify(f.grant);
   await assert.rejects(f.execute());
   assert.deepEqual(f.counts,{mint:0,send:0});
 });
 test(key+' malformed identity never reaches Preview',async()=>{
   const f=sample();f.claims.workflow_sha=guard;
   await assert.rejects(f.execute());assert.deepEqual(f.counts,{mint:1,send:0});
 });
 for(const url of [getTarget(key).origin+'/login',backend+'/login',origin+'/login?x',origin+'/jobs',
   'https://'+host+'.invalid/login','https://'+host+'@example.invalid/login','http://'+host+'/login'])
   test(key+' refuses identity before mint for '+url,async()=>{
     const f=sample();let calls=0;
     const proof=Object.freeze({url,challenge:'a'.repeat(64),deadline:Date.now()+10000});
     await assert.rejects(proofHeaders(f.env,proof,()=>{calls++}));
     assert.equal(calls,0);
   });
 for(const [name,change] of Object.entries({
   redirect:r=>{r.status=307;r.rawHeaders.push('Location',backend)},
   cookie:r=>r.rawHeaders.push('Set-Cookie','inert'),duplicate:r=>r.rawHeaders.push('Age','0'),
   stale:r=>r.html='',oversize:r=>r.html='x'.repeat(2000001)
 }))test(key+' refuses '+name+' without following or retrying',async()=>{
   const f=sample();await assert.rejects(f.execute(change));assert.equal(f.counts.send,1);
 });
 test(key+' proof is single-use and cannot grant login',()=>{
   const a=run(),b=run(),r=response(a);
   assert.equal(a.url,origin+'/login');
   assert.match(a.challenge,/^[0-9a-f]{64}$/);
   assert.deepEqual(a.check(r),{comparison:key,child:sha,resolverVerified:true,loginAllowed:false});
   assert.throws(()=>a.check(r));
   assert.throws(()=>b.check(r));
   assert.throws(()=>b.check(response(b)));
   assert.throws(()=>verify(key,main,facts,review));
   assert.throws(()=>beginComparison('unknown',main,facts,review));
   assert.throws(()=>run(facts,null));
   assert.throws(()=>run(facts,{...review,expires:Date.now()}));
 });
 for(const [label,edit] of Object.entries({
   host:f=>f.vercel.url+='x', production:f=>f.vercel.environment='production',
   wrongParent:f=>f.pr.head.sha=sha, skipGuard:f=>f.commit.parents[0].sha=parent,
   merge:f=>f.guardCommit.parents.push({sha:main}), extra:f=>f.commit.files.push(f.commit.files[0]),
   overrides:f=>f.vercel.overrides=true, staleBranch:f=>f.branch.commit.sha=guard
 }))test(key+' rejects '+label,()=>{const f=structuredClone(facts);edit(f);assert.throws(()=>run(f))});
 for(const [label,edit] of Object.entries({
   redirect:r=>r.followed=true, query:r=>r.url+='?x', session:r=>r.signedOut=false,
   post:r=>r.method='POST', error:r=>r.status=500, absent:r=>r.html='', duplicate:r=>r.html+=r.html,
   stale:r=>r.rawHeaders[5]=new Date(0).toUTCString(), cache:r=>r.rawHeaders[9]='HIT',
   age:r=>r.rawHeaders[1]='2', public:r=>r.rawHeaders[3]='public, no-store',
   wrongBuild:r=>r.rawHeaders[11]='other', repeated:r=>r.rawHeaders.push('age','0'),
   cookie:r=>r.rawHeaders.push('Set-Cookie',''), prerender:r=>r.rawHeaders.push('x-nextjs-prerender','1'),
   location:r=>r.rawHeaders.push('Location','/')
 }))test(key+' refuses '+label,()=>{const a=run(),r=response(a);edit(r);assert.throws(()=>a.check(r))});
 function omissions(o,p=[]){
   for(const [k,v] of Object.entries(o)){
     const path=[...p,k];
     test(key+' missing '+path.join('.'),()=>{
       const copy=structuredClone({facts,review});
       delete path.slice(0,-1).reduce((x,y)=>x[y],copy)[k];
       assert.throws(()=>beginComparison(key,main,copy.facts,copy.review));
     });
     if(v && typeof v==='object')omissions(v,path);
   }
 }
 omissions({facts,review});
}

test('manual workflow has one proof command and no browser or demo inputs',()=>{
 const yaml=readFileSync(new URL('../../.github/workflows/agent-compare.yml',import.meta.url),'utf8');
 assert.deepEqual(yaml.match(/^\s*run:.*$/gm)?.map(s=>s.trim()),['run:', 'run: node proof.mjs']);
 assert.doesNotMatch(yaml,/secrets\.|DEMO_|playwright|pull_request_target|npm ci|run\.mjs/i);
 for(const guard of ['github.ref_protected','github.run_attempt == 1','github.workflow_sha == github.sha',
   'inputs.reviewed_main == github.sha','agent-compare-preview','persist-credentials: false',
   'AGENT_COMPARE_CRM_REVIEW','AGENT_COMPARE_KALKYL_REVIEW']) assert.ok(yaml.includes(guard));
});
