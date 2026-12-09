/** Fixed owned startup diagnostic component. Importing never starts a workload. */
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {StringDecoder} from 'node:string_decoder';
import {createRequire} from 'node:module';
import {lstatSync,realpathSync,constants,openSync,fstatSync,readSync,closeSync} from 'node:fs';
import {join,posix,resolve} from 'node:path';

const plans=new WeakMap();
const LIMIT=240000,STDIO_CAP=8*1024*1024,OUTPUT_CAP=2048;
const defaults={BROWSER:'none',FORCE_COLOR:'1',DEBUG_COLORS:'1'};
const pins={
 common:['node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/lib/common/index.js','f06ef2600a7ec53a67dc86e3f3ef809b7df3d81a848f5cad35a81675f531a321',262144],
 runner:['node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/lib/runner/index.js','42772378ebad5d2387726d02d377721112edbdde99d495c1259855ddb701b08e',524288],
 core:['node_modules/.pnpm/playwright-core@1.61.1/node_modules/playwright-core/lib/coreBundle.js','6be5c2ea035554e9b184b1dbc7aa5e7f1fb428dd1b5c202022858dcfae9bee27',4194304],
};
const buildMarkerPins=[["node_modules/next/dist/cli/next-build.js","1a8c0895db27ea589ab12483cef1a4a2c2e7aa76f0ca0dd0d1db12e62e135407",32768],["node_modules/next/dist/lib/typescript/diagnosticFormatter.js","3df7ca7a824674ec3821b569aadd1e7a01df0fc0dc95e230ba640a72c0edcad9",32768],["node_modules/next/dist/build/webpack-build/impl.js","421731ea3b8122fb42321462bb8b0556b635976a14f163860449e4ce0f729f72",32768]];

const buildProgressPins=[
 ["node_modules/next/dist/build/index.js","2799d2454917571699b37390caf74242ff0ba41ec696a5480b3d392916530ce8",262144],
 ["node_modules/next/dist/build/type-check.js","09ccafabe63cde0bed5c9a4233efb0f055984ab9244e65449d5c3e59bbee0743",16384],
 ["node_modules/next/dist/build/spinner.js","be1c8c897dee1b0ee241eb8b8797440c7e80467ffd218475b6e3a3bd5d2faade",16384],
 ["node_modules/next/dist/build/output/log.js","fb7f9b2b2e88fc6a83b129b8d7f133b4af8a1251ae3ba288f2d0b1b463a1fee3",8192],
 ["node_modules/next/dist/build/duration-to-string.js","1bec8197f6e80b899aba6b6d24d2ea8016c039bd89274fc6bdd5f26424e1a61a",8192],
 ["node_modules/next/dist/lib/picocolors.js","201b2901a817fdefb6a6bddfb2da36a8360374606463f147e1022a7893c62366",16384],
 ["node_modules/next/dist/server/config.js","7824da4f810a6912a85f922ef572d1881f90693413ce6eb6ea69aaabb9fa240a",131072],
 ["node_modules/next/dist/server/config-shared.js","cc8b6197fd97a12b0d9257c9d7d4288347053fc8712b021d03c3bfad7a19cdd3",32768],
 ["node_modules/next/dist/export/worker.js","d86fa62d245e1c5420f21ba1bd39c99690ab2451983f729a0957f6fc4a2a72d9",32768],
];

const sha=b=>createHash('sha256').update(b).digest('hex');
const need=v=>{if(!v)throw Error('P6_STARTUP_REFUSED');};
const safe=p=>typeof p==='string'&&p.length<=4096&&p.startsWith('/')&&posix.normalize(p)===p&&/^\/[A-Za-z0-9._/-]+$/.test(p)&&!p.includes('//');
const sameEnv=(a,b)=>{const keys=Object.keys(a).sort();return keys.length===Object.keys(b).length&&keys.every(k=>typeof a[k]==='string'&&a[k]===b[k]);};
const identity=s=>['dev','ino','size','mtimeNs','ctimeNs','mode','uid'].map(k=>String(s[k])).join(':');
function exactBytes(file,cap,ownedMode){
 let fd,buffer;
 try{
  const before=lstatSync(file,{bigint:true});need(before.isFile()&&before.size>0&&before.size<=BigInt(cap));
  if(ownedMode!==undefined){need(Number(before.mode&0o777n)===ownedMode);if(process.platform==='linux')need(Number(before.uid)===process.getuid());}
  fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW);need(identity(fstatSync(fd,{bigint:true}))===identity(before));
  buffer=Buffer.alloc(Number(before.size)+1);let at=0;
  while(at<buffer.length){const n=readSync(fd,buffer,at,buffer.length-at,null);if(!n)break;at+=n;}
  need(at===Number(before.size)&&identity(fstatSync(fd,{bigint:true}))===identity(before)&&identity(lstatSync(file,{bigint:true}))===identity(before));
  return Buffer.from(buffer.subarray(0,at));
 }finally{buffer?.fill(0);if(fd!==undefined)closeSync(fd);}
}

