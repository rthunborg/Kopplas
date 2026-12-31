import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import * as React from "react";
import * as runtime from "react/jsx-runtime";
import {renderToStaticMarkup} from "react-dom/server";
import test from "node:test";
import ts from "typescript";

type Cleanup = () => void;
type Effect = {deps: readonly unknown[]; run: () => void | Cleanup; cleanup?: Cleanup; queued: boolean};
type Navigate = (event: {preventDefault: () => void}) => void;
function fixture() {
  let refreshes = 0, pending = false, cursor = 0, click: (() => void) | undefined, navigate: Navigate | undefined;
  const slots: unknown[] = [];
  const effects = new Map<number, Effect>();
  const listeners = new Map<string, Set<() => void>>();
  const assignments: string[] = [];
  const navigator = {onLine: false};
  const window = {
    addEventListener(name: string, handler: () => void) {const set = listeners.get(name) ?? new Set(); set.add(handler); listeners.set(name,set);},
    removeEventListener(name: string, handler: () => void) {listeners.get(name)?.delete(handler);},
    location: {assign: (href: string) => assignments.push(href)},
  };
  const imports = new Map<string, unknown>([
    ["react/jsx-runtime",runtime],
    ["react",{...React,
      useRef(value: unknown) {const index = cursor++; if (!(index in slots)) slots[index] = {current:value}; return slots[index];},
      useState(value: unknown) {const index = cursor++; if (!(index in slots)) slots[index] = value; return [slots[index], (next:unknown) => {slots[index] = next;}];},
      useTransition: () => [pending, (callback: () => void) => callback()],
      useEffect(run: () => void | Cleanup, deps: readonly unknown[]) {
        const index = cursor++, previous = effects.get(index);
        if (!previous || deps.some((value, i) => !Object.is(value,previous.deps[i])) || deps.length !== previous.deps.length) {
          previous?.cleanup?.(); effects.set(index,{deps,run,queued:true});
        }
      },
    }],
    ["next/navigation",{useRouter: () => ({refresh: () => {refreshes++;}})}],
    ["next/link",{__esModule:true,default: ({children,onNavigate,...props}: React.AnchorHTMLAttributes<HTMLAnchorElement> & {onNavigate?:Navigate}) => {
      navigate = onNavigate; return React.createElement("a",props,children);
    }}],
    ["@/components/ui/Button",{Button: ({children,onClick,...props}: React.ButtonHTMLAttributes<HTMLButtonElement> & {variant?:string;size?:string}) => {
      click = onClick as () => void;
      const buttonProps = {...props}; delete buttonProps.variant; delete buttonProps.size;
      return React.createElement("button",buttonProps,children);
    }}],
  ]);
  const file = new URL("../../../../src/app/(app)/admin/users/[membershipId]/UserReadRetry.tsx",import.meta.url);
  const code = ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const exports: Record<string,unknown> = {};
  runInNewContext(code,{exports,window,navigator,require:(name:string)=>{
    assert.ok(imports.has(name),`Denied operational import: ${name}`); return imports.get(name);
  }},{timeout:1000,contextCodeGeneration:{strings:false,wasm:false}});
  const Component = exports.UserReadRetry as React.ComponentType<{error:string|null}>;
  return {
    navigator, assignments,
    refreshes: () => refreshes,
    setPending(value:boolean) {pending=value;},
    render(error:string|null = "Synthetic read failure") {cursor=0;click=undefined;navigate=undefined;return renderToStaticMarkup(React.createElement(Component,{error}));},
    flushEffects() {for (const effect of effects.values()) if (effect.queued) {effect.queued=false;const cleanup=effect.run();if(typeof cleanup === "function") effect.cleanup=cleanup;}},
    click() {assert.ok(click);click();},
    online() {navigator.onLine=true;for(const listener of listeners.get("online") ?? []) listener();},
    listenerCount: () => listeners.get("online")?.size ?? 0,
    leave() {let prevented=false;assert.ok(navigate);navigate({preventDefault:()=>{prevented=true;}});return prevented;},
    unmount() {for(const effect of effects.values()) effect.cleanup?.();},
  };
}
test("initial failed and absent render preserve alerts, return link and no premature status",()=>{
  const f=fixture();
  const failed=f.render();assert.match(failed,/role="alert">Synthetic read failure/);assert.match(failed,/href="\/admin\/users"/);
  assert.doesNotMatch(failed,/role="status"| disabled=""/);assert.equal(f.refreshes(),0);
  const absent=f.render(null);assert.match(absent,/Användaren hittades inte/);assert.doesNotMatch(absent,/<button|role="status"/);
});
test("known offline press keeps error and focusable manual retry without acquiring or refreshing",()=>{
  const f=fixture();f.render();f.flushEffects();f.click();f.click();
  const html=f.render();assert.equal(f.refreshes(),0);assert.match(html,/role="alert">Synthetic read failure/);
  assert.match(html,/role="status"[^>]*>Du verkar vara offline/);assert.match(html,/aria-disabled="false"/);assert.doesNotMatch(html,/ disabled=""/);
  assert.equal(f.leave(),false,"Offline attempt did not acquire the in-flight return guard");assert.deepEqual(f.assignments,[]);
});
test("reconnection clears feedback only; a manual online press retains duplicate and pending guards",()=>{
  const f=fixture();f.render();f.flushEffects();f.click();f.render();f.flushEffects();f.online();
  assert.equal(f.refreshes(),0);assert.doesNotMatch(f.render(),/Du verkar vara offline/);
  f.click();f.click();assert.equal(f.refreshes(),1);
  assert.equal(f.leave(),true);assert.deepEqual(f.assignments,["/admin/users"]);
  f.setPending(true);const busy=f.render();f.flushEffects();assert.match(busy,/role="status">Läser in användaren igen/);assert.match(busy,/aria-disabled="true"/);f.click();assert.equal(f.refreshes(),1);
  f.setPending(false);f.render();f.flushEffects();f.click();assert.equal(f.refreshes(),2,"Settlement permits a fresh explicit attempt");
});
test("unmount removes only its online feedback listener and a fresh mount has no stale notice",()=>{
  const f=fixture();f.render();f.flushEffects();f.click();assert.match(f.render(),/Du verkar vara offline/);
  assert.equal(f.listenerCount(),1);f.unmount();assert.equal(f.listenerCount(),0);f.online();assert.equal(f.refreshes(),0);
  const fresh=fixture();assert.doesNotMatch(fresh.render(),/Du verkar vara offline|role="status"/);
});

test("same mounted feedback clears on absent or changed error and never revives when an old error returns",()=>{
  const f=fixture();
  f.render("Error A"); f.flushEffects(); f.click();
  assert.match(f.render("Error A"),/Du verkar vara offline/);
  for (const error of [null,"Error B","Error A"]) {
    const html=f.render(error); f.flushEffects();
    assert.doesNotMatch(html,/Du verkar vara offline/);
    if(error===null) assert.doesNotMatch(html,/<button|role="status"/);
    else assert.ok(html.includes(error));
  }
  assert.equal(f.refreshes(),0);
  f.click();assert.match(f.render("Error A"),/Du verkar vara offline/,"A new manual attempt can show fresh scoped feedback");
  f.unmount();assert.equal(f.listenerCount(),0);
});
