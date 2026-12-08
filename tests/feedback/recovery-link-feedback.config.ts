import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

// Private only. An exact reviewed carrier/ref/one-shot integration is still absent.
const ACTIVE = true;
if (!ACTIVE) throw new Error("ENTRY_NOTICE_CAPTURE_CARRIER_UNBOUND");
const HEAD = "aa308c8c28ae11e2e2943f4c7287c89fcc4b657c";
const TREE = "95a5d4ef30511eaedfed6c90ceab3b254af891d7";
const INDEX = "d0b9c9b10c9e0fcfba4da708e19eef31a9d72f68d5cb249fe85249915d2d94e6";
const ENDPOINT = "ws://127.0.0.1:33171/";
const env = process.env;
if (process.platform !== "linux" || env.CI !== "true" || env.GITHUB_ACTIONS !== "true" || env.RUNNER_ENVIRONMENT !== "github-hosted"
    || env.GITHUB_JOB !== "entry-ui-feedback" || env.GITHUB_RUN_ATTEMPT !== "1" || !/^\d+$/.test(env.GITHUB_RUN_ID ?? "")
    || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? "") || !env.GITHUB_WORKSPACE || !env.RUNNER_TEMP || env.PW_TEST_CONNECT_WS_ENDPOINT !== ENDPOINT
    || ["PW_TEST_CONNECT_HEADERS", "PW_TEST_CONNECT_EXPOSE_NETWORK", "PW_TEST_REPORTER"].some(k => Object.hasOwn(env, k)))
  throw new Error("ENTRY_NOTICE_CAPTURE_CONTEXT_REFUSED");
const app = resolve(env.GITHUB_WORKSPACE, "app"), tooling = resolve(env.GITHUB_WORKSPACE, "tooling");
const source = resolve(tooling, "tests/feedback/recovery-link-feedback.config.ts");
if (realpathSync(process.cwd()) !== realpathSync(app) || realpathSync(__filename) !== source || realpathSync(tooling) !== tooling)
  throw new Error("ENTRY_NOTICE_CAPTURE_ROOT_REFUSED");
const fixed = (path: string, cap: number) => {
  const s = lstatSync(path); if (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1 || s.size <= 0 || s.size > cap || realpathSync(path) !== path)
    throw new Error("ENTRY_NOTICE_CAPTURE_FILE_REFUSED");
  const body = readFileSync(path), after = lstatSync(path);
  if (body.length !== s.size || s.dev !== after.dev || s.ino !== after.ino || s.size !== after.size || s.mtimeMs !== after.mtimeMs)
    throw new Error("ENTRY_NOTICE_CAPTURE_FILE_DRIFT");
  return body;
};
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const pins: Record<string, string> = {
  "tests/feedback/playwright.config.ts": "5072459ef6d254645978c761579a1d7b8133bd4d579acdebb359dc0e7837aaad",
  "tests/support/test-env.ts": "03d3b8abaf7e7546321b4fa9ed444174fbe8abb27915c26991c6b577a6d515a0",
  "scripts/ci/browser-runtime.mjs": "6e458a649d018c0dfff6ca7f536c94e58e6b936eba804e7df032e024b6156d28",
  "scripts/ci/timed-build.mjs": "f2e74e5968964d73982ab2f0442c26dff30b998516e12c198b9cec72049bbb3e",
  "scripts/quality/frontend-gate.mjs": "2b9bba5f67d564fbb7b9ef3dfdc640ac0e4c1f8300941f5b17905a936a166749",
  "scripts/quality/frontend-presentation.mjs": "ed852b00a63ae895fbbe4e7284cdf5506b597e011ed55c0cd9bb2e6357cf8319",
  "scripts/pr-feedback/policy.mjs": "335ee8e3c439a87d9a9a8686d4bf8d7104d5429695510db44e357dce68bd025f",
  "tests/feedback/recovery-link-feedback-capture.mjs": "fb4b9f70c182c4a9fa30b00dc7fbcffbcf713bf49ff7251262842470d5f7e721"
};
// Bind actual tooling-relative modules BEFORE require evaluates the base config or helper.
for (const [path, pin] of Object.entries(pins)) if (sha(Buffer.from(fixed(join(tooling, path), 131072).toString("utf8").replaceAll("\r\n", "\n"))) !== pin)
  throw new Error("ENTRY_NOTICE_CAPTURE_TOOLING_SOURCE_REFUSED");
const git = (root: string, args: string[]) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", timeout: 5000,
  maxBuffer: 16384, stdio: ["ignore", "pipe", "pipe"] }).trim();
