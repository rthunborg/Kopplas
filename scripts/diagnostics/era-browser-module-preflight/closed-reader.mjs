import {assertProfile,HOST_REFUSALS} from './host-plan.mjs';
const need=v=>{if(!v)throw Error('CLOSED_MODULE_PREFLIGHT_REFUSED');};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const exact=(v,ks)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(',')===ks.slice().sort().join(',');
const keys=['schemaVersion','kind','entryReached','source','owner','entrySHA256','capsuleSHA256','outcome','nodeVersion','uid','publicHookSupported','capturedCodeFiles','capturedDataFiles','fdCustodyVerified','sourceReimports','hookRetired','forbiddenEffectAttempts','fixture','nativeOwnerPair','browserAuthSmtpDbOrProduct','physicalCleanup','acceptance'];
const failures=['INPUT_REFUSED','NODE_PUBLIC_HOOK_UNAVAILABLE','RUNTIME_REFUSED','SOURCE_STAGING_REFUSED','GRAPH_CAPTURE_REFUSED','MODULE_LOAD_REFUSED','FORBIDDEN_EFFECT_ATTEMPT'];
export function decodeClosed(raw,plan,nativeExit){
 need(Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=2048&&(nativeExit==='unknown'||Number.isInteger(nativeExit)&&nativeExit>=0&&nativeExit<=255));
 const r=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));need(exact(r,keys));
 need(r.schemaVersion===1&&r.kind==='ERA_BROWSER_MODULE_PREFLIGHT'&&typeof r.entryReached==='boolean'
  &&r.fixture==='NOT_ARMED_MODULE_ONLY'&&r.nativeOwnerPair==='NOT_RUN'&&r.browserAuthSmtpDbOrProduct==='NOT_RUN'
  &&r.physicalCleanup==='EXTERNAL_OWNED_STOP_REQUIRED'&&r.acceptance===0);
 const reached=r.entryReached;
 need((r.source===null||equal(r.source,plan.source))&&(r.owner===null||r.owner===plan.owner)
  &&(r.source===null)===(r.owner===null)&&(r.entrySHA256===null||r.entrySHA256===plan.entrySHA256)
  &&(r.capsuleSHA256===null||r.capsuleSHA256===plan.capsuleSHA256));
 need(r.nodeVersion===null||typeof r.nodeVersion==='string'&&/^v[0-9]{1,2}\.[0-9]{1,3}\.[0-9]{1,3}$/.test(r.nodeVersion));
 need(r.uid===null||Number.isSafeInteger(r.uid)&&r.uid>=0&&r.uid<=2147483647);
 need(typeof r.publicHookSupported==='boolean'&&typeof r.fdCustodyVerified==='boolean'&&typeof r.hookRetired==='boolean'
  &&Number.isSafeInteger(r.forbiddenEffectAttempts)&&r.forbiddenEffectAttempts>=0&&r.forbiddenEffectAttempts<=16);
 need((r.capturedCodeFiles===0&&r.capturedDataFiles===0&&!r.fdCustodyVerified)||(r.capturedCodeFiles===4&&r.capturedDataFiles===2&&r.fdCustodyVerified));
 need(r.sourceReimports===null||r.sourceReimports===0);
 if(!reached){
  need(r.outcome==='PROBE_NOT_REACHED'&&equal(r.source,plan.source)&&r.owner===plan.owner
   &&r.entrySHA256===plan.entrySHA256&&r.capsuleSHA256===plan.capsuleSHA256&&r.nodeVersion===null&&r.uid===null
   &&!r.publicHookSupported&&!r.fdCustodyVerified&&!r.hookRetired&&r.sourceReimports===null&&r.forbiddenEffectAttempts===0);
 }else{
  need(r.entrySHA256===plan.entrySHA256&&[0,1].includes(nativeExit));
  if(r.outcome==='MODULE_ONLY_READY')need(nativeExit===0&&equal(r.source,plan.source)&&r.owner===plan.owner&&r.capsuleSHA256===plan.capsuleSHA256
   &&r.nodeVersion!==null&&r.uid!==null&&r.publicHookSupported&&r.capturedCodeFiles===4&&r.capturedDataFiles===2&&r.fdCustodyVerified
   &&r.sourceReimports===0&&r.hookRetired&&r.forbiddenEffectAttempts===0);
  else{need(failures.includes(r.outcome)&&nativeExit===1&&!r.hookRetired&&r.sourceReimports===null);
   need(r.outcome==='FORBIDDEN_EFFECT_ATTEMPT'?r.forbiddenEffectAttempts>0:r.forbiddenEffectAttempts===0);
   if(r.outcome==='NODE_PUBLIC_HOOK_UNAVAILABLE')need(r.nodeVersion!==null&&r.uid!==null&&!r.publicHookSupported);
  }
 }
 return Object.freeze(r);
}
/** Called only after independently authenticated exact terminal role/ZIP admission. */
export function joinTerminal(closed,authority,profile){
 assertProfile(profile);
 need(exact(closed,['result','nativeExit','hostRefusal']));
 const plan={source:{head:profile.head,tree:profile.tree,ref:profile.ref,runId:profile.runId,attempt:1,jobName:'recipient'},owner:profile.runId+':1:recipient',entrySHA256:profile.entry.sha256,capsuleSHA256:profile.sourceCapsuleSHA256};
 need(/^[a-f0-9]{40}$/.test(profile.head)&&/^[a-f0-9]{40}$/.test(profile.tree)&&Number.isSafeInteger(profile.runId)&&profile.runId>0&&Number.isSafeInteger(profile.jobId)&&profile.jobId>0);
 need(exact(authority,['head','tree','ref','runId','attempt','jobId','jobName','completed','probe','uploader','stop','role','members'])
  &&authority.head===profile.head&&authority.tree===profile.tree&&authority.ref===profile.ref&&authority.runId===profile.runId
  &&authority.attempt===1&&authority.jobId===profile.jobId&&authority.jobName==='recipient'&&authority.completed===true
  &&['success','failure'].includes(authority.probe)&&authority.uploader==='success'&&authority.stop==='success'
  &&authority.role==='era-browser-module-preflight-closed'&&equal(authority.members,['browser-module-preflight.json']));
 const r=decodeClosed(Buffer.from(JSON.stringify(closed.result)),plan,closed.nativeExit);
 need(closed.hostRefusal===null||HOST_REFUSALS.includes(closed.hostRefusal)&&!r.entryReached&&r.outcome==='PROBE_NOT_REACHED'&&closed.nativeExit==='unknown');
 need((authority.probe==='success')===(r.outcome==='MODULE_ONLY_READY'&&closed.nativeExit===0));
 return Object.freeze({disposition:r.outcome==='MODULE_ONLY_READY'?'MODULE_ONLY_QUALIFIED':'FAILED_OR_UNAVAILABLE',outcome:r.outcome,
  source:plan.source,hostRefusal:closed.hostRefusal,entryReached:r.entryReached,nodeVersion:r.nodeVersion,uid:r.uid,publicHookSupported:r.publicHookSupported,
  capturedCodeFiles:r.capturedCodeFiles,capturedDataFiles:r.capturedDataFiles,fdCustodyVerified:r.fdCustodyVerified,hookRetired:r.hookRetired,
  sourceProvenance:r.fdCustodyVerified?'EXACT_HOST_STOCK_CAPSULE_SEEDED_IN_OWN_IMAGE_NAMESPACE':'NOT_ESTABLISHED',nativeExit:closed.nativeExit,
  stop:'OFFICIAL_PROVIDER_STEP_SUCCESS',physicalCleanup:'NOT_INFERRED',nativeOwnerPair:'NOT_RUN',productOrBrowser:'NOT_RUN',acceptance:0});
}
export function decodeMember(raw,authority,profile){
 need(Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=2048);
 return joinTerminal(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),authority,profile);
}
