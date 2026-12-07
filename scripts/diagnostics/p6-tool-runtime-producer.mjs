// Private tooling-only producer. The inert prospective workflow is the sole entry point.
import {createHash} from "node:crypto";
import {constants,openSync,closeSync,readSync,fstatSync,lstatSync,realpathSync,writeFileSync} from "node:fs";
import {posix} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {MEMBER,ROLE_CLASS,encode,need,branch,hex,nodeVersion,imageVersion} from "./p6-tool-runtime-closed.mjs";

const WORKFLOW = ".github/workflows/story-35-8-p6-diagnostic.yml";
const PRODUCER = "scripts/diagnostics/p6-tool-runtime-producer.mjs";
const CODEC = "scripts/diagnostics/p6-tool-runtime-closed.mjs";
const PYTHON = "/usr/bin/python3.12";
const PNPM_SUFFIX = "/node_modules/.pnpm/pnpm@10.24.0/node_modules/pnpm/bin/pnpm.cjs";
const sha = value => createHash("sha256").update(value).digest("hex");
const match = (condition, token) => { if (!condition) throw Error(token); };
const safe = value => typeof value === "string" && value.length <= 192 && /^\/[A-Za-z0-9._/-]+$/.test(value)
  && posix.resolve(value) === value;
const stat = path => lstatSync(path,{bigint:true});
const identity = info => JSON.stringify([info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs,info.mode,info.uid].map(String));

export function pinnedBytes(path, cap, retain = true, io = {stat,openSync,closeSync,readSync,fstatSync,realpathSync}) {
  const named = io.stat(path);
  const size = Number(named.size);
  match(named.isFile() && size > 0 && size <= cap,"FILE");
  const fd = io.openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const initial = io.fstatSync(fd,{bigint:true}), id = identity(initial);
    match(id === identity(named),"IDENTITY");
    const content = retain ? Buffer.alloc(size) : null, block = Buffer.alloc(65536), header = Buffer.alloc(Math.min(size,20));
    const hash = createHash("sha256");
    for (let at=0; at<size;) {
      const length = io.readSync(fd,block,0,Math.min(block.length,size-at),at);
      match(length > 0,"IDENTITY");
      hash.update(block.subarray(0,length));
      if (content) block.copy(content,at,0,length);
      if (at < header.length) block.copy(header,at,0,Math.min(length,header.length-at));
      at += length;
    }
    match(io.readSync(fd,block,0,1,size) === 0 && identity(io.fstatSync(fd,{bigint:true})) === id
      && identity(io.stat(path)) === id && io.realpathSync(path) === path,"IDENTITY");
    return {content,header,id,sha256:hash.digest("hex"),mode:Number(initial.mode)&0o7777,ownerUid:Number(initial.uid)};
  } finally { io.closeSync(fd); }
}

function ancestry(root, file, uid) {
  match((safe(root) || root === "/") && realpathSync(root) === root && file.startsWith(root === "/" ? root : root+"/"),"PATH_CLASS");
  for (let folder=posix.dirname(file);;) {
    const info = stat(folder);
    match(info.isDirectory() && [0,uid].includes(Number(info.uid)),"OWNER_MODE");
    if (folder === root) return;
    folder = posix.dirname(folder);
  }
}
function observe(role, path, root, uid, version) {
  ancestry(root,path,uid);
  const entry = pinnedBytes(path, {node:268435456,python:67108864,pnpm:2097152}[role],false);
  return {entry,record:projectTool(role,entry,uid,version)};
}
export function projectTool(role, entry, uid, version) {
  const owners = {node:[0,uid],python:[0],pnpm:[uid]}[role];
  match(owners.includes(entry.ownerUid) && entry.mode < 0o1000 && Boolean(entry.mode & 0o111),"OWNER_MODE");
  if (role !== "pnpm") {
    match(entry.header.length >= 20 && entry.header.subarray(0,7).equals(Buffer.from([127,69,76,70,2,1,1]))
      && entry.header.readUInt16LE(18) === 62,"FILE");
  }
  return {pathClass:ROLE_CLASS[role],version,sha256:entry.sha256,mode:entry.mode,ownerUid:entry.ownerUid,
    fdSha256:sha(entry.id),continuity:true};
}

const packageProcessFaults = new WeakMap();
export const packageProcessDetail = error => packageProcessFaults.get(error);

