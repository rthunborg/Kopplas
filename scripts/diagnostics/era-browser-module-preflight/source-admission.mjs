import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
const need=v=>{if(!v)throw Error('MODULE_PREFLIGHT_SOURCE_ADMISSION_REFUSED');};
export const BASE="7dfd8a58c3218f1355859964896c89797e9a1af3",BASE_TREE="706d3208eeec62e3fb5c1da4252396091a327e55",APP="0735b1da7fc2dfbfc194f1c2c855a720fb918f8a",REF="refs/heads/codex/diagnostic-era-browser-module-preflight-20261209";
export const EXACT_CHANGES="A\t.github/workflows/era-browser-module-preflight.yml\nA\tscripts/diagnostics/era-browser-module-preflight/closed-reader.mjs\nA\tscripts/diagnostics/era-browser-module-preflight/host-plan.mjs\nA\tscripts/diagnostics/era-browser-module-preflight/host-preflight-entry.mjs\nA\tscripts/diagnostics/era-browser-module-preflight/image-probe-entry.mjs.txt\nA\tscripts/diagnostics/era-browser-module-preflight/source-admission.mjs\nA\tscripts/diagnostics/era-browser-module-preflight/source-profile-01.json";
export function check(input){
 const {env,event,head,tree,parent,changes,status,appHead,appStatus,root,expectedRoot}=input;
 need(env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&env.RUNNER_ENVIRONMENT==='github-hosted'&&env.GITHUB_REPOSITORY==='rthunborg/Kopplas'
  &&env.GITHUB_EVENT_NAME==='push'&&env.GITHUB_REF===REF&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_JOB==='recipient'
  &&/^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID));
 need(event.created===true&&event.deleted===false&&event.forced===false&&event.ref===REF&&event.before==='0'.repeat(40)&&event.after===head
  &&head===env.GITHUB_SHA&&/^[a-f0-9]{40}$/.test(head)&&head!==BASE&&/^[a-f0-9]{40}$/.test(tree)&&parent===BASE
  &&changes===EXACT_CHANGES&&status===''&&appHead===APP&&appStatus===''&&root===expectedRoot);
 return Object.freeze({head,tree,runId:Number(env.GITHUB_RUN_ID),jobId:null});
}
export function admit(profile,env=process.env){
 need(process.platform==='linux'&&profile.parent===BASE&&profile.parentTree===BASE_TREE&&profile.ref===REF);
 const root=fs.realpathSync(process.cwd()),expectedRoot=resolve(env.GITHUB_WORKSPACE??'','tooling');need(root===expectedRoot);
 const app=resolve(env.GITHUB_WORKSPACE,'app'),appReal=fs.realpathSync(app);need(appReal===app);
 const git=(cwd,args)=>execFileSync('git',['-C',cwd,...args],{encoding:'utf8',timeout:10000,maxBuffer:16384,stdio:['ignore','pipe','pipe']}).trim();
 const body=fs.readFileSync(env.GITHUB_EVENT_PATH);need(body.length<=1048576);const event=JSON.parse(body);
 need(git(root,['rev-parse',BASE+'^{tree}'])===BASE_TREE);
 return check({env,event,head:git(root,['rev-parse','HEAD']),tree:git(root,['rev-parse','HEAD^{tree}']),parent:git(root,['show','-s','--format=%P','HEAD']),
  changes:git(root,['diff','--name-status',BASE,'HEAD']),status:git(root,['status','--porcelain','--untracked-files=all']),
  appHead:git(app,['rev-parse','HEAD']),appStatus:git(app,['status','--porcelain','--untracked-files=all']),root,expectedRoot});
}
