/** Actual correction component with modeled hooks/effects; no browser, action or network evidence. */
import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {runInNewContext} from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
type Props = {quoteId:string;quoteVersionId:string};
type ModelNode = {type:unknown;key?:string|null;props:Record<string,unknown>};
type Effect = {deps:readonly unknown[];cleanup?:()=>void};
type Frame = {cells:unknown[];effects:Map<number,Effect>;cursor:number;alive:boolean};
type Request = {url:string;signal?:AbortSignal;resolve:(value:unknown)=>void;reject:(reason:unknown)=>void};
const Q1="11111111-1111-4111-8111-111111111111", Q2="22222222-2222-4222-8222-222222222222";
const V1="33333333-3333-4333-8333-333333333333", V2="44444444-4444-4444-8444-444444444444";
const A={sourceType:"customer",sourceId:"55555555-5555-4555-8555-555555555555",label:"Synthetic customer",email:"customer@example.test"};
const B={sourceType:"contact",sourceId:"66666666-6666-4666-8666-666666666666",label:"Synthetic contact",email:"contact@example.test"};
const options={timeout:5000,concurrency:false};
function compile(file:string,imports:Record<string,unknown>,globals:Record<string,unknown>={}) {
  const compiled={exports:{} as Record<string,unknown>};
  const code=ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  runInNewContext(code,{module:compiled,exports:compiled.exports,...globals,require:(name:string)=>{
    if(Object.hasOwn(imports,name))return imports[name];
    assert.equal(name,"react/jsx-runtime","only the real JSX runtime may resolve outside the explicit seams");
    return require(name);
  }},{timeout:1000,contextCodeGeneration:{strings:false,wasm:false}});
  return compiled.exports;
}
function harness() {
  const frames=new Map<string,Frame>();
  let current:Frame|undefined, queue:Array<()=>void>=[],visited=new Set<string>(),props:Props={quoteId:Q1,quoteVersionId:V1};
  let disposed=false,lateWrites=0,actionCalls=0,actionPending=false;
  const requests:Request[]=[];
  const action=()=>{actionCalls++;throw Error("The correction action must never execute");};
  const stateModule=compile("src/features/quotes/mark-sent-action-state.ts",{});
  let actionState=stateModule.MARK_SENT_ACTION_INITIAL;
  const frame=()=>{assert.ok(current);return current;};
  const hooks={
    useActionState:(received:unknown,seed:unknown)=>{assert.equal(received,action);assert.equal(seed,stateModule.MARK_SENT_ACTION_INITIAL);frame().cursor++;return [actionState,action,actionPending];},
    useState:(initial:unknown)=>{
      const f=frame(),slot=f.cursor++;
      if(!(slot in f.cells))f.cells[slot]=typeof initial==="function"?(initial as ()=>unknown)():initial;
      return [f.cells[slot],(next:unknown)=>{
        if(!f.alive){lateWrites++;return;}
        f.cells[slot]=typeof next==="function"?(next as (old:unknown)=>unknown)(f.cells[slot]):next;
      }];
    },
    useRef:(initial:unknown)=>{const f=frame(),slot=f.cursor++;if(!(slot in f.cells))f.cells[slot]={current:initial};return f.cells[slot];},
    useEffect:(effect:()=>void|(()=>void),deps:readonly unknown[])=>{
      const f=frame(),slot=f.cursor++,old=f.effects.get(slot);
      if(!old||old.deps.length!==deps.length||deps.some((v,i)=>!Object.is(v,old.deps[i])))queue.push(()=>{
        old?.cleanup?.();
        const cleanup=effect();
        f.effects.set(slot,{deps:[...deps],cleanup:typeof cleanup==="function"?cleanup:undefined});
      });
    },
  };
  const component=compile("src/components/quotes/CorrectQuoteDeliveryRecipient.tsx",{react:hooks,"@/features/quotes/actions":{correctPendingQuoteDeliveryRecipientAction:action},"@/features/quotes/mark-sent-action-state":stateModule},{AbortController,fetch:(url:string,init?:{signal:AbortSignal})=>{
    assert.match(url,/^\/api\/quotes\/[0-9a-f-]+\/delivery-recipients$/);
    if(init)assert.deepEqual(Object.keys(init),["signal"],"GET only: no body, method or extra transport options");
    return new Promise((resolve,reject)=>requests.push({url,signal:init?.signal,resolve,reject}));
  }}).CorrectQuoteDeliveryRecipient as (p:Props)=>unknown;
  function resolve(node:unknown,position:string):unknown {
    if(Array.isArray(node))return node.map((child,index)=>resolve(child,position+"/"+index));
    if(!node||typeof node!=="object"||!("props" in node))return node;
    const element=node as ModelNode;
    if(typeof element.type==="function") {
      const key=position+"/"+JSON.stringify(element.key??null)+"/"+element.type.name;
      let f=frames.get(key);if(!f){f={cells:[],effects:new Map(),cursor:0,alive:true};frames.set(key,f);}
      visited.add(key);f.cursor=0;current=f;
      const output=(element.type as (p:Record<string,unknown>)=>unknown)(element.props);current=undefined;
      return resolve(output,key);
    }
    return {type:element.type,key:element.key,props:{...element.props,children:resolve(element.props.children,position+"/children")}};
  }
  function commit() {
    for(const [key,f] of frames)if(!visited.has(key)){for(const effect of f.effects.values())effect.cleanup?.();f.alive=false;frames.delete(key);}
    const work=queue;queue=[];for(const effect of work)effect();
  }
  function render(next:Props=props,shouldCommit=true):unknown {
    assert.equal(disposed,false);props=next;queue=[];visited=new Set();
    // Outer instance stays fixed. Only real nested element keys model child replacement.
    const output=resolve({type:component,props},"root");if(shouldCommit)commit();assert.equal(actionCalls,0);return output;
  }
  return {requests,render,commit,action,
    setPending(value:boolean){actionPending=value;},
    setActionState(value:unknown){actionState=value;},
    lateWrites:()=>lateWrites,
    dispose(){for(const f of frames.values()){for(const effect of f.effects.values())effect.cleanup?.();f.alive=false;}frames.clear();disposed=true;assert.equal(actionCalls,0);},
  };
}
function nodes(tree:unknown):ModelNode[] {
  if(Array.isArray(tree))return tree.flatMap(nodes);
  if(!tree||typeof tree!=="object"||!("props" in tree))return [];
  const node=tree as ModelNode;return [node,...nodes(node.props.children)];
}
function one(tree:unknown,predicate:(node:ModelNode)=>boolean):ModelNode {const found=nodes(tree).filter(predicate);assert.equal(found.length,1);return found[0];}
function text(tree:unknown):string {
  if(Array.isArray(tree))return tree.map(text).join(" ");
  if(typeof tree==="string"||typeof tree==="number")return String(tree);
  return tree&&typeof tree==="object"&&"props" in tree?text((tree as ModelNode).props.children):"";
}
const submit=(tree:unknown)=>one(tree,node=>node.type==="button"&&node.props.type==="submit");
const select=(tree:unknown)=>one(tree,node=>node.type==="select"&&node.props["aria-label"]==="Ny e-postmottagare");
const retry=(tree:unknown)=>one(tree,node=>node.type==="button"&&text(node)==="Hämta mottagare igen");
function click(node:ModelNode){assert.equal(node.props.type,"button");(node.props.onClick as ()=>void)();}
function choose(tree:unknown,value:string){(select(tree).props.onChange as (e:{target:{value:string}})=>void)({target:{value}});}
function hidden(tree:unknown){return Object.fromEntries(nodes(tree).filter(node=>node.type==="input"&&node.props.type==="hidden").map(node=>[node.props.name,node.props.value]));}
function safeUnknown(tree:unknown){
  assert.equal(nodes(tree).filter(node=>node.type==="form"||node.type==="select"||node.type==="input").length,0);
  assert.doesNotMatch(text(tree),/Synthetic customer|Synthetic contact|example\.test|Leveransen väntar fortfarande|Den nya leveransen väntar/);
  assert.doesNotMatch(text(tree),/SYNTHETIC_INTERNAL_DETAIL|Not authorized|Quote unavailable/);
}
function contract(tree:unknown,quoteId=Q1,quoteVersionId=V1){
  assert.deepEqual(Object.keys(hidden(tree)).sort(),["quote_id","quote_version_id","recipient_source_id","recipient_source_type"]);
  assert.equal(hidden(tree).quote_id,quoteId);
  assert.equal(hidden(tree).quote_version_id,quoteVersionId);
  assert.equal(select(tree).props.required,true);
  assert.equal(submit(tree).props.type,"submit");
  assert.equal(nodes(tree).filter(node=>node.type==="form").length,1);
  assert.equal(one(tree,node=>node.type==="form").props["data-testid"],"correct-quote-delivery-recipient-form");
  assert.doesNotMatch(text(tree),/SYNTHETIC_INTERNAL_DETAIL|Not authorized|Quote unavailable/);
}
async function settle(){for(let i=0;i<12;i++)await Promise.resolve();}
const success=(candidates:unknown,pendingDelivery:unknown=true)=>({ok:true,status:200,json:async()=>({candidates,pendingDelivery})});