/** Pinned official APIs; module loading only, no config/hooks/processes/browser. */
export function loadPinnedPlaywright(workspace){
 need(typeof workspace==='string');const req=createRequire(join(workspace,'package.json')),loaded={};
 for(const [name,[rel,pin,cap]]of Object.entries(pins)){
  const file=join(workspace,rel),canonical=realpathSync(file);need(canonical===resolve(file));
  const raw=exactBytes(file,cap);try{need(sha(raw)===pin);}finally{raw.fill(0);}
  loaded[name]=req(file);
  const final=exactBytes(file,cap);try{need(sha(final)===pin&&realpathSync(file)===canonical);}finally{final.fill(0);}
 }
 need(typeof loaded.common.configLoader?.loadConfig==='function'&&typeof loaded.common.configLoader?.resolveConfigLocation==='function'
   &&typeof loaded.runner.webServer==='function'&&typeof loaded.core.utils?.launchProcess==='function');
 return Object.freeze({loadConfig:loaded.common.configLoader.loadConfig,resolveConfigLocation:loaded.common.configLoader.resolveConfigLocation,
   webServer:loaded.runner.webServer,launchProcess:loaded.core.utils.launchProcess});
}

/** Called only after original owner/runtime/source/scope admission, on its existing
 * exact generated config. The official loader does not execute setup or tests. */
export async function loadOwnedConfig({apis,configPath,folder,expectedConfigSource}){
 need(safe(folder)&&configPath===posix.join(folder,'p6.config.ts')&&typeof expectedConfigSource==='string'&&Buffer.byteLength(expectedConfigSource)<=32768);
 need(realpathSync(folder)===folder&&realpathSync(configPath)===configPath);
 const before=lstatSync(configPath,{bigint:true});
 const raw=exactBytes(configPath,32768,0o600);try{need(raw.equals(Buffer.from(expectedConfigSource)));}finally{raw.fill(0);}
 const loaded=await apis.loadConfig(apis.resolveConfigLocation(configPath),{});
 const after=lstatSync(configPath,{bigint:true});need(identity(after)===identity(before));
 const final=exactBytes(configPath,32768,0o600);try{need(final.equals(Buffer.from(expectedConfigSource)));}finally{final.fill(0);}
 return loaded;
}

/** No caller-supplied command: three exact commands must reconstruct the existing
 * generated webServer command byte for byte. Opaque plans keep env values private. */
export function makeStartupPlan({workspace,folder,node,env,loaded,optionalLoad}){
 need(safe(workspace)&&safe(folder)&&safe(node)&&/^p6-auth-private-[A-Za-z0-9]+$/.test(posix.basename(folder)));
 need(env&&Object.values(env).every(x=>typeof x==='string')&&env.CI==='true'&&env.RUNNER_ENVIRONMENT==='github-hosted'
   &&env.PLAYWRIGHT_TEST==='1'&&env.GITHUB_WORKSPACE===workspace&&safe(env.RUNNER_TEMP)&&posix.dirname(folder)===env.RUNNER_TEMP&&Array.isArray(loaded?.webServers)&&loaded.webServers.length===1);
 const options=loaded.webServers[0];need(options.cwd===workspace&&options.url==='http://127.0.0.1:3100'&&options.timeout===LIMIT&&options.reuseExistingServer===false
   &&options.port===undefined&&options.wait===undefined&&options.gracefulShutdown===undefined&&options.ignoreHTTPSErrors===undefined&&options.stdout===undefined&&options.stderr===undefined);
 need(options.env&&Object.values(options.env).every(x=>typeof x==='string')
   &&(options.env.PLAYWRIGHT_TEST===undefined||options.env.PLAYWRIGHT_TEST==='1'));
 const build="'"+node+"' node_modules/next/dist/bin/next build";
 const overlay="'"+node+"' "+JSON.stringify(posix.join(workspace,'tests/support/p6-response-overlay.cjs'))+' prepare';
 let start="'"+node+"' --require ./tests/support/job-events-fetch-fault.cjs node_modules/next/dist/bin/next start --port 3100";
 if(optionalLoad){need(optionalLoad.directory===folder&&/^[a-f0-9]{32}$/.test(optionalLoad.nonce));
  start=start.replace(' --require ./tests/support/job-events-fetch-fault.cjs ',' --require ./tests/support/p6-emitted-load-identity.cjs --require ./tests/support/job-events-fetch-fault.cjs ');
  need(options.env.P6_EMITTED_LOAD_IDENTITY==='1'&&options.env.P6_LOAD_IDENTITY_DIRECTORY===folder&&options.env.P6_LOAD_IDENTITY_NONCE===optionalLoad.nonce);
 }else need(options.env.P6_EMITTED_LOAD_IDENTITY===undefined);
 need(options.env.P6_RESPONSE_ORDER_ENABLED==='1'&&options.env.P6_ORDER_DIRECTORY===folder);
 need(options.command===[build,overlay,start].join(' && '));
 const buildRequire=createRequire(join(workspace,'package.json'));
 for(const [rel,pin,cap]of [...buildMarkerPins,...buildProgressPins]){const requested=rel.slice('node_modules/'.length),file=buildRequire.resolve(requested);
  need(typeof file==='string'&&file.length<=4096&&posix.normalize(file)===file&&file.startsWith(workspace+'/node_modules/.pnpm/')&&realpathSync(file)===file);
  const raw=exactBytes(file,cap);try{need(sha(raw)===pin&&realpathSync(file)===file&&buildRequire.resolve(requested)===file);}finally{raw.fill(0);}}
 const plan=Object.freeze({kind:'P6_FIXED_STARTUP_PLAN'});
 plans.set(plan,{workspace,env:{...env},options:{...options,env:{...options.env}},commands:[build,overlay,start],
  dotenvLoaderVerified:verifiedDotenvLoader(workspace,buildRequire)});return plan;
}

