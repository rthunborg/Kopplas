import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import {
  assertHostedRunner,
  ciBrowserConnectOptions,
  PLAYWRIGHT_IMAGE,
  PLAYWRIGHT_VERSION,
} from "../../scripts/ci/browser-runtime.mjs";

const EXPECTED_BROWSER = "149.0.7827.55";
const TERMINAL_BUDGET_MS = 2000;
const BODY_PATH = "/completion-body";
const BODY = Buffer.alloc(8192);
for (let offset = 0; offset < BODY.length; offset++) BODY[offset] = offset % 251;
const EXPECTED_DIGEST = createHash("sha256").update(BODY).digest("hex");
const FIXTURE_HTML = "<!doctype html><meta charset=utf-8><title>Response completion control</title>";

async function bounded(operation, milliseconds) {
  let timer;
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("deadline")), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(server.address().port);
    });
  });
}

function closeServer(server) {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
}

const owner = assertHostedRunner();
const connection = ciBrowserConnectOptions();
if (!connection || !isAbsolute(process.env.RUNNER_TEMP ?? "") || process.env.GITHUB_RUN_ATTEMPT !== "1"
  || !/^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA ?? "")) {
  throw new Error("Missing first-attempt hosted identity or pinned browser endpoint");
}

const serverFacts = { bodyRequests: 0, responseFinish: 0, closeBeforeFinish: 0 };
const observation = {
  matchingGetRequests: 0,
  exactResponses: 0,
  requestFinished: 0,
  requestFailed: 0,
  finishedPromise: "not-observed",
};
let body;
let responseStatus;
let browser;
let context;
let selectedRequest;
let observing = true;
let stage = "connect";
let stageFailure = null;
let browserVersion = null;
let preCleanup = null;
const cleanup = { context: "not-opened", browser: "not-opened", fixture: "not-opened" };
const server = createServer((request, response) => {
  if (request.method === "GET" && request.url === "/fixture") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    response.end(FIXTURE_HTML);
    return;
  }
  if (request.method !== "GET" || request.url !== BODY_PATH) {
    response.writeHead(404).end();
    return;
  }
  serverFacts.bodyRequests++;
  response.once("finish", () => serverFacts.responseFinish++);
  response.once("close", () => {
    if (!response.writableFinished) serverFacts.closeBeforeFinish++;
  });
  response.writeHead(200, {
    "Cache-Control": "no-store",
    "Content-Type": "application/octet-stream",
    "Content-Length": BODY.length,
  });
  response.end(BODY);
});

try {
  browser = await chromium.connect(connection.wsEndpoint, { timeout: connection.timeout });
  browserVersion = browser.version();
  if (browserVersion !== EXPECTED_BROWSER || browser.browserType().name() !== "chromium") {
    throw new Error("Pinned browser identity mismatch");
  }
  stage = "fixture";
  const port = await bounded(listen(server), 3000);
  const origin = "http://127.0.0.1:" + port;
  const bodyUrl = origin + BODY_PATH;
  stage = "page";
  context = await bounded(browser.newContext({ viewport: { width: 1280, height: 900 } }), 5000);
  const page = await bounded(context.newPage(), 5000);
  await page.goto(origin + "/fixture", { timeout: 5000 });

  page.on("request", request => {
    if (!observing || request.method() !== "GET" || request.url() !== bodyUrl) return;
    observation.matchingGetRequests++;
    if (!selectedRequest) selectedRequest = request;
  });
  page.on("response", response => {
    if (!observing || !selectedRequest || response.request() !== selectedRequest) return;
    observation.exactResponses++;
    if (observation.exactResponses !== 1) return;
    responseStatus = response.status();
    observation.finishedPromise = "pending";
    void response.finished().then(
      result => {
        if (observing) observation.finishedPromise = result === null ? "resolved-null" : "resolved-error";
      },
      () => {
        if (observing) observation.finishedPromise = "rejected";
      },
    );
  });
  page.on("requestfinished", request => {
    if (observing && request === selectedRequest) observation.requestFinished++;
  });
  page.on("requestfailed", request => {
    if (observing && request === selectedRequest) observation.requestFailed++;
  });

  // The fixture page is the only body consumer. Playwright observes identity
  // and terminal events on the same Request object without reading its body.
  stage = "body";
  try {
    body = await bounded(page.evaluate(async url => {
      const response = await fetch(url);
      const bytes = await response.arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      return {
        status: response.status,
        completeBytes: bytes.byteLength,
        digest: Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join(""),
        contentLength: response.headers.get("content-length"),
        contentEncoding: response.headers.get("content-encoding"),
      };
    }, bodyUrl), 8000);
  } catch {
    stageFailure = stage;
  }

  stage = "terminal";
  // Keep the page and server unchanged for a fixed pre-cleanup window, even
  // on failed requests. Disposal itself can settle a pending native promise.
  await delay(TERMINAL_BUDGET_MS);
  preCleanup = { ...observation, ...serverFacts, responseStatus: responseStatus ?? null };
} catch {
  stageFailure = stage;
} finally {
  observing = false;
  const close = async (key, resourceOpen, operation) => {
    if (!resourceOpen) return;
    try {
      await bounded(operation(), 3000);
      cleanup[key] = "closed";
    } catch {
      cleanup[key] = "unverified";
    }
  };
  await close("context", context !== undefined, () => context.close());
  await close("browser", browser !== undefined, () => browser.close());
  await close("fixture", server.listening, () => closeServer(server));
}

const browserBodyVerified = body?.completeBytes === BODY.length && body.digest === EXPECTED_DIGEST
  && body.status === 200 && body.contentLength === String(BODY.length) && body.contentEncoding === null;
const exactRequestBound = preCleanup?.matchingGetRequests === 1 && preCleanup.exactResponses === 1
  && preCleanup.responseStatus === 200 && preCleanup.bodyRequests === 1;
const serverComplete = preCleanup?.responseFinish === 1 && preCleanup.closeBeforeFinish === 0;
const strictResponseFinished = preCleanup?.finishedPromise === "resolved-null";
const nativeRequestFinished = preCleanup?.requestFinished === 1 && preCleanup.requestFailed === 0;
const valid = exactRequestBound && browserBodyVerified && serverComplete && stageFailure === null;
const verdict = !valid ? "control-inconclusive"
  : strictResponseFinished && nativeRequestFinished ? "control-complete" : "terminal-disagreement";
const cleanupVerified = Object.values(cleanup).every(value => value === "closed");
const report = {
  schema: 1,
  owner,
  revision: process.env.GITHUB_SHA,
  browserVersion,
  playwrightVersion: PLAYWRIGHT_VERSION,
  browserImage: PLAYWRIGHT_IMAGE,
  stageFailure,
  terminalBudgetMs: TERMINAL_BUDGET_MS,
  expectedBodyBytes: BODY.length,
  browserBody: body ?? null,
  browserBodyVerified,
  serverComplete,
  exactRequestBound,
  strictResponseFinished,
  nativeRequestFinished,
  preCleanup,
  cleanup,
  verdict,
};
await writeFile(join(process.env.RUNNER_TEMP, "story-35-8-linux-response-control.json"),
  JSON.stringify(report) + "\n", { flag: "wx", mode: 0o600 });
if (verdict !== "control-complete" || !cleanupVerified) process.exitCode = 1;
