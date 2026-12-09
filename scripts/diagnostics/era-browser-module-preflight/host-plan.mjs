import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const need=v=>{if(!v)throw Error('EXACT_MODULE_PROBE_PLAN_REFUSED');};
const sha=b=>createHash('sha256').update(b).digest('hex');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const PROFILE_STATIC_SHA256='a6f39b1acb019b3847ff69f4d78b097b47f42205154d759819d8538c5a233485';
const repoDigest=image=>image.replace(/:[^/:@]+(?=@sha256:)/,'');
const captureRefusals=new WeakMap();
const captureNeed=(v,code)=>{if(!v){const e=Error('HOST_SOURCE_CAPTURE_REFUSED');captureRefusals.set(e,code);throw e;}};
export const HOST_REFUSALS=Object.freeze(['DEPENDENCY_RESOLVE','HOST_CAPTURE_RUNTIME_REFUSED','HOST_CAPTURE_ROOT_OR_PARENT_REFUSED','HOST_CAPTURE_FLAGS_REFUSED','HOST_CAPTURE_KIND_REFUSED','HOST_CAPTURE_UID_REFUSED','HOST_CAPTURE_NLINK_REFUSED','HOST_CAPTURE_LENGTH_REFUSED','HOST_CAPTURE_IDENTITY_OR_HASH_REFUSED','HOST_CAPTURE_OPERATION_REFUSED','PLAN_BINDING','IMAGE_INSPECT','CONTAINER_CREATE','RECEIPT_PERSIST','CONTAINER_INSPECT']);
export function fixedHostRefusal(phase,error){return phase==='HOST_CAPTURE'?captureRefusals.get(error)??'HOST_CAPTURE_OPERATION_REFUSED':HOST_REFUSALS.includes(phase)?phase:null;}
export function assertProfile(profile){need(sha(Buffer.from(JSON.stringify({...profile,head:null,tree:null,runId:null,jobId:null})))===PROFILE_STATIC_SHA256);}
export function makeCapsule(profile,packageRoot,ops=fs,platform=process.platform,uid=process.getuid?.()){
 assertProfile(profile);
 captureNeed(platform==='linux'&&Number.isSafeInteger(uid)&&uid>=0&&typeof packageRoot==='string','HOST_CAPTURE_RUNTIME_REFUSED');
 const root=resolve(packageRoot);captureNeed(root===packageRoot&&ops.realpathSync(root)===root,'HOST_CAPTURE_ROOT_OR_PARENT_REFUSED');
 const same=(a,b)=>['dev','ino','uid','mode','size','mtimeNs','ctimeNs','nlink'].every(k=>a[k]===b[k]);
 const parents=[root,join(root,'lib')].map(path=>{const stat=ops.lstatSync(path,{bigint:true});captureNeed(stat.isDirectory()&&!stat.isSymbolicLink()&&stat.uid===BigInt(uid)&&ops.realpathSync(path)===path,'HOST_CAPTURE_ROOT_OR_PARENT_REFUSED');return{path,stat};});
 const c=ops.constants;captureNeed(Number.isInteger(c.O_NOFOLLOW)&&c.O_NOFOLLOW>0&&Number.isInteger(c.O_NONBLOCK)&&c.O_NONBLOCK>0,'HOST_CAPTURE_FLAGS_REFUSED');
 const captured=[];
 try{
  for(const pin of profile.files){
   const path=join(root,pin.name),entry=ops.lstatSync(path,{bigint:true});let fd,raw;
   captureNeed(entry.isFile()&&!entry.isSymbolicLink(),'HOST_CAPTURE_KIND_REFUSED');
   captureNeed(entry.uid===BigInt(uid),'HOST_CAPTURE_UID_REFUSED');
   captureNeed(entry.nlink===1n,'HOST_CAPTURE_NLINK_REFUSED');
   captureNeed(entry.size===BigInt(pin.bytes),'HOST_CAPTURE_LENGTH_REFUSED');
   try{
    fd=ops.openSync(path,c.O_RDONLY|c.O_NOFOLLOW|c.O_NONBLOCK);
    const before=ops.fstatSync(fd,{bigint:true});captureNeed(before.isFile()&&same(entry,before)&&ops.realpathSync('/proc/self/fd/'+fd)===path,'HOST_CAPTURE_IDENTITY_OR_HASH_REFUSED');
    raw=Buffer.alloc(pin.bytes+1);let n=0;
    while(n<raw.length){const got=ops.readSync(fd,raw,n,Math.min(65536,raw.length-n),n);captureNeed(Number.isInteger(got)&&got>=0&&got<=Math.min(65536,raw.length-n),'HOST_CAPTURE_IDENTITY_OR_HASH_REFUSED');if(!got)break;n+=got;}
    const after=ops.fstatSync(fd,{bigint:true});captureNeed(n===pin.bytes&&same(before,after)&&ops.realpathSync('/proc/self/fd/'+fd)===path,'HOST_CAPTURE_IDENTITY_OR_HASH_REFUSED');
    const last=ops.lstatSync(path,{bigint:true});captureNeed(last.isFile()&&!last.isSymbolicLink()&&same(last,after)&&sha(raw.subarray(0,n))===pin.sha256,'HOST_CAPTURE_IDENTITY_OR_HASH_REFUSED');
    captured.push({...pin,base64:raw.subarray(0,n).toString('base64')});
   }finally{raw?.fill(0);if(fd!==undefined)ops.closeSync(fd);}
  }
  for(const p of parents){const after=ops.lstatSync(p.path,{bigint:true});captureNeed(after.isDirectory()&&!after.isSymbolicLink()&&same(after,p.stat)&&ops.realpathSync(p.path)===p.path,'HOST_CAPTURE_IDENTITY_OR_HASH_REFUSED');}
  const capsule={schema:1,kind:'EXACT_STOCK_MODULE_CAPSULE',files:captured};captureNeed(sha(Buffer.from(JSON.stringify(capsule)))===profile.sourceCapsuleSHA256,'HOST_CAPTURE_IDENTITY_OR_HASH_REFUSED');return capsule;
 }catch(e){captured.length=0;throw e;}
}
export function makePlan(profile,entry,capsule,env,platform=process.platform){
 assertProfile(profile);
 need(platform==='linux'&&env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.RUNNER_ENVIRONMENT==='github-hosted'
  &&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_JOB==='recipient'&&/^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID));
 need(typeof profile.head==='string'&&/^[a-f0-9]{40}$/.test(profile.head)&&profile.head!==profile.parent
  &&typeof profile.tree==='string'&&/^[a-f0-9]{40}$/.test(profile.tree)&&Number.isSafeInteger(profile.runId)&&profile.runId>0
  &&(profile.jobId===null||Number.isSafeInteger(profile.jobId)&&profile.jobId>0)&&env.GITHUB_SHA===profile.head&&env.GITHUB_REF===profile.ref&&String(profile.runId)===env.GITHUB_RUN_ID);
 const code=Buffer.isBuffer(entry)?entry:Buffer.from(entry);need(code.length===profile.entry.bytes&&sha(code)===profile.entry.sha256&&code.length<=profile.entryArgCap);
 need(sha(Buffer.from(JSON.stringify(capsule)))===profile.sourceCapsuleSHA256);
 const source={head:profile.head,tree:profile.tree,ref:profile.ref,runId:profile.runId,attempt:1,jobName:'recipient'},owner=profile.runId+':1:recipient';
 const cmd=['node','--input-type=module','--eval',code.toString('utf8')];
 const args=['create','--init','--network','host','--shm-size=1g','--log-driver','none','--interactive','--label','kopplas.ci.browser-owner='+owner,'--name','kopplas-browser-'+owner.replaceAll(':','-'),profile.image,...cmd];
 const input=Buffer.from(JSON.stringify({schema:1,source,owner,entrySHA256:profile.entry.sha256,sourceCapsule:capsule}));need(input.length<=profile.inputCap);
 return Object.freeze({source,owner,image:profile.image,cmd,args,input,entrySHA256:profile.entry.sha256,capsuleSHA256:profile.sourceCapsuleSHA256,stdinCap:profile.inputCap,stdoutCap:profile.stdoutCap,
  receiptName:'browser-runtime-recipient.json',stopModuleGit:'5e072009310055a6c8c2d204f1adabc3767be7ff',maxRunMs:60000});
}
export function validateContainer(actual,image,plan,id){
 need(/^[a-f0-9]{64}$/.test(id)&&actual.Id===id&&actual.Config?.Image===plan.image&&actual.Config?.Labels?.['kopplas.ci.browser-owner']===plan.owner
  &&equal(actual.Config.Cmd,plan.cmd)&&actual.Config.User===(image.Config?.User??'')&&equal(actual.Config.Entrypoint??null,image.Config?.Entrypoint??null)
  &&actual.Image===image.Id&&image.RepoDigests?.includes(repoDigest(plan.image)));
 need(actual.HostConfig?.NetworkMode==='host'&&actual.HostConfig?.Init===true&&actual.HostConfig?.ShmSize===1073741824&&actual.HostConfig?.LogConfig?.Type==='none'
  &&actual.HostConfig.Privileged===false&&!actual.HostConfig.CapAdd?.length&&!actual.HostConfig.Devices?.length&&!actual.HostConfig.Binds?.length&&!actual.HostConfig.VolumesFrom?.length&&!actual.HostConfig.PidMode
  &&Object.keys(actual.HostConfig.PortBindings??{}).length===0&&Array.isArray(actual.Mounts)&&actual.Mounts.length===0);
 return id;
}
export function fallback(plan){return{schemaVersion:1,kind:'ERA_BROWSER_MODULE_PREFLIGHT',entryReached:false,source:plan.source,owner:plan.owner,entrySHA256:plan.entrySHA256,capsuleSHA256:plan.capsuleSHA256,
 outcome:'PROBE_NOT_REACHED',nodeVersion:null,uid:null,publicHookSupported:false,capturedCodeFiles:0,capturedDataFiles:0,fdCustodyVerified:false,sourceReimports:null,hookRetired:false,forbiddenEffectAttempts:0,
 fixture:'NOT_ARMED_MODULE_ONLY',nativeOwnerPair:'NOT_RUN',browserAuthSmtpDbOrProduct:'NOT_RUN',physicalCleanup:'EXTERNAL_OWNED_STOP_REQUIRED',acceptance:0};}
