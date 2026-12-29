import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const runtime = require("react/jsx-runtime") as typeof import("react/jsx-runtime");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
let pending = false, card = false, refreshes = 0;
const retryHandlers: Array<() => void> = [];
const forbidden = () => { throw Error("No mutation or navigation permitted"); };
const cache = new Map<string, Record<string, unknown>>();
function load(path: string): Record<string, unknown> {
  const existing = cache.get(path); if (existing) return existing;
  const { outputText } = ts.transpileModule(readFileSync(new URL("../../../../src/" + path, import.meta.url), "utf8"), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } });
  const result = { exports: {} as Record<string, unknown> };
  const imports = (name: string): unknown => {
    if (name === "react" && path === "components/jobs/JobList.tsx") return { ...React,
      useState: (initial: unknown) => React.useState(initial === "simple" && card ? "card" : initial),
      useTransition: () => [pending, (callback: () => void) => callback()],
    };
    if (name === "react/jsx-runtime") return { ...runtime, jsx: (type: unknown, props: Record<string, unknown>, key: string) => {
      if (type === "button" && /Försök läsa jobb(?:val)? igen/.test(String(props.children))) retryHandlers.push(props.onClick as () => void);
      return runtime.jsx(type as never, props, key);
    } };
    if (name === "next/navigation") return { useRouter: () => ({ refresh: () => { refreshes++; }, push: forbidden }), useSearchParams: () => null };
    if (name === "./JobCardForm") return load("components/jobs/JobCardForm.tsx");
    if (name === "@/components/ui/Button") return load("components/ui/Button.tsx");
    if (name === "@/components/crm/FormField") return load("components/crm/FormField.tsx");
    if (name === "@/components/ui/NavigationPendingHint") return load("components/ui/NavigationPendingHint.tsx");
    if (name === "./NavigationPendingHint.module.css") return { slot: "slot", pending: "pending" };
    if (name === "@/features/jobs/action-state") return load("features/jobs/action-state.ts");
    if (name === "@/features/jobs/types") return load("features/jobs/types.ts");
    if (name.startsWith("@/features/")) return new Proxy({}, { get: () => forbidden });
    return require(name);
  };
  new Function("require", "module", "exports", outputText)(imports, result, result.exports);
  cache.set(path, result.exports); return result.exports;
}
const { JobList, JobFiltersProvider } = load("components/jobs/JobList.tsx") as { JobList: import("react").ComponentType<Record<string, unknown>>; JobFiltersProvider: import("react").ComponentType<{children?: import("react").ReactNode}> };
function render({ failed = true, listFailed = false, canCreate = true, populated = false } = {}) {
  retryHandlers.length = 0;
  return renderToStaticMarkup(React.createElement(JobFiltersProvider, null, React.createElement(JobList, {
    explicitMine: true, initialCreate: true, rows: [], loadError: listFailed ? "Listfel" : null, canCreate,
    customerOptions: populated ? [{ id: "customer", label: "Kund A" }] : [], optionsLoadError: failed,
    cardOptions: {customers: populated ? [{ id: "customer", label: "Kund A" }] : [], facilities: [], contacts: [], projectManagers: [], workRoles: [], jobs: [], error: failed ? "Valfel" : null},
  })));
}
test("independent options failure exposes a read-only retry in both real create forms", () => {
  for (const mode of [false, true]) { card = mode; pending = false; refreshes = 0;
    const html = render();
    assert.match(html, /Försök läsa jobbval igen/);
    assert.doesNotMatch(html, /Ladda om sidan|Försök läsa jobb igen/);
    assert.equal(retryHandlers.length, 1);
    retryHandlers[0](); assert.equal(refreshes, 1);
    assert.match(html, mode ? /<fieldset disabled=""/ : /<button[^>]*type="submit"[^>]*disabled=""/);
  }
});
test("list and options recovery share the pending guard without disabling other choices", () => {
  for (const mode of [false, true]) { card = mode; pending = true; refreshes = 0;
    const html = render({ listFailed: true });
    assert.equal(retryHandlers.length, 2);
    for (const handler of retryHandlers) handler();
    assert.equal(refreshes, 0);
    assert.match(html, /Läser jobbval…/);
    assert.match(html, /Läser jobb…/);
    assert.match(html, /aria-disabled="true"/);
    assert.match(html, /new-job-button/);
  }
  pending = false; refreshes = 0;
  render({ listFailed: true });
  for (const handler of retryHandlers) handler();
  assert.equal(refreshes, 1, "same-turn list and options clicks cannot launch overlapping reads");
});
test("recovery is not offered for genuine empty or recovered options; permission visibility remains", () => {
  card = false;
  const empty = render({ failed: false });
  assert.doesNotMatch(empty, /Försök läsa jobbval igen|new-job-options-error/);
  assert.match(empty, /Lägg till en kund först/);
  assert.match(empty, /<button[^>]*type="submit"[^>]*disabled=""/);
  const recovered = render({ failed: false, populated: true });
  assert.match(recovered, /Kund A/);
  assert.doesNotMatch(recovered, /Försök läsa jobbval igen|new-job-options-error/);
  assert.doesNotMatch(recovered, /<button[^>]*type="submit"[^>]*disabled=""/);
  assert.doesNotMatch(render({ canCreate: false }), /Försök läsa jobbval igen|new-job-button|new-job-form|job-card-form/);
});
// These tests execute actual render/handlers with inert routing, not React commit/draft
// retention. The independent browser check supplies actual failed→recovered rerender proof.

const { canEscapePendingJobRead } = load("components/jobs/JobList.tsx") as {
  canEscapePendingJobRead: (input: {reading:boolean;selectedJobId?:string;filtered:boolean;touched:boolean;showCreate:boolean;createMode:"simple"|"card";mutationPending:boolean;actionStatus:string;hasActionValues:boolean;formValues:readonly string[]|null}) => boolean;
};
test("pending escape admits only pristine closed or untouched empty simple form", () => {
  const clean = {reading:true,filtered:false,touched:false,showCreate:true,createMode:"simple" as const,mutationPending:false,actionStatus:"idle",hasActionValues:false,formValues:["", "", "", ""]};
  assert.equal(canEscapePendingJobRead(clean),true);
  assert.equal(canEscapePendingJobRead({...clean,showCreate:false,formValues:null}),true);
  for (const change of [
    {reading:false}, {selectedJobId:"selected"}, {filtered:true}, {touched:true},
    {createMode:"card" as const}, {mutationPending:true}, {actionStatus:"error"},
    {actionStatus:"success"}, {hasActionValues:true}, {formValues:null},
    {formValues:["Typed title"]}, {formValues:["", "2026-12-29"]},
  ]) assert.equal(canEscapePendingJobRead({...clean,...change}),false,JSON.stringify(change));
  // Closing an edited or card form does not make its retained state disposable.
  assert.equal(canEscapePendingJobRead({...clean,showCreate:false,touched:true}),false);
  assert.equal(canEscapePendingJobRead({...clean,showCreate:false,createMode:"card"}),false);
});
