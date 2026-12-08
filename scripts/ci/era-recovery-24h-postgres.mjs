import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, constants, cpSync, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ACTIVE = true;
const APP = "0735b1da7fc2dfbfc194f1c2c855a720fb918f8a";
const TREE = "245c59549cab9ee12f1a55207728becdd638e8d7";
const INDEX = "a4a24d3d6610c49d7b8e867f1ad86aa3abe54774f4e97613ad5192a27d3f8b62";
const PARENT = "832a251a835d6e15b38a3056fa01a2bf6d38e7da";
const REF = "refs/heads/codex/diagnostic-era-recovery-24h-postgres-owner-20261208";
const WORKFLOW = ".github/workflows/era-recovery-24h-postgres.yml";
const RUNNER = "scripts/ci/era-recovery-24h-postgres.mjs";
const LEAF = "scripts/ci/era-recovery-24h-native-proof.psql";
const PROOF = "1514b1b52a6a5c71bf45ee91c63c8183ff096fa46cc5d6aa7c3765a439eaad9a";
const CLIPROFILE = "b43a69a656cf2661c5b6c5094b3ae68c09656d5bcbd9d27130fbd9d891cf0f36";
const PINS = new Map([
  ["supabase/config.toml", "2e705621c89872cc0291e3ee54a08e55e072a14272b43e6248874650549bdfed"],
  ["supabase/cli-profile.yaml", CLIPROFILE],
  ["supabase/seed.sql", "a2d6f0ab9a1eb1e507971a0c936fd8f3b318550892ef8120fc41eb0a99c4f389"],
  ["supabase/migrations/20261207110046_admin_password_recovery_intents.sql", "781d8a4aea2279b21711dc4b5342f6ba303a03c82b86cef6c51a6bdcde80223f"],
  ["scripts/verify/check-local-supabase-reset.mjs", "f543832ca08b09d675d76411ce66800d7ca7814213bd3155d8b5f950cd67a98d"],
]);
const VERIFIED = '{"kind":"RECOVERY_24H_NATIVE_POSTGRES_PROOF","catalogueAcl":true,"fixedClockCases":23,"realClockCases":19,"originalReserve":true,"retention":true,"observationalRollback":true,"providerRuntimeCredit":false}';
const hex64 = /^[a-f0-9]{64}$/;
const hex40 = /^[a-f0-9]{40}$/;
const digest = value => createHash("sha256").update(value).digest("hex");
const need = (condition, label) => { if (!condition) throw new Error(label); };
const env = process.env;
const root = () => join(env.RUNNER_TEMP, "era-recovery-sql-" + env.GITHUB_RUN_ID);
const project = () => "era_recovery_sql_" + env.GITHUB_RUN_ID;
const app = () => join(env.GITHUB_WORKSPACE, "app");
const tooling = () => join(env.GITHUB_WORKSPACE, "tooling");
const localEnv = () => ({ PATH: env.PATH, HOME: join(root(), "home"), LANG: "C.UTF-8",
  SUPABASE_PROFILE: join(root(), "supabase/cli-profile.yaml"), PGCONNECT_TIMEOUT: "3" });

function command(executable, args, { cwd, limit = 15_000, input, cap = 4_194_304, isolated = false } = {}) {
  return spawnSync(executable, args, { cwd, shell: false, ...(isolated ? { env: localEnv() } : {}),
    timeout: limit, killSignal: "SIGKILL", maxBuffer: cap, input });
}

function exactOutput(executable, args, options) {
  const result = command(executable, args, options);
  need(result.status === 0 && !result.error && result.signal === null, "LOCAL_COMMAND_REFUSED");
  return result.stdout;
}

function write(name, value) {
  writeFileSync(join(root(), name), JSON.stringify(value) + "\n", { flag: "wx", mode: 0o600 });
}

function read(name) {
  const path = join(root(), name), stat = lstatSync(path);
  need(stat.isFile() && !stat.isSymbolicLink() && stat.size <= 4096, "CLOSED_RECEIPT_REQUIRED");
  return JSON.parse(readFileSync(path));
}

function admission() {
  need(ACTIVE && process.platform === "linux" && env.GITHUB_ACTIONS === "true"
    && env.RUNNER_ENVIRONMENT === "github-hosted" && env.GITHUB_REPOSITORY === "rthunborg/Kopplas"
    && env.GITHUB_REPOSITORY_ID === "1269069679" && env.GITHUB_ACTOR_ID === "53317458"
    && env.GITHUB_ACTOR === "rthunborg" && env.GITHUB_TRIGGERING_ACTOR === "rthunborg"
    && env.GITHUB_JOB === "postgres" && env.GITHUB_EVENT_NAME === "push" && env.GITHUB_REF === REF
    && env.GITHUB_RUN_ATTEMPT === "1" && /^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID ?? "")
    && hex40.test(env.GITHUB_SHA ?? "") && isAbsolute(env.GITHUB_WORKSPACE ?? "")
    && isAbsolute(env.RUNNER_TEMP ?? "") && isAbsolute(env.GITHUB_EVENT_PATH ?? ""), "HOSTED_CREATE_ONLY");
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
  need(event.created === true && event.deleted === false && event.forced === false && event.before === "0".repeat(40)
    && event.after === env.GITHUB_SHA && event.ref === REF, "EXACT_CREATION_EVENT");
}