/** Effect adapters have no defaults. Future exact hosted caller supplies them after admission. */
export async function executeOwnedProbe(plan,{docker,saveReceipt,saveClosed,parseClosed,recordPhase=()=>{}}){
 need(typeof docker==='function'&&typeof saveReceipt==='function'&&typeof saveClosed==='function'&&typeof parseClosed==='function');
 recordPhase('IMAGE_INSPECT');const images=await docker(['image','inspect',plan.image],{timeout:10000,maxBuffer:1048576});need(images.code===0);
 const imageRows=JSON.parse(images.stdout);need(Array.isArray(imageRows)&&imageRows.length===1);const image=imageRows[0];need(image.RepoDigests?.includes(repoDigest(plan.image)));
 recordPhase('CONTAINER_CREATE');const made=await docker(plan.args,{timeout:30000,maxBuffer:8192});need(made.code===0&&/^[a-f0-9]{64}$/.test(made.stdout.trim()));const id=made.stdout.trim();
 // Registration precedes start; any uncertain start retains exact Stop authority.
 recordPhase('RECEIPT_PERSIST');await saveReceipt(plan.receiptName,{owner:plan.owner,containerId:id,image:plan.image,playwrightVersion:'1.61.1',pullMs:null,readyMs:null,browserVersion:null,kind:'MODULE_ONLY_PROBE_NO_BROWSER'});
 recordPhase('CONTAINER_INSPECT');const before=await docker(['inspect',id],{timeout:10000,maxBuffer:1048576});need(before.code===0);const rows=JSON.parse(before.stdout);need(rows.length===1);validateContainer(rows[0],image,plan,id);
 recordPhase(null); // No pre-start phase may leak into native start/decode.
 let result=fallback(plan),nativeExit='unknown';
 try{
  const run=await docker(['start','--attach','--interactive',id],{input:plan.input,timeout:plan.maxRunMs,maxBuffer:16384});
  if(Number.isInteger(run.code)&&run.code>=0&&run.code<=255)nativeExit=run.code;
  if([0,1].includes(run.code)&&Buffer.byteLength(run.stdout)>0&&Buffer.byteLength(run.stdout)<=plan.stdoutCap)result=parseClosed(Buffer.from(run.stdout),plan,nativeExit);
 }catch{/* Fixed absence/refusal only. No raw stdout/stderr/exception retention. */}
 finally{plan.input.fill(0);}
 await saveClosed({result,nativeExit});
 return{outcome:result.outcome,nativeExit,exitCode:result.outcome==='MODULE_ONLY_READY'&&nativeExit===0?0:1,caseExecution:'NOT_RUN',acceptance:0};
}
