/* eslint-disable @typescript-eslint/no-require-imports -- offline built-in test runner. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const p = require('./stack-relay-evidence.cjs');

test('both owned roles provide at most six fixed observations and no connection data', () => {
  const messages = [], collector = p.collector();
  const emitter = p.emitter(value => { messages.push(value); collector.observe(value); });
  for (const role of ['db', 'api']) {
    for (const phase of ['CONNECTION_SEEN', 'TARGET_VALIDATED', 'SOCKET_CONNECTED']) {
      emitter.seen(role, phase);
      emitter.seen(role, phase);
    }
  }
  assert.equal(messages.length, 6);
  assert.deepEqual(Object.keys(messages[0]).sort(), ['kind', 'phase', 'role']);
  const row = JSON.parse(collector.finish());
  assert.deepEqual(row.db, { connectionSeen: true, targetValidated: true, socketConnected: true });
  assert.deepEqual(row.gateway, row.db);
  assert.equal(row.protocol, 'FIXED_EVENTS_ONLY');
  assert.equal(row.completeness, 'NOT_ASSERTED');
  assert.equal(collector.finish(), null);
});

test('partial, dropped and late observations stay scoped; false never asserts service absence', () => {
  const collector = p.collector();
  const emitter = p.emitter(value => collector.observe(value));
  emitter.seen('db', 'CONNECTION_SEEN');
  emitter.seen('db', 'TARGET_VALIDATED');
  const row = JSON.parse(collector.finish());
  emitter.seen('db', 'SOCKET_CONNECTED');
  emitter.seen('api', 'CONNECTION_SEEN');
  assert.deepEqual(row.db, { connectionSeen: true, targetValidated: true, socketConnected: false });
  assert.deepEqual(row.gateway, { connectionSeen: false, targetValidated: false, socketConnected: false });
  assert.equal(row.completeness, 'NOT_ASSERTED');
  assert.equal(collector.finish(), null);
  const dropped = p.collector();
  const failedSend = p.emitter(() => { throw Error('PRIVATE_SEND_ERROR'); });
  assert.doesNotThrow(() => failedSend.seen('db', 'CONNECTION_SEEN'));
  assert.equal(JSON.parse(dropped.finish()).db.connectionSeen, false);
});

test('malformed, extra fields, surrogate values and out-of-order events never become progress', () => {
  const collector = p.collector();
  for (const value of [null, [], {},
    { kind: p.KIND, role: 'db', phase: 'SOCKET_CONNECTED' },
    { kind: p.KIND, role: 'db', phase: true },
    { kind: p.KIND, role: ['db'], phase: 'CONNECTION_SEEN' },
    { kind: p.KIND, role: 'foreign', phase: 'CONNECTION_SEEN' },
    { kind: p.KIND, role: 'db', phase: 'CONNECTION_SEEN', token: 'PRIVATE_TOKEN' },
    Object.assign(Object.create({ role: 'db' }), { kind: p.KIND, phase: 'CONNECTION_SEEN', unexpected: 1 })
  ]) collector.observe(value);
  const line = collector.finish(), row = JSON.parse(line);
  assert.equal(line.includes('PRIVATE_'), false);
  assert.equal(row.protocol, 'INVALID_EVENT_OBSERVED');
  assert.equal(Object.values(row.db).some(Boolean), false);
  const messages = [], emitter = p.emitter(value => messages.push(value));
  emitter.seen('db', 'SOCKET_CONNECTED');
  emitter.seen('PRIVATE_ROLE', 'CONNECTION_SEEN');
  emitter.seen('db', 'PRIVATE_PHASE');
  assert.equal(messages.length, 0);
});

test('wiring observes existing events only and preserves existing token/control and lifecycle paths', () => {
  const source = fs.readFileSync(path.join(__dirname, 'stack.cjs'), 'utf8');
  assert.match(source, /fs\.readFileSync\(path\.join\(__dirname, 'stack-relay-evidence\.cjs'\)\)/);
  assert.match(source, /progress\.seen\(role, 'CONNECTION_SEEN'\);\n      try/);
  assert.match(source, /pins\[role\] = target;\n        progress\.seen\(role, 'TARGET_VALIDATED'\);\n        firstDbOutcome\('TARGET_VALIDATED'\);\n        const outgoing = net\.createConnection/);
  assert.match(source, /outgoing\.once\('connect', \(\) => \{\n          progress\.seen\(role, 'SOCKET_CONNECTED'\);/);
  assert.match(source, /if \(value\?\.kind === relayEvidence\.KIND \|\| value\?\.kind === relayEvidence\.DB_KIND\) progress\.observe\(value\)/);
  assert.match(source, /if \(stage === 'CLI_START'\) relaySnapshot\(\)/);
  assert.match(source, /child\.send\(\{ kind: 'PERSIST', token: owner\.token \}\)/);
  assert.match(source, /child\.send\(\{ kind: 'STOP', token: owner\.token \}\)/);
  assert.match(source, /stdio: \['ignore', 'ignore', 'ignore', 'ipc'\]/);
  assert.match(source, /while \(!stopping && !incoming\.destroyed && Date\.now\(\) < limit\)/);
});


test('only the first DB connection can emit one closed nonsecret terminal category',()=>{
 const messages=[], c=p.collector(), e=p.emitter(v=>{messages.push(v);c.observe(v);});
 const first=e.beginDb(), second=e.beginDb();e.seen('db','CONNECTION_SEEN');
 second('CLIENT_CLOSED');first('PRIVATE_ERROR');first('LOOKUP_WINDOW_ENDED');first('STOPPING');
 assert.equal(messages.length,3);
 assert.deepEqual(messages[1],{kind:p.ENDPOINT_KIND,operation:'UNOBSERVED',classification:'UNOBSERVED',settlement:'UNOBSERVED',round:'UNOBSERVED'});
 assert.deepEqual(messages[2],{kind:p.DB_KIND,outcome:'LOOKUP_WINDOW_ENDED'});
 const row=JSON.parse(c.finish());assert.equal(row.firstDbPreconnect,'LOOKUP_WINDOW_ENDED');
 assert.equal(row.completeness,'NOT_ASSERTED');assert.equal(row.db.targetValidated,false);
});
test('all enumerated outcomes are bounded; dropped or late delivery is unobserved, never absence',()=>{
 for(const outcome of p.outcomes){const c=p.collector(),e=p.emitter(v=>c.observe(v)),finish=e.beginDb();
  e.seen('db','CONNECTION_SEEN');if(outcome==='TARGET_VALIDATED')e.seen('db','TARGET_VALIDATED');
  finish(outcome);assert.equal(JSON.parse(c.finish()).firstDbPreconnect,outcome);}
 const c=p.collector(),e=p.emitter(()=>{throw Error('PRIVATE_ERROR');});
 assert.doesNotThrow(()=>e.beginDb()('UNCLASSIFIED'));assert.equal(JSON.parse(c.finish()).firstDbPreconnect,'UNOBSERVED');
 c.observe({kind:p.DB_KIND,outcome:'STOPPING'});assert.equal(c.finish(),null);
});
test('malformed, extra fields, duplicate and out-of-order outcome never gain diagnostic certainty',()=>{
 for(const message of [{kind:p.DB_KIND,outcome:'PRIVATE_ERROR'},{kind:p.DB_KIND,outcome:'STOPPING',address:'PRIVATE_ADDRESS'},{kind:p.DB_KIND,outcome:'TARGET_VALIDATED'}]){
  const c=p.collector();c.observe(message);const row=JSON.parse(c.finish());
  assert.equal(row.protocol,'INVALID_EVENT_OBSERVED');assert.equal(row.firstDbPreconnect,'UNOBSERVED');}
 const c=p.collector();c.observe({kind:p.KIND,role:'db',phase:'CONNECTION_SEEN'});
 c.observe({kind:p.DB_KIND,outcome:'CLIENT_CLOSED'});c.observe({kind:p.DB_KIND,outcome:'STOPPING'});
 const row=JSON.parse(c.finish());assert.equal(row.protocol,'INVALID_EVENT_OBSERVED');assert.equal(row.firstDbPreconnect,'CLIENT_CLOSED');
});

test('actual failure-only expression classifies state without changing the existing guard',()=>{
 const source=fs.readFileSync(path.join(__dirname,'stack.cjs'),'utf8');
 const expression=/catch \{\n        firstDbOutcome\(([\s\S]*?)\);\n        incoming.destroy/.exec(source)[1];
 const classify=new Function('fatalPreconnect','stopping','incoming','Date','performance','end','monoEnd','lookupLimit','return ('+expression+');');
 const run=(fatal=null,stop=false,closed=false,wall=5,mono=5,limit=9)=>classify(fatal,stop,{destroyed:closed},{now:()=>wall},{now:()=>mono},10,10,limit);
 assert.equal(run('IDENTITY_REFUSED',true),'IDENTITY_REFUSED');
 assert.equal(run('UNEXPECTED_PUBLISHING',true),'UNEXPECTED_PUBLISHING');
 assert.equal(run(null,true),'STOPPING');assert.equal(run(null,false,true),'CLIENT_CLOSED');
 assert.equal(run(null,false,false,10),'OWNER_WINDOW_ENDED');
 assert.equal(run(null,false,false,5,10),'OWNER_WINDOW_ENDED');
 assert.equal(run(null,false,false,9),'LOOKUP_WINDOW_ENDED');
 assert.equal(run(),'UNCLASSIFIED');assert.equal(run(null,false,false,5,5,null),'UNCLASSIFIED');
 assert.match(source,/const limit = Math.min\(Date.now\(\) \+ 10000, end\);/);
 assert.match(source,/need\(target && !stopping && !incoming.destroyed && Date.now\(\) < end && performance.now\(\) < monoEnd\)/);
});
