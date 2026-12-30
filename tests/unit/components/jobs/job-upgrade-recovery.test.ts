import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {runInNewContext} from "node:vm";
import {webcrypto} from "node:crypto";
import test from "node:test";
import ts from "typescript";
const require=createRequire(import.meta.url);
function compile(file:string,imports:Record<string,unknown>){
 const compiled={exports:{} as Record<string,unknown>};
 const code=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 runInNewContext(code,{module:compiled,exports:compiled.exports,crypto:webcrypto,require:(name:string)=>{if(name in imports)return imports[name];assert.equal(name,"react/jsx-runtime");return require(name);}});
 return compiled.exports;
}
for (const failure of ["returned", "thrown", "detail"]) {
test(`failed current-job fetch (${failure}) offers distinct read recovery without another upgrade call`,async()=>{
 let cursor=0,saves=0,reads=0,release:((value:unknown)=>void)|undefined;
 const cells:unknown[]=[];
 const hooks={useState:(initial:unknown)=>{const slot=cursor++;if(!(slot in cells))cells[slot]=typeof initial==="function"?(initial as ()=>unknown)():initial;return [cells[slot],(next:unknown)=>{cells[slot]=typeof next==="function"?(next as (old:unknown)=>unknown)(cells[slot]):next;}]},useRef:(initial:unknown)=>{const slot=cursor++;if(!(slot in cells))cells[slot]={current:initial};return cells[slot];}};
 const domain=compile("src/features/jobs/job-upgrade-domain.ts",{});
 const actions={upgradeJobToProjektAction:async()=>{saves++;return {ok:false,code:"PREVIEW_STALE",message:"Synthetic stale"};},refetchJobMembersAction:async()=>{reads++;if(reads===1){if(failure==="thrown")throw Error("Synthetic read failure");return {ok:false,code:"SERVER_ERROR",message:failure==="detail"?"Syntetisk särskild läsdetalj":"Uppgifterna kunde inte hämtas. Försök igen."};}return new Promise(resolve=>{release=resolve;});}};
 const moduleExports=compile("src/components/jobs/JobUpgradeDialog.tsx",{react:hooks,"@/components/crm/Dialog":{Dialog:"dialog"},"@/components/ui/Button":{Button:"button"},"@/features/jobs/actions":actions,"@/features/jobs/job-upgrade-domain":domain});
 const Component=moduleExports.JobUpgradeDialog as (props:Record<string,unknown>)=>unknown;
 const render=()=>{cursor=0;return Component({jobId:"11111111-1111-4111-8111-111111111111",expectedState:"a".repeat(64),type:"order"});};
 function find(node:unknown,id:string):Record<string,unknown>|undefined{if(!node||typeof node!=="object")return;const el=node as {props?:Record<string,unknown>};if(!el.props)return;if(el.props["data-testid"]===id)return el.props;for(const child of [el.props.children].flat()){const found=find(child,id);if(found)return found;}}
 const click=async(tree:unknown,id:string)=>{const props=find(tree,id);assert.ok(props,id);await (props.onClick as ()=>unknown)();};
 let tree=render();await click(tree,"job-upgrade-open");tree=render();(find(tree,"job-upgrade-consent")!.onChange as (event:unknown)=>void)({target:{checked:true}});tree=render();await click(tree,"job-upgrade-confirm");tree=render();
 await click(tree,"job-upgrade-refetch");tree=render();assert.equal(String(find(tree,"job-upgrade-error")!.children),failure==="detail"?"Syntetisk särskild läsdetalj":"Uppgifterna kunde inte hämtas. Välj ”Hämta aktuellt jobb och bekräfta igen”.");
 const failedRetry=find(tree,"job-upgrade-retry")!;
 assert.equal(failedRetry.children,"Försök uppgradera igen");
 assert.equal(failedRetry.disabled,false);
 assert.equal(find(tree,"job-upgrade-consent")!.checked,true);
 const failedRead=find(tree,"job-upgrade-refetch")!;
 assert.equal(failedRead.disabled,false);
 assert.equal(failedRead.children,"Hämta aktuellt jobb och bekräfta igen");
 if(failure!=="detail")assert.ok(String(find(tree,"job-upgrade-error")!.children).includes("”"+failedRead.children+"”"));
 assert.equal(saves,1);
 const pending=click(tree,"job-upgrade-refetch");tree=render();assert.equal(find(tree,"job-upgrade-error"),undefined);assert.equal(find(tree,"job-upgrade-refetch")!.disabled,true);assert.equal(saves,1);assert.equal(reads,2);
 assert.ok(release);release({ok:true,projection:{expectedState:"b".repeat(64)}});await pending;tree=render();assert.equal(find(tree,"job-upgrade-error"),undefined);assert.equal(find(tree,"job-upgrade-consent")!.checked,false);assert.equal(find(tree,"job-upgrade-confirm")!.disabled,true);assert.equal(saves,1);
});

}
