/** Optional metadata only. No command, network, body, logging or timing API. */
import { types } from 'node:util';
export const CORE_SHA256='6be5c2ea035554e9b184b1dbc7aa5e7f1fb428dd1b5c202022858dcfae9bee27';
const ROLES=['TITLE','TAX'],COMMANDS=['UNKNOWN','FETCH_FAIL_REQUEST','PAGE_RELOAD'];
const mapEach=Map.prototype.forEach,mapHas=Map.prototype.has,mapSize=Object.getOwnPropertyDescriptor(Map.prototype,'size').get;
const MISSING=Symbol('missing');
const object=v=>v!==null&&typeof v==='object'&&!types.isProxy(v);
function descriptorEqual(a,b){
 if(!a||!b)return a===b;
 return ['value','writable','get','set','enumerable','configurable'].every(k=>Object.hasOwn(a,k)===Object.hasOwn(b,k)&&a[k]===b[k]);
}
function own(v,k){
 if(!object(v))return MISSING;
 const d=Object.getOwnPropertyDescriptor(v,k);return d&&Object.hasOwn(d,'value')?d.value:MISSING;
}
function shape(v,keys){
 if(!object(v))return false;
 const p=Object.getPrototypeOf(v);return(p===Object.prototype||p===null)&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>own(v,k)!==MISSING);
}
const unknownRow=role=>({role,command:'UNKNOWN',invocation:'UNKNOWN',acknowledgment:'UNKNOWN',acknowledgmentOrder:'UNKNOWN',terminal:'UNKNOWN'});
function witness(rows,restoration='PENDING'){
 return{schema:1,kind:'P6_OWNED_COMMAND_ACK',scope:'ADMITTED_BASELINE_TITLE_TAX',orderBasis:'OWNED_NODE_CALLBACK_DELIVERY',capture:rows.some(r=>r.command!=='UNKNOWN')?'CAPTURED':'UNKNOWN',rows,restoration,acceptance:0};
}
function projectWitness(v,internal){
 if(!shape(v,['schema','kind','scope','orderBasis','capture','rows','restoration','acceptance'])||v.schema!==1||v.kind!=='P6_OWNED_COMMAND_ACK'||v.scope!=='ADMITTED_BASELINE_TITLE_TAX'||v.orderBasis!=='OWNED_NODE_CALLBACK_DELIVERY'||!['CAPTURED','UNKNOWN'].includes(v.capture)||!['PENDING','RESTORED','NOT_INSTALLED','UNAVAILABLE'].includes(v.restoration)||v.acceptance!==0||!Array.isArray(v.rows)||types.isProxy(v.rows)||v.rows.length!==2)throw Error('P6_COMMAND_SHAPE');
 const rows=v.rows.map((r,i)=>{
  if(!shape(r,['role','command','invocation','acknowledgment','acknowledgmentOrder','terminal'])||r.role!==ROLES[i]||!COMMANDS.includes(r.command))throw Error('P6_COMMAND_ROW');
  if(r.command==='UNKNOWN'){
   if(Object.entries(unknownRow(r.role)).some(([k,v])=>r[k]!==v))throw Error('P6_COMMAND_UNKNOWN');
   return unknownRow(r.role);
  }
  if(r.invocation!=='BEFORE_TERMINAL'||!['PENDING','ACKNOWLEDGED','REJECTED'].includes(r.acknowledgment)||!['BEFORE_TERMINAL','AFTER_TERMINAL','TERMINAL_UNOBSERVED','UNSETTLED_AT_TERMINAL'].includes(r.acknowledgmentOrder)||!['UNOBSERVED','FAILED','FINISHED'].includes(r.terminal))throw Error('P6_COMMAND_ORDER');
  if((r.terminal==='UNOBSERVED')!==(r.acknowledgmentOrder==='TERMINAL_UNOBSERVED')||r.terminal!=='UNOBSERVED'&&((r.acknowledgment==='PENDING')!==(r.acknowledgmentOrder==='UNSETTLED_AT_TERMINAL')))throw Error('P6_COMMAND_CONTRADICTION');
  return{role:r.role,command:r.command,invocation:r.invocation,acknowledgment:r.acknowledgment,acknowledgmentOrder:r.acknowledgmentOrder,terminal:r.terminal};
 });
 if(!internal&&v.restoration==='PENDING')throw Error('P6_COMMAND_NOT_FINAL');
 if((v.capture==='UNKNOWN')!==rows.every(r=>r.command==='UNKNOWN')||!['PENDING','RESTORED'].includes(v.restoration)&&v.capture!=='UNKNOWN')throw Error('P6_COMMAND_CAPTURE');
 return witness(rows,v.restoration);
}
// Only post-close RESTORED observations may cross the exported evidence boundary.
// Factory snapshots/seal remain internal and may truthfully report PENDING.
export function projectOwnedCommandWitness(v){return projectWitness(v,false);}
function inactive(){const snapshot=()=>witness(ROLES.map(unknownRow),'NOT_INSTALLED');return Object.freeze({snapshot,seal:snapshot,terminal(){},close(){return true;}});}

