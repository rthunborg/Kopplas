import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, constants, fsyncSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { appLocations, exactAppBinding } from "./native-recipient-exact-app.mjs";
import { runtimeRoot } from "./native-recipient-runtime-metadata.mjs";

const APP = "https://localhost:58343";
const CAP = 1_048_576;
const need = value => { if (!value) throw new Error("ONBOARDING_FINITE_BUILD_POLICY_REFUSED"); };
const digest = value => createHash("sha256").update(value).digest("hex");
const canonical = value => Buffer.from(JSON.stringify(value) + "\n");
const routeRules = new Map([
  ["/", ["GET"]], ["/dashboard", ["GET"]], ["/my-day", ["GET"]],
  ["/login", ["GET"]], ["/admin/users", ["GET", "POST"]],
  ["/invite/accept", ["GET", "POST"]], ["/password/reset", ["GET"]],
  ["/auth/invite/confirm", ["GET"]], ["/password/update", ["GET", "POST"]],
  ["/auth/admin-recovery", ["GET", "POST"]], ["/auth/admin-recovery/confirm", ["GET"]],
  ["/password/admin-recovery", ["GET", "POST"]],
]);
const queryKeys = new Set(["_rsc", "membershipId", "attempt", "purpose", "deadline", "token", "code", "intent", "token_hash", "handoff", "pending", "flow", "link", "type", "next", "expired"]);

function regular(path, cap) {
  const stat = lstatSync(path);
  need(stat.isFile() && !stat.isSymbolicLink() && stat.size >= 0 && stat.size <= cap && realpathSync(path) === resolve(path));
  const descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const raw = readFileSync(descriptor);
    need(raw.length === stat.size && raw.length <= cap);
    return raw;
  } finally { closeSync(descriptor); }
}

function directory(path) {
  const stat = lstatSync(path);
  need(stat.isDirectory() && !stat.isSymbolicLink() && realpathSync(path) === resolve(path));
}

function staticFiles(app) {
  directory(join(app, ".next"));
  directory(join(app, ".next/static"));
  const files = [];
  function walk(current) {
    directory(current);
    for (const name of readdirSync(current).sort()) {
      need(name.length > 0 && !name.includes("\\") && !name.includes("/") && name !== "." && name !== "..");
      const path = join(current, name), stat = lstatSync(path);
      need(!stat.isSymbolicLink());
      if (stat.isDirectory()) walk(path);
      else { need(stat.isFile()); files.push(path); }
      need(files.length <= 4096);
    }
  }
  walk(join(app, ".next/static"));
  const tracked = execFileSync("git", ["-C", app, "ls-files", "-z", "--", "public"], { timeout: 15_000, maxBuffer: CAP, stdio: ["ignore", "pipe", "pipe"] });
  for (const path of tracked.toString("utf8").split("\0").filter(Boolean)) {
    need(path.startsWith("public/") && !path.includes("\\") && !path.split("/").includes(".."));
    const full = join(app, path);
    for (let parent = resolve(full, ".."); parent !== resolve(app); parent = resolve(parent, "..")) directory(parent);
    files.push(full);
  }
  need(files.length > 0 && files.length <= 4096 && new Set(files).size === files.length);
  let total = 0;
  const rows = files.sort().map(file => {
    const relativePath = relative(app, file).split(sep).join("/");
    const raw = regular(file, 8_388_608);
    total += raw.length;
    need(total <= 67_108_864);
    const sourcePath = relativePath.startsWith(".next/static/") ? "_next/" + relativePath.slice(6) : relativePath.slice(7);
    const path = "/" + sourcePath.split("/").map(part => encodeURIComponent(part)).join("/");
    need(new URL(path, APP).pathname === path);
    return { path, file: relativePath, bytes: raw.length, sha256: digest(raw) };
  });
  need(new Set(rows.map(row => row.path)).size === rows.length);
  return rows;
}

export function writeOnboardingBuildPolicy(buildIdSHA256) {
  const source = exactAppBinding(), { app } = appLocations();
  need(digest(regular(join(app, ".next/BUILD_ID"), 256)) === buildIdSHA256);
  const value = { schemaVersion: 1, source, buildIdSHA256, assets: staticFiles(app) };
  const bytes = canonical(value);
  need(bytes.length <= CAP);
  const descriptor = openSync(join(runtimeRoot(), "onboarding-build-policy.json"), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { writeFileSync(descriptor, bytes); fsyncSync(descriptor); } finally { closeSync(descriptor); }
  return digest(bytes);
}

export function loadOnboardingBuildPolicy() {
  const source = exactAppBinding(), { app } = appLocations();
  const intent = JSON.parse(regular(join(runtimeRoot(), "run-intent.json"), 4096));
  const bytes = regular(join(runtimeRoot(), "onboarding-build-policy.json"), CAP), value = JSON.parse(bytes);
  need(bytes.equals(canonical(value)) && digest(bytes) === intent.buildPolicySHA256
    && JSON.stringify(value.source) === JSON.stringify(source) && value.schemaVersion === 1
    && value.buildIdSHA256 === intent.buildIdSHA256 && digest(regular(join(app, ".next/BUILD_ID"), 256)) === value.buildIdSHA256
    && JSON.stringify(staticFiles(app)) === JSON.stringify(value.assets));
  return Object.freeze({ ...value, assetMap: new Map(value.assets.map(row => [row.path, row])) });
}

export function onboardingAppRequestAllowed(request, policy, memberPath) {
  let url;
  try { url = new URL(request.url); } catch { return false; }
  if (url.origin !== APP || url.username || url.password || url.hash || url.href.length > 4096 || url.searchParams.size > 12) return false;
  if (url.pathname === "/api/notifications") return request.method === "GET" && url.href === APP + "/api/notifications";
  if (request.method === "GET" && policy.assetMap.has(url.pathname)) {
    if (url.search) return false;
    const row = policy.assetMap.get(url.pathname), { app } = appLocations();
    const raw = regular(join(app, row.file), 8_388_608);
    return raw.length === row.bytes && digest(raw) === row.sha256;
  }
  const allowed = routeRules.get(url.pathname)
    ?? (memberPath && /^\/admin\/users\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(memberPath) && url.pathname === memberPath ? ["GET", "POST"] : []);
  return allowed.includes(request.method) && [...url.searchParams].every(([key, value]) => queryKeys.has(key) && value.length <= 1024);
}