const phaseRow=(phase,outcome='NOT_RUN')=>({phase,outcome});
const empty=()=>({schema:4,kind:'P6_BUILD_ONLY_CLOSED',scope:'FIXED_OWNED_BUILD_COMMAND',caseExecution:'NOT_RUN',
 rows:['BUILD','OVERLAY_PREPARE','PRELOADED_START'].map(p=>phaseRow(p)),startupStop:'NOT_STARTED',completion:'REFUSED',
 buildEvidence:{exitCode:null,markers:[],stream:'NOT_CAPTURED',lastPhase:'UNKNOWN',failureFamily:'UNKNOWN',excerpts:unavailableExcerpts('UNSETTLED')},physicalCleanup:'UNVERIFIED_BY_COMPONENT',acceptance:0});
const natural=['NOT_RUN','EXIT_ZERO','EXIT_NONZERO','SIGNALLED','TIMED_OUT','LAUNCH_REFUSED','STDIO_LIMIT','UNKNOWN'];
const markerNames=['BUILD_ERROR_OCCURRED','COMPILE_FAILED','TYPE_ERROR'];
/** Fixed source-qualified text presence only, never a causal assertion. Neither raw
 * lines nor arguments leave this transient bounded line recognizer. */
export function createBuildMarkerCollector(){
 const decoders=[new StringDecoder('utf8'),new StringDecoder('utf8')],pending=['',''],discard=[false,false],pendingBytes=[0,0],found=new Set();let lost=false,closed=false;
 function line(s){const clean=s.replace(/\x1b\[[0-9;]*m/g,'').replace(/\r$/,'');
  if(clean==='> Build error occurred')found.add('BUILD_ERROR_OCCURRED');
  if(clean==='Failed to compile.')found.add('COMPILE_FAILED');
  if(clean.startsWith('Type error: '))found.add('TYPE_ERROR');
 }
 function text(i,s){for(const c of s){if(c==='\n'){if(!discard[i])line(pending[i]);pending[i]='';pendingBytes[i]=0;discard[i]=false;}
  else if(!discard[i]){if(pendingBytes[i]+Buffer.byteLength(c)>4096){pending[i]='';discard[i]=true;lost=true;}else{pending[i]+=c;pendingBytes[i]+=Buffer.byteLength(c);}}}}
 return Object.freeze({feed(i,chunk){need(!closed&&(i===0||i===1)&&(typeof chunk==='string'||Buffer.isBuffer(chunk)));text(i,decoders[i].write(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk)));},
  finish(flushTail=false){need(typeof flushTail==='boolean');if(!closed){for(let i=0;i<2;i++){const tail=decoders[i].end();if(flushTail&&!lost){text(i,tail);if(!discard[i]&&pending[i])line(pending[i]);}pending[i]='';pendingBytes[i]=0;}closed=true;}return markerNames.filter(k=>found.has(k));},truncated(){return lost;}});
}