/**
 * Private bridge capabilities, never JSON authority:
 * isOwner reuses exact read-only ownerStatus()==VALID; readLiveSelection uses
 * current BASELINE/commit/loader checks; readRetainedSelection reuses the already
 * bound baseline Request/Response/byRequest identity after native termination.
 */
export function installOwnedCommandObserver(options){
 let session,expectedSend,expectedPrototype,expectedOnMessage,originalMessageOwn,expectedCallbacks,isOwner,readLiveSelection,readRetainedSelection,originalOwn,installedOwn,wrapper;
 let closed=false,sealed,restoration='PENDING',unavailable=false,ordinal=0;
 const records=new Map();
 const handles=[];
 function lose(){unavailable=true;}
 function tick(){if(ordinal>=16){lose();return undefined;}return++ordinal;}
 function owner(){
  try{return isOwner()===true&&Object.getPrototypeOf(session)===expectedPrototype&&Object.getOwnPropertyDescriptor(expectedPrototype,'send')?.value===expectedSend&&Object.getOwnPropertyDescriptor(expectedPrototype,'_onMessage')?.value===expectedOnMessage&&descriptorEqual(Object.getOwnPropertyDescriptor(session,'_onMessage'),originalMessageOwn)&&own(session,'_callbacks')===expectedCallbacks&&descriptorEqual(Object.getOwnPropertyDescriptor(session,'send'),installedOwn);}
  catch{return false;}
 }
 function read(callback){
  const s=callback();if(s===undefined)return undefined;
  if(!shape(s,['phase','loader','rows'])||!object(s.phase)||own(s.phase,'phase')!=='BASELINE'||typeof s.loader!=='string'||!s.loader||s.loader.length>256||!Array.isArray(s.rows)||types.isProxy(s.rows)||s.rows.length>2)throw Error('P6_COMMAND_BINDING');
  const roles=new Set(),requests=new Set(),responses=new Set(),rowObjects=new Set();
  const rows=[];
  for(let i=0;i<s.rows.length;i++){
   const r=own(s.rows,String(i));
   if(!shape(r,['role','row','request','response','pauseId','interception','terminal'])||!ROLES.includes(r.role)||roles.has(r.role)||!object(r.row)||!object(r.request)||!object(r.response)||requests.has(r.request)||responses.has(r.response)||rowObjects.has(r.row)||!(r.pauseId===null||typeof r.pauseId==='string'&&r.pauseId.length>0&&r.pauseId.length<=256)||!(r.interception===null||object(r.interception))||![undefined,'failed','finished'].includes(r.terminal))throw Error('P6_COMMAND_ROW_BINDING');
   const link=own(r.row,'link'),pause=own(r.row,'pause'),nativeTerminal=own(r.row,'terminal');
   if(!object(link)||own(r.row,'phase')!==s.phase||own(r.row,'loader')!==s.loader||own(link,'loader')!==s.loader||own(link,'request')!==r.request||(own(link,'interception')??null)!==r.interception||own(r.row,'cancellationRole')!==r.role||own(r.row,'cancellationResponse')!==r.response||own(r.row,'cancellationAdmissions')!==1||(pause===MISSING?null:pause??null)!==r.pauseId||(nativeTerminal===MISSING?undefined:nativeTerminal)!==r.terminal)throw Error('P6_COMMAND_PRIVATE_ROW_IDENTITY');
   roles.add(r.role);requests.add(r.request);responses.add(r.response);rowObjects.add(r.row);rows.push({...r,phase:s.phase,loader:s.loader});
  }
  return rows;
 }
 const same=(a,b)=>a&&b&&a.phase===b.phase&&a.loader===b.loader&&a.row===b.row&&a.request===b.request&&a.response===b.response&&a.pauseId===b.pauseId&&a.interception===b.interception;
 function choose(args){
  const method=args[0];if(method!=='Fetch.failRequest'&&method!=='Page.reload')return[];
  if(!owner()){lose();return[];}
  const rows=read(readLiveSelection);if(!rows)return[];
  if(method==='Page.reload'){
   if(!(args.length===1||args.length===2&&args[1]===undefined))return[];
   return rows.filter(r=>r.terminal===undefined).map(binding=>({binding,command:'PAGE_RELOAD'}));
  }
  if(args.length!==2||!object(args[1]))return[];
  const id=own(args[1],'requestId');if(typeof id!=='string'||!id||id.length>256)return[];
  const selected=rows.filter(r=>r.terminal===undefined&&r.pauseId===id&&r.interception!==null&&own(r.interception,'_session')===session&&own(r.interception,'_interceptionId')===id);
  if(selected.length>1){lose();return[];}
  return selected.map(binding=>({binding,command:'FETCH_FAIL_REQUEST'}));
 }
 function settle(selected,value){
  if(closed||sealed||unavailable)return;
  try{
   if(!owner()){lose();return;}
   const at=tick();if(at===undefined)return;
   for(const r of selected){if(r.invalid||r.ack!==undefined){r.invalid=true;continue;}r.ack=value;r.ackAt=at;}
  }catch{lose();}
 }
 function callbackState(){
  const map=own(session,'_callbacks');if(!object(map)||!types.isMap(map)||Reflect.apply(mapSize,map,[])>64)throw Error('P6_COMMAND_CALLBACK_MAP');
  const ids=new Set(),entries=[];
  Reflect.apply(mapEach,map,[(value,id)=>{if(!Number.isSafeInteger(id)||id<=0)throw Error('P6_COMMAND_CALLBACK_ID');ids.add(id);entries.push([id,value]);}]);
  return{map,ids,entries};
 }
 function restoreHandle(h){
  // Restore every descriptor still owned by this observer independently. A
  // foreign writer of the other slot must neither be overwritten nor strand
  // this observer's remaining wrapper. Conflict is permanently unavailable.
  for(const k of['resolve','reject'])try{
   const current=Object.getOwnPropertyDescriptor(h.callback,k);
   if(descriptorEqual(current,h.original[k]))continue;
   if(!h.installed[k]||!descriptorEqual(current,h.installed[k])){h.conflict=true;continue;}
   Object.defineProperty(h.callback,k,h.original[k]);
   if(!descriptorEqual(Object.getOwnPropertyDescriptor(h.callback,k),h.original[k]))h.conflict=true;
  }catch{h.conflict=true;}
  if(h.conflict)lose();
  h.restored=!h.conflict&&['resolve','reject'].every(k=>descriptorEqual(Object.getOwnPropertyDescriptor(h.callback,k),h.original[k]));
  return h.restored;
 }
 function observeCallback(before,selected){
  const after=callbackState(),added=after.entries.filter(([id])=>!before.ids.has(id));
  if(after.map!==before.map||added.length!==1||handles.length>=2)throw Error('P6_COMMAND_CALLBACK_ASSOCIATION');
  const[id,callback]=added[0];if(!object(callback))throw Error('P6_COMMAND_CALLBACK_OBJECT');
  const h={id,map:after.map,callback,original:{},installed:{},restored:false};
  for(const k of['resolve','reject']){
   const d=Object.getOwnPropertyDescriptor(callback,k);
   if(!d||!Object.hasOwn(d,'value')||typeof d.value!=='function'||types.isProxy(d.value)||!d.configurable&&!d.writable)throw Error('P6_COMMAND_CALLBACK_DESCRIPTOR');
   h.original[k]=d;
  }
  handles.push(h);
  for(const k of['resolve','reject']){
   const original=h.original[k].value;
   const wrapped=function(...args){
    let result;
    try{result=Reflect.apply(original,this,args);}catch(error){if(!closed){for(const r of selected)r.invalid=true;try{restoreHandle(h);}catch{}}throw error;}
    if(closed)return result;
    try{
     // Exact _onMessage removes this callback before resolving/rejecting it.
     // Local/manual resolution while still registered is never a native ACK.
     if(this!==callback||Reflect.apply(mapHas,h.map,[id]))for(const r of selected)r.invalid=true;
     else settle(selected,k==='resolve'?'ACKNOWLEDGED':'REJECTED');
     if(!restoreHandle(h))lose();
    }catch{lose();}
    return result;
   };
   Object.defineProperty(callback,k,{...h.original[k],value:wrapped});h.installed[k]=Object.getOwnPropertyDescriptor(callback,k);
  }
 }
 function view(){
  if(sealed)return sealed.rows.map(r=>({...r}));
  if(unavailable)return ROLES.map(unknownRow);
  if(!owner()){lose();return ROLES.map(unknownRow);}
  let retained;try{retained=read(readRetainedSelection);}catch{lose();return ROLES.map(unknownRow);}
  return ROLES.map(role=>{
   const r=records.get(role),binding=retained?.find(x=>x.role===role);
   if(!r||r.invalid||!same(r.binding,binding))return unknownRow(role);
   // Never infer that a delivered terminal event was observed by this component.
   if(binding.terminal!==undefined&&r.terminal===undefined)return unknownRow(role);
   const terminal=r.terminal==='failed'?'FAILED':r.terminal==='finished'?'FINISHED':'UNOBSERVED';
   return{role,command:r.command,invocation:'BEFORE_TERMINAL',acknowledgment:r.ack??'PENDING',acknowledgmentOrder:r.terminalAt===undefined?'TERMINAL_UNOBSERVED':r.ackAt===undefined?'UNSETTLED_AT_TERMINAL':r.ackAt>r.terminalAt?'AFTER_TERMINAL':'BEFORE_TERMINAL',terminal};
  });
 }
 const snapshot=()=>projectWitness(witness(unavailable||restoration==='UNAVAILABLE'?ROLES.map(unknownRow):view(),restoration),true);
 function seal(){
  if(!sealed){const rows=view();sealed=Object.freeze({rows:Object.freeze(rows.map(r=>Object.freeze(r)))});}
  return snapshot();
 }
 function terminal(request,value){
  if(closed||sealed||unavailable||!['failed','finished'].includes(value))return;
  try{
   if(!owner()){lose();return;}
   const rows=read(readRetainedSelection);if(!rows)return;
   for(const r of records.values()){
    if(r.binding?.request!==request)continue;
    const b=rows.find(x=>x.role===r.binding.role);
    if(!same(r.binding,b)||b.terminal!==value||r.terminal!==undefined){r.invalid=true;continue;}
    r.terminal=value;r.terminalAt=tick();
   }
  }catch{lose();}
 }
 function close(){
  if(closed)return restoration==='RESTORED';
  try{seal();}catch{lose();sealed=Object.freeze({rows:Object.freeze(ROLES.map(unknownRow))});}
  closed=true;
  let callbackRestore=true;
  for(const h of handles)try{if(!restoreHandle(h))callbackRestore=false;}catch{callbackRestore=false;}
  try{
   if(!descriptorEqual(Object.getOwnPropertyDescriptor(session,'send'),installedOwn))throw Error('P6_COMMAND_LOST_DESCRIPTOR');
   if(originalOwn)Object.defineProperty(session,'send',originalOwn);else if(!Reflect.deleteProperty(session,'send'))throw Error('P6_COMMAND_DELETE');
   restoration=callbackRestore&&descriptorEqual(Object.getOwnPropertyDescriptor(session,'send'),originalOwn)?'RESTORED':'UNAVAILABLE';
  }catch{restoration='UNAVAILABLE';}
  for(const r of records.values())r.binding=undefined;
  records.clear();handles.length=0;
  session=expectedPrototype=expectedCallbacks=isOwner=readLiveSelection=readRetainedSelection=undefined;
  return restoration==='RESTORED';
 }
 try{
  ({session,expectedSend,expectedPrototype,isOwner,readLiveSelection,readRetainedSelection}=options);
  if(!object(session)||!object(expectedPrototype)||typeof expectedSend!=='function'||types.isProxy(expectedSend)||![isOwner,readLiveSelection,readRetainedSelection].every(f=>typeof f==='function'&&!types.isProxy(f))||Object.getPrototypeOf(session)!==expectedPrototype||Object.getOwnPropertyDescriptor(expectedPrototype,'send')?.value!==expectedSend||isOwner()!==true)return inactive();
  expectedOnMessage=Object.getOwnPropertyDescriptor(expectedPrototype,'_onMessage')?.value;
  if(typeof expectedOnMessage!=='function'||types.isProxy(expectedOnMessage))return inactive();
  originalMessageOwn=Object.getOwnPropertyDescriptor(session,'_onMessage');
  if(originalMessageOwn&&(!Object.hasOwn(originalMessageOwn,'value')||originalMessageOwn.value!==expectedOnMessage))return inactive();
  expectedCallbacks=own(session,'_callbacks');
  if(!object(expectedCallbacks)||!types.isMap(expectedCallbacks)||Reflect.apply(mapSize,expectedCallbacks,[])>64)return inactive();
  originalOwn=Object.getOwnPropertyDescriptor(session,'send');
  if(originalOwn&&(!Object.hasOwn(originalOwn,'value')||originalOwn.value!==expectedSend||!originalOwn.configurable&&!originalOwn.writable)||!originalOwn&&!Object.isExtensible(session))return inactive();
  wrapper=function(...args){
   let selected=[],before;
   if(!closed&&!sealed&&!unavailable&&this===session){
    try{
     const candidates=choose(args),at=candidates.length?tick():undefined;
     if(at!==undefined)for(const c of candidates){
      const previous=records.get(c.binding.role);if(previous){previous.invalid=true;continue;}
      const r={...c,invokedAt:at};records.set(c.binding.role,r);selected.push(r);
     }
     if(selected.length)before=callbackState();
    }catch{lose();}
   }
   let result;
   try{result=Reflect.apply(expectedSend,this,args);}
   catch(error){for(const r of selected)r.invalid=true;throw error;}
   if(selected.length&&!closed&&!sealed&&!unavailable){
    try{if(!before)throw Error('P6_COMMAND_CALLBACK_BEFORE');observeCallback(before,selected);}
    catch{for(const r of selected)r.invalid=true;}
   }
   return result;
  };
  Object.defineProperty(session,'send',originalOwn?{...originalOwn,value:wrapper}:{value:wrapper,writable:true,configurable:true,enumerable:false});
  installedOwn=Object.getOwnPropertyDescriptor(session,'send');
  if(installedOwn?.value!==wrapper)return inactive();
  return Object.freeze({snapshot,seal,terminal,close});
 }catch{
  // If installation partly succeeded, release only the exact descriptor we own.
  try{if(wrapper&&Object.getOwnPropertyDescriptor(session,'send')?.value===wrapper){if(originalOwn)Object.defineProperty(session,'send',originalOwn);else Reflect.deleteProperty(session,'send');}}catch{}
  return inactive();
 }
}
