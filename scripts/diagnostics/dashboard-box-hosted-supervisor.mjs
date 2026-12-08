import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPEC, readClosed, readStagedReport } from './dashboard-box-closed-reporter.mjs';

const REF = 'refs/heads/codex/diagnostic-e15-desktop-stale-clearance-col5-20261208';
const JOB = 'booking-desktop-clearance';
const REPO = 'rthunborg/Kopplas';
const TITLE = 'BookingEditor desktop clearance V1';
const CASE_SHA = 'bd965410d35113dfc2377885c348cb212ef2621bf2a1ed23ac4550b1dc9c56c6';
const REPORTER = fileURLToPath(new URL('./dashboard-box-closed-reporter.mjs', import.meta.url));
const MAX_CAPTURE_BYTES = 1048576;
const CAPTURE_STATES = new Set(['SETTLED', 'TIMED_OUT', 'OVERFLOW', 'IO_REFUSED', 'UNSETTLED']);
const STEPS = ['pnpm', 'node', 'install', 'browser', 'cli', 'stack', 'reset', 'resetVerify', 'probe', 'browserStop', 'stackStop'];
const OUTCOMES = new Set(['success', 'failure', 'cancelled', 'skipped']);
const SHA = /^[a-f0-9]{40}$/u;
const DECIMAL = /^[1-9][0-9]{0,15}$/u;

export const ARGS = Object.freeze([
  'test', '--config', 'playwright.config.ts', '--project=chromium',
  '--workers=1', '--retries=0', '--repeat-each=1', '--trace=off', '--reporter=' + REPORTER, '--grep',
  String.raw`(?:^| )\[P0\] E15-DESKTOP-STALE wrapped error clears footer and preserves explicit reviewed retry$`,
  String.raw`(?:^|/)tests/e2e/booking-series\.e2e\.spec\.ts$`,
]);

function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function owner(env) {
  if (env.GITHUB_ACTIONS !== 'true' || env.RUNNER_OS !== 'Linux' || env.RUNNER_ENVIRONMENT !== 'github-hosted'
      || env.GITHUB_REPOSITORY !== REPO || env.GITHUB_JOB !== JOB || env.GITHUB_REF !== REF
      || env.GITHUB_EVENT_NAME !== 'push' || env.GITHUB_RUN_ATTEMPT !== '1' || env.GITHUB_ACTOR_ID !== '53317458'
      || env.GITHUB_ACTOR !== 'rthunborg' || env.GITHUB_TRIGGERING_ACTOR !== 'rthunborg'
      || !DECIMAL.test(env.GITHUB_RUN_ID ?? '') || !SHA.test(env.GITHUB_SHA ?? '')
      || !isAbsolute(env.RUNNER_TEMP ?? '') || !env.GITHUB_WORKSPACE
      || resolve(env.GITHUB_WORKSPACE) !== process.cwd()) throw new Error('OWNER_REFUSED');
  return { head: env.GITHUB_SHA, run: env.GITHUB_RUN_ID, attempt: 1, job: JOB };
}

function receiptPath(env, identity) {
  return join(env.RUNNER_TEMP, `booking-desktop-clearance-${identity.run}-1.closed.json`);
}

