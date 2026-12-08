/* Pure optional metadata projection. No IO, hooks or native-result mutation. */
const {createHash}=require('node:crypto');
const SOURCE='06b27f50713a9f2d8a7e19e84c1b369b9b676b20d6a400ff40eae9b55ac3d031';
const PRELOAD='5c791f38626929e59e09128ed7b824d8abf807d076795f2f16257c04994d4a1e';
const BASE=['schema','kind','evidence','acceptance','head','run','attempt','nonceSHA256','state','failure'];
const OBSERVED=['buildIdSHA256','serverManifestSHA256','appPathsSHA256','actionSourceSHA256','preloadSHA256','nextVersion',
 'actionIdSHA256','actionExport','workerModuleSHA256','workerAsync','bootRunSHA256','sameBootServer','runtimeKind','runtimeSHA256',
 'compiledSelectorSHA256','routeEntrySHA256','ssrChunks','browserChunkLoad','requestResponseIdentity'];
const REASONS=new Set(['CONTEXT','SOURCE','BUILD','MANIFEST','ACTION_CARDINALITY','ACTION_SHAPE','ROUTE','BOOT','MODULE_CACHE',
 'RUNTIME_CARDINALITY','RUNTIME_JOIN','SSR_CAP','FILE','OUTPUT']);
const RUNTIMES=new Set(['app-page.runtime.prod.js','app-page-turbo.runtime.prod.js','app-page-experimental.runtime.prod.js','app-page-turbo-experimental.runtime.prod.js']);
const hash=b=>createHash('sha256').update(b).digest('hex');
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const exact=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const unavailable=()=>({schema:1,kind:'P6_OPTIONAL_EMITTED_LOAD_CLOSED',state:'UNAVAILABLE',optional:true,acceptance:0,
 nativeResultAuthoritative:true,cleanupCredit:0,requestResponseIdentity:'NOT_OBSERVED'});
function projectWithNonceHash(raw,expected) {
 try {
  if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>4096||!exact(expected,['head','run','nonceSHA256'])
    ||!/^[a-f0-9]{40}$/.test(expected.head)||!/^[1-9][0-9]{0,19}$/.test(expected.run)||!hex(expected.nonceSHA256))return unavailable();
  const text=new TextDecoder('utf-8',{fatal:true}).decode(raw),value=JSON.parse(text);
  if(JSON.stringify(value)+'\n'!==text||value.schema!==1||value.kind!=='P6_EMITTED_LOADED_SERVER_IDENTITY'
    ||value.evidence!=='metadata-only'||value.acceptance!==0||value.head!==expected.head||value.run!==expected.run
    ||value.attempt!==1||value.nonceSHA256!==expected.nonceSHA256)return unavailable();
  if(value.state==='UNAVAILABLE') {
   if(!exact(value,BASE)||!REASONS.has(value.failure))return unavailable();
   return {...unavailable(),head:value.head,run:value.run,attempt:1,failure:value.failure};
  }
  if(value.state!=='OBSERVED'||value.failure!=='NONE'||!exact(value,[...BASE,...OBSERVED])
   ||value.actionSourceSHA256!==SOURCE||value.preloadSHA256!==PRELOAD||value.nextVersion!=='16.4.1'
   ||!/^\$\$RSC_SERVER_ACTION_[0-9]{1,16}$/.test(value.actionExport)||typeof value.workerAsync!=='boolean'
   ||value.sameBootServer!==true||!RUNTIMES.has(value.runtimeKind)||value.browserChunkLoad!=='NOT_OBSERVED'
   ||value.requestResponseIdentity!=='NOT_OBSERVED'||!Array.isArray(value.ssrChunks)||value.ssrChunks.length<1||value.ssrChunks.length>16)return unavailable();
  for(const key of ['buildIdSHA256','serverManifestSHA256','appPathsSHA256','actionIdSHA256','workerModuleSHA256','bootRunSHA256',
   'runtimeSHA256','compiledSelectorSHA256','routeEntrySHA256'])if(!hex(value[key]))return unavailable();
  const names=new Set();
  for(const chunk of value.ssrChunks) {
   if(!exact(chunk,['relativePath','sha256'])||typeof chunk.relativePath!=='string'
    ||!/^server\/chunks\/(?:ssr\/)?[A-Za-z0-9_\[\]().@+-]{1,128}\.js$/.test(chunk.relativePath)
    ||names.has(chunk.relativePath)||!hex(chunk.sha256))return unavailable();
   names.add(chunk.relativePath);
  }
  return {schema:1,kind:'P6_OPTIONAL_EMITTED_LOAD_CLOSED',state:'OBSERVED',optional:true,acceptance:0,
   nativeResultAuthoritative:true,cleanupCredit:0,metadata:value,requestResponseIdentity:'NOT_OBSERVED'};
 }catch{return unavailable();}
}
function projectOptionalLoadIdentity(raw,expected) {
 try {
  if(!exact(expected,['head','run','nonce'])||typeof expected.nonce!=='string'||!/^[a-f0-9]{32}$/.test(expected.nonce))return unavailable();
  return projectWithNonceHash(raw,{head:expected.head,run:expected.run,nonceSHA256:hash(Buffer.from(expected.nonce))});
 }catch{return unavailable();}
}
/* Caller authenticates exact artifact/job/source first. Private nonce was checked
 * by the source-bound producer; this decoder does not independently observe it. */
function projectOptionalArtifact(raw,expected) {
 try {
  if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>8192||!exact(expected,['head','run']))return unavailable();
  const text=new TextDecoder('utf-8',{fatal:true}).decode(raw),value=JSON.parse(text);
  if(JSON.stringify(value)+'\n'!==text||value.schema!==1||value.kind!=='P6_OPTIONAL_EMITTED_LOAD_CLOSED'
    ||value.optional!==true||value.acceptance!==0||value.nativeResultAuthoritative!==true||value.cleanupCredit!==0
    ||value.requestResponseIdentity!=='NOT_OBSERVED')return unavailable();
  if(value.state==='UNAVAILABLE') {
   if(exact(value,Object.keys(unavailable())))return unavailable();
   if(!exact(value,[...Object.keys(unavailable()),'head','run','attempt','failure'])||value.head!==expected.head
    ||value.run!==expected.run||value.attempt!==1||!REASONS.has(value.failure))return unavailable();
   return value;
  }
  if(value.state!=='OBSERVED'||!exact(value,['schema','kind','state','optional','acceptance','nativeResultAuthoritative','cleanupCredit','metadata','requestResponseIdentity'])||!hex(value.metadata?.nonceSHA256))return unavailable();
  const projected=projectWithNonceHash(Buffer.from(JSON.stringify(value.metadata)+'\n'),{head:expected.head,run:expected.run,nonceSHA256:value.metadata.nonceSHA256});
  return JSON.stringify(projected)===JSON.stringify(value)?projected:unavailable();
 }catch{return unavailable();}
}
module.exports={projectOptionalLoadIdentity,projectOptionalArtifact,unavailable};
