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