const ownership = {list:null,run:null};
export function validRefusedProof(value, request, supplierPid) {
  return exact(value,['state','reason','native','stdoutBase64','mode','nonce','supplierPid','environmentSHA256','qualification',
    'privateChildEmpty','allOwnedChildrenReaped','pipeEofs','elapsedMs','kernelKillWrites','descendantReaps','scopeBindingSHA256'])
    && value.state === 'UNSETTLED' && /^[A-Z_]{1,48}$/u.test(value.reason)
    && value.native === null && value.stdoutBase64 === '' && value.mode === request.mode && value.nonce === request.nonce
    && value.supplierPid === supplierPid && value.environmentSHA256 === request.environmentSHA256
    && value.qualification === '2ce760b00376c0e1e02ba99ef393be020b01f1eb'
    && value.privateChildEmpty === false && value.allOwnedChildrenReaped === false && value.pipeEofs === 0
    && value.elapsedMs === null && value.kernelKillWrites === 0 && value.descendantReaps === null && value.scopeBindingSHA256 === null;
}
export function validOwnerProof(value, request, supplierPid) {
  return exact(value, ['state','native','stdoutBase64','mode','nonce','supplierPid','environmentSHA256','qualification',
    'privateChildEmpty','allOwnedChildrenReaped','pipeEofs','elapsedMs','kernelKillWrites','descendantReaps','scopeBindingSHA256'])
    && ['SETTLED','TIMED_OUT','OVERFLOW','IO_REFUSED'].includes(value.state)
    && Number.isInteger(value.native) && value.native >= -64 && value.native <= 255
    && value.mode === request.mode && value.nonce === request.nonce && value.supplierPid === supplierPid
    && value.environmentSHA256 === request.environmentSHA256
    && value.qualification === '2ce760b00376c0e1e02ba99ef393be020b01f1eb'
    && value.privateChildEmpty === true && value.allOwnedChildrenReaped === true && value.pipeEofs === 2
    && Number.isInteger(value.elapsedMs) && value.elapsedMs >= 0 && value.elapsedMs < 3000
    && value.kernelKillWrites === 0 && Number.isInteger(value.descendantReaps) && value.descendantReaps >= 0 && value.descendantReaps <= 128
    && /^[a-f0-9]{64}$/u.test(value.scopeBindingSHA256)
    && typeof value.stdoutBase64 === 'string' && value.stdoutBase64.length <= 1398104
    && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(value.stdoutBase64)
    && (value.state === 'SETTLED' || value.stdoutBase64 === '');
}

function capture(mode, env) {
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) return Promise.resolve({state:'UNSETTLED',exit:null,signal:'OTHER',report:null});
  const environmentJSON = JSON.stringify(env);
  const request = {schemaVersion:1,mode,node:process.execPath,cwd:process.cwd(),parentPid:process.pid,
    nonce:randomBytes(16).toString('hex'),environmentJSON,
    environmentSHA256:createHash('sha256').update(environmentJSON).digest('hex')};
  return new Promise(resolveCapture => {
    const chunks = [];
    let child, timeout, grace, proofBytes = 0, state = null, done = false;
    function finish(controllerCode, controllerSignal, closed) {
      if (done) return;
      done = true;
      clearTimeout(timeout); clearTimeout(grace);
      let raw, output, proof, report = null;
      let result = {state:'UNSETTLED',exit:null,signal:'OTHER',report:null};
      try {
        if (closed && [0,1].includes(controllerCode) && controllerSignal === null && proofBytes <= 1500000) {
          raw = Buffer.concat(chunks);
          proof = JSON.parse(raw.toString('utf8'));
          if (controllerCode === 1 && validRefusedProof(proof,request,child.pid)) {
            ownership[mode] = {state:'UNSETTLED',reason:proof.reason,cleanup:'UNKNOWN',kernelKillWrites:0};
          }
          if (controllerCode === 0 && validOwnerProof(proof,request,child.pid)) {
            ownership[mode] = Object.fromEntries(Object.entries(proof).filter(([key]) => !['stdoutBase64','nonce','supplierPid','environmentSHA256'].includes(key)));
            if (state === null && proof.state === 'SETTLED') {
              output = Buffer.from(proof.stdoutBase64,'base64');
              if (output.length <= MAX_CAPTURE_BYTES && output.toString('base64') === proof.stdoutBase64) report = readStagedReport(output,mode);
            }
            result = {state:state ?? proof.state,exit:proof.native >= 0 ? proof.native : null,
              signal:proof.native >= 0 ? 'NONE' : 'OTHER',report};
          }
        }
      } catch { /* No owner proof yields no settled case/report claim. */ }
      finally {
        raw?.fill(0); output?.fill(0);
        for (const chunk of chunks) chunk.fill(0);
        chunks.length = 0;
        if (proof) proof.stdoutBase64 = '';
        request.environmentJSON = '';
      }
      if (!closed) {
        child?.stdio?.[3]?.destroy(); child?.stdin?.destroy(); child?.unref();
      }
      resolveCapture(result);
    }
    function stop(reason) {
      if (done || state !== null) return;
      state = reason;
      try { child.stdin.write(reason + '\n'); } catch { /* Owner still has an internal deadline. */ }
      grace = setTimeout(() => finish(null,'OTHER',false),3000);
    }
    try {
      child = spawn('/usr/bin/python3',['-I','-S','-B',fileURLToPath(new URL('./dashboard-ac9-cgroup-owner.py',import.meta.url))],{
        cwd:process.cwd(),env:{PATH:'/usr/bin:/bin',LC_ALL:'C'},shell:false,detached:false,stdio:['pipe','ignore','ignore','pipe'],
      });
      child.stdin.on('error',() => stop('IO_REFUSED'));
      child.stdin.write(JSON.stringify(request) + '\n');
    } catch { finish(null,'OTHER',false); return; }
    child.stdio[3].on('data',chunk => {
      proofBytes += chunk.length;
      if (done || proofBytes > 1500000) { chunk.fill(0); if (!done) stop('OVERFLOW'); }
      else chunks.push(chunk);
    });
    child.stdio[3].on('error',() => stop('IO_REFUSED'));
    child.once('error',() => stop('IO_REFUSED'));
    child.once('close',(code,signal) => finish(code,signal,true));
    timeout = setTimeout(() => stop('TIMED_OUT'),mode === 'list' ? 60000 : 720000);
  });
}

