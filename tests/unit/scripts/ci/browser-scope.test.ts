import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { browserArgs } from "../../../../scripts/ci/with-calendar-feed-runtime.mjs";
import { test } from "node:test";
import { classify, classifyEvent } from "../../../../scripts/ci/browser-scope.mjs";

const base = "a".repeat(40);
const head = "b".repeat(40);
const pr = { BASE_SHA: base, HEAD_SHA: head, GITHUB_EVENT_NAME: "pull_request" };
const broad = { scope: "strict", dashboard: true };
const docs = ["docs/quality/checks.md", "AGENTS.md", "src/app/globals.css", "tests/unit/jobs/lock.test.ts"];

test("only proven Fast inputs omit functional browser checks", () => {
  assert.deepEqual(classify(docs), { scope: "fast", dashboard: false });
  for (const [scope, path] of [
    ["auth", "src/app/(auth)/password/update/page.tsx"],
    ["pricing", "src/components/pricing/ArticlesEditor.tsx"],
    ["calculations", "src/components/calculations/TaxSettingsPanel.tsx"],
    ["crm", "src/components/crm/CustomerList.tsx"],
    ["jobs", "tests/e2e/jobs/job-workspace.e2e.spec.ts"],
    ["calendar", "tests/e2e/calendar-feed.e2e.spec.ts"],
  ]) {
    assert.deepEqual(classify([...docs, path]), { scope, dashboard: false });
  }
});

test("shared, cross-module, new or uncertain effects include the dashboard permission and money checks", () => {
  for (const path of [
    "src/components/crm/Dialog.tsx", "src/components/crm/FormField.tsx", "src/components/dashboard/Live.tsx",
    "src/features/pricing/actions.ts", "src/server/authz/require.ts", "src/server/auth/login.ts",
    "src/lib/money/vat.ts", "src/scope/manifest.ts", "supabase/migrations/20261215120000_change.sql",
    "tests/support/test-env.ts", "src/components/jobs/New.tsx", "docs/run.js", "pnpm-lock.yaml",
    "tests/e2e/jobs/job-selection-loading.e2e.spec.ts",
    ".github/workflows/ci.yml", "scripts/ci/browser-scope.mjs", "other",
  ]) assert.deepEqual(classify([path, ...docs]), broad, path);
  assert.deepEqual(classify(["src/components/crm/CustomerList.tsx", "tests/e2e/calendar-feed.e2e.spec.ts"]), broad);
});

test("empty, malformed or non-repository paths fail instead of selecting Fast", () => {
  for (const paths of [[], [""], ["/docs/a.md"], ["docs/../a.md"], ["docs//a.md"], ["docs/./a.md"],
    ["docs/a.md\nok.md"], ["docs/x\0b.md"], ["docs\\x.md"], ["C:/docs/a.md"], ["other", "../a"]]) {
    assert.throws(() => classify(paths));
  }
});

function fixture(raw = Buffer.from("docs/ändrad fil.md\0"), merge = base + "\n") {
  const calls: string[][] = [];
  const run = (args: string[]) => {
    calls.push(args);
    switch (args[0]) {
      case "rev-parse": return Buffer.from((args[2] === "HEAD^{commit}" ? head : base) + "\n");
      case "merge-base": return Buffer.from(merge);
      case "diff": return raw;
      default: throw new Error("Unrecognized Git operation");
    }
  };
  return { run, calls };
}

test("immutable PR and push ranges keep both paths of moves and literal UTF-8 filenames", () => {
  for (const event of ["pull_request", "push"]) {
    const { run, calls } = fixture(Buffer.from("src/server/authz/old.ts\0docs/ändrad fil.md\0"));
    assert.deepEqual(classifyEvent({ ...pr, GITHUB_EVENT_NAME: event }, run), broad);
    assert.deepEqual(calls.at(-1), ["diff", "--no-renames", "--no-ext-diff", "--no-textconv",
      "--ignore-submodules=none", "--name-only", "-z", base + (event === "push" ? ".." : "...") + head, "--"]);
    assert.equal(calls.some(args => args[0] === "merge-base"), event === "pull_request");
  }
  assert.equal(classifyEvent(pr, fixture().run).scope, "fast");
});

test("bad identities, missing Git evidence, ambiguous history or truncated bytes refuse classification", () => {
  for (const overrides of [{ HEAD_SHA: base }, { BASE_SHA: head }, { BASE_SHA: "c".repeat(40) },
    { BASE_SHA: "0".repeat(40) }, { HEAD_SHA: "--help" }, { GITHUB_EVENT_NAME: "other" }]) {
    assert.throws(() => classifyEvent({ ...pr, ...overrides }, fixture().run));
  }
  for (const bytes of [Buffer.alloc(0), Buffer.from("docs/x.md"), Buffer.from("docs/x.md\0\0"), Buffer.from([255, 0])]) {
    assert.throws(() => classifyEvent(pr, fixture(bytes).run));
  }
  for (const merge of ["", base + "\n" + head + "\n"]) assert.throws(() => classifyEvent(pr, fixture(undefined, merge).run));
  assert.throws(() => classifyEvent(pr, () => { throw new Error("Git unavailable"); }));
});

