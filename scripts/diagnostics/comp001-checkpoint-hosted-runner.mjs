/** Exact create-only P-6 diagnostic. Module imports have no runtime side effects. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { closeSync, constants, fsyncSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readlink, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
const requireHere = createRequire(import.meta.url);

const component=(()=>{
// PRIVATE finite model only. No acquisition/IO/browser/native framework code.
const BINDING=Object.freeze({mode:'SYNTH_ONLY',head:'2faa312ce82ab4a62a9c8a95e2f963fae9a4c51d',line:1915,titleSHA256:'df09430ce3f2985019896ee9b6795eaa92b64fbe61a860a349bdb61843bc121a'});
const ROLES=Object.freeze([
 ['workspace-read-loading-desktop','LOAD_DESKTOP',1440,1000],
 ['workspace-read-loading-phone','LOAD_PHONE',360,640],
 ['workspace-read-error-desktop','ERROR_DESKTOP',1440,1000],
 ['workspace-read-error-phone','ERROR_PHONE',360,640],
]);
const PHASES=Object.freeze(['SEED','INITIAL_OPEN','INITIAL_JOB_FILTER','HOLD_ROUTE_AND_FAILURE_ARM','TAB_TRIGGER_AND_HOLD_OBSERVED','LOADING_DESKTOP','LOADING_PHONE','FIRST_FIXTURE_ABORT_WAIT','FIRST_ERROR_AND_FAILCLOSED','ERROR_DESKTOP','ERROR_PHONE','NAVIGATION_FAILURE_AND_REQUEST','NAVIGATION_FAILCLOSED','UI_RETRY_AND_SETTLE','FINAL_ASSERTIONS','BODY_COMPLETE','PHONE_LOADING_SCROLL_RESTORATION','READ_CAPTURE_CLEANUP','ERROR_CAPTURE_VIEWPORT_RESTORATION']);
const STATES=['NOT_REACHED','FULFILLED','REJECTED','UNAVAILABLE'];
const FAILBRANCH=['BODY_OPERATION','PHONE_LOADING_SCROLL_RESTORATION','READ_CAPTURE_CLEANUP','ERROR_CAPTURE_VIEWPORT_RESTORATION','UNCLASSIFIED'];
const WKEYS=['schema','kind','callbackEntered','bodyCompleted','lastEntered','lastCompleted','firstFailure','phoneLoadingRestore','readCaptureCleanup','errorCaptureViewportRestore','fixtureTeardown','availability'];
const NATIVE=['passed','failed','timedOut','skipped','interrupted'];
const REASONS=new Set('SOURCE_BINDING RESULT_SHAPE ATTACHMENT_CAP ATTACHMENT_SHAPE UNKNOWN_ATTACHMENT DUPLICATE_ATTACHMENT GENERATED_FAILURE_SHAPE BODY_ENCODING PNG_SHAPE WITNESS_MISSING WITNESS_SHAPE WITNESS_UNAVAILABLE EVIDENCE_CONFLICT UNAVAILABLE'.split(' '));
function no(code){const e=new Error();e.code=code;throw e;}
const sha=b=>createHash('sha256').update(b).digest('hex');
// Own plain-data descriptors only; no reading arbitrary accessors/getters or prototype objects.
function data(x){if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))no('ATTACHMENT_SHAPE');const ds=Object.getOwnPropertyDescriptors(x);for(const d of Object.values(ds))if(!Object.hasOwn(d,'value')||!d.enumerable)no('ATTACHMENT_SHAPE');return x;}
function keys(x,expected){data(x);return Object.keys(x).length===expected.length&&expected.every(k=>Object.hasOwn(x,k));}
const scalarInt=(v,n)=>Number.isSafeInteger(v)&&v>=0&&v<=n;
function decode(s,cap){
 if(typeof s!=='string'||s.length===0||s.length%4!==0||s.length>4*Math.ceil(cap/3))no('BODY_ENCODING');
 const first=s.indexOf('='),end=first<0?s.length:first;
 if(first>=0&&(first<s.length-2||s.slice(first)!=='='.repeat(s.length-first)))no('BODY_ENCODING');
 for(let i=0;i<end;i++){const c=s.charCodeAt(i);if(!(c>=65&&c<=90||c>=97&&c<=122||c>=48&&c<=57||c===43||c===47))no('BODY_ENCODING');}
 const b=Buffer.from(s,'base64');if(b.length>cap||b.toString('base64')!==s){b.fill(0);no('BODY_ENCODING');}return b;
}
function witness(text){
 let x;try{x=JSON.parse(text);}catch{no('WITNESS_SHAPE');}
 if(JSON.stringify(x)!==text||!keys(x,WKEYS)||x.schema!==2||x.kind!=='COMP001_FIRST_CHECKPOINT'||x.callbackEntered!==true||typeof x.bodyCompleted!=='boolean'||!PHASES.includes(x.lastEntered)||!(x.lastCompleted===null||PHASES.includes(x.lastCompleted))||x.fixtureTeardown!=='OUTSIDE_BODY_NOT_OBSERVED')no('WITNESS_SHAPE');
 if(!keys(x.phoneLoadingRestore,['mainScroll','pageScroll'])||!keys(x.readCaptureCleanup,['releaseRead','exactUnroute','heldTaskSettlement','viewportRestoration'])||!Object.values(x.phoneLoadingRestore).every(v=>STATES.includes(v))||!Object.values(x.readCaptureCleanup).every(v=>STATES.includes(v))||!STATES.includes(x.errorCaptureViewportRestore))no('WITNESS_SHAPE');
 if(x.availability!=='AVAILABLE_BODY_SNAPSHOT')no('WITNESS_UNAVAILABLE');
 if(x.firstFailure!==null){const f=x.firstFailure;if(!keys(f,['phase','sourceBranch'])||!PHASES.includes(f.phase)||!FAILBRANCH.includes(f.sourceBranch)||f.sourceBranch==='UNCLASSIFIED'||x.bodyCompleted)no('WITNESS_SHAPE');if(f.sourceBranch!=='BODY_OPERATION'&&f.phase!==f.sourceBranch)no('WITNESS_SHAPE');if(f.sourceBranch==='BODY_OPERATION'&&['PHONE_LOADING_SCROLL_RESTORATION','READ_CAPTURE_CLEANUP','ERROR_CAPTURE_VIEWPORT_RESTORATION','BODY_COMPLETE'].includes(f.phase))no('WITNESS_SHAPE');}
 // A cleanup-only first failure requires a rejected original obligation in THAT family.
 if(x.firstFailure!==null){
  const branch=x.firstFailure.sourceBranch;
  const required=branch==='PHONE_LOADING_SCROLL_RESTORATION'?Object.values(x.phoneLoadingRestore)
   :branch==='READ_CAPTURE_CLEANUP'?Object.values(x.readCaptureCleanup)
   :branch==='ERROR_CAPTURE_VIEWPORT_RESTORATION'?[x.errorCaptureViewportRestore]:null;
  if(required!==null&&!required.includes('REJECTED'))no('WITNESS_UNAVAILABLE');
 }
 return {schema:2,kind:'COMP001_FIRST_CHECKPOINT',callbackEntered:true,bodyCompleted:x.bodyCompleted,lastEntered:x.lastEntered,lastCompleted:x.lastCompleted,firstFailure:x.firstFailure===null?null:{phase:x.firstFailure.phase,sourceBranch:x.firstFailure.sourceBranch},phoneLoadingRestore:{mainScroll:x.phoneLoadingRestore.mainScroll,pageScroll:x.phoneLoadingRestore.pageScroll},readCaptureCleanup:{releaseRead:x.readCaptureCleanup.releaseRead,exactUnroute:x.readCaptureCleanup.exactUnroute,heldTaskSettlement:x.readCaptureCleanup.heldTaskSettlement,viewportRestoration:x.readCaptureCleanup.viewportRestoration},errorCaptureViewportRestore:x.errorCaptureViewportRestore,fixtureTeardown:'OUTSIDE_BODY_NOT_OBSERVED',availability:'AVAILABLE_BODY_SNAPSHOT'};
}
function project(result){
 const safe={schema:1,mode:'SOURCE_BOUND_COMPONENT',nativeStatus:'UNRECOGNIZED',retry:null,errorCount:null,stdoutCount:null,stderrCount:null,attachmentCount:null,bodyAvailability:'UNAVAILABLE',unavailableReason:'UNAVAILABLE',firstFailure:null,bodySnapshot:null,pngFacts:[],generatedFailure:{presence:'NOT_OBSERVED',basis:'NAME_MIME_PATH_SHAPE_ONLY_SOURCE_POSSIBLE_NOT_GENERATOR_PROVEN',textRead:false,pathOpened:false},diagnosticAvailable:false,failureLocalization:'UNAVAILABLE',nativePromotion:false,cause:'UNKNOWN',fixtureTeardown:'NOT_OBSERVED',rawRetained:false,acceptanceCredit:0};
 const buffers=[];
 try{
  data(result);if(!NATIVE.includes(result.status)||!scalarInt(result.retry,1)||!Array.isArray(result.errors)||result.errors.length>32||!Array.isArray(result.stdout)||result.stdout.length>32||!Array.isArray(result.stderr)||result.stderr.length>32||!Array.isArray(result.attachments))no('RESULT_SHAPE');
  safe.nativeStatus=result.status;safe.retry=result.retry;safe.errorCount=result.errors.length;safe.stdoutCount=result.stdout.length;safe.stderrCount=result.stderr.length;safe.attachmentCount=result.attachments.length;
  if(result.attachments.length>6)no('ATTACHMENT_CAP');let w=null,generated=false;const slots=new Set();
  for(const a of result.attachments){
   data(a);if(typeof a.name!=='string'||typeof a.contentType!=='string')no('ATTACHMENT_SHAPE');
   if(a.name==='epic15-comp001-first-checkpoint-v1'){
    if(w!==null)no('DUPLICATE_ATTACHMENT');if(generated)no('EVIDENCE_CONFLICT');if(!keys(a,['name','contentType','body'])||a.contentType!=='application/json')no('ATTACHMENT_SHAPE');
    const b=decode(a.body,4096);buffers.push(b);let text;try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b);}catch{no('WITNESS_SHAPE');}w=witness(text);
   }else if(a.name==='error-context'){
    if(generated)no('DUPLICATE_ATTACHMENT');if(!keys(a,['name','contentType','path'])||a.contentType!=='text/markdown'||typeof a.path!=='string'||a.path.length===0||Buffer.byteLength(a.path)>4096||a.path.includes('\0')||result.errors.length===0||!['failed','timedOut','interrupted'].includes(result.status))no('GENERATED_FAILURE_SHAPE');
    generated=true;safe.generatedFailure.presence='RECOGNIZED_SHAPE_ONLY';// Never open, hash, decode or emit path/Markdown.
   }else{
    const role=ROLES.find(r=>r[0]===a.name);if(!role)no('UNKNOWN_ATTACHMENT');if(slots.has(role[1]))no('DUPLICATE_ATTACHMENT');if(w!==null||generated||role!==ROLES[slots.size])no('EVIDENCE_CONFLICT');
    if(!keys(a,['name','contentType','body'])||a.contentType!=='image/png')no('ATTACHMENT_SHAPE');const b=decode(a.body,4194304);buffers.push(b);
    if(b.length<33||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||b.readUInt32BE(8)!==13||b.subarray(12,16).toString('ascii')!=='IHDR'||b.readUInt32BE(16)!==role[2]||b.readUInt32BE(20)!==role[3])no('PNG_SHAPE');
    slots.add(role[1]);safe.pngFacts.push({slot:role[1],width:role[2],height:role[3],bytes:b.length,sha256:sha(b),validation:'SIGNATURE_IHDR_DIMENSIONS_ONLY_NO_PIXEL_OR_CRC_CLAIM',retained:false,viewed:false});
   }
  }
  if(w===null)no('WITNESS_MISSING');
  if(result.status==='skipped')no('EVIDENCE_CONFLICT');
  if(result.status==='passed'&&(result.errors.length!==0||w.bodyCompleted!==true||w.firstFailure!==null||slots.size!==4||generated))no('EVIDENCE_CONFLICT');
  if(w.bodyCompleted&&(w.lastEntered!=='BODY_COMPLETE'||w.lastCompleted!=='BODY_COMPLETE'||slots.size!==4||!Object.values(w.phoneLoadingRestore).every(v=>v==='FULFILLED')||!Object.values(w.readCaptureCleanup).every(v=>v==='FULFILLED')||w.errorCaptureViewportRestore!=='FULFILLED'))no('WITNESS_SHAPE');
  if(!w.bodyCompleted&&w.firstFailure===null)no('WITNESS_UNAVAILABLE');
  safe.bodyAvailability='AVAILABLE_BODY_SNAPSHOT';safe.unavailableReason=null;safe.bodySnapshot=w;safe.firstFailure=w.firstFailure;safe.failureLocalization=result.status==='passed'?'NOT_APPLICABLE':w.firstFailure!==null?'SOURCE_BRANCH_ONLY':'UNAVAILABLE';safe.diagnosticAvailable=result.status==='passed'||w.firstFailure!==null;
  // Failed native + complete body is a valid body-only snapshot, not localized fixture/hook causality.
  return safe;
 }catch(e){safe.unavailableReason=REASONS.has(e?.code)?e.code:'UNAVAILABLE';safe.bodyAvailability='UNAVAILABLE';safe.bodySnapshot=null;safe.firstFailure=null;safe.diagnosticAvailable=false;return safe;}
 finally{for(const b of buffers)b.fill(0);}
}

return Object.freeze({project,witness,ROLES});
})();
const STAGE_PY = "# Run only under the fixed staged-image workflow. Standard input is its Docker cp tar.\nimport hashlib\nimport json\nimport os\nfrom pathlib import Path, PurePosixPath\nimport stat\nimport sys\nimport tarfile\n\nENTRY_LIMIT = 40000\nFILE_LIMIT = 768 * 1024 * 1024\nTOTAL_LIMIT = 4 * 1024 * 1024 * 1024\nCHUNK = 64 * 1024\n\n\ndef clean(value, root_dot=False):\n    if root_dot and value == \".\":\n        return None\n    if value.startswith(\"./\"):\n        value = value[2:]\n    if not value or len(value) > 1024 or any(ord(char) < 32 or ord(char) > 126 or char == \"\\\\\" for char in value):\n        raise ValueError(\"ARCHIVE_PATH\")\n    if any(part in (\"\", \".\", \"..\") or len(part) > 255 for part in value.split(\"/\")):\n        raise ValueError(\"ARCHIVE_PATH\")\n    return value\n\n\ndef safe_relative_target(name, target):\n    if not target or target.startswith(\"/\") or len(target) > 1024 or any(ord(c) < 32 or ord(c) > 126 or c == \"\\\\\" for c in target):\n        raise ValueError(\"ARCHIVE_LINK\")\n    parts = list(PurePosixPath(name).parent.parts)\n    for part in target.split(\"/\"):\n        if part in (\"\", \".\"):\n            continue\n        if part == \"..\":\n            if not parts:\n                raise ValueError(\"ARCHIVE_LINK\")\n            parts.pop()\n        else:\n            parts.append(part)\n    if not parts:\n        raise ValueError(\"ARCHIVE_LINK\")\n\n\ndef copy_file(source, dest, length, mode, creating=True):\n    digest = hashlib.sha256()\n    remaining = length\n    descriptor = None\n    try:\n        if creating:\n            descriptor = os.open(dest, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)\n        while remaining:\n            block = source.read(min(CHUNK, remaining))\n            if not block:\n                raise ValueError(\"ARCHIVE_SHORT\")\n            if descriptor is not None:\n                view = memoryview(block)\n                while view:\n                    view = view[os.write(descriptor, view):]\n            digest.update(block)\n            remaining -= len(block)\n        if source.read(1):\n            raise ValueError(\"ARCHIVE_LONG\")\n        if descriptor is not None:\n            os.fchmod(descriptor, mode)\n    finally:\n        if descriptor is not None:\n            os.close(descriptor)\n    return digest.hexdigest()\n\n\ndef extract(input_stream, stage, receipt_path):\n    if stage.is_symlink() or stage.resolve(strict=True) != stage or not stage.is_dir() or any(stage.iterdir()):\n        raise ValueError(\"ARCHIVE_STAGE\")\n    entries, pending_links = {}, []\n    explicit_root = False\n    total = 0\n    with tarfile.open(fileobj=input_stream, mode=\"r|*\") as archive:\n        for member in archive:\n            name = clean(member.name, root_dot=True)\n            if name is None:\n                if explicit_root or not member.isdir():\n                    raise ValueError(\"ARCHIVE_ROOT\")\n                explicit_root = True\n                continue\n            if len(entries) >= ENTRY_LIMIT or name in entries or member.mode & ~0o777 or member.issparse():\n                raise ValueError(\"ARCHIVE_SHAPE\")\n            if not (member.isdir() or member.isfile() or member.issym()):\n                raise ValueError(\"ARCHIVE_TYPE\")\n            out = stage / name\n            mode = member.mode & 0o777\n            # Directory parents can be implicit during extraction, but every\n            # directory must have an exact archive record at verification.\n            if not member.issym():\n                out.parent.mkdir(parents=True, exist_ok=True, mode=0o700)\n            if member.isdir():\n                out.mkdir(exist_ok=True, mode=0o700)\n                entries[name] = [\"DIR\", mode]\n            elif member.issym():\n                if member.size != 0:\n                    raise ValueError(\"ARCHIVE_LINK\")\n                safe_relative_target(name, member.linkname)\n                pending_links.append((name, member.linkname))\n                entries[name] = [\"LINK\", mode, member.linkname]\n            else:\n                total += member.size\n                if member.size < 0 or member.size > FILE_LIMIT or total > TOTAL_LIMIT:\n                    raise ValueError(\"ARCHIVE_SIZE\")\n                with archive.extractfile(member) as source:\n                    digest = copy_file(source, out, member.size, mode)\n                entries[name] = [\"FILE\", mode, member.size, digest]\n    if not entries:\n        raise ValueError(\"ARCHIVE_EMPTY\")\n    for name in sorted(entries):\n        parent = PurePosixPath(name).parent\n        if parent.parts and entries.get(str(parent), [None])[0] != \"DIR\":\n            raise ValueError(\"ARCHIVE_PARENT\")\n    for name, target in pending_links:\n        link = stage / name\n        if link.exists() or link.is_symlink():\n            raise ValueError(\"ARCHIVE_LINK\")\n        link.symlink_to(target)\n    for name, _ in pending_links:\n        resolved = (stage / name).resolve(strict=True)\n        if resolved == stage or not resolved.is_relative_to(stage) or str(resolved.relative_to(stage)) not in entries:\n            raise ValueError(\"ARCHIVE_LINK\")\n    for name, value in entries.items():\n        if value[0] == \"DIR\":\n            os.chmod(stage / name, value[1], follow_symlinks=False)\n\n    actual = {}\n    for location, directories, files in os.walk(stage, followlinks=False):\n        for name in directories + files:\n            full = Path(location) / name\n            key = str(full.relative_to(stage))\n            info = full.lstat()\n            mode = stat.S_IMODE(info.st_mode)\n            if stat.S_ISLNK(info.st_mode):\n                actual[key] = [\"LINK\", mode, os.readlink(full)]\n            elif stat.S_ISDIR(info.st_mode):\n                actual[key] = [\"DIR\", mode]\n            elif stat.S_ISREG(info.st_mode):\n                descriptor = os.open(full, os.O_RDONLY | os.O_NOFOLLOW)\n                with os.fdopen(descriptor, \"rb\") as source:\n                    actual[key] = [\"FILE\", mode, info.st_size, copy_file(source, full, info.st_size, mode, False)]\n            else:\n                raise ValueError(\"ARCHIVE_ON_DISK\")\n    if actual != entries:\n        raise ValueError(\"ARCHIVE_ON_DISK\")\n    with receipt_path.open(\"x\", encoding=\"utf-8\") as file:\n        json.dump({\"version\": 1, \"entries\": actual}, file, ensure_ascii=True, separators=(\",\", \":\"), sort_keys=True)\n\n\nif __name__ == \"__main__\":\n    try:\n        if len(sys.argv) != 3:\n            raise ValueError(\"ARCHIVE_ARGV\")\n        extract(sys.stdin.buffer, Path(sys.argv[1]), Path(sys.argv[2]))\n    except Exception:\n        sys.exit(1)\n";

const SUPERVISOR_PY = "# Native-only hosted Linux session/subreaper supervisor. No PID/name/port/global inventory.\nimport ctypes\nimport errno\nimport json\nimport os\nimport selectors\nimport signal\nimport subprocess\nimport sys\nimport time\n\nINTERRUPTED = False\n\ndef interrupt(_signal, _frame):\n    global INTERRUPTED\n    INTERRUPTED = True\n\nCAP = 8 * 1024 * 1024\nNATIVE_TIMEOUT = 840\n\ndef hosted(env, platform):\n    return (platform == \"linux\" and env.get(\"CI\") == \"true\" and env.get(\"GITHUB_ACTIONS\") == \"true\"\n            and env.get(\"RUNNER_ENVIRONMENT\") == \"github-hosted\"\n            and env.get(\"GITHUB_JOB\") == \"comp001-checkpoint\" and env.get(\"GITHUB_RUN_ATTEMPT\") == \"1\"\n            and env.get(\"GITHUB_REF\") == \"refs/heads/codex/diagnostic-e15-comp001-phone-scroll-20261203\")\n\ndef parse_stat(raw):\n    tail = raw[raw.rfind(\")\") + 2:].split()\n    if len(tail) < 20:\n        raise ValueError(\"STAT_UNAVAILABLE\")\n    return {\"state\": tail[0], \"parent\": int(tail[1]), \"group\": int(tail[2]), \"session\": int(tail[3]), \"birth\": int(tail[19])}\n\nclass Kernel:\n    def __init__(self):\n        self.pid = os.getpid()\n    def prepare(self):\n        if not hosted(os.environ, sys.platform) or not hasattr(os, \"pidfd_open\") or not hasattr(signal, \"pidfd_send_signal\"):\n            raise RuntimeError(\"CAPABILITY_UNAVAILABLE\")\n        libc = ctypes.CDLL(None, use_errno=True)\n        value = ctypes.c_int()\n        if libc.prctl(36, 1, 0, 0, 0) != 0 or libc.prctl(37, ctypes.byref(value), 0, 0, 0) != 0 or value.value != 1:\n            raise RuntimeError(\"SUBREAPER_UNAVAILABLE\")\n        if self.children(self.pid):\n            raise RuntimeError(\"INITIAL_CHILDREN_UNAVAILABLE\")\n    def children(self, pid):\n        with open(f\"/proc/{pid}/task/{pid}/children\", \"r\", encoding=\"ascii\") as stream:\n            raw = stream.read(8193)\n        if len(raw) > 8192:\n            raise RuntimeError(\"CHILD_LIST_BOUND\")\n        return [int(x) for x in raw.split()]\n    def info(self, pid):\n        with open(f\"/proc/{pid}/stat\", \"r\", encoding=\"utf-8\", errors=\"replace\") as stream:\n            raw = stream.read(8193)\n        if len(raw) > 8192:\n            raise RuntimeError(\"STAT_BOUND\")\n        return parse_stat(raw)\n    def open(self, pid):\n        return os.pidfd_open(pid, 0)\n    def send(self, fd, sig):\n        signal.pidfd_send_signal(fd, sig, None, 0)\n    def close(self, fd):\n        os.close(fd)\n    def reap(self, pid):\n        os.waitpid(pid, os.WNOHANG)\n\nclass OwnedScope:\n    def __init__(self, kernel, root):\n        self.kernel, self.root = kernel, root\n        self.records, self.groups = {}, set()\n        self.coverage = True\n    def scan(self):\n        queue, seen = [self.kernel.pid], set()\n        while queue:\n            parent = queue.pop()\n            if parent in seen:\n                continue\n            seen.add(parent)\n            if len(seen) > 129:\n                self.coverage = False\n                return\n            try:\n                children = self.kernel.children(parent)\n            except (FileNotFoundError, ProcessLookupError):\n                continue\n            except Exception:\n                self.coverage = False\n                continue\n            for pid in children:\n                try:\n                    info = self.kernel.info(pid)\n                    if info[\"parent\"] != parent:\n                        continue  # Reparent race is rescanned from the subreaper root.\n                    identity = (pid, info[\"birth\"])\n                    if identity not in self.records:\n                        if len(self.records) >= 128:\n                            self.coverage = False\n                            return\n                        fd = self.kernel.open(pid)\n                        try:\n                            again = self.kernel.info(pid)\n                        except Exception:\n                            self.kernel.close(fd)\n                            raise\n                        if again[\"birth\"] != info[\"birth\"] or again[\"parent\"] != parent:\n                            self.kernel.close(fd)\n                            continue\n                        self.records[identity] = fd\n                    self.groups.add((info[\"session\"], info[\"group\"]))\n                    queue.append(pid)\n                except (FileNotFoundError, ProcessLookupError):\n                    continue\n                except Exception:\n                    self.coverage = False\n    def signal_owned(self, sig):\n        sent = False\n        for (pid, birth), fd in list(self.records.items()):\n            try:\n                info = self.kernel.info(pid)\n                if info[\"birth\"] == birth and info[\"state\"] != \"Z\":\n                    self.kernel.send(fd, sig)  # pidfd, not a racy PID or unowned process-group number.\n                    sent = True\n            except (FileNotFoundError, ProcessLookupError):\n                pass\n            except OSError as error:\n                if error.errno != errno.ESRCH:\n                    self.coverage = False\n            except Exception:\n                self.coverage = False\n        return sent\n    def reap_adopted(self):\n        try:\n            for pid in self.kernel.children(self.kernel.pid):\n                if pid != self.root:\n                    try:\n                        self.kernel.reap(pid)\n                    except (ChildProcessError, ProcessLookupError):\n                        pass\n        except Exception:\n            self.coverage = False\n    def empty(self):\n        try:\n            return self.coverage and not self.kernel.children(self.kernel.pid)\n        except Exception:\n            self.coverage = False\n            return False\n    def close(self):\n        closed = True\n        for fd in self.records.values():\n            try:\n                self.kernel.close(fd)\n            except Exception:\n                self.coverage = False\n                closed = False\n        return closed\n\nSTAGE_WORDS = (\n    \"before-marked-setup\", \"login-open\", \"login-ready\", \"login-submit\", \"login-destination\", \"create-page\",\n    \"create-open\", \"create-input\", \"create-context-ready\", \"create-submit\", \"editor-destination\", \"editor-visible\", \"outside-setup\",\n)\nSAFE_LINES = tuple((\"E35_8_STAGE \" + name + \" FAIL\").encode(\"ascii\") for name in STAGE_WORDS)\nSAFE_LINES += tuple(json.dumps({\"event\": \"calendar_feed.response\", \"status\": status}, separators=(\",\", \":\")).encode(\"ascii\") for status in (200, 404, 429, 503))\n\nclass Pipes:\n    def __init__(self, child):\n        self.selector = selectors.DefaultSelector()\n        self.streams = [child.stdout, child.stderr]\n        self.counts, self.overflow, self.eof = [0, 0], [False, False], [False, False]\n        self.markers, self.partial = [b\"\", b\"\"], [False, False]\n        self.emitted = 0\n        for index, stream in enumerate(self.streams):\n            os.set_blocking(stream.fileno(), False)\n            self.selector.register(stream, selectors.EVENT_READ, index)\n    def pump(self, wait):\n        if not self.selector.get_map():\n            time.sleep(wait)\n            return\n        for key, _ in self.selector.select(wait):\n            index = key.data\n            amount = 65536 if self.overflow[index] else max(1, min(65536, CAP - self.counts[index] + 1))\n            try:\n                chunk = os.read(key.fileobj.fileno(), amount)\n            except BlockingIOError:\n                continue\n            if not chunk:\n                self.selector.unregister(key.fileobj)\n                key.fileobj.close()\n                self.eof[index] = True\n            else:\n                if self.counts[index] + len(chunk) > CAP:\n                    self.overflow[index] = True\n                self.counts[index] = min(CAP, self.counts[index] + len(chunk))\n                for offset, line in enumerate(chunk.split(b\"\\n\")):\n                    if offset:\n                        if not self.partial[index] and self.markers[index].rstrip(b\"\\r\") in SAFE_LINES and self.emitted < 32:\n                            stream = sys.stdout if index == 0 else sys.stderr\n                            stream.write(self.markers[index].rstrip(b\"\\r\").decode(\"ascii\") + \"\\n\")\n                            stream.flush()\n                            self.emitted += 1\n                        self.markers[index], self.partial[index] = b\"\", False\n                    if not self.partial[index]:\n                        if len(line) + len(self.markers[index]) <= 128:\n                            self.markers[index] += line\n                        else:\n                            self.markers[index], self.partial[index] = b\"\", True\n    def drained(self):\n        return all(self.eof)\n    def close(self):\n        closed = True\n        for stream in self.streams:\n            try:\n                stream.close()\n            except Exception:\n                closed = False\n        try:\n            self.selector.close()\n        except Exception:\n            closed = False\n        return closed\n\ndef supervise(kernel, launch, pipes_factory=Pipes, clock=time.monotonic):\n    receipt = {\"schemaVersion\": 1, \"mechanism\": \"LINUX_SESSION_SUBREAPER_PIDFD_V1\", \"subreaperEnabled\": False,\n               \"nativeLaunched\": False, \"ownSessionVerified\": False, \"rootReaped\": False,\n               \"nativeExitCode\": None, \"nativeSignal\": None, \"nativeTimedOut\": False,\n               \"stdoutOverflow\": False, \"stderrOverflow\": False, \"stdoutBytes\": 0, \"stderrBytes\": 0,\n               \"terminationRequested\": False, \"killEscalated\": False, \"residualAtNativeExit\": False,\n               \"ownedGroupsObserved\": 0, \"birthIdentitiesObserved\": 0, \"coverageComplete\": False,\n               \"ownedDescendantsSettled\": False, \"pipesDrained\": False, \"handlesClosed\": False,\n               \"failure\": \"NONE\"}\n    child = pipes = scope = None\n    try:\n        kernel.prepare()\n        receipt[\"subreaperEnabled\"] = True\n        start = clock()\n        child = launch()\n        receipt[\"nativeLaunched\"] = True\n        scope = OwnedScope(kernel, child.pid)\n        pipes = pipes_factory(child)\n        first = kernel.info(child.pid)\n        receipt[\"ownSessionVerified\"] = first[\"session\"] == child.pid and first[\"group\"] == child.pid\n        if not receipt[\"ownSessionVerified\"]:\n            raise RuntimeError(\"CONTAINMENT_UNAVAILABLE\")\n        while True:\n            scope.scan()\n            scope.reap_adopted()\n            status = child.poll()\n            if clock() - start >= NATIVE_TIMEOUT:\n                receipt[\"nativeTimedOut\"] = True\n                receipt[\"failure\"] = \"TIMEOUT\"\n                break\n            if status is not None:\n                receipt[\"residualAtNativeExit\"] = not scope.empty()\n                break\n            if INTERRUPTED:\n                receipt[\"failure\"] = \"SUPERVISOR_INTERRUPTED\"\n                break\n            if not scope.coverage:\n                receipt[\"failure\"] = \"CONTAINMENT_UNAVAILABLE\"\n                break\n            if any(pipes.overflow):\n                receipt[\"failure\"] = \"STDIO_LIMIT\"\n                break\n            if clock() - start >= NATIVE_TIMEOUT:\n                receipt[\"nativeTimedOut\"] = True\n                receipt[\"failure\"] = \"TIMEOUT\"\n                break\n            pipes.pump(min(0.02, max(0, NATIVE_TIMEOUT - (clock() - start))))\n    except Exception:\n        receipt[\"failure\"] = \"CONTAINMENT_UNAVAILABLE\" if child else \"CAPABILITY_OR_SPAWN_UNAVAILABLE\"\n    finally:\n        if child is not None:\n            if scope is None:\n                scope = OwnedScope(kernel, child.pid)\n            end, quiet = clock() + 6, 0\n            term_end = end - 4\n            while clock() < end:\n                scope.scan()\n                scope.reap_adopted()\n                status = child.poll()\n                if clock() < term_end:\n                    receipt[\"terminationRequested\"] = scope.signal_owned(signal.SIGTERM) or receipt[\"terminationRequested\"]\n                else:\n                    receipt[\"killEscalated\"] = scope.signal_owned(signal.SIGKILL) or receipt[\"killEscalated\"]\n                if pipes is not None:\n                    try:\n                        pipes.pump(0.02)\n                    except Exception:\n                        receipt[\"failure\"] = \"DRAIN_UNAVAILABLE\"\n                else:\n                    time.sleep(0.02)\n                if status is not None and scope.empty() and pipes is not None and pipes.drained():\n                    quiet += 1\n                    if quiet >= 2:\n                        break\n                else:\n                    quiet = 0\n            status = child.poll()\n            receipt[\"rootReaped\"] = status is not None\n            receipt[\"nativeExitCode\"] = status if status is not None and status >= 0 else None\n            receipt[\"nativeSignal\"] = (\"SIGTERM\" if status == -15 else \"SIGKILL\" if status == -9 else \"OTHER\") if status is not None and status < 0 else None\n            receipt[\"ownedDescendantsSettled\"] = receipt[\"rootReaped\"] and scope.empty()\n            receipt[\"ownedGroupsObserved\"] = len(scope.groups)\n            receipt[\"birthIdentitiesObserved\"] = len(scope.records)\n            if pipes is not None:\n                receipt[\"stdoutBytes\"], receipt[\"stderrBytes\"] = pipes.counts\n                receipt[\"stdoutOverflow\"], receipt[\"stderrOverflow\"] = pipes.overflow\n                receipt[\"pipesDrained\"] = pipes.drained()\n                pipes_closed = pipes.close()\n            else:\n                pipes_closed = True\n                for stream in [child.stdout, child.stderr]:\n                    try:\n                        stream.close()\n                    except Exception:\n                        pipes_closed = False\n            scope_closed = scope.close()\n            receipt[\"coverageComplete\"] = scope.coverage\n            receipt[\"handlesClosed\"] = pipes_closed and scope_closed\n        if receipt[\"nativeTimedOut\"]:\n            receipt[\"failure\"] = \"TIMEOUT\"\n        elif receipt[\"stdoutOverflow\"] or receipt[\"stderrOverflow\"]:\n            receipt[\"failure\"] = \"STDIO_LIMIT\"\n        elif INTERRUPTED:\n            receipt[\"failure\"] = \"SUPERVISOR_INTERRUPTED\"\n        elif receipt[\"failure\"] == \"NONE\":\n            if not receipt[\"ownedDescendantsSettled\"]:\n                receipt[\"failure\"] = \"DESCENDANTS_UNSETTLED\"\n            elif not receipt[\"pipesDrained\"]:\n                receipt[\"failure\"] = \"DRAIN_UNAVAILABLE\"\n            elif not receipt[\"handlesClosed\"]:\n                receipt[\"failure\"] = \"HANDLE_CLOSURE_UNAVAILABLE\"\n            elif receipt[\"nativeExitCode\"] != 0:\n                receipt[\"failure\"] = \"ROOT_NONZERO\"\n    return receipt\n\ndef main():\n    env = os.environ\n    if len(sys.argv) != 1 or not hosted(env, sys.platform):\n        return 1\n    folder, temp = env.get(\"COMP001_OUTPUT_SCOPE\"), env.get(\"RUNNER_TEMP\")\n    if not folder or not temp or os.path.realpath(folder) != folder or os.path.dirname(folder) != temp or not os.path.basename(folder).startswith(\"comp001-private-\"):\n        return 1\n    run_owner = env.get(\"GITHUB_RUN_ID\", \"\") + \":1:comp001-checkpoint\"\n    if env.get(\"CALENDAR_FEED_CI_DISPOSABLE_STACK\") != run_owner or not env.get(\"GITHUB_RUN_ID\", \"\").isdigit():\n        return 1\n    command = [\"pnpm\", \"exec\", \"playwright\", \"test\", \"tests/e2e/scheduling-views.atdd.e2e.spec.ts\",\n               \"--project=chromium\", \"--grep\", \"15[.]1-COMP-001 AC3 observed real read transport failure hides stale/empty/count until retry\", \"--retries=1\", \"--workers=1\",\n               \"--config\", os.path.join(folder, \"comp001.config.ts\")]\n    def launch():\n        kernel = Kernel()\n        with open(os.path.join(folder, \"supervisor-owner.json\"), \"x\", encoding=\"ascii\") as output:\n            json.dump({\"pid\": kernel.pid, \"birth\": kernel.info(kernel.pid)[\"birth\"], \"runOwner\": run_owner}, output, separators=(\",\", \":\"))\n        return subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,\n                                start_new_session=True, close_fds=True, bufsize=0)\n    signal.signal(signal.SIGTERM, interrupt)\n    signal.signal(signal.SIGINT, interrupt)\n    receipt = supervise(Kernel(), launch)\n    with open(os.path.join(folder, \"supervision.json\"), \"x\", encoding=\"ascii\") as output:\n        json.dump(receipt, output, separators=(\",\", \":\"))\n    return 0 if receipt[\"failure\"] == \"NONE\" else 1\n\nif __name__ == \"__main__\":\n    try:\n        sys.exit(main())\n    except Exception:\n        sys.exit(1)\n";


const BASE = "2faa312ce82ab4a62a9c8a95e2f963fae9a4c51d";
export const REF = "refs/heads/codex/diagnostic-e15-comp001-phone-scroll-20261203";
const IMAGE_REPO = "mcr.microsoft.com/playwright";
const IMAGE = IMAGE_REPO + ":v1.61.1-noble@sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48";
const INDEX_DIGEST = IMAGE.split("@")[1];
const CORE_PIN = "6be5c2ea035554e9b184b1dbc7aa5e7f1fb428dd1b5c202022858dcfae9bee27";
const BROWSER_VERSION = "149.0.7827.55";
const IMAGE_PLATFORM = "linux/amd64";
const SELECTOR = "chromium-headless-shell";
const LAUNCH_ENV_FORBIDDEN = [
  "PW_TEST_CONNECT_WS_ENDPOINT", "PW_TEST_CONNECT_HEADERS", "PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH",
  "PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS", "PLAYWRIGHT_HOST_PLATFORM_OVERRIDE", "SELENIUM_REMOTE_URL",
  "LD_PRELOAD", "LD_LIBRARY_PATH", "NODE_OPTIONS", "PWDEBUG", "DEBUG",
];
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const oci = value => typeof value === "string" && /^sha256:[a-f0-9]{64}$/.test(value);
const owner = env => env.GITHUB_RUN_ID + ":1:comp001-checkpoint";
const negate = () => { throw Error("COMP001_PROVENANCE_UNAVAILABLE"); };

export function acceptHosted(env, platform = process.platform) {
  if (platform !== "linux" || env.GITHUB_ACTIONS !== "true" || env.CI !== "true" || env.RUNNER_ENVIRONMENT !== "github-hosted"
      || env.GITHUB_EVENT_NAME !== "push" || env.GITHUB_REF !== REF || env.GITHUB_RUN_ATTEMPT !== "1" || env.GITHUB_JOB !== "comp001-checkpoint"
      || env.GITHUB_SHA === BASE || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") || !/^\d+$/.test(env.GITHUB_RUN_ID ?? "")
      || !isAbsolute(env.RUNNER_TEMP ?? "") || !isAbsolute(env.GITHUB_WORKSPACE ?? "")
      || env.VERCEL || env.VERCEL_ENV || env.CALENDAR_FEED_CI_BROWSER_SUITE !== undefined
      || env.CALENDAR_FEED_CI_FOCUSED_EXPECTED_SHA !== undefined || env.CALENDAR_FEED_CI_FOCUSED_CHECKPOINT !== undefined
      || env.CALENDAR_FEED_CI_DISPOSABLE_STACK !== owner(env) || LAUNCH_ENV_FORBIDDEN.some(key => Object.hasOwn(env, key))) negate();
  currentSource(env);
}
function acceptPath(parent, child) {
  return typeof child === "string" && isAbsolute(parent) && resolve(parent) === parent && resolve(child) === child
    && child.startsWith(parent + "/");
}
function readManifestBytes(bytes, expected) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > 1_000_000 || !oci(expected)) negate();
  const actual = data => "sha256:" + sha(data) === expected;
  const candidate = actual(bytes) ? bytes
    : bytes.at(-1) === 10 && actual(bytes.subarray(0, -1)) ? bytes.subarray(0, -1) : null;
  if (!candidate) negate();
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(candidate));
}
export function selectStageManifest(index, indexDigest = INDEX_DIGEST) {
  const decoded = readManifestBytes(index, indexDigest);
  if (!Array.isArray(decoded.manifests) || decoded.manifests.length > 32) negate();
  const variants = decoded.manifests.filter(item => item.platform?.os === "linux" && item.platform?.architecture === "amd64" && !item.platform.variant);
  if (variants.length !== 1 || !oci(variants[0].digest) || !Number.isSafeInteger(variants[0].size) || variants[0].size <= 0) negate();
  return variants[0].digest;
}
export function exactStageContainer(container, { id, imageRef, imageId, runOwner }) {
  return !!container && digest(id) && oci(imageId) && container.Id === id && container.Image === imageId
    && container.Config?.Image === imageRef && container.Config?.Labels?.["kopplas.ci.comp001-stage-owner"] === runOwner
    && container.State?.Status === "created" && container.State?.Running === false
    && container.State?.StartedAt === "0001-01-01T00:00:00Z" && container.RestartCount === 0;
}
function capture(command, args, timeout, maxBuffer = 1_000_000, env = process.env) {
  return execFileSync(command, args, { timeout, maxBuffer, stdio: ["ignore", "pipe", "ignore"], env });
}
function inspectSingle(args) {
  const data = JSON.parse(capture("docker", args, 15_000));
  if (!Array.isArray(data) || data.length !== 1) negate();
  return data[0];
}
function scopePath(env) {
  return resolve(env.RUNNER_TEMP, "comp001-checkpoint-stage");
}
async function matchScope(env, scope) {
  if (!acceptPath(env.RUNNER_TEMP, scope) || await realpath(scope) !== scope
      || (await lstat(scope)).mode & 0o077 || await realpath(env.GITHUB_WORKSPACE) !== process.cwd()) negate();
}
async function archiveCopy(containerId, helper, tree, manifest) {
  const child = spawn("docker", ["cp", containerId + ":/ms-playwright/.", "-"], { stdio: ["ignore", "pipe", "ignore"] });
  const receiver = spawn("/usr/bin/python3", [helper, tree, manifest], { stdio: ["pipe", "ignore", "ignore"] });
  const wait = item => new Promise(resolveExit => {
    item.once("error", () => resolveExit(false));
    item.once("close", (code, signal) => resolveExit(code === 0 && signal === null));
  });
  const pump = pipeline(child.stdout, receiver.stdin).then(() => true, () => false);
  const own = [wait(child), wait(receiver), pump];
  let expired = false;
  const timeout = setTimeout(() => { expired = true; child.kill(); receiver.kill(); }, 180_000);
  try {
    const settled = await Promise.all(own);
    if (expired || settled.some(value => value !== true)) negate();
  } finally { clearTimeout(timeout); }
}
async function hashPath(path) {
  const before = await stat(path);
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const actual = await fd.stat();
    if (!actual.isFile() || !sameInode(before, actual) || actual.size < 1 || actual.size > 768 * 1024 * 1024) negate();
    const digest = createHash("sha256");
    for await (const chunk of fd.createReadStream({ autoClose: false })) digest.update(chunk);
    const after = await fd.stat();
    if (!sameInode(actual, after) || after.size !== actual.size || after.mtimeMs !== actual.mtimeMs) negate();
    return { digest: digest.digest("hex"), stat: actual };
  } finally { await fd.close(); }
}
function sameInode(left, right) { return left.ino === right.ino && left.dev === right.dev; }

async function stage(env) {
  acceptHosted(env);
  if (Object.hasOwn(env, "PLAYWRIGHT_BROWSERS_PATH") || Object.hasOwn(env, "COMP001_OUTPUT_SCOPE")) negate();
  const scope = scopePath(env);
  await mkdir(scope, { mode: 0o700 });
  await matchScope(env, scope);
  const index = capture("docker", ["buildx", "imagetools", "inspect", "--raw", IMAGE], 30_000);
  const platformManifest = selectStageManifest(index);
  const imageRef = IMAGE_REPO + "@" + platformManifest;
  const platform = readManifestBytes(capture("docker", ["buildx", "imagetools", "inspect", "--raw", imageRef], 30_000), platformManifest);
  const imageId = platform.config?.digest;
  if (!oci(imageId) || !Array.isArray(platform.layers) || !platform.layers.length || platform.layers.length > 48
      || platform.layers.some(layer => !oci(layer.digest))) negate();
  capture("docker", ["pull", "--platform", IMAGE_PLATFORM, imageRef], 240_000);
  const image = inspectSingle(["image", "inspect", imageRef]);
  if (image.Id !== imageId || image.Os !== "linux" || image.Architecture !== "amd64" || !image.RepoDigests?.includes(imageRef)) negate();
  const id = capture("docker", ["create", "--platform", IMAGE_PLATFORM, "--label", "kopplas.ci.comp001-stage-owner=" + owner(env),
    imageRef, "/bin/true"], 20_000).toString("utf8").trim();
  if (!digest(id)) negate();
  const expected = { id, imageRef, imageId, runOwner: owner(env) };
  await writeFile(join(scope, "created-only.json"), JSON.stringify(expected), { flag: "wx", mode: 0o600 });
  if (!exactStageContainer(inspectSingle(["inspect", id]), expected)) negate();
  const tree = join(scope, "browsers"), manifest = join(scope, "manifest.json"), helper = join(scope, "archive.py");
  await mkdir(tree, { mode: 0o700 });
  await writeFile(helper, STAGE_PY, { flag: "wx", mode: 0o600 });
  await archiveCopy(id, helper, tree, manifest);
  if (!exactStageContainer(inspectSingle(["inspect", id]), expected)) negate();
  const inspected = await readBounded(manifest, 8_000_000);
  if (!inspected) negate();
  await writeFile(join(scope, "stage-ready.json"), JSON.stringify({
    indexDigest: INDEX_DIGEST, platformManifest, imageId, imageRef, tree, manifestHash: sha(inspected),
    runOwner: owner(env), id, stageNeverStarted: true,
  }), { flag: "wx", mode: 0o600 });
}
function installed() {
  const fromTest = createRequire(requireHere.resolve("@playwright/test/package.json"));
  const fromPlaywright = createRequire(fromTest.resolve("playwright/package.json"));
  const packagePath = fromPlaywright.resolve("playwright-core/package.json");
  const metadata = JSON.parse(readFileSync(packagePath, "utf8"));
  const corePath = join(dirname(packagePath), "lib/coreBundle.js");
  if (metadata.version !== "1.61.1" || sha(readFileSync(corePath)) !== CORE_PIN) negate();
  return requireHere(corePath);
}
async function readStage(env) {
  const scope = scopePath(env);
  await matchScope(env, scope);
  const receipt = await readFixedObject(join(scope, "stage-ready.json"), 4096);
  if (!exact(receipt, ["indexDigest", "platformManifest", "imageId", "imageRef", "tree", "manifestHash", "runOwner", "id", "stageNeverStarted"])
      || receipt.indexDigest !== INDEX_DIGEST || !oci(receipt.platformManifest) || !oci(receipt.imageId)
      || receipt.imageRef !== IMAGE_REPO + "@" + receipt.platformManifest || receipt.runOwner !== owner(env)
      || receipt.tree !== join(scope, "browsers") || await realpath(receipt.tree) !== receipt.tree
      || !digest(receipt.id) || !digest(receipt.manifestHash) || receipt.stageNeverStarted !== true) negate();
  const bytes = await readBounded(join(scope, "manifest.json"), 8_000_000);
  if (!bytes || sha(bytes) !== receipt.manifestHash) negate();
  return { receipt, manifest: JSON.parse(bytes.toString("utf8")) };
}



export const TITLE = '[P1] 15.1-COMP-001 AC3 observed real read transport failure hides stale/empty/count until retry';
export const FILE = 'tests/e2e/scheduling-views.atdd.e2e.spec.ts';
export const GREP = '15[.]1-COMP-001 AC3 observed real read transport failure hides stale/empty/count until retry';
export const SELECTED_ARGS = ['exec','playwright','test',FILE,'--project=chromium','--grep',GREP,'--retries=1','--workers=1'];
const WITNESS = 'comp001-checkpoint-closed.json';
const MAX = 131072;
const OUTCOMES = ['passed','failed','timedOut','skipped','interrupted'];
const SCOPE_FAILURES = ['NONE','CAPABILITY_OR_SPAWN_UNAVAILABLE','CONTAINMENT_UNAVAILABLE','DESCENDANTS_UNSETTLED','DRAIN_UNAVAILABLE','HANDLE_CLOSURE_UNAVAILABLE','SUPERVISOR_INTERRUPTED','TIMEOUT','STDIO_LIMIT','ROOT_NONZERO'];
const SUPERVISOR_KEYS = ['schemaVersion','mechanism','subreaperEnabled','nativeLaunched','ownSessionVerified','rootReaped','nativeExitCode','nativeSignal','nativeTimedOut','stdoutOverflow','stderrOverflow','stdoutBytes','stderrBytes','terminationRequested','killEscalated','residualAtNativeExit','ownedGroupsObserved','birthIdentitiesObserved','coverageComplete','ownedDescendantsSettled','pipesDrained','handlesClosed','failure'];
const boundedInteger = (v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const exact = (v,keys)=>!!v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join()===keys.slice().sort().join()&&Object.values(Object.getOwnPropertyDescriptors(v)).every(d=>Object.hasOwn(d,'value')&&d.enumerable);
const choose = (v,choices,fallback='unknown')=>choices.includes(v)?v:fallback;
function invalid(){throw Error('COMP001_CLOSED_UNAVAILABLE');}
function unavailable(){return {status:'unavailable',caseStatus:'unknown',globalErrorCount:null,attempts:[]};}
export function projectNative(report){
 try{
  let selected=null,count=0;
  function visit(s,depth){
   if(++count>32||depth>10||!Array.isArray(s?.specs)||(s.suites!==undefined&&!Array.isArray(s.suites)))invalid();
   for(const spec of s.specs){
    if(selected||spec?.title!==TITLE||!['tests/e2e/scheduling-views.atdd.e2e.spec.ts','scheduling-views.atdd.e2e.spec.ts'].includes(spec.file)||spec.line!==1915||!Array.isArray(spec.tests)||spec.tests.length!==1)invalid();
    selected=spec.tests[0];
   }
   for(const child of s.suites??[])visit(child,depth+1);
  }
  if(!Array.isArray(report?.errors)||report.errors.length>32||!Array.isArray(report.suites))invalid();
  for(const s of report.suites)visit(s,0);
  if(!selected||selected.projectName!=='chromium'||selected.expectedStatus!=='passed'||!['expected','unexpected','flaky','skipped'].includes(selected.status)||!Array.isArray(selected.results)||selected.results.length<1||selected.results.length>2)invalid();
  const attempts=[];
  for(const [index,result] of selected.results.entries()){
   if(result.retry!==index||!OUTCOMES.includes(result.status)||!Array.isArray(result.errors)||result.errors.length>32||!Array.isArray(result.stdout)||result.stdout.length>32||!Array.isArray(result.stderr)||result.stderr.length>32||!Array.isArray(result.attachments)||result.attachments.length>10000||result.status==='passed'&&result.errors.length!==0)invalid();
   attempts.push(component.project(result));
  }
  const statuses=attempts.map(a=>a.nativeStatus);
  if(selected.status==='expected'&&(statuses.length!==1||statuses[0]!=='passed')||selected.status==='flaky'&&(statuses.length!==2||statuses[0]==='passed'||statuses[1]!=='passed')||selected.status==='unexpected'&&!statuses.some(s=>['failed','timedOut','interrupted'].includes(s))||selected.status==='unexpected'&&statuses.includes('passed')||selected.status==='skipped'&&statuses.some(s=>s!=='skipped'))invalid();
  return {status:'available',caseStatus:selected.status,globalErrorCount:report.errors.length,attempts};
 }catch{return unavailable();}
}
const RUNTIME_KEYS=['runnerExit','launches','keyOutcome','keyDeleted','dbClosed','custodyRetained','supervisorExit','nativeExit','nativeSignal','failureCount','nativeScope','physicalShutdown','authAbsence'];
const ATTEMPT_KEYS=['schema','mode','nativeStatus','retry','errorCount','stdoutCount','stderrCount','attachmentCount','bodyAvailability','unavailableReason','firstFailure','bodySnapshot','pngFacts','generatedFailure','diagnosticAvailable','failureLocalization','nativePromotion','cause','fixtureTeardown','rawRetained','acceptanceCredit'];
const REASONS=['SOURCE_BINDING','RESULT_SHAPE','ATTACHMENT_CAP','ATTACHMENT_SHAPE','UNKNOWN_ATTACHMENT','DUPLICATE_ATTACHMENT','GENERATED_FAILURE_SHAPE','BODY_ENCODING','PNG_SHAPE','WITNESS_MISSING','WITNESS_SHAPE','WITNESS_UNAVAILABLE','EVIDENCE_CONFLICT','UNAVAILABLE'];
function validateAttempt(a,index){
 if(!exact(a,ATTEMPT_KEYS)||a.schema!==1||a.mode!=='SOURCE_BOUND_COMPONENT'||!OUTCOMES.includes(a.nativeStatus)||a.retry!==index||!boundedInteger(a.errorCount,0,32)||!boundedInteger(a.stdoutCount,0,32)||!boundedInteger(a.stderrCount,0,32)||!Number.isSafeInteger(a.attachmentCount)||a.attachmentCount<0||a.attachmentCount>10000||!['AVAILABLE_BODY_SNAPSHOT','UNAVAILABLE'].includes(a.bodyAvailability)||typeof a.diagnosticAvailable!=='boolean'||!['SOURCE_BRANCH_ONLY','UNAVAILABLE','NOT_APPLICABLE'].includes(a.failureLocalization)||a.nativePromotion!==false||a.cause!=='UNKNOWN'||a.fixtureTeardown!=='NOT_OBSERVED'||a.rawRetained!==false||a.acceptanceCredit!==0||!Array.isArray(a.pngFacts)||a.pngFacts.length>4)invalid();
 if(a.nativeStatus==='passed'&&a.errorCount!==0)invalid();
 for(const [i,p]of a.pngFacts.entries()){
  const role=component.ROLES[i];
  if(!exact(p,['slot','width','height','bytes','sha256','validation','retained','viewed'])||p.slot!==role[1]||p.width!==role[2]||p.height!==role[3]||!boundedInteger(p.bytes,33,4194304)||!digest(p.sha256)||p.validation!=='SIGNATURE_IHDR_DIMENSIONS_ONLY_NO_PIXEL_OR_CRC_CLAIM'||p.retained!==false||p.viewed!==false)invalid();
 }
 if(!exact(a.generatedFailure,['presence','basis','textRead','pathOpened'])||!['NOT_OBSERVED','RECOGNIZED_SHAPE_ONLY'].includes(a.generatedFailure.presence)||a.generatedFailure.basis!=='NAME_MIME_PATH_SHAPE_ONLY_SOURCE_POSSIBLE_NOT_GENERATOR_PROVEN'||a.generatedFailure.textRead!==false||a.generatedFailure.pathOpened!==false)invalid();
 if(a.bodyAvailability==='UNAVAILABLE'){
  if(!REASONS.includes(a.unavailableReason)||a.bodySnapshot!==null||a.firstFailure!==null||a.diagnosticAvailable!==false||a.failureLocalization!=='UNAVAILABLE')invalid();
 }else{
  const w=component.witness(JSON.stringify(a.bodySnapshot));
  if(a.attachmentCount>6||a.unavailableReason!==null||JSON.stringify(a.firstFailure)!==JSON.stringify(w.firstFailure)||a.nativeStatus==='skipped')invalid();
  if(w.bodyCompleted&&(w.lastEntered!=='BODY_COMPLETE'||w.lastCompleted!=='BODY_COMPLETE'||a.pngFacts.length!==4||!Object.values(w.phoneLoadingRestore).every(v=>v==='FULFILLED')||!Object.values(w.readCaptureCleanup).every(v=>v==='FULFILLED')||w.errorCaptureViewportRestore!=='FULFILLED'))invalid();
  if(!w.bodyCompleted&&w.firstFailure===null)invalid();
  if(a.nativeStatus==='passed'&&(!w.bodyCompleted||w.firstFailure!==null||a.generatedFailure.presence!=='NOT_OBSERVED'))invalid();
  if(a.failureLocalization!==(a.nativeStatus==='passed'?'NOT_APPLICABLE':w.firstFailure?'SOURCE_BRANCH_ONLY':'UNAVAILABLE')||a.diagnosticAvailable!==(a.nativeStatus==='passed'||w.firstFailure!==null))invalid();
 }
}
function validateNative(n){
 if(!exact(n,['status','caseStatus','globalErrorCount','attempts'])||!Array.isArray(n.attempts))invalid();
 if(n.status==='unavailable'){
  if(n.caseStatus!=='unknown'||n.globalErrorCount!==null||n.attempts.length!==0)invalid();return;
 }
 if(n.status!=='available'||!['expected','unexpected','flaky','skipped'].includes(n.caseStatus)||!boundedInteger(n.globalErrorCount,0,32)||n.attempts.length<1||n.attempts.length>2)invalid();
 n.attempts.forEach(validateAttempt);
 const s=n.attempts.map(a=>a.nativeStatus);
 if(n.caseStatus==='expected'&&(s.length!==1||s[0]!=='passed')||n.caseStatus==='flaky'&&(s.length!==2||s[0]==='passed'||s[1]!=='passed')||n.caseStatus==='unexpected'&&(!s.some(x=>['failed','timedOut','interrupted'].includes(x))||s.includes('passed'))||n.caseStatus==='skipped'&&s.some(x=>x!=='skipped'))invalid();
}
function validateRuntime(r){
 if(!exact(r,RUNTIME_KEYS)||![0,1,'unknown'].includes(r.runnerExit)||![0,1].includes(r.launches)||!['not-attempted','rollback-confirmed','deleted-confirmed','unverified','unknown'].includes(r.keyOutcome)||!(r.supervisorExit==='unknown'||boundedInteger(r.supervisorExit,0,255))||!(r.nativeExit==='unknown'||boundedInteger(r.nativeExit,0,255))||![null,'SIGTERM','SIGKILL','OTHER','unknown'].includes(r.nativeSignal)||r.nativeSignal!==null&&r.nativeExit!=='unknown'||r.nativeScope==='UNKNOWN'&&(r.nativeExit!=='unknown'||r.nativeSignal!=='unknown')||(r.failureCount!=='unknown'&&!boundedInteger(r.failureCount,0,65))||!['SETTLED','SETTLED_WITH_FAILURE','UNKNOWN'].includes(r.nativeScope)||r.physicalShutdown!=='unknown'||r.authAbsence!=='unknown'||[r.keyDeleted,r.dbClosed,r.custodyRetained].some(v=>typeof v!=='boolean')||r.keyDeleted!==(r.keyOutcome==='deleted-confirmed')||r.launches===0&&(r.supervisorExit!=='unknown'||r.nativeExit!=='unknown'||r.nativeSignal!=='unknown'||r.nativeScope!=='UNKNOWN'))invalid();
}
export function encodeClosed(native,runtime,ephemeralRemoved,source){
 validateNative(native);validateRuntime(runtime);
 if(typeof ephemeralRemoved!=='boolean'||!exact(source,['base','head','testBlob','runnerSha256','workflowSha256'])||source.base!==BASE||!/^[a-f0-9]{40}$/.test(source.head)||source.head===BASE||source.testBlob!=='21c8625224eeeef545aeb4260cab045993a9bd97'||!digest(source.runnerSha256)||!digest(source.workflowSha256))invalid();
 const nativePassed=runtime.nativeExit===0&&native.status==='available'&&['expected','flaky'].includes(native.caseStatus)&&native.globalErrorCount===0;
 const diagnosticQualified=nativePassed&&native.caseStatus==='expected'&&native.attempts[0].diagnosticAvailable&&runtime.runnerExit===0&&runtime.supervisorExit===0&&runtime.nativeExit===0&&runtime.nativeSignal===null&&runtime.launches===1&&runtime.failureCount===0&&runtime.keyDeleted&&runtime.dbClosed&&!runtime.custodyRetained&&runtime.nativeScope==='SETTLED'&&ephemeralRemoved;
 const value={schema:2,kind:'COMP001_ONE_LEAF_CHECKPOINT',source,native,runtime,ephemeralRemoved,nativePassed,diagnosticQualified,acceptance:0,cause:'UNKNOWN'};
 const b=Buffer.from(JSON.stringify(value)+'\n');if(b.length>MAX)invalid();return b;
}
export function decodeClosed(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>MAX||bytes.subarray(0,3).equals(Buffer.from([239,187,191])))invalid();
 const v=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));
 if(!exact(v,['schema','kind','source','native','runtime','ephemeralRemoved','nativePassed','diagnosticQualified','acceptance','cause']))invalid();
 if(!bytes.equals(encodeClosed(v.native,v.runtime,v.ephemeralRemoved,v.source)))invalid();return v;
}
function currentSource(env){
 const cwd=env.GITHUB_WORKSPACE;
 const readGit=args=>capture('git',args,10000).toString('utf8').trim();
 if(readGit(['rev-parse','HEAD'])!==env.GITHUB_SHA||readGit(['rev-list','--parents','-n','1','HEAD'])!==env.GITHUB_SHA+' '+BASE||readGit(['rev-parse','HEAD:'+FILE])!=='21c8625224eeeef545aeb4260cab045993a9bd97'||readGit(['status','--porcelain','--untracked-files=no'])!=='')negate();
 if(sha(readFileSync(join(cwd,FILE)))!=='e5b6d57b1f532b14b1de788986de9905d0a95ffd4db0970f222430337c047232')negate();
 return {base:BASE,head:env.GITHUB_SHA,testBlob:'21c8625224eeeef545aeb4260cab045993a9bd97',runnerSha256:sha(readFileSync(join(cwd,'scripts/diagnostics/comp001-checkpoint-hosted-runner.mjs'))),workflowSha256:sha(readFileSync(join(cwd,'.github/workflows/epic-15-comp001-checkpoint.yml')))};
}
export function projectScope(value) {
  if (!exact(value, SUPERVISOR_KEYS) || value.schemaVersion !== 1 || value.mechanism !== "LINUX_SESSION_SUBREAPER_PIDFD_V1") return "UNKNOWN";
  const booleans = ["subreaperEnabled","nativeLaunched","ownSessionVerified","rootReaped","nativeTimedOut","stdoutOverflow","stderrOverflow",
    "terminationRequested","killEscalated","residualAtNativeExit","coverageComplete","ownedDescendantsSettled","pipesDrained","handlesClosed"];
  if (booleans.some(key => typeof value[key] !== "boolean") || !SCOPE_FAILURES.includes(value.failure)
      || ![null, "SIGTERM", "SIGKILL", "OTHER"].includes(value.nativeSignal)
      || (value.nativeExitCode !== null && !boundedInteger(value.nativeExitCode, 0, 255))
      || !boundedInteger(value.ownedGroupsObserved, 0, 129) || !boundedInteger(value.birthIdentitiesObserved, 0, 128)
      || !boundedInteger(value.stdoutBytes, 0, 8_388_608) || !boundedInteger(value.stderrBytes, 0, 8_388_608)) return "UNKNOWN";
  if (["subreaperEnabled","nativeLaunched","ownSessionVerified","rootReaped","coverageComplete","ownedDescendantsSettled","pipesDrained","handlesClosed"].some(key => !value[key])) return "UNKNOWN";
  if (["nativeTimedOut","stdoutOverflow","stderrOverflow","terminationRequested","killEscalated","residualAtNativeExit"].some(key => value[key])
      || value.nativeSignal !== null || !value.ownedGroupsObserved || !value.birthIdentitiesObserved) return "SETTLED_WITH_FAILURE";
  return value.failure === "NONE" && value.nativeExitCode === 0 ? "SETTLED" : "SETTLED_WITH_FAILURE";
}
/** The original native verdict belongs to the validated inner supervision receipt. */
export function projectOriginalNative(supervision) {
  const scope = projectScope(supervision);
  if (scope === "UNKNOWN") return { scope, nativeExit: "unknown", nativeSignal: "unknown" };
  return {
    scope,
    nativeExit: supervision.nativeSignal === null && boundedInteger(supervision.nativeExitCode, 0, 255)
      ? supervision.nativeExitCode : "unknown",
    nativeSignal: supervision.nativeSignal,
  };
}
export function projectRuntime(receipt, code, launches, supervision) {
  const original = projectOriginalNative(supervision);
  return {
    runnerExit: choose(code, [0, 1]), launches,
    keyOutcome: choose(receipt?.keyOutcome, ["not-attempted","rollback-confirmed","deleted-confirmed","unverified"]),
    keyDeleted: receipt?.keyDeleted === true, dbClosed: receipt?.dbClosed === true, custodyRetained: receipt?.custody !== null,
    supervisorExit: Array.isArray(receipt?.childExitCodes) && receipt.childExitCodes.length === 1
      ? (boundedInteger(receipt.childExitCodes[0], 0, 255) ? receipt.childExitCodes[0] : "unknown") : "unknown",
    nativeExit: original.nativeExit, nativeSignal: original.nativeSignal,
    failureCount: Array.isArray(receipt?.failures) ? Math.min(receipt.failures.length, 65) : "unknown",
    nativeScope: original.scope, physicalShutdown: "unknown", authAbsence: "unknown",
  };
}
async function readBounded(path, maximum, fixedSize = true) {
  let handle, bytes;
  try {
    const expected = await lstat(path);
    if (!expected.isFile() || (fixedSize && (expected.size < 1 || expected.size > maximum))) return undefined;
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const actual = await handle.stat();
    if (!actual.isFile() || !sameInode(actual, expected) || actual.size !== expected.size) return undefined;
    bytes = Buffer.alloc((fixedSize ? actual.size : maximum) + 1);
    let at = 0;
    while (at < bytes.length) {
      const result = await handle.read(bytes, at, bytes.length - at, null);
      if (!result.bytesRead) break;
      at += result.bytesRead;
    }
    if (at < 1 || at > maximum || (fixedSize && at !== actual.size)) return undefined;
    return Buffer.from(bytes.subarray(0, at));
  } finally { bytes?.fill(0); await handle?.close(); }
}
async function readFixedObject(path, size) {
  let bytes;
  try {
    bytes = await readBounded(path, size);
    return bytes ? JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) : undefined;
  } catch { return undefined; }
  finally { bytes?.fill(0); }
}
export function configSource(cwd, folder) {
  return "import base from " + JSON.stringify(join(cwd, "playwright.config.ts")) + ";\n"
    + "const cwd = " + JSON.stringify(cwd) + ";\n"
    + "const duration = Array.isArray(base.reporter) ? base.reporter.filter(r=>Array.isArray(r)&&r[0]===\"./tests/e2e/ci-duration-budget-reporter.ts\") : [];\n"
    + "if(duration.length!==1||duration[0][1]?.maxMs!==800000) throw Error(\"COMP001_DURATION_REPORTER_UNAVAILABLE\");\n"
    + "export default { ...base, reporter:[[cwd+\"/tests/e2e/ci-duration-budget-reporter.ts\",duration[0][1]],[\"json\"]], testDir:" + JSON.stringify(join(cwd, "tests/e2e"))
    + ", preserveOutput:\"never\", outputDir:" + JSON.stringify(join(folder, "output"))
    + ", globalSetup:base.globalSetup.map(p=>cwd+\"/\"+p), globalTeardown:cwd+\"/\"+base.globalTeardown,"
    + " webServer:{...base.webServer,cwd}, use:{...base.use,headless:true,trace:\"off\",video:\"off\",screenshot:\"off\"} };\n";
}
/** Require the exact inner scope disposition before the retained outer runtime settles. */
export function bindOwnedScope(handle, readScope, reflect, onSettled) {
  let scope = "UNKNOWN";
  const done = handle.done.then(async result => {
    const supervision = await readScope();
    scope = projectScope(supervision);
    reflect(scope, supervision);
    return result.code === 0 && scope !== "SETTLED" ? { ...result, code: 1 } : result;
  });
  return { ...handle, done, async stop() {
    const stopped = await handle.stop();
    await done;
    if (scope === "UNKNOWN" || stopped?.forced || stopped?.signal) throw Error("COMP001_SCOPE_DISPOSAL_UNVERIFIED");
    onSettled();
    return stopped;
  } };
}

