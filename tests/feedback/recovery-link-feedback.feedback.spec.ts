import { test, expect, type CDPSession } from "@playwright/test";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { newLedger, need, ownedScratch, recordCaseFailure, sha, writeFrame } from "./recovery-link-feedback-capture.mjs";

const APP = "http://127.0.0.1:3301";
const HEAD = "aa308c8c28ae11e2e2943f4c7287c89fcc4b657c";
const TREE = "95a5d4ef30511eaedfed6c90ceab3b254af891d7";
const UNAVAILABLE = "L\u00e4nken har g\u00e5tt ut eller \u00e4r inte l\u00e4ngre giltig. Beg\u00e4r en ny l\u00e4nk och f\u00f6rs\u00f6k igen.";
const GENERIC = "L\u00e4nken kunde inte bekr\u00e4ftas. Beg\u00e4r en ny l\u00e4nk och f\u00f6rs\u00f6k igen.";
const DESCRIPTION = "Email link is invalid or has expired";
function buildDigest() {
  const path = join(process.cwd(), ".next/BUILD_ID"), stat = lstatSync(path);
  insist(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0 && stat.size <= 4096 && realpathSync(path) === path);
  const body = readFileSync(path);
  insist(body.length === stat.size);
  return digest(body);
}
const roles = ["login-unavailable", "complete-unavailable", "complete-generic"] as const;
const insist = need;
const digest = (body: Buffer) => createHash("sha256").update(body).digest("hex");


test.use({ trace: "off", video: "off", screenshot: "off", serviceWorkers: "block",
  storageState: { cookies: [], origins: [] }, acceptDownloads: false, ignoreHTTPSErrors: false });

