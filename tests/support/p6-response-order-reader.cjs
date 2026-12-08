'use strict';
const keys=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(',')===k.slice().sort().join(',');
const EVENTS=['WRITER_ABORT_ENTER','WRITER_DESTROY_CALL','INCOMPLETE_CLOSE','ADAPTER_ABORT_CALL','FINISH','COMPLETE_CLOSE'];
function unavailable(){return{schema:1,kind:'P6_REQUEST_LOCAL_SERVER_ORDER_PROJECTED',state:'UNAVAILABLE',acceptance:0};}
function projectV1(raw,binding){try{
 if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>4096)return unavailable();
 const r=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(!raw.equals(Buffer.from(JSON.stringify(r))))return unavailable();
 if(!keys(r,['schema','kind','head','run','loaded','sameBuild','sameModule','sameBoot','runtimeMask','valid','rows','acceptance'])||r.schema!==1||r.kind!=='P6_REQUEST_LOCAL_SERVER_ORDER'||r.head!==binding.head||r.run!==binding.run||r.acceptance!==0||!['loaded','sameBuild','sameModule','sameBoot','valid'].every(k=>typeof r[k]==='boolean')||![0,1,2,4,8].includes(r.runtimeMask)||!Array.isArray(r.rows)||![0,2].includes(r.rows.length))return unavailable();
 const rows=[];for(let i=0;i<r.rows.length;i++){
  const row=r.rows[i];if(!keys(row,['role','selected','events'])||row.role!==['TITLE','TAX'][i]||typeof row.selected!=='boolean'||!Array.isArray(row.events)||row.events.length>12)return unavailable();
  const seen=new Set();
  for(let n=0;n<row.events.length;n++){const e=row.events[n];if(!keys(e,['kind','order'])||!EVENTS.includes(e.kind)||e.order!==n+1||seen.has(e.kind))return unavailable();seen.add(e.kind);}
  const at=kind=>row.events.findIndex(e=>e.kind===kind);
  if(at('WRITER_DESTROY_CALL')!==-1&&(at('WRITER_ABORT_ENTER')===-1||at('WRITER_ABORT_ENTER')>at('WRITER_DESTROY_CALL')))return unavailable();
  if(at('ADAPTER_ABORT_CALL')!==-1&&(at('INCOMPLETE_CLOSE')===-1||at('INCOMPLETE_CLOSE')>at('ADAPTER_ABORT_CALL')))return unavailable();
  rows.push({role:row.role,selected:row.selected,events:row.events.map(e=>({kind:e.kind,order:e.order}))});
 }
 if(r.valid&&(!r.loaded||!r.sameBuild||!r.sameModule||!r.sameBoot||!r.runtimeMask||rows.length!==2||rows.some(r=>!r.selected)))return unavailable();
 return{schema:1,kind:'P6_REQUEST_LOCAL_SERVER_ORDER_PROJECTED',state:r.valid?'OBSERVED':'UNAVAILABLE',loaded:r.loaded,sameBuild:r.sameBuild,sameModule:r.sameModule,sameBoot:r.sameBoot,runtimeMask:r.runtimeMask,rows,acceptance:0};
}catch{return unavailable();}}
function outer(raw,binding){try{
 if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>8192)return unavailable();
 const r=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(!raw.equals(Buffer.from(JSON.stringify(r)))||!keys(r,['schema','kind','head','run','restored','order','acceptance'])||r.schema!==1||r.kind!=='P6_REQUEST_LOCAL_ORDER_OUTER'||r.head!==binding.head||r.run!==binding.run||typeof r.restored!=='boolean'||r.acceptance!==0)return unavailable();
 const o=r.order;if(keys(o,['schema','kind','state','acceptance'])&&o.schema===1&&o.kind==='P6_REQUEST_LOCAL_SERVER_ORDER_PROJECTED'&&o.state==='UNAVAILABLE'&&o.acceptance===0)return unavailable();
 if(!keys(o,['schema','kind','state','loaded','sameBuild','sameModule','sameBoot','runtimeMask','rows','acceptance'])||!['OBSERVED','UNAVAILABLE'].includes(o.state)||o.schema!==1||o.kind!=='P6_REQUEST_LOCAL_SERVER_ORDER_PROJECTED'||o.acceptance!==0)return unavailable();
 const check=project(Buffer.from(JSON.stringify({schema:1,kind:'P6_REQUEST_LOCAL_SERVER_ORDER',head:binding.head,run:binding.run,loaded:o.loaded,sameBuild:o.sameBuild,sameModule:o.sameModule,sameBoot:o.sameBoot,runtimeMask:o.runtimeMask,valid:o.state==='OBSERVED',rows:o.rows,acceptance:0})),binding);
 if(check.state!==o.state)return unavailable();
 return{...check,state:r.restored?check.state:'UNAVAILABLE',restored:r.restored};
}catch{return unavailable();}}
const INNER_READ_STAGES=['NOT_SETTLED','INNER_FILE_ABSENT','INNER_READ_REJECTED','INNER_SCHEMA_REJECTED','INNER_REFUSED','INNER_OBSERVED'];
function inspect(raw,binding){
 const order=project(raw,binding);
 return{innerReadStage:Object.hasOwn(order,'rows')?(order.state==='OBSERVED'?'INNER_OBSERVED':'INNER_REFUSED'):'INNER_SCHEMA_REJECTED',order};
}
function outerStageV2(raw,binding){try{
 if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>8192)return unavailable();
 const r=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(r.schema===1)return outer(raw,binding);
 if(!raw.equals(Buffer.from(JSON.stringify(r)))||!keys(r,['schema','kind','head','run','restored','innerReadStage','order','acceptance'])||r.schema!==2||r.kind!=='P6_REQUEST_LOCAL_ORDER_OUTER'||r.head!==binding.head||r.run!==binding.run||typeof r.restored!=='boolean'||r.acceptance!==0||!INNER_READ_STAGES.includes(r.innerReadStage))return unavailable();
 const {innerReadStage,...old}=r;old.schema=1;
 const checked=outer(Buffer.from(JSON.stringify(old)),binding);
 if(['INNER_REFUSED','INNER_OBSERVED'].includes(innerReadStage)){
  if(!Object.hasOwn(checked,'rows')||r.order.state!==(innerReadStage==='INNER_OBSERVED'?'OBSERVED':'UNAVAILABLE'))return unavailable();
 }else if(!keys(r.order,['schema','kind','state','acceptance'])||r.order.schema!==1||r.order.kind!=='P6_REQUEST_LOCAL_SERVER_ORDER_PROJECTED'||r.order.state!=='UNAVAILABLE'||r.order.acceptance!==0)return unavailable();
 return{...checked,innerReadStage,restored:r.restored,acceptance:0};
}catch{return unavailable();}}
function partialShape(o){return o.capture==='CALLBACK_PARTIAL'&&Number.isSafeInteger(o.sequence)&&o.sequence>=1&&o.sequence<=24;}
function project(raw,binding){try{
 if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>4096)return unavailable();
 const r=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(r.schema!==2)return projectV1(raw,binding);
 if(!raw.equals(Buffer.from(JSON.stringify(r)))||!keys(r,['schema','kind','head','run','capture','sequence','loaded','sameBuild','sameModule','sameBoot','runtimeMask','valid','rows','acceptance'])||!partialShape(r))return unavailable();
 const {capture,sequence,...old}=r;old.schema=1;const checked=projectV1(Buffer.from(JSON.stringify(old)),binding);
 if(!Object.hasOwn(checked,'rows'))return unavailable();
 return{...checked,capture,sequence};
}catch{return unavailable();}}
function outerStage(raw,binding){try{
 if(!Buffer.isBuffer(raw)||raw.length<1||raw.length>8192)return unavailable();
 const r=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(!Object.hasOwn(r.order??{},'capture'))return outerStageV2(raw,binding);
 if(!raw.equals(Buffer.from(JSON.stringify(r)))||r.schema!==2||!keys(r.order,['schema','kind','state','loaded','sameBuild','sameModule','sameBoot','runtimeMask','rows','acceptance','capture','sequence'])||!partialShape(r.order))return unavailable();
 const {capture,sequence,...old}=r.order;const normalized={...r,order:old};const checked=outerStageV2(Buffer.from(JSON.stringify(normalized)),binding);
 if(!Object.hasOwn(checked,'rows'))return unavailable();return{...checked,capture,sequence};
}catch{return unavailable();}}
module.exports={project,unavailable,inspect,outer:outerStage};
