/* eslint-disable @typescript-eslint/no-require-imports -- offline built-in test runner. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { createRequire } = require('node:module');
const { begin } = require('./stack-cli-evidence.cjs');

test('only fixed observations survive; raw strings, payloads and native IDs cannot be emitted', () => {
  const raw = 'PRIVATE_RAW_TEXT_WITH_ENDPOINT_AND_TOKEN';
  const observed = begin('START', () => 0);
  observed.error(raw);
  observed.closed(raw, raw);
  observed.group(raw);
  observed.data(raw);
  observed.pipeClosed(raw);
  const line = observed.finish('NONZERO_EXIT');
  assert.equal(line.includes(raw), false);
  assert.deepEqual(JSON.parse(line), {
    kind: 'AGENT_COMPARE_CLI_OUTCOME_V1', operation: 'START',
    spawned: false, timer: false, childError: 'OTHER', stdoutSeen: false,
    stderrSeen: false, stdoutClosed: false, stderrClosed: false,
    childClosed: true, exit: 'UNKNOWN', signal: 'OTHER', group: 'UNKNOWN',
    reason: 'NONZERO_EXIT', duration: 'UNDER_2S'
  });
  assert.equal(observed.finish('PASSED'), null);
  assert.throws(() => begin(raw));
  assert.throws(() => begin('START').finish(raw));
});

test('native null, integer surrogates, signals, error codes and elapsed uncertainty are explicit', () => {
  let time = 0;
  const observed = begin('STOP', () => time);
  observed.closed(null, 'SIGKILL');
  observed.error('EACCES');
  observed.group(true);
  time = NaN;
  const row = JSON.parse(observed.finish('NO_EXIT_CODE'));
  assert.equal(row.exit, 'NO_CODE');
  assert.equal(row.signal, 'SIGKILL');
  assert.equal(row.childError, 'EACCES');
  assert.equal(row.duration, 'UNKNOWN');
  const boolean = begin('START', () => 0);
  boolean.closed(false, null);
  boolean.group(1);
  const refused = JSON.parse(boolean.finish('GROUP_UNKNOWN'));
  assert.equal(refused.exit, 'UNKNOWN');
  assert.equal(refused.group, 'UNKNOWN');
});

// Evaluate the actual private CLI function with inert event emitters only. No
// child is created and no process, tool, Docker, endpoint or credential is read.
async function exercise(options = {}) {
  const lines = [];
  const child = new EventEmitter();
  child.pid = options.noPid ? undefined : 123;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  let fireTimer;
  const source = fs.readFileSync(path.join(__dirname, 'stack.cjs'), 'utf8');
  const actualRequire = createRequire(path.join(__dirname, 'stack.cjs'));
  const mod = { exports: {} };
  const context = {
    require(name) {
      if (name === 'node:child_process') return { spawn() {
        if (options.throwSpawn) throw Object.assign(Error('PRIVATE_THROW_TEXT'), { code: 'EAGAIN' });
        queueMicrotask(() => {
          if (!options.noPid) child.emit('spawn');
          if (options.timer) fireTimer();
          if (options.error) child.emit('error', { code: options.error, message: 'PRIVATE_ERROR_TEXT' });
          child.stdout.emit('data', Buffer.from('PRIVATE_STDOUT_TEXT'));
          child.stderr.emit('data', Buffer.from('PRIVATE_STDERR_TEXT'));
          child.stdout.emit('close');
          child.stderr.emit('close');
          child.emit('close', options.code === undefined ? 0 : options.code, options.signal || null);
        });
        return child;
      } };
      return actualRequire(name);
    },
    module: mod, exports: mod.exports, __filename: path.join(__dirname, 'stack.cjs'),
    __dirname, process, Buffer, performance: { now: () => 0 },
    console: { log: line => lines.push(line) },
    setTimeout(fn) { fireTimer = fn; return 1; }, clearTimeout() {},
    groupResult: options.group === undefined ? true : options.group,
    groupThrows: options.groupThrows === true,
    pinFails: options.pinFails === true
  };
  vm.runInNewContext(source + `
    verifyTools = () => { if (pinFails) throw Error('PRIVATE_PIN_ERROR'); };
    closeGroup = async () => { if (groupThrows) throw Error('PRIVATE_GROUP_ERROR'); return groupResult; };
    module.exports.inertCli = cli;
  `, context, { timeout: 1000 });
  let success = false, category;
  try {
    await mod.exports.inertCli({ tools: {}, cwd: '/inert', root: '/inert', temp: '/inert' }, [], 600000, 'START');
    success = true;
  }
  catch (error) { category = error.category; }
  assert.equal(lines.length, 1);
  assert.equal(lines[0].includes('PRIVATE_'), false);
  return { success, category, row: JSON.parse(lines[0]) };
}

test('actual CLI successful close records settled pipes/group without replacing acceptance', async () => {
  const { success, row } = await exercise();
  assert.equal(success, true);
  assert.equal(row.reason, 'PASSED');
  assert.equal(row.exit, 'ZERO');
  assert.equal(row.spawned, true);
  assert.equal(row.childClosed && row.stdoutClosed && row.stderrClosed, true);
  assert.equal(row.stdoutSeen && row.stderrSeen, true);
  assert.equal(row.group, 'CLOSED');
});

test('actual CLI one/nonzero and signal-only exits remain rejected and distinguishable', async () => {
  for (const [options, exit, reason] of [
    [{ code: 1 }, 'ONE', 'NONZERO_EXIT'],
    [{ code: 137 }, 'OTHER_NONZERO', 'NONZERO_EXIT'],
    [{ code: null, signal: 'SIGTERM' }, 'NO_CODE', 'NO_EXIT_CODE']
  ]) {
    const result = await exercise(options);
    assert.equal(result.success, false);
    assert.equal(result.category, 'FAILED');
    assert.equal(result.row.exit, exit);
    assert.equal(result.row.reason, reason);
  }
});

test('actual deadline, child error and spawn failure do not become accepted results', async () => {
  const timed = await exercise({ timer: true });
  assert.equal(timed.success, false);
  assert.equal(timed.category, 'DEADLINE');
  assert.equal(timed.row.reason, 'DEADLINE');
  assert.equal(timed.row.timer, true);
  const error = await exercise({ error: 'EACCES' });
  assert.equal(error.success, false);
  assert.equal(error.category, 'DEADLINE'); // Preserve historical coarse category.
  assert.equal(error.row.timer, false);
  assert.equal(error.row.reason, 'CHILD_ERROR');
  const spawn = await exercise({ noPid: true, error: 'ENOENT' });
  assert.equal(spawn.success, false);
  assert.equal(spawn.row.reason, 'SPAWN_ERROR');
  assert.equal(spawn.row.spawned, false);
  assert.equal(spawn.row.group, 'NOT_OBSERVED');
  const thrown = await exercise({ throwSpawn: true });
  assert.equal(thrown.success, false);
  assert.equal(thrown.row.reason, 'SPAWN_THROW');
});

test('actual strict group refusal/unknown and pre-spawn tool refusal stay fail closed', async () => {
  for (const options of [{ group: false }, { groupThrows: true }, { pinFails: true }]) {
    const result = await exercise(options);
    assert.equal(result.success, false);
    assert.equal(result.row.reason, options.pinFails ? 'TOOL_PIN_REFUSED' :
      options.groupThrows ? 'GROUP_UNKNOWN' : 'GROUP_NOT_CLOSED');
  }
});

test('source pin binds the diagnostic, fixed invocation and 600s/90s limits stay unchanged', () => {
  const source = fs.readFileSync(path.join(__dirname, 'stack.cjs'), 'utf8');
  assert.match(source, /fs\.readFileSync\(path\.join\(__dirname, 'stack-cli-evidence\.cjs'\)\)/);
  assert.match(source, /\['start', '--network-id', owner\.network, '--exclude', 'logflare,vector'\], 600000, 'START'/);
  assert.match(source, /\['stop', '--no-backup', '--network-id', owner\.network\], 90000, 'STOP'/);
  assert.match(source, /detached: true, stdio: \['ignore', 'pipe', 'pipe'\], shell: false/);
  assert.match(source, /need\(groupClosed\)/);
  assert.match(source, /if \(failed \|\| code !== 0\)/);
});