const git = (cwd, ...args) => exactOutput("git", args, { cwd });
const line = raw => raw.toString("utf8").trim();

export function deriveProfile(raw, projectName) {
  need(/^era_recovery_sql_[1-9][0-9]{0,19}$/.test(projectName), "PROFILE_NAMESPACE");
  const base = 'project_id = "kopplas"';
  const mail = "[local_smtp]\nenabled = true";
  need(raw.split(base).length === 2 && raw.split(mail).length === 2
    && !/^\[auth\.email\.smtp\]/m.test(raw) && /^major_version = 17$/m.test(raw), "EXACT_PROFILE_SEAMS");
  return raw.replace(base, 'project_id = "' + projectName + '"').replace(mail, "[local_smtp]\nenabled = false");
}

function source() {
  need(realpathSync(app()) === resolve(app()) && realpathSync(tooling()) === resolve(tooling()), "EXACT_CHECKOUT_ROOTS");
  need(line(git(app(), "rev-parse", "HEAD")) === APP && line(git(app(), "rev-parse", "HEAD^{tree}")) === TREE
    && !line(git(app(), "status", "--porcelain", "--untracked-files=no"))
    && digest(git(app(), "ls-files", "--stage", "-z")) === INDEX, "EXACT_APP_SOURCE");
  need(line(git(tooling(), "rev-list", "--parents", "-n", "1", "HEAD")) === env.GITHUB_SHA + " " + PARENT
    && !line(git(tooling(), "status", "--porcelain", "--untracked-files=no")), "EXACT_CARRIER_SOURCE");
  need(line(git(tooling(), "diff-tree", "--no-commit-id", "--name-status", "--no-renames", "-r", "HEAD"))
    === [WORKFLOW, RUNNER].sort().map(path => "M\t" + path).join("\n"), "EXACT_CARRIER_PATHS");
  need(digest(git(app(), "ls-tree", "-rz", "--full-tree", APP, "--", "supabase/migrations"))
    === "64d3f9dec06aae1cd68cbd0a7bb37be40a8660be4f9221e39bb2765731c69e65", "EXACT_MIGRATION_SET");
  for (const [path, pin] of PINS) need(digest(readFileSync(join(app(), path))) === pin, "EXACT_SOURCE_PIN");
  need(digest(readFileSync(join(tooling(), LEAF))) === PROOF, "EXACT_SQL_PAYLOAD");
}

function namespaceEmpty() {
  const options = { isolated: true };
  for (const [kind, ...args] of [["container", "ps", "-a"], ["network", "network", "ls"], ["volume", "volume", "ls"]]) {
    const filter = "label=com.supabase.cli.project=" + project();
    const format = kind === "container" ? "{{.Names}}" : "{{.Name}}";
    need(line(exactOutput("docker", [...args, "--filter", filter, "--format", format], options)) === "", "FOREIGN_PROJECT_RESOURCES");
    const names = line(exactOutput("docker", [...args, "--format", format], options)).split("\n");
    need(!names.some(name => name === project() || name.endsWith("_" + project())), "FOREIGN_PROJECT_NAMES");
  }
}

const schemaDirectories = ["supabase/migrations", "supabase/templates"];
const profilePath = "supabase/config.toml";
const cliProfilePath = "supabase/cli-profile.yaml";

function schemaInputs() {
  return git(app(), "ls-files", "-z", "--", ...schemaDirectories, "supabase/seed.sql", cliProfilePath)
    .toString("utf8").split("\0").filter(Boolean);
}

function requireSchemaDirectories(base, paths) {
  for (const directory of [".", "supabase", ...schemaDirectories]) {
    const location = join(base, directory);
    need(lstatSync(location).isDirectory() && realpathSync(location) === resolve(location), "SCHEMA_DIRECTORY_NOT_PHYSICAL");
  }
  for (const directory of schemaDirectories) {
    const entries = readdirSync(join(base, directory), { withFileTypes: true })
      .map(entry => { need(entry.isFile(), "SYMLINK_OR_NESTED_SCHEMA_INPUT"); return directory + "/" + entry.name; }).sort();
    need(JSON.stringify(entries) === JSON.stringify(paths.filter(path => path.startsWith(directory + "/")).sort()),
      "EXACT_SCHEMA_DIRECTORY_CONTENTS");
  }
}

