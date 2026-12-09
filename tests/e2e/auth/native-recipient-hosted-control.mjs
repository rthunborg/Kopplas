import { execFileSync, spawn } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { chmodSync, closeSync, constants, cpSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { request as httpRequest } from "node:http";
import { assertHosted, requireNativeBrowserEndpoint, runtimeRoot, ORIGIN, REF } from "./native-recipient-runtime-metadata.mjs";
import { appLocations, exactAppBinding, bindToolingDependencies, requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
import { deriveOnboardingProfile, mailpitRecipientPattern, recoverySubject } from "./onboarding-local-profile.mjs";
import { renderCases as onboardingCases, renderNotRun as firstAdminNotRun, requireRenderCaseListing as requireOnboardingCaseListing, requireRenderCaseSources as requireOnboardingCaseSources } from "./onboarding-invitation-render-profile.mjs";
import { requireOnboardingGuardAdmission } from "./onboarding-native-admission.mjs";
import { writeOnboardingBuildPolicy, loadOnboardingBuildPolicy } from "./onboarding-build-policy.mjs";
export { assertHosted, runtimeRoot, ORIGIN, REF };
export const BASE = "96ad5021ba196c72bbbd9f61c0c923821aee4a83";
export const PROJECT = "era_native_recipient_20261204";
export const MAIL_IMAGE = "axllent/mailpit:v1.22.2@sha256:a7184b09650aa5e6e8c549f127373711dc121b070c0690e61593c87f8288221f";
const recoverySHA = "ee329908c6c2e2f211cc51ecb5a5237d23a96495318f83c8f3da820621f147f3";
const isolatedProfileSHA = "7f78a6b609ae957623ec39b1bde34b14acd26de0a7b38a3288081ed5fddf3cb3";
const recoveryName = "onboarding-local-recovery.html";
const exactChanges = "M\t.github/workflows/era-native-recipient-https.yml\nM\ttests/e2e/auth/native-recipient-auth-page-guard.mjs\nM\ttests/e2e/auth/native-recipient-exact-app.mjs\nM\ttests/e2e/auth/native-recipient-hosted-control.mjs\nM\ttests/e2e/auth/native-recipient-runtime-metadata.mjs\nM\ttests/e2e/auth/onboarding-invitation-render-native.e2e.spec.ts\nM\ttests/e2e/auth/onboarding-invitation-render-profile.mjs\nM\ttests/e2e/auth/onboarding-native-cases.mjs\nM\ttests/e2e/auth/onboarding-render-bootstrap-observer.mjs";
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
    TENANT_PROVISIONING_ENABLED: "true", SUPABASE_TEST_REQUIRED: "1", INVITATION_SEVEN_DAY_TEMPLATES_READY: "true", ADMIN_RECOVERY_TEMPLATE_READY: "true", E2E_JOB_EVENTS_FETCH_FAULT_STARTUP: "false" };
}
function prepare() {
  requireOnboardingGuardAdmission();
  const source = requireSingleDependencyGraph(); const { tooling } = appLocations();
  requireOnboardingCaseSources(tooling);
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  if (event.created !== true || event.deleted !== false || event.forced !== false || event.after !== process.env.GITHUB_SHA) throw new Error("FIRST_CREATE_PUSH_ONLY");
  if (cmd("git", ["-C", tooling, "rev-parse", "HEAD"]).trim() !== process.env.GITHUB_SHA) throw new Error("CHECKOUT_HEAD_REQUIRED");
  if (cmd("git", ["-C", tooling, "rev-list", "--parents", "-n", "1", "HEAD"]).trim() !== process.env.GITHUB_SHA + " " + BASE) throw new Error("EXACT_SINGLE_CARRIER_PARENT_REQUIRED");
  if (cmd("git", ["-C", tooling, "diff-tree", "--no-commit-id", "--name-status", "--no-renames", "-r", "HEAD"]).trim() !== exactChanges) throw new Error("EXACT_ONBOARDING_CARRIER_CHANGES_REQUIRED");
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
  const profile = deriveOnboardingProfile(original, deriveProfile);
  const recovery = readFileSync(join(tooling, "tests/e2e/auth", recoveryName));
  if (sha(profile) !== isolatedProfileSHA || recovery.length !== 619 || sha(recovery) !== recoverySHA) throw new Error("EXACT_ONBOARDING_PREPARED_PROFILE_REFUSED");
  save(join(root, "supabase/config.toml"), profile);
  save(join(root, "supabase/templates", recoveryName), recovery.toString("utf8"));
  // The public fixed-byte template is bind-mounted for the non-owner Kong worker.
  const recoveryPath = join(root, "supabase/templates", recoveryName);
  chmodSync(recoveryPath, 0o644);
  if ((statSync(recoveryPath).mode & 0o777) !== 0o644) throw new Error("PUBLIC_RECOVERY_TEMPLATE_MODE_REQUIRED");
  save(join(root, "profile-provenance.json"), { owner: owner(), head: process.env.GITHUB_SHA, originalSHA256: sha(Buffer.from(original)), profileSHA256: isolatedProfileSHA, recoveryTemplateSHA256: recoverySHA, origin: ORIGIN, OTP: 8, OTPSeconds: 3600, minimumSendSeconds: 60, emailCeiling: 12, templatesCopiedUnchanged: true, cliProfileLFSHA256, cliProfileCopiedUnchanged: true, productionOrHostedKeys: false });
}
function certificate() {
  const root = runtimeRoot(), cert = new X509Certificate(readFileSync(join(root, "loopback.cer")));
  if (cert.ca || cert.checkIP("127.0.0.1") !== "127.0.0.1" || cert.subjectAltName !== "IP Address:127.0.0.1" || Date.parse(cert.validTo) - Date.now() > 46 * 60_000 || Date.parse(cert.validTo) < Date.now() + 15 * 60_000) throw new Error("LOOPBACK_CERTIFICATE_IDENTITY_REQUIRED");
  if ((statSync(join(root, "loopback.pfx")).mode & 0o077) !== 0) throw new Error("PRIVATE_PFX_MODE_REQUIRED");
  save(join(root, "certificate.json"), { spki: createHash("sha256").update(cert.publicKey.export({ type: "spki", format: "der" })).digest("base64"), certSHA256: sha(cert.raw), origin: ORIGIN, validTo: cert.validTo, nonCA: true, serverOnly: true });
}
function startMailpit() {
  requireOnboardingGuardAdmission();
  const network = `supabase_network_${PROJECT}`;
  const inspected = JSON.parse(cmd("docker", ["network", "inspect", network]));
  if (inspected.length !== 1 || inspected[0].Name !== network || !/^[a-f0-9]{64}$/.test(inspected[0].Id)) throw new Error("CLI_PROJECT_NETWORK_REQUIRED");
  cmd("docker", ["pull", MAIL_IMAGE], 240_000);
  const id = cmd("docker", ["create", "--network", inspected[0].Id, "--network-alias", "era-native-mailpit", "--label", `kopplas.era-native-owner=${owner()}`, "--read-only", "--tmpfs", "/data:rw,mode=0700", "--log-driver", "none", "--publish", "127.0.0.1:54324:8025", "--env", "MP_DATABASE=/data/mailpit.db", "--env", "MP_MAX_MESSAGES=0", "--env", `MP_SMTP_ALLOWED_RECIPIENTS=${mailpitRecipientPattern}`, "--env", "MP_SMTP_MAX_RECIPIENTS=1", "--env", "MP_SMTP_DISABLE_RDNS=true", "--env", "MP_SMTP_RELAY_ALL=false", MAIL_IMAGE]).trim();
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error("MAILPIT_CREATED_ID_REQUIRED");
  save(join(runtimeRoot(), "mailpit-owned.json"), { owner: owner(), id, image: MAIL_IMAGE, networkId: inspected[0].Id });
  cmd("docker", ["start", id]);
}
const containerEnv = container => Object.fromEntries(container.Config.Env.map(value => {
  const index = value.indexOf("=");
  return [value.slice(0, index), value.slice(index + 1)];
}));
function exactRecoveryBody(address, host) {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error("ONBOARDING_EFFECTIVE_RECOVERY_TEMPLATE_REFUSED"));
    const request = httpRequest({ hostname: address, port: 8088, path: "/email/recovery.html", method: "GET",
      headers: { Host: `${host}:8088` }, signal: AbortSignal.timeout(3_000), agent: false }, response => {
      if (response.statusCode !== 200 || response.headers.location) { response.destroy(); fail(); return; }
      const body = createHash("sha256"); let size = 0;
      response.on("data", chunk => {
        size += chunk.length;
        if (size > 619) { response.destroy(); fail(); }
        else body.update(chunk);
      });
      response.on("error", fail);
      response.on("aborted", fail);
      response.on("end", () => { if (size === 619 && body.digest("hex") === recoverySHA) resolve(true); else fail(); });
    });
    request.on("error", fail);
    request.end();
  });
}
async function ready() {
  requireOnboardingGuardAdmission();
  const auth = JSON.parse(cmd("docker", ["inspect", `supabase_auth_${PROJECT}`]));
  if (auth.length !== 1 || !auth[0].State.Running) throw new Error("AUTH_CONTAINER_REQUIRED");
  const env = containerEnv(auth[0]);
  for (const [k, v] of Object.entries({ GOTRUE_SITE_URL: ORIGIN + "/", GOTRUE_MAILER_AUTOCONFIRM: "false", GOTRUE_MAILER_OTP_LENGTH: "8", GOTRUE_MAILER_OTP_EXP: "3600", GOTRUE_SMTP_HOST: "era-native-mailpit", GOTRUE_SMTP_PORT: "1025", GOTRUE_SMTP_USER: "fixture-no-auth-user", GOTRUE_SMTP_PASS: "fixture-no-auth-password", GOTRUE_RATE_LIMIT_EMAIL_SENT: "12" })) if (env[k] !== v) throw new Error("AUTH_EFFECTIVE_PROFILE_REFUSED");
  if (!["60s", "1m0s"].includes(env.GOTRUE_SMTP_MAX_FREQUENCY)) throw new Error("NATIVE_SEND_SPACING_REQUIRED");
  for (const key of ["GOTRUE_MAILER_TEMPLATES_INVITE", "GOTRUE_MAILER_TEMPLATES_MAGIC_LINK", "GOTRUE_MAILER_TEMPLATES_CONFIRMATION"]) if (!env[key]) throw new Error("NATIVE_TEMPLATE_ENDPOINT_REQUIRED");
  const requiredRoutes = ["/auth/invite/confirm", "/invite/accept", "/auth/admin-recovery"].map(path => ORIGIN + path).sort();
  const gotrueRoutes = (env.GOTRUE_URI_ALLOW_LIST ?? "").split(",").map(item => item.trim()).sort();
  const kongName = `supabase_kong_${PROJECT}`, networkName = `supabase_network_${PROJECT}`;
  const expectedRecovery = `http://${kongName}:8088/email/recovery.html`;
  if (JSON.stringify(gotrueRoutes) !== JSON.stringify(requiredRoutes) || env.GOTRUE_MAILER_TEMPLATES_RECOVERY !== expectedRecovery
      || env.GOTRUE_MAILER_SUBJECTS_RECOVERY !== recoverySubject) throw new Error("ONBOARDING_EFFECTIVE_RECOVERY_PROFILE_REFUSED");
  const owned = JSON.parse(readFileSync(join(runtimeRoot(), "mailpit-owned.json"), "utf8"));
  if (owned.owner !== owner() || owned.image !== MAIL_IMAGE || !/^[a-f0-9]{64}$/.test(owned.id)
      || !/^[a-f0-9]{64}$/.test(owned.networkId)) throw new Error("ONBOARDING_CAPTURE_OWNER_REFUSED");
  const capture = JSON.parse(cmd("docker", ["inspect", owned.id])), kong = JSON.parse(cmd("docker", ["inspect", kongName]));
  if (capture.length !== 1 || capture[0].Id !== owned.id || !capture[0].State.Running || capture[0].Config.Image !== MAIL_IMAGE
      || capture[0].Config.Labels?.["kopplas.era-native-owner"] !== owner() || kong.length !== 1
      || !kong[0].State.Running || kong[0].Name !== `/${kongName}`) throw new Error("ONBOARDING_OWNED_TEMPLATE_OR_CAPTURE_REFUSED");
  for (const item of [auth[0], capture[0], kong[0]]) {
    if (item.NetworkSettings.Networks?.[networkName]?.NetworkID !== owned.networkId) throw new Error("ONBOARDING_OWNED_TEMPLATE_NETWORK_REFUSED");
  }
  const address = kong[0].NetworkSettings.Networks[networkName].IPAddress;
  const parts = typeof address === "string" && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(address) ? address.split(".").map(Number) : [];
  if (parts.length !== 4 || parts.some(item => item > 255) || !(parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
      || (parts[0] === 192 && parts[1] === 168))) throw new Error("ONBOARDING_OWNED_TEMPLATE_ADDRESS_REFUSED");
  const captureEnv = containerEnv(capture[0]);
  if (captureEnv.MP_SMTP_ALLOWED_RECIPIENTS !== mailpitRecipientPattern || captureEnv.MP_SMTP_MAX_RECIPIENTS !== "1"
      || captureEnv.MP_SMTP_RELAY_ALL !== "false" || captureEnv.MP_SMTP_RELAY_CONFIG || captureEnv.MP_SMTP_AUTH_FILE
      || captureEnv.MP_SMTP_AUTH_ACCEPT_ANY === "true") throw new Error("ONBOARDING_EFFECTIVE_CAPTURE_PROFILE_REFUSED");
  await exactRecoveryBody(address, kongName);
  const response = await fetch("http://127.0.0.1:54324/api/v1/messages", { signal: AbortSignal.timeout(3_000), redirect: "error" });
  const data = await response.text(); if (!response.ok || data.length > 65_536) throw new Error("MAILPIT_READINESS_REFUSED");
  const inbox = JSON.parse(data); if (inbox.total !== 0 || !Array.isArray(inbox.messages) || inbox.messages.length) throw new Error("EMPTY_PRIVATE_INBOX_REQUIRED");
  save(join(runtimeRoot(), "local-ready.json"), { owner: owner(), head: process.env.GITHUB_SHA, authProfile: true,
    fullSchemaVerifierRequiredByWorkflow: true, syntheticEmptyCapture: true, recoveryTemplateSHA256: recoverySHA,
    isolatedProfileSHA256: isolatedProfileSHA, captureRecipientsBound: true });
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
  requireOnboardingGuardAdmission();
  requireNativeBrowserEndpoint();
  requireFreshReady();
  const source = requireSingleDependencyGraph(), { app, tooling } = appLocations();
  requireOnboardingCaseSources(tooling);
  const prepared = JSON.parse(readFileSync(join(runtimeRoot(), "prepare-intent.json"), "utf8"));
  if (JSON.stringify(prepared.source) !== JSON.stringify(source)) throw new Error("EXACT_APP_PREPARE_INTENT_REQUIRED");
  const root = runtimeRoot();
  const stages = createRecipientRunStages({ head: process.env.GITHUB_SHA, base: BASE, ref: REF,
    runId: process.env.GITHUB_RUN_ID, attempt: 1, job: "recipient", owner: owner() });
  let intentOwned = false;
  try {
    stages.enter("RUN_ENTRY", "ENTRY_CHECK");
    const ready = JSON.parse(readFileSync(join(root, "local-ready.json"), "utf8"));
    if (ready.owner !== owner() || ready.head !== process.env.GITHUB_SHA || ready.authProfile !== true || ready.syntheticEmptyCapture !== true
        || ready.fullSchemaVerifierRequiredByWorkflow !== true || ready.recoveryTemplateSHA256 !== recoverySHA
        || ready.isolatedProfileSHA256 !== isolatedProfileSHA || ready.captureRecipientsBound !== true) throw new Error("LOCAL_READY_REQUIRED");
    stages.pass("RUN_ENTRY");
    stages.enter("LOCAL_ENV", "LOCAL_ENV");
    const env = await localEnv();
    stages.pass("LOCAL_ENV");
    stages.enter("BUILD", "BUILD_COMMAND");
    cmd(process.execPath, ["node_modules/next/dist/bin/next", "build"], 300_000, env);
    stages.syncZero("BUILD"); stages.pass("BUILD");
    const readBuildDigest = () => {
      const bytes = readFileSync(join(app, ".next/BUILD_ID"));
      if (bytes.length < 1 || bytes.length > 256) throw new Error("ONBOARDING_BUILD_ID_REFUSED");
      return sha(bytes);
    };
    const buildIdSHA256 = readBuildDigest();
    const buildPolicySHA256 = writeOnboardingBuildPolicy(buildIdSHA256);
    save(join(root, "run-intent.json"), { owner: owner(), head: process.env.GITHUB_SHA,
      selectedCases: onboardingCases.length, profile: "INVITATION_RENDER_ONLY_V1", notRun: firstAdminNotRun, once: true, source, buildIdSHA256, buildPolicySHA256 });
    intentOwned = true;
    const cli = join(app, "node_modules/@playwright/test/cli.js"), config = join(tooling, "tests/e2e/auth/playwright.invitation-render-native.config.ts");
    stages.enter("LIST", "LIST_COMMAND");
    const listingText = cmd(process.execPath, [cli, "test", "--config", config, "--list", "--reporter=json"], 30_000, env);
    stages.syncZero("LIST"); stages.point("LIST", "LIST_PARSE");
    const listing = JSON.parse(listingText);
    stages.point("LIST", "LIST_SHAPE");
    stages.point("LIST", "LIST_GUARD");
    requireOnboardingCaseListing(listing);
    if (readBuildDigest() !== buildIdSHA256) throw new Error("ONBOARDING_PRELAUNCH_BUILD_CHANGED");
    loadOnboardingBuildPolicy();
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
    let buildUnchanged = false;
    try { loadOnboardingBuildPolicy(); buildUnchanged = readBuildDigest() === buildIdSHA256; } catch { /* Leave the runtime binding failed. */ }
    save(join(root, "native-recipient-runtime.json"), { schemaVersion: 1, kind: "ERA_ONBOARDING_EXACT_APP_CHILD_RUNTIME", source, buildIdSHA256, buildUnchanged, nativeExit: Number.isInteger(code) ? code : null, nativeCloseObserved: closeObserved, signal: closeSignal === null ? null : "PRESENT", appUnchanged: JSON.stringify(after) === JSON.stringify(source), deadline, forced, groupSettlement: "UNKNOWN_NOT_INFERRED_FROM_CHILD_CLOSE", workflowStops: "EXTERNAL_PROVIDER_READBACK_REQUIRED", rawOutputRetained: false, acceptance: false });
    if (!closeObserved || closeSignal !== null || deadline || forced || !buildUnchanged || JSON.stringify(after) !== JSON.stringify(source)) throw new Error("NATIVE_RECIPIENT_CLOSE_OR_APP_BINDING_FAILED");
    stages.exit(code); stages.point("NATIVE", "NATIVE_GUARD");
    if (code !== 0) throw new Error("NATIVE_RECIPIENT_ATTEMPT_FAILED");
    stages.pass("NATIVE");
    stages.enter("NATIVE_REPORT", "REPORT_READ");
    const outputText = readFileSync(join(root, "onboarding-native-result.json"), "utf8");
    if (Buffer.byteLength(outputText) > 4096) throw new Error("ONBOARDING_CLOSED_RESULT_CAP");
    stages.point("NATIVE_REPORT", "REPORT_PARSE");
    const output = JSON.parse(outputText);
    stages.point("NATIVE_REPORT", "REPORT_GUARD");
    if (output.kind !== "ERA_INVITATION_RENDER_ONE_CASE_CLOSED" || output.schemaVersion !== 1 || output.diagnosisOnly !== true || output.fourCaseCredit !== false || JSON.stringify(output.notRun) !== JSON.stringify(firstAdminNotRun) || output.status !== "passed" || output.nativeRunStatus !== "passed"
        || output.sourceBindingVerified !== true || output.buildIdSHA256 !== buildIdSHA256 || output.globalErrors !== 0 || output.unexpectedOutput !== false
        || !Array.isArray(output.cases) || output.cases.length !== onboardingCases.length || onboardingCases.some((item, index) => {
          const row = output.cases[index];
          return row?.fixedId !== item.id || row.passed !== true || row.nativeStatus !== "passed" || row.retry0 !== true
            || item.steps.some(marker => row.assertions?.[marker] !== true);
        }) || JSON.stringify(output.source) !== JSON.stringify(source)) throw new Error("NATIVE_RECIPIENT_RESULT_FAILED");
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
const FRESH_FORMAT = '{"id":{{json .Id}},"name":{{json .Name}},"created":{{json .Created}},"running":{{json .State.Running}},"project":{{json (index .Config.Labels "com.supabase.cli.project")}},"image":{{json .Image}},"networks":{{json .NetworkSettings.Networks}},"ports":{{json .NetworkSettings.Ports}}}';
const FRESH_LOCAL_PORTS = ["127.0.0.1", "0.0.0.0", "::", "::1"];
const freshNeed = (condition, code) => { if (!condition) throw new Error(code); };
export function requireEmptyFreshNames(labelled, all) {
  freshNeed(typeof labelled === "string" && typeof all === "string" && labelled.trim() === ""
    && !all.trim().split("\n").some(name => name === PROJECT || name.endsWith("_" + PROJECT)), "FRESH_NAMESPACE_NOT_EMPTY");
}
function requireFreshNamespace() {
  for (const [kind, ...args] of [["container", "ps", "-a"], ["network", "network", "ls"], ["volume", "volume", "ls"]]) {
    const format = kind === "container" ? "{{.Names}}" : "{{.Name}}";
    requireEmptyFreshNames(cmd("docker", [...args, "--filter", "label=com.supabase.cli.project=" + PROJECT, "--format", format]),
      cmd("docker", [...args, "--format", format]));
  }
}
export function bindFreshOwners(records, started, now) {
  freshNeed(Number.isSafeInteger(started) && started > 0 && Number.isSafeInteger(now) && now >= started, "FRESH_START_WINDOW");
  const bound = {};
  for (const [role, internal, external] of [["db", "5432/tcp", "54322"], ["kong", "8000/tcp", "54321"]]) {
    const row = records?.[role], name = "supabase_" + role + "_" + PROJECT;
    const created = Date.parse(row?.created);
    freshNeed(row && /^[a-f0-9]{64}$/.test(row.id ?? "") && /^sha256:[a-f0-9]{64}$/.test(row.image ?? "")
      && row.name === "/" + name && row.running === true && row.project === PROJECT
      && Number.isSafeInteger(created) && created >= started && created <= now, "FRESH_CONTAINER_IDENTITY");
    const network = row.networks?.["supabase_network_" + PROJECT]?.NetworkID, bindings = row.ports?.[internal];
    freshNeed(/^[a-f0-9]{64}$/.test(network ?? "") && Array.isArray(bindings) && bindings.length > 0
      && bindings.every(binding => binding && binding.HostPort === external && FRESH_LOCAL_PORTS.includes(binding.HostIp))
      && bindings.some(binding => binding.HostIp === "127.0.0.1" || binding.HostIp === "0.0.0.0"), "FRESH_NETWORK_AND_PORT");
    bound[role] = { id: row.id, network, image: row.image, name: row.name, created, project: row.project };
  }
  freshNeed(bound.db.id !== bound.kong.id && bound.db.network === bound.kong.network, "FRESH_DB_GATEWAY_AFFINITY");
  return bound;
}
export function requireSameFreshOwners(before, after) {
  freshNeed(before && after && ["db", "kong"].every(role => before[role] && after[role]
    && ["id", "network", "image", "name", "created", "project"].every(key => before[role][key] === after[role][key])), "FRESH_OWNER_CHANGED");
}
function inspectFreshOwners(started) {
  const records = {};
  for (const role of ["db", "kong"]) records[role] = JSON.parse(cmd("docker", ["inspect", "--type", "container", "--format", FRESH_FORMAT,
    "supabase_" + role + "_" + PROJECT], 15_000));
  return bindFreshOwners(records, started, Date.now());
}
function freshSourceMatches(source) {
  return source?.head === process.env.GITHUB_SHA && source.base === BASE && source.ref === REF
    && source.runId === process.env.GITHUB_RUN_ID && source.attempt === 1 && source.job === "recipient" && source.owner === owner();
}
function requireFreshStart() {
  const root = runtimeRoot(), intent = JSON.parse(readFileSync(join(root, "substrate-start-intent.json"), "utf8"));
  const native = JSON.parse(readFileSync(join(root, "substrate-start-diagnostic.json"), "utf8"));
  freshNeed(freshSourceMatches(intent.source) && intent.operation === "start" && intent.oneNativeInvocation === true
    && intent.namespaceEmpty === true && Number.isSafeInteger(intent.started) && intent.started > 0 && intent.started <= Date.now(), "FRESH_START_INTENT");
  freshNeed(native.kind === "ERA_SUBSTRATE_NATIVE_CLOSED_DIAGNOSTIC" && freshSourceMatches(native.source)
    && native.operation === "start" && native.decision === "NATIVE_ZERO_COMPLETE_NO_FAILURE_SIGNATURE"
    && native.downstreamAllowed === true && native.spawned === true && native.settled === true && native.nativeExit === 0
    && native.signal === null && native.spawnError === null && native.timedOut === false && native.outputLimit === false
    && native.textComplete === true && Array.isArray(native.tags) && native.tags.length === 0, "FRESH_START_NATIVE");
  return intent;
}
function requireFreshReady() {
  const record = JSON.parse(readFileSync(join(runtimeRoot(), "fresh-ready-proof.json"), "utf8"));
  freshNeed(record.kind === "ERA_FRESH_START_READY_PROOF" && record.owner === owner() && record.head === process.env.GITHUB_SHA
    && record.base === BASE && record.ref === REF && record.schemaVerifier === true && record.sameOwners === true
    && record.authAndSyntheticSMTP === true && record.reset === "NOT_INVOKED_FOR_FRESH_START"
    && /^[a-f0-9]{64}$/.test(record.ownersSHA256 ?? ""), "FRESH_READY_PROOF");
  const first = JSON.parse(readFileSync(join(runtimeRoot(), "fresh-first-owner.json"), "utf8"));
  freshNeed(first.owner === owner() && first.head === process.env.GITHUB_SHA && Number.isSafeInteger(first.started)
    && first.started === requireFreshStart().started && sha(Buffer.from(JSON.stringify(first.owners))) === record.ownersSHA256, "FRESH_READY_OWNER_PIN");
  requireSameFreshOwners(first.owners, inspectFreshOwners(first.started));
  return record;
}
/** Fixed existing assertion names only; never export or invoke an error accessor. */
export function authReadinessFailureSubtype(error) {
  const allowed = [
    "AUTH_CONTAINER_REQUIRED", "AUTH_EFFECTIVE_PROFILE_REFUSED", "NATIVE_SEND_SPACING_REQUIRED",
    "NATIVE_TEMPLATE_ENDPOINT_REQUIRED", "ONBOARDING_EFFECTIVE_RECOVERY_PROFILE_REFUSED",
    "ONBOARDING_CAPTURE_OWNER_REFUSED", "ONBOARDING_OWNED_TEMPLATE_OR_CAPTURE_REFUSED",
    "ONBOARDING_OWNED_TEMPLATE_NETWORK_REFUSED", "ONBOARDING_OWNED_TEMPLATE_ADDRESS_REFUSED",
    "ONBOARDING_EFFECTIVE_CAPTURE_PROFILE_REFUSED", "ONBOARDING_EFFECTIVE_RECOVERY_TEMPLATE_REFUSED",
    "MAILPIT_READINESS_REFUSED", "EMPTY_PRIVATE_INBOX_REQUIRED",
  ];
  try {
    if (error === null || typeof error !== "object") return "READINESS_OTHER";
    const descriptor = Object.getOwnPropertyDescriptor(error, "message");
    return descriptor && typeof descriptor.value === "string" && allowed.includes(descriptor.value)
      ? descriptor.value : "READINESS_OTHER";
  } catch { return "READINESS_OTHER"; }
}
async function freshReady() {
  requireOnboardingGuardAdmission();
  requireSingleDependencyGraph();
  let phase = "START_RECORD", first = null, schemaVerifier = false, authAndSyntheticSMTP = false, sameOwners = false;
  let nativeExit = null, readinessSubtype = null;
  try {
    const intent = requireFreshStart();
    phase = "FIRST_OWNER"; first = inspectFreshOwners(intent.started);
    save(join(runtimeRoot(), "fresh-first-owner.json"), { owner: owner(), head: process.env.GITHUB_SHA, started: intent.started, owners: first });
    phase = "SCHEMA_READINESS";
    cmd(process.execPath, ["scripts/verify/check-local-supabase-reset.mjs"], 90_000);
    nativeExit = 0; schemaVerifier = true;
    phase = "POST_SCHEMA_OWNER"; requireSameFreshOwners(first, inspectFreshOwners(intent.started));
    phase = "AUTH_SMTP_READINESS"; await ready(); authAndSyntheticSMTP = true;
    phase = "FINAL_OWNER"; requireSameFreshOwners(first, inspectFreshOwners(intent.started)); sameOwners = true;
    save(join(runtimeRoot(), "fresh-ready-proof.json"), { kind: "ERA_FRESH_START_READY_PROOF", owner: owner(), head: process.env.GITHUB_SHA,
      base: BASE, ref: REF, schemaVerifier, authAndSyntheticSMTP, sameOwners, reset: "NOT_INVOKED_FOR_FRESH_START", ownersSHA256: sha(Buffer.from(JSON.stringify(first))) });
    phase = "COMPLETE";
  } catch (error) {
    if (phase === "AUTH_SMTP_READINESS") readinessSubtype = authReadinessFailureSubtype(error);
    if (phase === "SCHEMA_READINESS") {
      const status = Object.getOwnPropertyDescriptor(error, "status")?.value;
      nativeExit = Number.isInteger(status) && status >= 0 && status <= 255 ? status : null;
    }
    throw error;
  } finally {
    try { save(join(runtimeRoot(), "fresh-ready-diagnostic.json"), { schemaVersion: 2, kind: "ERA_FRESH_START_READY_CLOSED", owner: owner(),
      head: process.env.GITHUB_SHA, base: BASE, ref: REF, phase, passed: phase === "COMPLETE", schemaVerifier, nativeExit, readinessSubtype,
      authAndSyntheticSMTP, sameOwners, reset: "NOT_INVOKED_FOR_FRESH_START", originalCombinedFailureCause: "UNKNOWN", rawOutputRetained: false, acceptance: 0 }); }
    catch { /* Missing diagnostic never replaces the authoritative original failure. */ }
  }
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
  if (operation === "start") requireOnboardingGuardAdmission();
  const root = runtimeRoot(), intent = JSON.parse(readFileSync(join(root, "prepare-intent.json"), "utf8"));
  if (intent.owner !== owner() || intent.head !== process.env.GITHUB_SHA || intent.base !== BASE) throw new Error("SUBSTRATE_SOURCE_INTENT_REQUIRED");
  const provenance = JSON.parse(readFileSync(join(root, "profile-provenance.json"), "utf8"));
  if (provenance.owner !== owner() || provenance.head !== process.env.GITHUB_SHA || provenance.profileSHA256 !== sha(readFileSync(join(root, "supabase/config.toml"))) || sha(Buffer.from(readFileSync(join(root, "supabase/cli-profile.yaml"), "utf8").replaceAll("\r\n", "\n"))) !== "b43a69a656cf2661c5b6c5094b3ae68c09656d5bcbd9d27130fbd9d891cf0f36") throw new Error("SUBSTRATE_PREPARED_PROFILE_REQUIRED");
  const source = { head: process.env.GITHUB_SHA, base: BASE, ref: REF, runId: process.env.GITHUB_RUN_ID, attempt: 1, job: "recipient", owner: owner() };
  if (operation === "stop" && !existsSync(join(root, "substrate-start-intent.json"))) return;
  if (operation === "start") requireFreshNamespace();
  save(join(root, `substrate-${operation}-intent.json`), { source, operation, oneNativeInvocation: true, ...(operation === "start" ? { namespaceEmpty: true, started: Date.now() } : {}) });
  const observed = await captureSubstrate(operation);
  save(join(root, `substrate-${operation}-diagnostic.json`), { schemaVersion: 1, kind: "ERA_SUBSTRATE_NATIVE_CLOSED_DIAGNOSTIC", source, operation, expectedCLI: "2.115.0_ACTION_PIN_ACTUAL_VERSION_NOT_SELF_MEASURED", cwd: "EXACT_PREPARED_PROFILE_ROOT", observationOrigin: "FIXED_NODE_SUPERVISOR_AND_NATIVE_CHILD_STREAMS", ...observed, textualTagsAreCause: false, AuthOrBrowserOrReleaseCredit: false });
  if (observed.decision !== "NATIVE_ZERO_COMPLETE_NO_FAILURE_SIGNATURE") throw new Error("SUBSTRATE_NATIVE_REFUSED_OR_UNCERTAIN");
}

export async function main(mode) {
  assertHosted();
  if (mode === "bind-dependencies") { bindToolingDependencies(); return; }
  if (mode === "substrate-start") await substrate("start"); else if (mode === "substrate-stop") await substrate("stop"); else if (mode === "prepare") prepare(); else if (mode === "certificate") certificate(); else if (mode === "mailpit") startMailpit(); else if (mode === "ready") await ready(); else if (mode === "fresh-ready") await freshReady(); else if (mode === "run") await run(); else if (mode === "stop") stop(); else throw new Error("EXACT_MODE_REQUIRED");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv[2]).catch(() => { console.error("ERA_NATIVE_CARRIER_REFUSED_OR_INCOMPLETE"); process.exitCode = 1; });
