import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const React = require("react") as typeof import("react");
const ts = require("typescript") as typeof import("typescript");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
let reading = false, submitting = false, refreshes = 0;
let retry: (() => void) | undefined;
let navigate: ((event: {preventDefault:()=>void}) => void) | undefined;
const forbidden = () => { throw Error("No mutation in read recovery test"); };
function load(path: string): Record<string, unknown> {
  const code = ts.transpileModule(readFileSync(new URL("../../../../src/" + path, import.meta.url), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const result = { exports: {} as Record<string, unknown> };
  const imports = (name: string): unknown => {
    if (name === "react" && path.includes("UserDetailPanel")) return { ...React, useTransition: () => [reading, (fn: () => void) => fn()], useActionState: () => [{status:"idle"}, forbidden, submitting] };
    if (name === "next/link") return { __esModule:true, default:(props:Record<string,unknown>)=>{navigate=props.onNavigate as typeof navigate;const {onNavigate,...anchor}=props;void onNavigate;return React.createElement("a",anchor);}};
    if (name === "next/navigation") return { useRouter: () => ({refresh: () => {refreshes++;}}) };
    if (name === "@/features/admin-users/actions") return { lifecycleAdminUserAction: forbidden };
    if (name === "@/features/admin-users/action-state") return { ADMIN_USERS_INITIAL: {status:"idle"}, operationIdForAdminUsersSubmit: forbidden };
    if (name === "@/components/resources/PersonSchedulePanel") return {PersonSchedulePanel: () => React.createElement("p",null,"SCHEDULE")};
    if (name === "@/components/ui/Button") { const {Button} = load("components/ui/Button.tsx") as {Button: import("react").ComponentType<Record<string,unknown>>}; return {Button:(props:Record<string,unknown>)=>{if (props.type === "button" && props.children === "Försök läsa arbetstid igen") retry=props.onClick as ()=>void;return React.createElement(Button,props)}}; }
    if (name === "@/components/ui/NavigationPendingHint") return load("components/ui/NavigationPendingHint.tsx");
    if (name === "./NavigationPendingHint.module.css") return {slot:"slot",pending:"pending"};
    return require(name);
  };
  new Function("require","module","exports",code)(imports,result,result.exports);return result.exports;
}
const {UserDetailPanel} = load("components/admin-users/UserDetailPanel.tsx") as {UserDetailPanel: import("react").ComponentType<Record<string,unknown>>};
function render(error:string|null) {retry=undefined;return renderToStaticMarkup(React.createElement(UserDetailPanel,{detail:{id:"synthetic",email:"synthetic",status:"active",roles:[],effectivePermissions:[],events:[]},resource:{error,profile:null,defaultSchedule:[],workRoles:[]}}));}
test("independent resource failure exposes guarded read recovery without hiding lifecycle controls",()=>{
 reading=false;submitting=false;refreshes=0;const html=render("Syntetiskt läsfel");
 assert.match(html,/role="alert">Syntetiskt läsfel/);assert.match(html,/Försök läsa arbetstid igen/);assert.match(html,/Ändra roller/);assert.doesNotMatch(html,/SCHEDULE/);
 assert.ok(retry);retry();retry();assert.equal(refreshes,1);
});
test("pending read and lifecycle submission block duplicates without disabling unrelated controls",()=>{
 for(const lifecycle of [false,true]){reading=!lifecycle;submitting=lifecycle;refreshes=0;const html=render("Syntetiskt läsfel");assert.ok(retry);retry();assert.equal(refreshes,0);assert.match(html,/aria-disabled="true"/);if(reading)assert.match(html,/Läser arbetstid…/);}
 reading=false;submitting=false;
});
test("successful resource branch retains schedule and has no invented error or retry",()=>{
 const html=render(null);assert.match(html,/SCHEDULE/);assert.doesNotMatch(html,/Försök läsa arbetstid igen|Läser arbetstid…/);assert.equal(retry,undefined);
});
// Actual component and recovery handlers; real refresh/focus/repeated failure is separate browser evidence.

test("return link stays native when idle or lifecycle busy, escaping only a held resource read",()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,"window");let assigned="",prevented=0;
 Object.defineProperty(globalThis,"window",{configurable:true,value:{location:{assign:(href:string)=>{assigned=href;}}}});
 try {
  const event={preventDefault:()=>{prevented++;}};
  reading=false;submitting=false;const html=render("Syntetiskt läsfel");
  assert.match(html,/<a class="px-6" href="\/admin\/users">Tillbaka till användare<\/a>/);
  assert.ok(navigate);navigate(event);assert.equal(prevented,0);assert.equal(assigned,"");
  assert.ok(retry);retry();navigate(event);assert.equal(prevented,1);assert.equal(assigned,"/admin/users");
  reading=true;submitting=true;render("Syntetiskt läsfel");assert.ok(navigate);navigate(event);assert.equal(prevented,1);
  reading=true;submitting=false;render("Syntetiskt läsfel");assert.ok(navigate);navigate(event);assert.equal(prevented,2);
 } finally {reading=false;submitting=false;if(previous)Object.defineProperty(globalThis,"window",previous);else Reflect.deleteProperty(globalThis,"window");}
});
// onNavigate (not onClick) leaves native modified/canceled click admission with Next.