const phaseNames=['UNKNOWN','OPTIMIZED_BUILD_STARTED','COMPILE_COMPLETED','TYPESCRIPT_STARTED','PAGE_DATA_STARTED'];
const failureFamilies=['UNKNOWN','NEXT_CONFIG_LOAD_ERROR','PRERENDER_EARLY_EXIT'];
const framePrefix=/^\[pid=[1-9][0-9]{0,9}\]\[(out|err)\] /;
const infoPrefixes=['  ','\x1b[37m\x1b[1m \x1b[22m\x1b[39m '];
const eventPrefixes=['✓ ','\x1b[32m\x1b[1m✓\x1b[22m\x1b[39m '];
const errorPrefixes=['⨯ ','\x1b[31m\x1b[1m⨯\x1b[22m\x1b[39m '];
const compileLine=/^Compiled successfully in (?:[0-9]{1,6}ms|[0-9]{1,6}(?:\.[0-9])?s|[0-9]{1,6}\.[0-9]min)$/;
const collectLine=/^Collecting page data using (?:1 worker|(?:[2-9]|[1-9][0-9]{1,5}) workers) \.\.\.$/;
const configLoadLine='Failed to load next.config.ts, see more info here https://nextjs.org/docs/messages/next-config-error';
const prerenderExitLine=/^Export encountered an error on \/[A-Za-z0-9_./~%()[\]@+-]{0,192}(?:: \/[A-Za-z0-9_./~%()[\]@+-]{0,192})?, exiting the build\.$/;
const unobservedPhase=()=>({lastPhase:'UNKNOWN',failureFamily:'UNKNOWN'});

function afterPrefix(text,prefixes){
 for(const prefix of prefixes)if(text.startsWith(prefix))return text.slice(prefix.length);
 return '';
}

/** Read only Playwright's framed pipe lines. Keep enums and an order bit, never text, PID or route. */
function createBuildPhaseObserver(){
 let phase=0,failure='UNKNOWN',contradiction=false;
 function advance(next){
  const valid=next===phase+1||(next===4&&phase===2); // Type checking can be configured off.
  if(!valid||failure!=='UNKNOWN')contradiction=true;
  else phase=next;
 }
 function recordFailure(next,requiredPhase){
  if(phase!==requiredPhase||failure!=='UNKNOWN')contradiction=true;
  else failure=next;
 }
 return {
  observe(frame){
   if(contradiction||typeof frame!=='string'||frame.length>512)return;
   const prefix=framePrefix.exec(frame);
   if(!prefix)return;
   const text=frame.slice(prefix[0].length);
   if(/[\r\n]/.test(text))return;
   if(prefix[1]==='out'){
    const info=afterPrefix(text,infoPrefixes);
    if(info==='Creating an optimized production build ...')advance(1);
    else if(compileLine.test(afterPrefix(text,eventPrefixes)))advance(2);
    else if(info==='Running TypeScript ...')advance(3);
    else if(collectLine.test(info))advance(4);
   }else if(afterPrefix(text,errorPrefixes)===configLoadLine){
    recordFailure('NEXT_CONFIG_LOAD_ERROR',0);
   }else if(prerenderExitLine.test(text)){
    recordFailure('PRERENDER_EARLY_EXIT',4);
   }
  },
  closed(outcome){
   if(contradiction||!['EXIT_ZERO','EXIT_NONZERO'].includes(outcome)||(failure!=='UNKNOWN'&&outcome!=='EXIT_NONZERO'))return unobservedPhase();
   return{lastPhase:phaseNames[phase],failureFamily:failure};
  }
 };
}


// Fixed public diagnostic words. Every output word is a value from this map, never a raw substring.
const excerptWords=new Map((
 'a all an and app at be before build builder building by cache call cannot check checking client code collect collecting compile compiled compiler compiling configuration connect connection could create data declaration default dependencies dependency directory does during empty end error errors expected export failed failure file find for found from generated generation has import importing in incompatible initialize input internal invalid is it load loading matching missing module modules must next no not null object of on only open or output package page parse path plugin production project property properties read reading render request required resolve resolving response returned route running server should source start static stopped supported syntax target than the then this timed timeout to tool transpile turbopack type types typescript unable unexpected undefined unknown unreadable unsupported use used using validation value verify version was when where with without worker workers wrong write'
).split(' ').map(word=>[word,word]));
const excerptMask='[redacted]',excerptRule='PUBLIC_DIAGNOSTIC_WORDS_V1';
const excerptFrameLimit=512,excerptInputLimit=2048,excerptFieldLimit=12,excerptLineLimit=96;
const excerptStreamLimits={stderr:2,stdout:1};
const excerptDotenv=['.env','.env.local','.env.production','.env.production.local','.env.test','.env.test.local'];
const unusualControls=/[\p{C}\p{Zl}\p{Zp}]/u;
const bodyWord=/^([A-Za-z]+)[.,:;!?]?$/;
const privateField=/\b(?:authorization|bearer|basic|set[ _-]?cookie)\b|\b(?:password|passphrase|secret|token|key|api[ _-]?key|credential|credentials|cookie|session|signature|nonce|hmac|private[ _-]?key|access[ _-]?token|refresh[ _-]?token)\s*[:=]/i;
const excerptWhy=['UNSETTLED','INPUT_PROVENANCE'];
const streamLimits=['NONE','UNSAFE_FRAMING','INPUT_LINE_CAP'];
const streamBox=()=>({seen:0,withheld:0,omitted:0,limit:'NONE',head:[],tail:[]});
const unavailableExcerpts=reason=>({policy:excerptRule,status:'UNAVAILABLE',reason,inputLimited:false,stderr:streamBox(),stdout:streamBox()});