if (git(app, ["rev-parse", "HEAD"]) !== HEAD || git(app, ["rev-parse", "HEAD^{tree}"]) !== TREE
    || git(app, ["status", "--porcelain=v1", "--untracked-files=all"]) !== "" || git(tooling, ["rev-parse", "HEAD"]) !== env.GITHUB_SHA
    || sha(execFileSync("git", ["-c", "core.quotepath=true", "-C", app, "ls-files", "--stage"], { timeout: 5000, maxBuffer: 2097152, stdio: ["ignore", "pipe", "pipe"] })) !== INDEX)
  throw new Error("ENTRY_NOTICE_CAPTURE_SOURCE_REFUSED");
const appRequire = createRequire(join(app, "package.json")), toolingRequire = createRequire(join(tooling, "package.json"));
if (appRequire.resolve("@playwright/test") !== toolingRequire.resolve("@playwright/test") || appRequire("@playwright/test/package.json").version !== "1.61.1")
  throw new Error("ENTRY_NOTICE_CAPTURE_DEPENDENCY_GRAPH_REFUSED");
const receiptRaw = fixed(join(env.RUNNER_TEMP, "browser-runtime-entry-ui-feedback.json"), 4096);
const receipt = JSON.parse(receiptRaw.toString("utf8"));
if (receipt.owner !== `${env.GITHUB_RUN_ID}:1:entry-ui-feedback` || !/^[a-f0-9]{64}$/.test(receipt.containerId ?? "")
    || receipt.image !== "mcr.microsoft.com/playwright:v1.61.1-noble@sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48"
    || receipt.playwrightVersion !== "1.61.1" || !Number.isFinite(receipt.readyMs) || receipt.readyMs < 0
    || typeof receipt.browserVersion !== "string" || receipt.browserVersion.length < 1 || receipt.browserVersion.length > 100)
  throw new Error("ENTRY_NOTICE_CAPTURE_OWNED_BROWSER_REFUSED");
env.ENTRY_NOTICE_BROWSER_RECEIPT_SHA256 = sha(receiptRaw); env.ENTRY_NOTICE_BROWSER_VERSION = receipt.browserVersion;
const parent = join(env.RUNNER_TEMP, `entry-notice-${env.GITHUB_RUN_ID}-1-entry-ui-feedback`);
if (realpathSync(parent) !== parent || !lstatSync(parent).isDirectory()) throw new Error("ENTRY_NOTICE_CAPTURE_OWNER_ROOT_REFUSED");
const ownerRaw = fixed(join(parent, "owner.json"), 4096); env.ENTRY_NOTICE_OUTPUT_OWNER_SHA256 = sha(ownerRaw);
const boundary = toolingRequire(join(tooling, "tests/feedback/recovery-link-feedback-capture.mjs"));
// Validate the full physical root and exact owner receipt; no write on config load.
const output = join(parent, "captures"), scratch = join(parent, "playwright-scratch", "test-output");
boundary.ownedOutput(env, output, false); boundary.ownedScratch(env, scratch);
const basePath = join(tooling, "tests/feedback/playwright.config.ts");
if (toolingRequire.resolve(basePath) !== basePath) throw new Error("ENTRY_NOTICE_CAPTURE_BASE_IMPORT_REFUSED");
const entry = toolingRequire(basePath).default as PlaywrightTestConfig;
if (entry.projects?.map(project => project.name).join(",") !== "desktop,mobile") throw new Error("ENTRY_NOTICE_CAPTURE_PROJECTS_REFUSED");
const inheritedServer = entry.webServer;
const originalCommand = "node scripts/ci/timed-build.mjs && node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3301";
if (!inheritedServer || Array.isArray(inheritedServer) || inheritedServer.command !== originalCommand || inheritedServer.cwd !== app
    || inheritedServer.reuseExistingServer !== false || inheritedServer.url !== "http://127.0.0.1:3301/login")
  throw new Error("ENTRY_NOTICE_CAPTURE_SERVER_SOURCE_REFUSED");
const admittedCommand = "node scripts/ci/timed-build.mjs && node ../tooling/tests/feedback/recovery-link-feedback-capture.mjs admit-build && node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3301";
env.ENTRY_NOTICE_APP_HEAD = HEAD; env.ENTRY_NOTICE_APP_TREE = TREE;
boundary.recordConfigReady(env);
export default defineConfig({ ...entry, testMatch: "recovery-link-feedback.feedback.spec.ts", workers: 1, fullyParallel: false, retries: 0,
  outputDir: scratch, reporter: [], webServer: { ...inheritedServer, command: admittedCommand },
  use: { ...entry.use, baseURL: "http://127.0.0.1:3301", connectOptions: { wsEndpoint: ENDPOINT, timeout: 15000 }, trace: "off", video: "off", screenshot: "off" },
  projects: entry.projects.map(project => ({ ...project, use: { ...project.use,
    viewport: project.name === "desktop" ? { width: 1440, height: 900 } : { width: 360, height: 640 } } })),
});