export function fixedCaptureResult(result,limit,packageSite) {
  const accepted = !result.error && result.status === 0 && result.signal === null && Buffer.isBuffer(result.stdout)
    && result.stdout.length > 0 && result.stdout.length <= limit && result.stderr?.length === 0;
  if (!accepted && packageSite !== undefined) {
    // A native signaled child has no exit status. Distinguish it before the generic status failure.
    const signaled = result.status === null && typeof result.signal === "string" && result.signal.length > 0;
    const reason = result.error ? "PROCESS_ERROR"
      : signaled ? "SIGNAL_PRESENT"
      : result.status !== 0 ? "NATIVE_STATUS"
      : result.signal !== null ? "SIGNAL_PRESENT"
      : !Buffer.isBuffer(result.stdout) || result.stdout.length === 0 || result.stdout.length > limit ? "STDOUT_INVALID"
      : "STDERR_PRESENT";
    const error = Error("PROCESS");
    packageProcessFaults.set(error,{site:packageSite,reason});
    throw error;
  }
  match(accepted,"PROCESS");
  return result.stdout.toString("utf8");
}

function fixedCapture(program,args,env,limit,packageSite) {
  const result = spawnSync(program,args,{env,timeout:5000,maxBuffer:limit,stdio:["ignore","pipe","pipe"]});
  return fixedCaptureResult(result,limit,packageSite);
}

const PYTHON_PROBE = `import hashlib,json,os,stat,sys
def ident(s):
    return [str(x) for x in (s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns,s.st_mode,s.st_uid)]
with open("/proc/self/exe","rb") as stream:
    first=os.fstat(stream.fileno())
    assert stat.S_ISREG(first.st_mode) and 0<first.st_size<=67108864
    digest=hashlib.sha256()
    left=first.st_size
    while left:
        block=stream.read(min(left,65536))
        assert block
        left-=len(block)
        digest.update(block)
    assert not stream.read(1) and ident(first)==ident(os.fstat(stream.fileno()))
assert sys.implementation.name=="cpython" and sys.version_info[:2]==(3,12) and sys.version_info.releaselevel=="final"
print(json.dumps({"identity":ident(first),"sha":digest.hexdigest(),"exe":os.path.realpath("/proc/self/exe"),
    "version":".".join(str(x) for x in sys.version_info[:3]),"uid":os.getuid(),"euid":os.geteuid()},separators=(",",":")))`;
const NODE_PROBE = `import{openSync,fstatSync,readSync,realpathSync,closeSync}from"node:fs";
import{createHash}from"node:crypto";
const id=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs,s.mode,s.uid].map(String);
const fd=openSync("/proc/self/exe","r");
try{
 const before=fstatSync(fd,{bigint:true}),size=Number(before.size),first=JSON.stringify(id(before));
 if(!before.isFile()||size<1||size>268435456)throw Error();
 const block=Buffer.alloc(65536),hash=createHash("sha256");
 for(let at=0;at<size;){const n=readSync(fd,block,0,Math.min(block.length,size-at),at);if(!n)throw Error();hash.update(block.subarray(0,n));at+=n;}
 if(readSync(fd,block,0,1,size)||first!==JSON.stringify(id(fstatSync(fd,{bigint:true}))))throw Error();
 process.stdout.write(JSON.stringify({identity:id(before),sha:hash.digest("hex"),exe:realpathSync("/proc/self/exe"),
 version:process.versions.node,uid:process.getuid(),euid:process.geteuid(),path:process.env.PATH}));
}finally{closeSync(fd);}`;

