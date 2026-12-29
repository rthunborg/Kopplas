/* eslint-disable @typescript-eslint/no-require-imports -- offline built-in contracts. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const registry=require('./scenarios.cjs'),admit=require('./admit.cjs');
const crypto=require('node:crypto');
const oldRecipes={crm:'4794e0f0b0356f9dfcf305639a220041c7728e71631f1194a3e9cbe690af3114',kalkyl:'cf2a43099c30074ee0f1c92236521a32ad4dd7c86f5ac8d65384b72f78fccacc',notifications:'4672536c6aad1cff7f200b3f6c12fa323969e00d4468e96589a347d848028c5b','work-hours':'95a0559fa68d0e759a3af4af566403e46148ba95b067b83df2754f5371242d55'};
const source=fs.readFileSync(path.join(__dirname,'registered-app.cjs'),'utf8');
const fragment=source.slice(source.indexOf('function offerRequestAllowed('),source.indexOf("const fs = require('node:fs')"));
const policy=vm.runInNewContext(fragment+';offerRequestAllowed',{URL});
const id='413c1994-11c1-4996-a962-716ead8a1111';
test('existing recipe identities and envelope contracts remain exact',()=>{
 for(const [name,digest] of Object.entries(oldRecipes))assert.equal(registry.receipt(name).recipeDigest,digest);
 assert.equal(crypto.createHash('sha256').update(JSON.stringify(registry.observations())).digest('hex'),'d7ec59ed7d37faec4e089de2f4f2d4934bb27ed05d0a4ad64846ee72cd2d64e5');
});
test('only registered fixed offers routes, UUID and actual honest reference',()=>{
 assert.equal(registry.route('offers',{}),'/quotes');
 assert.equal(registry.route('offer-follow-up',{followUpQuote:{id}}),'/quotes/'+id);
 assert.throws(()=>registry.route('offer-follow-up',{followUpQuote:{id:'../elsewhere'}}));
 assert.throws(()=>registry.get('offerter-url'));
 for(const name of ['offers','offer-follow-up']){
  const receipt=registry.receipt(name);
  assert.equal(receipt.exactReference,'absent');assert.equal(receipt.referenceCoverage,'nearest-offer-controls');
  assert.match(receipt.referenceReason,/NO EXACT/);
  assert.ok(registry.targets[name].fields.every(x=>!x.includes('Pending')&&!x.includes('Success')&&!x.includes('Error')));
 }
 assert.match(registry.targets['offer-follow-up'].coverage,/No submit attempted/);
});
test('same-repository exact head admission extends through registry without workflow changes',()=>{
 for(const [target,pr,head] of [['offers',248,'c689d779927baae80f65fd6269ce8bffd7a67ef3'],['offer-follow-up',249,'87a5b0ea9a16b05fd97f6f3d087d0f14eea1c6ca']]){
  const main='840539621ceb0f8f55d5ebebde2ae1bb9f1c38b8',repo={full_name:'rthunborg/Kopplas'};
  admit({TARGET:target,PR:String(pr),CANDIDATE:head,GITHUB_SHA:main,REVIEWED_MAIN:main},endpoint=>endpoint==='git/ref/heads/main'?{object:{sha:main}}:{number:pr,state:'open',base:{ref:'main',repo},head:{sha:head,repo}});
 }
 const here=path.resolve(__dirname,'../../.github/workflows/agent-compare.yml');
 assert.match(fs.readFileSync(here,'utf8'),/target:\n        type: string/);
});
test('POST prevention stays absolute after login, with no pending exception',()=>{
 assert.equal(policy('http://127.0.0.1:3000/quotes','GET',true),true);
 assert.equal(policy('http://127.0.0.1:54321/auth/v1/token','POST',false),true);
 for(const method of ['POST','PUT','PATCH','DELETE','OPTIONS'])assert.equal(policy('http://127.0.0.1:3000/quotes/'+id,method,true),false);
 for(const url of ['https://example.invalid','http://user:password@127.0.0.1:3000','http://127.0.0.1:3100','http://localhost:3000','not a URL'])assert.equal(policy(url,'GET',true),false);
 const capture=source.slice(source.indexOf('async function captureOffers('),source.indexOf('module.exports = async function captureRegistered'));
 assert.doesNotMatch(capture,/route\.fulfill|route\.fetch|requestSubmit|\.submit\(|plan-follow-up-confirm'\)\.(?:click|press|tap)/);
 assert.match(capture,/context\.routeWebSocket/);assert.match(capture,/finally\{if\(context\)await context\.close\(\);\}/);
});
test('canonical Offerter branch is actual pinned nearest controls, with no fallback or tax parity',()=>{
 const design=fs.readFileSync(path.join(__dirname,'design.cjs'),'utf8');
 assert.match(design,/recipe\.reference === 'nearest-offer-controls'/);
 assert.match(design,/name:'Offert',exact:true/);assert.match(design,/Offertinställningar/);
 assert.match(design,/else throw Error\('Unsupported canonical recipe'\)/);
 assert.equal(registry.DESIGN,'0ae91050880d2adefa921f09eced6d0fc0e23733');assert.equal(registry.TREE,'2b4f52d6917578682f625ee37ea733b2d5a78744');
});