for (const role of roles) test(`passive recovery feedback: ${role}`, async ({ page, context, browser }, info) => {
  let png: Buffer | undefined, captureUtc: string | undefined, buildIdSHA256 = "", captureRoot = "";
  let viewport = { width: 0, height: 0 }, requests = 0, pendingRoutes = 0, denied = 0, pageErrors = 0;
  let cdp: CDPSession | undefined, ledger: ReturnType<typeof newLedger> | undefined;
  let primary: unknown, hasPrimary = false, cleanupFailed = false, cdpClosed = false, redirect307 = false, inheritedFragment = false;
  const id = `${info.project.name}-${role}`;
  let phase = "SETUP";
  let measuredDocument: { width: number; height: number } | null = null;
  const onPageError = () => { ++pageErrors; };
  const onUnexpectedPage = () => { ledger?.unavailable(); };
  const onUnexpectedFrame = () => { ledger?.unavailable(); };
  const onSessionClose = () => { cdpClosed = true; ledger?.sessionClosed(); };
  const onRequest = (e: Parameters<ReturnType<typeof newLedger>["onRequest"]>[0]) => ledger?.onRequest(e);
  const onFinished = (e: { requestId: string }) => ledger?.finished(e);
  const onFailed = (e: { requestId: string }) => ledger?.failed(e);
  try {
  insist(info.retry === 0 && info.project.retries === 0 && info.project.use.baseURL === APP && browser.version() === process.env.ENTRY_NOTICE_BROWSER_VERSION
    && process.env.ENTRY_NOTICE_APP_HEAD === HEAD && process.env.ENTRY_NOTICE_APP_TREE === TREE
    && /^\d+$/.test(process.env.GITHUB_RUN_ID ?? "") && process.env.GITHUB_RUN_ATTEMPT === "1"
    && process.env.GITHUB_JOB === "entry-ui-feedback" && ["desktop", "mobile"].includes(info.project.name));
  buildIdSHA256 = buildDigest();
  viewport = info.project.name === "desktop" ? { width: 1440, height: 900 } : { width: 360, height: 640 };
  await page.setViewportSize(viewport);
  insist((await context.cookies()).length === 0 && context.pages().length === 1 && page.url() === "about:blank");
  page.on("pageerror", onPageError);
  await context.routeWebSocket(/.*/, socket => { ++denied; socket.close(); });
  await context.route("**/*", async route => {
    ++pendingRoutes;
    try {
      const request = route.request(), url = new URL(request.url());
      const allowedPath = ["/login", "/auth/invite/confirm", "/auth/invite/complete", "/favicon.ico"].includes(url.pathname)
        || url.pathname.startsWith("/_next/static/");
      if (++requests > 256 || request.method() !== "GET" || url.origin !== APP || url.username || url.password
          || !allowedPath || request.serviceWorker() || request.frame() !== page.mainFrame()) {
        ++denied; await route.abort("blockedbyclient"); return;
      }
      await route.continue();
    } catch { ++denied; await route.abort("blockedbyclient").catch(() => undefined); }
    finally { --pendingRoutes; }
  });
  cdp = await context.newCDPSession(page);
  cdp.on("close", onSessionClose);
  const rootFrame = (await cdp.send("Page.getFrameTree")).frameTree.frame.id;
  ledger = newLedger(role, rootFrame);
  cdp.on("Network.requestWillBeSent", onRequest);
  cdp.on("Network.loadingFinished", onFinished);
  cdp.on("Network.loadingFailed", onFailed);
  await cdp.send("Network.enable");
  context.on("page", onUnexpectedPage);
  page.on("frameattached", onUnexpectedFrame);
  captureRoot = ownedScratch(process.env, info.project.outputDir).output;
  if (role !== "login-unavailable") await page.addInitScript(({ origin, description }) => {
    if (window.top !== window || location.origin !== origin || location.pathname !== "/auth/invite/complete") return;
    const fields = new URLSearchParams(location.hash.slice(1));
    Object.defineProperty(window, "__entryNoticeInherited", { value: fields.size === 3
      && fields.get("error") === "access_denied" && fields.get("error_code") === "otp_expired"
      && fields.get("error_description") === description });
  }, { origin: APP, description: DESCRIPTION });
    const fragment = new URLSearchParams({ error: "access_denied", error_code: "otp_expired", error_description: DESCRIPTION });
    const entry = role === "login-unavailable" ? "/login?recoveryLink=unavailable"
      : `/auth/invite/confirm${role === "complete-generic" ? "?type=invite" : ""}#${fragment}`;
    phase = "DOCUMENT";
    const response = await page.goto(`${APP}${entry}`, { waitUntil: "load" });
    insist(response?.status() === 200);
    phase = "REDIRECT";
    if (role !== "login-unavailable") {
      const finalRequest = response!.request(), first = finalRequest.redirectedFrom(), redirect = await first?.response();
      const query = role === "complete-generic" ? "?recoveryLink=generic" : "";
      insist(first && redirect && redirect.status() === 307 && first.redirectedFrom() === null
        && finalRequest.redirectedTo() === null && await redirect.headerValue("location") === `${APP}/auth/invite/complete${query}`);
      insist(await page.evaluate(() => (window as Window & { __entryNoticeInherited?: unknown }).__entryNoticeInherited === true));
    }
    phase = "COPY";
    const expected = role === "complete-generic" ? GENERIC : UNAVAILABLE;
    const notice = role === "login-unavailable"
      ? page.getByRole("main").getByRole("alert")
      : page.getByRole("status");
    await expect(notice).toHaveText(expected);
    await expect(notice).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    phase = "GEOMETRY";
    const state = await page.evaluate(({ origin, expectedRole, expectedPath, expectedQuery, description }) => {
      const url = new URL(location.href), text = document.body.innerText;
      return { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight, pass: url.origin === origin && url.pathname === expectedPath && url.search === expectedQuery && url.hash === ""
        && document.querySelectorAll(`[role=${expectedRole}]`).length === 1
        && !/(?:access_token|refresh_token|token_hash|error_code|error_description|otp_expired|access_denied)/i.test(text)
        && !text.includes(description) && [...document.querySelectorAll("input")].every(input => input.value === "")
        && localStorage.length === 0 && sessionStorage.length === 0
        && document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight };
    }, { origin: APP, expectedRole: role === "login-unavailable" ? "alert" : "status",
      expectedPath: role === "login-unavailable" ? "/login" : "/auth/invite/complete",
      expectedQuery: role === "login-unavailable" ? "?recoveryLink=unavailable" : role === "complete-generic" ? "?recoveryLink=generic" : "",
      description: DESCRIPTION });
    measuredDocument = { width: state.width, height: state.height };
    insist(state.pass);
    phase = "NETWORK";
    await expect.poll(() => ledger!.snapshot().pending).toBe(0);
    insist(ledger!.snapshot().complete);
    insist(denied === 0 && pageErrors === 0 && pendingRoutes === 0 && page.frames().length === 1
      && context.pages().length === 1 && (await context.cookies()).length === 0);
    phase = "SCREENSHOT";
    captureUtc = new Date().toISOString();
    png = await page.screenshot({ fullPage: false, animations: "disabled", caret: "hide", scale: "css" });
    insist(png.length > 0 && png.length <= 8 * 1024 * 1024);
    redirect307 = role !== "login-unavailable";
    inheritedFragment = role !== "login-unavailable";
  } catch (error) { primary = error; hasPrimary = true; }
  finally {
    ledger?.beginClose();
    try { if (!page.isClosed()) await page.close(); } catch { cleanupFailed = true; }
    try { await context.close(); } catch { cleanupFailed = true; }
    if (cdp && !cdpClosed) { try { await cdp.detach(); } catch { cleanupFailed = true; } }
    try { page.off("pageerror", onPageError); } catch { cleanupFailed = true; }
    try { page.off("frameattached", onUnexpectedFrame); } catch { cleanupFailed = true; }
    try { context.off("page", onUnexpectedPage); } catch { cleanupFailed = true; }
    if (cdp) {
      try { cdp.off("Network.requestWillBeSent", onRequest); } catch { cleanupFailed = true; }
      try { cdp.off("Network.loadingFinished", onFinished); } catch { cleanupFailed = true; }
      try { cdp.off("Network.loadingFailed", onFailed); } catch { cleanupFailed = true; }
      try { cdp.off("close", onSessionClose); } catch { cleanupFailed = true; }
    }
  }
  try {
    if (hasPrimary) throw primary;
    phase = "CLOSE";
    const measured = ledger!.snapshot();
    insist(!cleanupFailed && measured.complete && cdpClosed && page.isClosed() && context.pages().length === 0
      && pendingRoutes === 0 && denied === 0 && pageErrors === 0 && buildDigest() === buildIdSHA256 && png && captureUtc);
    const metadata = { schemaVersion: 1, kind: "ENTRY_NOTICE_CAPTURE", candidateHead: HEAD, candidateTree: TREE, buildIdSHA256,
      runId: process.env.GITHUB_RUN_ID, attempt: 1, job: "entry-ui-feedback", toolingHead: process.env.GITHUB_SHA,
      role, id, viewport, fullViewport: true, server: "next start", synthetic: true, dataPolicy: "synthetic-no-pii",
      sourceMode: "EXACT_APP_SEPARATE_TEST_TOOLING", browserVersion: browser.version(), captureUtc,
      pngBytes: png!.length, pngSHA256: sha(png!), browserAuthRequests: measured.auth, observedRequests: measured.requests,
      foreignRequests: measured.foreign, observedDocuments: measured.docs, observedRedirects: measured.redirects,
      contextClosed: true, cdpClosed, pendingRequests: measured.pending, redirect307, inheritedFragment,
      browserReceiptSHA256: process.env.ENTRY_NOTICE_BROWSER_RECEIPT_SHA256, outputOwnerSHA256: process.env.ENTRY_NOTICE_OUTPUT_OWNER_SHA256 };
    phase = "WRITE";
    writeFrame(process.env, captureRoot, id, png!, metadata);
  } catch (error) {
    try { recordCaseFailure(process.env, id, phase, viewport.width > 0 ? viewport : null, measuredDocument); }
    catch { /* The original native assertion remains authoritative. */ }
    throw error;
  } finally { png?.fill(0); }
});
