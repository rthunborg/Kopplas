import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require=createRequire(import.meta.url),React=require("react"),ts=require("typescript");
const {renderToStaticMarkup}=require("react-dom/server");
let reset: ((event:{preventDefault:()=>void})=>void)|undefined;
function render(status:string,generation:number,draftRevision:number,pending=false,unchangedReply=false){
 const filename=new URL("../../../../src/components/resources/PersonSchedulePanel.tsx",import.meta.url);
 const code=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const compiled={exports:{} as Record<string,unknown>};
 const reply={status,message:"Resurspersonen har sparats."};
 const prior=unchangedReply?reply:{status:"idle",message:""};
 const imports=(name:string):unknown=>{
  if(name==="react")return {...React,useActionState:()=>[reply,()=>{throw Error("No save during render");},pending],useState:(initial:unknown)=>React.useState(initial===0?draftRevision:initial===null?{prior,revision:generation}:initial)};
  if(name==="@/features/resources/actions")return {saveResourceProfileAction:()=>{throw Error("No mutation in presentation proof");}};
  if(name==="@/components/ui/Button")return {Button:(props:Record<string,unknown>)=>React.createElement("button",props)};
  if(name==="react/jsx-runtime"){
   const runtime=require(name);
   const capture=(type:unknown,props:Record<string,unknown>,key:unknown)=>{
    if(type==="form")reset=props.onReset as typeof reset;
    return runtime.jsx(type,props,key);
   };
   return {...runtime,jsx:capture,jsxs:capture};
  }
  return require(name);
 };
 new Function("require","module","exports",code)(imports,compiled,compiled.exports);
 return renderToStaticMarkup(React.createElement(compiled.exports.PersonSchedulePanel,{membershipId:"synthetic",inactive:false,profile:null,defaultSchedule:[],workRoles:[],resourceSaveFailureOnce:false}));
}
test("only a confirmed current generation renders saved feedback",()=>{
 assert.match(render("success",3,3),/resource-save-status/);
 assert.doesNotMatch(render("success",3,3),/resource-unsaved-status/);
 for(const draft of [4,5]){const html=render("success",3,draft);assert.doesNotMatch(html,/resource-save-status/);assert.match(html,/resource-unsaved-status/);}
});
test("pending next save hides old success, late older completion keeps newer draft unsaved",()=>{
 assert.doesNotMatch(render("success",3,3,true),/resource-save-status/);
 assert.match(render("success",3,4,true),/resource-unsaved-status/);
 assert.match(render("success",3,4,false),/resource-unsaved-status/);
 assert.doesNotMatch(render("success",4,4,false),/resource-unsaved-status/);
});
test("initial and error feedback stay distinct from successful persistence",()=>{
 assert.doesNotMatch(render("idle",-1,0),/resource-save-status|resource-unsaved-status/);
 const error=render("error",2,3);assert.match(error,/resource-save-error/);assert.match(error,/resource-unsaved-status/);assert.doesNotMatch(error,/resource-save-status/);
});
// Actual component markup with inert action boundary; delayed edits, native form payload
// and input/select retention require the separate real browser qualification.

test("cancelled or invalid attempt with unchanged prior success cannot confirm a new draft",()=>{
 const html=render("success",3,3,false,true);
 assert.doesNotMatch(html,/resource-save-status/);
 assert.match(html,/resource-unsaved-status/);
});

test("local native auto-reset is prevented without invoking submission or changing payload fields",()=>{
 const html=render("idle",-1,0);
 assert.ok(reset);let prevented=0;reset({preventDefault:()=>{prevented++;}});assert.equal(prevented,1);
 for(const field of ["membershipId","existingSchedule","existingExceptions","existingCalendarDate","resourceSaveFailureOnce"])
  assert.ok(html.includes('name="'+field+'"'));
 assert.match(html,/name="defaultWorkRoleId"/);assert.match(html,/name="personExceptionKind"/);
});
// Native reset prevention is exercised here; actual controlled select retention
// during delayed action completion requires independent real Next/Chrome evidence.
