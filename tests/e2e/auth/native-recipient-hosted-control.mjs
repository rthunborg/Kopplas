import { execFileSync, spawn } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { chmodSync, closeSync, constants, cpSync, existsSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertHosted, runtimeRoot, ORIGIN, REF } from "./native-recipient-runtime-metadata.mjs";
import { appLocations, exactAppBinding, bindToolingDependencies, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
export { assertHosted, runtimeRoot, ORIGIN, REF };
export const BASE = "c639aebd19f770fef30344aeb354a03607edb9eb";
export const PROJECT = "era_native_recipient_20261204";
export const MAIL_IMAGE = "axllent/mailpit:v1.22.2@sha256:a7184b09650aa5e6e8c549f127373711dc121b070c0690e61593c87f8288221f";
export const RECIPIENT = "era-seven-day-capture-20261204@example.test";
export const sha = b => createHash("sha256").update(b).digest("hex");
const save = (f, value) => {
  const fd = openSync(f, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
  try { writeFileSync(fd, typeof value === "string" ? value : JSON.stringify(value)); fsyncSync(fd); } finally { closeSync(fd); }
};
const cmd = (name, args, timeout = 60_000, env = process.env) => execFileSync(name, args, { timeout, maxBuffer: 1024 * 1024, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env });
const owner = () => `${process.env.GITHUB_RUN_ID}:1:recipient`;
export function deriveProfile(raw) {
  const replace = (before, after) => { if (raw.split(before).length !== 2) throw new Error("PROFILE_SOURCE_SEAM_CHANGED"); raw = raw.replace(before, after); };
  replace('project_id = "kopplas"', `project_id = "${PROJECT}"`);
  replace('site_url = "http://127.0.0.1:3000/"', `site_url = "${ORIGIN}/"`);
  replace('additional_redirect_urls = ["http://127.0.0.1:3000/auth/invite/confirm", "http://127.0.0.1:3100/auth/invite/confirm"]', `additional_redirect_urls = ["${ORIGIN}/auth/invite/confirm", "${ORIGIN}/invite/accept"]`);
  replace('[local_smtp]\nenabled = true', '[local_smtp]\nenabled = false');
  replace('email_sent = 2', 'email_sent = 12');
  // Match the exact email section, never the SMS/recovery/session policies.
  const start = raw.indexOf('[auth.email]\n'), end = raw.indexOf('[auth.email.template.invite]');
  if (start < 0 || end < start) throw new Error("EMAIL_PROFILE_SECTION_REQUIRED");
  let block = raw.slice(start, end);
  for (const [before, after] of [['enable_confirmations = false', 'enable_confirmations = true'], ['max_frequency = "1s"', 'max_frequency = "60s"'], ['otp_length = 6', 'otp_length = 8']]) {
    if (block.split(before).length !== 2) throw new Error("EMAIL_SOURCE_SEAM_CHANGED"); block = block.replace(before, after);
  }
  block = block.replace('# [auth.email.smtp]\n# enabled = true\n# host = "smtp.sendgrid.net"\n# port = 587\n# user = "apikey"\n# pass = "env(SENDGRID_API_KEY)"\n# admin_email = "admin@email.com"\n# sender_name = "Admin"', '[auth.email.smtp]\nenabled = true\nhost = "era-native-mailpit"\nport = 1025\nuser = "fixture-no-auth-user"\npass = "fixture-no-auth-password"\nadmin_email = "noreply@example.test"\nsender_name = "SYNTHETIC Era capture"');
  if (!block.includes('host = "era-native-mailpit"') || !block.includes('otp_expiry = 3600')) throw new Error("SMTP_FIXED_PROFILE_REQUIRED");
  return raw.slice(0, start) + block + raw.slice(end);
}
async function localEnv() {
  const t = await import(pathToFileURL(join(process.cwd(), "tests/support/test-env.ts")).href);
  if (t.LOCAL_SUPABASE_URL !== "http://127.0.0.1:54321" || t.LOCAL_SUPABASE_DB_URL !== "postgresql://postgres:postgres@127.0.0.1:54322/postgres") throw new Error("EXACT_LOCAL_DATABASE_REQUIRED");
  for (const [token, role] of [[t.LOCAL_SUPABASE_ANON_KEY, "anon"], [t.LOCAL_SUPABASE_SERVICE_ROLE_KEY, "service_role"]]) {
    const body = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    if (body.iss !== "supabase-demo" || body.role !== role) throw new Error("LOCAL_TEST_KEYS_ONLY");
  }
  return { ...process.env, NEXT_PUBLIC_APP_URL: ORIGIN, NEXT_PUBLIC_SUPABASE_URL: t.LOCAL_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: t.LOCAL_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: t.LOCAL_SUPABASE_SERVICE_ROLE_KEY,
    TENANT_PROVISIONING_ATTESTATION_KEY_ID: t.LOCAL_TEST_PROVISIONING_ATTESTATION_KEY_ID, TENANT_PROVISIONING_ATTESTATION_HMAC_SECRET: t.LOCAL_TEST_PROVISIONING_ATTESTATION_SECRET,
    TENANT_PROVISIONING_ENABLED: "true", SUPABASE_TEST_REQUIRED: "1", INVITATION_SEVEN_DAY_TEMPLATES_READY: "true", E2E_JOB_EVENTS_FETCH_FAULT_STARTUP: "false" };
}
function prepare() {
  const source = requireSingleDependencyGraph(); const { tooling } = appLocations();
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  if (event.created !== true || event.deleted !== false || event.forced !== false || event.after !== process.env.GITHUB_SHA) throw new Error("FIRST_CREATE_PUSH_ONLY");
  if (cmd("git", ["-C", tooling, "rev-parse", "HEAD"]).trim() !== process.env.GITHUB_SHA) throw new Error("CHECKOUT_HEAD_REQUIRED");
  if (cmd("git", ["-C", tooling, "rev-list", "--parents", "-n", "1", "HEAD"]).trim() !== process.env.GITHUB_SHA + " " + BASE) throw new Error("EXACT_SINGLE_CARRIER_PARENT_REQUIRED");
  const expectedCarrierChanges = "M\t.github/workflows/era-native-recipient-https.yml\nM\ttests/e2e/auth/fixed-three-redirect-probes.mjs\nM\ttests/e2e/auth/native-recipient-exact-app.mjs\nM\ttests/e2e/auth/native-recipient-hosted-control.mjs\nM\ttests/e2e/auth/native-recipient-runtime-metadata.mjs";
  if (cmd("git", ["-C", tooling, "diff-tree", "--no-commit-id", "--name-status", "--no-renames", "-r", "HEAD"]).trim() !== expectedCarrierChanges) throw new Error("EXACT_FIVE_PATH_CARRIER_CHANGES_REQUIRED");
  cmd("git", ["-C", tooling, "diff", "--exit-code", BASE, "HEAD", "--", "src", "supabase/migrations", "supabase/seed.sql", "supabase/templates", "supabase/config.toml", "supabase/cli-profile.yaml", "pnpm-lock.yaml", "package.json", ".github/workflows/ci.yml", "scripts/ci/browser-runtime.mjs"]);
  const cliProfile = readFileSync("supabase/cli-profile.yaml");
  const cliProfileLFSHA256 = sha(Buffer.from(cliProfile.toString("utf8").replaceAll("\r\n", "\n")));
  if (cliProfileLFSHA256 !== "b43a69a656cf2661c5b6c5094b3ae68c09656d5bcbd9d27130fbd9d891cf0f36") throw new Error("EXACT_TRACKED_CLI_PROFILE_REQUIRED");
  const root = runtimeRoot(); mkdirSync(root, { mode: 0o700 });
  save(join(root, "prepare-intent.json"), { owner: owner(), head: process.env.GITHUB_SHA, event: "created_exact_branch_push", base: BASE, source });
  mkdirSync(join(root, "supabase"));
  for (const item of ["migrations", "seed.sql", "templates", "cli-profile.yaml"]) cpSync(join("supabase", item), join(root, "supabase", item), { recursive: true, errorOnExist: true, force: false });
  if (!readFileSync(join(root, "supabase", "cli-profile.yaml")).equals(cliProfile)) throw new Error("CLI_PROFILE_COPY_IDENTITY_REFUSED");
  const original = readFileSync("supabase/config.toml", "utf8").replaceAll("\r\n", "\n");
  save(join(root, "supabase/config.toml"), deriveProfile(original));
  save(join(root, "profile-provenance.json"), { owner: owner(), head: process.env.GITHUB_SHA, originalSHA256: sha(Buffer.from(original)), profileSHA256: sha(readFileSync(join(root, "supabase/config.toml"))), origin: ORIGIN, OTP: 8, OTPSeconds: 3600, minimumSendSeconds: 60, emailCeiling: 12, templatesCopiedUnchanged: true, cliProfileLFSHA256, cliProfileCopiedUnchanged: true, productionOrHostedKeys: false });
}
function certificate() {
  const root = runtimeRoot(), cert = new X509Certificate(readFileSync(join(root, "loopback.cer")));
  if (cert.ca || cert.checkIP("127.0.0.1") !== "127.0.0.1" || cert.subjectAltName !== "IP Address:127.0.0.1" || Date.parse(cert.validTo) - Date.now() > 46 * 60_000 || Date.parse(cert.validTo) < Date.now() + 15 * 60_000) throw new Error("LOOPBACK_CERTIFICATE_IDENTITY_REQUIRED");
  if ((statSync(join(root, "loopback.pfx")).mode & 0o077) !== 0) throw new Error("PRIVATE_PFX_MODE_REQUIRED");
  save(join(root, "certificate.json"), { spki: createHash("sha256").update(cert.publicKey.export({ type: "spki", format: "der" })).digest("base64"), certSHA256: sha(cert.raw), origin: ORIGIN, validTo: cert.validTo, nonCA: true, serverOnly: true });
}
function startMailpit() {
  const network = `supabase_network_${PROJECT}`;
  const inspected = JSON.parse(cmd("docker", ["network", "inspect", network]));
  if (inspected.length !== 1 || inspected[0].Name !== network || !/^[a-f0-9]{64}$/.test(inspected[0].Id)) throw new Error("CLI_PROJECT_NETWORK_REQUIRED");
  cmd("docker", ["pull", MAIL_IMAGE], 240_000);
  const id = cmd("docker", ["create", "--network", inspected[0].Id, "--network-alias", "era-native-mailpit", "--label", `kopplas.era-native-owner=${owner()}`, "--read-only", "--tmpfs", "/data:rw,mode=0700", "--log-driver", "none", "--publish", "127.0.0.1:54324:8025", "--env", "MP_DATABASE=/data/mailpit.db", "--env", "MP_MAX_MESSAGES=0", "--env", "MP_SMTP_ALLOWED_RECIPIENTS=^era-seven-day-capture-20261204@example[.]test$", "--env", "MP_SMTP_MAX_RECIPIENTS=1", "--env", "MP_SMTP_DISABLE_RDNS=true", "--env", "MP_SMTP_RELAY_ALL=false", MAIL_IMAGE]).trim();
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error("MAILPIT_CREATED_ID_REQUIRED");
  save(join(runtimeRoot(), "mailpit-owned.json"), { owner: owner(), id, image: MAIL_IMAGE, networkId: inspected[0].Id });
  cmd("docker", ["start", id]);
}
async function ready() {
  const auth = JSON.parse(cmd("docker", ["inspect", `supabase_auth_${PROJECT}`]));
  if (auth.length !== 1 || !auth[0].State.Running) throw new Error("AUTH_CONTAINER_REQUIRED");
  const env = Object.fromEntries(auth[0].Config.Env.map(v => { const i = v.indexOf("="); return [v.slice(0, i), v.slice(i + 1)]; }));
  for (const [k, v] of Object.entries({ GOTRUE_SITE_URL: ORIGIN + "/", GOTRUE_MAILER_AUTOCONFIRM: "false", GOTRUE_MAILER_OTP_LENGTH: "8", GOTRUE_MAILER_OTP_EXP: "3600", GOTRUE_SMTP_HOST: "era-native-mailpit", GOTRUE_SMTP_PORT: "1025", GOTRUE_SMTP_USER: "fixture-no-auth-user", GOTRUE_SMTP_PASS: "fixture-no-auth-password", GOTRUE_RATE_LIMIT_EMAIL_SENT: "12" })) if (env[k] !== v) throw new Error("AUTH_EFFECTIVE_PROFILE_REFUSED");
  if (!["60s", "1m0s"].includes(env.GOTRUE_SMTP_MAX_FREQUENCY)) throw new Error("NATIVE_SEND_SPACING_REQUIRED");
  for (const key of ["GOTRUE_MAILER_TEMPLATES_INVITE", "GOTRUE_MAILER_TEMPLATES_MAGIC_LINK", "GOTRUE_MAILER_TEMPLATES_CONFIRMATION"]) if (!env[key]) throw new Error("NATIVE_TEMPLATE_ENDPOINT_REQUIRED");
  const response = await fetch("http://127.0.0.1:54324/api/v1/messages", { signal: AbortSignal.timeout(3_000), redirect: "error" });
  const data = await response.text(); if (!response.ok || data.length > 65_536) throw new Error("MAILPIT_READINESS_REFUSED");
  const inbox = JSON.parse(data); if (inbox.total !== 0 || !Array.isArray(inbox.messages) || inbox.messages.length) throw new Error("EMPTY_PRIVATE_INBOX_REQUIRED");
  save(join(runtimeRoot(), "local-ready.json"), { owner: owner(), head: process.env.GITHUB_SHA, authProfile: true, fullSchemaVerifierRequiredByWorkflow: true, syntheticEmptyCapture: true });
}
/** Fixed run-bound metadata only. Methods never throw or retain error/output values. */
export function createRecipientRunStages(input) {
  const phases = ["RUN_ENTRY", "LOCAL_ENV", "BUILD", "LIST", "NATIVE", "NATIVE_REPORT", "COMPLETE"];
  const points = ["NONE", "ENTRY_CHECK", "LOCAL_ENV", "BUILD_COMMAND", "LIST_COMMAND", "LIST_PARSE", "LIST_SHAPE", "LIST_GUARD", "NATIVE_WAIT_OR_SPAWN", "NATIVE_GUARD", "REPORT_READ", "REPORT_PARSE", "REPORT_GUARD", "COMPLETE"];
  const codes = ["ENOENT", "EACCES", "EPERM", "ETIMEDOUT", "ENOBUFS"];
  const signals = ["SIGTERM", "SIGKILL", "SIGINT", "SIGABRT"];
  const own = (value, key) => { try { return Object.getOwnPropertyDescriptor(value, key)?.value; } catch { return undefined; } };
  const integer = value => Number.isInteger(value) && value >= 0 && value <= 255;
  let valid = false, source = null;
  try {
    valid = input !== null && typeof input === "object" && Object.keys(input).length === 7
      && /^[a-f0-9]{40}$/.test(input.head) && input.base === BASE && input.ref === REF
      && /^[1-9][0-9]{0,19}$/.test(input.runId) && input.attempt === 1 && input.job === "recipient"
      && input.owner === `${input.runId}:1:recipient`;
    if (valid) source = Object.freeze({ head: input.head, base: BASE, ref: REF, runId: input.runId, attempt: 1, job: "recipient", owner: input.owner });
  } catch { valid = false; }
  const rows = phases.map(phase => ({ phase, state: "UNREACHED", point: "NONE", childEvent: "UNAVAILABLE", nativeExit: "UNKNOWN", signal: "UNKNOWN", exceptionCode: "UNKNOWN" }));
  let current = -1, firstFailure = "NONE", reason = "NONE", unknown = false, frozen;
  const safe = work => { if (!frozen) { try { work(); } catch { unknown = true; } } };
  const at = phase => { if (current < 0 || phases[current] !== phase || rows[current].state !== "ENTERED") { unknown = true; return null; } return rows[current]; };
  return {
    enter(phase, point) { safe(() => {
      const index = phases.indexOf(phase);
      if (index !== current + 1 || !points.includes(point) || current >= 0 && rows[current].state !== "PASSED") { unknown = true; return; }
      current = index; rows[current].state = "ENTERED"; rows[current].point = point;
    }); },
    point(phase, point) { safe(() => { const row = at(phase); if (!row || !points.includes(point)) { unknown = true; return; } row.point = point; }); },
    syncZero(phase) { safe(() => { const row = at(phase); if (row) { row.nativeExit = 0; row.childEvent = "SYNC_RETURN"; row.signal = "NONE"; } }); },
    exit(code) { safe(() => { const row = at("NATIVE"); if (row) { row.childEvent = "EXIT_OBSERVED"; row.nativeExit = code === null ? null : integer(code) ? code : "UNKNOWN"; } }); },
    pass(phase) { safe(() => { const row = at(phase); if (row) row.state = "PASSED"; }); },
    fail(error) { safe(() => {
      if (firstFailure !== "NONE") return;
      if (current < 0) { unknown = true; firstFailure = "UNKNOWN"; reason = "THROWN_UNCLASSIFIED"; return; }
      const row = rows[current], code = own(error, "code"), status = own(error, "status"), signal = own(error, "signal");
      row.state = "FAILED"; firstFailure = row.phase;
      row.exceptionCode = codes.includes(code) ? code : "UNKNOWN";
      if (["BUILD_COMMAND", "LIST_COMMAND"].includes(row.point)) {
        row.childEvent = "SYNC_EXCEPTION";
        row.nativeExit = status === null ? null : integer(status) ? status : "UNKNOWN";
        row.signal = signal === null ? "NONE" : signals.includes(signal) ? signal : "UNKNOWN";
      }
      reason = row.point === "LIST_PARSE" ? "LIST_JSON_INVALID"
        : row.point === "LIST_SHAPE" ? "LIST_SCHEMA_UNSUPPORTED"
        : row.point === "LIST_GUARD" ? "LIST_SELECTION_REFUSED"
        : row.point === "NATIVE_GUARD" ? "NATIVE_EXIT_REFUSED"
        : row.point === "REPORT_READ" ? code === "ENOENT" ? "REPORT_MISSING" : "REPORT_READ_REFUSED"
        : row.point === "REPORT_PARSE" ? "REPORT_JSON_INVALID"
        : row.point === "REPORT_GUARD" ? "REPORT_VERDICT_REFUSED_OR_UNSUPPORTED"
        : "THROWN_UNCLASSIFIED";
    }); },
    snapshot() {
      if (frozen) return frozen;
      try {
        if (!valid) return null;
        const complete = !unknown && firstFailure === "NONE" && rows.every(row => row.state === "PASSED");
        frozen = Object.freeze({ schemaVersion: 1, kind: "ERA_RECIPIENT_RUN_STAGE_CLOSED", source,
          diagnosticAvailable: !unknown, outcome: complete ? "CONTROLLER_COMPLETED" : firstFailure !== "NONE" ? "CONTROLLER_FAILED" : "UNKNOWN",
          firstFailure: unknown ? "UNKNOWN" : firstFailure, reason: unknown ? "THROWN_UNCLASSIFIED" : reason,
          phases: Object.freeze(rows.map(row => Object.freeze({ ...row }))), nativeTestEntry: "UNKNOWN", physicalCleanup: "UNKNOWN",
          rawOutputOrReportRetained: false, acceptance: 0 });
        if (Buffer.byteLength(JSON.stringify(frozen), "utf8") > 4096) { frozen = undefined; return null; }
        return frozen;
      } catch { return null; }
    },
  };
}

async function run() {
  const source = requireSingleDependencyGraph(), { app, tooling } = appLocations();
  const prepared = JSON.parse(readFileSync(join(runtimeRoot(), "prepare-intent.json"), "utf8"));
  if (JSON.stringify(prepared.source) !== JSON.stringify(source)) throw new Error("EXACT_APP_PREPARE_INTENT_REQUIRED");
  const root = runtimeRoot();
  const stages = createRecipientRunStages({ head: process.env.GITHUB_SHA, base: BASE, ref: REF,
    runId: process.env.GITHUB_RUN_ID, attempt: 1, job: "recipient", owner: owner() });
  let intentOwned = false;
  try {
    stages.enter("RUN_ENTRY", "ENTRY_CHECK");
    if (!existsSync(join(root, "local-ready.json"))) throw new Error("LOCAL_READY_REQUIRED");
    save(join(root, "run-intent.json"), { owner: owner(), head: process.env.GITHUB_SHA, selectedCases: 2, once: true, source });
    intentOwned = true;
    stages.pass("RUN_ENTRY");
    stages.enter("LOCAL_ENV", "LOCAL_ENV");
    const env = await localEnv();
    stages.pass("LOCAL_ENV");
    stages.enter("BUILD", "BUILD_COMMAND");
    cmd(process.execPath, ["node_modules/next/dist/bin/next", "build"], 300_000, env);
    stages.syncZero("BUILD"); stages.pass("BUILD");
    const cli = join(app, "node_modules/@playwright/test/cli.js"), config = join(tooling, "tests/e2e/auth/playwright.native-recipient-https.config.ts");
    stages.enter("LIST", "LIST_COMMAND");
    const listingText = cmd(process.execPath, [cli, "test", "--config", config, "--list", "--reporter=json"], 30_000, env);
    stages.syncZero("LIST"); stages.point("LIST", "LIST_PARSE");
    const listing = JSON.parse(listingText);
    stages.point("LIST", "LIST_SHAPE");
    const names = []; const visit = suites => { for (const suite of suites ?? []) { for (const spec of suite.specs ?? []) names.push(spec.title); visit(suite.suites); } }; visit(listing.suites);
    stages.point("LIST", "LIST_GUARD");
    if (listing.errors?.length || names.length !== 2 || !names.includes("[P0] renewed-current: native short code, guarded deadline and intended first-admin outcome") || !names.includes("[P0] legacy-expired: native short code, guarded deadline and intended first-admin outcome")) throw new Error("EXACT_TWO_TEST_COLLECTION_REQUIRED");
    stages.pass("LIST");
    stages.enter("NATIVE", "NATIVE_WAIT_OR_SPAWN");
    const child = spawn(process.execPath, [cli, "test", "--config", config], { cwd: app, env, stdio: "ignore" });
    let closeObserved = false, closeSignal = null;
    const closed = new Promise((done, reject) => { child.once("error", reject); child.once("close", (code, signal) => { closeObserved = true; closeSignal = signal; done(code); }); });
    let deadline = false, forced = false;
    const timer = setTimeout(() => { deadline = true; child.kill("SIGTERM"); }, 720_000);
    const force = setTimeout(() => { forced = true; child.kill("SIGKILL"); }, 735_000);
    let code; try { code = await closed; } finally { clearTimeout(timer); clearTimeout(force); }
    const after = exactAppBinding();
    save(join(root, "native-recipient-runtime.json"), { schemaVersion: 1, kind: "ERA_RECIPIENT_EXACT_APP_CHILD_RUNTIME", source, nativeExit: Number.isInteger(code) ? code : null, nativeCloseObserved: closeObserved, signal: closeSignal === null ? null : "PRESENT", appUnchanged: JSON.stringify(after) === JSON.stringify(source), deadline, forced, groupSettlement: "UNKNOWN_NOT_INFERRED_FROM_CHILD_CLOSE", workflowStops: "EXTERNAL_PROVIDER_READBACK_REQUIRED", rawOutputRetained: false, acceptance: false });
    if (!closeObserved || closeSignal !== null || deadline || forced || JSON.stringify(after) !== JSON.stringify(source)) throw new Error("NATIVE_RECIPIENT_CLOSE_OR_APP_BINDING_FAILED");
    stages.exit(code); stages.point("NATIVE", "NATIVE_GUARD");
    if (code !== 0) throw new Error("NATIVE_RECIPIENT_ATTEMPT_FAILED");
    stages.pass("NATIVE");
    stages.enter("NATIVE_REPORT", "REPORT_READ");
    const outputText = readFileSync(join(root, "native-recipient-result.json"), "utf8");
    stages.point("NATIVE_REPORT", "REPORT_PARSE");
    const output = JSON.parse(outputText);
    stages.point("NATIVE_REPORT", "REPORT_GUARD");
    if (output.status !== "passed" || !output.producerValid || output.originalPNGs !== 8 || output.selectedCases.length !== 2 || JSON.stringify(output.source) !== JSON.stringify(source)) throw new Error("NATIVE_RECIPIENT_RESULT_FAILED");
    stages.pass("NATIVE_REPORT");
    stages.enter("COMPLETE", "COMPLETE"); stages.pass("COMPLETE");
  } catch (error) {
    stages.fail(error);
    throw error; // Preserve the exact original failure object and native verdict.
  } finally {
    // No original intent ownership means no current record; never adopt old state.
    if (intentOwned) {
      const record = stages.snapshot();
      if (record) { try { save(join(root, "recipient-run-stage-diagnostic.json"), record); } catch { /* Missing diagnostic stays unavailable; never replace original error. */ } }
    }
  }
}
function stop() {
  const f = join(runtimeRoot(), "mailpit-owned.json"); if (!existsSync(f)) return;
  const own = JSON.parse(readFileSync(f, "utf8")), actual = JSON.parse(cmd("docker", ["inspect", own.id]))[0];
  if (own.owner !== owner() || actual.Id !== own.id || actual.Config.Image !== MAIL_IMAGE || actual.Config.Labels["kopplas.era-native-owner"] !== owner()) throw new Error("MAILPIT_STOP_OWNER_REFUSED");
  cmd("docker", ["stop", "--time", "10", own.id]);
}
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
      child = spawn("supabase", args, { cwd: runtimeRoot(), env: process.env, shell: false, stdio: ["ignore", "pipe", "pipe"] });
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
  const root = runtimeRoot(), intent = JSON.parse(readFileSync(join(root, "prepare-intent.json"), "utf8"));
  if (intent.owner !== owner() || intent.head !== process.env.GITHUB_SHA || intent.base !== BASE) throw new Error("SUBSTRATE_SOURCE_INTENT_REQUIRED");
  const provenance = JSON.parse(readFileSync(join(root, "profile-provenance.json"), "utf8"));
  if (provenance.owner !== owner() || provenance.head !== process.env.GITHUB_SHA || provenance.profileSHA256 !== sha(readFileSync(join(root, "supabase/config.toml"))) || sha(Buffer.from(readFileSync(join(root, "supabase/cli-profile.yaml"), "utf8").replaceAll("\r\n", "\n"))) !== "b43a69a656cf2661c5b6c5094b3ae68c09656d5bcbd9d27130fbd9d891cf0f36") throw new Error("SUBSTRATE_PREPARED_PROFILE_REQUIRED");
  const source = { head: process.env.GITHUB_SHA, base: BASE, ref: REF, runId: process.env.GITHUB_RUN_ID, attempt: 1, job: "recipient", owner: owner() };
  save(join(root, `substrate-${operation}-intent.json`), { source, operation, oneNativeInvocation: true });
  const observed = await captureSubstrate(operation);
  save(join(root, `substrate-${operation}-diagnostic.json`), { schemaVersion: 1, kind: "ERA_SUBSTRATE_NATIVE_CLOSED_DIAGNOSTIC", source, operation, expectedCLI: "2.115.0_ACTION_PIN_ACTUAL_VERSION_NOT_SELF_MEASURED", cwd: "EXACT_PREPARED_PROFILE_ROOT", observationOrigin: "FIXED_NODE_SUPERVISOR_AND_NATIVE_CHILD_STREAMS", ...observed, textualTagsAreCause: false, AuthOrBrowserOrReleaseCredit: false });
  if (observed.decision !== "NATIVE_ZERO_COMPLETE_NO_FAILURE_SIGNATURE") throw new Error("SUBSTRATE_NATIVE_REFUSED_OR_UNCERTAIN");
}


const fixedKeys = (value, names) => value !== null && Object.getPrototypeOf(value) === Object.prototype
  && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const fixedInt = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const fixedDiscriminator = value => {
  if (!fixedKeys(value, ["schemaVersion", "firstPrimary", "firstTracked", "firstCleanup"]) || value.schemaVersion !== 1) return false;
  const sites = ["LISTENER_CALLBACK", "LISTENER_SINK", "LISTENER_PROVIDER", "NEW_CONTEXT", "ROUTE_WEBSOCKET", "ROUTE_REGISTER", "NEW_PAGE", "PAGE_BLANK_CHECK", "NEW_CDP", "FRAME_TREE", "FRAME_ID_CHECK", "NETWORK_ENABLE", "FETCH_ENABLE", "ALLOW_CHECK", "DENY_CHECK", "POPUP_EVALUATE", "POPUP_WAIT", "POPUP_CHECK", "SUBFRAME_EVALUATE", "SUBFRAME_WAIT", "SUBFRAME_CHECK", "BODY_CHECK_REGISTER", "CONTEXT_CLOSE", "CONTEXT_CLOSED_CHECK", "SESSION_CLOSE_WAIT", "PENDING_DRAIN", "PENDING_EMPTY_CHECK", "GLOBAL_CONTEXT_CLOSE", "LISTENER_CLOSE", "FINAL_CHECKS", "FINAL_ARRIVALS", "ROUTE_FRAME", "ROUTE_ABORT_CAP", "ROUTE_CONTINUE", "ROUTE_ABORT_DENIED", "FETCH_PAUSE_GUARD", "FETCH_CONTINUE_INITIAL", "FETCH_REDIRECT_JOIN", "FETCH_CONTINUE_ALLOWED", "FETCH_FAIL_REDIRECT", "FETCH_FAIL_DENIED", "FETCH_FAIL_OTHER", "COMPLETE_CHECK"];
  const phases = { firstPrimary: ["SETUP", "NAVIGATION", "POPUP", "SUBFRAME", "FINAL_CHECK"], firstTracked: ["ROUTE", "FETCH"], firstCleanup: ["CLEANUP"] };
  for (const slot of ["firstPrimary", "firstTracked", "firstCleanup"]) {
    const row = value[slot];
    if (row === null) continue;
    if (!fixedKeys(row, slot === "firstTracked" ? ["stage", "phase", "site", "duringCleanup"] : ["stage", "phase", "site"])
      || !["LISTENERS", "ALLOW", "LOCAL_DENY", "SINK_DENY", "COMPLETE"].includes(row.stage)
      || !phases[slot].includes(row.phase) || !sites.includes(row.site)
      || slot === "firstTracked" && typeof row.duringCleanup !== "boolean") return false;
  }
  return true;
};
/** Pure closed projection of this one fixed native child; no error strings or raw fallback. */
export function projectFixedProbeChild(child, source) {
  const native = { exit: fixedInt(child.status, 255) ? child.status : null,
    signal: child.signal === null ? null : ["SIGTERM", "SIGKILL"].includes(child.signal) ? child.signal : "OTHER",
    error: !child.error ? "NONE" : ["ETIMEDOUT", "ENOBUFS", "ENOENT", "EACCES"].includes(child.error.code) ? child.error.code : "OTHER",
    stdoutBytes: Buffer.isBuffer(child.stdout) ? Math.min(child.stdout.length, 4097) : null,
    closeKnown: child.closeKnown === true, stdoutClosed: child.stdoutClosed === true,
    deadline: child.deadline === true, forced: child.forced === true, overflow: child.overflow === true };
  let record = null, shape = false;
  try {
    const raw = child.stdout;
    if (!Buffer.isBuffer(raw) || raw.length < 1 || raw.length > 4096) throw Error();
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    if (!Buffer.from(JSON.stringify(value) + "\n").equals(raw)
      || !fixedKeys(value, ["kind", "status", "stage", "sourceDigest", "probe", "clientDisconnected", "browserServiceStop", "acceptance"])
      || value.kind !== "ERA_FIXED_REDIRECT_PROBE_BRIDGE_V1" || !["OBSERVED", "UNAVAILABLE"].includes(value.status)
      || !["INACTIVE", "SOURCE", "CONNECT", "PROBE", "DISCONNECT", "COMPLETE"].includes(value.stage)
      || !(value.sourceDigest === null || value.sourceDigest === sha(Buffer.from(JSON.stringify(source))))
      || typeof value.clientDisconnected !== "boolean" || value.browserServiceStop !== "EXISTING_EXTERNAL_CONTROLLER"
      || value.acceptance !== 0) throw Error();
    const item = value.probe;
    if (item !== null) {
      if (!fixedKeys(item, ["kind", "status", "stage", "fault", "scenarios", "positiveProviderToCallback", "samePortPathDenied", "outsideOriginDenied", "popupAndSubframeInitialDenied", "localDeniedArrivals", "externalSinkArrivals", "contextsClosed", "listenersClosed", "originalProviderRedirects", "sourceRuntimeBinding", "applicationAcceptance", "discriminator"])
        || item.kind !== "ERA_FIXED_THREE_REDIRECT_PROBES_V3" || !["OBSERVED", "UNAVAILABLE"].includes(item.status)
        || !["LISTENERS", "ALLOW", "LOCAL_DENY", "SINK_DENY", "COMPLETE"].includes(item.stage)
        || !["NONE", "DEADLINE", "EVENT_CAP", "FRAME_IDENTITY_UNAVAILABLE", "REDIRECT_LINK_UNAVAILABLE", "GUARD_EVIDENCE_UNAVAILABLE", "GUARD_OPERATION_UNAVAILABLE", "SETTLEMENT_UNAVAILABLE"].includes(item.fault)
        || !fixedInt(item.scenarios, 3) || !fixedInt(item.localDeniedArrivals, 96) || !fixedInt(item.externalSinkArrivals, 96)
        || !["positiveProviderToCallback", "samePortPathDenied", "outsideOriginDenied", "popupAndSubframeInitialDenied", "contextsClosed", "listenersClosed", "originalProviderRedirects"].every(key => typeof item[key] === "boolean")
        || !fixedDiscriminator(item.discriminator)
        || item.sourceRuntimeBinding !== "EXISTING_CONTROLLER_REQUIRED" || item.applicationAcceptance !== 0) throw Error();
      if (item.status === "OBSERVED" && (item.stage !== "COMPLETE" || item.fault !== "NONE" || item.scenarios !== 3
        || item.localDeniedArrivals !== 0 || item.externalSinkArrivals !== 0
        || !["positiveProviderToCallback", "samePortPathDenied", "outsideOriginDenied", "popupAndSubframeInitialDenied", "contextsClosed", "listenersClosed", "originalProviderRedirects"].every(key => item[key] === true)
        || !["firstPrimary", "firstTracked", "firstCleanup"].every(key => item.discriminator[key] === null))) throw Error();
    }
    if (value.status === "OBSERVED" && (value.stage !== "COMPLETE" || value.sourceDigest !== sha(Buffer.from(JSON.stringify(source)))
      || value.clientDisconnected !== true || item?.status !== "OBSERVED")) throw Error();
    record = value; shape = true;
  } catch { /* Invalid raw bytes are never retained. */ }
  return { native, shape, record, passed: native.exit === 0 && native.signal === null && native.error === "NONE"
    && native.closeKnown && native.stdoutClosed && !native.deadline && !native.forced && !native.overflow
    && shape && record.status === "OBSERVED" };
}
/** One fixed direct child; bounded TERM/KILL and final close/pipe refusal. */
async function captureFixedProbe(entry, app) {
  const buffers = [], timers = [];
  let child = null, bytes = 0, status = null, signal = null, error = null;
  let closeKnown = false, stdoutClosed = false, deadline = false, forced = false, overflow = false;
  let resolveDone;
  const done = new Promise(resolve => { resolveDone = resolve; });
  const maybeDone = () => { if (closeKnown && stdoutClosed) resolveDone(); };
  const safeKill = signal => { if (child?.pid && !closeKnown) { try { child.kill(signal); } catch { error = { code: "OTHER" }; } } };
  const force = () => { if (child?.pid && !closeKnown) { forced = true; safeKill("SIGKILL"); } };
  let termRequested = false;
  const terminate = () => { deadline = true; safeKill("SIGTERM"); if (!termRequested) { termRequested = true; timers.push(setTimeout(force, 2000)); } };
  try {
    child = spawn(process.execPath, [entry], { cwd: app, env: process.env, stdio: ["ignore", "pipe", "ignore"] });
    child.once("error", value => { error = { code: value?.code }; if (!child.pid) child.stdout?.destroy(); maybeDone(); });
    child.once("close", (code, value) => { status = code; signal = value; closeKnown = true; maybeDone(); });
    child.stdout.on("data", chunk => {
      bytes += chunk.length;
      if (bytes <= 4096) buffers.push(Buffer.from(chunk));
      else { overflow = true; terminate(); }
      chunk.fill(0);
    });
    child.stdout.once("error", () => { error = { code: "OTHER" }; terminate(); child.stdout.destroy(); });
    child.stdout.once("close", () => { stdoutClosed = true; maybeDone(); });
    timers.push(setTimeout(terminate, 21_000));
    timers.push(setTimeout(force, 23_000));
    timers.push(setTimeout(() => { force(); child.stdout.destroy(); child.unref(); resolveDone(); }, 25_000));
    await done;
    return { status, signal, error, closeKnown, stdoutClosed, deadline, forced, overflow,
      stdout: overflow ? Buffer.alloc(4097) : Buffer.concat(buffers) };
  } catch { return { status, signal, error: { code: "OTHER" }, closeKnown, stdoutClosed, deadline, forced, overflow, stdout: Buffer.alloc(0) }; }
  finally {
    for (const timer of timers) clearTimeout(timer);
    for (const buffer of buffers) buffer.fill(0);
    if (child && (!closeKnown || !stdoutClosed)) { safeKill("SIGKILL"); child.stdout?.destroy(); child.unref(); }
  }
}
async function fixedProbe() {
  const source = requireSingleDependencyGraph(), { app, tooling } = appLocations(), root = runtimeRoot();
  const intent = JSON.parse(readFileSync(join(root, "prepare-intent.json"), "utf8"));
  if (intent.owner !== owner() || intent.head !== source.carrierHead || intent.base !== BASE
    || JSON.stringify(intent.source) !== JSON.stringify(source)) throw Error("PROBE_CURRENT_SOURCE_INTENT_REQUIRED");
  const entry = join(tooling, "tests/e2e/auth/native-recipient-fixed-probe-entry.mjs");
  const child = await captureFixedProbe(entry, app);
  try {
    const result = projectFixedProbeChild(child, source);
    const body = { schemaVersion: 1, kind: "ERA_FIXED_FETCH_PROBE_NATIVE_CLOSED", source,
      owner: owner(), ...result, applicationOrAuthAcceptance: 0, browserServiceStop: "SEPARATE_ALWAYS_STEP" };
    const raw = Buffer.from(JSON.stringify(body));
    if (raw.length > 4096) throw Error("PROBE_CLOSED_RECORD_CAP");
    save(join(root, "fetch-probe-closed.json"), raw.toString("utf8"));
    if (!result.passed) process.exitCode = result.native.exit !== null && result.native.exit > 0 ? result.native.exit : 1;
  } finally { if (Buffer.isBuffer(child.stdout)) child.stdout.fill(0); }
}
async function fixedProbeStopReadback() {
  const source = requireSingleDependencyGraph(), root = runtimeRoot();
  let status = "UNAVAILABLE", identityVerified = false, running = null, nativeInspect = null;
  try {
    const receipt = JSON.parse(readFileSync(join(process.env.RUNNER_TEMP, "browser-runtime-recipient.json"), "utf8"));
    if (receipt.owner !== owner() || !/^[a-f0-9]{64}$/.test(receipt.containerId ?? "")) throw Error();
    const actual = JSON.parse(cmd("docker", ["inspect", receipt.containerId], 15_000));
    const { validateFixedContainer } = await import("./native-recipient-fixed-tls-browser.mjs");
    if (!Array.isArray(actual) || actual.length !== 1) throw Error();
    validateFixedContainer(actual[0], owner(), receipt.containerId, join(root, "tls-browser-launch-options.json"));
    nativeInspect = 0; identityVerified = true;
    if (typeof actual[0].State?.Running !== "boolean") throw Error();
    running = actual[0].State.Running; status = running ? "RUNNING" : "NOT_RUNNING";
  } catch { /* No Docker body/env/log or exception text is emitted. */ }
  const record = { schemaVersion: 1, kind: "ERA_FIXED_FETCH_PROBE_STOP_READBACK", source,
    owner: owner(), nativeInspect, identityVerified, running, status, physicalGroupSettlement: "UNKNOWN", acceptance: 0 };
  const raw = Buffer.from(JSON.stringify(record));
  if (raw.length > 4096) throw Error("PROBE_STOP_RECORD_CAP");
  save(join(root, "fetch-probe-stop-closed.json"), raw.toString("utf8"));
  if (status !== "NOT_RUNNING") process.exitCode = 1;
}

/** Exact two-member admission; successful packaging never changes the native probe verdict. */
export function admitFixedProbePair(probeRaw, stopRaw, source, expectedOwner) {
  const read = raw => {
    if (!Buffer.isBuffer(raw) || raw.length < 1 || raw.length > 4096) throw Error("PROBE_PAIR_REFUSED");
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    if (!Buffer.from(JSON.stringify(value)).equals(raw)) throw Error("PROBE_PAIR_REFUSED");
    return value;
  };
  const probe = read(probeRaw), stop = read(stopRaw);
  if (!fixedKeys(probe, ["schemaVersion", "kind", "source", "owner", "native", "shape", "record", "passed", "applicationOrAuthAcceptance", "browserServiceStop"])
    || probe.schemaVersion !== 1 || probe.kind !== "ERA_FIXED_FETCH_PROBE_NATIVE_CLOSED"
    || JSON.stringify(probe.source) !== JSON.stringify(source) || probe.owner !== expectedOwner
    || probe.applicationOrAuthAcceptance !== 0 || probe.browserServiceStop !== "SEPARATE_ALWAYS_STEP"
    || typeof probe.shape !== "boolean" || typeof probe.passed !== "boolean"
    || !fixedKeys(probe.native, ["exit", "signal", "error", "stdoutBytes", "closeKnown", "stdoutClosed", "deadline", "forced", "overflow"])
    || !(probe.native.exit === null || fixedInt(probe.native.exit, 255))
    || ![null, "SIGTERM", "SIGKILL", "OTHER"].includes(probe.native.signal)
    || !["NONE", "ETIMEDOUT", "ENOBUFS", "ENOENT", "EACCES", "OTHER"].includes(probe.native.error)
    || !(probe.native.stdoutBytes === null || fixedInt(probe.native.stdoutBytes, 4097))
    || !["closeKnown", "stdoutClosed", "deadline", "forced", "overflow"].every(key => typeof probe.native[key] === "boolean")) throw Error("PROBE_PAIR_REFUSED");
  if (probe.record === null) {
    if (probe.shape || probe.passed) throw Error("PROBE_PAIR_REFUSED");
  } else {
    const raw = Buffer.from(JSON.stringify(probe.record) + "\n");
    const result = projectFixedProbeChild({ ...probe.native, status: probe.native.exit,
      error: probe.native.error === "NONE" ? undefined : { code: probe.native.error }, stdout: raw }, source);
    if (!result.shape || !probe.shape || result.passed !== probe.passed || probe.native.stdoutBytes !== raw.length) throw Error("PROBE_PAIR_REFUSED");
  }
  if (!fixedKeys(stop, ["schemaVersion", "kind", "source", "owner", "nativeInspect", "identityVerified", "running", "status", "physicalGroupSettlement", "acceptance"])
    || stop.schemaVersion !== 1 || stop.kind !== "ERA_FIXED_FETCH_PROBE_STOP_READBACK"
    || JSON.stringify(stop.source) !== JSON.stringify(source) || stop.owner !== expectedOwner
    || ![null, 0].includes(stop.nativeInspect) || typeof stop.identityVerified !== "boolean"
    || ![null, true, false].includes(stop.running) || !["UNAVAILABLE", "RUNNING", "NOT_RUNNING"].includes(stop.status)
    || stop.physicalGroupSettlement !== "UNKNOWN" || stop.acceptance !== 0
    || (stop.identityVerified ? stop.nativeInspect !== 0 : stop.nativeInspect !== null)
    || (stop.status === "UNAVAILABLE" ? stop.running !== null
      : !stop.identityVerified || stop.nativeInspect !== 0 || stop.running !== (stop.status === "RUNNING"))) throw Error("PROBE_PAIR_REFUSED");
  return true;
}
function fixedClosedInput(path) {
  const before = lstatSync(path, { bigint: true });
  if (!before.isFile() || before.isSymbolicLink() || before.size < 1n || before.size > 4096n) throw Error("PROBE_PAIR_FILE_REFUSED");
  const identity = item => [item.dev, item.ino, item.size, item.mtimeNs, item.ctimeNs].map(String).join(":");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (identity(fstatSync(fd, { bigint: true })) !== identity(before)) throw Error("PROBE_PAIR_FILE_DRIFT");
    const raw = Buffer.alloc(Number(before.size)); let at = 0;
    while (at < raw.length) { const n = readSync(fd, raw, at, raw.length - at); if (!n) throw Error("PROBE_PAIR_FILE_DRIFT"); at += n; }
    if (readSync(fd, Buffer.alloc(1), 0, 1) !== 0 || identity(fstatSync(fd, { bigint: true })) !== identity(before)
      || identity(lstatSync(path, { bigint: true })) !== identity(before)) throw Error("PROBE_PAIR_FILE_DRIFT");
    return raw;
  } finally { closeSync(fd); }
}
function fixedProbePairStage() {
  const source = requireSingleDependencyGraph(), root = runtimeRoot(), stage = join(root, "fetch-probe-upload");
  const files = ["fetch-probe-closed.json", "fetch-probe-stop-closed.json"], buffers = [];
  try {
    for (const name of files) buffers.push(fixedClosedInput(join(root, name)));
    admitFixedProbePair(buffers[0], buffers[1], source, owner());
    // No directory/output eligibility exists before both admitted records pass.
    mkdirSync(stage, { mode: 0o700 });
    for (let i = 0; i < files.length; i++) {
      const target = join(stage, files[i]); save(target, buffers[i].toString("utf8")); chmodSync(target, 0o444);
      if (!fixedClosedInput(target).equals(buffers[i])) throw Error("PROBE_PAIR_COPY_DRIFT");
    }
    const entries = readdirSync(stage);
    if (entries.length !== 2 || !files.every(name => entries.includes(name))) throw Error("PROBE_PAIR_EXACT_TWO_REQUIRED");
    chmodSync(stage, 0o555);
    if (typeof process.env.GITHUB_OUTPUT !== "string" || !process.env.GITHUB_OUTPUT.startsWith("/")) throw Error("PROBE_PAIR_OUTPUT_REQUIRED");
    const fd = openSync(process.env.GITHUB_OUTPUT, constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW);
    try { writeFileSync(fd, "ready=true\n"); fsyncSync(fd); } finally { closeSync(fd); }
  } finally { for (const buffer of buffers) buffer.fill(0); }
}

export async function main(mode) {
  assertHosted();
  if (!["bind-dependencies", "prepare", "certificate", "substrate-start", "mailpit", "ready", "probe", "probe-stop-readback", "probe-pair-stage", "stop", "substrate-stop"].includes(mode)) throw Error("PROBE_ONLY_MODE_REQUIRED");
  if (mode === "bind-dependencies") { bindToolingDependencies(); return; }
  if (mode === "probe-pair-stage") fixedProbePairStage(); else if (mode === "probe") await fixedProbe(); else if (mode === "probe-stop-readback") await fixedProbeStopReadback(); else if (mode === "substrate-start") await substrate("start"); else if (mode === "substrate-stop") await substrate("stop"); else if (mode === "prepare") prepare(); else if (mode === "certificate") certificate(); else if (mode === "mailpit") startMailpit(); else if (mode === "ready") await ready(); else if (mode === "run") await run(); else if (mode === "stop") stop(); else throw new Error("EXACT_MODE_REQUIRED");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv[2]).catch(() => { console.error("ERA_NATIVE_CARRIER_REFUSED_OR_INCOMPLETE"); process.exitCode = 1; });
