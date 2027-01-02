/** Private portable regression: actual source with inert reads/JSX; no operational imports. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
interface InertProps { children?: unknown; type?: string; role?: string; disabled?: boolean; options?: {value: string; label: string}[]; [key: string]: unknown }
interface InertNode {type: unknown; props: InertProps}
function isNode(value: unknown): value is InertNode { return typeof value === "object" && value !== null && "type" in value && "props" in value; }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const jsx = (type: unknown, props: InertProps) => ({type, props});
function evaluate(source: string, modules: Map<string, unknown>, fileName: string): InertProps {
  const compiled = ts.transpileModule(source, {fileName, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }});
  const exports: Record<string, unknown> = {};
  vm.runInNewContext(compiled.outputText, {exports, require: (name: string) => {
    assert.ok(modules.has(name), 'Denied operational import: ' + name);
    return modules.get(name);
  }}, {timeout: 1000, contextCodeGeneration: {strings: false, wasm: false}});
  return exports;
}
const pageSource = fs.readFileSync(path.join(root, 'src/app/(app)/calculations/page.tsx'), 'utf8');
const clientSource = fs.readFileSync(path.join(root, 'src/components/calculations/CalculationList.tsx'), 'utf8');
// Replace only the internal operation hook in the evaluation copy. No action runs.
const parsed = ts.createSourceFile('CalculationList.tsx', clientSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const hook = parsed.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === 'useEditorOperation');
assert.ok(hook?.body);
const inertClient = clientSource.slice(0, hook!.body!.pos) + `{
  return {state:{status:'idle',form:null,values:{},fieldErrors:{},formError:null},
    action:()=>{throw Error('Action must not execute')},pending:false,formProps:{},
    recovery:null,hasDraftChanges:false,hasProtectedOperation:false};
}` + clientSource.slice(hook!.end);
const clientModules = new Map<string, unknown>([
  ['react/jsx-runtime', {jsx, jsxs: jsx}],
  ['react', {useState: (value: unknown) => [value === false ? true : value, () => {throw Error('No interaction')}],
    useRef: () => ({current:null}), useCallback: (f: unknown) => f, useEffect: () => {}}],
  ['next/link', {default:'LINK'}], ['next/navigation', {useRouter:()=>({})}],
  ['@/components/crm/FormField', {FormErrorSummary:'ERROR_SUMMARY',SelectField:'SELECT',TextField:'TEXT'}],
  ['@/features/calculations/actions', {}], ['@/features/calculations/editor-operation', {}],
  ['@/features/calculations/action-state', {CALC_ACTION_INITIAL:{},isRetryableCalcError:()=>false}],
  ['@/features/calculations/form-parsing', {}],
]);
const Client = evaluate(inertClient, clientModules, 'CalculationList.tsx').CalculationList as (props: InertProps) => InertNode;
const rows = [{id:'synthetic-calculation',title:'Healthy calculation',status:'draft',
  customer_display_name:'Synthetic customer',updated_at:'2026-10-19T12:00:00Z'}];
function nodes(tree: unknown): InertNode[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return isNode(tree) ? [tree, ...nodes(tree.props.children)] : [];
}
function text(tree: unknown): string {
  if (Array.isArray(tree)) return tree.map(text).join(' ');
  if (isNode(tree)) return text(tree.props.children);
  return typeof tree === 'string' ? tree : '';
}
async function check(customerResult: {rows: {id: string; display_name: string}[]; error: string | null}, calculationError: string | null = null) {
  const calls: string[] = [];
  const Page = evaluate(pageSource, new Map<string, unknown>([
    ['react/jsx-runtime',{jsx,jsxs:jsx}],
    ['@/components/calculations/CalculationList',{CalculationList:Client}],
    ['@/features/calculations/read',{readCalculationList:async()=>{calls.push('calculations');return {rows,error:calculationError};}}],
    ['@/features/crm/read',{readCustomerList:async()=>{calls.push('customers');return customerResult;}}],
  ]), 'page.tsx').default as () => Promise<InertNode>;
  const element = await Page();
  assert.deepEqual(calls, ['calculations','customers']);
  assert.equal(element.props.rows, rows);
  assert.equal(element.props.loadError, calculationError);
  const rendered = Client(element.props);
  const all = nodes(rendered);
  const submit = all.find(n=>n.type==='button' && n.props.type==='submit');
  assert.ok(submit);
  if (calculationError === null) assert.ok(text(rendered).includes('Healthy calculation'), 'Independent healthy row survives');
  return {props:element.props,rendered,all,submit};
}
describe("calculation customer-option read outcomes", () => {
  it("distinguishes failure from confirmed empty while preserving healthy rows and guarded create", async () => {
  const failed = await check({rows:[],error:'SYNTHETIC PRIVATE QUERY DETAIL'});
  assert.equal(failed.props.customerOptionsUnavailable,true);
  assert.equal(failed.submit.props.disabled,true);
  assert.ok(failed.all.some(n=>n.props?.['data-testid']==='calculation-customer-options-error' && n.props.role==='alert'));
  assert.ok(text(failed.rendered).includes('Det gick inte att läsa in kunder.'));
  assert.ok(!text(failed.rendered).includes('Lägg till en kund först'));
  assert.ok(!text(failed.rendered).includes('SYNTHETIC PRIVATE QUERY DETAIL'));
  const empty = await check({rows:[],error:null});
  assert.equal(empty.props.customerOptionsUnavailable,false);
  assert.equal(empty.submit.props.disabled,true);
  assert.ok(text(empty.rendered).includes('Lägg till en kund först'));
  assert.ok(!empty.all.some(n=>n.props?.['data-testid']==='calculation-customer-options-error'));
  const present = await check({rows:[{id:'synthetic-customer',display_name:'Safe option'}],error:null});
  assert.equal(present.submit.props.disabled,false);
  const select = present.all.find(n=>n.type==='SELECT');
  assert.ok(select?.props.options);
  assert.equal(select.props.options[1].value,'synthetic-customer');
  assert.equal(select.props.options[1].label,'Safe option');
  const both = await check({rows:[],error:'CUSTOMER ERROR'},'Calculation list unavailable');
  assert.ok(both.all.some(n=>n.props?.['data-testid']==='calculation-list-error'));
  assert.ok(both.all.some(n=>n.props?.['data-testid']==='calculation-customer-options-error'));
  const partial = await check({rows:[{id:'partial-customer',display_name:'Untrusted partial option'}],error:'LOOKUP FAILED'});
  assert.equal(partial.submit.props.disabled,true);
  assert.ok(Array.isArray(partial.props.customerOptions));
  assert.equal(partial.props.customerOptions.length,0);
  assert.ok(!text(partial.rendered).includes('Lägg till en kund först'));
  });
});
