import https from "node:https";
import http from "node:http";
import { createRequire } from "node:module";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertHosted, runtimeRoot, ORIGIN } from "./native-recipient-runtime-metadata.mjs";
import { requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
const AUTHORITY = "localhost:58343";
const PRIVATE_HOP_HEADER = "x-kopplas-fixture-hop";
const PRIVATE_HOP_KIND = "ERA_NATIVE_PRIVATE_HOP";
const PRIVATE_READY_KIND = "ERA_NATIVE_PRIVATE_READY";
const HOP = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"]);
/** Pure forwarding policy; no request URL or headers are ever logged. */
export function requestPolicy(method, target, rawHeaders) {
  if (typeof target !== "string" || !target.startsWith("/") || target.startsWith("//") || /[\\\r\n\x00]/.test(target) || target.length > 4096 || ["CONNECT", "TRACE"].includes(method)) throw new Error("PROXY_TARGET_REFUSED");
  const values = new Map();
  for (let i = 0; i < rawHeaders.length; i += 2) { const key = rawHeaders[i].toLowerCase(); const list = values.get(key) ?? []; list.push(rawHeaders[i + 1]); values.set(key, list); }
  if (values.get("host")?.length !== 1 || values.get("host")[0] !== AUTHORITY || values.has("upgrade") || (values.get("origin")?.length ?? 0) > 1) throw new Error("PROXY_HOST_REFUSED");
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && values.get("origin")?.[0] !== ORIGIN) throw new Error("PROXY_ORIGIN_REFUSED");
  const headers = {};
  const dynamicHop = new Set((values.get("connection") ?? []).join(",").toLowerCase().split(",").map(x => x.trim()));
  for (const [k, list] of values) if (!HOP.has(k) && !dynamicHop.has(k) && k !== "forwarded" && k !== PRIVATE_HOP_HEADER && !k.startsWith("x-forwarded-")) headers[k] = list.length === 1 ? list[0] : list;
  headers.host = AUTHORITY; headers["x-forwarded-host"] = AUTHORITY; headers["x-forwarded-proto"] = "https"; headers["x-forwarded-port"] = "58343";
  return headers;
}
export function responseHeaders(input) { const extra = new Set(String(input.connection ?? "").toLowerCase().split(",").map(x => x.trim())); return Object.fromEntries(Object.entries(input).filter(([k]) => !HOP.has(k.toLowerCase()) && !extra.has(k.toLowerCase()))); }
export function privateHopMessage(value) {
  try { return value && typeof value === "object" && !Array.isArray(value)
    && JSON.stringify(Object.keys(value).sort()) === '["kind","nonce"]' && value.kind === PRIVATE_HOP_KIND
    && typeof value.nonce === "string" && /^[a-f0-9]{64}$/.test(value.nonce) ? value.nonce : null; }
  catch { return null; }
}
export function privateHopAllowed(rawHeaders, expected) {
  try {
    if (!Array.isArray(rawHeaders) || typeof expected !== "string" || !/^[a-f0-9]{64}$/.test(expected)) return false;
    const values = [];
    for (let i = 0; i < rawHeaders.length; i += 2) if (rawHeaders[i].toLowerCase() === PRIVATE_HOP_HEADER) values.push(rawHeaders[i + 1]);
    return values.length === 1 && typeof values[0] === "string" && /^[a-f0-9]{64}$/.test(values[0])
      && timingSafeEqual(Buffer.from(values[0], "ascii"), Buffer.from(expected, "ascii"));
  } catch { return false; }
}
export function stripPrivateHop(req) {
  delete req.headers[PRIVATE_HOP_HEADER];
  for (let i = req.rawHeaders.length - 2; i >= 0; i -= 2) if (req.rawHeaders[i].toLowerCase() === PRIVATE_HOP_HEADER) req.rawHeaders.splice(i, 2);
}
export async function serve() {
  assertHosted(); requireSingleDependencyGraph(); const root = runtimeRoot();
  if (process.env.NODE_DEBUG) throw new Error("PRIVATE_HOP_DEBUG_REFUSED");
  let privateHop = randomBytes(32).toString("hex");
  const next = spawn(process.execPath, [fileURLToPath(import.meta.url), "serve-next-backend"], { cwd: process.cwd(), stdio: ["ignore", "ignore", "ignore", "ipc"] });
  let stopping = false, rejectReady, readyTimer;
  const server = https.createServer({ pfx: readFileSync(join(root, "loopback.pfx")), minVersion: "TLSv1.2" }, (req, res) => {
    let headers; try { headers = requestPolicy(req.method, req.url, req.rawHeaders); } catch { res.writeHead(400); res.end(); return; }
    if (req.method === "GET" && req.url === "/__era_native_tls_ready") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end('{"kind":"ERA_NATIVE_TLS","origin":"https://localhost:58343"}'); return; }
    headers[PRIVATE_HOP_HEADER] = privateHop;
    let sent = 0, got = 0;
    const upstream = http.request({ hostname: "127.0.0.1", port: 58344, path: req.url, method: req.method, headers, timeout: 30_000 }, reply => {
      res.writeHead(reply.statusCode ?? 502, responseHeaders(reply.headers));
      reply.on("data", chunk => { got += chunk.length; if (got > 32 * 1024 * 1024) { upstream.destroy(); res.destroy(); } }); reply.pipe(res);
    });
    req.on("data", chunk => { sent += chunk.length; if (sent > 1024 * 1024) { upstream.destroy(); req.destroy(); res.destroy(); } });
    upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); }); upstream.on("timeout", () => upstream.destroy()); req.on("aborted", () => upstream.destroy()); req.pipe(upstream);
  });
  server.maxConnections = 32; server.requestTimeout = 30_000; server.headersTimeout = 15_000;
  server.on("upgrade", (_req, socket) => socket.destroy()); server.on("connect", (_req, socket) => socket.destroy());
  const stop = () => { if (stopping) return; stopping = true; clearTimeout(readyTimer); rejectReady?.(new Error("PRIVATE_CHILD_STOPPED")); privateHop = ""; server.closeAllConnections(); server.close(); next.kill("SIGTERM"); const deadline = setTimeout(() => { next.kill("SIGKILL"); process.exitCode = 1; }, 8_000); deadline.unref(); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  next.once("exit", code => { if (!stopping) { process.exitCode = code || 1; stop(); } }); next.once("error", () => { process.exitCode = 1; stop(); });
  next.once("disconnect", () => { if (!stopping) { process.exitCode = 1; stop(); } });
  server.on("error", () => { process.exitCode = 1; stop(); });
  const ready = new Promise((resolveReady, reject) => {
    rejectReady = reject;
    readyTimer = setTimeout(() => reject(new Error("PRIVATE_CHILD_READY_TIMEOUT")), 235_000); readyTimer.unref();
    let seen = false;
    next.on("message", value => {
      if (seen || !value || typeof value !== "object" || JSON.stringify(Object.keys(value)) !== '["kind"]' || value.kind !== PRIVATE_READY_KIND) { process.exitCode = 1; stop(); return; }
      seen = true; clearTimeout(readyTimer); resolveReady();
    });
  });
  ready.catch(() => {});
  try {
    next.send({ kind: PRIVATE_HOP_KIND, nonce: privateHop }, error => { if (error) { process.exitCode = 1; stop(); } });
    await ready;
    if (stopping) throw new Error("PRIVATE_CHILD_STOPPED");
    server.listen(58343, "127.0.0.1");
  } catch { process.exitCode = 1; stop(); throw new Error("PRIVATE_CHILD_READY_REFUSED"); }
}
// Public Next production custom-handler API. Public metadata port differs from the private proxy hop.
export function backendOptions(cwd) {
  return { dev: false, dir: cwd, hostname: "localhost", port: 58343, quiet: true };
}
export async function serveNextBackend() {
  assertHosted(); requireSingleDependencyGraph();
  if (process.env.NODE_DEBUG || process.connected !== true || typeof process.send !== "function") throw new Error("PRIVATE_PARENT_REQUIRED");
  let app, server, upgradeTarget, privateHop = null, stopping = false;
  const stop = () => {
    if (stopping) return; stopping = true; privateHop = null;
    server?.closeAllConnections(); server?.close(); upgradeTarget?.removeAllListeners("upgrade");
    Promise.resolve(app?.close()).catch(() => { process.exitCode = 1; });
    if (process.connected) process.disconnect();
  };
  process.once("SIGINT", stop); process.once("SIGTERM", stop); process.once("disconnect", stop);
  privateHop = await new Promise((resolveHop, reject) => {
    const timer = setTimeout(() => { reject(new Error("PRIVATE_PARENT_TIMEOUT")); process.exitCode = 1; stop(); }, 5000); timer.unref();
    let seen = false;
    process.on("message", value => {
      const nonce = privateHopMessage(value);
      if (seen || nonce === null) { clearTimeout(timer); process.exitCode = 1; stop(); reject(new Error("PRIVATE_PARENT_MESSAGE_REFUSED")); return; }
      seen = true; clearTimeout(timer); resolveHop(nonce);
    });
    process.once("disconnect", () => { clearTimeout(timer); reject(new Error("PRIVATE_PARENT_DISCONNECTED")); });
  });
  if (stopping) throw new Error("PRIVATE_PARENT_STOPPED");
  try {
    const fromApp = createRequire(join(process.cwd(), "package.json"));
    if (fromApp("next/package.json").version !== "16.4.1") { stop(); throw new Error("EXACT_PRODUCTION_NEXT_REQUIRED"); }
    // The public httpServer option receives only a never-listened owner object.
    // Next may register its automatic upgrade handler there; no network request can reach it.
    upgradeTarget = http.createServer();
    app = fromApp("next")({ ...backendOptions(process.cwd()), httpServer: upgradeTarget });
    await app.prepare();
    if (stopping) throw new Error("PRIVATE_PARENT_STOPPED");
    const handle = app.getRequestHandler();
    server = http.createServer((req, res) => {
      if (!privateHopAllowed(req.rawHeaders, privateHop)) { res.writeHead(400); res.end(); return; }
      stripPrivateHop(req);
      Promise.resolve(handle(req, res)).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
    });
    server.on("upgrade", (_req, socket) => socket.destroy());
    server.on("connect", (_req, socket) => socket.destroy());
    server.on("error", () => { process.exitCode = 1; stop(); });
    await new Promise((resolveListen, reject) => {
      server.once("error", reject);
      server.listen(58344, "127.0.0.1", () => { server.removeListener("error", reject); resolveListen(); });
    });
    if (stopping) throw new Error("PRIVATE_PARENT_STOPPED");
    process.send({ kind: PRIVATE_READY_KIND }, error => { if (error) { process.exitCode = 1; stop(); } });
  } catch { process.exitCode = 1; stop(); throw new Error("PRIVATE_BACKEND_START_REFUSED"); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3 || !["serve", "serve-next-backend"].includes(process.argv[2])) throw new Error("EXACT_MODE_REQUIRED");
  (process.argv[2] === "serve" ? serve() : serveNextBackend()).catch(() => { console.error("NATIVE_TLS_START_REFUSED"); process.exitCode = 1; });
}
