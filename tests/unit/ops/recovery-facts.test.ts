import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkpoint, compareFacts, publicUsagePlan, validateFacts, verifyArchive } from '../../../scripts/ops/verify-recovery-facts.mjs';
import { downloadRecoveryBackup } from '../../../scripts/ops/download-google-drive-backup.mjs';

const ledger = readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).sort()
  .map(file => [file.slice(0, 14), file.slice(15, -4)]);
const version = '20261207110046';
const state = {
  catalog: 'c'.repeat(64), rows: 'a'.repeat(64), count: 2, access: true, structure: true, routineCount: 5,
  executors: {
    'admin_recovery_private.otp_session()': [],
    'public.admin_prepare_password_recovery(uuid, uuid, uuid, uuid, text)': ['service_role'],
    'public.admin_acknowledge_password_recovery(uuid, text)': ['service_role'],
    'public.admin_password_recovery_confirmation(text, text, text)': ['service_role'],
    'public.admin_password_recovery_transition(text, text, text, text, text)': ['authenticated'],
  },
};
const publicSchema = { otherPrivileges: 'e'.repeat(64), publicUsage: true, usage: [true, true, true] };
const source = { publicSchema, ledger: ledger.slice(0, 126), private: state };
const baseline = { publicSchema, ledger: ledger.slice(0, 125), private: null };
const copy = (table: string, count: number) => 'COPY ' + table + ' (id) FROM stdin;\n' + 'x\n'.repeat(count) + '\\.\n';
const migrations = copy('supabase_migrations.schema_migrations', 126);
const intents = copy('"admin_recovery_private"."intents"', 2);
const data = migrations + intents;

test('baseline and both reviewed recovery ledger tips require the corresponding schema and routine set', () => {
  compareFacts(baseline, baseline, copy('supabase_migrations.schema_migrations', 125));
  compareFacts(source, structuredClone(source), data, version);
  const last = { publicSchema, ledger: ledger.slice(0, 127), private: { ...state, routineCount: 6, executors: {
    ...state.executors, 'public.admin_password_recovery_link_status(text)': ['service_role'],
  } } };
  assert.equal(validateFacts(last), 'private');
  for (const bad of [{ ...source, private: null }, { ...baseline, private: state }, { ...last, private: state },
    { ...source, ledger: [...source.ledger.slice(1), source.ledger[0]] }, { ...last, ledger: [...last.ledger, ['unknown']] }]) {
    assert.throws(() => validateFacts(bad));
  }
  assert.throws(() => compareFacts(source, source, data, '20261204101125'));
});

test('only an exact checkpoint can reconstruct missing default usage and it still requires a fresh match', () => {
  const lost = { ...source, publicSchema: { ...publicSchema, publicUsage: false, usage: [false, true, false] } };
  assert.equal(publicUsagePlan(source, source, data, version), 'unchanged');
  assert.equal(publicUsagePlan(lost, lost, data, version), 'unchanged');
  assert.equal(publicUsagePlan(source, lost, data, version), 'restore-public-usage');
  assert.throws(() => compareFacts(source, lost, data, version));
  assert.throws(() => publicUsagePlan(lost, source, data, version));
  assert.throws(() => publicUsagePlan(source, lost, data, ''));
  assert.throws(() => publicUsagePlan(source, lost, migrations, version));
  for (const bad of [{ ...lost, private: { ...state, rows: 'd'.repeat(64) } },
    { ...lost, publicSchema: { ...lost.publicSchema, otherPrivileges: 'd'.repeat(64) } },
    { ...lost, publicSchema: { ...lost.publicSchema, usage: [false, true] } },
    { ...lost, publicSchema: { ...lost.publicSchema, publicUsage: true } },
    { ...lost, publicSchema: undefined }]) {
    assert.throws(() => publicUsagePlan(source, bad, data, version));
  }
});

test('zero rows still requires exactly one complete private COPY', () => {
  const empty = { ...source, private: { ...state, count: 0 } };
  compareFacts(empty, empty, migrations + copy('admin_recovery_private.intents', 0));
  assert.throws(() => compareFacts(empty, empty, migrations));
  for (const bad of [migrations, data + intents, data.slice(0, -3), migrations + copy('admin_recovery_private.intents', 1)]) {
    assert.throws(() => compareFacts(source, source, bad));
  }
});

test('changed contents at equal counts and invalid source evidence refuse', () => {
  for (const change of [{ rows: 'f'.repeat(64) }, { catalog: 'b'.repeat(64) }, { count: 1 }]) {
    assert.throws(() => compareFacts(source, { ...source, private: { ...state, ...change } }, data));
  }
  for (const change of [{ access: false }, { structure: false }, { executors: {} }, { routineCount: 4 }]) {
    assert.throws(() => validateFacts({ ...source, private: { ...state, ...change } }));
  }
});

test('archive must include each required checksum exactly once and cannot omit pinned facts', t => {
  const root = mkdtempSync(join(tmpdir(), 'facts-'));
  t.after(() => rmSync(root, { recursive: true }));
  mkdirSync(join(root, 'database'));
  const manifest = (names: string[]) => writeFileSync(join(root, 'SHA256SUMS'),
    names.map(name => 'f'.repeat(64) + '  database/' + name).join('\n'));
  const files = ['roles.sql', 'data.sql', 'schema.sql', 'platform-migration-ledgers.sql', 'platform-migration-ledgers.json'];
  manifest(files);
  verifyArchive(root);
  assert.throws(() => verifyArchive(root, version, state.catalog));
  writeFileSync(join(root, 'database/recovery-facts.json'), JSON.stringify(source));
  assert.throws(() => verifyArchive(root));
  manifest([...files, 'recovery-facts.json']);
  assert.throws(() => verifyArchive(root, version));
  assert.throws(() => verifyArchive(root, version, 'f'.repeat(64)));
  verifyArchive(root, version, state.catalog);
  manifest([...files, 'recovery-facts.json', 'data.sql']);
  assert.throws(() => verifyArchive(root));
});

test('checkpoint download uses only selected owned ciphertext, no newest fallback', async t => {
  const root = mkdtempSync(join(tmpdir(), 'archive-'));
  t.after(() => rmSync(root, { recursive: true }));
  const folderId = 'approvedFolder123';
  const file = (id: string, hour: string) => ({ id, createdTime: '2026-09-15T' + hour + ':00:00Z',
    ownedByMe: true, parents: [folderId], appProperties: { elpro_pilot_backup: 'v1' } });
  const sha = createHash('sha256').update('synthetic').digest('hex');
  assert.throws(() => checkpoint('older', '', version));
  assert.throws(() => checkpoint('', sha, version));
  const select = (id: string, hash: string) => downloadRecoveryBackup({
    token: 'synthetic', folderId, output: join(root, id + hash), now: Date.parse('2026-09-15T04:00:00Z'),
    selection: checkpoint(createHash('sha256').update(id).digest('hex'), hash, version),
    fetchImpl: async (url) => {
      if (!String(url).includes('alt=media')) return Response.json({ files: [file('newer', '03'), file('older', '02')] });
      assert.match(String(url), /\/older\?alt=media$/);
      return new Response('synthetic');
    },
  });
  await select('older', sha);
  await assert.rejects(select('missing', sha), /unavailable/);
  await assert.rejects(select('older', '0'.repeat(64)), /ciphertext mismatch/);
});