test("unknown read announces loading; confirmed pending preserves the action contract and deliberate choice", options, async () => {
  const h = harness();
  try {
    // Setup: an unresolved read has no correction authority or recipient data.
    let tree = h.render();
    safeUnknown(tree);
    assert.match(text(tree), /Hämtar mottagare…/);
    assert.equal(h.requests.length, 1);

    // Act: complete the existing GET, then deliberately select its candidate.
    h.requests[0].resolve(success([A]));
    await settle();
    tree = h.render();
    contract(tree);
    assert.match(text(tree), /Leveransen väntar fortfarande/);
    assert.equal(select(tree).props.value, "");
    assert.equal(submit(tree).props.disabled, true);
    const opts = nodes(tree).filter(node => node.type === "option");
    assert.equal(opts.length, 2);
    assert.equal(opts[0].props.value, "");
    assert.equal(opts[1].props.value, "customer:" + A.sourceId);
    choose(tree, "customer:" + A.sourceId);
    tree = h.render();

    // Assert: exactly the existing form contract; the action is never invoked.
    assert.equal(submit(tree).props.disabled, false);
    assert.equal(hidden(tree).recipient_source_type, "customer");
    assert.equal(hidden(tree).recipient_source_id, A.sourceId);
    assert.equal(one(tree, node => node.type === "form").props.action, h.action);
    assert.equal(one(tree, node => node.type === "form").props.noValidate, undefined);
  } finally {
    h.dispose();
  }
});

