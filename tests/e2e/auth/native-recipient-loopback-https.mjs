import https from "node:https";
import http from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertHosted, runtimeRoot, ORIGIN } from "./native-recipient-runtime-metadata.mjs";
import { requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";
const AUTHORITY = "127.0.0.1:58343";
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
  for (const [k, list] of values) if (!HOP.has(k) && !dynamicHop.has(k) && k !== "forwarded" && !k.startsWith("x-forwarded-")) headers[k] = list.length === 1 ? list[0] : list;
  headers.host = AUTHORITY; headers["x-forwarded-host"] = AUTHORITY; headers["x-forwarded-proto"] = "https"; headers["x-forwarded-port"] = "58343";
  return headers;
}
export function responseHeaders(input) { const extra = new Set(String(input.connection ?? "").toLowerCase().split(",").map(x => x.trim())); return Object.fromEntries(Object.entries(input).filter(([k]) => !HOP.has(k.toLowerCase()) && !extra.has(k.toLowerCase()))); }
export async function serve() {
  assertHosted(); requireSingleDependencyGraph(); const root = runtimeRoot();
  const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "58344"], { cwd: process.cwd(), stdio: "ignore" });
  let stopping = false;
  const server = https.createServer({ pfx: readFileSync(join(root, "loopback.pfx")), minVersion: "TLSv1.2" }, (req, res) => {
    let headers; try { headers = requestPolicy(req.method, req.url, req.rawHeaders); } catch { res.writeHead(400); res.end(); return; }
    if (req.method === "GET" && req.url === "/__era_native_tls_ready") { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end('{"kind":"ERA_NATIVE_TLS","origin":"https://127.0.0.1:58343"}'); return; }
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
  const stop = () => { if (stopping) return; stopping = true; server.closeAllConnections(); server.close(); next.kill("SIGTERM"); const deadline = setTimeout(() => { next.kill("SIGKILL"); process.exitCode = 1; }, 8_000); deadline.unref(); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  next.once("exit", code => { if (!stopping) { process.exitCode = code || 1; stop(); } }); next.once("error", () => { process.exitCode = 1; stop(); });
  server.on("error", () => { process.exitCode = 1; stop(); }); server.listen(58343, "127.0.0.1");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== "serve") throw new Error("EXACT_MODE_REQUIRED");
  serve().catch(() => { console.error("NATIVE_TLS_START_REFUSED"); process.exitCode = 1; });
}