function readStagedFile(location, byteLimit) {
  const before = lstatSync(location);
  need(before.isFile() && before.size <= byteLimit, "STAGED_SCHEMA_FILE_NOT_REGULAR_OR_BOUNDED");
  const fd = openSync(location, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const sameFile = stat => stat.isFile() && stat.dev === before.dev && stat.ino === before.ino
      && stat.size === before.size && stat.mtimeMs === before.mtimeMs && stat.ctimeMs === before.ctimeMs;
    need(sameFile(fstatSync(fd)), "STAGED_SCHEMA_FILE_REPLACED");
    const data = Buffer.alloc(before.size);
    let position = 0;
    while (position < data.length) {
      const read = readSync(fd, data, position, data.length - position, null);
      need(read > 0, "STAGED_SCHEMA_FILE_TRUNCATED");
      position += read;
    }
    need(readSync(fd, Buffer.alloc(1), 0, 1, null) === 0 && sameFile(fstatSync(fd))
      && sameFile(lstatSync(location)), "STAGED_SCHEMA_FILE_CHANGED");
    return data;
  } finally { closeSync(fd); }
}

export function verifyStagedSchema(base, paths, readExpected, profileSHA) {
  requireSchemaDirectories(base, paths);
  for (const path of paths) {
    const expected = readExpected(path);
    need(readStagedFile(join(base, path), expected.length).equals(expected), "STAGED_SCHEMA_BYTES_CHANGED");
  }
  need(digest(readStagedFile(join(base, profilePath), 32_768)) === profileSHA, "STAGED_PROFILE_CHANGED");
  requireSchemaDirectories(base, paths);
}

function stagedSchema() {
  const receipt = prepareReceipt();
  const expectedProfile = digest(deriveProfile(git(app(), "show", APP + ":" + profilePath).toString("utf8"), project()));
  need(receipt.profile === expectedProfile, "OWNED_PROFILE_REQUIRED");
  verifyStagedSchema(root(), schemaInputs(), path => git(app(), "show", APP + ":" + path), expectedProfile);
}

function prepare() {
  source();
  mkdirSync(root(), { mode: 0o700 });
  mkdirSync(join(root(), "home"), { mode: 0o700 });
  mkdirSync(join(root(), "supabase"), { mode: 0o700 });
  namespaceEmpty();
  const copied = schemaInputs();
  requireSchemaDirectories(app(), copied);
  for (const directory of ["migrations", "templates"]) mkdirSync(join(root(), "supabase", directory), { mode: 0o700 });
  for (const path of copied) {
    const original = join(app(), path), destination = join(root(), path);
    need(lstatSync(original).isFile(), "SCHEMA_INPUT_NOT_REGULAR");
    cpSync(original, destination, { errorOnExist: true, force: false });
    need(readFileSync(destination).equals(git(app(), "show", APP + ":" + path)), "COPIED_SCHEMA_NOT_EXACT");
  }
  const profile = deriveProfile(readFileSync(join(app(), "supabase/config.toml"), "utf8"), project());
  writeFileSync(join(root(), "supabase/config.toml"), profile, { flag: "wx", mode: 0o600 });
  write("prepare.json", { head: env.GITHUB_SHA, project: project(), run: env.GITHUB_RUN_ID, profile: digest(profile) });
}

function prepareReceipt() {
  const record = read("prepare.json");
  need(record.head === env.GITHUB_SHA && record.project === project() && record.run === env.GITHUB_RUN_ID,
    "OWNED_PROFILE_REQUIRED");
  return record;
}

function prepared() {
  const record = prepareReceipt();
  need(record.profile === digest(readFileSync(join(root(), "supabase/config.toml")))
    && digest(readFileSync(join(root(), "supabase/cli-profile.yaml"))) === CLIPROFILE, "OWNED_PROFILE_REQUIRED");
}

