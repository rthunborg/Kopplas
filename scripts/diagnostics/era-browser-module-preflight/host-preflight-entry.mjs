/** Private prospective hosted entry. No execution occurs merely by importing. */
import fs from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {resolve,dirname,join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCapsule,makePlan,assertProfile,executeOwnedProbe} from './host-plan.mjs';
import {decodeClosed} from './closed-reader.mjs';
import {admit} from './source-admission.mjs';
const need=v=>{if(!v)throw Error('EXACT_HOST_MODULE_PREFLIGHT_REFUSED');};
const home=dirname(fileURLToPath(import.meta.url));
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
 const req=createRequire(join(process.env.GITHUB_WORKSPACE,'app','package.json'));
 const testReq=createRequire(req.resolve('@playwright/test/package.json'));
 const playwrightReq=createRequire(testReq.resolve('playwright/package.json'));
 const pkg=playwrightReq.resolve('playwright-core/package.json'),packageRoot=dirname(fs.realpathSync(pkg));
 need(packageRoot.startsWith(resolve(process.env.GITHUB_WORKSPACE,'app','node_modules')+'/'));
 const capsule=makeCapsule(profile,packageRoot),plan=makePlan(profile,entry,capsule,process.env);
 // Only exact owned public-source input goes into the one container. The host
 // command adapter does not print, save, or expose docker stderr/raw output.
 const docker=async(args,options)=>{
  const p=spawnSync('docker',args,{encoding:'utf8',input:options.input,timeout:options.timeout,maxBuffer:options.maxBuffer,stdio:['pipe','pipe','pipe']});
  return{code:p.error?null:p.status,stdout:typeof p.stdout==='string'?p.stdout:''};
 };
 const saveReceipt=async(name,value)=>{need(name==='browser-runtime-recipient.json');const fd=fs.openSync(receipt,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);try{fs.writeFileSync(fd,JSON.stringify(value)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}};
 const saveClosed=async value=>{
  const raw=Buffer.from(JSON.stringify(value));need(raw.length<=2048);
  const target=join(temp,'browser-module-preflight.json'),fd=fs.openSync(target,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
  try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 };
 const done=await executeOwnedProbe(plan,{docker,saveReceipt,saveClosed,parseClosed:decodeClosed});process.exitCode=done.exitCode;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{process.exitCode=1;});