function exactList(list) {
  return list?.state === 'SETTLED' && list.exit === 0 && list.signal === 'NONE'
    && list.report?.status === 'EXACT_ONE';
}

function validCapture(value, mode) {
  if (!exact(value, ['state', 'exit', 'signal', 'report']) || !CAPTURE_STATES.has(value.state)
      || (value.exit !== null && (!Number.isInteger(value.exit) || value.exit < 0 || value.exit > 255))
      || !['NONE', 'OTHER'].includes(value.signal)
      || (value.state !== 'SETTLED' && value.report !== null)) return false;
  return value.report === null || readClosed(JSON.stringify(value.report), mode) !== null;
}

function lifecycle(run) {
  if (run === null) return 'NOT_INVOKED';
  if (!run.report) return 'UNKNOWN';
  if (run.report.started === '0' && run.report.ended === '0') return 'NO_TEST_STARTED';
  if (run.report.started === '1' && run.report.ended === '0') return 'TEST_STARTED_WITHOUT_TEST_END';
  if (run.report.started === '1' && run.report.ended === '1') return 'ONE_TEST_ENDED';
  return 'CARDINALITY_REFUSED';
}

export function projectNotice(identity, outcomes, record) {
  const stages = Object.fromEntries(STEPS.map(step => [step, OUTCOMES.has(outcomes[step]) ? outcomes[step] : 'UNKNOWN']));
  if (!exact(identity, ['head', 'run', 'attempt', 'job']) || !SHA.test(identity.head) || !DECIMAL.test(identity.run)
      || identity.attempt !== 1 || identity.job !== JOB) return null;
  const valid = exact(record, ['head', 'run', 'attempt', 'job', 'list', 'execution'])
    && Object.entries(identity).every(([key, value]) => record[key] === value)
    && validCapture(record.list, 'list')
    && (record.execution === null ? !exactList(record.list) : (exactList(record.list) && validCapture(record.execution, 'run')));
  if (valid) return {
    version: 2, ...identity, stages, list: record.list, execution: record.execution,
    lifecycle: lifecycle(record.execution), physicalCleanup: 'UNKNOWN',
  };
  return { version: 2, ...identity, stages, list: null, execution: null, lifecycle: 'UNKNOWN', physicalCleanup: 'UNKNOWN' };
}

async function run(env, identity) {
  if (env.SUPABASE_TEST_REQUIRED !== '1' || env.E2E_PORT !== '3201' || env.DASHBOARD_PROXY_PORT !== '37921'
      || env.PW_TEST_CONNECT_WS_ENDPOINT !== 'ws://127.0.0.1:33171/' || env.E2E_DASHBOARD_CDP_URL
      || createHash('sha256').update(readFileSync(SPEC)).digest('hex') !== CASE_SHA) throw new Error('RUNTIME_REFUSED');
  writeFileSync(receiptPath(env, identity) + '.intent', JSON.stringify(identity), { flag: 'wx', mode: 0o600, flush: true });
  const list = await capture('list', env);
  const execution = exactList(list) ? await capture('run', env) : null;
  const receipt = { ...identity, list, execution };
  writeFileSync(receiptPath(env,identity) + '.ownership',JSON.stringify({version:1,...identity,
    qualification:'2ce760b00376c0e1e02ba99ef393be020b01f1eb',applicationBase:'aa0ac8e3a9be2f69d9748f0a042b9143b6d47c56',
    list:ownership.list,execution:ownership.run}),{flag:'wx',mode:0o600});
  writeFileSync(receiptPath(env, identity), JSON.stringify(receipt), { flag: 'wx', mode: 0o600 });
  if (!execution) return 1;
  if (execution.exit !== null && execution.exit !== 0) return execution.exit;
  return execution.state === 'SETTLED' && execution.exit === 0 && execution.signal === 'NONE' ? 0 : 1;
}