// The captured start/stop functions below are derived from the earned Auth carrier.
export const SUBSTRATE_OUTPUT_CAP = 256 * 1024;
const SIGNATURES = [
  ["LEGACY_PROFILE_LOAD_TEXT", /\bLegacyProfileLoadError\b/],
  ["PROFILE_FILE_ABSENCE_TEXT", /(?:cli-profile[.]yaml)[^\r\n]{0,300}(?:no such file|ENOENT)|(?:no such file|ENOENT)[^\r\n]{0,300}cli-profile[.]yaml/i],
  ["CONFIG_PARSE_TEXT", /failed to parse (?:config|configuration)|invalid configuration/i],
  ["DOCKER_DAEMON_CONNECTION_TEXT", /Cannot connect to the Docker daemon/i],
  ["ACCESS_TOKEN_REQUIRED_TEXT", /Access token not provided|Missing access token/i],
  ["ADDRESS_IN_USE_TEXT", /address already in use|port is already allocated/i],
];
/** Closed textual observations only; never export matched content or infer a cause. */
export function substrateTextTags(stdout, stderr) {
  if (!Buffer.isBuffer(stdout) || !Buffer.isBuffer(stderr) || stdout.length > SUBSTRATE_OUTPUT_CAP || stderr.length > SUBSTRATE_OUTPUT_CAP) return { textComplete: false, tags: [] };
  const decode = raw => new TextDecoder("utf-8", { fatal: true }).decode(raw).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
  let out, err;
  try { out = decode(stdout); err = decode(stderr); } catch { return { textComplete: false, tags: [] }; }
  const tags = [];
  for (const [tag, pattern] of SIGNATURES) {
    const a = pattern.test(out), b = pattern.test(err);
    if (a || b) tags.push({ tag, origin: a && b ? "both" : a ? "stdout" : "stderr" });
  }
  return { textComplete: true, tags };
}
export function substrateDecision(facts) {
  if (!facts.spawned || facts.spawnError) return "SUPERVISOR_SPAWN_REFUSAL";
  if (!facts.settled) return "SUPERVISOR_SETTLEMENT_UNVERIFIED";
  if (facts.timedOut) return "SUPERVISOR_DEADLINE";
  if (facts.outputLimit) return "SUPERVISOR_OUTPUT_LIMIT";
  if (!facts.textComplete) return "SUPERVISOR_TEXT_UNAVAILABLE";
  if (facts.nativeExit === 0 && !facts.signal && facts.tags.length === 0) return "NATIVE_ZERO_COMPLETE_NO_FAILURE_SIGNATURE";
  if (facts.nativeExit === 0) return "NATIVE_ZERO_WITH_CONTRADICTORY_SIGNAL_OR_SIGNATURE";
  if (facts.tags.length) return "NATIVE_NONZERO_WITH_TEXT_SIGNATURE";
  return "NATIVE_NONZERO_OR_SIGNAL_UNCLASSIFIED";
}
async function captureSubstrate(operation) {
  const args = operation === "start" ? ["--workdir", ".", "start", "--exclude", "mailpit"] : ["--workdir", ".", "stop"];
  const cap = SUBSTRATE_OUTPUT_CAP, buffers = { stdout: [], stderr: [] }, bytes = { stdout: 0, stderr: 0 };
  const facts = { spawned: false, settled: false, nativeExit: null, signal: null, spawnError: null, timedOut: false, outputLimit: false };
  let child, finished = false, terminationStarted = false, deadline, force, settlement;
  const began = Date.now();
  return await new Promise(resolveResult => {
    const finish = () => {
      if (finished) return; finished = true; clearTimeout(deadline); clearTimeout(force); clearTimeout(settlement);
      const parsed = substrateTextTags(Buffer.concat(buffers.stdout), Buffer.concat(buffers.stderr));
      buffers.stdout.length = 0; buffers.stderr.length = 0;
      const record = { ...facts, ...parsed, capturedBytes: bytes, processSettlement: facts.settled ? "CLOSE_OBSERVED" : "UNKNOWN", elapsedMs: Math.min(620_000, Math.max(0, Date.now() - began)), physicalResourceShutdown: "UNKNOWN_NOT_OBSERVED", rawOutputRetained: false };
      record.decision = substrateDecision(record);
      record.downstreamAllowed = operation === "start" && record.decision === "NATIVE_ZERO_COMPLETE_NO_FAILURE_SIGNATURE";
      resolveResult(record);
    };
    const terminate = () => {
      if (terminationStarted || finished) return; terminationStarted = true;
      try { child?.kill("SIGTERM"); } catch { /* No raw signal/OS message export. */ }
      force = setTimeout(() => { try { child?.kill("SIGKILL"); } catch { /* Preserve unknown fate. */ } }, 5_000);
      settlement = setTimeout(() => { child?.stdout?.destroy(); child?.stderr?.destroy(); child?.unref(); finish(); }, 15_000);
    };
    try {
      child = spawn("supabase", args, { cwd: root(), env: localEnv(), shell: false, stdio: ["ignore", "pipe", "pipe"] });
      facts.spawned = Number.isInteger(child.pid) && child.pid > 0;
      child.once("error", error => { facts.spawnError = ["ENOENT", "EACCES", "EPERM"].includes(error.code) ? error.code : "OTHER"; });
      for (const stream of ["stdout", "stderr"]) child[stream].on("data", chunk => {
        if (finished) return;
        if (bytes[stream] + chunk.length > cap) { const remaining = cap - bytes[stream]; if (remaining > 0) buffers[stream].push(Buffer.from(chunk.subarray(0, remaining))); facts.outputLimit = true; bytes[stream] = cap; terminate(); return; }
        bytes[stream] += chunk.length; buffers[stream].push(Buffer.from(chunk));
      });
      child.once("close", (code, signal) => {
        facts.settled = true;
        facts.nativeExit = Number.isInteger(code) && code >= 0 && code <= 255 ? code : null;
        facts.signal = signal === null ? null : ["SIGTERM", "SIGKILL", "SIGINT"].includes(signal) ? signal : "OTHER";
        finish();
      });
      deadline = setTimeout(() => { facts.timedOut = true; terminate(); }, operation === "start" ? 600_000 : 120_000);
    } catch (error) {
      facts.spawnError = ["ENOENT", "EACCES", "EPERM"].includes(error.code) ? error.code : "OTHER";
      finish();
    }
  });
}

