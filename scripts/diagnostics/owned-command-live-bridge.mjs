/** Private bridge capabilities only. No listener, command, request or timer. */
import { createHash } from 'node:crypto';
import { types } from 'node:util';
import { installOwnedCommandObserver, projectOwnedCommandWitness } from './owned-command-ack.mjs';

const SEND_SHA='d945f12292c142759c6312086a4b3a0b5ae28075da497c9d70f3e2b03ada27c1';
const MESSAGE_SHA='e9bb1999285a3099b1d59453a030c58415ed96e654dbbaf3b476f97f730b7ede';
const RAW_SEND_SHA='9862e98c4e9b63d5329cb668eb96656d99de6940f0e3db14c4fbab8f6ab4be9f';
const ROLES=['TITLE','TAX'];
const nativeFunctionText=Function.prototype.toString;
const digestFunction=f=>typeof f==='function'&&!types.isProxy(f)
  ?createHash('sha256').update(Reflect.apply(nativeFunctionText,f,[])).digest('hex'):undefined;
const unknown=restoration=>({schema:1,kind:'P6_OWNED_COMMAND_ACK',scope:'ADMITTED_BASELINE_TITLE_TAX',
 orderBasis:'OWNED_NODE_CALLBACK_DELIVERY',capture:'UNKNOWN',rows:ROLES.map(role=>({role,command:'UNKNOWN',
 invocation:'UNKNOWN',acknowledgment:'UNKNOWN',acknowledgmentOrder:'UNKNOWN',terminal:'UNKNOWN'})),restoration,acceptance:0});

function inactive(){
 let closed=false;
 return Object.freeze({begin(){},admit(){},terminal(){},seal(){},close(){closed=true;return true;},
  final(){if(!closed)throw Error('P6_COMMAND_BRIDGE_NOT_CLOSED');return projectOwnedCommandWitness(unknown('NOT_INSTALLED'));}});
}

