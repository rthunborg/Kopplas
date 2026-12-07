import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
export const APP_HEAD = "141523d6ff0675fc6b965e51e4977b2cb0488f38";
export const APP_TREE = "500cbb7af027b800c8d0e7dfcc7b97439f19ea66";
export const APP_INDEX = "2f63f11e50c3d1d5785e9848de6750ecb82d2191b7a669d6adf828f025df4e2f";
export const EXACT_REF = "refs/heads/codex/diagnostic-era-fixed-fetch-popup-initiator-20261207";
const need = (condition, code) => { if (!condition) throw new Error(code); };
const sha = value => createHash("sha256").update(value).digest("hex");
const PINS = Object.freeze({
  "tests/factories/admin-sql.ts": Object.freeze({"bytes": 11802, "sha256": "3ffbb092b6fc3f03785c6359aae47a8e686a0d0878ad3baf8c8ef70319aec4fd"}),
  "tests/factories/tenants.ts": Object.freeze({"bytes": 443, "sha256": "8ccfada21f2288d1165cd1b1e4c9d8576ec5e18579bd9833f769dcf0c303ad7b"}),
  "tests/support/test-env.ts": Object.freeze({"bytes": 12006, "sha256": "03d3b8abaf7e7546321b4fa9ed444174fbe8abb27915c26991c6b577a6d515a0"}),
  "tests/factories/platform-operators.ts": Object.freeze({"bytes": 47110, "sha256": "024d4bc773f9422a4a9b82f4dd9e8f0d0bcb997059f8d703bf5ac9894162f96e"}),
  "tsconfig.json": Object.freeze({"bytes": 1680, "sha256": "cdee2afdf6577f9d608a8b6a2880c27c72d52b3fdb4175d6841c39c1593d5063"}),
  "package.json": Object.freeze({"bytes": 2981, "sha256": "a64e7bcf1e3c3514871905b1522cd06c8d03179238079c8bbb2dd71d7f73c264"}),
  "pnpm-lock.yaml": Object.freeze({"bytes": 162204, "sha256": "d7be4183910c72aad4052f283862b6fce0e0eb75d22baecbc903db27e7aa6ab8"}),
  "scripts/ci/browser-runtime.mjs": Object.freeze({"bytes": 7169, "sha256": "6e458a649d018c0dfff6ca7f536c94e58e6b936eba804e7df032e024b6156d28"}),
  "scripts/quality/frontend-gate.mjs": Object.freeze({"bytes": 16881, "sha256": "2b9bba5f67d564fbb7b9ef3dfdc640ac0e4c1f8300941f5b17905a936a166749"}),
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
  need(["DEBUG", "PWDEBUG", "PW_TEST_CONNECT_HEADERS", "NODE_OPTIONS", "NODE_EXTRA_CA_CERTS", "NODE_USE_ENV_PROXY", "VERCEL", "VERCEL_ENV"].every(k => !env[k]) && env.NODE_TLS_REJECT_UNAUTHORIZED !== "0", "EXACT_APP_OVERRIDE_REFUSED");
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
