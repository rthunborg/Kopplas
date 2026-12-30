/* eslint-disable @typescript-eslint/no-require-imports -- inert diagnostic contracts only. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const p=require('./stack-relay-evidence.cjs');
const file=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replaceAll('\r\n','\n');
function begin(){
 const messages=[],c=p.collector(),e=p.emitter(v=>{messages.push(v);c.observe(v);});
 const finish=e.beginDb();e.seen('db','CONNECTION_SEEN');
 return {messages,c,e,finish};
}
test('one first-DB summary records actual first rejection and pending siblings without raw data',()=>{
 const x=begin(),r=x.finish.endpointRound();
 const error=Object.assign(Error('PRIVATE_URL_TOKEN_ERROR'),{fixedDiagnostic:'COMMAND_DEADLINE'});
 r.failure('IMAGE_METADATA',error);r.settled();
 r.failure('NETWORK_METADATA',new SyntaxError('PRIVATE_JSON'));
 x.finish('LOOKUP_WINDOW_ENDED');r.settled();r.settled();
 const raw=x.c.finish(),row=JSON.parse(raw);
 assert.deepEqual(row.firstDbEndpoint,{operation:'IMAGE_METADATA',classification:'COMMAND_DEADLINE',settlement:'METADATA_PENDING',round:'FIRST'});
 assert.equal(row.firstDbPreconnect,'LOOKUP_WINDOW_ENDED');assert.equal(row.completeness,'NOT_ASSERTED');
 assert.equal(x.messages.length,3);assert.equal(raw.includes('PRIVATE_'),false);
 x.finish('STOPPING');x.e.beginDb().endpointRound();assert.equal(x.messages.length,3);
});
test('latest round owns its settlement; older asynchronous siblings cannot complete it',()=>{
 const x=begin(),old=x.finish.endpointRound();old.failure('IMAGE_METADATA',Error('unknown'));old.settled();
 const current=x.finish.endpointRound();old.settled();old.settled();
 current.failure('CONTAINER_METADATA',new SyntaxError('PRIVATE_JSON'));current.settled();
 x.finish('CLIENT_CLOSED');
 assert.deepEqual(JSON.parse(x.c.finish()).firstDbEndpoint,{operation:'CONTAINER_METADATA',classification:'JSON_INVALID',settlement:'METADATA_PENDING',round:'LATER'});
});
test('complete successful round and synchronous target refusal retain separate truthful evidence',()=>{
 for(const [outcome,error,classification] of [
  ['TARGET_VALIDATED',null,'UNOBSERVED'],
  ['IDENTITY_REFUSED',Error('FIXED_STACK_IDENTITY_REFUSED'),'IDENTITY_REFUSED'],
  ['UNEXPECTED_PUBLISHING',Error('FIXED_UNEXPECTED_PUBLISHING'),'UNEXPECTED_PUBLISHING']]){
  const x=begin(),r=x.finish.endpointRound();r.settled();r.settled();r.settled();
  if(error)r.failure('TARGET_VALIDATION',error);else x.e.seen('db','TARGET_VALIDATED');
  x.finish(outcome);const row=JSON.parse(x.c.finish());
  assert.deepEqual(row.firstDbEndpoint,{operation:error?'TARGET_VALIDATION':'UNOBSERVED',classification,settlement:'ALL_METADATA_SETTLED',round:'FIRST'});
 }
});
test('fixed command classes, parse and policy classes never copy arbitrary errors or infer absence',()=>{
 for(const classification of ['COMMAND_NONZERO','COMMAND_DEADLINE','COMMAND_OUTPUT_CAP'])
  assert.equal(p.failureClass({fixedDiagnostic:classification,message:'PRIVATE_ERROR'}),classification);
 for(const error of [null,{},Error('not found'),{fixedDiagnostic:'PRIVATE_RAW'}, {get fixedDiagnostic(){throw Error('PRIVATE_GETTER');}}])
  assert.equal(p.failureClass(error),'UNOBSERVED');
 assert.equal(p.failureClass(new SyntaxError('PRIVATE_PARSE')),'JSON_INVALID');
});
test('malformed, extra, duplicate, early and late summaries cannot gain certainty or leak output',()=>{
 const valid={kind:p.ENDPOINT_KIND,operation:'IMAGE_METADATA',classification:'COMMAND_NONZERO',settlement:'METADATA_PENDING',round:'FIRST'};
 for(const delta of [{operation:'PRIVATE_ID'},{classification:'PRIVATE_ERROR'},{round:4},{settlement:true},{url:'PRIVATE_URL'}, {operation:'UNOBSERVED'}]){
  const x=begin();x.c.observe({...valid,...delta});const raw=x.c.finish(),row=JSON.parse(raw);
  assert.equal(row.protocol,'INVALID_EVENT_OBSERVED');assert.equal(row.firstDbEndpoint.operation,'UNOBSERVED');assert.equal(raw.includes('PRIVATE_'),false);
 }
 const c=p.collector();c.observe(valid);assert.equal(JSON.parse(c.finish()).protocol,'INVALID_EVENT_OBSERVED');
 const x=begin();x.c.observe(valid);x.c.observe(valid);assert.equal(JSON.parse(x.c.finish()).protocol,'INVALID_EVENT_OBSERVED');
 const dropped=begin();const raw=dropped.c.finish();dropped.finish('STOPPING');
 assert.equal(JSON.parse(raw).firstDbEndpoint.round,'UNOBSERVED');assert.equal(dropped.c.finish(),null);
 const lost=p.emitter(()=>{throw Error('PRIVATE_DELIVERY');});assert.doesNotThrow(()=>lost.beginDb()('STOPPING'));
});
test('bounded repeated activity emits only the existing six progress events plus two first-DB messages',()=>{
 const x=begin();for(let i=0;i<1000;i++){
  const r=x.finish.endpointRound();r.failure('NETWORK_METADATA',Error('PRIVATE_RAW'));r.settled();
 }
 x.finish('LOOKUP_WINDOW_ENDED');
 for(const role of ['db','api'])for(const phase of ['CONNECTION_SEEN','TARGET_VALIDATED','SOCKET_CONNECTED'])x.e.seen(role,phase);
 const raw=x.c.finish();assert.ok(x.messages.length<=8);assert.ok(Buffer.byteLength(raw)<1024);assert.equal(raw.includes('PRIVATE_'),false);
});
test('document-only fixed next-check values pass through the actual existing phase report without payload',()=>{
 const phase=file('phase.cjs');const writes=[],logs=[];let saved;
 const fakeFs={writeFileSync(_p,value){saved=value;writes.push(value);},existsSync(){return saved!==undefined;},readFileSync(){return saved;}};
 const sandbox={require:n=>n==='node:fs'?fakeFs:n==='node:path'?path:assert.fail('unexpected import'),module:{exports:{}},process:{env:{RUNNER_TEMP:'inert'},argv:[]},console:{log:(...x)=>logs.push(x.join(' '))}};
 const invoke=()=>vm.runInNewContext('(function(){'+phase+'\n})()',sandbox);
 sandbox.require.main={};invoke();const mark=sandbox.module.exports;
 const values=[...phase.matchAll(/'document-(desktop|mobile)-([^']+)'/g)].map(x=>x[0].slice(1,-1));
 assert.equal(values.length,66);assert.equal(new Set(values).size,66);
 for(const value of values){mark(value);sandbox.process.argv=['node','phase','report'];sandbox.require.main=sandbox.module;invoke();assert.equal(logs.at(-1),'Last phase entered: '+value);}
 for(const value of ['document-PRIVATE_URL','document-tablet-heading','document-desktop-raw-error',{},null])assert.throws(()=>mark(value));
 saved='PRIVATE_URL_SECRET';invoke();assert.equal(logs.at(-1),'Last phase entered: unavailable');
 assert.equal(JSON.stringify(logs).includes('PRIVATE_'),false);assert.equal(writes.length,66);
});
test('source wiring keeps requests, lookup/owner bounds, target guard and eligible hosted sinks',()=>{
 const stack=file('stack.cjs'),app=file('registered-app.cjs');
 assert.ok(stack.includes('Promise.all([inspected(owner, policy.ROUTES[role].name.slice(1), observation), image(owner, role, observation), network(owner, observation)])'));
 for(const literal of ['Math.min(Date.now() + 10000, end)','incoming.setTimeout(15000','await pause(100)','performance.now() < monoEnd','policy.sameTarget(pins[role], target)',"if (value?.kind === relayEvidence.ENDPOINT_KIND) progress.observe(value)","const line = progress.finish();","if (line !== null) console.log(line);"])assert.ok(stack.includes(literal),literal);
 const scope=app.slice(app.indexOf('async function captureDocumentHours'),app.indexOf("mark('schedule-local-draft')"));
 assert.ok(scope.includes("if(documentRead)documentStep(documentCapture+'-image')"));
 for(const literal of ["documentStep('heading')","documentStep('owner-option')","documentStep('retry-get')","documentStep('retry-ui-disabled')","headers.rsc==='1'&&!headers['next-router-prefetch']","await retry.focus();await page.keyboard.press('Enter')","response.ok()||await response.finished()"])
  assert.ok(scope.includes(literal),literal);
 assert.doesNotMatch(scope,/setInputFiles|route\.fulfill|route\.fetch|requestSubmit|file-index-upload-submit'\)\.click/);
});
