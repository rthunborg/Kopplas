/* eslint-disable @typescript-eslint/no-require-imports -- pure fixed gateway event tests. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const p=require('./stack-relay-evidence.cjs');
const unknown={outcome:'UNOBSERVED',operation:'UNOBSERVED',classification:'UNOBSERVED',settlement:'UNOBSERVED',round:'UNOBSERVED'};
function begin(sendFilter=()=>true){
 const c=p.collector(),messages=[],e=p.emitter(value=>{messages.push(value);if(sendFilter(value))c.observe(value);});
 const finish=e.beginGateway();e.seen('api','CONNECTION_SEEN');
 return {c,messages,e,finish,snapshot:()=>JSON.parse(c.finish())};
}
test('one first accepted api connection emits one closed terminal summary, not a stream',()=>{
 const x=begin(),r=x.finish.endpointRound();r.failure('IMAGE_METADATA',{fixedDiagnostic:'COMMAND_NONZERO',message:'SYNTHETIC_UNTRUSTED_PAYLOAD'});r.settled();
 x.finish('LOOKUP_WINDOW_ENDED');x.finish('STOPPING');const second=x.e.beginGateway();second('CLIENT_CLOSED');assert.equal(second.endpointRound(),undefined);
 const row=x.snapshot();assert.equal(x.messages.length,2);
 assert.deepEqual(row.firstGatewayPreconnect,{outcome:'LOOKUP_WINDOW_ENDED',operation:'IMAGE_METADATA',classification:'COMMAND_NONZERO',settlement:'METADATA_PENDING',round:'FIRST'});
 assert.equal(row.protocol,'FIXED_EVENTS_ONLY');assert.equal(row.completeness,'NOT_ASSERTED');assert.equal(JSON.stringify(row).includes('SYNTHETIC_'),false);
});
test('last attempted round retains first failure and true settlement, not older sibling completion',()=>{
 const x=begin(),old=x.finish.endpointRound();old.failure('IMAGE_METADATA',{fixedDiagnostic:'COMMAND_NONZERO'});old.settled();
 const current=x.finish.endpointRound();old.settled();old.settled();current.failure('NETWORK_METADATA',new SyntaxError('SYNTHETIC_PARSE'));current.settled();current.failure('CONTAINER_METADATA',{fixedDiagnostic:'COMMAND_DEADLINE'});
 x.finish('CLIENT_CLOSED');current.settled();current.settled();
 assert.deepEqual(x.snapshot().firstGatewayPreconnect,{outcome:'CLIENT_CLOSED',operation:'NETWORK_METADATA',classification:'JSON_INVALID',settlement:'METADATA_PENDING',round:'LATER'});
});
test('successful full authority precedes the success outcome, not outgoing connect or HTTP success',()=>{
 const x=begin(),r=x.finish.endpointRound();r.settled();r.settled();r.settled();x.e.seen('api','TARGET_VALIDATED');x.finish('TARGET_VALIDATED');
 const row=x.snapshot();assert.equal(row.firstGatewayPreconnect.outcome,'TARGET_VALIDATED');assert.equal(row.firstGatewayPreconnect.settlement,'ALL_METADATA_SETTLED');assert.equal(row.gateway.socketConnected,false);assert.equal(row.protocol,'FIXED_EVENTS_ONLY');
});
test('all fixed terminal outcomes retain unknown for no metadata, with typed policy refusal when observed',()=>{
 for(const outcome of p.outcomes){const x=begin();if(outcome==='TARGET_VALIDATED'){const r=x.finish.endpointRound();r.settled();r.settled();r.settled();x.e.seen('api','TARGET_VALIDATED');}x.finish(outcome);assert.equal(x.snapshot().firstGatewayPreconnect.outcome,outcome);}
 for(const classification of ['IDENTITY_REFUSED','UNEXPECTED_PUBLISHING']){
  const x=begin(),r=x.finish.endpointRound();r.settled();r.settled();r.settled();r.failure('TARGET_VALIDATION',{message:'FIXED_'+(classification==='IDENTITY_REFUSED'?'STACK_IDENTITY_REFUSED':'UNEXPECTED_PUBLISHING')});x.finish(classification);assert.equal(x.snapshot().firstGatewayPreconnect.classification,classification);
 }
});
test('missing, failed send, snapshot-before-terminal and late delivery remain unobserved, never absence',()=>{
 const dropped=begin(v=>v.kind!==p.GATEWAY_KIND);dropped.finish('STOPPING');assert.deepEqual(dropped.snapshot().firstGatewayPreconnect,unknown);
 const late=begin();const row=late.snapshot();late.finish('STOPPING');assert.deepEqual(row.firstGatewayPreconnect,unknown);assert.equal(late.c.finish(),null);
 const silent=p.emitter(()=>{throw Error('SYNTHETIC_SEND');});assert.doesNotThrow(()=>silent.beginGateway()('STOPPING'));
});
test('malformed, early and impossible summary fields remain invalid without copying raw data',()=>{
 const good={kind:p.GATEWAY_KIND,outcome:'LOOKUP_WINDOW_ENDED',operation:'IMAGE_METADATA',classification:'COMMAND_NONZERO',settlement:'ALL_METADATA_SETTLED',round:'FIRST'};
 for(const delta of [{outcome:'SYNTHETIC_RAW'},{outcome:true},{operation:'SYNTHETIC_RAW'},{classification:4},{round:[]},{settlement:'CLOSED'},{raw:'SYNTHETIC_RAW'},{round:'UNOBSERVED'},{operation:'UNOBSERVED'},{settlement:'UNOBSERVED'},{classification:'IDENTITY_REFUSED'},{classification:'UNEXPECTED_PUBLISHING'},{operation:'TARGET_VALIDATION',classification:'COMMAND_NONZERO'},{operation:'TARGET_VALIDATION',classification:'IDENTITY_REFUSED',settlement:'METADATA_PENDING'},{outcome:'TARGET_VALIDATED'}]){
  const x=begin();x.c.observe({...good,...delta});const row=x.snapshot();assert.equal(row.protocol,'INVALID_EVENT_OBSERVED');assert.deepEqual(row.firstGatewayPreconnect,unknown);assert.equal(JSON.stringify(row).includes('SYNTHETIC_'),false);
 }
 const c=p.collector();c.observe(good);assert.equal(JSON.parse(c.finish()).protocol,'INVALID_EVENT_OBSERVED');
 const x=begin();x.c.observe({...good,operation:'UNOBSERVED',classification:'UNOBSERVED',settlement:'ALL_METADATA_SETTLED',outcome:'TARGET_VALIDATED'});assert.equal(x.snapshot().protocol,'INVALID_EVENT_OBSERVED');
});
test('duplicate summary preserves original observed result but flags invalid protocol',()=>{
 const x=begin();x.finish('CLIENT_CLOSED');x.c.observe({kind:p.GATEWAY_KIND,outcome:'STOPPING',operation:'UNOBSERVED',classification:'UNOBSERVED',settlement:'UNOBSERVED',round:'UNOBSERVED'});
 const row=x.snapshot();assert.equal(row.firstGatewayPreconnect.outcome,'CLIENT_CLOSED');assert.equal(row.protocol,'INVALID_EVENT_OBSERVED');
});
test('later gateway target/connect progress does not overwrite failed first connection',()=>{
 const x=begin(),r=x.finish.endpointRound();r.failure('CONTAINER_METADATA',{fixedDiagnostic:'COMMAND_DEADLINE'});r.settled();x.finish('LOOKUP_WINDOW_ENDED');x.e.seen('api','TARGET_VALIDATED');x.e.seen('api','SOCKET_CONNECTED');
 const row=x.snapshot();assert.equal(row.firstGatewayPreconnect.outcome,'LOOKUP_WINDOW_ENDED');assert.equal(row.gateway.socketConnected,true);assert.equal(row.protocol,'FIXED_EVENTS_ONLY');
});
test('bounded observation activity has at most nine IPC events and no raw payload',()=>{
 const x=begin();for(let i=0;i<1000;i++){const r=x.finish.endpointRound();r.failure('IMAGE_METADATA',{message:'SYNTHETIC_RAW'});r.settled();}x.finish('LOOKUP_WINDOW_ENDED');
 const db=x.e.beginDb();x.e.seen('db','CONNECTION_SEEN');db('CLIENT_CLOSED');
 for(const role of ['api','db'])for(const phase of ['CONNECTION_SEEN','TARGET_VALIDATED','SOCKET_CONNECTED'])x.e.seen(role,phase);
 const raw=x.c.finish();assert.ok(x.messages.length<=9);assert.ok(Buffer.byteLength(raw)<1536);assert.equal(raw.includes('SYNTHETIC_'),false);
});
test('actual api wiring reuses one existing path without altering bounds, stops, registry or source aggregate',()=>{
 const s=fs.readFileSync(path.join(__dirname,'stack.cjs'),'utf8').replaceAll('\r\n','\n');
 for(const text of ["const firstDbOutcome = role === 'db' ? progress.beginDb() : progress.beginGateway();","target = await endpoint(owner, role, firstDbOutcome.endpointRound?.());","if (value?.kind === relayEvidence.GATEWAY_KIND) progress.observe(value);","const limit = Math.min(Date.now() + 10000, end);",'incoming.setTimeout(15000','await pause(100)','performance.now() < monoEnd',"SUPABASE_INTERNAL_IMAGE_REGISTRY: 'public.ecr.aws'","child.send({ kind: 'STOP', token: owner.token });","firstDbOutcome('TARGET_VALIDATED');"])
  assert.ok(s.includes(text),text);
});
