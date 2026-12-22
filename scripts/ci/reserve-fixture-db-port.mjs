/** Hosted disposable CI only. No shell, service control, persistent config or port override. */
import {execFile} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const DB_PORT = 54322, MAILPIT_PORT = 54324;
const KEY = 'net.ipv4.ip_local_reserved_ports';
const FILE = '/proc/sys/net/ipv4/ip_local_reserved_ports';
// Match the fixed Supabase config. Recovery starts with --exclude mailpit.
const JOB_PORTS = new Map([
  ['db', [DB_PORT, MAILPIT_PORT]],
  ['recovery-storage-loader', [DB_PORT]],
  ['e2e', [DB_PORT, MAILPIT_PORT]],
  ['dashboard-e2e', [DB_PORT, MAILPIT_PORT]],
]);
class Refused extends Error {}
const refuse = code => { throw new Refused(code); };

export function parseReservations(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 4096) refuse('RESERVATIONS_INVALID');
  const text = raw.trim(), result = new Set();
  if (!text) return result;
  for (const piece of text.split(',')) {
    const match = /^(0|[1-9][0-9]{0,4})(?:-(0|[1-9][0-9]{0,4}))?$/.exec(piece);
    if (!match) refuse('RESERVATIONS_INVALID');
    const start = Number(match[1]), end = Number(match[2] ?? match[1]);
    if (start > end || end > 65535) refuse('RESERVATIONS_INVALID');
    for (let value = start; value <= end; value++) result.add(value);
  }
  return result;
}

export function serializeReservations(values) {
  const sorted = [...values].sort((a,b) => a-b), ranges = [];
  for (let i=0; i<sorted.length; i++) {
    const start=sorted[i]; let end=start;
    while (i+1<sorted.length && sorted[i+1] === end+1) end=sorted[++i];
    ranges.push(start === end ? String(start) : `${start}-${end}`);
  }
  const result=ranges.join(',');
  if (Buffer.byteLength(result) > 4096) refuse('RESERVATIONS_INVALID');
  return result;
}

function binding(env, platform) {
  if (platform !== 'linux' || env.GITHUB_ACTIONS !== 'true' || env.CI !== 'true' ||
      env.RUNNER_OS !== 'Linux' || env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
      env.GITHUB_REPOSITORY !== 'rthunborg/Kopplas' || !JOB_PORTS.has(env.GITHUB_JOB) ||
      !/^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID ?? '') ||
      !/^[1-9][0-9]{0,9}$/.test(env.GITHUB_RUN_ATTEMPT ?? '') ||
      !/^[0-9a-f]{40}$/.test(env.FIXTURE_PORT_SOURCE ?? '')) refuse('RUNNER_REFUSED');
  return {source:env.FIXTURE_PORT_SOURCE,run:env.GITHUB_RUN_ID,
    attempt:env.GITHUB_RUN_ATTEMPT,job:env.GITHUB_JOB};
}

/** Native callback facts only; killed/SIGKILL alone do not prove a timeout. */
export function commandFailureCategory(error) {
  return error.code==='ENOENT'?'UNAVAILABLE':
    ['EACCES','EPERM'].includes(error.code)?'ACCESS_DENIED':
    error.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'?'OUTPUT_LIMIT':
    error.signal?'TERMINATED':Number.isInteger(error.code)?'NONZERO_EXIT':'UNCLASSIFIED_FAILURE';
}