async function substrate(operation) {
  if (operation === "start") {
    source();
    need(realpathSync(root()) === resolve(root()), "STAGED_ROOT_NOT_PHYSICAL");
    namespaceEmpty();
    stagedSchema();
    write("start-intent.json", { project: project(), head: env.GITHUB_SHA, started: Date.now() });
  } else {
    prepared();
    if (!existsSync(join(root(), "start-intent.json"))) {
      write("stop.json", { status: "NOT_STARTED" });
      return;
    }
  }
  validateStartIntent();
  write(operation + "-once.json", { operation });
  const facts = await captureSubstrate(operation);
  const passed = facts.decision === "NATIVE_ZERO_COMPLETE_NO_FAILURE_SIGNATURE";
  write(operation + ".json", { status: passed ? "PASS" : "FAIL" });
  need(passed, "OWNED_SUBSTRATE_" + operation.toUpperCase() + "_FAILED");
}

function validateStartIntent() {
  const intent = read("start-intent.json");
  need(intent.project === project() && intent.head === env.GITHUB_SHA && Number.isSafeInteger(intent.started)
    && intent.started <= Date.now(), "SAME_RUN_START_INTENT");
  return intent;
}

const CONTAINER_FORMAT = '{"id":{{json .Id}},"name":{{json .Name}},"created":{{json .Created}},"running":{{json .State.Running}},"project":{{json (index .Config.Labels "com.supabase.cli.project")}},"image":{{json .Image}},"networks":{{json .NetworkSettings.Networks}},"ports":{{json .NetworkSettings.Ports}}}';
const LOCAL_PORTS = ["127.0.0.1", "0.0.0.0", "::", "::1"];

const OWNER_STATES = ["READY", "REFUSED", "EXHAUSTED"];
const OWNER_REASONS = ["ALL_OWNER_PREDICATES", "INSPECT_UNAVAILABLE", "STATIC_IDENTITY_CHANGED",
  "NETWORK_CHANGED", "PORT_CHANGED", "NOT_RUNNING", "NETWORK_PENDING", "PORT_PENDING", "PREIMAGE_UNAVAILABLE", "BUDGET_EXPIRED"];
