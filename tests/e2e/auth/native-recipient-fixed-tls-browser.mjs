/** Fixed GitHub-only browser counterpart; local actors never launch it. */
import { execFileSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { createRequire } from "node:module";
import { appendFileSync, chmodSync, closeSync, constants, fstatSync, ftruncateSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertHosted, runtimeRoot, ORIGIN } from "./native-recipient-runtime-metadata.mjs";
import { appLocations, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
export const PLAYWRIGHT_VERSION = "1.61.1";
export const PLAYWRIGHT_IMAGE = "mcr.microsoft.com/playwright:v1.61.1-noble@sha256:5b8f294aff9041b7191c34a4bab3ac270157a28774d4b0660e9743297b697e48";
export const BROWSER_ENDPOINT = "ws://127.0.0.1:33171/";
const IN_CONTAINER = "/run/era-native-spki-browser-options.json";
const need = (condition, code) => { if (!condition) throw new Error(code); };
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const owner = () => `${process.env.GITHUB_RUN_ID}:1:recipient`;
export function fixedServerOptions(spki) {
  need(typeof spki === "string" && /^[A-Za-z0-9+/]{43}=$/.test(spki) && Buffer.from(spki, "base64").length === 32 && Buffer.from(spki, "base64").toString("base64") === spki, "EXACT_PUBLIC_SPKI_REQUIRED");
  return Object.freeze({ host: "127.0.0.1", port: 33171, wsPath: "/", headless: true, timeout: 30_000,
    args: Object.freeze([`--ignore-certificate-errors-spki-list=${spki}`]) });
}
export function fixedContainerArgs(identity, config) {
  need(/^[1-9][0-9]{0,19}:1:recipient$/.test(identity), "EXACT_RECIPIENT_BROWSER_OWNER_REQUIRED");
  need(typeof config === "string" && config.startsWith("/") && !/[\r\n\0,]/.test(config) && config.endsWith("/era-native-recipient-20261204/tls-browser-launch-options.json"), "FIXED_PUBLIC_BROWSER_CONFIG_PATH_REQUIRED");
  return ["create", "--init", "--network", "host", "--shm-size=1g", "--log-driver", "none", "--label", `kopplas.ci.browser-owner=${identity}`,
    "--name", `kopplas-browser-${identity.replaceAll(":", "-")}`, "--mount", `type=bind,src=${config},dst=${IN_CONTAINER},readonly`, PLAYWRIGHT_IMAGE,
    "npx", "--yes", `playwright@${PLAYWRIGHT_VERSION}`, "launch-server", "--browser", "chromium", "--config", IN_CONTAINER];
}
export function validateFixedContainer(actual, identity, id, config) {
  need(actual?.Id === id && /^[a-f0-9]{64}$/.test(id) && actual.Config?.Image === PLAYWRIGHT_IMAGE && actual.Config?.Labels?.["kopplas.ci.browser-owner"] === identity, "EXACT_BROWSER_CONTAINER_IDENTITY_REQUIRED");
  need(JSON.stringify(actual.Config?.Cmd) === JSON.stringify(["npx", "--yes", `playwright@${PLAYWRIGHT_VERSION}`, "launch-server", "--browser", "chromium", "--config", IN_CONTAINER]), "FIXED_IN_IMAGE_CLI_REQUIRED");
  need(actual.HostConfig?.NetworkMode === "host" && actual.HostConfig?.Init === true && actual.HostConfig?.ShmSize === 1024 * 1024 * 1024 && actual.HostConfig?.LogConfig?.Type === "none" && actual.HostConfig?.Privileged === false, "FIXED_BROWSER_CONTAINMENT_REQUIRED");
  need(Array.isArray(actual.Mounts) && actual.Mounts.length === 1 && actual.Mounts[0].Type === "bind" && actual.Mounts[0].Source === config && actual.Mounts[0].Destination === IN_CONTAINER && actual.Mounts[0].RW === false, "PUBLIC_CONFIG_ONLY_MOUNT_REQUIRED");
  need(!actual.HostConfig?.Binds?.length && !actual.HostConfig?.CapAdd?.length && !actual.HostConfig?.Devices?.length && !actual.HostConfig?.VolumesFrom?.length && !actual.HostConfig?.PidMode && Object.keys(actual.HostConfig?.PortBindings ?? {}).length === 0, "NO_ADDITIONAL_BROWSER_CAPABILITY_REQUIRED");
  return id;
}
function save(path, value) {
  const fd = openSync(path, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600);
  try { writeFileSync(fd, JSON.stringify(value)); fsyncSync(fd); } finally { closeSync(fd); }
}
function publicCertificateSpki(source) {
  const root = runtimeRoot(), intent = JSON.parse(readFileSync(join(root, "prepare-intent.json"), "utf8"));
  const ready = JSON.parse(readFileSync(join(root, "local-ready.json"), "utf8"));
  need(intent.owner === owner() && intent.head === source.carrierHead && JSON.stringify(intent.source) === JSON.stringify(source) && ready.owner === owner() && ready.head === source.carrierHead, "CURRENT_OWNED_READY_SOURCE_REQUIRED");
  const raw = readFileSync(join(root, "loopback.cer")); need(raw.length > 0 && raw.length <= 64 * 1024, "PUBLIC_CERTIFICATE_CAP");
  const cert = new X509Certificate(raw), manifestRaw = readFileSync(join(root, "certificate.json")); need(manifestRaw.length <= 4096, "PUBLIC_CERTIFICATE_MANIFEST_CAP");
  const manifest = JSON.parse(manifestRaw.toString("utf8"));
  const spki = createHash("sha256").update(cert.publicKey.export({ type: "spki", format: "der" })).digest("base64");
  need(!cert.ca && cert.checkHost("localhost", { subject: "never", wildcards: false }) === "localhost" && cert.subjectAltName === "DNS:localhost" && manifest.spki === spki && manifest.certSHA256 === sha(cert.raw) && manifest.origin === ORIGIN && manifest.nonCA === true && manifest.serverOnly === true && manifest.validTo === cert.validTo, "OWNED_PUBLIC_CERTIFICATE_IDENTITY_REQUIRED");
  need(Date.parse(cert.validTo) > Date.now() + 15 * 60_000 && Date.parse(cert.validTo) <= Date.now() + 46 * 60_000, "OWNED_PUBLIC_CERTIFICATE_WINDOW_REQUIRED");
  return spki;
}
async function start() {
  assertHosted(); const source = requireSingleDependencyGraph(), { app } = appLocations();
  need(realpathSync(runtimeRoot()) === resolve(runtimeRoot()), "PHYSICAL_OWNED_RUNTIME_ROOT_REQUIRED");
  const require = createRequire(join(app, "package.json"));
  need(require("@playwright/test/package.json").version === PLAYWRIGHT_VERSION, "EXACT_CLIENT_BROWSER_VERSION_REQUIRED");
  const spki = publicCertificateSpki(source), options = fixedServerOptions(spki), config = join(runtimeRoot(), "tls-browser-launch-options.json");
  const configRaw = Buffer.from(JSON.stringify(options)); need(configRaw.length <= 1024, "FIXED_PUBLIC_OPTIONS_CAP");
  save(config, options); chmodSync(config, 0o444);
  const configStat = lstatSync(config); need(configStat.isFile() && !configStat.isSymbolicLink() && realpathSync(config) === resolve(config) && (configStat.mode & 0o777) === 0o444, "READ_ONLY_PUBLIC_OPTIONS_REQUIRED");
  const checkConfig = () => { const stat = lstatSync(config); need(stat.isFile() && !stat.isSymbolicLink() && stat.ino === configStat.ino && stat.dev === configStat.dev && stat.size === configRaw.length && readFileSync(config).equals(configRaw), "PUBLIC_OPTIONS_IDENTITY_CONSERVED_REQUIRED"); };
  save(join(runtimeRoot(), "tls-browser-start-intent.json"), { source, owner: owner(), image: PLAYWRIGHT_IMAGE, serverCLI: "playwright@1.61.1 launch-server --browser chromium --config FIXED_PUBLIC_JSON", publicConfigSHA256: sha(configRaw), publicSPKI: spki, privateKeysOrAppSourceMounted: false, oneStart: true });
  await new Promise((done, reject) => { const probe = createServer(); probe.once("error", () => reject(new Error("BROWSER_LOOPBACK_PORT_OWNED"))); probe.listen(33171, "127.0.0.1", () => probe.close(error => error ? reject(error) : done())); });
  const docker = (args, timeout = 30_000) => execFileSync("docker", args, { timeout, maxBuffer: 1024 * 1024, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const began = Date.now(); docker(["pull", PLAYWRIGHT_IMAGE], 240_000); const pulled = Date.now();
  checkConfig(); const id = docker(fixedContainerArgs(owner(), config)); need(/^[a-f0-9]{64}$/.test(id), "CREATED_BROWSER_ID_REQUIRED_NO_RETRY");
  const receiptPath = join(process.env.RUNNER_TEMP, "browser-runtime-recipient.json");
  const receipt = { owner: owner(), containerId: id, image: PLAYWRIGHT_IMAGE, playwrightVersion: PLAYWRIGHT_VERSION, pullMs: pulled - began, readyMs: null, browserVersion: null };
  // Same schema/label/image used by unchanged app scripts/ci/browser-runtime.mjs stop.
  save(receiptPath, receipt);
  const receiptStat = lstatSync(receiptPath);
  const inspect = () => { const all = JSON.parse(docker(["inspect", id])); need(all.length === 1, "ONE_OWNED_BROWSER_REQUIRED"); validateFixedContainer(all[0], owner(), id, config); return all[0]; };
  inspect(); docker(["start", id]);
  const { chromium } = require("@playwright/test"); let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    need(inspect().State?.Running === true, "FIXED_BROWSER_SERVER_EXITED"); let browser;
    try { browser = await chromium.connect(BROWSER_ENDPOINT, { timeout: 1000 }); receipt.browserVersion = browser.version(); const page = await browser.newPage(); await page.setContent("<title>CI browser readiness</title>"); need(await page.title() === "CI browser readiness", "FIXED_BROWSER_READINESS_FAILED"); ready = true; break; }
    catch { await new Promise(done => setTimeout(done, 1000)); }
    finally { await browser?.close(); }
  }
  need(ready, "FIXED_BROWSER_READINESS_UNAVAILABLE"); checkConfig(); requireSingleDependencyGraph();
  receipt.readyMs = Date.now() - pulled;
  // Owned existing writable receipt, not a second launch or new backend identity.
  const fd = openSync(receiptPath, constants.O_WRONLY | constants.O_NOFOLLOW);
  try { const now = fstatSync(fd); need(now.isFile() && now.ino === receiptStat.ino && now.dev === receiptStat.dev, "OWNED_BROWSER_RECEIPT_IDENTITY_REQUIRED"); ftruncateSync(fd, 0); writeFileSync(fd, JSON.stringify(receipt)); fsyncSync(fd); } finally { closeSync(fd); }
  need(typeof process.env.GITHUB_ENV === "string" && process.env.GITHUB_ENV.length > 0, "GITHUB_ENV_REQUIRED");
  appendFileSync(process.env.GITHUB_ENV, `PW_TEST_CONNECT_WS_ENDPOINT=${BROWSER_ENDPOINT}\n`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== "start") throw new Error("FIXED_BROWSER_START_ONLY");
  start().catch(() => { console.error("ERA_FIXED_TLS_BROWSER_REFUSED_OR_UNAVAILABLE"); process.exitCode = 1; });
}
