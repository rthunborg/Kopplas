import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import type { ReactElement, ReactNode, AnchorHTMLAttributes } from "react";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
const readSource = (file: string): string => readFileSync(new URL(file, root), "utf8");
function evaluate(source: string, imports: ReadonlyMap<string, unknown>): Record<string, unknown> {
  const {outputText} = ts.transpileModule(source, {compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS, esModuleInterop:true,
  }});
  const exports: Record<string, unknown> = {};
  vm.runInNewContext(outputText, {exports, require: (name: string): unknown => {
    assert.ok(imports.has(name), `Denied operational import: ${name}`);
    return imports.get(name);
  }}, {timeout:1000, contextCodeGeneration:{strings:false,wasm:false}});
  return exports;
}
const forbidden = (): never => {throw new Error("Unrelated operational path must not execute");};
// Workspace owns whether this boundary is mounted, not the helper's internal hooks.
function InertRetry({children}: {children: ReactNode}) {
  return React.createElement("button", {type:"button", "data-testid":"inert-workspace-retry"}, children);
}

async function render(inJob: boolean, error: string | null): Promise<string> {
  const id = "SYNTHETIC_PRIVATE_CALCULATION_ID";
  const imports = new Map<string, unknown>([
    ["react/jsx-runtime",require("react/jsx-runtime")],
    ["next/link",{__esModule:true,default:({children,...props}:AnchorHTMLAttributes<HTMLAnchorElement>)=>React.createElement("a",props,children)}],
    ["@/components/jobs/JobWorkspaceShell",{JobWorkspaceRetry:InertRetry}],
    ["@/features/calculations/read",{readCalculationDetail:async(received:string)=>{assert.equal(received,id);return {detail:null,error};}}],
    ["@/features/pricing/read",{readWorkRoles:async()=>{return {workRoles:[],error:null};},readArticles:async()=>{return {articles:[],error:null};}}],
    ["@/features/settings/read",{readCompanySettings:async()=>{return {settings:null,error:null};},readQuoteTerms:async()=>{return {terms:null,error:null};}}],
    ["@/components/documents/EntityDocumentsLink",{EntityDocumentsLink:forbidden}],
    ["@/server/read-models/document-context",{readEntityDocumentsLink:forbidden}],
    ["@/components/calculations/CalculationEditor",{CalculationEditor:forbidden}],
    ["@/components/files/EntityFilePanel",{EntityFilePanel:forbidden}],
    ["@/features/files/read",{readEntityFiles:forbidden}],
    ["@/features/calculations/source-options",{toSourceOptions:forbidden}],
    ["@/features/calculations/vat-posture",{DEFAULT_TENANT_VAT_DISPLAY:"company_togglable"}],
    ["@/server/commands/quotes/review-token",{buildQuoteReviewDigest:forbidden}],
    ["@/lib/datetime/business-date",{stockholmBusinessDate:forbidden}],
  ]);
  const Workspace = evaluate(readSource("components/calculations/CalculationWorkspace.tsx"),imports).CalculationWorkspace as
    (props:{calculationId:string;inJob?:boolean})=>Promise<ReactElement>;
  const html = renderToStaticMarkup(await Workspace(inJob ? {calculationId:id,inJob:true} : {calculationId:id}));
  assert.ok(!html.includes(id),"Generic read/absence output must not echo the target identifier");
  return html;
}
for (const inJob of [false,true]) {
  test(`calculation read failure exposes existing retry and back link (inJob=${inJob})`,async()=>{
    const html = await render(inJob,"Syntetiskt generiskt läsfel");
    assert.match(html,/role="alert"/);
    assert.match(html,/data-testid="calculation-detail-failed"/);
    assert.match(html,/Syntetiskt generiskt läsfel/);
    assert.match(html,/<a[^>]*href="\/calculations"/);
    const retries = html.match(/<button[^>]*data-testid="inert-workspace-retry"[^>]*>[\s\S]*?<\/button>/g) ?? [];
    assert.equal(retries.length,1);
    assert.match(retries[0],/>Försök läsa kalkylen igen<\/button>/);
    assert.doesNotMatch(html,/calculation-not-found|<form/);
  });
  test(`generic absent or inaccessible calculation has back but no retry (inJob=${inJob})`,async()=>{
    const html = await render(inJob,null);
    assert.match(html,/data-testid="calculation-not-found"/);
    assert.match(html,/<a[^>]*href="\/calculations"/);
    assert.doesNotMatch(html,/calculation-detail-failed|role="alert"|<button|<form/);
  });
}