function notice(env, identity) {
  const outcomes = Object.fromEntries(STEPS.map(step => [step, env['STEP_' + step.toUpperCase()]]));
  const path = receiptPath(env, identity);
  let record = null;
  try {
    const stat = lstatSync(path);
    if (stat.isFile() && stat.size <= 8192) record = JSON.parse(readFileSync(path, 'utf8'));
  } catch { /* Missing or unqualified local closure remains unknown. */ }
  const projected = projectNotice(identity, outcomes, record);
  const closed = JSON.stringify(projected);
  if (!projected || Buffer.byteLength(closed) > 4000) throw new Error('NOTICE_REFUSED');
  const safe = closed.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  process.stdout.write(`::notice file=${SPEC},line=462,endLine=462,title=${TITLE}::${safe}\n`);
  let owned = null;
  try {
    const op = path + '.ownership';
    const st = lstatSync(op);
    if (st.isFile() && st.uid === 0 && (st.mode & 0o077) === 0 && st.size <= 2500) {
      const candidate = JSON.parse(readFileSync(op,'utf8'));
      const proofKeys = ['state','native','mode','qualification','privateChildEmpty','allOwnedChildrenReaped','pipeEofs','elapsedMs','kernelKillWrites','descendantReaps','scopeBindingSHA256'];
      const proofValid = (proof,mode) => proof === null || (exact(proof,['state','reason','cleanup','kernelKillWrites'])
        && proof.state === 'UNSETTLED' && /^[A-Z_]{1,48}$/u.test(proof.reason) && proof.cleanup === 'UNKNOWN' && proof.kernelKillWrites === 0)
        || (exact(proof,proofKeys) && validOwnerProof({...proof,
        stdoutBase64:'',nonce:'0'.repeat(32),supplierPid:1,environmentSHA256:'0'.repeat(64)},
        {mode,nonce:'0'.repeat(32),environmentSHA256:'0'.repeat(64)},1));
      if (exact(candidate,['version','head','run','attempt','job','qualification','applicationBase','list','execution'])
        && candidate.version === 1 && Object.entries(identity).every(([key,value]) => candidate[key] === value)
        && candidate.qualification === '2ce760b00376c0e1e02ba99ef393be020b01f1eb'
        && candidate.applicationBase === 'aa0ac8e3a9be2f69d9748f0a042b9143b6d47c56'
        && proofValid(candidate.list,'list') && proofValid(candidate.execution,'run')) owned = candidate;
    }
  } catch { /* Missing owner projection is unavailable, never inferred positive. */ }
  const ownerClosed = JSON.stringify(owned ?? {version:1,...identity,status:'UNAVAILABLE'});
  if (Buffer.byteLength(ownerClosed) > 2500) throw new Error('OWNER_NOTICE_REFUSED');
  process.stdout.write(`::notice title=BookingEditor desktop ownership V1::${ownerClosed}\n`);
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    // The shell passes its original environment in memory. Privileged Node was
    // started with env -i, so NODE_OPTIONS/NODE_PATH cannot preload root code.
    if (typeof process.getuid !== 'function' || process.getuid() !== 0) throw new Error('ROOT_OWNER_REQUIRED');
    const input = readFileSync(0);
    if (input.length > 131072) throw new Error('ENVIRONMENT_CAP');
    const env = JSON.parse(input.toString('utf8'));
    input.fill(0);
    if (!env || typeof env !== 'object' || Array.isArray(env)
      || !Object.entries(env).every(([key,value]) => typeof value === 'string' && !key.includes('\0') && !value.includes('\0')))
      throw new Error('ENVIRONMENT_SHAPE');
    const identity = owner(env);
    if (process.argv.length !== 3) throw new Error('MODE_REFUSED');
    if (process.argv[2] === '--run') process.exitCode = await run(env, identity);
    else if (process.argv[2] === '--notice') notice(env, identity);
    else throw new Error('MODE_REFUSED');
  } catch { process.exitCode = 1; }
}
