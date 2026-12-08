/* Optional test-owned metadata only. Never wraps a loader, request, response or
 * application function. Importing without the exact opt-in has no effects. */
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {createRequire} = require('node:module');
const SOURCE = '06b27f50713a9f2d8a7e19e84c1b369b9b676b20d6a400ff40eae9b55ac3d031';
const PRELOAD = '5c791f38626929e59e09128ed7b824d8abf807d076795f2f16257c04994d4a1e';
const NEXT_PACKAGE = '546222266ef4402af870e96f03964570038e8498f4a4f7cb6dcf591f08cb07ec';
const PAGE = 'src/app/(app)/calculations/[calculationId]/page.tsx';
const ROUTE = '/(app)/calculations/[calculationId]/page';
const WORKER = 'app/(app)/calculations/[calculationId]/page';
const ENTRY = 'app/(app)/calculations/[calculationId]/page.js';
const RUNTIMES = Object.freeze([
 'app-page.runtime.prod.js','app-page-turbo.runtime.prod.js',
 'app-page-experimental.runtime.prod.js','app-page-turbo-experimental.runtime.prod.js',
]);
const REASONS = new Set(['CONTEXT','SOURCE','BUILD','MANIFEST','ACTION_CARDINALITY','ACTION_SHAPE','ROUTE',
 'BOOT','MODULE_CACHE','RUNTIME_CARDINALITY','RUNTIME_JOIN','SSR_CAP','FILE','OUTPUT']);
