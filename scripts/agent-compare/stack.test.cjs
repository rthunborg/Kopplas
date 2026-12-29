/* eslint-disable @typescript-eslint/no-require-imports -- offline built-in test runner. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const p = require('./stack-policy.cjs');
const stack = require('./stack.cjs');
function fixture() {
  const owner = {
    network: 'a'.repeat(64), name: 'agent-compare-123', run: '123', token: 'b'.repeat(32), cwd: '/work/candidate'
  };
  const id = 'c'.repeat(64), endpoint = 'd'.repeat(64), digest = 'e'.repeat(64), imageId = 'sha256:' + 'f'.repeat(64);
  const network = {
    Id: owner.network, Name: owner.name, Driver: 'bridge', Scope: 'local', Internal: true, EnableIPv6: false, Labels: { 'kopplas.agent-compare.owner': '123', 'kopplas.agent-compare.token': owner.token }, Options: { 'com.docker.network.bridge.host_binding_ipv4': '127.0.0.1' }, IPAM: { Driver: 'default', Config: [{ Subnet: '172.18.0.0/16', Gateway: '172.18.0.1' }] }, Containers: { [id]: { Name: 'supabase_db_kopplas', IPv4Address: '172.18.0.2/16' } }
  };
  const image = { Id: imageId, RepoDigests: ['public.ecr.aws/supabase/postgres@sha256:' + digest] };
  const value = {
    Id: id, Name: '/supabase_db_kopplas', ConfigImage: p.ROUTES.db.image, Image: imageId, Running: true, Privileged: false, PidMode: '', IpcMode: 'private', Labels: { 'com.supabase.cli.project': 'kopplas', 'com.supabase.cli.workdir': owner.cwd }, Networks: { [owner.name]: { NetworkID: owner.network, EndpointID: endpoint, IPAddress: '172.18.0.2' } }, Ports: { '5432/tcp': null }, Mounts: []
  };
  return {
    owner, network, image, value
  };
}
const target = f => p.target(f.value, f.image, f.network, f.owner, 'db');
test('only exact DB/API routes; internal-only Docker publishing is accepted', () => {
  const f = fixture();
  assert.equal(target(f).port, 5432);
  assert.equal(p.ROUTES.api.targetPort, 8000);
  assert.equal(p.loopback('127.0.0.1', 54322, 'db'), true);
  assert.equal(p.loopback('0.0.0.0', 54322, 'db'), false);
  assert.equal(p.loopback('127.0.0.1', 54321, 'db'), false);
});
test('network scope, ownership and subnet violations refuse', () => {
  for (const change of [f => f.network.Internal = false, f => f.network.Driver = 'host', f => f.network.Labels['kopplas.agent-compare.token'] = 'wrong', f => f.network.IPAM.Config.push({ Subnet: '10.0.0.0/24', Gateway: '10.0.0.1' }), f => f.network.IPAM.Config[0].Subnet = '8.8.0.0/16', f => f.network.Options['com.docker.network.bridge.host_binding_ipv4'] = '0.0.0.0']) {
    const f = fixture();
    change(f);
    assert.throws(() => target(f));
  }
});
test('foreign project/workdir, image identity, registry and Docker socket refuse', () => {
  for (const change of [f => f.value.Labels['com.supabase.cli.project'] = 'other', f => f.value.Labels['com.supabase.cli.workdir'] = '/elsewhere', f => f.value.ConfigImage = 'ghcr.io/supabase/postgres:17.6.1.159', f => f.value.Image = 'sha256:' + '1'.repeat(64), f => f.image.RepoDigests = ['example.com/postgres@sha256:' + 'e'.repeat(64)], f => f.value.Mounts = [{ Source: '/var/run/docker.sock', Destination: '/socket' }], f => f.value.Networks.extra = {}, f => f.value.Privileged = true, f => f.value.PidMode = 'host', f => f.value.IpcMode = 'host']) {
    const f = fixture();
    change(f);
    assert.throws(() => target(f));
  }
});
test('gateway, loopback, public and address/membership disagreement refuse', () => {
  for (const address of ['172.18.0.1', '172.18.0.0', '172.18.255.255', '127.0.0.1', '169.254.169.254', '8.8.8.8']) {
    const f = fixture();
    f.value.Networks[f.owner.name].IPAddress = address;
    f.network.Containers[f.value.Id].IPv4Address = address + '/16';
    assert.throws(() => target(f));
  }
  const f = fixture();
  f.network.Containers[f.value.Id].IPv4Address = '172.18.0.3/16';
  assert.throws(() => target(f));
});
test('only actual loopback publishing or no active publishing is accepted', () => {
  for (const ports of [null, {}, { '5432/tcp': null }, { '5432/tcp': [] }, { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '54322' }, { HostIp: '::1', HostPort: '54322' }] }])
    assert.equal(p.publishing(ports), true);
  for (const ports of [[], { '5432/tcp': [{ HostIp: '', HostPort: '54322' }] }, { '5432/tcp': [{ HostIp: '0.0.0.0', HostPort: '54322' }] }, { '5432/tcp': [{ HostIp: '::', HostPort: '54322' }] }])
    assert.throws(() => p.publishing(ports));
});
test('target replacement or endpoint/image drift never retains the old identity', () => {
  const f = fixture(), a = target(f);
  assert.equal(p.sameTarget(a, { ...a }), true);
  for (const field of ['role', 'id', 'image', 'endpoint', 'address', 'port'])
    assert.equal(p.sameTarget(a, { ...a, [field]: 'changed' }), false);
});
test('fixed output cannot contain caller supplied fields or diagnostic raw strings', () => {
  assert.equal(JSON.parse(p.signal('CLI_START', 'FAILED')).category, 'FAILED');
  for (const pair of [['raw endpoint', 'FAILED'], ['CLI_START', 'raw failure']])
    assert.throws(() => p.signal(...pair));
});
test('CLI and sibling exact official byte pins are required inside trusted temp', () => {
  const value = {
    cli: '/runner/temp/setup/supabase', sidecar: '/runner/temp/setup/supabase-go', cliHash: p.CLI_HASH, sidecarHash: p.SIDECAR_HASH
  };
  assert.equal(p.tools(value, '/runner/temp'), value);
  for (const change of [{ cli: '/usr/bin/supabase' }, { cli: '/runner/temp/../else/supabase' }, { sidecar: '/runner/temp/other/supabase-go' }, { cliHash: '0'.repeat(64) }, { sidecarHash: '0'.repeat(64) }])
    assert.throws(() => p.tools({ ...value, ...change }, '/runner/temp'));
});
test('owned process group closure fails closed on unknown or persistent members', async () => {
  const signals = [];
  let exists = true;
  assert.equal(await stack.closeGroup(123, () => exists, (_pid, value) => {
    signals.push(value);
    exists = false;
  }, async () => {
  }), true);
  assert.deepEqual(signals, ['SIGTERM']);
  assert.equal(await stack.closeGroup(123, () => true, () => {
  }, async () => {
  }), false);
  await assert.rejects(() => stack.closeGroup(123, () => {
    throw Error('unknown');
  }, () => {
  }, async () => {
  }));
});
test('foreign network attachments or failed relay settlement with zero sockets still refuse', () => {
  const f = fixture(), expected = new Set([f.value.Id]);
  assert.equal(p.members(f.network, expected), true);
  f.network.Containers['0'.repeat(64)] = { Name: 'foreign' };
  assert.throws(() => p.members(f.network, expected));
  const owner = { token: 'fixed', source: 'fixed' }, receipt = {
    kind: 'OWNED_RELAY_CLOSED', token: 'fixed', source: 'fixed', servers: 0, sockets: 0, category: 'PASSED'
  };
  assert.equal(p.closed(receipt, owner), true);
  for (const change of [{ category: 'FAILED' }, { category: 'DEADLINE' }, { category: 'IDENTITY_REFUSED' }, { category: 'UNEXPECTED_PUBLISHING' }, { sockets: 1 }, { servers: 1 }, { token: 'different' }])
    assert.throws(() => p.closed({ ...receipt, ...change }, owner));
});
test('trusted wiring binds listeners before CLI and preserves fixed isolated start/stop', () => {
  const source = fs.readFileSync(path.join(__dirname, 'stack.cjs'), 'utf8'), workflow = fs.readFileSync(path.join(__dirname, '../../.github/workflows/agent-compare.yml'), 'utf8'), compact = source.replace(/\s+/g, '');
  assert.ok(compact.indexOf('ready.db===54322') < compact.indexOf("['start','--network-id'"));
  for (const part of ["'network','create','--internal'", "'--exclude','logflare,vector'", "'unix:///var/run/docker.sock'", "owner.tools.cli", "awaitcloseGroup(child.pid)", "awaitPromise.all([...sockets]"])
    assert.ok(compact.includes(part));
  assert.match(workflow, /always\(\).*steps\.stack\.outputs\.owner/s);
  assert.match(workflow, /stack\.cjs start/);
  assert.match(workflow, /stack\.cjs stop/);
  assert.doesNotMatch(source, /console\.(?:log|error)\((?:error|stdout|stderr)|shell:true|--privileged|host\.docker\.internal|createConnection\([^)]*process\.env/);
  assert.ok(compact.includes('!incoming.destroyed'));
  assert.ok(compact.includes('policy.members(awaitnetwork(owner),seen)'));
  assert.ok(compact.includes('policy.closed('));
});
