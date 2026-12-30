import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as jsxRuntime from "react/jsx-runtime";
import {runInNewContext} from "node:vm";
import {createElement, type ComponentType} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import test from "node:test";
import ts from "typescript";

const source=readFileSync(new URL("../../../../src/components/jobs/JobMembersPanel.tsx",import.meta.url),"utf8");
// Compile the actual presentation branch; no action/read/command boundary imported.
const body=source.slice(source.indexOf("export function JobMemberReadWriteFeedback"),source.indexOf("const emptyLane:"));
const compiled={exports:{} as Record<string,unknown>};
runInNewContext(ts.transpileModule(body,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{require:(name:string)=>{assert.equal(name,"react/jsx-runtime");return jsxRuntime;},module:compiled,exports:compiled.exports});
const Feedback=compiled.exports.JobMemberReadWriteFeedback as ComponentType<{prefix:string;state:Record<string,unknown>}>;
const render=(prefix:string,state:Record<string,unknown>)=>renderToStaticMarkup(createElement(Feedback,{prefix,state}));
for(const prefix of ["job-members","job-plan-dates"]){
 test(`${prefix}: pending reads and writes replace stale errors with accurate local progress`,()=>{
  const read=render(prefix,{pending:true,error:"Old failure",feedbackSource:"refresh",recovery:"stale"});
  assert.match(read,/role="status"/);
  assert.match(read,/Hämtar aktuella uppgifter/);
  assert.doesNotMatch(read,/Old failure|role="alert"|Inte bekräftat sparat/);
  assert.match(render(prefix,{pending:true,error:null,feedbackSource:"save"}),/Sparar/);
 });
 test(`${prefix}: confirmed read is neutral status; failed read is not write uncertainty`,()=>{
  const fresh=render(prefix,{pending:false,error:null,feedbackSource:"refresh",recovery:"ready",attempt:{input:{commandId:"synthetic-reference"}}});
  assert.match(fresh,/role="status"/);
  assert.match(fresh,/Hämtningen bekräftar inte om ändringen sparades/);
  assert.doesNotMatch(fresh,/Dina ändringar är inte sparade/);
  assert.doesNotMatch(fresh,/role="alert"|save-status/);
  assert.match(fresh,/synthetic-reference/);
  const failed=render(prefix,{pending:false,error:"Read failed",feedbackSource:"refresh",recovery:"ready"});
  assert.match(failed,/role="alert"/);
  assert.match(failed,/Read failed/);
  assert.doesNotMatch(failed,/Inte bekräftat sparat/);
 });
 test(`${prefix}: failed write retains uncertainty and original attempt reference`,()=>{
  const failed=render(prefix,{pending:false,error:"Write failed",feedbackSource:"save",attempt:{input:{commandId:"synthetic-reference"}}});
  assert.match(failed,/Inte bekräftat sparat/);
  assert.match(failed,/Write failed/);
  assert.match(failed,/synthetic-reference/);
  assert.equal(render(prefix,{pending:false,error:null}),"");
 });
}