test("only confirmed pending successful empty is neutral, never a no-delivery claim", options, async () => {
  const h = harness();
  try {
    h.render();
    h.requests[0].resolve(success([]));
    await settle();
    const tree = h.render();
    contract(tree);
    assert.match(text(tree), /Inga mottagare att visa\./);
    assert.equal(nodes(tree).filter(node => node.props.role === "alert").length, 0);
    assert.equal(nodes(tree).filter(node => node.type === "option").length, 1);
    assert.equal(submit(tree).props.disabled, true);
  } finally {
    h.dispose();
  }
});

test("transient network, HTTP, JSON and malformed reads expose one explicit GET retry without a correction form", options, async () => {
  for (const kind of ["network", "503", "408", "429", "json", "shape", "missing-pending"]) {
    const h = harness();
    try {
      // Setup: each failure is isolated, with synthetic detail that must stay hidden.
      h.render();
      const request = h.requests[0];
      if (kind === "network") {
        request.reject(Error("SYNTHETIC_INTERNAL_DETAIL"));
      } else if (["503", "408", "429"].includes(kind)) {
        request.resolve({
          ok: false,
          status: Number(kind),
          json: () => { throw Error("Body must not be read"); },
        });
      } else if (kind === "json") {
        request.resolve({
          ok: true,
          status: 200,
          json: async () => { throw Error("SYNTHETIC_INTERNAL_DETAIL"); },
        });
      } else if (kind === "shape") {
        request.resolve(success([{ sourceType: "unknown", label: "SYNTHETIC_INTERNAL_DETAIL" }]));
      } else {
        request.resolve({ ok: true, status: 200, json: async () => ({ candidates: [A] }) });
      }
      await settle();
      let tree = h.render();
      safeUnknown(tree);
      assert.match(text(tree), /Mottagarna kunde inte läsas in/);
      assert.doesNotMatch(text(tree), /Inga mottagare att visa/);

      // Act: activate the same retry twice before another render.
      const button = retry(tree);
      assert.equal(button.props.type, "button");
      click(button);
      click(button);
      tree = h.render();
      safeUnknown(tree);
      assert.equal(h.requests.length, 2, "exactly one additional read");
      assert.match(text(tree), /Hämtar mottagare…/);
      assert.doesNotMatch(text(tree), /Mottagarna kunde inte läsas in/);
      h.requests[1].resolve(success([B]));
      await settle();
      tree = h.render();

      // Assert: recovery never auto-selects or invokes the correction action.
      contract(tree);
      assert.equal(select(tree).props.value, "");
      assert.equal(submit(tree).props.disabled, true);
      assert.equal(nodes(tree).filter(node => node.type === "option").length, 2);
    } finally {
      h.dispose();
    }
  }
});

test("denied, absent and nonpending responses stay silent without body disclosure, form or retry", options, async () => {
  for (const status of [401, 403, 404, 409]) {
    const h = harness();
    let bodyReads = 0;
    try {
      h.render();
      h.requests[0].resolve({
        ok: false,
        status,
        json: () => { bodyReads++; return { error: "SYNTHETIC_INTERNAL_DETAIL" }; },
      });
      await settle();
      const tree = h.render();
      safeUnknown(tree);
      assert.equal(bodyReads, 0);
      assert.equal(text(tree), "");
    } finally {
      h.dispose();
    }
  }
  const h = harness();
  try {
    h.render();
    h.requests[0].resolve(success([A], false));
    await settle();
    const tree = h.render();
    safeUnknown(tree);
    assert.equal(text(tree), "");
  } finally {
    h.dispose();
  }
});

