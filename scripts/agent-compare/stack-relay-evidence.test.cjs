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
  assert.match(source, /pins\[role\] = target;\n        progress\.seen\(role, 'TARGET_VALIDATED'\);\n        const outgoing = net\.createConnection/);
  assert.match(source, /outgoing\.once\('connect', \(\) => \{\n          progress\.seen\(role, 'SOCKET_CONNECTED'\);/);
  assert.match(source, /if \(value\?\.kind === relayEvidence\.KIND\) progress\.observe\(value\)/);
  assert.match(source, /if \(stage === 'CLI_START'\) relaySnapshot\(\)/);
  assert.match(source, /child\.send\(\{ kind: 'PERSIST', token: owner\.token \}\)/);
  assert.match(source, /child\.send\(\{ kind: 'STOP', token: owner\.token \}\)/);
  assert.match(source, /stdio: \['ignore', 'ignore', 'ignore', 'ipc'\]/);
  assert.match(source, /while \(!stopping && !incoming\.destroyed && Date\.now\(\) < limit\)/);
});
