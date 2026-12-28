import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const { createElement } = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const root = new URL("../../../../src/", import.meta.url);
let allowAll = true;
let pending = false;
const reads: string[] = [];
const cache = new Map<string, Record<string, unknown>>();
function load(path: string): Record<string, unknown> {
  const cached = cache.get(path); if (cached) return cached;
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, root), "utf8"), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } });
  const result = { exports: {} as Record<string, unknown> };
  const forbidden = () => { throw Error("Unneeded mutation/options reader called"); };
  const imports = (name: string): unknown => {
    switch (name) {
      case "@/server/read-models/time-reports": return { readTimeReportActionDescriptor: forbidden };
      case "@/server/auth/resolve-tenant-context": return { resolveTenantContext: async () => ({ ok: true, data: { roles: ["synthetic"], role: "synthetic" } }) };
      case "@/server/authz/permission-matrix": return { resolveCapability: ({ capability }: { capability: string }) => ({ granted: capability === "Jobs.ViewAll" && allowAll }) };
      case "@/features/jobs/read": return { readJobList: async () => { reads.push("all"); return { rows: [], error: null }; } };
      case "@/server/read-models/my-jobs": return { readMyJobs: async () => { reads.push("mine"); return { rows: [], error: null }; }, readJobCardOptions: forbidden };
      case "@/features/resources/bookings-read": return { readBookingHost: forbidden, readBookingEditorOptions: forbidden };
      case "@/components/resources/BookingEntry": return { BookingEntry: forbidden };
      case "@/components/jobs/JobList": return { JobList: ({ personal }: { personal: boolean }) => createElement("section", { "data-testid": "job-list", "data-personal": String(personal) }) };
      case "next/link": return path === "components/ui/NavigationPendingHint.tsx"
        ? { ...require(name), useLinkStatus: () => pending ? { pending: true } : require(name).useLinkStatus() } : require(name);
      case "@/components/ui/NavigationPendingHint": return load("components/ui/NavigationPendingHint.tsx");
      case "./NavigationPendingHint.module.css": return { slot: "slot", pending: "pending" };
      default: return require(name);
    }
  };
  new Function("require", "module", "exports", outputText)(imports, result, result.exports);
  cache.set(path, result.exports); return result.exports;
}
const { JobDirectory } = load("components/jobs/JobDirectory.tsx") as {
  JobDirectory: (props: { mine: boolean }) => Promise<import("react").ReactNode>;
};
// Actual async server component and native Next Links, pure synthetic readers only.
// Pending injection tests label/name markup; native route interaction is separate.
for (const mine of [false, true]) test(`directory filter preserves committed selection mine=${mine}`, async () => {
  allowAll = true;
  for (const isPending of [false, true]) {
    pending = isPending; reads.length = 0;
    try {
      const html = renderToStaticMarkup(await JobDirectory({ mine }));
      assert.deepEqual(reads, [mine ? "mine" : "all"]);
      for (const [href, label, active, notice] of [
        ["/jobs", "Alla jobb", !mine, "Läser alla jobb…"],
        ["/jobs?view=mine", "Mina jobb", mine, "Läser mina jobb…"],
      ] as const) {
        const link = html.split("<a ").map(part => "<a " + part).find(part => part.includes(`href="${href}"`))?.split("</a>")[0];
        assert.ok(link);
        assert.ok(link.includes(`aria-label="${label}"`));
        assert.equal(link.includes('aria-current="page"'), active);
        assert.ok(link.includes(`data-pending="${isPending}"`));
        assert.equal(link.includes(notice), isPending);
        assert.match(link, /class="underline"/);
        assert.match(link, /class="shrink-0"/);
        assert.doesNotMatch(link, /aria-busy|aria-disabled|tabindex="-1"/);
      }
    } finally { pending = false; }
  }
});
test("restricted directory has no filter nav and retains personal reader", async () => {
  allowAll = false; reads.length = 0;
  const html = renderToStaticMarkup(await JobDirectory({ mine: false }));
  assert.deepEqual(reads, ["mine"]);
  assert.doesNotMatch(html, /<nav|navigation-pending-hint|href=/);
  assert.match(html, /data-personal="true"/);
});
