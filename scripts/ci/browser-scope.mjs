import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Only known, local consumers qualify for a focused functional suite. Shared
// components (notably CRM Dialog/FormField), commands, permissions, migrations,
// money libraries, workflow changes and new production paths stay broad.
const focused = new Map([
  ["auth", [
    "src/app/(auth)/login/page.tsx", "src/app/(auth)/password/update/page.tsx",
    "src/app/(auth)/invite/accept/page.tsx", "src/components/admin-users/InviteAcceptanceForm.tsx",
    "tests/e2e/auth/admin-user-management-roles.atdd.e2e.spec.ts",
    "tests/e2e/auth/admin-user-management.atdd.e2e.spec.ts",
    "tests/e2e/auth/operator-console.atdd.e2e.spec.ts", "tests/e2e/auth/role-catalogue-contract.e2e.spec.ts",
    "tests/e2e/auth/login-and-tenant-context.e2e.spec.ts", "tests/e2e/auth/auth-mail-callback.e2e.spec.ts",
  ]],
  ["pricing", [
    "src/app/(app)/settings/pricing/page.tsx", "src/components/pricing/WorkRolesEditor.tsx",
    "src/components/pricing/ArticlesEditor.tsx", "tests/e2e/pricing/pricing.e2e.spec.ts",
  ]],
  ["calculations", [
    "src/app/(app)/calculations/page.tsx", "src/app/(app)/calculations/[calculationId]/page.tsx",
    "src/components/calculations/CalculationEditor.tsx", "src/components/calculations/CalculationList.tsx",
    "src/components/calculations/RowEditor.tsx", "src/components/calculations/SectionEditor.tsx",
    "src/components/calculations/TaxSettingsPanel.tsx", "src/components/calculations/TotalsSummary.tsx",
    "src/components/calculations/PreQuotePreview.tsx", "src/components/calculations/ReadinessSummary.tsx",
    "tests/e2e/calculations/calculation-mutation-safety.e2e.spec.ts",
    "tests/e2e/calculations/calculation-readiness.e2e.spec.ts",
    "tests/e2e/calculations/calculation-source-selection.e2e.spec.ts",
    "tests/e2e/calculations/calculations.e2e.spec.ts", "tests/e2e/calculations/tax-answer-reconciliation.e2e.spec.ts",
  ]],
  ["crm", [
    "src/app/(app)/customers/page.tsx", "src/app/(app)/customers/[customerId]/page.tsx",
    "src/components/crm/CustomerList.tsx", "src/components/crm/CustomerDetail.tsx",
    "src/components/crm/CustomerDialog.tsx", "src/components/crm/CustomerTypeBadge.tsx",
    "src/components/crm/ContactDialog.tsx", "src/components/crm/FacilityDialog.tsx",
    "src/components/crm/ArchiveButton.tsx", "tests/e2e/crm/customers.e2e.spec.ts",
  ]],
  ["jobs", [
    "src/app/(app)/jobs/page.tsx", "src/app/(app)/jobs/[jobId]/page.tsx",
    "src/components/jobs/JobList.tsx", "src/components/jobs/JobDetailView.tsx",
    "src/components/jobs/JobWorkspaceShell.tsx", "src/components/jobs/JobEventsPanel.tsx",
    "tests/e2e/jobs/job-accepted-lock.e2e.spec.ts", "tests/e2e/jobs/job-traceability.e2e.spec.ts",
    "tests/e2e/jobs/job-workspace.e2e.spec.ts", "tests/e2e/jobs/jobs-depth.e2e.spec.ts",
    "tests/e2e/jobs/job-members.e2e.spec.ts", "tests/e2e/jobs/job-upgrade.e2e.spec.ts",
    "tests/e2e/jobs/job-scheduling-consumers.e2e.spec.ts", "tests/e2e/jobs/work-orders.e2e.spec.ts",
  ]],
  ["calendar", [
    "src/app/(app)/(calendar-settings)/settings/calendar/page.tsx",
    "src/components/calendar-feed/CalendarSubscription.tsx", "tests/e2e/calendar-feed.e2e.spec.ts",
  ]],
]);
const byPath = new Map();
for (const [scope, paths] of focused) {
  for (const path of paths) {
    if (byPath.has(path)) throw new Error("Ambiguous browser scope entry");
    byPath.set(path, scope);
  }
}

function nonRuntime(path) {
  return /^(?:AGENTS|README|CLAUDE|CONTRIBUTING|CHANGELOG)\.md$/.test(path)
    || /^(?:docs|_bmad-output|\.agents\/skills)\/.+\.md$/.test(path)
    || /^src\/.+\.css$/.test(path)
    || /^tests\/unit\/.+\.test\.ts$/.test(path);
}

