import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const {renderToStaticMarkup} = require("react-dom/server") as typeof import("react-dom/server");
const code = ts.transpileModule(readFileSync(new URL("../../../../src/components/notifications/EmailOutboxQueue.tsx",import.meta.url),"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const compiled={exports:{} as Record<string,unknown>};
new Function("require","module","exports",code)(require,compiled,compiled.exports);
type Item={id:string;reference:string;state:"queued"|"retry"|"failed"|"suppressed"|"cancelled";attempts:number;nextAttemptAt:string|null};
const {EmailOutboxQueue}=compiled.exports as {EmailOutboxQueue:import("react").ComponentType<{items:readonly Item[]}>};
const render=(items:readonly Item[])=>renderToStaticMarkup(React.createElement(EmailOutboxQueue,{items}));
test("one accessible four-column table retains full references and exact next-attempt time",()=>{
 const reference="quote:12345678-1234-1234-1234-123456789012:2026-12-29";
 const instant="2026-12-29T09:15:00Z";
 const html=render([{id:"one",reference,state:"retry",attempts:2,nextAttemptAt:instant}]);
 assert.equal((html.match(/<table/g)??[]).length,1);assert.equal((html.match(/<tr/g)??[]).length,2);
 for(const label of ["Referens","Status","Försök","Nästa försök"])assert.ok(html.includes('scope="col">'+label));
 assert.equal(html.split(reference).length,2);assert.ok(html.includes(new Date(instant).toLocaleString("sv-SE")));
 assert.ok(html.includes('dateTime="'+instant+'"')||html.includes('datetime="'+instant+'"'));
 assert.match(html, /table-fixed/);
 assert.match(html, /overflow-wrap:anywhere/);
 // Give the short attempt heading room on phone; retain desktop column proportions.
 assert.ok(html.includes('w-[16%] sm:w-[12%]'));
 assert.match(html, /:px-1 sm:/);
 assert.doesNotMatch(html, /truncate|overflow-hidden|<button|<a[ >]/);
});
test("failed and terminal rows retain labels and no invented next attempt; empty state remains one spanning row",()=>{
 for(const [state,label] of [["failed","Misslyckad — kunde inte levereras"],["suppressed","Undertryckt"],["cancelled","Avbruten"]] as const){
  const html=render([{id:state,reference:state,state,attempts:3,nextAttemptAt:null}]);assert.ok(html.includes(label));assert.doesNotMatch(html,/Nästa försök:/);assert.match(html,/>—<\/td>/);
 }
 const html=render([]);assert.match(html,/colSpan="4"|colspan="4"/);assert.ok(html.includes("Inga e-postmeddelanden i kön."));
});
// Actual SSR/projection preservation; pixel overflow and mobile table usability are independent Chrome evidence.
