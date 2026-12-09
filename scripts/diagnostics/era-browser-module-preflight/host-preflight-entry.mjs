/** Private prospective hosted entry. No execution occurs merely by importing. */
import fs from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {resolve,dirname,join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCapsule,makePlan,assertProfile,executeOwnedProbe,fallback,fixedHostRefusal} from './host-plan.mjs';
import {decodeClosed} from './closed-reader.mjs';
import {admit} from './source-admission.mjs';
const need=v=>{if(!v)throw Error('EXACT_HOST_MODULE_PREFLIGHT_REFUSED');};
const home=dirname(fileURLToPath(import.meta.url));
/** Reserve this role once; preserve the exact owned descriptor, never replace. */
export function openClosedWriter(temp,ops=fs,uid=process.getuid?.()){
 need(Number.isSafeInteger(uid)&&uid>=0&&ops.realpathSync(temp)===temp);
 const root=ops.lstatSync(temp,{bigint:true});need(root.isDirectory()&&!root.isSymbolicLink()&&root.uid===BigInt(uid));
 const target=join(temp,'browser-module-preflight.json'),fd=ops.openSync(target,ops.constants.O_WRONLY|ops.constants.O_CREAT|ops.constants.O_EXCL|ops.constants.O_NOFOLLOW,0o600);
 let initial,sealed=false;
 const owned=stat=>stat.isFile()&&stat.uid===BigInt(uid)&&stat.nlink===1n&&(stat.mode&0o777n)===0o600n;
 const same=stat=>owned(stat)&&stat.dev===initial.dev&&stat.ino===initial.ino;
 try{initial=ops.fstatSync(fd,{bigint:true});need(owned(initial)&&initial.size===0n&&ops.realpathSync('/proc/self/fd/'+fd)===target);}
 catch(e){ops.closeSync(fd);throw e;}
 return value=>{
  need(!sealed);sealed=true;let raw;
  try{
   const text=JSON.stringify(value);need(typeof text==='string');raw=Buffer.from(text);need(raw.length>0&&raw.length<=2048);
   const before=ops.fstatSync(fd,{bigint:true}),name=ops.lstatSync(target,{bigint:true});
   need(same(before)&&before.size===0n&&same(name)&&!name.isSymbolicLink()&&name.size===0n&&ops.realpathSync('/proc/self/fd/'+fd)===target);
   ops.writeFileSync(fd,raw);ops.fsyncSync(fd);
   const after=ops.fstatSync(fd,{bigint:true}),last=ops.lstatSync(target,{bigint:true});
   need(same(after)&&same(last)&&!last.isSymbolicLink()&&after.size===BigInt(raw.length)&&last.size===after.size&&ops.realpathSync('/proc/self/fd/'+fd)===target);
  }finally{raw?.fill(0);ops.closeSync(fd);}
 };
}
/** Only this caller's admitted source and fixed adapters are used in main. */
export async function runProbe(profile,entry,{resolveCapsule,docker,saveReceipt,writer},env=process.env,platform=process.platform){
 let phase='DEPENDENCY_RESOLVE',plan,value;
 try{
  const capsule=resolveCapsule(()=>{phase='HOST_CAPTURE';});
  phase='PLAN_BINDING';plan=makePlan(profile,entry,capsule,env,platform);
  const done=await executeOwnedProbe(plan,{docker,saveReceipt,parseClosed:decodeClosed,recordPhase:p=>{phase=p;},saveClosed:async v=>{value={...v,hostRefusal:null};}});
  return done.exitCode;
 }catch(error){
  const refusal=fixedHostRefusal(phase,error);need(refusal!==null);
  const expected={source:{head:profile.head,tree:profile.tree,ref:profile.ref,runId:profile.runId,attempt:1,jobName:'recipient'},owner:profile.runId+':1:recipient',entrySHA256:profile.entry.sha256,capsuleSHA256:profile.sourceCapsuleSHA256};
  value={result:fallback(expected),nativeExit:'unknown',hostRefusal:refusal};return 1;
 }finally{plan?.input.fill(0);writer(value);}
}
/** Writer return includes successful fsync/identity checks and descriptor close. */
export async function publishOnlyCommitted(run,emit){
 const code=await run();need(code===0||code===1);
 emit('module_result_committed=true\n');return code;
}
export async function main(){
 const frozen=JSON.parse(fs.readFileSync(join(home,'source-profile-01.json')));assertProfile(frozen);
 const bound=admit(frozen),profile={...frozen,...bound};assertProfile(profile);
 // Exact first-created Git/event/env binds execution scalars. Numeric jobId
 // remains null here; independently authenticated final intake binds it later.
 const entry=fs.readFileSync(join(home,profile.entry.file));
 need(process.platform==='linux'&&process.env.RUNNER_TEMP&&isAbsolute(process.env.RUNNER_TEMP));
 const temp=fs.realpathSync(process.env.RUNNER_TEMP);need(temp===resolve(process.env.RUNNER_TEMP)&&fs.lstatSync(temp).isDirectory());
 const receipt=join(temp,'browser-runtime-recipient.json');
 try{fs.lstatSync(receipt);throw Error('EXISTING_RECEIPT_REFUSED');}catch(e){if(e.code!=='ENOENT')throw e;}
 const git=args=>execFileSync('git',args,{encoding:'utf8',timeout:10000,maxBuffer:16384,stdio:['ignore','pipe','pipe']}).trim();
 need(git(['rev-parse','HEAD'])===profile.head&&git(['rev-parse','HEAD^{tree}'])===profile.tree
  &&git(['show','-s','--format=%P','HEAD'])===profile.parent&&git(['status','--porcelain','--untracked-files=all'])==='');
 const mode=process.argv[2];need(['prepare','stage','probe'].includes(mode));
 if(mode==='prepare')return;
 if(mode==='stage'){const staged=spawnSync('docker',['pull',profile.image],{timeout:240000,maxBuffer:1048576,stdio:['ignore','pipe','pipe']});need(!staged.error&&staged.status===0);return;}
 need(typeof process.env.GITHUB_OUTPUT==='string'&&isAbsolute(process.env.GITHUB_OUTPUT));
 const writer=openClosedWriter(temp);
 const resolveCapsule=recordCapture=>{
  const req=createRequire(join(process.env.GITHUB_WORKSPACE,'app','package.json'));
  const testReq=createRequire(req.resolve('@playwright/test/package.json'));
  const playwrightReq=createRequire(testReq.resolve('playwright/package.json'));
  const pkg=playwrightReq.resolve('playwright-core/package.json'),packageRoot=dirname(fs.realpathSync(pkg));
  need(packageRoot.startsWith(resolve(process.env.GITHUB_WORKSPACE,'app','node_modules')+'/'));
  recordCapture();return makeCapsule(profile,packageRoot);
 };
 // Only exact owned public-source input goes into the one container. The host
 // command adapter does not print, save, or expose docker stderr/raw output.
 const docker=async(args,options)=>{
  const p=spawnSync('docker',args,{encoding:'utf8',input:options.input,timeout:options.timeout,maxBuffer:options.maxBuffer,stdio:['pipe','pipe','pipe']});
  return{code:p.error?null:p.status,stdout:typeof p.stdout==='string'?p.stdout:''};
 };
 const saveReceipt=async(name,value)=>{need(name==='browser-runtime-recipient.json');const fd=fs.openSync(receipt,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);try{fs.writeFileSync(fd,JSON.stringify(value)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}};
 process.exitCode=await publishOnlyCommitted(()=>runProbe(profile,entry,{resolveCapsule,docker,saveReceipt,writer}),
  fixed=>fs.appendFileSync(process.env.GITHUB_OUTPUT,fixed,{encoding:'utf8'}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{process.exitCode=1;});
