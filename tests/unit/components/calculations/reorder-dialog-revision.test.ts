import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {runInNewContext} from "node:vm";
import test from "node:test";
import * as React from "react";
import * as runtime from "react/jsx-runtime";
import {renderToStaticMarkup} from "react-dom/server";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
type Props = {kind:"row"|"section";ids:readonly string[];index:number;revision:string;pending:boolean};
type Control = {disabled?:boolean;onClick?:(event:{detail:number})=>void;onChange?:(event:{stopPropagation:()=>void;target:{value:string}})=>void};
function fixture(kind:Props["kind"]) {
  let cursor=0, submissions=0, focused=0;
  const slots:unknown[]=[];
  const controls=new Map<string,Control>();
  const effects:(()=>void)[]=[];
  const field={value:"",form:{requestSubmit:()=>{submissions++;}}};
  const dialog={open:false,showModal(){this.open=true;},close(){this.open=false;closeHandler?.();}};
  let closeHandler:(()=>void)|undefined;
  const capture=(type:unknown,props:Record<string,unknown>,key?:string)=>{
    const ref=props.ref as {current:unknown}|undefined;
    if(ref){if(type==="input")ref.current=field;else if(type==="dialog")ref.current=dialog;else if(type==="button")ref.current={focus:()=>{focused++;}};}
    if(type==="dialog")closeHandler=props.onClose as ()=>void;
    if(typeof props["data-testid"]==="string")controls.set(props["data-testid"],props as Control);
    return runtime.jsx(type as never,props,key);
  };
  const file=new URL("../../../../src/components/calculations/ReorderGrip.tsx",import.meta.url);
  const source=readFileSync(file,"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports:Record<string,unknown>={};
  runInNewContext(code,{exports,require:(name:string)=>{
    if(name==="react")return {...React,
      useRef(value:unknown){const index=cursor++;if(!(index in slots))slots[index]={current:value};return slots[index];},
      useState(value:unknown){const index=cursor++;if(!(index in slots))slots[index]=value;return [slots[index],(next:unknown)=>{slots[index]=next;}];},
      useCallback:(fn:unknown)=>fn,useEffect:(fn:()=>void)=>{effects.push(fn);},
    };
    if(name==="react/jsx-runtime")return {...runtime,jsx:capture,jsxs:capture};
    if(name==="@/features/calculations/ordering")return {reorderTo:(ids:readonly string[],from:number,to:number)=>{
      const next=[...ids];const [moved]=next.splice(from,1);next.splice(to,0,moved);return next;
    }};
    throw new Error(`Denied operational import: ${name}`);
  }},{timeout:1000,contextCodeGeneration:{strings:false,wasm:false}});
  const Grip=exports.ReorderGrip as React.ComponentType<Props>;
  function control(suffix:string){const result=controls.get(`${kind}-${suffix}`);assert.ok(result);return result;}
  return {
    render(props:Omit<Props,"kind">){cursor=0;controls.clear();effects.length=0;const html=renderToStaticMarkup(React.createElement(Grip,{...props,kind}));for(const effect of effects)effect();return html;},
    open(){const button=control("grip");assert.ok(button.onClick);button.onClick({detail:0});},
    select(position:number){const select=control("position");assert.ok(select.onChange);select.onChange({stopPropagation(){},target:{value:String(position)}});},
    confirm(){const button=control("move-confirm");assert.ok(button.onClick);button.onClick({detail:0});},
    cancel(){const button=control("move-cancel");assert.ok(button.onClick);button.onClick({detail:0});},
    control,dialog,field,submissions:()=>submissions,focused:()=>focused,source,
  };
}
for(const kind of ["row","section"] as const)test(`surviving keyed ${kind} rejects stale open choice visibly, then cancels and reopens fresh`,()=>{
  const f=fixture(kind);
  const original={ids:["a","b","c"],index:0,revision:"original",pending:false};
  f.render(original);f.open();f.render(original);assert.equal(f.dialog.open,true);
  f.select(3);f.render(original);assert.equal(f.control("move-confirm").disabled,false);
  // Same component/hook slots survive the parent's ID key, now with another live order/index.
  const changed={ids:["c","a","b"],index:1,revision:"refreshed",pending:false};
  const stale=f.render(changed);
  assert.equal(f.dialog.open,true);
  assert.match(stale,/<dialog[\s\S]*role="alert"[\s\S]*Kalkylen har ändrats/);
  assert.equal(f.control("position").disabled,true);
  assert.equal(f.control("move-confirm").disabled,true);
  assert.notEqual(f.control("move-cancel").disabled,true);
  assert.equal(f.submissions(),0);
  f.cancel();f.render(changed);assert.equal(f.dialog.open,false);assert.ok(f.focused()>0);
  f.open();const fresh=f.render(changed);assert.equal(f.dialog.open,true);assert.doesNotMatch(fresh,/role="alert"/);
  assert.notEqual(f.control("position").disabled,true);
  f.select(1);f.render(changed);assert.equal(f.control("move-confirm").disabled,false);
  f.confirm();assert.equal(f.submissions(),1);assert.equal(f.field.value,"a,c,b");
});

test("the original stale/pending submission rejection still prevents inert form submission",()=>{
  const f=fixture("row");const props={ids:["a","b"],index:0,revision:"one",pending:false};
  f.render(props);f.open();f.render(props);f.select(2);f.render(props);
  const warning=f.render({...props,revision:"two"});assert.match(warning,/<dialog/);
  // Deliberate direct callback bypass of a disabled button still reaches the unchanged guard.
  f.confirm();assert.equal(f.submissions(),0);
  f.render({...props,revision:"two"});f.open();f.render({...props,revision:"two"});f.select(2);
  f.render({...props,revision:"two",pending:true});assert.equal(f.control("move-confirm").disabled,true);
  f.confirm();assert.equal(f.submissions(),0);
});

// Controlled persistent hook slots and inert DOM/form refs exercise actual TSX handlers.
// No real calculation action, React browser modal/focus lifecycle or persistence is exercised.

for(const kind of ["row","section"] as const)test(`header-only revision marks open ${kind} dialog stale even with identical sibling order`,()=>{
  const f=fixture(kind);
  const original={ids:["a","b","c"],index:0,revision:"header-title-one/same-order",pending:false};
  f.render(original);f.open();f.render(original);f.select(2);f.render(original);
  const changed={...original,revision:"header-title-two/same-order"};
  const html=f.render(changed);
  assert.equal(f.dialog.open,true);
  assert.match(html,/<dialog[\s\S]*role="alert"[\s\S]*Kalkylen har ändrats/);
  assert.doesNotMatch(html,/Ordningen har ändrats/);
  assert.equal(f.control("position").disabled,true);
  assert.equal(f.control("move-confirm").disabled,true);
  assert.equal(f.submissions(),0);
  f.cancel();f.render(changed);f.open();
  const reopened=f.render(changed);assert.doesNotMatch(reopened,/role="alert"/);
  assert.notEqual(f.control("position").disabled,true);
});
