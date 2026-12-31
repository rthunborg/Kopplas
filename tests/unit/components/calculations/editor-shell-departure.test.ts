import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { Node, VariableDeclaration, CallExpression, JsxAttribute } from "typescript";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
// This is the direct guard on main. Frozen H4 opt-in depends on #169 and is
// mutually exclusive: never install both. The local listener mock does not
// establish that another component cannot add an external H4 listener.
const file = new URL("../../../../src/components/calculations/CalculationEditor.tsx", import.meta.url);
const source = ts.createSourceFile("CalculationEditor.tsx", readFileSync(file,"utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const printer = ts.createPrinter();
function collect(predicate: (node: Node) => boolean) {
  const found: Node[] = [];
  const visit = (node: Node) => {
    if (predicate(node)) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}
function one<T extends Node>(nodes: Node[]): T {
  assert.equal(nodes.length, 1);
  return nodes[0] as T;
}
const declaration = one<VariableDeclaration>(collect(node => ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "confirmDeparture"));
assert.ok(declaration.initializer && ts.isCallExpression(declaration.initializer));
const confirm = declaration.initializer.arguments[0];
assert.ok(ts.isArrowFunction(confirm));
const effectCall = one<CallExpression>(collect(node => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "useEffect"
  && node.arguments[0] !== undefined && ts.isArrowFunction(node.arguments[0]) && ts.isBlock(node.arguments[0].body)
  && node.arguments[0].body.statements.some(statement => ts.isVariableStatement(statement) && statement.declarationList.declarations.some(d => ts.isIdentifier(d.name) && d.name.text === "leaveJob"))));
const effect = effectCall.arguments[0];
assert.ok(ts.isArrowFunction(effect));
const attribute = one<JsxAttribute>(collect(node => ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === "onClickCapture"));
assert.ok(attribute.initializer && ts.isJsxExpression(attribute.initializer) && attribute.initializer.expression && ts.isArrowFunction(attribute.initializer.expression));
const inside = attribute.initializer.expression;
const print = (node: Node) => printer.printNode(ts.EmitHint.Unspecified,node,source);
const callbackCode = ts.transpileModule(`const confirmDeparture = ${print(confirm)}; const install = ${print(effect)}; const inside = ${print(inside)}; module.exports = {install,inside};`, {
  compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const wording = "Du har osparade ändringar eller ett obekräftat resultat. Vill du lämna formuläret?";
type Listener = (event: EventShape) => void;
type EventShape = {
  target?: unknown;
  defaultPrevented: boolean;
  cancelable: boolean;
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  prevented: number;
  immediate: number;
  stopped: number;
  returnValue?: string;
  navigationType?: string;
  destination?: { sameDocument: boolean; url: string };
  preventDefault(): void;
  stopImmediatePropagation(): void;
  stopPropagation(): void;
};
class ElementStub {
  readonly link: AnchorStub | null;
  constructor(link: AnchorStub | null) { this.link = link; }
  closest(selector: string) { assert.equal(selector,"a[href]"); return this.link; }
}
class AnchorStub extends ElementStub {
  href: string;
  target: string;
  download: boolean;
  contained: boolean;
  constructor(href: string, options: {target?:string;download?:boolean;contained?:boolean} = {}) {
    super(null);
    this.href = new URL(href, "https://synthetic.invalid/calculations/current").href;
    this.target = options.target ?? "";
    this.download = options.download ?? false;
    this.contained = options.contained ?? false;
  }
  closest(selector: string) { assert.equal(selector,"a[href]"); return this; }
  hasAttribute(name: string) { assert.equal(name,"download"); return this.download; }
}
function event(target?: unknown, overrides: Partial<EventShape> = {}): EventShape {
  return { target,defaultPrevented:false,cancelable:true,button:0,metaKey:false,ctrlKey:false,shiftKey:false,altKey:false,prevented:0,immediate:0,stopped:0,
    preventDefault() { this.defaultPrevented=true;this.prevented++; }, stopImmediatePropagation(){this.immediate++;},stopPropagation(){this.stopped++;},...overrides };
}
function setup(options: {inJob?:boolean;dirty?:boolean;protected?:boolean;accept?:boolean;navigation?:boolean} = {}) {
  const prompts: string[] = [];
  const documentListeners = new Map<string, Listener>();
  const windowListeners = new Map<string, Listener>();
  const navigationListeners = new Map<string, Listener>();
  const removed: string[] = [];
  let dirty = options.dirty ?? true;
  let protectedDraft = options.protected ?? false;
  function registry(name: string, allowed: string, listeners: Map<string,Listener>) {
    return {
      addEventListener(type:string,listener:Listener,capture?:boolean) {
        assert.equal(type,allowed,"No custom/H4 opt-in event is allowed in this direct guard");
        if(name==="document") assert.equal(capture,true);
        assert.equal(listeners.has(type), false, "One active listener per direct-guard surface");
        listeners.set(type, listener);
      },
      removeEventListener(type:string,listener:Listener,capture?:boolean) {
        assert.equal(type, allowed);
        if (name === "document") assert.equal(capture, true);
        assert.equal(listeners.get(type), listener, "Cleanup removes the exact owned listener");
        listeners.delete(type);
        removed.push(name + ":" + type);
      },
    };
  }
  const document = registry("document","click",documentListeners);
  const navigation = options.navigation === false ? undefined : registry("navigation","navigate",navigationListeners);
  const window = {...registry("window","beforeunload",windowListeners),navigation,confirm:(value:string)=>{prompts.push(value);return options.accept===true;}};
  const root = {current:{contains:(link:AnchorStub)=>link.contained,querySelector:(selector:string)=>{assert.equal(selector,'[data-editor-dirty="true"], [data-editor-protected="true"]');return dirty||protectedDraft?{}:null;}}};
  const holder = {exports:{} as {install:()=>()=>void;inside:Listener}};
  runInNewContext(callbackCode,{module:holder,exports:holder.exports,window,document,root,inJob:options.inJob??false,location:new URL("https://synthetic.invalid/calculations/current"),Element:ElementStub,URL},{timeout:1000});
  let cleanup = holder.exports.install();
  return {
    prompts,documentListeners,windowListeners,navigationListeners,removed,
    click:(e:EventShape)=>documentListeners.get("click")?.(e), inside:holder.exports.inside,
    unload:(e:EventShape)=>windowListeners.get("beforeunload")?.(e), traverse:(e:EventShape)=>navigationListeners.get("navigate")?.(e),
    state:(nextDirty:boolean,nextProtected:boolean)=>{dirty=nextDirty;protectedDraft=nextProtected;},
    cleanup:()=>cleanup(),remount:()=>{cleanup();cleanup=holder.exports.install();},
  };
}

for (const child of [false, true]) {
  test(`standalone dirty shell departure cancels once from ${child ? "mobile icon child" : "sidebar anchor"}`, () => {
    const h = setup();
    const link = new AnchorStub("/customers");
    const e = event(child ? new ElementStub(link) : link);
    h.click(e);
    assert.deepEqual(h.prompts, [wording]);
    assert.equal(e.defaultPrevented, true);
    assert.equal(e.immediate, 1);
    assert.equal(e.stopped, 0);
    h.cleanup();
  });
}

test("protected standalone result blocks departure even without a dirty marker", () => {
  const h = setup({ dirty: false, protected: true });
  const e = event(new AnchorStub("/quotes"));
  h.click(e);
  assert.deepEqual(h.prompts, [wording]);
  assert.equal(e.defaultPrevented, true);
  h.cleanup();
});

test("clean departure does not prompt and affirmative deliberate departure remains unmodified", () => {
  for (const options of [{ dirty: false }, { accept: true }]) {
    const h = setup(options);
    const e = event(new AnchorStub("/jobs"));
    h.click(e);
    assert.equal(e.defaultPrevented, false);
    assert.equal(e.immediate, 0);
    assert.equal(h.prompts.length, options.dirty === false ? 0 : 1);
    h.cleanup();
  }
});

test("the same installed listener reads current dirty/protected markers without retaining stale flags", () => {
  const h = setup({ dirty: false });
  h.click(event(new AnchorStub("/quotes")));
  assert.equal(h.prompts.length, 0);
  h.state(true, false);
  h.click(event(new AnchorStub("/quotes")));
  assert.equal(h.prompts.length, 1);
  h.state(false, true);
  h.click(event(new AnchorStub("/quotes")));
  assert.equal(h.prompts.length, 2);
  h.state(false, false);
  h.click(event(new AnchorStub("/quotes")));
  assert.equal(h.prompts.length, 2);
  h.cleanup();
});

test("inJob route departure remains protected and same-path tabs or hash links remain exempt", () => {
  for (const inJob of [false, true]) {
    const h = setup({ inJob });
    for (const href of ["/calculations/current", "/calculations/current?tab=rows", "/calculations/current#totals"]) {
      const e = event(new AnchorStub(href));
      h.click(e);
      assert.equal(e.defaultPrevented, false);
    }
    assert.equal(h.prompts.length, 0);
    const e = event(new AnchorStub("/jobs/other"));
    h.click(e);
    assert.equal(e.defaultPrevented, true);
    assert.deepEqual(h.prompts, [wording]);
    h.cleanup();
  }
});

test("modified, prevented, non-primary, other-target, download, external and non-anchor clicks preserve their existing exclusions", () => {
  const variants: [unknown, Partial<EventShape>][] = [
    ...["metaKey", "ctrlKey", "shiftKey", "altKey"].map(key => [new AnchorStub("/customers"), { [key]: true }] as [unknown, Partial<EventShape>]),
    [new AnchorStub("/customers"), { button: 1 }],
    [new AnchorStub("/customers"), { button: 2 }],
    [new AnchorStub("/customers"), { defaultPrevented: true }],
    [new AnchorStub("/customers", { target: "_blank" }), {}],
    [new AnchorStub("/customers", { target: "named" }), {}],
    [new AnchorStub("/customers", { download: true }), {}],
    [new AnchorStub("https://other.invalid/path"), {}],
    [new ElementStub(null), {}],
    [{}, {}],
  ];
  for (const [target, overrides] of variants) {
    const h = setup();
    const e = event(target, overrides);
    h.click(e);
    assert.equal(h.prompts.length, 0);
    assert.equal(e.prevented, 0);
    assert.equal(e.immediate, 0);
    h.cleanup();
  }
});

test("internal capture owns internal departures without a duplicate document prompt", () => {
  for (const accept of [false, true]) {
    const h = setup({ accept });
    const e = event(new AnchorStub("/calculations", { contained: true }));
    h.click(e);
    assert.equal(h.prompts.length, 0);
    h.inside(e);
    assert.deepEqual(h.prompts, [wording]);
    assert.equal(e.defaultPrevented, !accept);
    assert.equal(e.immediate, 0);
    assert.equal(e.stopped, accept ? 0 : 1);
    h.cleanup();
  }
});

test("cancelled document departure cannot prompt again in a later capture callback", () => {
  const h = setup();
  const e = event(new AnchorStub("/customers"));
  h.click(e);
  h.inside(e);
  assert.deepEqual(h.prompts, [wording]);
  assert.equal(e.prevented, 1);
  h.cleanup();
});

test("internal same-route navigation and modified clicks retain the original local exemptions", () => {
  const h = setup();
  h.inside(event(new AnchorStub("/calculations/current#totals", { contained: true })));
  h.inside(event(new AnchorStub("/quotes", { contained: true }), { ctrlKey: true }));
  assert.equal(h.prompts.length, 0);
  h.cleanup();
});

test("beforeunload and same-document traversal protections keep their original independent semantics", () => {
  const h = setup();
  const unloading = event();
  h.unload(unloading);
  assert.equal(unloading.defaultPrevented, true);
  assert.equal(unloading.returnValue, "");
  assert.equal(h.prompts.length, 0);
  const traversing = event(undefined, {
    navigationType: "traverse",
    destination: { sameDocument: true, url: "https://synthetic.invalid/quotes" },
  });
  h.traverse(traversing);
  assert.equal(traversing.defaultPrevented, true);
  assert.deepEqual(h.prompts, [wording]);
  h.cleanup();
  for (const inJob of [false, true]) {
    const guard = setup({ inJob });
    const e = event(undefined, {
      navigationType: "traverse",
      destination: { sameDocument: true, url: "https://synthetic.invalid/calculations/current?tab=rows" },
    });
    guard.traverse(e);
    assert.equal(e.defaultPrevented, !inJob);
    assert.equal(guard.prompts.length, inJob ? 0 : 1);
    guard.cleanup();
  }
});

test("cleanup and remount own exactly one direct listener with no additional event opt-in", () => {
  const h = setup();
  assert.equal(h.documentListeners.size, 1);
  assert.equal(h.windowListeners.size, 1);
  assert.equal(h.navigationListeners.size, 1);
  h.remount();
  assert.equal(h.documentListeners.size, 1);
  const e = event(new AnchorStub("/quotes"));
  h.click(e);
  assert.deepEqual(h.prompts, [wording]);
  h.cleanup();
  assert.equal(h.documentListeners.size, 0);
  assert.equal(h.windowListeners.size, 0);
  assert.equal(h.navigationListeners.size, 0);
  assert.equal(h.removed.length, 6);
  const legacy = setup({ navigation: false });
  legacy.click(event(new AnchorStub("/quotes")));
  assert.deepEqual(legacy.prompts, [wording]);
  legacy.cleanup();
});