/** All OS effects are supplied by the adapter. Tests must inject inert ports. */
export async function reserveFixturePort(env, platform, ports) {
  let bound=null, changed=false, occupiedPort, commandFailure;
  const command = async (file,args,kind,phase) => {
    const result = await ports.command(file,args);
    if (!result || result.code !== 0 || typeof result.stdout !== 'string' ||
        typeof result.stderr !== 'string' || result.stderr ||
        Buffer.byteLength(result.stdout) > 4096) {
      // Only fixed categories leave this boundary; never echo adapter fields.
      const nativeCategories=['UNAVAILABLE','ACCESS_DENIED','OUTPUT_LIMIT','TERMINATED','NONZERO_EXIT','UNCLASSIFIED_FAILURE'];
      const category=!result?'RESULT_MISSING':result.code !== 0?
        (nativeCategories.includes(result.failureCategory)?result.failureCategory:'NONZERO_EXIT'):
        typeof result.stdout !== 'string' || typeof result.stderr !== 'string'?'OUTPUT_INVALID':
        result.stderr?'STDERR_PRESENT':'STDOUT_OVERSIZE';
      commandFailure={command:kind,phase,category};
      refuse('COMMAND_REFUSED');
    }
    return result.stdout;
  };
  const unoccupied = async phase => {
    // All TCP states, not just LISTEN: an outbound/TIME_WAIT socket can collide.
    // An empty result is a bounded observation, never host ownership certification.
    for (const port of JOB_PORTS.get(bound.job)) {
      if ((await command('/usr/bin/ss',['-H','-tan','( sport = :'+port+' )'],'SS',phase)).trim() ||
          (await command('/usr/bin/docker',['container','ls','--all','--filter','publish='+port,'--format','{{.ID}}'],'DOCKER',phase)).trim()) {
        occupiedPort=port;
        refuse('PORT_OCCUPIED');
      }
    }
  };
  try {
    bound=binding(env,platform);
    const original=serializeReservations(parseReservations(await ports.read(FILE)));
    const required=JOB_PORTS.get(bound.job);
    const wanted=parseReservations(original);
    for (const port of required) wanted.add(port);
    const expected=serializeReservations(wanted);
    await unoccupied('BEFORE_RESERVATION');
    if (serializeReservations(parseReservations(await ports.read(FILE))) !== original) refuse('RESERVATIONS_CHANGED');
    if (expected !== original) {
      // The sole elevated operation: fixed trusted binary/key, canonical numeric value.
      // No elevated shell, repository script, arbitrary setting or environment input.
      await command('/usr/bin/sudo',['-n','--','/usr/sbin/sysctl','-q','-w',`${KEY}=${expected}`],'SYSCTL','RESERVATION_WRITE');
      changed=true;
    }
    if (serializeReservations(parseReservations(await ports.read(FILE))) !== expected) refuse('READBACK_MISMATCH');
    await unoccupied('AFTER_RESERVATION');
    return {schemaVersion:1,...bound,port:DB_PORT,ports:[...required],status:changed?'RESERVED':'ALREADY_RESERVED',
      existingReservationsPreserved:true,ownership:'UNVERIFIED'};
  } catch (error) {
    // No raw command output, addresses, environment or error detail is emitted.
    return {schemaVersion:1,...(bound??{}),port:DB_PORT,status:'REFUSED',
      ...(occupiedPort ? {occupiedPort} : {}),
      ...(commandFailure ? {commandFailure} : {}),
      reason:error instanceof Refused?error.message:'OPERATION_UNAVAILABLE',
      mutation:changed?'APPLIED_UNQUALIFIED':'NOT_CONFIRMED',ownership:'UNVERIFIED'};
  }
}

/** Pure adapter options, not a launch surface. Only the exact read-only inventory gets 5s. */
export function fixtureCommandOptions(file,args) {
  const inventory=file==='/usr/bin/docker' && Array.isArray(args) && [DB_PORT,MAILPIT_PORT].some(port=>{
    const expected=['container','ls','--all','--filter','publish='+port,'--format','{{.ID}}'];
    return args.length===expected.length && expected.every((value,index)=>value===args[index]);
  });
  return {cwd:'/',shell:false,timeout:inventory?5000:2000,maxBuffer:4096,killSignal:'SIGKILL',
    env:{PATH:'/usr/sbin:/usr/bin:/sbin:/bin',LANG:'C',LC_ALL:'C'}};
}

const runtime = {
  read:file => readFile(file,'utf8'),
  command:(file,args) => new Promise(resolveResult => {
    execFile(file,args,fixtureCommandOptions(file,args),
    (error,stdout,stderr) => resolveResult({code:error?(Number.isInteger(error.code)?error.code:1):0,stdout,stderr,
      ...(error ? {failureCategory:commandFailureCategory(error)} : {})}));
  })
};
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result=await reserveFixturePort(process.env,process.platform,runtime);
  console.log(JSON.stringify(result));
  process.exitCode=result.status==='REFUSED'?1:0;
}