function verifiedDotenvLoader(workspace,buildRequire){
 try{
  const next=buildRequire.resolve('next/dist/build/index.js'),envRequire=createRequire(next),file=envRequire.resolve('@next/env');
  need(file.startsWith(workspace+'/node_modules/.pnpm/')&&realpathSync(file)===file);
  const bytes=exactBytes(file,16384);
  try{return sha(bytes)==='c3100f65b6072118fb1bc458c8cdcb9c5dc9d7c6f07128a91e7baa61423ec2c4'&&envRequire.resolve('@next/env')===file;}
  finally{bytes.fill(0);}
 }catch{return false;}
}

function dotenvAbsent(workspace,stat=lstatSync){
 // Presence alone disables excerpts; never read a dotenv file.
 return excerptDotenv.every(name=>{
  try{stat(join(workspace,name));return false;}catch(error){return error?.code==='ENOENT';}
 });
}

/** Subtract public vocabulary intersecting the effective launch environment.
 * Only closed words survive. No copy of environment values lives in this observer. */
function protectedWords(env,privateCoordinates){
 const entries=Object.entries(env);
 if(entries.length>512||['BASH_ENV','ENV','NODE_OPTIONS','NODE_PATH','LD_PRELOAD','LD_AUDIT','DYLD_INSERT_LIBRARIES'].some(key=>env[key]))return null;
 let bytes=0;
 const excluded=new Set();
 const sources=[...privateCoordinates,...entries.flat()];
 for(const value of sources){
  if(typeof value!=='string')return null;
  const length=Buffer.byteLength(value);
  bytes+=length;
  if(length>16384||bytes>131072)return null;
  if(!length)continue;
  const normalized=value.normalize('NFKC');
  const raw=Buffer.from(value);
  let alternatives;
  try{
   alternatives=[value,normalized,JSON.stringify(value),encodeURIComponent(normalized),raw.toString('base64'),raw.toString('base64url'),raw.toString('hex')];
  }catch{return null;}finally{raw.fill(0);}
  for(const candidate of alternatives){
   const lower=candidate.toLowerCase();
   for(const word of excerptWords.keys())if(!excluded.has(word)&&lower.includes(word))excluded.add(word);
  }
 }
 return excluded;
}

