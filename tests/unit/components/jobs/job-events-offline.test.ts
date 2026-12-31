import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import * as React from "react";
import * as runtime from "react/jsx-runtime";
import {renderToStaticMarkup} from "react-dom/server";
import test from "node:test";
import ts from "typescript";

type Events={error:string|null;rows:{id:string;eventType:string;occurredAt:string}[]};
function fixture(){
 let refreshes=0,handler:(()=>void)|undefined;
 const navigator={onLine:false};const effects:Array<()=>void>=[];
 const compiled={exports:{} as Record<string,unknown>};
 const filename=new URL("../../../../src/components/jobs/JobEventsPanel.tsx",import.meta.url);
 const code=ts.transpileModule(readFileSync(filename,"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const capture=(type:unknown,props:Record<string,unknown>,key?:string)=>{if(type==="button")handler=props.onClick as ()=>void;return runtime.jsx(type as never,props,key);};
 runInNewContext(code,{module:compiled,exports:compiled.exports,navigator,require:(name:string)=>{
  if(name==="react")return {...React,useSyncExternalStore:(_subscribe:unknown,get:()=>boolean)=>get(),useTransition:()=>[false,(callback:()=>void)=>callback()],useEffect:(effect:()=>void)=>effects.push(effect)};
  if(name==="react/jsx-runtime")return {...runtime,jsx:capture,jsxs:(type:unknown,props:Record<string,unknown>,key?:string)=>{if(type==="button")handler=props.onClick as ()=>void;return runtime.jsxs(type as never,props,key);}};
  if(name==="next/navigation")return {useRouter:()=>({refresh:()=>{refreshes++;}})};
  throw Error("Unexpected runtime import");
 }});
 const Panel=compiled.exports.JobEventsPanel as React.ComponentType<{events:Events;compact:boolean}>;
 return {navigator,refreshes:()=>refreshes,effects,click:()=>{assert.ok(handler);handler();},render:(events:Events,compact:boolean)=>{handler=undefined;return renderToStaticMarkup(React.createElement(Panel,{events,compact}));}};
}
for(const compact of [false,true])test(`known offline retry preserves failure without refresh; manual reconnect works (${compact})`,()=>{
 const f=fixture();const events={error:"Synthetic read failure",rows:[]};
 f.render(events,compact);f.click();f.click();assert.equal(f.refreshes(),0);
 const offline=f.render(events,compact);assert.match(offline,/Synthetic read failure/);assert.match(offline,/Du verkar vara offline/);assert.match(offline,/aria-disabled="false"/);assert.doesNotMatch(offline,/Hämtar händelser…/);
 assert.doesNotMatch(f.render({...events},compact),/Du verkar vara offline/);
 f.render(events,compact);
 f.navigator.onLine=true;assert.equal(f.refreshes(),0,"reconnection does not automatically retry");
 const settle=f.effects[f.effects.length-2];f.click();f.click();assert.equal(f.refreshes(),1);
 const busy=f.render(events,compact);assert.match(busy,/aria-disabled="true"/);assert.match(busy,/Hämtar händelser…/);assert.doesNotMatch(busy,/Du verkar vara offline/);
 settle();const settled=f.render(events,compact);assert.match(settled,/aria-disabled="false"/);assert.match(settled,/Synthetic read failure/);
 const fresh=f.render({...events},compact);assert.doesNotMatch(fresh,/Du verkar vara offline|Hämtar händelser…/);
 assert.match(f.render({error:null,rows:[]},compact),/Inga händelser/);
 assert.match(f.render({error:null,rows:[{id:"row",eventType:"created",occurredAt:"2026-12-31T12:00:00Z"}]},compact),/Skapad/);
});
// Actual component and shared per-projection store, inert hook/router boundaries.
// This does not claim native browser focus, Flight or network verification.