function operationBinding(env) {
  return {
    version: 1, runOwner: owner(env), source: env.GITHUB_SHA,
    config: sha(readFileSync(join(env.GITHUB_WORKSPACE, "supabase/config.toml"))),
  };
}
function equalBinding(given, expected) {
  return exact(given, Object.keys(expected)) && Object.keys(expected).every(key => given[key] === expected[key]);
}
function exclusiveReceipt(path, value) {
  const descriptor = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { writeFileSync(descriptor, JSON.stringify(value)); fsyncSync(descriptor); }
  finally { closeSync(descriptor); }
}
async function stackIntent(env) {
  acceptHosted(env);
  await readStage(env);
  exclusiveReceipt(join(scopePath(env), "stack-intent.json"), operationBinding(env));
}
export function dependencyStopAdmitted(expected, intent, attempt, disposal) {
  if (!equalBinding(intent, expected)) return false;
  if (attempt === null) return true; // Exact confirmed absence, not read failure.
  return equalBinding(attempt, expected) && exact(disposal, [...Object.keys(expected), "scope", "outerSettled"])
    && equalBinding(Object.fromEntries(Object.keys(expected).map(key => [key, disposal[key]])), expected)
    && ["SETTLED", "SETTLED_WITH_FAILURE"].includes(disposal.scope) && disposal.outerSettled === true;
}
async function stopStack(env) {
  acceptHosted(env);
  const scope = scopePath(env);
  await matchScope(env, scope);
  const expected = operationBinding(env);
  const intent = await readFixedObject(join(scope, "stack-intent.json"), 4096);
  const attemptPath = join(scope, "probe-native-intent.json");
  let attempt;
  try {
    await lstat(attemptPath);
    attempt = await readFixedObject(attemptPath, 4096);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
    attempt = null;
  }
  const disposal = attempt === null ? undefined : await readFixedObject(join(scope, "probe-disposal.json"), 4096);
  if (!dependencyStopAdmitted(expected, intent, attempt, disposal)) negate();
  capture("supabase", ["stop"], 60_000);
}
async function run(env) {
  acceptHosted(env);
  if (Object.hasOwn(env, "PLAYWRIGHT_BROWSERS_PATH") || Object.hasOwn(env, "COMP001_OUTPUT_SCOPE")) negate();
  const { receipt } = await readStage(env);
  if (!exactStageContainer(inspectSingle(["inspect", receipt.id]), {
    id: receipt.id, imageRef: receipt.imageRef, imageId: receipt.imageId, runOwner: receipt.runOwner,
  })) negate();
  const binding = operationBinding(env);
  const ownScope = scopePath(env);
  if (!equalBinding(await readFixedObject(join(ownScope, "stack-intent.json"), 4096), binding)) negate();
  const cwd = process.cwd();
  const folder = await mkdtemp(join(env.RUNNER_TEMP, "comp001-private-"));
  await matchScope(env, folder);
  const config = join(folder, "comp001.config.ts"), nativePath = join(folder, "native.json");
  const script = join(folder, "supervisor.py"), supervisionReceiptPath = join(folder, "supervision.json");
  const source = currentSource(env);
  let native = unavailable(), lifecycle = projectRuntime(undefined, undefined, 0, undefined);
  let ephemeralRemoved = false, launches = 0, outcome = "UNKNOWN", settledOuter = false, supervision;
  try {
    await writeFile(config, configSource(cwd, folder), { flag: "wx", mode: 0o600 });
    await writeFile(script, SUPERVISOR_PY, { flag: "wx", mode: 0o600 });
    const childEnv = { ...env, PLAYWRIGHT_BROWSERS_PATH: receipt.tree, COMP001_OUTPUT_SCOPE: folder,
      PLAYWRIGHT_JSON_OUTPUT_NAME: nativePath };
    const { runCalendarFeedRuntime, launchOwned, BROWSER_ARGS } = await import("../ci/with-calendar-feed-runtime.mjs");
    const result = await runCalendarFeedRuntime({ mode: "browser", env: childEnv, cwd }, {
      launch(command, args, currentEnv, observe) {
        assert.equal(launches, 0); assert.equal(command, "pnpm"); assert.deepEqual(args, BROWSER_ARGS);
        exclusiveReceipt(join(ownScope, "probe-native-intent.json"), binding);
        launches = 1;
        // Original launchOwned owns the outer group. Its key/dependency
        // settlement is gated on the inner session/subreaper receipt.
        const handle = launchOwned("/usr/bin/python3", [script], currentEnv, cwd, observe);
        return bindOwnedScope(handle, () => readFixedObject(supervisionReceiptPath, 4096),
          (scope, observed) => { outcome = scope; supervision = observed; }, () => {
            exclusiveReceipt(join(ownScope, "probe-disposal.json"), { ...binding, scope: outcome, outerSettled: true });
            settledOuter = true;
          });
      },
    });
    if (settledOuter) native = projectNative(await readFixedObject(nativePath, 64 * 1024 * 1024));
    lifecycle = projectRuntime(result.receipt, result.exitCode, launches, supervision);
  } catch {
    // All raw errors stay private; a missing awaited receipt never passes.
    lifecycle = projectRuntime(undefined, undefined, launches > 0 ? 1 : 0, supervision);
  } finally {
    if (launches === 0 || settledOuter) {
      try { await rm(folder, { recursive: true, force: false }); ephemeralRemoved = true; }
      catch { /* Exact private ephemeral-report folder only. */ }
    }
  }
  const bytes = encodeClosed(native, lifecycle, ephemeralRemoved, source);
  await writeFile(join(env.RUNNER_TEMP, WITNESS), bytes, { flag: "wx", mode: 0o600 });
  process.exitCode = Number.isSafeInteger(lifecycle.supervisorExit) && lifecycle.supervisorExit !== 0 ? lifecycle.supervisorExit : decodeClosed(bytes).diagnosticQualified ? 0 : 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const action = process.argv[2];
  const noExtras = process.argv.length <= 3;
  const task = noExtras && action === "--stage" ? stage(process.env)
    : noExtras && action === "--stack-intent" ? stackIntent(process.env)
    : noExtras && action === "--stop-stack" ? stopStack(process.env)
    : noExtras && action === undefined ? run(process.env) : Promise.reject(Error("COMP001_ARGUMENT_REFUSED"));
  task.catch(() => { console.error("comp001-checkpoint-control-unavailable"); process.exitCode = 1; });
}