function excerptLine(text,excluded,ordinal){
 // Complete basic SGR is a separator, never removed by concatenating partial words.
 const plain=text.replace(/\x1b\[[0-9;]{0,40}m/g,' ').replace(/\t/g,' ');
 if(unusualControls.test(plain)||privateField.test(plain))return {unsafe:true};
 const slots=plain.trim().split(/ +/);
 const kept=[];
 let quote='',clipped=false,masked=0,bytes=0;
 for(const slot of slots){
  if(!slot)continue;
  let quoted=Boolean(quote);
  for(let i=0;i<slot.length;i++){
   const ch=slot[i];
   if(quote&&ch==='\\'){i++;continue;}
   if(ch==='"'||ch==="'"||ch==='\x60'){
    const apostrophe=ch==="'"&&/[A-Za-z]/.test(slot[i-1]??'')&&/[A-Za-z]/.test(slot[i+1]??'');
    if(!quote&&apostrophe)continue;
    quoted=true;
    if(!quote)quote=ch;
    else if(quote===ch)quote='';
   }
  }
  if(clipped)continue;
  const word=quoted?null:bodyWord.exec(slot)?.[1]?.toLowerCase();
  const safe=word&&!excluded.has(word)&&excerptWords.get(word);
  const output=safe||excerptMask,added=output.length+(kept.length?1:0);
  if(kept.length===excerptFieldLimit||bytes+added>excerptLineLimit){clipped=true;continue;}
  kept.push(output);bytes+=added;if(!safe)masked++;
 }
 // An unclosed quoted field could continue in a later readline record.
 if(quote||/[\\:=] *$/.test(plain)&&!/\b(?:error|errors|warning|warnings|failed|failure): *$/i.test(plain))return {unsafe:true};
 if(!kept.length||masked===kept.length)return {};
 return{line:{ordinal,text:kept.join(' '),masked,clipped}};
}

function createBuildExcerptObserver(excluded){
 const stderr=streamBox(),stdout=streamBox(),streams={stderr,stdout};
 let ordinal=0,inputLimited=false;
 return {
  observe(frame){
   if(!excluded||typeof frame!=='string')return;
   const prefix=framePrefix.exec(frame);
   if(!prefix)return;
   if(ordinal===excerptFrameLimit){inputLimited=true;return;}
   ordinal++;
   const name=prefix[1]==='err'?'stderr':'stdout',s=streams[name],keep=excerptStreamLimits[name];
   s.seen++;
   if(s.limit!=='NONE'){s.withheld++;return;}
   // Freeze this pipe at its first uncertain line. Earlier closed lines and the other pipe keep their own evidence.
   if(frame.length>excerptInputLimit){s.limit='INPUT_LINE_CAP';s.withheld++;return;}
   const judged=excerptLine(frame.slice(prefix[0].length),excluded,ordinal);
   if(judged.unsafe){s.limit='UNSAFE_FRAMING';s.withheld++;return;}
   if(!judged.line){s.withheld++;return;}
   if(s.head.length<keep)s.head.push(judged.line);
   else{
    if(s.tail.length===keep){s.tail.shift();s.omitted++;}
    s.tail.push(judged.line);
   }
  },
  closed(provenance,settled){
   if(!settled)return unavailableExcerpts('UNSETTLED');
   if(!excluded||!provenance)return unavailableExcerpts('INPUT_PROVENANCE');
   return{policy:excerptRule,status:'OBSERVED',reason:'NONE',inputLimited,stderr,stdout};
  }
 };
}

function validExcerpts(value){
 need(value&&Object.keys(value).sort().join(',')==='inputLimited,policy,reason,status,stderr,stdout'&&value.policy===excerptRule&&typeof value.inputLimited==='boolean');
 if(value.status==='UNAVAILABLE'){
  need(excerptWhy.includes(value.reason)&&JSON.stringify(value)===JSON.stringify(unavailableExcerpts(value.reason)));
  return;
 }
 need(value.status==='OBSERVED'&&value.reason==='NONE');
 const ordinals=new Set(),sealedAfter=[];
 let total=0;
 for(const name of ['stderr','stdout']){
  const s=value[name],limit=excerptStreamLimits[name];
  need(s&&Object.keys(s).sort().join(',')==='head,limit,omitted,seen,tail,withheld'&&streamLimits.includes(s.limit)&&(s.limit==='NONE'||s.withheld>0)&&[s.seen,s.withheld,s.omitted].every(n=>Number.isInteger(n)&&n>=0&&n<=excerptFrameLimit));
  need(Array.isArray(s.head)&&Array.isArray(s.tail)&&s.head.length<=limit&&s.tail.length<=limit&&(!s.tail.length||s.head.length===limit)&&(!s.omitted||s.tail.length===limit)
   &&s.seen===s.withheld+s.omitted+s.head.length+s.tail.length);
  total+=s.seen;
  let previous=0;
  for(const r of [...s.head,...s.tail]){
   need(r&&Object.keys(r).sort().join(',')==='clipped,masked,ordinal,text'&&Number.isInteger(r.ordinal)&&r.ordinal>previous&&r.ordinal<=excerptFrameLimit&&!ordinals.has(r.ordinal)
    &&typeof r.clipped==='boolean'&&typeof r.text==='string'&&r.text.length>0&&r.text.length<=excerptLineLimit);
   const fields=r.text.split(' ');
   need(fields.length<=excerptFieldLimit&&fields.every(w=>w===excerptMask||excerptWords.has(w))&&fields.filter(w=>w===excerptMask).length===r.masked&&r.masked<fields.length);
   ordinals.add(r.ordinal);previous=r.ordinal;
  }
  if(s.limit!=='NONE')sealedAfter.push(previous);
 }
 need(total<=excerptFrameLimit&&(!value.inputLimited||total===excerptFrameLimit)&&[...ordinals].every(n=>n<=total));
 // A limit is triggered by its own withheld frame after all this pipe's retained frames.
 // Assign distinct free ordinals to the most constrained pipe first.
 let free=total;
 for(const last of sealedAfter.sort((a,b)=>b-a)){
  while(ordinals.has(free))free--;
  need(free>last);
  free--;
 }
}

export function projectStartup(value){
 need(value&&Object.keys(value).sort().join(',')===['schema','kind','scope','caseExecution','rows','startupStop','completion','buildEvidence','physicalCleanup','acceptance'].sort().join(','));
 need(value.schema===4&&value.kind==='P6_BUILD_ONLY_CLOSED'&&value.scope==='FIXED_OWNED_BUILD_COMMAND'&&value.caseExecution==='NOT_RUN'&&value.physicalCleanup==='UNVERIFIED_BY_COMPONENT'&&value.acceptance===0);
 need(Array.isArray(value.rows)&&value.rows.length===3&&value.startupStop==='NOT_STARTED');
 const rows=value.rows.map((r,i)=>{need(r&&Object.keys(r).sort().join(',')==='outcome,phase'&&r.phase===['BUILD','OVERLAY_PREPARE','PRELOADED_START'][i]&&(i===0?natural.includes(r.outcome):r.outcome==='NOT_RUN'));return{phase:r.phase,outcome:r.outcome};});
 const e=value.buildEvidence;need(e&&Object.keys(e).sort().join(',')==='excerpts,exitCode,failureFamily,lastPhase,markers,stream'&&(e.exitCode===null||Number.isInteger(e.exitCode)&&e.exitCode>=0&&e.exitCode<=255)
  &&Array.isArray(e.markers)&&e.markers.length<=3&&e.markers.every((x,i)=>markerNames.includes(x)&&(i===0||markerNames.indexOf(e.markers[i-1])<markerNames.indexOf(x)))&&['NOT_CAPTURED','OBSERVED_ONLY','PARTIAL'].includes(e.stream));
 const b=rows[0].outcome;
 validExcerpts(e.excerpts);
 need(phaseNames.includes(e.lastPhase)&&failureFamilies.includes(e.failureFamily));
 if(e.stream!=='OBSERVED_ONLY'||!['EXIT_ZERO','EXIT_NONZERO'].includes(b))need(e.lastPhase==='UNKNOWN'&&e.failureFamily==='UNKNOWN'&&e.excerpts.status==='UNAVAILABLE'&&e.excerpts.reason==='UNSETTLED');
 if(e.stream==='OBSERVED_ONLY'&&['EXIT_ZERO','EXIT_NONZERO'].includes(b))need(e.excerpts.reason!=='UNSETTLED');
 if(e.failureFamily!=='UNKNOWN')need(b==='EXIT_NONZERO'&&
  (e.failureFamily==='NEXT_CONFIG_LOAD_ERROR'?e.lastPhase==='UNKNOWN':e.lastPhase==='PAGE_DATA_STARTED'));
 if(['NOT_RUN','LAUNCH_REFUSED'].includes(b))need(e.exitCode===null&&e.markers.length===0&&e.stream==='NOT_CAPTURED');
 if(e.stream==='NOT_CAPTURED')need(e.exitCode===null&&e.markers.length===0);
 if(e.exitCode!==null)need(e.stream!=='NOT_CAPTURED');
 if(b==='EXIT_ZERO')need(e.exitCode===0&&e.stream!=='NOT_CAPTURED');
 if(b==='EXIT_NONZERO')need(e.exitCode!==null&&e.exitCode>0&&e.stream!=='NOT_CAPTURED');
 if(['TIMED_OUT','SIGNALLED','STDIO_LIMIT'].includes(b))need(e.exitCode===null);
 if(b==='TIMED_OUT')need(e.stream!=='OBSERVED_ONLY');
 if(b==='STDIO_LIMIT')need(e.stream==='PARTIAL');
 need(value.completion===(b==='EXIT_ZERO'?'BUILD_EXIT_ZERO':'REFUSED'));
 return{schema:4,kind:value.kind,scope:value.scope,caseExecution:'NOT_RUN',rows,startupStop:'NOT_STARTED',completion:value.completion,
  buildEvidence:{exitCode:e.exitCode,markers:e.markers.slice(),stream:e.stream,lastPhase:e.lastPhase,failureFamily:e.failureFamily,excerpts:e.excerpts},physicalCleanup:value.physicalCleanup,acceptance:0};
}
export function encodeStartup(value){const raw=Buffer.from(JSON.stringify(projectStartup(value)));need(raw.length<=OUTPUT_CAP);return raw;}
export function decodeStartup(raw){need(Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=OUTPUT_CAP);const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));const out=projectStartup(value);need(encodeStartup(out).equals(raw));return out;}

