import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {runInNewContext} from "node:vm";
import test from "node:test";
import ts from "typescript";
const require=createRequire(import.meta.url);
const initial={status:"idle",values:{},formError:null};
function controller(){
 let reply=initial,pending=false,cursor=0,focus=0;
 const cells:unknown[]=[];const effects:Array<()=>void>=[];
 const hooks={
  useState:(value:unknown)=>{const slot=cursor++;if(!(slot in cells))cells[slot]=value;return [cells[slot],(next:unknown)=>{cells[slot]=next;}];},
  useRef:(value:unknown)=>{const slot=cursor++;if(!(slot in cells))cells[slot]={current:value};return cells[slot];},
  useActionState:()=>[reply,()=>{throw Error("No real action");},pending],
  useEffect:(effect:()=>void,deps:unknown[])=>{const slot=cursor++;const old=cells[slot] as unknown[]|undefined;if(!old||deps.some((value,index)=>!Object.is(value,old[index])))effects.push(effect);cells[slot]=deps;},
 };
 const compiled={exports:{} as Record<string,unknown>};
 const source=readFileSync(new URL("../../../../src/components/jobs/JobEditDialog.tsx",import.meta.url),"utf8");
 const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 runInNewContext(code,{module:compiled,exports:compiled.exports,require:(name:string)=>{
  if(name==="react")return hooks;
  if(name==="react/jsx-runtime")return require(name);
  if(name==="@/components/ui/Button")return {Button:"button"};
  if(name==="@/features/jobs/actions")return {updateJobAction:()=>{throw Error("No action allowed");}};
  if(name==="@/features/jobs/action-state")return {JOB_ACTION_INITIAL:initial,isRetryableJobError:()=>false};
  if(name==="@/features/jobs/types")return {JOB_STATUSES:["created"],JOB_STATUS_LABELS:{created:"Skapat"}};
  throw Error("Unexpected import");
 }});
 const Component=compiled.exports.JobEditDialog as (props:Record<string,unknown>)=>unknown;
 function find(node:unknown,predicate:(props:Record<string,unknown>)=>boolean):Record<string,unknown>|undefined{
  if(!node||typeof node!=="object")return;const element=node as {props?:Record<string,unknown>};if(!element.props)return;
  if(predicate(element.props))return element.props;
  for(const child of [element.props.children].flat()){const found=find(child,predicate);if(found)return found;}
 }
 function render(){cursor=0;const tree=Component({jobId:"synthetic",title:"Jobb",status:"created",plannedStartDate:null,plannedEndDate:null});const trigger=find(tree,p=>p["data-testid"]==="job-edit-open")!;(trigger.ref as {current:unknown}).current={focus:()=>{focus++;}};for(const effect of effects.splice(0))effect();return tree;}
 return {render,find,setReply:(value:typeof initial)=>{reply=value;pending=false;},setPending:()=>{pending=true;},focus:()=>focus};
}
function click(props:Record<string,unknown>){(props.onClick as ()=>void)();}
function submit(c:ReturnType<typeof controller>,tree:unknown){const form=c.find(tree,p=>typeof p.action==="function")!;assert.ok(form);(form.onSubmitCapture as (()=>void)|undefined)?.();c.setPending();c.render();}
test("two fresh consecutive success replies close each submission and restore trigger focus",()=>{
 const c=controller();let tree=c.render();
 for(let index=0;index<2;index++){
  click(c.find(tree,p=>p["data-testid"]==="job-edit-open")!);tree=c.render();submit(c,tree);
  c.setReply({status:"success",values:{},formError:null});c.render();tree=c.render();
  assert.equal(c.find(tree,p=>p["data-testid"]==="job-edit-dialog"),undefined);
 }
 assert.equal(c.focus(),2);
});
test("cancelled pending completion cannot close reopened edit; error retains the current dialog",()=>{
 const c=controller();let tree=c.render();click(c.find(tree,p=>p["data-testid"]==="job-edit-open")!);tree=c.render();submit(c,tree);
 click(c.find(tree,p=>p["data-testid"]==="job-edit-cancel")!);tree=c.render();click(c.find(tree,p=>p["data-testid"]==="job-edit-open")!);tree=c.render();
 c.setReply({status:"success",values:{},formError:null});c.render();tree=c.render();assert.ok(c.find(tree,p=>p["data-testid"]==="job-edit-dialog"));
 submit(c,tree);c.setReply({status:"error",values:{},formError:null});c.render();tree=c.render();assert.ok(c.find(tree,p=>p["data-testid"]==="job-edit-dialog"));
});
// Actual component/controller effects with inert hook scheduler, not native focus/browser proof.

test("re-clicking the enabled opener during an active submission keeps the same edit session",()=>{
 const c=controller();let tree=c.render();
 click(c.find(tree,p=>p["data-testid"]==="job-edit-open")!);tree=c.render();submit(c,tree);tree=c.render();
 const saving=c.find(tree,p=>p["data-testid"]==="job-edit-save")!;assert.equal(saving.disabled,true);
 click(c.find(tree,p=>p["data-testid"]==="job-edit-open")!);tree=c.render();
 c.setReply({status:"success",values:{},formError:null});c.render();tree=c.render();
 assert.equal(c.find(tree,p=>p["data-testid"]==="job-edit-dialog"),undefined);
 assert.equal(c.focus(),1);
});