const ownerFaults = new WeakMap();
const OWNER_BUDGET_MS = 1500;
const OWNER_ATTEMPTS = 8;
function ownerFailure(facts) {
  const error = new Error("OWNED_POST_RESET_REFUSED");
  ownerFaults.set(error, facts);
  return error;
}
function validOwnerFacts(value) {
  return value && Object.keys(value).join(",") === "state,reason,attempts,waited"
    && OWNER_STATES.includes(value.state) && OWNER_REASONS.includes(value.reason)
    && Number.isInteger(value.attempts) && value.attempts >= 0 && value.attempts <= OWNER_ATTEMPTS
    && typeof value.waited === "boolean"
    && (value.state !== "READY" || value.reason === "ALL_OWNER_PREDICATES")
    && (value.state !== "REFUSED" || ["INSPECT_UNAVAILABLE", "STATIC_IDENTITY_CHANGED", "NETWORK_CHANGED", "PORT_CHANGED", "PREIMAGE_UNAVAILABLE"].includes(value.reason))
    && (value.state !== "EXHAUSTED" || ["NOT_RUNNING", "NETWORK_PENDING", "PORT_PENDING", "BUDGET_EXPIRED"].includes(value.reason));
}
export function classifyOwnedRecords(before, records) {
  const pending = [];
  for (const [role, internal, external] of [["db", "5432/tcp", "54322"], ["kong", "8000/tcp", "54321"]]) {
    const pin = role === "db" ? before : before?.gateway, row = records?.[role];
    if (!pin || !hex64.test(pin.id ?? "") || !/^sha256:[a-f0-9]{64}$/.test(pin.image ?? "")
        || !hex64.test(pin.network ?? "") || !Number.isSafeInteger(pin.created))
      return { state: "REFUSED", reason: "PREIMAGE_UNAVAILABLE" };
    if (!row || typeof row !== "object" || Array.isArray(row) || !hex64.test(row.id ?? "")
        || !/^sha256:[a-f0-9]{64}$/.test(row.image ?? "") || typeof row.name !== "string"
        || typeof row.project !== "string" || !Number.isSafeInteger(Date.parse(row.created)))
      return { state: "REFUSED", reason: "INSPECT_UNAVAILABLE" };
    if (row.id !== pin.id || row.image !== pin.image || row.name !== pin.name
        || row.project !== pin.project || Date.parse(row.created) !== pin.created)
      return { state: "REFUSED", reason: "STATIC_IDENTITY_CHANGED" };
    if (typeof row.running !== "boolean" || !row.networks || typeof row.networks !== "object"
        || Array.isArray(row.networks) || !row.ports || typeof row.ports !== "object" || Array.isArray(row.ports))
      return { state: "REFUSED", reason: "INSPECT_UNAVAILABLE" };
    const network = row.networks["supabase_network_" + pin.project]?.NetworkID;
    if (network !== undefined && network !== null && network !== "" && network !== pin.network)
      return { state: "REFUSED", reason: "NETWORK_CHANGED" };
    const bindings = row.ports[internal];
    if (bindings !== undefined && bindings !== null && !Array.isArray(bindings))
      return { state: "REFUSED", reason: "INSPECT_UNAVAILABLE" };
    if (Array.isArray(bindings) && bindings.some(binding => !binding || binding.HostPort !== external
        || !LOCAL_PORTS.includes(binding.HostIp))) return { state: "REFUSED", reason: "PORT_CHANGED" };
    const portReady = Array.isArray(bindings) && bindings.length > 0
      && bindings.some(binding => ["127.0.0.1", "0.0.0.0"].includes(binding.HostIp));
    if (Array.isArray(bindings) && bindings.length > 0 && !portReady)
      return { state: "REFUSED", reason: "PORT_CHANGED" };
    if (!row.running) pending.push("NOT_RUNNING");
    else if (network !== pin.network) pending.push("NETWORK_PENDING");
    else if (!portReady) pending.push("PORT_PENDING");
  }
  if (before.id === before.gateway.id || before.network !== before.gateway.network)
    return { state: "REFUSED", reason: "PREIMAGE_UNAVAILABLE" };
  return pending.length ? { state: "PENDING", reason: pending[0] }
    : { state: "READY", reason: "ALL_OWNER_PREDICATES" };
}
export function settleSameOwner(before, inspect, now, pause) {
  const deadline = now() + OWNER_BUDGET_MS;
  let attempts = 0, waited = false, reason = "INSPECT_UNAVAILABLE";
  while (attempts < OWNER_ATTEMPTS) {
    const left = Math.floor(deadline - now());
    if (left <= 0) break;
    ++attempts;
    let rows;
    try { rows = inspect(left); }
    catch { throw ownerFailure({ state: "REFUSED", reason: "INSPECT_UNAVAILABLE", attempts, waited }); }
    const value = classifyOwnedRecords(before, rows);
    if (value.state === "REFUSED") throw ownerFailure({ ...value, attempts, waited });
    reason = value.reason;
    if (value.state === "READY") {
      if (now() >= deadline) { reason = "BUDGET_EXPIRED"; break; }
      return { state: "READY", reason, attempts, waited };
    }
    if (attempts === OWNER_ATTEMPTS || deadline - now() <= 0) break;
    waited = true;
    pause(Math.min(100, Math.max(0, deadline - now())));
  }
  throw ownerFailure({ state: "EXHAUSTED", reason: ["NOT_RUNNING", "NETWORK_PENDING", "PORT_PENDING", "BUDGET_EXPIRED"].includes(reason)
    ? reason : "BUDGET_EXPIRED", attempts, waited });
}
function inspectRecord(role, limit = 15_000) {
  const name = "supabase_" + role + "_" + project();
  return JSON.parse(exactOutput("docker", ["inspect", "--type", "container", "--format", CONTAINER_FORMAT, name],
    { isolated: true, limit, cap: 32768 }));
}
function postResetOwner(before) {
  return settleSameOwner(before, limit => {
    const deadline = performance.now() + limit;
    const db = inspectRecord("db", Math.max(1, Math.floor(deadline - performance.now())));
    const left = Math.floor(deadline - performance.now());
    need(left > 0, "OWNER_INSPECT_DEADLINE");
    const kong = inspectRecord("kong", left);
    return { db, kong };
  }, () => performance.now(), ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms));
}