test("manual dispatch preserves its separately admitted selection and still binds the checkout", () => {
  const { calls, run } = fixture();
  const env = { HEAD_SHA: head, GITHUB_EVENT_NAME: "workflow_dispatch" };
  assert.deepEqual(classifyEvent(env, run), { scope: "dispatch", dashboard: false });
  assert.deepEqual(calls, [["rev-parse", "--verify", "HEAD^{commit}"]]);
  assert.throws(() => classifyEvent({ ...env, HEAD_SHA: base }, run));
});

test("Strict selections name real functional specs and never turn into a full release by accident", () => {
  for (const [scope, expected] of Object.entries({
    auth: ["admin-user-management-roles.atdd", "auth-mail-callback", "operator-console.atdd"],
    pricing: ["pricing"], calculations: ["tax-answer-reconciliation", "calculation-mutation-safety"],
    crm: ["customers", "entity-file-panel"], jobs: ["job-selection-loading", "job-accepted-lock", "job-members", "entity-file-panel"],
    calendar: ["calendar-feed"], strict: ["job-selection-loading", "role-catalogue-contract", "file-lock-panel", "quote-sent-lock"],
  })) {
    const args = browserArgs({GITHUB_EVENT_NAME: "pull_request", STRICT_BROWSER_SCOPE: scope});
    for (const name of expected) assert.ok(args.some((arg: string) => arg.endsWith("/" + name + ".e2e.spec.ts")), name);
    for (const arg of args) if (arg.startsWith("tests/")) assert.ok(existsSync(arg), arg);
  }
  for (const scope of [undefined, "", "dispatch", "release", "fast", "--grep"]) {
    assert.throws(() => browserArgs({GITHUB_EVENT_NAME: "push", STRICT_BROWSER_SCOPE: scope}));
  }
});

test("required verify runs the checked-in verdict for skips, failures and manual selections", () => {
  const require = createRequire(import.meta.url);
  const yaml = createRequire(require.resolve("eslint/package.json"))("js-yaml");
  const jobs = yaml.load(readFileSync(".github/workflows/ci.yml", "utf8")).jobs;
  const verdict = jobs["browser-verdict"];
  assert.equal(verdict.name, "verify");
  assert.equal(verdict.if, "${{ always() }}");
  assert.deepEqual(verdict.needs, ["verify", "e2e", "dashboard-e2e"]);
  assert.equal(jobs.verify.name, "build-and-unit");
  assert.equal(jobs.verify.steps[0].with["fetch-depth"], 0);
  assert.equal(jobs.verify.steps[1].run, "node scripts/ci/browser-scope.mjs");
  assert.equal(jobs.e2e.env.STRICT_BROWSER_SCOPE, "${{ needs.verify.outputs.scope }}");
  const check = (scope: string, dashboard: boolean, generalResult: string, dashboardResult: string,
    extras: Record<string, string> = {}) => {
    const result = spawnSync(process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash",
      ["--noprofile", "--norc", "-c", verdict.steps[0].run], {env: {
        NODE_ENV: "test", PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
        BUILD: "success", SCOPE: scope, DASHBOARD: String(dashboard),
        GITHUB_EVENT_NAME: "pull_request", GENERAL_RESULT: generalResult, DASHBOARD_RESULT: dashboardResult,
        CAUSE: "false", RELEASE: "false", ...extras,
      }});
    assert.ifError(result.error);
    return result.status === 0;
  };
  assert.ok(check("fast", false, "skipped", "skipped"));
  assert.ok(check("auth", false, "success", "skipped"));
  assert.ok(check("strict", true, "success", "success", {GITHUB_EVENT_NAME: "push"}));
  assert.ok(!check("strict", false, "success", "skipped"));
  assert.ok(!check("unknown", false, "success", "skipped"));
  assert.ok(!check("fast", false, "skipped", "skipped", {BUILD: "failure"}));
  for (const bad of ["failure", "cancelled", "skipped", ""]) {
    assert.ok(!check("pricing", false, bad, "skipped"));
    assert.ok(!check("strict", true, "success", bad));
  }
  const manual = {GITHUB_EVENT_NAME: "workflow_dispatch"};
  assert.ok(check("dispatch", false, "success", "skipped", manual));
  assert.ok(check("dispatch", false, "skipped", "skipped", {...manual, CAUSE: "true"}));
  assert.ok(check("dispatch", false, "success", "success", {...manual, RELEASE: "true"}));
  assert.ok(!check("dispatch", false, "success", "skipped", {...manual, RELEASE: "true"}));
});