/** Called only within the exact existing createBridge after original admission. */
export function createOwnedCommandBridge(capabilities){
 let observer;
 try{
  const {session,manager,server,frame,context,page,target,ownerStatus,state,rows,byRequest}=capabilities;
  if(!session||types.isProxy(session)||!manager||types.isProxy(manager)||!server
    ||typeof ownerStatus!=='function'||typeof state!=='function'||ownerStatus()!=='VALID'
    ||!types.isMap(rows)||types.isProxy(rows)||!types.isWeakMap(byRequest)||types.isProxy(byRequest))return inactive();
  const requestMap=manager._requestIdToRequest;
  if(!types.isMap(requestMap)||types.isProxy(requestMap))return inactive();
  const prototype=Object.getPrototypeOf(session);
  const send=Object.getOwnPropertyDescriptor(prototype,'send')?.value;
  const message=Object.getOwnPropertyDescriptor(prototype,'_onMessage')?.value;
  const connection=session._connection,rawSend=connection?._rawSend,transport=connection?._transport;
  const transportSend=transport?.send,sessionId=session._sessionId;
  // The enclosing loaded-core hash remains mandatory; these prove actual callable
  // affinity and refuse prior prototype wrappers without invoking them.
  if(digestFunction(send)!==SEND_SHA||digestFunction(message)!==MESSAGE_SHA||digestFunction(rawSend)!==RAW_SEND_SHA
    ||!transport||types.isProxy(transport)||typeof transportSend!=='function'||types.isProxy(transportSend)
    ||typeof sessionId!=='string'||!sessionId||sessionId.length>256)return inactive();
  let baseline,commit,closed=false,invalid=false;
  const selected=new Map();
  const readState=()=>{
   const s=state();
   if(!s||s.closed||ownerStatus()!=='VALID'||manager._requestIdToRequest!==requestMap
     ||session._connection!==connection||session._sessionId!==sessionId||connection._rawSend!==rawSend
     ||connection._transport!==transport||transport.send!==transportSend)throw Error('P6_COMMAND_BRIDGE_OWNER');
   return s;
  };
  function checkRow(record){
   const {row,request,response}=record;
   if(!baseline||!commit||baseline.commit!==commit||row.phase!==baseline||row.isDocument!==false||row.start!==true
     ||rows.get(row.id)!==row||byRequest.get(request)!==row||row.link?.request!==request
     ||row.link.loader!==commit.loader||row.loader!==commit.loader
     ||row.cancellationAdmissions!==1||row.cancellationRole!==record.role||row.cancellationResponse!==response
     ||!(request instanceof server.Request)||request.frame()!==frame||request._context!==context
     ||request.serviceWorker()||request.redirectedFrom()||request.isNavigationRequest()
     ||!(response instanceof server.Response)||response.request()!==request||request._existingResponse()!==response
     ||![undefined,'failed','finished'].includes(row.terminal))throw Error('P6_COMMAND_BRIDGE_ROW');
   return {role:record.role,row,request,response,pauseId:row.pause??null,interception:row.link.interception??null,terminal:row.terminal};
  }
  function read(retained){
   if(closed||invalid)throw Error('P6_COMMAND_BRIDGE_UNAVAILABLE');
   const s=readState();
   if(!baseline||!commit)return undefined;
   if(!retained&&(s.refusal||s.pendingNav||s.active!==baseline
     ||frame.url()!==target||page.url()!==target||frame._currentDocument?.documentId!==commit.loader))return undefined;
   const result=[];
   for(const record of selected.values()){
    const row=checkRow(record);
    if(!retained){
     // Native Chromium deletes its entry before the bridge terminal callback.
     // An absent entry cannot certify a still-live request during that gap.
     if(row.terminal!==undefined||record.entry===null||requestMap.get(record.row.id)!==record.entry)continue;
     const entry=record.entry;
     if(entry.session!==session||entry._requestId!==record.row.id||entry.request!==record.request)throw Error('P6_COMMAND_BRIDGE_ENTRY');
     if(row.pauseId!==null&&(entry._interceptionId!==row.pauseId||entry._originalRequestRoute!==row.interception
       ||row.interception?._session!==session||row.interception?._interceptionId!==row.pauseId))throw Error('P6_COMMAND_BRIDGE_ROUTE');
    }
    result.push(row);
   }
   return {phase:baseline,loader:commit.loader,rows:result};
  }
  observer=installOwnedCommandObserver({session,expectedPrototype:prototype,expectedSend:send,
   isOwner:()=>{try{return !invalid&&readState()!==undefined;}catch{return false;}},
   readLiveSelection:()=>read(false),readRetainedSelection:()=>read(true)});
  return Object.freeze({
   begin(){try{
    const s=readState();if(s.active?.phase!=='BASELINE')return;
    if(baseline||selected.size){invalid=true;return;}baseline=s.active;
   }catch{invalid=true;}},
   admit(row){try{
    const s=readState();if(row?.phase?.phase!=='BASELINE')return;
    if(!baseline||s.refusal||s.pendingNav||s.active!==baseline||row.phase!==baseline
      ||!baseline.commit||baseline.commit.loader!==frame._currentDocument?.documentId
      ||frame.url()!==target||page.url()!==target||!ROLES.includes(row.cancellationRole)
      ||selected.has(row.cancellationRole)||selected.size>=2){invalid=true;return;}
    commit??=baseline.commit;
    const record={role:row.cancellationRole,row,request:row.link?.request,response:row.cancellationResponse,
      entry:requestMap.get(row.id)??null};
    checkRow(record);
    if(record.entry&&(record.entry.session!==session||record.entry._requestId!==row.id||record.entry.request!==record.request))throw Error('P6_COMMAND_BRIDGE_ENTRY');
    if([...selected.values()].some(r=>r.row===row||r.request===record.request||r.response===record.response))throw Error('P6_COMMAND_BRIDGE_ALIAS');
    selected.set(record.role,record);
   }catch{invalid=true;}},
   terminal(request,value){try{if(!closed)observer.terminal(request,value);}catch{invalid=true;}},
   seal(){try{if(!closed)observer.seal();}catch{invalid=true;}},
   close(){
    if(closed)return observer.snapshot().restoration==='RESTORED';
    // Called before existing listener/row/phase disposal, including failure paths.
    try{readState();}catch{invalid=true;}
    try{observer.seal();}catch{invalid=true;}
    let restored=false;try{restored=observer.close();}catch{invalid=true;}
    closed=true;selected.clear();baseline=commit=undefined;
    return restored;
   },
   final(){
    if(!closed)throw Error('P6_COMMAND_BRIDGE_NOT_CLOSED');
    return projectOwnedCommandWitness(invalid?unknown('UNAVAILABLE'):observer.snapshot());
   },
  });
 }catch{
  try{observer?.close();}catch{}
  return inactive();
 }
}
