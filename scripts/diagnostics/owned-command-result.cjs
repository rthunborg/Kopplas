'use strict';
// Node22.23.2 sync require of this unchanged, no-TLA ESM reuses one validator.
const {projectOwnedCommandWitness}=require('./owned-command-ack.mjs');
const ANNOTATION='p6-owned-command-ack',CAP=2048,OUTER_CAP=8192;
const unknown=()=>({schema:1,kind:'P6_OWNED_COMMAND_ACK',scope:'ADMITTED_BASELINE_TITLE_TAX',
 orderBasis:'OWNED_NODE_CALLBACK_DELIVERY',capture:'UNKNOWN',rows:['TITLE','TAX'].map(role=>({role,command:'UNKNOWN',invocation:'UNKNOWN',acknowledgment:'UNKNOWN',acknowledgmentOrder:'UNKNOWN',terminal:'UNKNOWN'})),restoration:'UNAVAILABLE',acceptance:0});
function final(value){return projectOwnedCommandWitness(value);}
function encode(value){const text=JSON.stringify(final(value));if(Buffer.byteLength(text)<1||Buffer.byteLength(text)>CAP)throw Error('P6_COMMAND_ANNOTATION_CAP');return text;}
function read(annotations){
 if(!Array.isArray(annotations)||annotations.length>16)throw Error('P6_COMMAND_ANNOTATIONS');
 const rows=annotations.filter(x=>x&&x.type===ANNOTATION);
 if(rows.length!==1)throw Error('P6_COMMAND_ANNOTATION_COUNT');
 const row=rows[0];
 if(Object.getPrototypeOf(row)!==Object.prototype||Object.keys(row).sort().join(',')!=='description,type'||typeof row.description!=='string'
   ||Buffer.byteLength(row.description)<1||Buffer.byteLength(row.description)>CAP)throw Error('P6_COMMAND_ANNOTATION_SHAPE');
 const value=JSON.parse(row.description),projected=final(value);
 if(JSON.stringify(projected)!==row.description)throw Error('P6_COMMAND_ANNOTATION_CANONICAL');
 return projected;
}
function augmentOuter(base,observation){
 if(!Buffer.isBuffer(base)||base.length<1||base.length>OUTER_CAP)throw Error('P6_COMMAND_OUTER_CAP');
 const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(base));
 if(!base.equals(Buffer.from(JSON.stringify(value)))||Object.hasOwn(value,'ownedCommandAck'))throw Error('P6_COMMAND_OUTER_BASE');
 let projected;try{projected=final(observation);}catch{projected=final(unknown());}
 const bytes=Buffer.from(JSON.stringify({...value,ownedCommandAck:projected}));
 // Optional loss never raises an existing byte cap or replaces native evidence.
 return bytes.length<=OUTER_CAP?bytes:base;
}
module.exports={ANNOTATION,CAP,final,encode,read,unknown,augmentOuter};