function qualificationContext(env) {
  need(process.platform === "linux" && env.GITHUB_REPOSITORY === "rthunborg/Kopplas"
    && env.GITHUB_REPOSITORY_ID === "1269069679" && env.GITHUB_ACTOR === "rthunborg"
    && env.GITHUB_TRIGGERING_ACTOR === env.GITHUB_ACTOR && env.GITHUB_ACTOR_ID === "53317458"
    && env.GITHUB_EVENT_NAME === "push" && env.GITHUB_RUN_ATTEMPT === "1" && env.GITHUB_JOB === "p6-tool-runtime"
    && env.RUNNER_ENVIRONMENT === "github-hosted" && branch(env.GITHUB_REF) && env.GITHUB_SHA === env.GITHUB_WORKFLOW_SHA
    && env.GITHUB_WORKFLOW_REF === "rthunborg/Kopplas/"+WORKFLOW+"@"+env.GITHUB_REF
    && hex(env.GITHUB_SHA,40) && hex(env.P6_TREE,40) && hex(env.P6_PARENT,40) && safe(env.RUNNER_TEMP)
    && realpathSync(env.RUNNER_TEMP) === env.RUNNER_TEMP && safe(env.GITHUB_WORKSPACE)
    && realpathSync(env.GITHUB_WORKSPACE) === process.cwd());
  const digest = (relative, cap) => pinnedBytes(posix.join(env.GITHUB_WORKSPACE,relative),cap).sha256;
  return {head:env.GITHUB_SHA,tree:env.P6_TREE,parent:env.P6_PARENT,ref:env.GITHUB_REF,run:env.GITHUB_RUN_ID,attempt:1,
    job:env.GITHUB_JOB,actorId:env.GITHUB_ACTOR_ID,workflow:digest(WORKFLOW,32768),producer:digest(PRODUCER,32768),codec:digest(CODEC,16384)};
}
function matchProbe(probe, observation, path, uid) {
  match(JSON.stringify(probe.identity) === observation.entry.id && probe.sha === observation.entry.sha256
    && probe.exe === path && probe.uid === uid && probe.euid === uid,"IDENTITY");
}
export function matchEffectivePath(base, effective, workspace, node, cli) {
  const split = value => {
    match(typeof value === "string" && value.length <= 8192,"PATH_CLASS");
    const entries = value.split(":");
    match(entries.length <= 64 && entries.every((path,index) => safe(path) || value === effective
      && effective !== base && index < entries.length - base.split(":").length && path === posix.dirname(cli)),"PATH_CLASS");
    return entries;
  };
  const stripped = split(base), entries = split(effective);
  match(effective === base || effective.endsWith(":"+base),"PATH_CLASS");
  const prefix = entries.slice(0,entries.length-stripped.length), allowed = new Set([posix.dirname(node),posix.dirname(cli)]);
  let folder = workspace;
  for (let count=0; count<16; count++) {
    allowed.add(posix.join(folder,"node_modules/.bin"));
    if (posix.dirname(folder) === folder) break;
    folder = posix.dirname(folder);
  }
  match(prefix.every(path => allowed.has(path)),"PATH_CLASS");
}