const need = (condition,reason) => {if(!condition)throw Error(reason);};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const own = (value,key) => value !== null && typeof value === 'object' && Object.hasOwn(value,key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const under = (root,name) => {const r=path.relative(root,name);return r!==''&&!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r);};
function readFixed(file,cap) {
 let fd,raw;
 try {
  const before=fs.lstatSync(file);
  need(before.isFile()&&!before.isSymbolicLink()&&before.size>0&&before.size<=cap,'FILE');
  fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  const current=fs.fstatSync(fd);
  need(current.dev===before.dev&&current.ino===before.ino&&current.size===before.size,'FILE');
  raw=Buffer.alloc(before.size+1);
  let at=0;
  while(at<raw.length){const n=fs.readSync(fd,raw,at,raw.length-at,null);if(!n)break;at+=n;}
  need(at===before.size,'FILE');
  return Buffer.from(raw.subarray(0,at));
 } finally {raw?.fill(0);if(fd!==undefined)fs.closeSync(fd);}
}
function jsonFile(file,cap) {
 const bytes=readFixed(file,cap);
 try{return {value:JSON.parse(bytes.toString('utf8')),sha256:sha(bytes)};}
 finally{bytes.fill(0);}
}
function hashFile(file,cap) {
 const bytes=readFixed(file,cap);
 try{return sha(bytes);}finally{bytes.fill(0);}
}
function selectAction(manifest,paths) {
 need(object(manifest)&&object(manifest.node)&&Object.keys(manifest.node).length<=8192,'MANIFEST');
 need(object(paths)&&paths[ROUTE]===ENTRY,'ROUTE');
 const candidates=Object.entries(manifest.node).filter(([,row])=>object(row)&&row.filename===PAGE);
 need(candidates.length===1,'ACTION_CARDINALITY');
 const [id,row]=candidates[0];
 need(/^[a-f0-9]{42}$/.test(id)&&id.startsWith('60')&&typeof row.exportedName==='string'
  && /^\$\$RSC_SERVER_ACTION_[0-9]+$/.test(row.exportedName)&&object(row.workers)
  &&Object.keys(row.workers).length===1&&own(row.workers,WORKER),'ACTION_SHAPE');
 const worker=row.workers[WORKER];
 need(object(worker)&&typeof worker.async==='boolean'
  &&(['string','number'].includes(typeof worker.moduleId))
  &&/^[A-Za-z0-9_./()\[\]$ -]{1,256}$/.test(String(worker.moduleId)),'ACTION_SHAPE');
 return {actionIdSHA256:sha(Buffer.from(id)),actionExport:row.exportedName,
  workerModuleSHA256:sha(Buffer.from(String(worker.moduleId))),workerAsync:worker.async};
}
function loadedIdentity(cache,{nextRoot,entry,dist},hash=hashFile) {
 need(object(cache)&&Object.keys(cache).length<=20000,'MODULE_CACHE');
 const compiled=path.join(nextRoot,'dist/server/route-modules/app-page/module.compiled.js');
 const compiledModule=cache[compiled],entryModule=cache[entry];
 need(compiledModule?.loaded===true&&entryModule?.loaded===true&&Array.isArray(compiledModule.children),'MODULE_CACHE');
 const candidates=RUNTIMES.map(n=>path.join(nextRoot,'dist/compiled/next-server',n))
  .filter(n=>cache[n]?.loaded===true);
 need(candidates.length===1,'RUNTIME_CARDINALITY');
 const runtime=candidates[0],runtimeModule=cache[runtime];
 need(compiledModule.children.includes(runtimeModule),'RUNTIME_JOIN');
 const seen=new Set(),pending=[entryModule],chunks=[];
 while(pending.length){
  const current=pending.pop();if(seen.has(current))continue;
  need(seen.size<20000&&object(current)&&Array.isArray(current.children)&&current.children.length<=20000&&pending.length<=40000,'MODULE_CACHE');seen.add(current);
  if(current.loaded===true&&typeof current.filename==='string'&&under(path.join(dist,'server/chunks'),current.filename)){
   need(cache[current.filename]===current&&current.filename.endsWith('.js')&&chunks.length<16,'SSR_CAP');
   chunks.push(current.filename);
  }
  for(const child of current.children)pending.push(child);
 }
 need(chunks.length>0,'SSR_CAP');
 let total=0;
 const ssrChunks=chunks.sort().map(file=>{
  const size=fs.statSync(file).size;need(size<=2097152&&(total+=size)<=8388608,'SSR_CAP');
  const relativePath=path.relative(dist,file).split(path.sep).join('/');
  need(/^server\/chunks\/(?:ssr\/)?[A-Za-z0-9_\[\]().@+-]{1,128}\.js$/.test(relativePath),'SSR_CAP');
  return {relativePath,sha256:hash(file,2097152)};
 });
 return {runtimeKind:path.basename(runtime),runtimeSHA256:hash(runtime,4194304),
  compiledSelectorSHA256:hash(compiled,32768),routeEntrySHA256:hash(entry,4194304),ssrChunks};
}
function collectBuild(cwd,nextRoot) {
 need(hashFile(path.join(cwd,PAGE),32768)===SOURCE
  &&hashFile(path.join(cwd,'tests/support/job-events-fetch-fault.cjs'),32768)===PRELOAD,'SOURCE');
 const pkg=jsonFile(path.join(nextRoot,'package.json'),32768);
 need(pkg.sha256===NEXT_PACKAGE&&pkg.value.version==='16.4.1','SOURCE');
 const dist=fs.realpathSync(path.join(cwd,'.next'));
 need(under(cwd,dist),'BUILD');
 const build=readFixed(path.join(dist,'BUILD_ID'),256);
 let buildIdSHA256;
 try{need(/^[A-Za-z0-9_.-]{1,255}$/.test(build.toString('utf8').trim()),'BUILD');buildIdSHA256=sha(build);}
 finally{build.fill(0);}
 // The server-reference manifest includes an encryption key: neither its raw
 // bytes nor parsed encryptionKey are retained, logged or put in the receipt.
 const manifest=jsonFile(path.join(dist,'server/server-reference-manifest.json'),2097152);
 const paths=jsonFile(path.join(dist,'server/app-paths-manifest.json'),262144);
 const selected=selectAction(manifest.value,paths.value);
 return {dist,entry:path.join(dist,'server',ENTRY),nextRoot,buildIdSHA256,
  serverManifestSHA256:manifest.sha256,appPathsSHA256:paths.sha256,...selected};
}
function context(env,proc,cwd) {
 need(env.P6_EMITTED_LOAD_IDENTITY==='1'&&env.CI==='true'&&env.GITHUB_ACTIONS==='true'
  &&env.RUNNER_ENVIRONMENT==='github-hosted'&&env.GITHUB_REPOSITORY==='rthunborg/Kopplas'
  &&env.GITHUB_RUN_ATTEMPT==='1'&&/^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID||'')
  &&/^[a-f0-9]{40}$/.test(env.GITHUB_SHA||'')&&/^[a-f0-9]{32}$/.test(env.P6_LOAD_IDENTITY_NONCE||'')
  &&path.isAbsolute(env.P6_LOAD_IDENTITY_DIRECTORY||'')&&path.isAbsolute(env.RUNNER_TEMP||'')
  &&under(fs.realpathSync(env.RUNNER_TEMP),fs.realpathSync(env.P6_LOAD_IDENTITY_DIRECTORY))
  &&env.E2E_JOB_EVENTS_FETCH_FAULT_STARTUP==='true'&&proc.platform==='linux','CONTEXT');
 const directoryInfo=fs.lstatSync(env.P6_LOAD_IDENTITY_DIRECTORY);
 need(directoryInfo.isDirectory()&&!directoryInfo.isSymbolicLink()&&(directoryInfo.mode&0o077)===0
  &&directoryInfo.uid===proc.getuid(),'CONTEXT');
 const cli=path.join(cwd,'node_modules/next/dist/bin/next');
 need(path.resolve(proc.argv[1]||'')===cli&&proc.argv[2]==='start'&&proc.argv.includes('--port')
  &&proc.argv[proc.argv.indexOf('--port')+1]==='3100','CONTEXT');
 return {directory:fs.realpathSync(env.P6_LOAD_IDENTITY_DIRECTORY),nonce:env.P6_LOAD_IDENTITY_NONCE,
  head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,attempt:1};
}
function install() {
 if(process.env.P6_EMITTED_LOAD_IDENTITY!=='1')return;
 let admitted;
 try{admitted=context(process.env,process,fs.realpathSync(process.cwd()));}catch{return;}
 const cwd=fs.realpathSync(process.cwd());
 let built,initialReason=null;
 try{built=collectBuild(cwd,path.dirname(fs.realpathSync(createRequire(path.join(cwd,'package.json')).resolve('next/package.json'))));}
 catch(error){initialReason=REASONS.has(error?.message)?error.message:'FILE';}
 // A passive normal-exit snapshot observes the existing cache only. It never
 // intercepts module loading or handles SIGTERM, and does not change exitCode.
 process.once('exit',()=>{
  try {
  const base={schema:1,kind:'P6_EMITTED_LOADED_SERVER_IDENTITY',evidence:'metadata-only',acceptance:0,
   head:admitted.head,run:admitted.run,attempt:1,nonceSHA256:sha(Buffer.from(admitted.nonce))};
  let receipt;
  try{
   need(!initialReason,initialReason||'BUILD');
   const boot=jsonFile(path.join(cwd,'test-results/private/job-events-fetch-fault.json.startup.json'),2048).value;
   need(object(boot)&&boot.schemaVersion===1&&boot.serverPid===process.pid
    &&Number.isSafeInteger(boot.ownerPid)&&boot.ownerPid>0&&boot.ownerPid!==process.pid
    &&boot.ownerPid===Number(process.env.E2E_JOB_EVENTS_FETCH_FAULT_OWNER_PID)
    &&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(boot.runId||''),'BOOT');
   const original=path.join(cwd,'tests/support/job-events-fetch-fault.cjs');
   need(require.cache[original]?.loaded===true,'BOOT');
   need(hashFile(path.join(built.dist,'BUILD_ID'),256)===built.buildIdSHA256
    &&hashFile(path.join(built.dist,'server/server-reference-manifest.json'),2097152)===built.serverManifestSHA256
    &&hashFile(path.join(built.dist,'server/app-paths-manifest.json'),262144)===built.appPathsSHA256,'BUILD');
   const loaded=loadedIdentity(require.cache,built);
   receipt={...base,state:'OBSERVED',failure:'NONE',buildIdSHA256:built.buildIdSHA256,
    serverManifestSHA256:built.serverManifestSHA256,appPathsSHA256:built.appPathsSHA256,
    actionSourceSHA256:SOURCE,preloadSHA256:PRELOAD,nextVersion:'16.4.1',
    actionIdSHA256:built.actionIdSHA256,actionExport:built.actionExport,
    workerModuleSHA256:built.workerModuleSHA256,workerAsync:built.workerAsync,
    bootRunSHA256:sha(Buffer.from(boot.runId)),sameBootServer:true,...loaded,
    browserChunkLoad:'NOT_OBSERVED',requestResponseIdentity:'NOT_OBSERVED'};
  }catch(error){receipt={...base,state:'UNAVAILABLE',failure:REASONS.has(error?.message)?error.message:'FILE'};}
  try{
   const bytes=Buffer.from(JSON.stringify(receipt)+'\n');need(bytes.length<=4096,'OUTPUT');
   const file=path.join(admitted.directory,'p6-emitted-loaded-server-identity.json');
   const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
   try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);bytes.fill(0);}
  }catch{/* Observer failure never replaces a native application/cleanup failure. */}
  } catch {/* Even setup/projection failure cannot escape the passive exit listener. */}
 });
}
module.exports={selectAction,loadedIdentity,collectBuild,context,install,RUNTIMES,SOURCE,PRELOAD,NEXT_PACKAGE};
install();