test("quote/version switches remove old fields immediately and reject late A-B-A reads without clearing pending", options, async () => {
  const h = harness();
  try {
    // Setup: leave A unresolved, move to B, and select B's returned contact.
    h.render();
    const oldA = h.requests[0];
    h.render({ quoteId: Q1, quoteVersionId: V2 });
    assert.equal(oldA.signal?.aborted, true);
    h.requests[1].resolve(success([B]));
    await settle();
    let tree = h.render();
    choose(tree, "contact:" + B.sourceId);
    tree = h.render();
    assert.equal(hidden(tree).recipient_source_id, B.sourceId);

    // Act: the old request finishes late; then return to A while action-pending.
    oldA.resolve(success([A]));
    await settle();
    tree = h.render();
    assert.equal(hidden(tree).recipient_source_id, B.sourceId);
    assert.doesNotMatch(text(tree), /Synthetic customer/);
    assert.equal(h.lateWrites(), 0);
    h.setPending(true);
    tree = h.render({ quoteId: Q1, quoteVersionId: V1 }, false);
    safeUnknown(tree);
    assert.match(text(tree), /Hämtar mottagare/);
    h.commit();
    assert.equal(h.requests.length, 3);
    h.requests[2].resolve(success([A]));
    await settle();
    tree = h.render();
    contract(tree);
    assert.equal(select(tree).props.value, "");
    choose(tree, "customer:" + A.sourceId);
    tree = h.render();

    // Assert: the outer lock survives read-subtree remount and a new selection.
    assert.equal(submit(tree).props.disabled, true);
    assert.match(text(tree), /Uppdaterar…/);
    tree = h.render({ quoteId: Q2, quoteVersionId: V1 }, false);
    safeUnknown(tree);
    h.commit();
    assert.equal(h.requests.length, 4);
    assert.equal(h.requests[3].url, `/api/quotes/${V1}/delivery-recipients`);
    h.requests[3].resolve(success([B]));
    await settle();
    tree = h.render();
    contract(tree, Q2, V1);
    assert.equal(select(tree).props.value, "");
    assert.equal(hidden(tree).recipient_source_id, "");
    assert.equal(submit(tree).props.disabled, true);
  } finally {
    h.dispose();
  }
});

test("delayed JSON after departure and unmounted errors never settle the old recipient frame", options, async () => {
  const h = harness();
  let release: ((value: unknown) => void) | undefined;
  try {
    h.render();
    h.requests[0].resolve({
      ok: true,
      status: 200,
      json: () => new Promise(resolve => { release = resolve; }),
    });
    await settle();
    assert.ok(release);
    h.render({ quoteId: Q1, quoteVersionId: V2 });
    release({ candidates: [A], pendingDelivery: true });
    await settle();
    safeUnknown(h.render());
    assert.equal(h.lateWrites(), 0);
    assert.equal(h.requests[0].signal?.aborted, true);
  } finally {
    h.dispose();
  }
  h.requests[1].reject(Error("SYNTHETIC_INTERNAL_DETAIL"));
  await settle();
  assert.equal(h.lateWrites(), 0);
});

test("pending blocks read retry; existing success and retryable action feedback remain unchanged", options, async () => {
  const h = harness();
  try {
    h.render();
    h.requests[0].reject(Error("SYNTHETIC_INTERNAL_DETAIL"));
    await settle();
    h.setPending(true);
    let tree = h.render();
    safeUnknown(tree);
    assert.equal(retry(tree).props.disabled, true);
    click(retry(tree));
    tree = h.render();
    assert.equal(h.requests.length, 1);

    h.setPending(false);
    tree = h.render();
    click(retry(tree));
    h.render();
    h.requests[1].resolve(success([A]));
    await settle();
    h.setActionState({ status: "error", code: "SERVER_ERROR", formError: "SYNTHETIC_ACTION_FAILURE", targetId: null });
    tree = h.render();
    contract(tree);
    assert.equal(one(tree, node => node.props.role === "alert").props.children, "SYNTHETIC_ACTION_FAILURE");
    assert.match(text(tree), /Försök igen\./);
    h.setActionState({ status: "success", code: null, formError: null, targetId: V1 });
    tree = h.render();
    assert.match(text(tree), /Mottagaren har uppdaterats\. Den nya leveransen väntar på behandling\./);
  } finally {
    h.dispose();
  }
});