function main(env) {
  const context = qualificationContext(env);
  const result = {schema:1,kind:"P6_TOOL_RUNTIME_OBSERVATION",acceptance:0,context,runner:null,
    tools:{node:null,python:null,pnpm:null},pythonPackage:null,path:null,failure:null,outcome:"REFUSED"};
  let phase="RUNNER",role=null;
  try {
    const uid = process.getuid();
    const clean = ["NODE_OPTIONS","NODE_PATH","PYTHONPATH","PYTHONHOME","LD_PRELOAD","LD_LIBRARY_PATH"]
      .every(key => !Object.hasOwn(env,key));
    match(uid !== 0 && uid === process.geteuid() && env.RUNNER_OS === "Linux" && env.RUNNER_ARCH === "X64"
      && env.ImageOS === "ubuntu24" && imageVersion(env.ImageVersion) && clean,"CONTEXT");
    result.runner = {imageVersion:env.ImageVersion,uid};

    phase="NODE"; role="node";
    match(nodeVersion(env.P6_SETUP_NODE_VERSION) && process.versions.node === env.P6_SETUP_NODE_VERSION && process.arch === "x64","VERSION");
    const toolRoot = env.RUNNER_TOOL_CACHE;
    const node = toolRoot+"/node/"+env.P6_SETUP_NODE_VERSION+"/x64/bin/node";
    match(safe(node) && realpathSync(process.execPath) === node && realpathSync("/proc/self/exe") === node,"PATH_CLASS");
    const actualNode = observe("node",node,toolRoot,uid,process.versions.node);
    const liveNode = openSync("/proc/self/exe",constants.O_RDONLY);
    try { match(identity(fstatSync(liveNode,{bigint:true})) === actualNode.entry.id,"IDENTITY"); }
    finally { closeSync(liveNode); }
    result.tools.node = actualNode.record;

    phase="PYTHON"; role="python";
    match(realpathSync("/usr/bin/python3") === PYTHON,"PATH_CLASS");
    const actualPython = observe("python",PYTHON,"/usr/bin",uid,null);
    const pythonProbe = JSON.parse(fixedCapture(PYTHON,["-I","-c",PYTHON_PROBE],env,2048));
    matchProbe(pythonProbe,actualPython,PYTHON,uid);
    match(typeof pythonProbe.version === "string" && /^3\.12\.\d{1,3}$/.test(pythonProbe.version),"VERSION");
    result.tools.python = {...actualPython.record,version:pythonProbe.version};

    phase="PYTHON_PACKAGE";
    const owner = fixedCapture("/usr/bin/dpkg-query",["-S",PYTHON],env,1024,"DPKG_OWNER");
    match([ "python3.12-minimal: "+PYTHON+"\n", "python3.12-minimal:amd64: "+PYTHON+"\n" ].includes(owner),"PACKAGE");
    const packageRow = fixedCapture("/usr/bin/dpkg-query",
      ["-W","-f=${Package}\t${Version}\t${Architecture}\t${Status}\n","python3.12-minimal"],env,1024,"DPKG_VERSION");
    const pkg = /^python3\.12-minimal\t(3\.12\.\d{1,3}-[A-Za-z0-9.+~:]{1,80})\tamd64\tinstall ok installed\n$/.exec(packageRow);
    match(pkg && pkg[1].startsWith(pythonProbe.version+"-"),"PACKAGE");
    result.pythonPackage = pkg[1];

    phase="PNPM"; role="pnpm";
    const repositoryMeta = JSON.parse(pinnedBytes(posix.join(env.GITHUB_WORKSPACE,"package.json"),131072).content.toString("utf8"));
    match(repositoryMeta.packageManager === "pnpm@10.24.0","PACKAGE");
    const dest = env.RUNNER_TEMP+"/p6-pnpm", cli = dest+PNPM_SUFFIX;
    match(cli.length <= 192 && realpathSync(cli) === cli && realpathSync(dest+"/node_modules/.bin/pnpm") === cli,"PATH_CLASS");
    const actualPnpm = observe("pnpm",cli,env.RUNNER_TEMP,uid,"10.24.0");
    const packageFile = pinnedBytes(posix.dirname(posix.dirname(cli))+"/package.json",65536);
    match(packageFile.ownerUid === uid && packageFile.mode < 0o1000,"OWNER_MODE");
    const meta = JSON.parse(packageFile.content.toString("utf8"));
    match(meta.name === "pnpm" && meta.version === "10.24.0" && meta.bin?.pnpm === "bin/pnpm.cjs"
      && actualPnpm.entry.header.equals(Buffer.from("#!/usr/bin/env node\n")),"PACKAGE");
    result.tools.pnpm = actualPnpm.record;

    phase="NODE_UNDER_PNPM"; role="node";
    const subprocess = JSON.parse(fixedCapture(node,[cli,"exec","node","--input-type=module","-e",NODE_PROBE],env,16384));
    matchProbe(subprocess,actualNode,node,uid);
    match(subprocess.version === process.versions.node,"IDENTITY");
    match(identity(stat(cli)) === actualPnpm.entry.id && realpathSync(cli) === cli,"IDENTITY");

    phase="PATH_TRANSITION";
    matchEffectivePath(env.PATH,subprocess.path,env.GITHUB_WORKSPACE,node,cli);
    result.path = {baseSha256:sha(env.PATH),effectiveSha256:sha(subprocess.path)};
    result.outcome = "OBSERVED";
  } catch (error) {
    const tokens = ["CONTEXT","PATH_CLASS","FILE","OWNER_MODE","IDENTITY","VERSION","PROCESS","PACKAGE"];
    const condition = tokens.includes(error?.message) ? error.message : "UNCLASSIFIED";
    const pathClass = condition === "PATH_CLASS" ? "UNQUALIFIED" : result.tools[role]?.pathClass ?? null;
    result.failure = {phase,condition,role,pathClass};
    const processDetail = packageProcessDetail(error);
    if (processDetail !== undefined) result.failure.process = processDetail;
  }
  writeFileSync(posix.join(env.RUNNER_TEMP,MEMBER),encode(result),{flag:"wx",mode:0o600});
  if (result.outcome === "REFUSED") process.exitCode = 1;
}

// No caller-selectable command or output path.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(process.env); } catch { process.exitCode = 1; }
}