async function beforeDeadline(promise,deadline,d){
 // Observe an already-created promise even when this boundary is expired.
 const observed=Promise.resolve(promise).then(value=>({value}),error=>({rejected:true,error}));
 const left=deadline-d.clock();if(left<=0)return{timedOut:true};let timer;
 try{const result=await Promise.race([observed,new Promise(resolve=>{timer=d.setTimer(()=>resolve({timedOut:true}),left);})]);return d.clock()>=deadline?{timedOut:true}:result;}
 finally{if(timer!==undefined)d.clearTimer(timer);}
}
async function naturalPhase(command,p,deadline,d){
 let handle,overflow=false,counts=[0,0],settle,outcome='LAUNCH_REFUSED',exitCode=null,terminal=false,collector,sealed=false;
 const phaseObserver=createBuildPhaseObserver();
 let excerptObserver,excerptProvenance=false;
 const finish=outcome=>{
  sealed=true;
  const flushTail=!!(terminal&&!overflow&&collector&&!collector.truncated());
  const markers=collector?.finish(flushTail)??[];
  const stream=collector?(terminal&&!overflow&&!collector.truncated()?'OBSERVED_ONLY':'PARTIAL'):'NOT_CAPTURED';
  const progress=stream==='OBSERVED_ONLY'?phaseObserver.closed(outcome):unobservedPhase();
  const settled=stream==='OBSERVED_ONLY'&&['EXIT_ZERO','EXIT_NONZERO'].includes(outcome);
  const excerpts=excerptObserver?.closed(excerptProvenance&&settled&&dotenvAbsent(p.workspace),settled)??unavailableExcerpts(settled?'INPUT_PROVENANCE':'UNSETTLED');
  return{outcome,evidence:{exitCode,markers,stream,...progress,excerpts}};
 };
 const finished=new Promise(resolve=>{settle=resolve;});
 try{
  const owner=await beforeDeadline(Promise.resolve().then(()=>d.assertOwner()),deadline,d);
  if(owner.timedOut)return finish('TIMED_OUT');if(owner.rejected)return finish('LAUNCH_REFUSED');
  if(d.clock()>=deadline)return finish('TIMED_OUT');
  const acquisition=Promise.resolve().then(()=>{
   need(d.clock()<deadline);
   const env={...defaults,...p.env,...p.options.env};
   excerptProvenance=p.dotenvLoaderVerified===true&&dotenvAbsent(p.workspace);
   let excluded=null;
   if(excerptProvenance){try{excluded=protectedWords(env,[p.workspace,p.options.cwd??p.workspace]);}catch{}}
   excerptObserver=createBuildExcerptObserver(excluded);
   need(d.clock()<deadline);
   return d.launchProcess({command,env,cwd:p.workspace,stdio:'stdin',shell:true,
    attemptToGracefullyClose:async()=>{throw Error('skip graceful shutdown');},log:frame=>{if(!sealed){phaseObserver.observe(frame);excerptObserver.observe(frame);}},onExit:(code,signal)=>settle({code,signal}),tempDirectories:[]});
  });
  const acquired=await beforeDeadline(acquisition,deadline,d);
  if(acquired.timedOut||acquired.rejected){
   // Only the handle returned by this exact already-owned launch may settle late.
   // The fresh child exit + unchanged outer supervisor remain final authority.
   acquisition.then(late=>{if(late?.launchedProcess&&typeof late.gracefullyClose==='function')return late.gracefullyClose();},()=>{}).catch(()=>{});
   return finish(acquired.timedOut?'TIMED_OUT':'LAUNCH_REFUSED');
  }
  handle=acquired.value;
  need(handle?.launchedProcess&&typeof handle.gracefullyClose==='function');
  collector=createBuildMarkerCollector();
  for(const [i,name]of ['stdout','stderr'].entries())handle.launchedProcess[name].on('data',chunk=>{if(sealed)return;counts[i]+=typeof chunk==='string'?Buffer.byteLength(chunk):chunk.length;if(counts[i]<=STDIO_CAP)collector.feed(i,chunk);if(counts[i]>STDIO_CAP&&!overflow){overflow=true;void handle.gracefullyClose().catch(()=>{});settle({overflow:true});}});
  const result=await beforeDeadline(finished,deadline,d);
  terminal=!result.timedOut&&!result.rejected&&!overflow;
  if(terminal&&!result.value.signal&&Number.isInteger(result.value.code)&&result.value.code>=0&&result.value.code<=255)exitCode=result.value.code;
  outcome=result.timedOut?'TIMED_OUT':result.rejected?'UNKNOWN':overflow?'STDIO_LIMIT':result.value.signal?'SIGNALLED':result.value.code===0?'EXIT_ZERO':Number.isInteger(result.value.code)&&result.value.code>0&&result.value.code<=255?'EXIT_NONZERO':'UNKNOWN';
 }catch{outcome=handle?'UNKNOWN':'LAUNCH_REFUSED';}
 finally{if(handle){const stopped=await beforeDeadline(Promise.resolve().then(()=>handle.gracefullyClose()),deadline,d);if(outcome==='EXIT_ZERO'&&(stopped.timedOut||stopped.rejected))outcome='UNKNOWN';}}
 return finish(outcome);
}

