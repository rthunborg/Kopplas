import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
export const APP_HEAD = "e6dba27032b8bfa5893b89dc428c5fd15f95b838";
export const APP_TREE = "8ea4a8e2f52bbd114da92460d8fa5d3f448d60ec";
export const APP_INDEX = "850273bda588a0c60088840da829ffc3e4b154e8f566cd5424a98ce2cce17e5a";
export const EXACT_REF = "refs/heads/codex/diagnostic-era-recovery-expiry-notice-20261207";
const need = (condition, code) => { if (!condition) throw new Error(code); };
const sha = value => createHash("sha256").update(value).digest("hex");
const PINS = Object.freeze({
  "src/features/admin-users/auth-email-link-feedback.ts": Object.freeze({"bytes":2407,"sha256":"26821da08278840c180d9a1488c27f427aa5af3e7fb593662e0863ebb085c9a4"}),
  "src/server/commands/admin-users/lifecycle.ts": Object.freeze({"bytes":4544,"sha256":"4277bc08f73888cb0415defb3037319aa1ca26575ab20fefa92c6e4b49b72bb2"}),
  "src/server/auth/admin-user-service.ts": Object.freeze({"bytes":6760,"sha256":"35c0cc27a650f085e817d0cd031734372b0df3a859247019935a815c3bfc10a6"}),
  "src/components/admin-users/UserDetailPanel.tsx": Object.freeze({"bytes":5671,"sha256":"c5450c853effa58243d7da7fb665bbb7a495048fcbca62a480803e25bb4f5f80"}),
  "src/app/auth/invite/confirm/route.ts": Object.freeze({"bytes":2608,"sha256":"b6ca4bd5ba27b2a63014108ca79444634fe4b66fb3cafd8e628da4aa548b1f98"}),
  "src/app/auth/invite/complete/page.tsx": Object.freeze({"bytes":2816,"sha256":"10ec7068c2957b0b85e29dd3feb010cec225dbbdfc7076cd54db95b3cf5dfe77"}),
  "src/app/(auth)/password/update/page.tsx": Object.freeze({"bytes":1837,"sha256":"a20b91b99e1ba71006ff5282b297d2950c7c134e8dbef3fbea3f9c2085a382b8"}),
  "src/app/(auth)/login/page.tsx": Object.freeze({"bytes":8035,"sha256":"d73d1d9b308269ef10d176d39c0d705bf370edded8ab8b7e5f4eb993d6b1f921"}),
  "src/server/db/supabase-browser-client.ts": Object.freeze({"bytes":1074,"sha256":"6355dc3b82e867add7b9e8447fbcba2669f3d692858716cfc3d9ed573284646b"}),
  "supabase/config.toml": Object.freeze({"bytes":17832,"sha256":"2e705621c89872cc0291e3ee54a08e55e072a14272b43e6248874650549bdfed"}),
  "supabase/templates/magic-link.html": Object.freeze({"bytes":1001,"sha256":"908ea4d031fb412ecb3afa81c05076d0b52ba7a2335b34b40c48ab234839a522"}),
  "supabase/templates/confirmation.html": Object.freeze({"bytes":490,"sha256":"b5d1eba2f923a472d461e680cceceafecadde221a70b030356610f0567136a76"}),
  "tests/factories/admin-sql.ts": Object.freeze({"bytes": 11802, "sha256": "3ffbb092b6fc3f03785c6359aae47a8e686a0d0878ad3baf8c8ef70319aec4fd"}),
  "tests/factories/tenants.ts": Object.freeze({"bytes": 443, "sha256": "8ccfada21f2288d1165cd1b1e4c9d8576ec5e18579bd9833f769dcf0c303ad7b"}),
  "tests/support/test-env.ts": Object.freeze({"bytes": 12006, "sha256": "03d3b8abaf7e7546321b4fa9ed444174fbe8abb27915c26991c6b577a6d515a0"}),
  "tests/factories/platform-operators.ts": Object.freeze({"bytes": 47110, "sha256": "024d4bc773f9422a4a9b82f4dd9e8f0d0bcb997059f8d703bf5ac9894162f96e"}),
  "tsconfig.json": Object.freeze({"bytes": 1680, "sha256": "cdee2afdf6577f9d608a8b6a2880c27c72d52b3fdb4175d6841c39c1593d5063"}),
  "package.json": Object.freeze({"bytes": 2981, "sha256": "a64e7bcf1e3c3514871905b1522cd06c8d03179238079c8bbb2dd71d7f73c264"}),
  "pnpm-lock.yaml": Object.freeze({"bytes": 162204, "sha256": "d067d7f5c8fd23449ddbf5b8be5e608711d9ba50c8cd56d5a5a357adf9b1cea3"}),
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