function containerIdentity(role, from, internal, external) {
  const name = "supabase_" + role + "_" + project();
  const record = inspectRecord(role);
  const created = Date.parse(record.created);
  need(hex64.test(record.id) && /^sha256:[a-f0-9]{64}$/.test(record.image) && record.name === "/" + name && record.running === true
    && record.project === project() && created >= from && created <= Date.now(), "OWNED_CONTAINER_REQUIRED");
  const network = record.networks["supabase_network_" + project()]?.NetworkID;
  const bindings = record.ports[internal];
  need(hex64.test(network ?? "") && Array.isArray(bindings) && bindings.length > 0
    && bindings.every(binding => binding.HostPort === external && LOCAL_PORTS.includes(binding.HostIp))
    && bindings.some(binding => binding.HostIp === "127.0.0.1" || binding.HostIp === "0.0.0.0"), "OWNED_NETWORK_AND_PORT");
  return { id: record.id, network, image: record.image, name: record.name, created, project: record.project };
}

function ownedDatabase() {
  const { started } = validateStartIntent();
  const db = containerIdentity("db", started, "5432/tcp", "54322");
  const api = containerIdentity("kong", started, "8000/tcp", "54321");
  need(db.id !== api.id && db.network === api.network, "OWNED_DATABASE_GATEWAY_AFFINITY");
  return { ...db, gateway: api };
}

function sameDatabase(before, after) {
  need(before.id === after.id && before.network === after.network && before.image === after.image
    && before.gateway?.id === after.gateway?.id && before.gateway?.network === after.gateway?.network
    && before.gateway?.image === after.gateway?.image, "OWNED_DATABASE_CHANGED");
}

const RESET_DIAGNOSTIC_CAP = 512;
const RESET_DIAGNOSTIC_FILE = "reset-phase.json";
const RESET_DIAGNOSTIC_KIND = "ERA_RECOVERY_24H_POSTGRES_RESET_PHASE";
const RESET_BEFORE_PROCESS = ["SOURCE_OR_START", "PRE_RESET_OWNER", "STAGED_INPUT", "RESET_ONCE"];
const RESET_AFTER_PROCESS = ["POST_RESET_OWNER", "READINESS", "FINAL_OWNER", "READY_RECORD", "COMPLETE"];

export function runResetSteps(steps, record) {
  let phase = "SOURCE_OR_START";
  let nativeReset = "NOT_STARTED", owner = null;
  try {
    steps.checkSourceAndStart();
    phase = "PRE_RESET_OWNER";
    const before = steps.ownedDatabase();
    phase = "STAGED_INPUT";
    steps.stagedSchema();
    phase = "RESET_ONCE";
    steps.claim(before);
    phase = "RESET_PROCESS";
    nativeReset = "UNSETTLED";
    const reset = steps.reset();
    const settled = !reset.error && reset.signal === null && Number.isInteger(reset.status);
    need(settled, "RESET_SETTLEMENT_UNCERTAIN");
    nativeReset = reset.status === 0 ? "ZERO" : "NONZERO";
    phase = "POST_RESET_OWNER";
    owner = steps.checkOwner(before);
    phase = "READINESS";
    steps.verifyReadiness();
    phase = "FINAL_OWNER";
    owner = steps.checkOwner(before);
    phase = "READY_RECORD";
    steps.ready(before);
    phase = "COMPLETE";
  } catch (error) {
    owner = ownerFaults.get(error) ?? owner;
    throw error;
  } finally {
    try { record({ phase, nativeReset, owner }); } catch { /* Missing diagnostic cannot change the gate result. */ }
  }
}

function resetIdentity() {
  return { kind: RESET_DIAGNOSTIC_KIND, head: env.GITHUB_SHA, source: APP, run: env.GITHUB_RUN_ID, attempt: 1 };
}

export function projectResetDiagnostic(raw, expected, ready) {
  if (!Buffer.isBuffer(raw) || raw.length > RESET_DIAGNOSTIC_CAP) return null;
  try {
    const { phase, nativeReset, owner } = JSON.parse(raw);
    if (!raw.equals(Buffer.from(JSON.stringify({ kind: RESET_DIAGNOSTIC_KIND, head: expected.head,
      source: expected.source, run: expected.run, attempt: 1, phase, nativeReset, owner }) + "\n"))) return null;
    if ((phase === "COMPLETE") !== ready) return null;
    const valid = RESET_BEFORE_PROCESS.includes(phase) && nativeReset === "NOT_STARTED"
      || phase === "RESET_PROCESS" && nativeReset === "UNSETTLED"
      || RESET_AFTER_PROCESS.includes(phase) && ["ZERO", "NONZERO"].includes(nativeReset);
    return valid && (owner === null || validOwnerFacts(owner)) ? { phase, nativeReset, owner } : null;
  } catch {
    return null;
  }
}

function recordResetDiagnostic(result) {
  need(realpathSync(root()) === resolve(root()), "STAGED_ROOT_NOT_PHYSICAL");
  prepareReceipt();
  const receipt = { ...resetIdentity(), ...result };
  need(Buffer.byteLength(JSON.stringify(receipt) + "\n") <= RESET_DIAGNOSTIC_CAP, "RESET_DIAGNOSTIC_LIMIT");
  write(RESET_DIAGNOSTIC_FILE, receipt);
}