/** Build only; the fixed original overlay/start commands are verified but never invoked.
 * Existing owner/deadline/launcher/late settlement remain authoritative. */
export async function runBuildOnly(plan,deps){
 const p=plans.get(plan);need(p&&typeof deps.assertOwner==='function'&&typeof deps.launchProcess==='function');
 const d={clock:()=>performance.now(),setTimer:setTimeout,clearTimer:clearTimeout,...deps},result=empty();
 const deadline=d.clock()+LIMIT;
 const initialOwner=await beforeDeadline(Promise.resolve().then(()=>d.assertOwner()),deadline,d);
 need(!initialOwner.timedOut&&!initialOwner.rejected);
 const build=await naturalPhase(p.commands[0],p,deadline,d);
 result.rows[0].outcome=build.outcome;result.buildEvidence=build.evidence;
 if(build.outcome==='EXIT_ZERO')result.completion='BUILD_EXIT_ZERO';
 return decodeStartup(encodeStartup(result));
}

/** Real API adapter is only for the already admitted fresh Linux child. */
export function ownedApiAdapter(apis,env,assertOwner){
 need(process.platform==='linux'&&sameEnv(env,process.env)&&typeof assertOwner==='function');
 return Object.freeze({assertOwner,launchProcess:apis.launchProcess,webServer:apis.webServer});
}
