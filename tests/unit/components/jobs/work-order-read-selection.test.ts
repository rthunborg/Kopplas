import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
type Helpers = Pick<typeof import("../../../../src/components/jobs/JobWorkOrdersPanel"), "isCleanEmptyWorkOrderReadOrigin" | "canSupersedeWorkOrderRead">;
// Load the actual exported pure predicates without rendering or simulating React.
// Imported UI/read modules are inert: neither predicate invokes any dependency.
const source = readFileSync(new URL("../../../../src/components/jobs/JobWorkOrdersPanel.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
const result = { exports: {} as Helpers };
new Function("require", "module", "exports", outputText)(() => ({}), result, result.exports);
const { isCleanEmptyWorkOrderReadOrigin, canSupersedeWorkOrderRead } = result.exports;
const clean: Parameters<Helpers["isCleanEmptyWorkOrderReadOrigin"]>[0] = {
  selected: null, current: null, dirty: false, hasJobDependencyPane: false,
  requestedId: null, previousRequestedId: null, jobId: "job-a",
  committedQuery: "tab=work-orders", liveQuery: "?tab=work-orders", livePath: "/jobs/job-a",
};
const replacement: Parameters<Helpers["canSupersedeWorkOrderRead"]>[0] = {
  origin: { jobId: "job-a", query: "tab=work-orders" }, jobId: "job-a", committedQuery: "tab=work-orders",
  cleanOrigin: true, intent: { fromKey: null, fromId: null, id: "card-a" },
  targetId: "card-b", create: false, visibleIds: ["card-a", "card-b"],
};
test("only genuinely empty unchanged origins admit an existing-card replacement", () => {
  assert.equal(isCleanEmptyWorkOrderReadOrigin(clean), true);
  assert.equal(canSupersedeWorkOrderRead({ ...replacement, cleanOrigin: isCleanEmptyWorkOrderReadOrigin(clean) }), true);
  const blocked: Array<Partial<typeof clean>> = [
    { selected: { id: "selected", key: "selected" } },
    { current: { id: null, key: "anonymous-create" } },
    { dirty: true }, { hasJobDependencyPane: true },
    { requestedId: "card-a" }, { previousRequestedId: "card-a" },
    { liveQuery: "?tab=work-orders&workOrder=card-a" },
    { liveQuery: "?tab=work-orders&workOrder=" },
    { liveQuery: "?tab=overview" }, { livePath: "/jobs/another-job" },
  ];
  for (const patch of blocked) {
    const cleanOrigin = isCleanEmptyWorkOrderReadOrigin({ ...clean, ...patch });
    assert.equal(cleanOrigin, false, JSON.stringify(patch));
    assert.equal(canSupersedeWorkOrderRead({ ...replacement, cleanOrigin }), false);
  }
});
test("same-card, unknown, create, changed-job/query and nonempty approvals cannot supersede", () => {
  const blocked: Array<Partial<typeof replacement>> = [
    { targetId: "card-a" }, { targetId: "unknown" }, { targetId: null }, { create: true },
    { origin: null }, { origin: { jobId: "another-job", query: "tab=work-orders" } },
    { committedQuery: "tab=overview" }, { cleanOrigin: false }, { intent: null },
    { intent: { fromKey: "anonymous-create", fromId: null, id: "card-a" } },
    { intent: { fromKey: null, fromId: "selected", id: "card-a" } },
    { intent: { fromKey: null, fromId: null, id: "unknown" } },
    { visibleIds: ["card-b"] },
  ];
  for (const patch of blocked) assert.equal(canSupersedeWorkOrderRead({ ...replacement, ...patch }), false, JSON.stringify(patch));
});