/** @param {string[]} paths */
export function classify(paths) {
  if (!Array.isArray(paths) || !paths.length) throw new Error("Empty change set");
  const scopes = new Set();
  for (const path of paths) {
    if (typeof path !== "string" || /\\|^[A-Za-z]:/u.test(path)
      || [...path].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
      || path.split("/").some(part => !part || part === "." || part === "..")) {
      throw new Error("Invalid Git path");
    }
    if (!nonRuntime(path)) scopes.add(byPath.get(path) ?? "strict");
  }
  const scope = scopes.size > 1 ? "strict" : scopes.values().next().value ?? "fast";
  return { scope, dashboard: scope === "strict" };
}

function git(args) {
  return execFileSync("git", ["--no-replace-objects", ...args], {
    stdio: ["ignore", "pipe", "pipe"], maxBuffer: 8 * 1024 * 1024, timeout: 30_000,
  });
}
function commit(sha) {
  if (typeof sha !== "string" || !/^[0-9a-f]{40}$/.test(sha) || /^0+$/.test(sha)) {
    throw new Error("Invalid commit identity");
  }
  return sha;
}

export function classifyEvent(env, run = git) {
  const { BASE_SHA: base, HEAD_SHA: head, GITHUB_EVENT_NAME: event } = env;
  commit(head);
  const read = args => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(run(args));
  const resolve = ref => read(["rev-parse", "--verify", ref + "^{commit}"]);
  if (resolve("HEAD") !== head + "\n") throw new Error("Checkout does not match candidate");
  if (event === "workflow_dispatch") return { scope: "dispatch", dashboard: false };
  if (event !== "pull_request" && event !== "push") throw new Error("Unsupported GitHub event");
  if (commit(base) === head || resolve(base) !== base + "\n") throw new Error("Missing or unchanged base");
  if (event === "pull_request") {
    const bases = read(["merge-base", "--all", base, head]);
    if (!/^[0-9a-f]{40}\n$/.test(bases)) throw new Error("Missing or ambiguous merge base");
  }
  const range = base + (event === "pull_request" ? "..." : "..") + head;
  const raw = read(["diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--ignore-submodules=none",
    "--name-only", "-z", range, "--"]);
  if (!raw.endsWith("\0")) throw new Error("Missing or incomplete change set");
  return classify(raw.slice(0, -1).split("\0"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { scope, dashboard } = classifyEvent(process.env);
  appendFileSync(process.env.GITHUB_OUTPUT, "scope=" + scope + "\ndashboard=" + dashboard + "\n");
}

// Only repository-owned literal spec paths reach Playwright. No input is a CLI filter.
export function focusedBrowserArgs(scope) {
  const jobSelection = "tests/e2e/jobs/job-selection-loading.e2e.spec.ts";
  const files = [
    "tests/e2e/files/entity-file-panel.e2e.spec.ts", "tests/e2e/files/file-lock-panel.e2e.spec.ts",
    "tests/e2e/files/entity-file-preview.e2e.spec.ts", "tests/e2e/files/file-index-scope.e2e.spec.ts",
    "tests/e2e/files/documents.e2e.spec.ts", "tests/e2e/files/documents-context-navigation.e2e.spec.ts",
    "tests/e2e/files/documents-search-preview-lifecycle.e2e.spec.ts",
  ];
  if (scope === "strict") {
    // The smoke script supplies the established functional baseline. Dashboard
    // role changes run under their own proxy and fixtures in dashboard-e2e.
    return ["run", "test:smoke", ...new Set([
      ...[...focused.values()].flat().filter(path => path.startsWith("tests/e2e/")),
      ...files, jobSelection, "tests/e2e/quotes/quote-sent-lock.e2e.spec.ts",
      "tests/e2e/quotes/quote-acceptance-capture.e2e.spec.ts",
      "tests/e2e/quotes/quote-accept-create-job.e2e.spec.ts",
      "tests/e2e/quotes/quote-new-version.e2e.spec.ts",
      "tests/e2e/quotes/quote-pdf-states.e2e.spec.ts",
    ])];
  }
  const specs = focused.get(scope)?.filter(path => path.startsWith("tests/e2e/"));
  if (scope === "crm" || scope === "jobs") specs.push(...files);
  if (scope === "jobs") specs.push(jobSelection);
  if (!specs?.length) throw new Error("Unrecognized functional browser scope");
  return ["run", "test:e2e", ...specs, "--reporter=list,json"];
}
