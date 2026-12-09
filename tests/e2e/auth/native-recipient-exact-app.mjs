import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
export const APP_HEAD = "f92853bc9c39c66ca8f41cd3f2dadb30e0424b72";
export const APP_TREE = "52b4f28b0d144e5a749dd144f70f2ea6a83f919d";
export const APP_INDEX = "3082c8338c4d6b6978251fa1b09dfd799f27b6b3fa73c567247e1c7346314727";
export const EXACT_REF = "refs/heads/codex/diagnostic-era-renewal-fresh-context-close-first-invalid-20261209";
const need = (condition, code) => { if (!condition) throw new Error(code); };
const sha = value => createHash("sha256").update(value).digest("hex");
const PINS = Object.freeze({
  "tests/factories/admin-sql.ts": Object.freeze({"bytes":11802,"sha256":"3ffbb092b6fc3f03785c6359aae47a8e686a0d0878ad3baf8c8ef70319aec4fd"}),
  "tests/factories/tenants.ts": Object.freeze({"bytes":443,"sha256":"8ccfada21f2288d1165cd1b1e4c9d8576ec5e18579bd9833f769dcf0c303ad7b"}),
  "tests/support/test-env.ts": Object.freeze({"bytes":12006,"sha256":"03d3b8abaf7e7546321b4fa9ed444174fbe8abb27915c26991c6b577a6d515a0"}),
  "tests/factories/platform-operators.ts": Object.freeze({"bytes":48705,"sha256":"a7baa61a5457f22c20e8efeb6dbde805328fe502f8803885d65e017218a3e2e7"}),
  "tsconfig.json": Object.freeze({"bytes":1680,"sha256":"cdee2afdf6577f9d608a8b6a2880c27c72d52b3fdb4175d6841c39c1593d5063"}),
  "package.json": Object.freeze({"bytes":2981,"sha256":"a64e7bcf1e3c3514871905b1522cd06c8d03179238079c8bbb2dd71d7f73c264"}),
  "pnpm-lock.yaml": Object.freeze({"bytes":162204,"sha256":"d7be4183910c72aad4052f283862b6fce0e0eb75d22baecbc903db27e7aa6ab8"}),
  "scripts/ci/browser-runtime.mjs": Object.freeze({"bytes":7169,"sha256":"6e458a649d018c0dfff6ca7f536c94e58e6b936eba804e7df032e024b6156d28"}),
  "scripts/quality/frontend-gate.mjs": Object.freeze({"bytes":16881,"sha256":"2b9bba5f67d564fbb7b9ef3dfdc640ac0e4c1f8300941f5b17905a936a166749"}),
  "supabase/config.toml": Object.freeze({"bytes":17832,"sha256":"2e705621c89872cc0291e3ee54a08e55e072a14272b43e6248874650549bdfed"}),
  "supabase/cli-profile.yaml": Object.freeze({"bytes":2015,"sha256":"b43a69a656cf2661c5b6c5094b3ae68c09656d5bcbd9d27130fbd9d891cf0f36"}),
  "supabase/seed.sql": Object.freeze({"bytes":12710,"sha256":"a2d6f0ab9a1eb1e507971a0c936fd8f3b318550892ef8120fc41eb0a99c4f389"}),
  "supabase/templates/recovery-admin-href.gohtml": Object.freeze({"bytes":537,"sha256":"e1f5cc5bd101822f9037bc2bf3f01e57812965f3a6abbd3f06739b1de53b82f1"}),
  "supabase/templates/invite.html": Object.freeze({"bytes":1093,"sha256":"3e533c527a7351b4c6d1b39bec1b083715cc78ea9788b6bd62dcc12099010f7b"}),
  "supabase/templates/confirmation.html": Object.freeze({"bytes":576,"sha256":"4abdc75f3ab270bd58160f5c26ef8082bda404a9d736b252385bc8b9868bccc8"}),
  "supabase/templates/magic-link.html": Object.freeze({"bytes":1225,"sha256":"a0b5d20691120ee7932760c03619afd50dbc707dfe0bc944dc1970a05c6e5713"}),
  "scripts/verify/check-local-supabase-reset.mjs": Object.freeze({"bytes":5183,"sha256":"f543832ca08b09d675d76411ce66800d7ca7814213bd3155d8b5f950cd67a98d"}),
});
export function appLocations(env = process.env) {
  need(isAbsolute(env.GITHUB_WORKSPACE ?? "") && isAbsolute(env.RUNNER_TEMP ?? ""), "EXACT_APP_ROOTS_REQUIRED");
  return Object.freeze({ app: join(env.GITHUB_WORKSPACE, "app"), tooling: join(env.GITHUB_WORKSPACE, "tooling") });
}
const git = (cwd, args) => execFileSync("git", ["-C", cwd, ...args], { timeout: 15_000, maxBuffer: 4 * 1024 * 1024, encoding: "utf8", env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" }, stdio: ["ignore", "pipe", "pipe"] });
/** Read-only app binding. Never performs a checkout, reset, install or source copy. */
export function exactAppBinding() {
  const env = process.env, { app, tooling } = appLocations();
  need(process.platform === "linux" && env.CI === "true" && env.GITHUB_ACTIONS === "true" && env.RUNNER_ENVIRONMENT === "github-hosted" && env.GITHUB_REPOSITORY === "rthunborg/Kopplas" && env.GITHUB_EVENT_NAME === "push" && env.GITHUB_REF === EXACT_REF && env.GITHUB_RUN_ATTEMPT === "1" && env.GITHUB_JOB === "recipient" && /^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") && env.GITHUB_SHA !== APP_HEAD && /^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID ?? ""), "EXACT_APP_HOSTED_CONTEXT_REQUIRED");
  need(["DEBUG", "PWDEBUG", "PW_TEST_CONNECT_HEADERS", "NODE_OPTIONS", "NODE_EXTRA_CA_CERTS", "NODE_USE_ENV_PROXY", "VERCEL", "VERCEL_ENV"].every(k => !env[k]) && env.PW_TEST_REPORTER === undefined && env.PW_TEST_CONNECT_EXPOSE_NETWORK === undefined && env.NODE_TLS_REJECT_UNAUTHORIZED !== "0", "EXACT_APP_OVERRIDE_REFUSED");
  need(realpathSync(app) === resolve(app) && realpathSync(tooling) === resolve(tooling) && realpathSync(process.cwd()) === realpathSync(app), "EXACT_APP_PHYSICAL_CWD_REQUIRED");
  need(git(app, ["rev-parse", "HEAD"]).trim() === APP_HEAD && git(app, ["rev-parse", "HEAD^{tree}"]).trim() === APP_TREE && git(tooling, ["rev-parse", "HEAD"]).trim() === env.GITHUB_SHA, "EXACT_APP_AND_CARRIER_HEAD_REQUIRED");
  need(git(app, ["status", "--porcelain", "--untracked-files=no"]) === "" && git(tooling, ["status", "--porcelain", "--untracked-files=no"]) === "", "EXACT_APP_AND_CARRIER_TRACKED_CLEAN_REQUIRED");
  need(sha(Buffer.from(git(app, ["ls-files", "--stage", "-z"]))) === APP_INDEX, "EXACT_APP_INDEX_REQUIRED");
  for (const [path, pin] of Object.entries(PINS)) {
    const lf = Buffer.from(readFileSync(join(app, path), "utf8").replaceAll("\r\n", "\n"));
    need(lf.length === pin.bytes && sha(lf) === pin.sha256, "EXACT_APP_HELPER_PIN_REQUIRED");
  }
  return Object.freeze({ appHead: APP_HEAD, appTree: APP_TREE, appIndexEntriesSHA256: APP_INDEX, carrierHead: env.GITHUB_SHA, carrierRef: EXACT_REF, runId: env.GITHUB_RUN_ID, attempt: 1, job: "recipient" });
}
/** One future exclusive dependency link outside app; refusal never replaces an existing path. */
export function bindToolingDependencies() {
  exactAppBinding(); const { app, tooling } = appLocations(), target = join(tooling, "node_modules"), dependency = join(app, "node_modules");
  need(lstatSync(dependency).isDirectory() && realpathSync(dependency) === resolve(dependency), "EXACT_APP_DEPENDENCY_ROOT_REQUIRED");
  need(!existsSync(target), "TOOLING_DEPENDENCY_PATH_MUST_BE_ABSENT");
  // symlinkSync also refuses a dangling existing entry; no unlink/overwrite path.
  symlinkSync(dependency, target, "dir");
  return requireSingleDependencyGraph();
}
export function requireSingleDependencyGraph() {
  exactAppBinding(); const { app, tooling } = appLocations();
  need(lstatSync(join(tooling, "node_modules")).isSymbolicLink() && realpathSync(join(tooling, "node_modules")) === realpathSync(join(app, "node_modules")), "SINGLE_APP_DEPENDENCY_ROOT_REQUIRED");
  const a = createRequire(join(app, "package.json")), t = createRequire(join(tooling, "package.json"));
  for (const name of ["@playwright/test", "@supabase/supabase-js", "typescript"]) need(realpathSync(a.resolve(name)) === realpathSync(t.resolve(name)), "SINGLE_PHYSICAL_MODULE_GRAPH_REQUIRED");
  return exactAppBinding();
}