function closedResetDiagnostic(ready) {
  try {
    const raw = readStagedFile(join(root(), RESET_DIAGNOSTIC_FILE), RESET_DIAGNOSTIC_CAP);
    return projectResetDiagnostic(raw, resetIdentity(), ready);
  } catch {
    return null;
  }
}

function resetAndVerify() {
  runResetSteps({
    checkSourceAndStart() {
      source();
      need(realpathSync(root()) === resolve(root()), "STAGED_ROOT_NOT_PHYSICAL");
      need(read("start.json").status === "PASS", "OWNED_START_NOT_SETTLED");
    },
    ownedDatabase,
    stagedSchema,
    claim: before => write("reset-once.json", before),
    reset: () => command("supabase", ["--workdir", ".", "db", "reset"], { cwd: root(), limit: 600_000, cap: 262_144, isolated: true }),
    checkOwner: before => postResetOwner(before),
    verifyReadiness: () => exactOutput(process.execPath, ["scripts/verify/check-local-supabase-reset.mjs"], { cwd: app(), limit: 120_000, cap: 8192, isolated: true }),
    ready: before => write("ready.json", { ...before, ledgerSeedReady: true }),
  }, recordResetDiagnostic);
}

export function proofPassed(result, databaseConserved) {
  return databaseConserved === true && result.status === 0 && !result.error && result.signal === null
    && result.stdout?.toString("utf8") === VERIFIED + "\n" && result.stderr?.length === 0;
}

function observe() {
  prepared();
  source();
  const ready = read("ready.json");
  need(ready.ledgerSeedReady === true, "FULL_SCHEMA_SEED_REQUIRED");
  sameDatabase(ready, ownedDatabase());
  const sql = readFileSync(join(tooling(), LEAF));
  need(digest(sql) === PROOF, "EXACT_SQL_PAYLOAD");
  write("observe-once.json", { head: env.GITHUB_SHA, proof: PROOF });
  let passed = false;
  try {
    const result = command("docker", ["exec", "-i", "--user", "postgres", ready.id,
      "/usr/bin/env", "-i", "PATH=/usr/lib/postgresql/17/bin:/usr/bin:/bin", "LC_ALL=C", "PGCONNECT_TIMEOUT=3",
      "psql", "-X", "-w", "-qAt", "-h", "/var/run/postgresql", "-U", "postgres", "-d", "postgres",
      "-v", "recovery_owned_isolated=on", "-f", "-"], { input: sql, limit: 120_000, cap: 32_768, isolated: true });
    sameDatabase(ready, ownedDatabase());
    passed = proofPassed(result, true);
  } finally {
    write("observe.json", { status: passed ? "PASS" : "FAIL" });
  }
  need(passed, "SQL_PROOF_NOT_QUALIFIED");
}

function fixedStatus(name) {
  if (!existsSync(join(root(), name + ".json"))) return "UNREACHED";
  const status = read(name + ".json").status;
  need(["PASS", "FAIL", "NOT_STARTED"].includes(status), "CLOSED_STATUS_REFUSED");
  return status;
}

function stage() {
  prepared();
  const start = fixedStatus("start"), stop = fixedStatus("stop"), proof = fixedStatus("observe");
  const ready = existsSync(join(root(), "ready.json")) && read("ready.json").ledgerSeedReady === true;
  const passed = start === "PASS" && stop === "PASS" && proof === "PASS" && ready;
  write("closed.json", { kind: "ERA_RECOVERY_24H_POSTGRES_CLOSED", status: passed ? "PASS" : "FAIL",
    head: env.GITHUB_SHA, source: APP, run: env.GITHUB_RUN_ID, attempt: 1, start, stop, proof, ledgerSeedReady: ready,
    exactProof: PROOF, fixedClockCases: proof === "PASS" ? 23 : null, realClockCases: proof === "PASS" ? 19 : null,
    rollbackObserved: proof === "PASS", physicalShutdown: "UNKNOWN", browserMailOrReleaseCredit: false, rawRetention: false,
    resetDiagnostic: closedResetDiagnostic(ready) });
}

async function main(mode) {
  admission();
  switch (mode) {
    case "prepare": prepare(); break;
    case "start": await substrate("start"); break;
    case "reset": resetAndVerify(); break;
    case "observe": observe(); break;
    case "stop": await substrate("stop"); break;
    case "stage": stage(); break;
    default: throw new Error("MODE_REFUSED");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv[2]).catch(() => { console.error("ERA_RECOVERY_SQL_STEP_REFUSED"); process.exitCode = 1; });
}
