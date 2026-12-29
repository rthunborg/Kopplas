import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require=createRequire(import.meta.url),ts=require("typescript") as typeof import("typescript");
const source=readFileSync(new URL("../../../../src/components/jobs/JobWorkspaceShell.tsx",import.meta.url),"utf8");
// Compile the exact exported control, excluding unrelated workspace/server type imports.
const body=source.slice(source.indexOf("export function JobWorkspaceRetry("));
function mount(pending=false,throwRead=false){
 let reads=0;const effects:Array<()=>void>=[];
 const compiled={exports:{} as Record<string,unknown>};
 const code=ts.transpileModule(body,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports","useRouter","useTransition","useRef","useEffect","PendingHint","control","useContext","ShellReadContext",code)(require,compiled,compiled.exports,()=>({refresh:()=>{reads++;if(throwRead)throw Error("inert read failure");}}),()=>[pending,(callback:()=>void)=>callback()],(initial:unknown)=>({current:initial}),(effect:()=>void)=>effects.push(effect),()=>null,"original-control",()=>null,null);
 const component=compiled.exports.JobWorkspaceRetry as (props:{children:string})=>import("react").ReactElement;
 const tree=component({children:"HÃ¤mta medlemmar igen"});
 const children=tree.props as {children:import("react").ReactElement[]};
 const button=children.children[0].props as {onClick:()=>void;children:string;"aria-disabled":boolean;disabled?:boolean};
 const slot=children.children[1].props as {className:string;children:false | import("react").ReactElement<{pending:boolean;label:string}>};
 return {button,reads:()=>reads,effects,slot,hint:slot.children ? slot.children.props : null};
}
test("same-tick duplicate read suppressed, stable accessible name and local progress only",()=>{
 const m=mount();m.button.onClick();m.button.onClick();assert.equal(m.reads(),1);assert.equal(m.button.children,"HÃ¤mta medlemmar igen");assert.equal(m.button.disabled,undefined);assert.equal(m.hint,null);assert.match(m.slot.className,/h-4 w-5/);
});
test("pending activation is inert; settled effect permits another explicit attempt",()=>{
 const busy=mount(true);busy.button.onClick();assert.equal(busy.reads(),0);assert.equal(busy.button["aria-disabled"],true);assert.ok(busy.hint);assert.equal(busy.hint.pending,true);assert.match(busy.slot.className,/h-4 w-5/);
 const settled=mount();settled.button.onClick();settled.effects[0]();settled.button.onClick();assert.equal(settled.reads(),2);
});
test("synchronous read failure releases immediate lock without claiming a success",()=>{
 const failed=mount(false,true);failed.button.onClick();failed.button.onClick();assert.equal(failed.reads(),2);assert.equal(failed.button.children,"HÃ¤mta medlemmar igen");
});

test("same-job native query is exact and unrelated routes fall back to Next",()=>{
 const start=source.indexOf("export function sameJobWorkspaceQuery(");
 const end=source.indexOf("export function shellTabDuringRead",start);
 const compiledModule={exports:{} as Record<string,unknown>};
 const code=ts.transpileModule(source.slice(start,end),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("module","exports",code)(compiledModule,compiledModule.exports);
 const read=compiledModule.exports.sameJobWorkspaceQuery as (id:string,path:string,query:string)=>string|null;
 assert.equal(read("one","/jobs/one","?tab=work-orders&view=mine"),"?tab=work-orders&view=mine");
 assert.equal(read("one","/jobs/one",""),"");
 assert.equal(read("one","/jobs/two","?tab=work-orders"),null);
 assert.equal(read("one","/jobs/one/child","?tab=work-orders"),null);
 assert.equal(read("one","/customers/one","?tab=work-orders"),null);
});

test("native tab visibility is active only during shell retry including Back and Forward",()=>{
 const start=source.indexOf("export function shellTabDuringRead(");
 const end=source.indexOf("const ShellReadContext",start);
 const compiledTab={exports:{} as Record<string,unknown>};
 const code=ts.transpileModule(source.slice(start,end),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("module","exports",code)(compiledTab,compiledTab.exports);
 const tab=compiledTab.exports.shellTabDuringRead as (next:string|null,native:string|null,reads:number)=>string|null;
 assert.equal(tab("overview","?tab=events&workOrder=A&returnTo=kept",0),"overview");
 assert.equal(tab("overview","?tab=events&workOrder=A&returnTo=kept",1),"events");
 assert.equal(tab("work-orders","?tab=overview&workOrder=A",1),"overview");
 assert.equal(tab("overview","?tab=work-orders&workOrder=A",1),"work-orders");
 assert.equal(tab("overview","?tab=events",0),"overview");
 assert.equal(tab("overview",null,1),"overview");
});
