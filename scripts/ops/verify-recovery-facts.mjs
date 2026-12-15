import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { copyCounts } from './verify-isolated-recovery-copy-counts.mjs';
import { parseChecksumManifest } from './verify-backup-checksums.mjs';

const versions = ['20261204101125', '20261207110046', '20261207110047'];
const digest = /^[a-f0-9]{64}$/;
const table = 'admin_recovery_private.intents';
const reference = readdirSync(new URL('../../supabase/migrations/', import.meta.url))
  .filter(name => name.endsWith('.sql')).sort().slice(0, 127)
  .map(name => /^(\d{14})_([a-z0-9_]+)\.sql$/.exec(name)?.slice(1));

function requireFact(valid) {
  if (!valid) throw new Error('Recovery evidence mismatch');
}

export function checkpoint(idHash, sha, version) {
  if (!idHash && !sha && !version) return undefined;
  requireFact(digest.test(idHash) && digest.test(sha) && versions.includes(version));
  return { idHash, sha, version };
}

export function validateFacts(facts, expectedVersion = '') {
  const { ledger, private: state, publicSchema } = facts;
  requireFact(typeof publicSchema?.otherPrivileges === 'string' && digest.test(publicSchema.otherPrivileges));
  requireFact(typeof publicSchema.publicUsage === 'boolean' && Array.isArray(publicSchema.usage)
    && publicSchema.usage.length === 3 && publicSchema.usage.every(value =>
      typeof value === 'boolean' && (!publicSchema.publicUsage || value)));
  const n = ledger.length;
  requireFact(Array.isArray(ledger) && n >= 125 && n <= 127 && reference.slice(0, n).every(Boolean));
  requireFact(isDeepStrictEqual(ledger, reference.slice(0, n)) && ledger.at(-1)[0] === versions[n - 125]);
  requireFact(!expectedVersion || expectedVersion === ledger.at(-1)[0]);
  if (n === 125) {
    requireFact(state === null);
    return 'baseline';
  }
  const executors = {
    'admin_recovery_private.otp_session()': [],
    'public.admin_prepare_password_recovery(uuid, uuid, uuid, uuid, text)': ['service_role'],
    'public.admin_acknowledge_password_recovery(uuid, text)': ['service_role'],
    'public.admin_password_recovery_confirmation(text, text, text)': ['service_role'],
    'public.admin_password_recovery_transition(text, text, text, text, text)': ['authenticated'],
  };
  if (n === 127) executors['public.admin_password_recovery_link_status(text)'] = ['service_role'];
  requireFact(state?.structure === true && state.access === true && state.routineCount === n - 121);
  requireFact(isDeepStrictEqual(state.executors, executors));
  requireFact(Number.isSafeInteger(state.count) && state.count >= 0);
  requireFact([state.catalog, state.rows].every(value => typeof value === 'string' && digest.test(value)));
  return 'private';
}

function validateCopy(source, data, version) {
  const scope = validateFacts(source, version);
  const counts = copyCounts(data);
  requireFact(counts.get('supabase_migrations.schema_migrations') === source.ledger.length);
  requireFact(scope === 'private' ? counts.get(table) === source.private.count : !counts.has(table));
}

export function compareFacts(source, restored, data, version = '') {
  validateCopy(source, data, version);
  validateFacts(restored, version);
  requireFact(isDeepStrictEqual(source, restored));
}

// Only the pinned, checksum-verified rehearsal may restore the default grant.
// This decision never replaces exact comparison of freshly recaptured facts.
export function publicUsagePlan(source, restored, data, version) {
  requireFact(versions.includes(version));
  validateCopy(source, data, version);
  validateFacts(restored, version);
  if (isDeepStrictEqual(source, restored)) return 'unchanged';
  const { publicSchema: before, ...sourceCore } = source;
  const { publicSchema: after, ...targetCore } = restored;
  requireFact(isDeepStrictEqual(sourceCore, targetCore));
  requireFact(before.publicUsage && !after.publicUsage && before.otherPrivileges === after.otherPrivileges);
  return 'restore-public-usage';
}

const read = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));

export function verifyArchive(root, version = '', expectedCatalog = '') {
  // A checkpoint requires a separately reviewed reference. Source and target
  // equality alone cannot qualify the version-specific issuer definition.
  const needsCatalog = version && version !== versions[0];
  requireFact(needsCatalog ? digest.test(expectedCatalog) : !expectedCatalog);
  const names = parseChecksumManifest(read(join(root, 'SHA256SUMS'))).map(entry => entry.path);
  const required = ['roles.sql', 'schema.sql', 'data.sql', 'platform-migration-ledgers.sql', 'platform-migration-ledgers.json'];
  const file = 'database/recovery-facts.json';
  const present = existsSync(join(root, file));
  if (version || present || names.includes(file)) required.push('recovery-facts.json');
  for (const name of required) requireFact(names.filter(path => path === 'database/' + name).length === 1);
  if (present) {
    const source = json(join(root, file));
    validateFacts(source, version);
    if (needsCatalog) requireFact(source.private.catalog === expectedCatalog);
  } else requireFact(!version && !names.includes(file));
}

function main([mode, first, second, data, version, ...extra]) {
  requireFact(first && !extra.length);
  if (mode === 'scope' && second === undefined) return console.log(validateFacts(json(first)));
  if (mode === 'archive' && version === undefined) return verifyArchive(first, second, data);
  requireFact(['compare', 'restore', 'public-usage-plan'].includes(mode) && second && data);
  if (mode === 'public-usage-plan') {
    return console.log(publicUsagePlan(json(first), json(second), read(data), version));
  }
  const actual = json(second);
  // Only an unpinned legacy rehearsal can omit facts. Independently require
  // the complete protected baseline on the restored DB, with no private COPY.
  if (mode === 'restore' && !version && !existsSync(first)) {
    return validateCopy(actual, read(data), versions[0]);
  }
  compareFacts(json(first), actual, read(data), version);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch {
    console.error('Recovery evidence verification failed.');
    process.exitCode = 1;
  }
}
