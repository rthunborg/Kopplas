/**
 * Story 3.2 — CRM tenant-admin UX E2E (browser journeys) against the REAL app + local
 * Supabase stack + the two-tenant fixture (with seeded CRM rows). Run by the `e2e` CI job.
 *
 * COVERAGE (Story 3.2 Test Requirements / AC1-AC7):
 *   AC1 → /customers renders the populated list; search/filter narrows it; no-results state.
 *   AC4 → creating a customer via the dialog persists (round-trips createCustomer 3.1).
 *   AC3 → a validation failure shows a FIELD-ASSOCIATED error + summary and PRESERVES input.
 *   AC6 → the shell shows exactly the active manifest nav and none of the deferred labels.
 *   AC5 → anonymous /customers and /customers/<id> redirect to /login.
 *   P0  → the /customers LIST never contains a personnummer; the detail shows it masked.
 *
 * Reuses the `signIn`/`waitForHydrated` helpers (client islands must be HYDRATED before
 * interaction — poll for `__react*` keys; clicking pre-hydration native-submits).
 */
import { test as base, expect, type CDPSession, type Frame, type Page, type Locator, type Route, type Request as BrowserRequest } from "@playwright/test";
// Optional local attachment to the resource-guard-owned browser; CI retains its normal fixture.
const test = process.env.E2E_CDP_ENDPOINT ? base.extend({
  browser: [async ({ playwright }, use) => {
    const endpoint = new URL(process.env.E2E_CDP_ENDPOINT!);
    if (endpoint.hostname !== "127.0.0.1") throw new Error("Local owned browser endpoint required");
    const browser = await playwright.chromium.connectOverCDP(endpoint.href);
    await use(browser);
    await browser.close(); // Disconnects this client; lifecycle remains with the root guard.
  }, {scope: "worker"}],
}) : base;
import {
  closeSync, existsSync, linkSync, lstatSync, openSync,
  readFileSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { expectActiveAdminNavigation } from "../support/active-admin-navigation";
import { adminExec, adminQuery, closeAdminPool } from "../../factories/admin-sql";
import { createTwoTenantFixture, cleanupFixture, adminInsertCustomer, adminInsertFacility, adminInsertContact } from "../../factories/tenants";

interface CrmFixture {
  readonly tenantA: { readonly name: string };
  readonly adminA: { readonly email: string; readonly password: string };
  readonly crm: {
    readonly company: { readonly id: string; readonly displayName: string; readonly orgNr: string };
    readonly private: {
      readonly id: string;
      readonly displayName: string;
      readonly personnummer: string;
    };
    readonly facilityId: string;
  };
}

const fixture: CrmFixture = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "tests", "e2e", ".auth", "fixture.json"),
    "utf8",
  ),
);

/** Poll for React hydration before interacting (see auth spec for rationale). */
async function waitForHydrated(locator: Locator): Promise<void> {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(
    (el) =>
      new Promise<void>((resolve) => {
        const ready = () => Object.keys(el).some((k) => k.startsWith("__react"));
        const tick = () => (ready() ? resolve() : requestAnimationFrame(tick));
        tick();
      }),
  );
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Logga in" });
  await waitForHydrated(submit);
  await page.getByLabel("E-post").fill(email);
  await page.getByLabel("Lösenord").fill(password);
  await submit.click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function openPhoneNavigation(page: Page): Promise<void> {
  const trigger=page.getByRole("button",{name:"Öppna meny",exact:true});
  if(await trigger.isVisible()) { await waitForHydrated(trigger); await trigger.click(); }
}

const DEFERRED_LABELS = [
  "Pilotstöd",
  "Migrering",
  "Fortnox",
  "Leverantör",
  "Uthyrning",
  "Tillgångar",
];

test.describe("CRM tenant-admin UX (Story 3.2 E2E)", () => {
  test("[P0] E35-6-T-error-retry CustomerList retries a failed read through the real Försök igen link", async ({ page }) => {
    const started = performance.now();
    const control = path.resolve("test-results/private/crm-read-fetch-fault.json");
    const runId = process.env.E2E_JOB_EVENTS_FETCH_FAULT_RUN_ID;
    if (process.env.E2E_CRM_READ_FAULT_CONTROL !== control
      || !runId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(runId)) {
      throw new Error("CRM read fault requires this runner's fresh preload");
    }

    const isolated = await createTwoTenantFixture();
    let ownedControl: string | undefined;
    let hold: { held: string; release: string } | undefined;
    let released = false;
    let releasePublished = false;
    let releaseDeadline = 0;
    let retryFinished: Promise<boolean> | undefined;
    let retryObserved = false;
    let retryConfirmed = false;
    let confirmationFailure: { error: unknown } | undefined;
    let selectedRetry: BrowserRequest | undefined;
    const retryCompletions = new WeakMap<BrowserRequest, boolean>();
    const retryStage = { responseSeen: false, responseOk: false, finished: false };
    let testFailed = false;
    let customersUrl: ((url: URL) => boolean) | undefined;
    let sequence = 0;
    const stamp = () => ({ sequence: ++sequence, elapsed: Math.round(performance.now() - started) });
    const ledger: Partial<Record<"click" | "request" | "commit" | "held" | "signal" | "sample" | "release" | "fence" | "terminal", ReturnType<typeof stamp>>> = {};
    let ambiguous = false;
    const ambiguityBits = {
      otherCustomersGet: 1, additionalNavigation: 2, invalidNavigation: 4, unrequestedCommit: 8,
      repeatedCommit: 16, unfencedCommit: 32, unexpectedCommitLocation: 64, repeatedTerminal: 128,
    } as const;
    type Ambiguity = keyof typeof ambiguityBits;
    let firstAmbiguity: { cause: Ambiguity; sequence: number } | undefined;
    let ambiguityMask = 0;
    function markAmbiguous(cause: Ambiguity) {
      ambiguous = true;
      // Preserve the existing ledger numbering. Never retain request or frame data.
      firstAmbiguity ??= { cause, sequence };
      ambiguityMask |= ambiguityBits[cause];
    }
    let gap = false;
    let earlyTable = false;
    let requestFailed = false;
    let clickStarted = false;
    let observedRequest: BrowserRequest | undefined;
    let binding: Awaited<ReturnType<Page["exposeBinding"]>> | undefined;
    let init: Awaited<ReturnType<Page["addInitScript"]>> | undefined;
    let popup: Page | undefined;
    let popupSerial = 0;
    const mainFrame = page.mainFrame();
    type Signal = { id: string; serial: number; retired: boolean; present: boolean; seen: boolean };
    type Challenge = { phase: "overlap" | "held" | "after"; nonce: string };
    type ObserverWindow = typeof window & {
      __crmDocument: string;
      __crmReport: (signal: Signal) => Promise<number>;
      __crmSample: () => Promise<number>;
      __crmStop: () => void;
    };
    type PopupWindow = typeof window & {
      __crmMirror: {
        drain: (challenge: Challenge) => Challenge & { id: string; serial: number; live: boolean; seen: boolean };
        final: () => { retired: boolean; changed: boolean; seen: boolean };
        stop: () => void;
      };
    };
    const epochs: { id: string; born: ReturnType<typeof stamp>; serial: number; retired: boolean; present: boolean;
      end?: ReturnType<typeof stamp>; firstTable?: ReturnType<typeof stamp> }[] = [];
    async function bounded<T>(pending: Promise<T>, deadline: number): Promise<T> {
      const timer = new AbortController();
      try {
        const value = await Promise.race([
          pending,
          sleep(Math.max(1, Math.ceil(deadline - performance.now())), undefined, { signal: timer.signal })
            .then((): never => { throw new Error("CRM observation deadline"); }),
        ]);
        if (performance.now() >= deadline) throw new Error("CRM observation deadline");
        return value;
      } finally { timer.abort(); }
    }
    // Playwright reports both new documents and same-document history changes
    // through framenavigated. Observe both streams in delivery order, without
    // adding stamps or retaining protocol payloads in the failure report.
    const navigation = { documents: 0, within: 0, playwright: 0, invalid: false, loaderMatches: false };
    let opening: Promise<CDPSession> | undefined;
    let destination = "";
    let rootId = "", initialLoader = "", successorLoader = "";
    function invalidateNavigation() { navigation.invalid = true; }
    async function readRoot(cdp: CDPSession) {
      const { frameTree } = await cdp.send("Page.getFrameTree");
      if (frameTree.childFrames?.length) invalidateNavigation();
      return frameTree.frame;
    }
    type Root = Awaited<ReturnType<typeof readRoot>>;
    function exactRoot(frame: Root) {
      return !!rootId && frame.id === rootId && frame.parentId === undefined && !!frame.loaderId
        && frame.url === destination && !frame.urlFragment && !frame.unreachableUrl
        && frame.securityOrigin === new URL(destination).origin;
    }
    function betweenDocuments() {
      return clickStarted && !!ledger.request && released && !!ledger.fence
        && epochs.length === 1 && epochs[0].retired && !!epochs[0].end && !epochs[0].firstTable;
    }
    function afterTerminal() {
      // The exact requestfinished event must already exist. Its matching
      // successful response and finished() are checked again at finalization.
      return !!ledger.terminal && sequence === 13 && !!selectedRetry && selectedRetry === observedRequest
        && retryCompletions.get(selectedRetry) === true && !requestFailed && !!successorLoader
        && !!ledger.commit && epochs.length === 2 && !!epochs[1].firstTable && !epochs[1].retired;
    }
    function recordDocument({ frame, type }: { frame: Root; type: string }) {
      navigation.documents = Math.min(2, navigation.documents + 1);
      if (navigation.documents !== 1 || !betweenDocuments() || type !== "Navigation"
        || !exactRoot(frame) || frame.loaderId === initialLoader) return invalidateNavigation();
      successorLoader = frame.loaderId;
    }
    function recordHistory(event: { frameId: string; url: string; navigationType: string }) {
      navigation.within = Math.min(2, navigation.within + 1);
      if (navigation.within !== 1 || !afterTerminal() || event.frameId !== rootId
        || event.navigationType !== "historyApi" || event.url !== destination) invalidateNavigation();
    }
    async function observeNavigation(cdp: CDPSession) {
      cdp.on("close", invalidateNavigation);
      cdp.on("Page.frameAttached", invalidateNavigation);
      cdp.on("Page.frameDetached", invalidateNavigation);
      cdp.on("Page.documentOpened", invalidateNavigation);
      cdp.on("Page.frameNavigated", recordDocument);
      cdp.on("Page.navigatedWithinDocument", recordHistory);
      await cdp.send("Page.enable");
      const initial = await readRoot(cdp);
      rootId = initial.id;
      initialLoader = initial.loaderId;
      if (!exactRoot(initial) || navigation.invalid) throw new Error("CRM initial frame unavailable");
    }
    async function stopNavigation(cdp: CDPSession) {
      try {
        cdp.off("close", invalidateNavigation);
        cdp.off("Page.frameAttached", invalidateNavigation);
        cdp.off("Page.frameDetached", invalidateNavigation);
        cdp.off("Page.documentOpened", invalidateNavigation);
        cdp.off("Page.frameNavigated", recordDocument);
        cdp.off("Page.navigatedWithinDocument", recordHistory);
      } finally { await cdp.detach(); }
    }
    async function installObservation() {
      binding = await page.exposeBinding("__crmReport", ({ frame }, signal: Signal) => {
        if (frame !== mainFrame) { gap = true; return 0; }
        if (signal.serial === 1) {
          if (epochs.length && (epochs.length !== 1 || epochs[0].id === signal.id || !epochs[0].retired
            || !ledger.request || !ledger.fence || !released || navigation.documents !== 1 || navigation.playwright !== 1)) gap = true;
          epochs.push({ id: signal.id, born: stamp(), serial: 0, retired: false, present: false });
        }
        const current = epochs.at(-1);
        if (!current || signal.id !== current.id || current.retired || signal.serial !== current.serial + 1) {
          gap = true;
          return 0;
        }
        current.serial = signal.serial;
        current.retired = signal.retired;
        current.present = signal.present;
        if (signal.retired) {
          current.end = stamp();
          if (!ledger.fence || !released || epochs.length !== 1) gap = true;
        }
        if (signal.seen) current.firstTable ??= stamp();
        if ((epochs.length === 1 || !ledger.fence) && (signal.present || signal.seen)) earlyTable = true;
        return epochs.length;
      });
      init = await page.addInitScript(() => {
        if (window !== window.top) return;
        const host = window as ObserverWindow;
        const selector = '[data-testid="customers-table-body"]';
        let serial = 0, present = false, seen = false, retired = false;
        const id = host.__crmDocument = crypto.randomUUID();
        const report = () => host.__crmReport({ id, serial: ++serial, retired, present, seen });
        const contains = (node: Node) => node instanceof Element && (node.matches(selector) || !!node.querySelector(selector));
        function inspect(records: MutationRecord[]) {
          const previous = present, alreadySeen = seen;
          present = !!document.querySelector(selector);
          // A table inserted and removed (or renamed) in one task still counts.
          seen ||= present || records.some(record => record.oldValue === "customers-table-body"
            || Array.from(record.addedNodes).some(contains) || Array.from(record.removedNodes).some(contains));
          if (previous !== present || alreadySeen !== seen) void report();
        }
        const observer = new MutationObserver(inspect);
        observer.observe(document, { subtree: true, childList: true, attributeFilter: ["data-testid"], attributeOldValue: true });
        present = seen = !!document.querySelector(selector);
        void report();
        host.__crmSample = () => { inspect(observer.takeRecords()); return report(); };
        const retire = () => { inspect(observer.takeRecords()); retired = true; void report(); };
        window.addEventListener("pagehide", retire, { once: true });
        host.__crmStop = () => {
          observer.disconnect();
          window.removeEventListener("pagehide", retire);
          Reflect.deleteProperty(host, "__crmDocument");
          Reflect.deleteProperty(host, "__crmSample");
          Reflect.deleteProperty(host, "__crmStop");
        };
      });
    }
    // The popup owns its observer and both drains. Neither depends on a
    // pending navigation scheduling another evaluation in the outgoing page.
    async function installMirror(helper: Page) {
      if (await helper.opener() !== page || helper.url() !== "about:blank") throw new Error("CRM observer opener");
      await helper.evaluate(id => {
        const target = window.opener as ObserverWindow | null;
        if (!target || target.__crmDocument !== id) throw new Error("CRM initial document");
        const doc = target.document;
        const selector = '[data-testid="customers-table-body"]';
        let serial = 0, seen = false, retired = false, stopped = false;
        // The nodes live in the opener's realm, so instanceof Element is incorrect here.
        const contains = (node: Node) => node.nodeType === 1 &&
          ((node as Element).matches(selector) || !!(node as Element).querySelector(selector));
        function inspect(records: MutationRecord[]) {
          seen ||= !!doc.querySelector(selector) || records.some(record => record.oldValue === "customers-table-body"
            || Array.from(record.addedNodes).some(contains) || Array.from(record.removedNodes).some(contains));
        }
        const observer = new MutationObserver(inspect);
        observer.observe(doc, { subtree: true, childList: true, attributeFilter: ["data-testid"], attributeOldValue: true });
        const retire = () => { retired = true; inspect(observer.takeRecords()); };
        target.addEventListener("pagehide", retire, { once: true });
        const live = () => !stopped && !retired && !target.closed && window.opener === target
          && target.document === doc && doc.defaultView === target && target.__crmDocument === id;
        (window as PopupWindow).__crmMirror = {
          drain(challenge) {
            const before = live();
            inspect(observer.takeRecords());
            return { ...challenge, id, serial: ++serial, live: before && live(), seen };
          },
          final() {
            inspect(observer.takeRecords());
            return { retired, changed: target.document !== doc, seen };
          },
          stop() {
            stopped = true;
            observer.disconnect();
            if (!retired && !target.closed && target.document === doc) target.removeEventListener("pagehide", retire);
          },
        };
      }, epochs[0].id);
    }
    function requireInitial(phase: Challenge["phase"]) {
      if (!popup || popup.isClosed() || mainFrame !== page.mainFrame() || epochs.length !== 1 || epochs[0].retired
        || ledger.commit || navigation.invalid || ambiguous || gap || earlyTable || requestFailed || performance.now() >= releaseDeadline) {
        throw new Error("CRM initial observer lost");
      }
      if (phase === "overlap") return;
      const after = phase === "after";
      if (!hold || !ledger.request || !ledger.held || !selectedRetry || selectedRetry !== observedRequest
        || readControl(control) !== ownedControl || readControl(hold.held) !== "held"
        || readControl(hold.release) !== (after ? "release" : undefined) || releasePublished !== after
        || released !== after || (!after && !!ledger.terminal)) throw new Error("CRM retry boundary changed");
    }
    async function challenge(helper: Page, phase: Challenge["phase"], deadline: number) {
      requireInitial(phase);
      const query: Challenge = { phase, nonce: crypto.randomUUID() };
      const ack = await bounded(helper.evaluate(q => (window as PopupWindow).__crmMirror.drain(q), query), deadline);
      earlyTable ||= ack.seen;
      if (!ack.live || ack.id !== epochs[0].id || ack.serial !== popupSerial + 1
        || ack.nonce !== query.nonce || ack.phase !== phase) gap = true;
      requireInitial(phase);
      popupSerial = ack.serial;
    }
    async function sampleDocument() {
      const observed = await page.evaluate(() => (window as ObserverWindow).__crmSample());
      if (!observed || observed !== epochs.length || epochs.at(-1)?.retired || gap) throw new Error("CRM document observation gap");
      return observed;
    }
    function recordRequest(request: BrowserRequest) {
      if (!clickStarted || isPrefetch(request)) return;
      const url = new URL(request.url());
      if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) {
        if (request.method() === "GET" && customersUrl?.(url)) markAmbiguous("otherCustomersGet");
        return;
      }
      if (observedRequest || request.resourceType() !== "document" || request.method() !== "GET"
        || !customersUrl?.(url) || url.search || url.hash || request.redirectedFrom()) {
        markAmbiguous(observedRequest ? "additionalNavigation" : "invalidNavigation");
        return;
      }
      observedRequest = request;
      ledger.request = stamp();
    }
    function recordCommit(frame: Frame) {
      if (!clickStarted || frame !== page.mainFrame()) return;
      navigation.playwright = Math.min(3, navigation.playwright + 1);
      if (frame !== mainFrame || frame.url() !== destination
        || !(navigation.playwright === 1 ? betweenDocuments() : navigation.playwright === 2 && afterTerminal())) {
        invalidateNavigation();
      }
      if (!ledger.request || ledger.commit || !ledger.fence || !released || !customersUrl?.(new URL(frame.url()))) {
        markAmbiguous(!ledger.request ? "unrequestedCommit" : ledger.commit ? "repeatedCommit"
          : !ledger.fence || !released ? "unfencedCommit" : "unexpectedCommitLocation");
      }
      ledger.commit ??= stamp();
    }
    function recordRetryFinished(request: BrowserRequest) {
      if (request !== observedRequest) return;
      if (ledger.terminal) markAmbiguous("repeatedTerminal");
      ledger.terminal = stamp();
      retryCompletions.set(request, released);
    }
    function recordRetryFailed(request: BrowserRequest) {
      if (request !== observedRequest) return;
      requestFailed = true;
      ledger.terminal = stamp();
    }
    function isPrefetch(request: BrowserRequest) {
      const headers = request.headers();
      return Boolean(headers["next-router-prefetch"] || headers["next-router-segment-prefetch"]
        || headers.purpose?.includes("prefetch") || headers["sec-purpose"]?.includes("prefetch"));
    }
    async function blockPrefetch(route: Route) {
      const request = route.request();
      if (request.method() === "GET" && isPrefetch(request)) await route.abort("blockedbyclient");
      else await route.fallback();
    }
    function readControl(file: string): string | undefined {
      try {
        const stat = lstatSync(file);
        if (!stat.isFile() || stat.size > 2048) throw new Error("CRM read fault control ownership changed");
        return readFileSync(file, "utf8");
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      }
    }
    function removeOwned(file: string, contents: string) {
      const current = readControl(file);
      if (current === undefined) return;
      if (current !== contents) throw new Error("CRM read fault control ownership changed");
      rmSync(file);
    }
    function publish(file: string, contents: string, previous?: string) {
      const temporary = `${file}.${runId}.${crypto.randomUUID()}.tmp`;
      const fd = openSync(temporary, "wx", 0o600);
      try {
        try { writeFileSync(fd, contents); }
        finally { closeSync(fd); }
        if (previous === undefined) {
          linkSync(temporary, file); // Publish atomically without replacing an existing control.
        } else {
          if (readControl(file) !== previous) throw new Error("CRM read fault control ownership changed");
          renameSync(temporary, file);
        }
      } finally {
        rmSync(temporary, { force: true });
      }
    }
    function arm(outcome: "error" | "hold") {
      const attemptId = crypto.randomUUID();
      const expiresAt = Date.now() + 60_000;
      const contents = JSON.stringify({ schemaVersion: 1, runId, attemptId, actorUserId: isolated.adminA.id, outcome, expiresAt });
      publish(control, contents, ownedControl);
      ownedControl = contents;
      const prefix = `${control}.${runId}.${attemptId}`;
      return { held: `${prefix}.held`, release: `${prefix}.release` };
    }
    function releaseHold(attempt: NonNullable<typeof hold>, deliberate = false) {
      if (readControl(attempt.held) !== "held") throw new Error("CRM retry read was not held");
      publish(attempt.release, "release");
      releasePublished = true;
      ledger.release = stamp();
      // The preload starts its 15s clock after claiming the hold. Our stricter
      // bound starts before arming. Cleanup never earns deliberate-release credit.
      released = deliberate && performance.now() < releaseDeadline;
    }
    try {
      const marker = `35.6 list retry ${crypto.randomUUID()}`;
      const customerId = await adminInsertCustomer({ tenant_id: isolated.tenantA.id, customer_type: "company", display_name: marker, org_nr: "556677-8899" });
      const foreignMarker = `35.6 foreign ${crypto.randomUUID()}`;
      await adminInsertCustomer({ tenant_id: isolated.tenantB.id, customer_type: "company", display_name: foreignMarker, org_nr: "556677-8899" });
      const snapshot = () => adminQuery("select id, tenant_id, display_name, archived_at from public.customers where tenant_id = $1 order by id", [isolated.tenantA.id]);
      const before = await snapshot();
      const audits = () => adminQuery("select id from public.audit_events where tenant_id = $1 and target_type = 'customer' order by id", [isolated.tenantA.id]);
      const beforeAudits = await audits();
      // No browser response substitution: the production server's cookie-bound
      // customer SELECT receives a genuine dependency error for this subject only.
      arm("error");
      await signIn(page, isolated.adminA.email, isolated.adminA.password);
      const appOrigin = new URL(page.url()).origin;
      destination = appOrigin + "/customers";
      customersUrl = url => url.origin === appOrigin && url.pathname === "/customers";
      // Keep background prefetch from claiming the navigation's server-read hold.
      await page.route(customersUrl, blockPrefetch);
      await installObservation();
      await page.goto("/customers");
      const failure = page.getByTestId("customers-failed");
      await expect(failure).toContainText("Kundlistan kunde inte läsas in.");
      await expect(page.getByTestId("customers-empty")).toHaveCount(0);
      await expect(page.getByTestId("customers-no-results")).toHaveCount(0);
      await expect(page.getByTestId("customers-table-body")).toHaveCount(0);
      expect(await page.content()).not.toContain(marker);
      expect(await page.content()).not.toContain(foreignMarker);
      expect(await page.content()).not.toContain(fixture.crm.private.personnummer);
      const retry = failure.getByRole("link", { name: "Försök igen", exact: true });
      await expect(retry).toHaveAttribute("href", "/customers");
      await waitForHydrated(retry);

      expect(await sampleDocument()).toBe(1);
      expect(earlyTable).toBe(false);
      const [helper] = await Promise.all([
        page.waitForEvent("popup", { timeout: 4_000 }).then(opened => { popup = opened; return opened; }),
        page.evaluate(() => { window.open("about:blank", "_blank"); }),
      ]);
      releaseDeadline = performance.now() + 15_000;
      opening = page.context().newCDPSession(page);
      const cdp = await bounded(opening, releaseDeadline);
      await bounded(observeNavigation(cdp), releaseDeadline);
      await bounded(installMirror(helper), releaseDeadline);
      await challenge(helper, "overlap", releaseDeadline);
      expect(await bounded(sampleDocument(), releaseDeadline)).toBe(1);
      requireInitial("overlap");
      const attempt = arm("hold");
      hold = attempt;
      page.on("request", recordRequest);
      page.on("framenavigated", recordCommit);
      page.on("requestfinished", recordRetryFinished);
      page.on("requestfailed", recordRetryFailed);
      retryFinished = page.waitForRequest(request => clickStarted && request.isNavigationRequest()
        && request.frame() === page.mainFrame() && request.method() === "GET"
        && customersUrl?.(new URL(request.url())) === true && !isPrefetch(request), { timeout: 15_000 })
        .then(async request => {
          selectedRetry = request;
          retryObserved = true;
          const response = await request.response();
          if (!response) return false;
          retryStage.responseSeen = true;
          retryStage.responseOk = response.ok();
          retryStage.finished = await response.finished() === null;
          // Headers may arrive during the hold. Credit only the exact terminal event.
          retryConfirmed = retryCompletions.get(request) === true && retryStage.responseOk && retryStage.finished;
          return retryStage.finished;
        }).catch(() => false);
      expect(existsSync(attempt.held)).toBe(false);
      expect(existsSync(attempt.release)).toBe(false);
      ledger.click = stamp();
      clickStarted = true;
      await retry.click({ noWaitAfter: true });
      const failures: Error[] = [];
      // Share one deadline across waits. Once a boundary fails, later reads
      // are diagnostic only. Reserve time for snapshots and owned teardown.
      let checkBy = started + test.info().timeout - 10_000;
      const remaining = (deadline = checkBy) => ({
        timeout: Math.max(1, Math.min(15_000, Math.floor(Math.min(checkBy, deadline) - performance.now()))),
      });
      function fail(boundary: string) {
        failures.push(new Error(boundary));
        checkBy = Math.min(checkBy, performance.now() + 4_000);
      }
      async function verify(boundary: string, check: () => Promise<void>) {
        try { await check(); }
        catch { fail(boundary); }
      }
      await verify("held observation", async () => {
        await expect.poll(() => retryObserved, remaining(releaseDeadline)).toBe(true);
        await expect.poll(() => readControl(attempt.held) === "held", remaining(releaseDeadline)).toBe(true);
        ledger.held = stamp();
        expect(selectedRetry).toBe(observedRequest);
        expect(ambiguous || !!ledger.terminal).toBe(false);
        const bound = Math.min(checkBy, releaseDeadline);
        ledger.signal = stamp();
        await challenge(helper, "held", bound);
        requireInitial("held");
        ledger.sample = stamp();
        releaseHold(attempt, true);
        // Publish immediately. A fresh nonce must drain the same original
        // document again before retirement and inside the original deadline.
        await challenge(helper, "after", bound);
        requireInitial("after");
        ledger.fence = stamp();
        expect(released && !earlyTable && !gap).toBe(true);
      });
      if (!releasePublished && readControl(attempt.held) === "held") releaseHold(attempt);
      await verify("rendered retry", async () => {
        await expect(page).toHaveURL(/\/customers$/, remaining());
        await expect(page.getByTestId("customers-failed")).toHaveCount(0, remaining());
        await expect(page.getByTestId("customers-empty")).toHaveCount(0, remaining());
        await expect(page.getByTestId("customers-no-results")).toHaveCount(0, remaining());
        const customerLink = page.getByTestId("customers-table-body").getByRole("link", { name: marker, exact: true });
        await expect(customerLink).toHaveAttribute("href", `/customers/${customerId}`, remaining());
        await expect(customerLink).toBeVisible(remaining());
      });
      try {
        if (!released || requestFailed) throw new Error("CRM retry cannot qualify");
        await expect.poll(() => retryConfirmed, { ...remaining(), message: "The actual retry navigation must finish successfully after release" }).toBe(true);
      } catch (error) {
        confirmationFailure = { error };
        const terminal = selectedRetry && retryCompletions.get(selectedRetry);
        test.info().annotations.push({
          type: "crm-retry-confirmation-failed",
          description: JSON.stringify({ selected: retryObserved, ...retryStage,
            requestFinished: terminal === undefined ? "unobserved" : terminal ? "after-release" : "before-release" }),
        });
      }
      if (confirmationFailure) fail("terminal confirmation");
      await verify("row count", async () => { await expect(page.getByTestId("customers-table-body").getByRole("link")).toHaveCount(1, remaining()); });
      await verify("company boundary", async () => { expect(await page.content()).not.toContain(foreignMarker); });
      await verify("private field", async () => { expect(await page.content()).not.toContain(fixture.crm.private.personnummer); });
      await verify("durable rows", async () => { expect(await snapshot()).toEqual(before); });
      await verify("audit events", async () => { expect(await audits()).toEqual(beforeAudits); });
      await verify("document transition", async () => {
        expect(await sampleDocument()).toBe(2);
        expect(popupSerial).toBe(3);
        const mirror = await bounded(helper.evaluate(() => (window as PopupWindow).__crmMirror.final()), checkBy);
        expect(mirror).toEqual({ retired: true, changed: true, seen: false });
        expect(epochs[0]?.retired && epochs[1]?.present).toBe(true);
        // A within-document event carries no loader. Re-read the main frame
        // independently and require the one initialized successor to remain live.
        const final = await bounded(readRoot(cdp), checkBy);
        navigation.loaderMatches = !!successorLoader && final.loaderId === successorLoader;
        expect(exactRoot(final) && navigation.loaderMatches && page.mainFrame() === mainFrame
          && !navigation.invalid && navigation.documents === 1 && epochs.length === 2
          && !epochs[1].retired && epochs[1].present && retryConfirmed).toBe(true);
        const unchangedHistory = navigation.within === 1 && navigation.playwright === 2
          && ambiguityMask === ambiguityBits.repeatedCommit && firstAmbiguity?.cause === "repeatedCommit"
          && firstAmbiguity.sequence === 13 && afterTerminal();
        const ordinary = navigation.within === 0 && navigation.playwright === 1 && !ambiguous && ambiguityMask === 0;
        expect(!!ledger.commit && !!ledger.fence && (ordinary || unchangedHistory) && !gap && !earlyTable && !requestFailed).toBe(true);
        expect(observedRequest).toBe(selectedRetry);
      });
      if (failures.length) throw new AggregateError(failures, failures.map(failure => failure.message).join(", "));
    } catch (error) {
      testFailed = true;
      test.info().annotations.push({ type: "crm-retry-boundaries", description: JSON.stringify({
        ledger, epochs: epochs.map(({ id, ...epoch }) => ({ ...epoch, initial: id === epochs[0].id })),
        navigation, popupSerial, gap, earlyTable, ambiguous, firstAmbiguity, ambiguityMask, requestFailed, released, ...retryStage,
      }) });
      throw error;
    } finally {
      page.off("request", recordRequest);
      page.off("framenavigated", recordCommit);
      page.off("requestfinished", recordRetryFinished);
      page.off("requestfailed", recordRetryFailed);
      const cleanupErrors: unknown[] = [];
      const failedSteps: string[] = [];
      async function cleanup(step: string, run: () => void | Promise<void>) {
        try { await run(); }
        catch (error) { cleanupErrors.push(error); failedSteps.push(step); }
      }
      await cleanup("release hold", () => {
        if (hold && retryFinished && !releasePublished && readControl(hold.held) === "held") releaseHold(hold);
      });
      let disarmed = false;
      await cleanup("disarm control", () => {
        if (ownedControl !== undefined) removeOwned(control, ownedControl);
        disarmed = true;
      });
      const pendingSession = opening;
      if (pendingSession) await cleanup("detach navigation observer", () =>
        bounded(pendingSession.then(stopNavigation), performance.now() + 1_000));
      const closePage = testFailed || !disarmed || !retryConfirmed || confirmationFailure !== undefined;
      const settlement = cleanup("settle retry", async () => {
        if (!closePage || page.isClosed()) return;
        // Cancel browser work promptly. The preload bounds any claimed server hold to 15 seconds.
        const timer = new AbortController();
        try {
          const closed = await Promise.race([
            page.close().then(() => true),
            sleep(1_000, false, { signal: timer.signal }),
          ]);
          if (!closed) throw new Error("CRM retry page closure did not settle");
        } finally { timer.abort(); }
      });
      // Start fixture cleanup even if page closure stalls or fails.
      const fixtureCleanup = cleanup("clean fixture", () => cleanupFixture(isolated));
      const helper = popup;
      if (helper && !helper.isClosed()) {
        await cleanup("disconnect popup observer", () =>
          bounded(helper.evaluate(() => (window as PopupWindow).__crmMirror?.stop()), performance.now() + 1_000));
        await cleanup("close observer popup", () => bounded(helper.close(), performance.now() + 1_000));
      }
      await settlement;
      await cleanup("remove held marker", () => { if (hold) removeOwned(hold.held, "held"); });
      await cleanup("remove release marker", () => { if (hold && releasePublished) removeOwned(hold.release, "release"); });
      await cleanup("remove document observer", async () => {
        if (page.isClosed()) return;
        await page.evaluate(() => (window as ObserverWindow).__crmStop?.());
        await init?.dispose();
        await binding?.dispose();
      });
      await cleanup("remove prefetch route", async () => {
        if (!closePage && customersUrl && !page.isClosed()) await page.unroute(customersUrl, blockPrefetch);
      });
      await fixtureCleanup;
      if (cleanupErrors.length > 0) {
        const description = failedSteps.join(", ");
        if (testFailed) test.info().annotations.push({ type: "crm-read-fault-cleanup-failed", description });
        else if (cleanupErrors.length === 1) throw cleanupErrors[0];
        else throw new AggregateError(cleanupErrors, "CRM read fault cleanup failed (" + description + ")");
      }
    }
  });

  test("AC5: an anonymous visitor to /customers and /customers/<id> is redirected to /login", async ({
    page,
  }) => {
    await page.goto("/customers");
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await page.goto(`/customers/${fixture.crm.company.id}`);
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });

  test("AC1: /customers renders the populated list; search narrows it; no-results state appears", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/customers");

    await expect(page.getByRole("heading", { name: "Kunder", level: 1 })).toBeVisible();
    // Both seeded customers are present in the populated list.
    await expect(page.getByTestId("customers-table-body").getByRole("link", { name: fixture.crm.company.displayName, exact: true })).toBeVisible();
    await expect(page.getByTestId("customers-table-body").getByRole("link", { name: fixture.crm.private.displayName, exact: true })).toBeVisible();

    // Search narrows to the company by name.
    const search = page.getByLabel("Sök kund");
    await waitForHydrated(search);
    await search.fill(fixture.crm.company.displayName);
    await expect(page.getByTestId("customers-table-body").getByRole("link", { name: fixture.crm.company.displayName, exact: true })).toBeVisible();
    await expect(page.getByText(fixture.crm.private.displayName)).toHaveCount(0);

    // A non-matching search reaches the DISTINCT no-results state.
    await search.fill("zzz-no-such-customer-zzz");
    await expect(page.getByTestId("customers-no-results")).toBeVisible();
  });

  test("AC1 search by org_nr: the company is findable by its org number", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/customers");
    const search = page.getByLabel("Sök kund");
    await waitForHydrated(search);
    await search.fill(fixture.crm.company.orgNr);
    await expect(page.getByTestId("customers-table-body").getByRole("link", { name: fixture.crm.company.displayName, exact: true })).toBeVisible();
  });

  test("AC1 filter by type: filtering to Privatperson hides the company customer", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/customers");
    const filter = page.getByLabel("Filtrera typ");
    await waitForHydrated(filter);
    await filter.selectOption("private");
    await expect(page.getByTestId("customers-table-body").getByRole("link", { name: fixture.crm.private.displayName, exact: true })).toBeVisible();
    await expect(page.getByText(fixture.crm.company.displayName)).toHaveCount(0);
  });

  test("P0: the /customers LIST never contains a personnummer value", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/customers");
    await expect(page.getByTestId("customers-table-body").getByRole("link", { name: fixture.crm.private.displayName, exact: true })).toBeVisible();
    // The full DOM + the page source must NOT contain the seeded personnummer.
    const body = await page.locator("body").innerText();
    expect(body).not.toContain(fixture.crm.private.personnummer);
    const html = await page.content();
    expect(html).not.toContain(fixture.crm.private.personnummer);
    await expect(page.getByRole("link", { name: fixture.crm.private.displayName, exact: true })).toBeVisible();
  });

  test("P0/AC2: the private customer DETAIL shows the personnummer MASKED (not clear-text by default)", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/customers/${fixture.crm.private.id}`);
    await expect(
      page.getByRole("heading", { name: fixture.crm.private.displayName, level: 1 }),
    ).toBeVisible();
    const pnr = page.getByTestId("customer-personnummer");
    await expect(pnr).toBeVisible();
    // Masked by default: the clear-text value is NOT shown, but the last 4 digits are.
    await expect(pnr).not.toHaveText(fixture.crm.private.personnummer);
    await expect(pnr).toContainText(fixture.crm.private.personnummer.slice(-4));
    await expect(pnr).toBeVisible();
    // Reveal-on-click surfaces the full value (the access-controlled detail surface).
    const reveal = page.getByRole("button", { name: "Visa" });
    await waitForHydrated(reveal);
    await reveal.click();
    await expect(pnr).toHaveText(fixture.crm.private.personnummer);
  });

  test("AC4: creating a customer via the dialog persists and appears in the list", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/customers");

    const newName = `Created Co ${Date.now().toString(36)}`;
    const openBtn = page.getByTestId("new-customer-button");
    await waitForHydrated(openBtn);
    await openBtn.click();

    const dialog = page.getByRole("dialog", { name: "Ny kund" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Kundtyp").selectOption("company");
    await dialog.getByLabel("Visningsnamn").fill(newName);
    await dialog.getByLabel("Organisationsnummer").fill("556000-1234");
    await dialog.getByRole("button", { name: "Spara" }).click();

    // The dialog closes and the new customer appears in the revalidated list.
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("customers-table-body").getByRole("link", { name: newName, exact: true })).toBeVisible();
  });

  test("AC3: a validation failure shows a field-associated error + summary and preserves input", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/customers");

    const openBtn = page.getByTestId("new-customer-button");
    await waitForHydrated(openBtn);
    await openBtn.click();
    const dialog = page.getByRole("dialog", { name: "Ny kund" });
    await expect(dialog).toBeVisible();

    // Company type, fill display_name, but LEAVE org_nr blank → validation failure.
    await dialog.getByLabel("Kundtyp").selectOption("company");
    const nameInput = dialog.getByLabel("Visningsnamn");
    await nameInput.fill("Incomplete Co");
    await dialog.getByRole("button", { name: "Spara" }).click();

    // Field-associated error: the org_nr input is aria-invalid and describedby its error.
    const orgInput = dialog.getByLabel("Organisationsnummer");
    await expect(orgInput).toHaveAttribute("aria-invalid", "true");
    const describedBy = await orgInput.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    await expect(dialog.locator(`#${describedBy}`)).toBeVisible();
    // The blocking summary is present and the dialog stayed open with input preserved.
    await expect(dialog.getByTestId("form-error-summary")).toContainText(/.+/);
    await expect(nameInput).toHaveValue("Incomplete Co");
  });

  test("AC6: the shell shows EXACTLY the active manifest nav and NONE of the deferred labels", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/customers");

    await openPhoneNavigation(page);
    const nav = page.getByRole("navigation", { name: "Huvudnavigation" }).first();
    await expectActiveAdminNavigation(nav);

    // No deferred-module label appears anywhere on the page (nav, body, or detail).
    const body = await page.locator("body").innerText();
    for (const deferred of DEFERRED_LABELS) {
      expect(body).not.toContain(deferred);
    }
  });

  test("AC2: the detail hub shows honest 'not yet built' areas and NO deferred-module section", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/customers/${fixture.crm.company.id}`);
    await expect(
      page.getByRole("heading", { name: fixture.crm.company.displayName, level: 1 }),
    ).toBeVisible();
    // Facilities + Contacts sub-sections are present and populated (seeded).
    await expect(page.getByRole("heading", { name: "Anläggningar" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Kontakter" })).toBeVisible();
    // Honest "not yet built" related areas exist; no deferred-module label leaks.
    await expect(page.getByTestId("not-built-area").first()).toBeVisible();
    const body = await page.locator("body").innerText();
    for (const deferred of DEFERRED_LABELS) {
      expect(body).not.toContain(deferred);
    }
  });

  test("AC2: a non-existent / other-tenant customer id renders a GENERIC not-found (no leakage)", async ({
    page,
  }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    // A random UUID the caller does not own → invisible under RLS → generic not-found.
    await page.goto("/customers/00000000-0000-0000-0000-000000000000");
    await expect(page.getByTestId("customer-not-found")).toBeVisible();
  });

  test("[P1] E35-6-T-AC3/AC4 malformed customer identity reaches the actual detail read-error branch", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    // Current route forwards this value into the request-bound UUID equality read.
    await page.goto("/customers/not-a-customer-uuid");
    const failure = page.getByTestId("customer-detail-failed");
    await expect(failure).toBeVisible();
    await expect(failure).toContainText("Kunden kunde inte läsas in.");
    await expect(page.getByTestId("customer-not-found")).toHaveCount(0);
    await expect(page.getByTestId("facilities-empty")).toHaveCount(0);
    await expect(failure.getByRole("link", { name: "Tillbaka till kunder", exact: true })).toHaveAttribute("href", "/customers");
    expect(await page.content()).not.toContain(fixture.crm.private.personnummer);
    await expect(failure.getByRole("heading")).toBeVisible();
  });
});

// Story 35.3 active ATDD RED. Existing vanilla runner retained: playwright-utils
// is not installed. These gates observe real multipart FormData + Next actions;
// they never manufacture a successful action or use an invented customer API.
test.afterAll(async () => { await closeAdminPool(); });

async function openCustomerEditor(page: Page, id = fixture.crm.company.id, navigate = true) {
  if (navigate) await page.goto(`/customers/${id}`);
  const trigger = page.getByTestId("edit-customer-button");
  await waitForHydrated(trigger);
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Redigera kund" });
  await expect(dialog).toBeVisible();
  return dialog;
}
async function openCustomerCreate(page: Page, marker: string) {
  await page.goto("/customers");
  const trigger = page.getByTestId("new-customer-button");
  await waitForHydrated(trigger);
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Ny kund" });
  await dialog.getByLabel("Kundtyp").selectOption("company");
  await dialog.getByLabel("Visningsnamn").fill(marker);
  await dialog.getByLabel("Organisationsnummer").fill("556677-8899");
  return dialog;
}
async function customerSnapshot(marker: string) {
  return adminQuery<{ id: string; display_name: string; phone: string | null; city: string | null; archived_at: Date | null; audits: number }>(
    `select c.id, c.display_name, c.phone, c.city, c.archived_at,
       (select count(*)::integer from public.audit_events a where a.target_id = c.id and a.target_type = 'customer') as audits
     from public.customers c where c.display_name = $1 order by c.id`, [marker],
  );
}
function actionField(form: FormData, name: string) {
  const values = [...form.entries()].filter(([key]) => key === name || key.endsWith(`_${name}`));
  expect(values).toHaveLength(1);
  expect(typeof values[0][1]).toBe("string");
  return String(values[0][1]);
}
async function customerActionForm(request: BrowserRequest): Promise<FormData | null> {
  if (request.method() !== "POST" || !request.headers()["next-action"]
    || !/^\/customers(?:\/[0-9a-f-]+)?$/.test(new URL(request.url()).pathname)) return null;
  const contentType = request.headers()["content-type"] ?? "";
  expect(contentType).toContain("multipart/form-data");
  const bytes = request.postDataBuffer();
  expect(bytes).not.toBeNull();
  return new Response(new Uint8Array(bytes!), { headers: { "content-type": contentType } }).formData();
}
async function customerActionGate(page: Page, marker: string, mode: "hold" | "before-forward" | "lose-response", snapshotMarker=marker) {
  let resolveObserved!: () => void, rejectObserved!: (error: unknown) => void, release!: () => void;
  const observed = new Promise<void>((resolve, reject) => { resolveObserved = resolve; rejectObserved = reject; });
  void observed.catch(() => undefined);
  const released = new Promise<void>((resolve) => { release = resolve; });
  let resolveDelivered!: () => void, rejectDelivered!: (error: unknown) => void;
  const delivered = new Promise<void>((resolve,reject) => { resolveDelivered=resolve; rejectDelivered=reject; });
  void delivered.catch(() => undefined);
  let attempts = 0;
  const handler = async (route: Route) => {
    try {
      const form = await customerActionForm(route.request());
      if (!form || ![...form.values()].some((value) => typeof value === "string" && value === marker)) {
        await route.fallback(); return;
      }
      attempts += 1;
      if (mode === "before-forward") { await route.abort("failed"); resolveObserved(); resolveDelivered(); return; }
      const response = await route.fetch();
      expect(response.ok()).toBe(true); // Transport only: independent physical read follows.
      if (mode === "lose-response") {
        const rows = await customerSnapshot(snapshotMarker);
        expect(rows).toHaveLength(1);
        expect(rows[0].audits).toBe(snapshotMarker===marker?1:2);
        await route.abort("failed"); resolveObserved(); resolveDelivered(); return;
      }
      resolveObserved();
      await released;
      await route.fulfill({ response }); resolveDelivered();
    } catch (error) { rejectObserved(error); rejectDelivered(error); throw error; }
  };
  // playwright-utils deviation: package absent; existing real route.fetch/abort pattern.
  await page.route("**/*", handler);
  return { observed, attempts: () => attempts, dispose: async () => { release(); try { if(attempts>0) await delivered; } finally { await page.unroute("**/*", handler); } } };
}

test.describe("35.3 customer records acceptance (active RED, configured Chromium)", () => {
  test("B01 E35-3-T-AC1/AC2 loaded/no-match: independent selection, sort and reset preserve identity", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto("/customers");
    const table = page.getByRole("table", { name: "Kundlista" });
    await expect(table.getByRole("columnheader", { name: "Kund", exact: true })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: "Kund", exact: true })).toBeVisible();
    const selectCompany = table.getByRole("checkbox", { name: `Välj ${fixture.crm.company.displayName}`, exact: true });
    await selectCompany.focus(); await page.keyboard.press("Space");
    await expect(selectCompany).toBeChecked();
    await expect(selectCompany).toBeVisible();
    await expect(page).toHaveURL(/\/customers$/);
    const sort = page.getByRole("combobox", { name: /sortera/i });
    const descending = await sort.getByRole("option", { name: /fallande/i }).getAttribute("value");
    expect(descending).toBeTruthy();
    await sort.selectOption(descending!);
    const renderedOrder=() => table.locator("tbody a").evaluateAll((links) => links.map((link) => link.textContent));
    // Canonical fixture is Acme El AB… before Anna Privat…; assert identities, not a copied comparator.
    const descOrder=await renderedOrder();
    expect(descOrder).toContain(fixture.crm.private.displayName); expect(descOrder).toContain(fixture.crm.company.displayName);
    expect(descOrder.indexOf(fixture.crm.private.displayName)).toBeLessThan(descOrder.indexOf(fixture.crm.company.displayName));
    const summary = page.getByRole("region", { name: "Kundkort", exact: true });
    await expect(summary.getByRole("heading", { level: 2 }).getByText(fixture.crm.company.displayName, { exact: true })).toBeVisible();
    await sort.selectOption({label:"Namn stigande A–Ö"});
    const ascOrder=await renderedOrder();
    expect(ascOrder).toContain(fixture.crm.private.displayName); expect(ascOrder).toContain(fixture.crm.company.displayName);
    expect(ascOrder.indexOf(fixture.crm.company.displayName)).toBeLessThan(ascOrder.indexOf(fixture.crm.private.displayName));
    await expect(table.getByRole("columnheader",{name:"Kund",exact:true})).toHaveAttribute("aria-sort","ascending");
    await expect(selectCompany).toBeChecked();
    await page.getByLabel("Sök kund").fill("35.3-no-match");
    await expect(page.getByTestId("customers-no-results")).toBeVisible();
    await expect(page.getByLabel("Sök kund")).toHaveValue("35.3-no-match");
    const noMatch = page.getByTestId("customers-no-results");
    await expect(noMatch.getByText("Ingen kund matchar din sökning eller ditt filter. Justera och försök igen.", { exact: true })).toBeVisible();
    await expect(noMatch.getByText("Inga träffar", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /återställ/i }).click();
    await expect(selectCompany).toBeChecked();
    await table.getByRole("link", { name: fixture.crm.company.displayName, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/customers/${fixture.crm.company.id}$`));
    await expect(page.getByRole("heading", { name: fixture.crm.company.displayName, exact: true })).toBeVisible();
  });

  test("B02 E35-3-T-validation/confirmed AC3: summary links focus the actual invalid field and retain unsent input", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    const suffix = Buffer.from(crypto.getRandomValues(new Uint8Array(8))).toString("hex");
    const marker = `35.3 validated ${suffix}`, dialog = await openCustomerCreate(page, marker);
    await expect(dialog.getByLabel("Visningsnamn")).toBeVisible();
    await dialog.getByLabel("E-post").fill("invalid");
    await dialog.getByLabel("Ort").fill("Västerås");
    await dialog.getByRole("button", { name: "Spara", exact: true }).click();
    await expect(dialog.getByLabel("E-post")).toHaveAttribute("aria-invalid", "true");
    await dialog.getByTestId("form-error-summary").getByRole("link").first().click();
    await expect(dialog.getByLabel("E-post")).toBeFocused();
    await expect(dialog.getByLabel("Ort")).toHaveValue("Västerås");
    expect(await customerSnapshot(marker)).toEqual([]);
    await expect(dialog.getByLabel("E-post")).toBeVisible();
    await dialog.getByLabel("E-post").fill("record@example.test");
    await dialog.getByRole("button", { name: "Spara", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const rows = await customerSnapshot(marker);
    expect(rows).toHaveLength(1); expect(rows[0].city).toBe("Västerås"); expect(rows[0].audits).toBe(1);
    await page.reload();
    await expect(page.getByRole("link", { name: marker, exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: marker, exact: true })).toHaveAttribute("href", `/customers/${rows[0].id}`);
    await expect(page.getByRole("link", { name: marker, exact: true })).toBeVisible();
  });

  test("B03 E35-3-T-error-retry AC3/AC7: archive cancel and confirm retain customer identity and soft archive", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    const marker = `35.3 archive ${crypto.randomUUID()}`, dialog = await openCustomerCreate(page, marker);
    await dialog.getByRole("button", { name: "Spara", exact: true }).click(); await expect(dialog).toHaveCount(0);
    const before = await customerSnapshot(marker); expect(before).toHaveLength(1);
    await page.getByRole("link", { name: marker, exact: true }).click();
    await page.getByRole("button", { name: "Arkivera kund", exact: true }).click();
    await page.getByRole("button", { name: "Avbryt", exact: true }).click();
    expect(await customerSnapshot(marker)).toEqual(before);
    await page.getByRole("button", { name: "Arkivera kund", exact: true }).click();
    await page.getByRole("button", { name: "Arkivera kund", exact: true }).click();
    await expect(page).toHaveURL(/\/customers$/);
    const after = await customerSnapshot(marker); expect(after).toHaveLength(1);
    expect(after[0].id).toBe(before[0].id); expect(after[0].archived_at).not.toBeNull();
    expect(after[0].audits).toBe(before[0].audits + 1);
  });

  test("B03 R3 offline archive: zero dispatch and no hint until one explicit confirmed retry after reconnect",async({page,context}) => {
    await signIn(page,fixture.adminA.email,fixture.adminA.password);
    const marker=`35.3 offline archive ${crypto.randomUUID()}`,created=await openCustomerCreate(page,marker);
    await created.getByRole("button",{name:"Spara",exact:true}).click(); await expect(created).toHaveCount(0);
    const before=await customerSnapshot(marker); expect(before).toHaveLength(1);
    await page.getByRole("link",{name:marker,exact:true}).click();
    await page.getByRole("button",{name:"Arkivera kund",exact:true}).click();
    const hintBefore=await page.evaluate(()=>Object.entries(sessionStorage)); expect(hintBefore).toEqual([]);
    let attempts=0;
    const count=(request:BrowserRequest)=>{if(request.method()==="POST"&&request.headers()["next-action"]) attempts++;};
    page.on("request",count);
    try {
      await context.setOffline(true); expect(await page.evaluate(()=>navigator.onLine)).toBe(false);
      await page.getByRole("button",{name:"Arkivera kund",exact:true}).click();
      await expect(page.getByRole("alert").filter({hasText:"Anslutning krävs."})).toHaveText("Anslutning krävs. Arkiveringen är inte skickad. Försök igen med Arkivera när du är ansluten.");
      expect(attempts).toBe(0); expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(hintBefore);
      expect(await customerSnapshot(marker)).toEqual(before);
      await expect(page.getByRole("alert").filter({ hasText: "Anslutning" })).toBeVisible();
      await context.setOffline(false); expect(await page.evaluate(()=>navigator.onLine)).toBe(true);
      await expect(page.getByRole("button",{name:"Arkivera kund",exact:true})).toBeEnabled();
      expect(attempts).toBe(0); expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(hintBefore);
      expect(await customerSnapshot(marker)).toEqual(before);
      await page.getByRole("button",{name:"Arkivera kund",exact:true}).click();
      await expect(page).toHaveURL(/\/customers$/);
      expect(attempts).toBe(1); expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(hintBefore);
      const after=await customerSnapshot(marker); expect(after).toHaveLength(1);
      expect(after[0].id).toBe(before[0].id); expect(after[0].archived_at).not.toBeNull(); expect(after[0].audits).toBe(before[0].audits+1);
    } finally {await context.setOffline(false); page.off("request",count);}
  });

  test("B03 R1 archive: pending edit exclusion and requested Back history survive one real archive",async({page}) => {
    await signIn(page,fixture.adminA.email,fixture.adminA.password);
    const marker=`35.3 archive history ${crypto.randomUUID()}`,created=await openCustomerCreate(page,marker);
    await created.getByRole("button",{name:"Spara",exact:true}).click(); await expect(created).toHaveCount(0);
    const id=(await customerSnapshot(marker))[0].id;
    // Build real same-document Dashboard -> list -> detail history using existing navigation.
    await openPhoneNavigation(page); await page.getByRole("link",{name:"Översikt",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Dashboard",exact:true})).toBeVisible();
    const dashboardKey=await page.evaluate(()=>(window as unknown as {navigation:{currentEntry:{key:string}}}).navigation.currentEntry.key);
    await openPhoneNavigation(page); await page.getByRole("link",{name:"Kunder",exact:true}).click();
    await expect(page.getByTestId("new-customer-button")).toBeVisible();
    await page.getByRole("link",{name:marker,exact:true}).click();
    const historyState=()=>page.evaluate(()=>({url:location.href,length:history.length,key:(window as unknown as {navigation:{currentEntry:{key:string}}}).navigation.currentEntry.key}));
    const gate=await customerActionGate(page,id,"hold",marker);
    try {
      await page.getByRole("button",{name:"Arkivera kund",exact:true}).click();
      await page.getByRole("button",{name:"Arkivera kund",exact:true}).click(); await gate.observed;
      await expect(page.getByTestId("edit-customer-button")).toBeDisabled();
      const hint=await page.evaluate(()=>Object.entries(sessionStorage)); expect(hint).toHaveLength(1);
      await page.goBack(); await expect(page).toHaveURL(/\/customers$/);
      await page.goBack(); await expect(page).toHaveURL(/\/dashboard$/);
      const requested=await historyState(); expect(requested.key).toBe(dashboardKey);
      // Observed framework path retains A DOM; URL alone does not establish a new journey.
      await expect(page.getByRole("heading",{name:marker,exact:true})).toBeVisible();
      await expect(page.getByTestId("edit-customer-button")).toBeDisabled();
      expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(hint);
      await gate.dispose();
      await expect(page).toHaveURL(/\/dashboard$/);
      expect(await historyState()).toEqual(requested);
      // Adopt the requested HTTP destination after the held archive completes.
      // This is explicit recovery, not evidence that automatic CSR adoption finished.
      await page.reload({waitUntil:"commit"});
      await expect(page.getByRole("heading",{name:"Dashboard",exact:true})).toBeVisible();
      expect(await historyState()).toEqual(requested);
      expect(gate.attempts()).toBe(1);
      const row=(await customerSnapshot(marker))[0]; expect(row.archived_at).not.toBeNull(); expect(row.audits).toBe(2);
      await page.goForward(); await expect(page.getByTestId("new-customer-button")).toBeVisible();
      await page.goForward(); await expect(page).toHaveURL(new RegExp(`/customers/${id}$`));
      const returned=await openCustomerEditor(page,id,false); await returned.getByLabel("Ort").fill("Returned after terminal draft");
      expect((await customerSnapshot(marker))[0].audits).toBe(2);
      await expect(returned.getByLabel("Ort")).toHaveValue("Returned after terminal draft");
      await expect(page).toHaveURL(new RegExp(`/customers/${id}$`));
    } finally {await gate.dispose();}
  });

  test("B03 R1 archive: lost real response blocks replay through reopen and remount",async({page,context}) => {
    await signIn(page,fixture.adminA.email,fixture.adminA.password);
    const marker=`35.3 archive lost ${crypto.randomUUID()}`,created=await openCustomerCreate(page,marker);
    await created.getByRole("button",{name:"Spara",exact:true}).click(); await expect(created).toHaveCount(0);
    const id=(await customerSnapshot(marker))[0].id; await page.getByRole("link",{name:marker,exact:true}).click();
    const gate=await customerActionGate(page,id,"lose-response",marker);
    try {
      await page.getByRole("button",{name:"Arkivera kund",exact:true}).click();
      await page.getByRole("button",{name:"Arkivera kund",exact:true}).click(); await gate.observed;
      await expect(page.getByText("Arkiveringens resultat är obekräftat.",{exact:false})).toBeVisible();
      await expect(page.getByRole("button",{name:"Arkivera kund",exact:true})).toBeDisabled();
      await page.getByRole("button",{name:"Avbryt",exact:true}).click();
      await page.getByRole("button",{name:"Arkivera kund",exact:true}).click();
      await expect(page.getByRole("button",{name:"Arkivera kund",exact:true})).toBeDisabled();
      const hint=await page.evaluate(()=>Object.entries(sessionStorage)); expect(hint).toHaveLength(1);
      expect(JSON.stringify(hint)).not.toContain(id); expect(JSON.stringify(hint)).not.toContain(marker);
      await context.setOffline(true); expect(await page.evaluate(()=>navigator.onLine)).toBe(false);
      await expect(page.getByRole("button",{name:"Arkivera kund",exact:true})).toBeDisabled();
      expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(hint);
      await context.setOffline(false); expect(await page.evaluate(()=>navigator.onLine)).toBe(true);
      await expect(page.getByRole("button",{name:"Arkivera kund",exact:true})).toBeDisabled();
      expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(hint);
      await page.reload();
      const reopened=await openCustomerEditor(page,id,false);
      await expect(reopened.getByRole("button",{name:"Spara",exact:true})).toBeDisabled();
      expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(hint);
      expect(gate.attempts()).toBe(1); const row=(await customerSnapshot(marker))[0]; expect(row.archived_at).not.toBeNull(); expect(row.audits).toBe(2);
      await expect(reopened.getByRole("alert").filter({ hasText: /obekr/ }).first()).toBeVisible();
    } finally {await context.setOffline(false); await gate.dispose();}
  });

  test("B03 R1 archive: unavailable storage prevents dispatch and preserves the whole snapshot",async({page}) => {
    await signIn(page,fixture.adminA.email,fixture.adminA.password);
    await page.addInitScript(()=>{Object.defineProperty(window,"sessionStorage",{configurable:true,get:()=>{throw new DOMException("Controlled unavailable","SecurityError");}});});
    await page.goto(`/customers/${fixture.crm.company.id}`);
    const before=await customerSnapshot(fixture.crm.company.displayName),gate=await customerActionGate(page,fixture.crm.company.id,"hold",fixture.crm.company.displayName);
    try {
      await page.getByRole("button",{name:"Arkivera kund",exact:true}).click();
      await expect(page.getByRole("button",{name:"Arkivera kund",exact:true})).toBeDisabled();
      expect(gate.attempts()).toBe(0); expect(await customerSnapshot(fixture.crm.company.displayName)).toEqual(before);
    } finally {await gate.dispose();}
  });

  test("B05 R1 offline before dispatch retains input without a hint; explicit reconnect saves once",async({page,context}) => {
    await signIn(page,fixture.adminA.email,fixture.adminA.password);
    const marker=`35.3 offline ${crypto.randomUUID()}`,dialog=await openCustomerCreate(page,marker);
    const before=await page.evaluate(()=>Object.entries(sessionStorage)); let attempts=0;
    const count=(request:BrowserRequest)=>{if(request.method()==="POST"&&request.headers()["next-action"]) attempts++;};
    page.on("request",count);
    try {
      await context.setOffline(true); expect(await page.evaluate(()=>navigator.onLine)).toBe(false);
      await dialog.getByRole("button",{name:"Spara",exact:true}).click();
      await expect(dialog.getByText(/Anslutning krävs/)).toBeVisible();
      await expect(dialog.getByLabel("Visningsnamn")).toHaveValue(marker); expect(attempts).toBe(0);
      expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(before); expect(await customerSnapshot(marker)).toEqual([]);
      await context.setOffline(false); expect(await page.evaluate(()=>navigator.onLine)).toBe(true);
      await dialog.getByRole("button",{name:"Spara",exact:true}).click(); await expect(dialog).toHaveCount(0);
      expect(attempts).toBe(1); expect((await customerSnapshot(marker))[0].audits).toBe(1);
    } finally {await context.setOffline(false); page.off("request",count);}
  });

  test("B04 E35-3-T-submitting/confirmed AC3/AC5: one real attempt and busy Escape/close protection", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    const marker = `35.3 pending ${crypto.randomUUID()}`, gate = await customerActionGate(page, marker, "hold");
    try {
      const dialog = await openCustomerCreate(page, marker);
      await dialog.getByRole("button", { name: "Spara", exact: true }).dblclick(); await gate.observed;
      await page.keyboard.press("Enter"); await page.keyboard.press("Escape");
      await expect(dialog).toBeVisible(); await expect(dialog.getByLabel("Visningsnamn")).toHaveValue(marker);
      expect(gate.attempts()).toBe(1);
      await expect(dialog.getByRole("button", { name: "Sparar…", exact: true })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Avbryt", exact: true })).toBeDisabled();
      await expect(dialog.getByLabel("Visningsnamn")).toBeDisabled();
    } finally { await gate.dispose(); }
    await expect(page.getByRole("dialog", { name: "Ny kund" })).toHaveCount(0);
    expect((await customerSnapshot(marker))[0].audits).toBe(1);
  });

  for (const mode of ["before-forward", "lose-response"] as const) {
    test(`B05 E35-3-T-connection-required/unknown AC6: ${mode} retains unconfirmed input and blocks replay after remount`, async ({ page }) => {
      await signIn(page, fixture.adminA.email, fixture.adminA.password);
      const marker = `35.3 unknown ${crypto.randomUUID()}`, gate = await customerActionGate(page, marker, mode);
      try {
        const dialog = await openCustomerCreate(page, marker);
        await dialog.getByRole("button", { name: "Spara", exact: true }).click(); await gate.observed;
        await expect(dialog).toBeVisible(); await expect(dialog.getByLabel("Visningsnamn")).toHaveValue(marker);
        await expect(dialog.getByText(/obekräft|inte.*bekräft|okänt/i).first()).toBeVisible();
        await expect(dialog.getByRole("button", { name: "Spara", exact: true })).toBeDisabled();
        expect(gate.attempts()).toBe(1);
        await expect(dialog.getByRole("alert").filter({ hasText: /obekr/ }).first()).toBeVisible();
        const rows = await customerSnapshot(marker);
        expect(rows).toHaveLength(mode === "before-forward" ? 0 : 1);
        // Test knowledge of undispatched transport is not a production rollback receipt.
        page.once("dialog", async (prompt) => { await prompt.accept(); });
        await page.reload();
        const reopened = await openCustomerCreate(page, marker);
        await expect(reopened.getByRole("button", { name: "Spara", exact: true })).toBeDisabled();
        expect(gate.attempts()).toBe(1); expect(await customerSnapshot(marker)).toEqual(rows);
        const storage = await page.evaluate(() => Object.values(sessionStorage));
        expect(storage.join(" ")).not.toContain(marker);
        expect(storage.join(" ")).not.toContain(fixture.crm.private.personnummer);
        expect(storage.join(" ")).not.toContain(fixture.crm.company.id);
        await expect(reopened.getByRole("alert").filter({ hasText: /obekr/ }).first()).toBeVisible();
      } finally { await gate.dispose(); }
    });
  }

  test("B06 E35-3-T-stale/late-result/confirmed AC6/AC7: two real editors preserve conflict draft until explicit fresh review", async ({ page, context }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    const marker = `35.3 conflict ${crypto.randomUUID()}`, created = await openCustomerCreate(page, marker);
    await created.getByRole("button", { name: "Spara", exact: true }).click(); await expect(created).toHaveCount(0);
    const id = (await customerSnapshot(marker))[0].id;
    const first = await openCustomerEditor(page, id), secondPage = await context.newPage();
    await expect(first.getByLabel("Telefon")).toBeVisible();
    try {
      // Independent browser page/action-state instance; same entitled tenant actor.
      const second = await openCustomerEditor(secondPage, id);
      await second.getByLabel("Telefon").fill("+46706666666");
      await second.getByRole("button", { name: "Spara", exact: true }).click(); await expect(second).toHaveCount(0);
      await first.getByLabel("Ort").fill("Malmö");
      const submitted = page.waitForRequest((request) => request.method() === "POST" && !!request.headers()["next-action"]
        && (request.postData() ?? "").includes(marker));
      await first.getByRole("button", { name: "Spara", exact: true }).click();
      const form = await customerActionForm(await submitted);
      expect(form).not.toBeNull();
      const expected: unknown = JSON.parse(actionField(form!, "expected_customer"));
      expect(expected).toMatchObject({ id, phone: null, city: null, archived_at: null });
      expect(Object.keys(expected as object).sort()).toEqual([
        "id", "customer_type", "display_name", "personnummer", "org_nr", "contact_name", "email", "phone",
        "address_line1", "address_line2", "postal_code", "city", "archived_at",
      ].sort());
      await expect(first).toBeVisible(); await expect(first.getByText(/ändrats|aktuell.*uppgift/i).first()).toBeVisible();
      await expect(first.getByLabel("Ort")).toHaveValue("Malmö");
      await expect(first.getByText(/aktuell.*uppgift|kund.*ndrats/i).first()).toBeVisible();
      const afterB = await customerSnapshot(marker); expect(afterB[0].phone).toBe("+46706666666"); expect(afterB[0].city).toBeNull();
      const priorBaseline=await first.locator('input[name="expected_customer"]').inputValue();
      let reads=0,release!:()=>void,observed!:()=>void,delivered!:()=>void;
      const readHeld=new Promise<void>((resolve)=>{release=resolve;}),readObserved=new Promise<void>((resolve)=>{observed=resolve;}),readDelivered=new Promise<void>((resolve)=>{delivered=resolve;});
      const refreshHandler=async(route:Route)=>{
        const request=route.request();
        if(request.method()!=="GET"||new URL(request.url()).pathname!==`/customers/${id}`||!request.headers().rsc||request.headers()["next-router-prefetch"]) {await route.fallback();return;}
        reads++;
        const response=await route.fetch(); observed(); await readHeld; await route.fulfill({response}); delivered();
      };
      await page.route("**/*",refreshHandler);
      try {
        const historyBefore=await page.evaluate(()=>({url:location.href,length:history.length}));
        await first.getByRole("button",{name:/hämta.*aktuell|uppdatera.*granska/i}).click();
        const consent=page.getByRole("alertdialog"); await expect(consent).toContainText(/Utkastet kastas/);
        await consent.getByRole("button",{name:"Fortsätt redigera",exact:true}).click();
        await expect(first.getByLabel("Ort")).toHaveValue("Malmö");
        expect(await first.locator('input[name="expected_customer"]').inputValue()).toBe(priorBaseline);
        expect(await page.evaluate(()=>({url:location.href,length:history.length}))).toEqual(historyBefore); expect(reads).toBe(0);
        await first.getByRole("button",{name:/hämta.*aktuell|uppdatera.*granska/i}).click();
        await context.setOffline(true);
        await consent.getByRole("button",{name:"Kasta utkast och hämta aktuella uppgifter",exact:true}).click();
        await expect(first.getByText(/Anslutning krävs/)).toBeVisible();
        await expect(first.getByLabel("Ort")).toHaveValue("Malmö");
        expect(await first.locator('input[name="expected_customer"]').inputValue()).toBe(priorBaseline);
        expect(await page.evaluate(()=>({url:location.href,length:history.length}))).toEqual(historyBefore); expect(reads).toBe(0);
        await context.setOffline(false);
        await first.getByRole("button",{name:/hämta.*aktuell|uppdatera.*granska/i}).click();
        await consent.getByRole("button",{name:"Kasta utkast och hämta aktuella uppgifter",exact:true}).click(); await readObserved;
        expect(reads).toBe(1);
        await expect(first.getByLabel("Ort")).toBeDisabled(); await expect(first.getByLabel("Telefon")).toBeDisabled();
        await page.keyboard.type("Must not replace the pending draft");
        await expect(first.getByLabel("Ort")).toHaveValue("Malmö");
        release(); await readDelivered;
      } finally {await context.setOffline(false);release(); await page.unroute("**/*",refreshHandler);}
      await expect(first.getByLabel("Telefon")).toHaveValue("+46706666666");
      await expect(first.getByLabel("Ort")).toHaveValue("");
      await expect(first.getByLabel("Ort")).toBeEnabled();
      await first.getByLabel("Ort").fill("Malmö");
      await first.getByRole("button", { name: "Spara", exact: true }).click(); await expect(first).toHaveCount(0);
      expect((await customerSnapshot(marker))[0]).toMatchObject({ id, phone: "+46706666666", city: "Malmö", audits: 3 });
      // A genuine controlled503 demonstrates the supported native fallback AFTER explicit abandonment.
      const third=await openCustomerEditor(page,id), fourth=await openCustomerEditor(secondPage,id);
      await fourth.getByLabel("Telefon").fill("+46707777777");
      await fourth.getByRole("button",{name:"Spara",exact:true}).click(); await expect(fourth).toHaveCount(0);
      await third.getByLabel("Ort").fill("Explicitly abandoned before503");
      await third.getByRole("button",{name:"Spara",exact:true}).click();
      await expect(third.getByRole("button",{name:/hämta.*aktuell|uppdatera.*granska/i})).toBeVisible();
      const beforeFailure=await customerSnapshot(marker); expect(beforeFailure[0].audits).toBe(4);
      const hintBefore=await page.evaluate(()=>Object.entries(sessionStorage));
      const failureHandler=async(route:Route)=>{
        const request=route.request();
        if(request.method()==="GET"&&new URL(request.url()).pathname===`/customers/${id}`) {
          await route.fulfill({status:503,contentType:"text/html; charset=utf-8",body:"<!doctype html><title>Kontrollerat hämtningsfel</title><p>Hämtningen misslyckades. Försök igen i webbläsaren.</p>"});
        } else await route.fallback();
      };
      await page.route("**/*",failureHandler);
      try {
        await third.getByRole("button",{name:/hämta.*aktuell|uppdatera.*granska/i}).click();
        await expect(page.getByRole("alertdialog")).toContainText(/webbläsarens försök igen/);
        const documentFailure=page.waitForResponse((response)=>response.request().resourceType()==="document"&&response.status()===503);
        await page.getByRole("button",{name:"Kasta utkast och hämta aktuella uppgifter",exact:true}).click();
        await documentFailure;
        await expect(page.getByText("Hämtningen misslyckades. Försök igen i webbläsaren.",{exact:true})).toBeVisible();
        expect(await customerSnapshot(marker)).toEqual(beforeFailure);
        expect(await page.evaluate(()=>Object.entries(sessionStorage))).toEqual(hintBefore);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByText(/Kunden sparades|Sparat/, {exact:false})).toHaveCount(0);
      } finally {await page.unroute("**/*",failureHandler);}
    } finally { await secondPage.close(); }
  });

  for (const traversal of ["back", "forward"] as const) {
    test(`B07 E35-3-T-dirty-navigation/focus-dialog AC5: ${traversal} is cancelled before URL/history commit`, async ({ page }) => {
      await signIn(page, fixture.adminA.email, fixture.adminA.password);
      await page.goto("/customers");
      await page.getByRole("link", {name:fixture.crm.company.displayName,exact:true}).click();
      await expect(page).toHaveURL(new RegExp(`/customers/${fixture.crm.company.id}$`));
      if (traversal === "forward") {
        const detailUrl = page.url();
        const listUrl = new URL("/customers", detailUrl).href;
        const heading = page.getByRole("heading", { name: fixture.crm.company.displayName, exact: true });
        const edit = page.getByTestId("edit-customer-button");
        const historyEntry = () => page.evaluate(() => {
          const { navigation } = window as unknown as {
            navigation: { currentEntry: NavigationHistoryEntry; entries(): NavigationHistoryEntry[] };
          };
          const current = navigation.currentEntry;
          const forward = navigation.entries()[current.index + 1];
          return {
            key: current.key,
            forward: forward ? { key: forward.key, url: forward.url, sameDocument: forward.sameDocument } : null,
          };
        });
        await expect(heading).toBeVisible();
        await waitForHydrated(edit);
        const detail = await historyEntry();
        expect(detail.key).toBeTruthy();

        await openPhoneNavigation(page);
        const customers = page.getByRole("link", { name: "Kunder", exact: true });
        await waitForHydrated(customers);
        await customers.click();
        await expect(page).toHaveURL(listUrl);
        const list = page.getByRole("table", { name: "Kundlista" });
        await expect(list.getByRole("link", { name: fixture.crm.company.displayName, exact: true })).toBeVisible();
        await expect(edit).toHaveCount(0);
        await expect(page.getByRole("heading", {name:"Kunder",exact:true})).toBeVisible();
        await expect(heading).toHaveCount(0);
        await waitForHydrated(page.getByTestId("new-customer-button"));
        const listEntry = await historyEntry();
        expect(listEntry.key).toBeTruthy();
        expect(listEntry.key).not.toBe(detail.key);

        await page.goBack();
        await expect(page).toHaveURL(detailUrl);
        await expect(heading).toBeVisible();
        await expect(page.getByRole("heading", {name:"Kunder",exact:true})).toHaveCount(0);
        await waitForHydrated(edit);
        expect(await historyEntry()).toEqual({
          key: detail.key,
          forward: { key: listEntry.key, url: listUrl, sameDocument: true },
        });
      }
      const editor = await openCustomerEditor(page, fixture.crm.company.id, false);
      await editor.getByLabel("Ort").fill("Unsent 35.3 draft");
      const before = await page.evaluate(() => {
        const nav = (window as unknown as { navigation?: { currentEntry?: { key: string } } }).navigation;
        return { url: location.href, length: history.length, key: nav?.currentEntry?.key };
      });
      expect(before.key).toBeTruthy();
      await page.evaluate(() => {
        const scope = window as unknown as { __crmTraversalEntries: string[]; navigation: EventTarget & { currentEntry: { key: string } } };
        scope.__crmTraversalEntries = [];
        scope.navigation.addEventListener("currententrychange", () => { scope.__crmTraversalEntries.push(scope.navigation.currentEntry.key); });
      });
      await page.evaluate((direction) => { if (direction === "back") history.back(); else history.forward(); }, traversal);
      const decision = page.getByRole("alertdialog"); await expect(decision).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { __crmTraversalEntries: string[] }).__crmTraversalEntries)).toEqual([]);
      expect(await page.evaluate(() => ({ url: location.href, length: history.length,
        key: (window as unknown as { navigation: { currentEntry: { key: string } } }).navigation.currentEntry.key }))).toEqual(before);
      await decision.getByRole("button", { name: /fortsätt.*redigera|stanna|avbryt/i }).click();
      await expect(editor.getByLabel("Ort")).toHaveValue("Unsent 35.3 draft");
      expect(await page.evaluate(() => (window as unknown as { __crmTraversalEntries: string[] }).__crmTraversalEntries)).toEqual([]);
      expect(await page.evaluate(() => ({ url: location.href, length: history.length,
        key: (window as unknown as { navigation: { currentEntry: { key: string } } }).navigation.currentEntry.key }))).toEqual(before);
    });
  }

  test("B06 E35-3-T-loading/late-result AC2/AC5: delayed A read cannot replace the newer B selection", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    let release!: () => void, observed!: () => void, rejectObserved!: (error: unknown) => void;
    let resolveDelivered!: () => void, rejectDelivered!: (error: unknown) => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const started = new Promise<void>((resolve, reject) => { observed = resolve; rejectObserved = reject; });
    const delivered = new Promise<void>((resolve, reject) => { resolveDelivered = resolve; rejectDelivered = reject; });
    void started.catch(() => undefined);
    void delivered.catch(() => undefined);
    const handler = async (route: Route) => {
      const request = route.request();
      if (request.method() !== "GET" || new URL(request.url()).pathname !== `/customers/${fixture.crm.company.id}`
        || !request.headers().rsc || request.headers()["next-router-prefetch"]) { await route.fallback(); return; }
      try {
        const response = await route.fetch(); observed(); await held; await route.fulfill({ response }); resolveDelivered();
      } catch (error) { rejectObserved(error); rejectDelivered(error); throw error; }
    };
    await page.route("**/*", handler);
    try {
      await page.goto("/customers");
      const selected = page.getByRole("checkbox", { name: `Välj ${fixture.crm.company.displayName}`, exact: true });
      await selected.check();
      await page.getByRole("link", { name: fixture.crm.company.displayName, exact: true }).click({ noWaitAfter: true });
      await started;
      await expect(selected).toBeChecked();
      await expect(page.getByTestId("customers-empty")).toHaveCount(0);
      await expect(page.getByRole("status").filter({ hasText: /laddar|hämtar/i }).first()).toBeVisible();
      await expect(page.getByRole("status").filter({ hasText: /laddar|hämtar/i }).first()).toBeVisible();
      await page.getByRole("link", { name: fixture.crm.private.displayName, exact: true }).click();
      await expect(page.getByRole("heading", { name: fixture.crm.private.displayName, exact: true })).toBeVisible();
      release();
      await delivered;
      await expect(page).toHaveURL(new RegExp(`/customers/${fixture.crm.private.id}$`));
      await expect(page.getByRole("heading", { name: fixture.crm.private.displayName, exact: true })).toBeVisible();
      const masked = page.getByTestId("customer-personnummer");
      await expect(masked).not.toHaveText(fixture.crm.private.personnummer);
      await expect(masked).toContainText(fixture.crm.private.personnummer.slice(-4));
      await expect(masked).toBeVisible();
      await expect(page.getByRole("heading", { name: fixture.crm.private.displayName, exact: true })).toBeVisible();
    } finally { release(); await page.unroute("**/*", handler); }
  });

  test("B07 E35-3-T-focus-dialog/dirty-navigation AC5: focus wraps and cancelling dirty Escape retains the draft", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    const marker = `35.3 dirty ${crypto.randomUUID()}`, dialog = await openCustomerCreate(page, marker);
    const save = dialog.getByRole("button", { name: "Spara", exact: true }); await save.focus();
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    const before = page.url(); await page.keyboard.press("Escape");
    const decision = page.getByRole("alertdialog"); await expect(decision).toBeVisible();
    await expect(decision.getByRole("button",{name:"Fortsätt redigera"})).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(decision.getByRole("button",{name:"Spara och fortsätt"})).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(decision.getByRole("button",{name:"Fortsätt redigera"})).toBeFocused();
    await decision.getByRole("button", { name: /fortsätt.*redigera|stanna|avbryt/i }).click();
    await expect(dialog.getByLabel("Visningsnamn")).toHaveValue(marker); expect(page.url()).toBe(before);
    expect(await customerSnapshot(marker)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(decision).toBeVisible();
    await expect(decision.getByRole("button", { name: "Fortsätt redigera", exact: true })).toBeFocused();
    await expect(decision.getByRole("button", { name: /Fortsätt redigera/, exact: true })).toBeVisible();
    await decision.getByRole("button",{name:"Kasta ändringar"}).click();
    await expect(dialog).toHaveCount(0);
    expect(await customerSnapshot(marker)).toEqual([]);
    const savedMarker=`${marker} saved`, saveDialog=await openCustomerCreate(page,savedMarker);
    await saveDialog.getByLabel("Organisationsnummer").fill("");
    await page.keyboard.press("Escape");
    const saveDecision=page.getByRole("alertdialog");
    await saveDecision.getByRole("button",{name:"Spara och fortsätt"}).click();
    await expect(saveDialog).toBeVisible();
    await expect(saveDialog.getByLabel("Organisationsnummer")).toHaveAttribute("aria-invalid","true");
    await expect(page).toHaveURL(/\/customers$/);
    expect(await customerSnapshot(savedMarker)).toEqual([]);
    await saveDecision.getByRole("button",{name:"Fortsätt redigera"}).click();
    await saveDialog.getByLabel("Organisationsnummer").fill("556677-8899");
    await page.keyboard.press("Escape");
    await saveDecision.getByRole("button",{name:"Spara och fortsätt"}).click();
    await expect(saveDialog).toHaveCount(0);
    const saved=await customerSnapshot(savedMarker);
    expect(saved).toHaveLength(1); expect(saved[0].audits).toBe(1);
  });

  test("B05 E35-3-T-unknown AC6: unavailable safety storage fails closed before dispatch", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.addInitScript(() => { Object.defineProperty(window, "sessionStorage", { configurable: true,
      get: () => { throw new DOMException("Controlled storage unavailable", "SecurityError"); } }); });
    const marker = `35.3 storage ${crypto.randomUUID()}`, gate = await customerActionGate(page, marker, "hold");
    try {
      const dialog = await openCustomerCreate(page, marker);
      await expect(dialog.getByRole("button", { name: "Spara", exact: true })).toBeDisabled();
      await expect(dialog.getByText(/säker.*spara|inte.*bekräft|obekräft/i).first()).toBeVisible();
      expect(gate.attempts()).toBe(0); expect(await customerSnapshot(marker)).toEqual([]);
    } finally { await gate.dispose(); }
  });

  test("B05 E35-3-T-unknown AC6: corrupt unresolved hint cannot enable a fresh customer command", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    const beforeKeys = await page.evaluate(() => Object.keys(sessionStorage));
    const marker = `35.3 corrupt ${crypto.randomUUID()}`, gate = await customerActionGate(page, marker, "lose-response");
    try {
      const dialog = await openCustomerCreate(page, marker);
      await dialog.getByRole("button", { name: "Spara", exact: true }).click(); await gate.observed;
      const hintKeys = await page.evaluate((existing) => Object.keys(sessionStorage).filter((key) => !existing.includes(key)), beforeKeys);
      expect(hintKeys).toHaveLength(1);
      // Discover the actual written hint instead of prescribing a storage key/API.
      await page.evaluate((key) => sessionStorage.setItem(key, "{corrupt-35.3"), hintKeys[0]);
      page.once("dialog", async (prompt) => { await prompt.accept(); }); await page.reload();
      const reopened = await openCustomerCreate(page, marker);
      await expect(reopened.getByRole("button", { name: "Spara", exact: true })).toBeDisabled();
      expect(gate.attempts()).toBe(1); expect((await customerSnapshot(marker))[0].audits).toBe(1);
    } finally { await gate.dispose(); }
  });

  test("B08 E35-3-T-AC4: invalid email on a phone does not create a customer", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await signIn(page, fixture.adminA.email, fixture.adminA.password); await page.goto("/customers");
    const marker = `35.3 phone ${crypto.randomUUID()}`, dialog = await openCustomerCreate(page, marker);
    await dialog.getByLabel("E-post").fill("invalid");
    const save = dialog.getByRole("button", { name: "Spara", exact: true }); await save.scrollIntoViewIfNeeded(); await save.click();
    await expect(dialog.getByTestId("form-error-summary")).toBeVisible();
    await save.click(); await expect(dialog.getByLabel("E-post")).toHaveValue("invalid"); expect(await customerSnapshot(marker)).toEqual([]);
  });

  test("B09 E35-3-T-empty/denied/revoked AC6: successful empty differs from foreign denial and live revocation", async ({ page }) => {
    const isolated = await createTwoTenantFixture();
    try {
      await signIn(page, isolated.adminA.email, isolated.adminA.password);
      await page.goto("/customers");
      await expect(page.getByTestId("customers-empty")).toBeVisible();
      await expect(page.getByTestId("customers-failed")).toHaveCount(0);
      await expect(page.getByTestId("customers-no-results")).toHaveCount(0);
      await expect(page.getByTestId("customers-empty")).toBeVisible();
      await page.goto(`/customers/${fixture.crm.private.id}`);
      await expect(page.getByTestId("customer-not-found")).toBeVisible();
      expect(await page.content()).not.toContain(fixture.crm.private.personnummer);
      expect(await page.content()).not.toContain(fixture.crm.private.displayName);
      await expect(page.getByTestId("customer-not-found").getByRole("heading")).toBeVisible();
      const marker = `35.3 revoked ${crypto.randomUUID()}`, dialog = await openCustomerCreate(page, marker);
      await adminExec("update public.tenant_memberships set status = 'disabled' where tenant_id = $1 and user_id = $2", [isolated.tenantA.id, isolated.adminA.id]);
      await dialog.getByRole("button", { name: "Spara", exact: true }).click();
      await expect(dialog).toBeVisible(); await expect(dialog.getByRole("alert")).toBeVisible();
      await expect(dialog.getByLabel("Visningsnamn")).toHaveValue(marker);
      await expect(dialog.getByRole("button",{name:"Spara",exact:true})).toBeDisabled();
      expect(await customerSnapshot(marker)).toEqual([]);
      expect(await adminQuery("select id from public.audit_events where tenant_id = $1 and target_type = 'customer'", [isolated.tenantA.id])).toEqual([]);
      await expect(dialog.getByRole("alert")).toBeVisible();
    } finally { await cleanupFixture(isolated); }
  });

  test("B10 E35-3-T-AC5/AC7 inherited contracts: facility/contact labels, summary, cancel and focus remain usable", async ({ page }) => {
    await signIn(page, fixture.adminA.email, fixture.adminA.password);
    await page.goto(`/customers/${fixture.crm.company.id}`);
    for (const [triggerId, title] of [["new-facility-button", "Ny anläggning"], ["new-contact-button", "Ny kontakt"]] as const) {
      const trigger = page.getByTestId(triggerId); await waitForHydrated(trigger); await trigger.click();
      const dialog = page.getByRole("dialog", { name: title }); await expect(dialog).toBeVisible();
      const name = dialog.getByRole("textbox", { name: "Namn", exact: true });
      await expect(name).toBeFocused();
      await dialog.getByRole("button", { name: "Spara", exact: true }).click();
      await expect(name).toHaveAttribute("aria-invalid", "true");
      const errorId = await name.getAttribute("aria-describedby"); expect(errorId).toBeTruthy();
      await expect(dialog.locator(`[id="${errorId}"]`)).toBeVisible();
      await expect(dialog.getByTestId("form-error-summary")).toContainText(/.+/);
      await expect(name).toBeVisible();
      await dialog.getByRole("button", { name: "Avbryt", exact: true }).click();
      await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
    }
    const inheritedFixture = JSON.parse(readFileSync(path.join(process.cwd(),"tests/e2e/.auth/fixture.json"),"utf8")) as {calc:{id:string;title:string}};
    await page.goto(`/calculations/${inheritedFixture.calc.id}`);
    await expect(page.getByTestId("calculation-editor")).toBeVisible();
    await expect(page.getByLabel("Titel",{exact:true})).toHaveValue(inheritedFixture.calc.title);
    await expect(page.getByLabel("Titel", { exact: true })).toBeVisible();
    await page.goto("/files");
    const uploadTrigger=page.getByTestId("upload-file-button"); await waitForHydrated(uploadTrigger); await uploadTrigger.click();
    await page.getByTestId("file-index-upload-owner-type").selectOption("calculation");
    await page.getByTestId("file-index-upload-owner").selectOption(inheritedFixture.calc.id);
    await expect(page.getByTestId("file-index-upload-form").locator('input[name="purpose"]')).toHaveValue("calculation_attachment");
    await expect(page.getByTestId("file-index-upload-owner")).toBeVisible();
  });

  // Story 35.6 active ATDD: no skipped tests or fabricated successful commands.
  // Confidence 8: selectors and identities come from CustomerDetail, both child
  // dialogs, ArchiveButton and existing factories. Runtime baseline is UNRUN.
  // D1-D5 apply; the sixteen customer-state bindings are retained in the checklist.
  test("[P0] E35-6-T-AC1/AC7 customer lifecycle keeps one identity and three attributable audits", async ({ page }) => {
    const isolated = await createTwoTenantFixture();
    try {
      // Given a disposable tenant, never a shared auth-fixture customer.
      const marker = `35.6 kund ${crypto.randomUUID()}`;
      await signIn(page, isolated.adminA.email, isolated.adminA.password);
      const create = await openCustomerCreate(page, marker);
      await create.getByRole("button", { name: "Spara", exact: true }).click();
      await expect(create).toHaveCount(0);
      const created = await adminQuery<{ id: string; tenant_id: string; archived_at: Date | null }>(
        "select id, tenant_id, archived_at from public.customers where tenant_id = $1 and display_name = $2",
        [isolated.tenantA.id, marker],
      );
      expect(created).toHaveLength(1);
      expect(created[0]).toMatchObject({ tenant_id: isolated.tenantA.id, archived_at: null });
      const id = created[0].id;
      const edit = await openCustomerEditor(page, id);
      await edit.getByLabel("Ort", { exact: true }).fill("Örnsköldsvik");
      await edit.getByRole("button", { name: "Spara", exact: true }).click();
      await expect(edit).toHaveCount(0);
      expect(await customerSnapshot(marker)).toEqual([expect.objectContaining({ id, city: "Örnsköldsvik", archived_at: null, audits: 2 })]);

      // D1: confirmation is the existing id-only archive, with no reason policy.
      const archive = page.getByRole("button", { name: "Arkivera kund", exact: true });
      await archive.click();
      await expect(page.getByRole("status").filter({ hasText: "Arkivera den här kunden?" })).toBeVisible();
      await expect(page.getByLabel(/arkiv.*orsak|anledning/i)).toHaveCount(0);
      await page.getByRole("button", { name: "Avbryt", exact: true }).click();
      expect((await customerSnapshot(marker))[0]).toMatchObject({ id, archived_at: null, audits: 2 });
      await archive.click(); await archive.click();
      await expect(page).toHaveURL(/\/customers$/);
      const archived = await customerSnapshot(marker);
      expect(archived).toHaveLength(1);
      expect(archived[0]).toMatchObject({ id, city: "Örnsköldsvik", archived_at: expect.any(Date), audits: 3 });
      expect(archived[0].archived_at instanceof Date && Number.isFinite(archived[0].archived_at.getTime())).toBe(true);
      const audit = await adminQuery<{ command: string; tenant_id: string; actor_user_id: string; target_type: string; target_id: string }>(
        "select command, tenant_id, actor_user_id, target_type, target_id from public.audit_events where target_id = $1 order by command", [id],
      );
      expect(audit).toEqual(["customer.archive", "customer.create", "customer.update"].map(command => ({
        command, tenant_id: isolated.tenantA.id, actor_user_id: isolated.adminA.id, target_type: "customer", target_id: id,
      })));
    } finally { await cleanupFixture(isolated); }
  });

  for (const kind of ["facility", "contact"] as const) {
    test(`[P0] E35-6-T-AC1/AC7 ${kind} create/edit/archive preserves exact parent and attributable audit`, async ({ page }) => {
      const isolated = await createTwoTenantFixture();
      try {
        const marker = `35.6 ${kind} ${crypto.randomUUID()}`, editedName = `${marker} ändrad`;
        const customerId = await adminInsertCustomer({ tenant_id: isolated.tenantA.id, customer_type: "company", display_name: `${marker} kund`, org_nr: "556677-8899" });
        const facilityId = await adminInsertFacility({ tenant_id: isolated.tenantA.id, customer_id: customerId, name: `${marker} anläggning` });
        const table = kind === "facility" ? "facilities" : "contacts";
        const title = kind === "facility" ? "Ny anläggning" : "Ny kontakt";
        const editTitle = kind === "facility" ? "Redigera anläggning" : "Redigera kontakt";
        const archiveName = `Arkivera ${kind === "facility" ? "anläggning" : "kontakt"} ${editedName}`;
        await signIn(page, isolated.adminA.email, isolated.adminA.password);
        await page.goto(`/customers/${customerId}`);
        const trigger = page.getByTestId(`new-${kind}-button`); await waitForHydrated(trigger); await trigger.click();
        const create = page.getByRole("dialog", { name: title, exact: true });
        await create.getByRole("textbox", { name: "Namn", exact: true }).fill(marker);
        if (kind === "contact") {
          await create.getByLabel("Anläggning (valfritt)").selectOption(facilityId);
          await create.getByLabel("Primär kontakt", { exact: true }).check();
        }
        await create.getByRole("button", { name: "Spara", exact: true }).click();
        await expect(create).toHaveCount(0);
        const created = await adminQuery<{ id: string; tenant_id: string; customer_id: string; archived_at: Date | null }>(
          `select id, tenant_id, customer_id, archived_at from public.${table} where tenant_id = $1 and name = $2`, [isolated.tenantA.id, marker],
        );
        expect(created).toHaveLength(1);
        expect(created[0]).toMatchObject({ tenant_id: isolated.tenantA.id, customer_id: customerId, archived_at: null });
        const id = created[0].id;
        const record = page.getByRole("listitem").filter({ has: page.getByText(marker, { exact: true }) });
        await expect(record).toHaveCount(1);
        await record.getByRole("button", { name: "Redigera", exact: true }).click();
        const edit = page.getByRole("dialog", { name: editTitle, exact: true });
        if (kind === "contact") {
          expect(await adminQuery("select id, is_primary from public.contacts where id = $1", [id])).toEqual([{ id, is_primary: true }]);
          const primary = edit.getByLabel("Primär kontakt", { exact: true });
          await expect(primary).toBeChecked();
          await primary.uncheck();
          const name = edit.getByRole("textbox", { name: "Namn", exact: true });
          await name.fill("");
          await edit.getByRole("button", { name: "Spara", exact: true }).click();
          await expect(name).toHaveAttribute("aria-invalid", "true");
          await expect(primary).not.toBeChecked();
          expect(await adminQuery("select id, customer_id, is_primary from public.contacts where id = $1", [id]))
            .toEqual([{ id, customer_id: customerId, is_primary: true }]);
          expect(await adminQuery("select command, actor_user_id, target_id from public.audit_events where target_id = $1", [id]))
            .toEqual([{ command: "contact.create", actor_user_id: isolated.adminA.id, target_id: id }]);
        }
        await edit.getByRole("textbox", { name: "Namn", exact: true }).fill(editedName);
        await edit.getByRole("button", { name: "Spara", exact: true }).click();
        await expect(edit).toHaveCount(0);
        const updated = await adminQuery<{ id: string; tenant_id: string; customer_id: string; name: string; archived_at: Date | null }>(
          `select id, tenant_id, customer_id, name, archived_at from public.${table} where id = $1`, [id],
        );
        expect(updated).toEqual([{ id, tenant_id: isolated.tenantA.id, customer_id: customerId, name: editedName, archived_at: null }]);
        if (kind === "contact") {
          await expect(page.getByText("Primär", { exact: true })).toHaveCount(0);
          expect(await adminQuery<{ id: string; facility_id: string; is_primary: boolean }>("select id, facility_id, is_primary from public.contacts where id = $1", [id]))
            .toEqual([{ id, facility_id: facilityId, is_primary: false }]);
        }
        const archive = page.getByRole("button", { name: archiveName, exact: true });
        await archive.click();
        await expect(page.getByLabel(/arkiv.*orsak|anledning/i)).toHaveCount(0);
        await page.getByRole("button", { name: "Avbryt", exact: true }).click();
        expect(await adminQuery(`select id from public.${table} where id = $1 and archived_at is null`, [id])).toHaveLength(1);
        await archive.click(); await archive.click();
        await expect(page.getByText(editedName, { exact: true })).toHaveCount(0);
        const archived = await adminQuery<{ id: string; tenant_id: string; customer_id: string; name: string; archived_at: Date | null }>(
          `select id, tenant_id, customer_id, name, archived_at from public.${table} where id = $1`, [id],
        );
        expect(archived).toEqual([{ id, tenant_id: isolated.tenantA.id, customer_id: customerId, name: editedName, archived_at: expect.any(Date) }]);
        expect(archived[0].archived_at instanceof Date && Number.isFinite(archived[0].archived_at.getTime())).toBe(true);
        expect(await adminQuery("select command, tenant_id, actor_user_id, target_type, target_id from public.audit_events where target_id = $1 order by command", [id]))
          .toEqual(["archive", "create", "update"].map(action => ({ command: `${kind}.${action}`, tenant_id: isolated.tenantA.id,
            actor_user_id: isolated.adminA.id, target_type: kind, target_id: id })));
      } finally { await cleanupFixture(isolated); }
    });
  }

  for (const viewport of [{ width: 360, height: 640 }, { width: 1280, height: 900 }]) {
    for (const kind of ["facility", "contact"] as const) {
      test(`[P1] E35-6-T-AC3/AC4/AC5 ${kind} field summary, focus and corrected persistence at ${viewport.width}x${viewport.height}`, async ({ page }) => {
        const isolated = await createTwoTenantFixture();
        try {
          // E35-6-STATE-validation / E35-6-T-validation and
          // E35-6-STATE-focus-dialog / E35-6-T-focus-dialog: actual child callers only.
          const marker = `35.6 ${kind} Återkommande service ${crypto.randomUUID()}`;
          const customerId = await adminInsertCustomer({ tenant_id: isolated.tenantA.id, customer_type: "company", display_name: `${marker} kund`, org_nr: "556677-8899" });
          await page.setViewportSize(viewport);
          await signIn(page, isolated.adminA.email, isolated.adminA.password);
          await page.goto(`/customers/${customerId}`);
          await expect(page.getByRole("heading", { name: `${marker} kund`, exact: true })).toBeVisible();
          const trigger = page.getByTestId(`new-${kind}-button`); await waitForHydrated(trigger);
          await trigger.scrollIntoViewIfNeeded();
          await trigger.click();
          const title = kind === "facility" ? "Ny anläggning" : "Ny kontakt";
          const dialog = page.getByRole("dialog", { name: title, exact: true });
          const name = dialog.getByRole("textbox", { name: "Namn", exact: true });
          await expect(name).toBeFocused();
          const retained = dialog.getByLabel(kind === "facility" ? "Adress" : "Roll (valfritt)", { exact: true });
          await retained.fill("Lång svensk uppgift som ska behållas efter avvisat försök");
          if (kind === "contact") await dialog.getByLabel("Primär kontakt", { exact: true }).check();
          await dialog.getByRole("button", { name: "Spara", exact: true }).click();
          await expect(name).toHaveAttribute("aria-invalid", "true");
          const errorId = await name.getAttribute("aria-describedby"); expect(errorId).toBeTruthy();
          await expect(dialog.locator(`[id="${errorId}"]`)).toBeVisible();
          const summary = dialog.getByTestId("form-error-summary");
          await summary.scrollIntoViewIfNeeded(); await expect(summary).toBeVisible();
          // The existing summary must connect actual rejected fields to focus.
          await summary.getByRole("link").first().click(); await expect(name).toBeFocused();
          await expect(retained).toHaveValue("Lång svensk uppgift som ska behållas efter avvisat försök");
          if (kind === "contact") await expect(dialog.getByLabel("Primär kontakt", { exact: true })).toBeChecked();
          const table = kind === "facility" ? "facilities" : "contacts";
          expect(await adminQuery(`select id from public.${table} where customer_id = $1`, [customerId])).toEqual([]);
          expect(await adminQuery("select id from public.audit_events where tenant_id = $1 and target_type = $2", [isolated.tenantA.id, kind])).toEqual([]);
          const save = dialog.getByRole("button", { name: "Spara", exact: true });
          await save.focus(); await page.keyboard.press("Tab");
          await expect(dialog.getByRole("button", { name: "Stäng", exact: true })).toBeFocused();
          await page.keyboard.press("Shift+Tab"); await expect(save).toBeFocused();
          await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
          await trigger.click(); await expect(name).toBeFocused();
          await name.fill(marker);
          await save.scrollIntoViewIfNeeded(); await expect(save).toBeVisible();
          await save.click(); await expect(dialog).toHaveCount(0);
          const rows = await adminQuery<{ id: string; tenant_id: string; customer_id: string; name: string }>(
            `select id, tenant_id, customer_id, name from public.${table} where customer_id = $1`, [customerId],
          );
          expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ tenant_id: isolated.tenantA.id, customer_id: customerId, name: marker });
          expect(await adminQuery("select command, actor_user_id, target_id from public.audit_events where tenant_id = $1 and target_type = $2", [isolated.tenantA.id, kind]))
            .toEqual([{ command: `${kind}.create`, actor_user_id: isolated.adminA.id, target_id: rows[0].id }]);
        } finally { await cleanupFixture(isolated); }
      });
    }
  }

  test("[P1] E35-6-T-AC4/AC5 rejected child forms retain fields and close without writes", async ({ page }) => {
    const isolated = await createTwoTenantFixture();
    try {
      const marker = `35.6 kort vy ${crypto.randomUUID()}`;
      const customerId = await adminInsertCustomer({ tenant_id: isolated.tenantA.id, customer_type: "company", display_name: marker, org_nr: "556677-8899" });
      const facilityId = await adminInsertFacility({ tenant_id: isolated.tenantA.id, customer_id: customerId, name: `${marker} anläggning` });
      await page.setViewportSize({ width: 768, height: 640 });
      await signIn(page, isolated.adminA.email, isolated.adminA.password);
      await page.goto(`/customers/${customerId}`);
      for (const kind of ["facility", "contact"] as const) {
        const trigger = page.getByTestId(`new-${kind}-button`); await waitForHydrated(trigger); await trigger.click();
        const title = kind === "facility" ? "Ny anläggning" : "Ny kontakt";
        const dialog = page.getByRole("dialog", { name: title, exact: true });
        const heading = dialog.getByRole("heading", { name: title, exact: true });
        const close = dialog.getByRole("button", { name: "Stäng", exact: true });
        await expect(heading).toBeVisible(); await expect(close).toBeVisible();
        const name = dialog.getByRole("textbox", { name: "Namn", exact: true });
        await expect(name).toBeFocused();
        if (kind === "contact") {
          const facility = dialog.getByLabel("Anläggning (valfritt)");
          await facility.selectOption(facilityId); await expect(facility).toHaveValue(facilityId);
          await dialog.getByLabel("Roll (valfritt)").fill("Samordnare för återkommande service och underhåll");
        }
        const save = dialog.getByRole("button", { name: "Spara", exact: true });
        await save.scrollIntoViewIfNeeded(); await expect(save).toBeVisible(); await save.click();
        await expect(name).toHaveAttribute("aria-invalid", "true");
        const summary = dialog.getByTestId("form-error-summary");
        await summary.scrollIntoViewIfNeeded(); await expect(summary).toBeVisible();
        await summary.getByRole("link").first().click(); await expect(name).toBeFocused(); await expect(name).toBeVisible();
        if (kind === "contact") await expect(dialog.getByLabel("Anläggning (valfritt)")).toHaveValue(facilityId);
        await save.scrollIntoViewIfNeeded(); await expect(save).toBeVisible();
        await close.click(); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
      }
      expect(await adminQuery("select id from public.contacts where customer_id = $1", [customerId])).toEqual([]);
      expect(await adminQuery("select id from public.facilities where customer_id = $1", [customerId])).toEqual([{ id: facilityId }]);
      expect(await adminQuery("select id from public.audit_events where tenant_id = $1", [isolated.tenantA.id])).toEqual([]);
    } finally { await cleanupFixture(isolated); }
  });

  test("[P0] E35-6-T-AC2/AC6 adapted composition keeps exact Documents tuples, independent panels and customer Booking preconnection", async ({ page }) => {
    const isolated = await createTwoTenantFixture();
    try {
      const marker = `35.6 relation ${crypto.randomUUID()}`;
      const customerId = await adminInsertCustomer({ tenant_id: isolated.tenantA.id, customer_type: "company", display_name: marker, org_nr: "556677-8899" });
      const facilityId = await adminInsertFacility({ tenant_id: isolated.tenantA.id, customer_id: customerId, name: `${marker} anläggning` });
      const contactId = await adminInsertContact({ tenant_id: isolated.tenantA.id, customer_id: customerId, facility_id: facilityId, name: `${marker} kontakt` });
      await signIn(page, isolated.adminA.email, isolated.adminA.password);
      for (const [ownerType, ownerId, ownerLabel, suffix] of [
        ["customer", customerId, marker, ""],
        ["facility", facilityId, `${marker} anläggning`, `-facility-${facilityId}`],
        ["contact", contactId, `${marker} kontakt`, `-contact-${contactId}`],
      ]) {
        await page.goto(`/customers/${customerId}`);
        const panel = page.getByTestId(`entity-file-panel${suffix}`);
        await expect(panel).toBeVisible();
        await expect(panel.getByTestId(`file-panel-owner${suffix}`)).toHaveText(ownerLabel);
        await panel.getByTestId(`file-panel-owner${suffix}`).scrollIntoViewIfNeeded();
        await expect(panel.getByTestId(`file-panel-owner${suffix}`)).toBeVisible();
        await expect(panel.getByTestId(`file-panel-owner${suffix}`)).toBeVisible();
        const expectedHref = "/files?" + new URLSearchParams({ module: "crm", ownerType, ownerId });
        const entry = page.getByRole("link", { name: "Visa i Dokument", exact: true }).and(page.locator(`[href="${expectedHref}"]`));
        await expect(entry).toHaveCount(1); await entry.click();
        const url = new URL(page.url());
        expect(url.pathname).toBe("/files");
        expect(Object.fromEntries(url.searchParams)).toMatchObject({ module: "crm", ownerType, ownerId });
        const back = page.getByTestId("documents-context-return");
        await expect(back).toHaveAttribute("href", `/customers/${customerId}`);
        await back.scrollIntoViewIfNeeded(); await expect(back).toBeVisible();
        await expect(back).toBeVisible();
        await back.click(); await expect(page).toHaveURL(new RegExp(`/customers/${customerId}$`));
        await expect(page.getByRole("heading", { name: marker, exact: true })).toBeVisible();
      }
      const booking = page.getByTestId("booking-entry-customer"); await waitForHydrated(booking); await booking.click();
      await expect(page.getByTestId("booking-customer")).toHaveValue(customerId);
      await page.getByTestId("booking-customer").scrollIntoViewIfNeeded(); await expect(page.getByTestId("booking-customer")).toBeVisible();
      await expect(page.getByTestId("booking-customer")).toBeVisible();
      await page.getByTestId("booking-close").click(); await booking.click();
      await expect(page.getByTestId("booking-customer")).toHaveValue(customerId);
      await page.getByTestId("booking-customer").scrollIntoViewIfNeeded(); await expect(page.getByTestId("booking-customer")).toBeVisible();
      await expect(page.getByTestId("booking-customer")).toBeVisible();
      // Full save/reopen and independent booking persistence remain E2E-006's duty.
      // File operation, selected-tuple, lock and signed-access outcomes remain in
      // their existing real producer suites; empty child arrays earn no read proof.
    } finally { await cleanupFixture(isolated); }
  });

  test("[P1] E35-6-T-AC4/AC5 adapted records preserve validation and cancellation", async ({ page }) => {
    const isolated = await createTwoTenantFixture();
    try {
      const marker = `35.6 Örnsköldsviks elinstallationer och återkommande underhåll ${crypto.randomUUID()}`;
      const customerId = await adminInsertCustomer({ tenant_id: isolated.tenantA.id, customer_type: "company", display_name: marker, org_nr: "556677-8899" });
      const facilityId = await adminInsertFacility({ tenant_id: isolated.tenantA.id, customer_id: customerId, name: "Serviceanläggningen med lång svensk benämning i Örnsköldsvik" });
      await adminInsertContact({ tenant_id: isolated.tenantA.id, customer_id: customerId, facility_id: facilityId, name: "Kontaktperson för återkommande service och underhåll" });
      await signIn(page, isolated.adminA.email, isolated.adminA.password);
      for (const viewport of [{ width: 360, height: 640 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(viewport);
        await page.goto(`/customers/${customerId}`);
        await expect(page.getByRole("heading", { name: marker, exact: true })).toBeVisible();
        const edit = page.getByTestId("edit-customer-button"); await waitForHydrated(edit);
        await expect(page.getByRole("link", { name: "Tillbaka till kunder", exact: true })).toBeVisible();
        for (const kind of ["facility", "contact"] as const) {
          const recordHeading = page.getByRole("heading", { name: kind === "facility" ? "Serviceanläggningen med lång svensk benämning i Örnsköldsvik" : "Kontaktperson för återkommande service och underhåll", exact: true });
          await expect(recordHeading).toBeVisible();
          const trigger = page.getByTestId(`new-${kind}-button`);
          await trigger.click();
          const dialog = page.getByRole("dialog", { name: kind === "facility" ? "Ny anläggning" : "Ny kontakt", exact: true });
          const name = dialog.getByRole("textbox", { name: "Namn", exact: true });
          await expect(name).toBeFocused();
          await expect(name).toBeVisible();
          await dialog.getByRole("button", { name: "Spara", exact: true }).click();
          await expect(name).toHaveAttribute("aria-invalid", "true");
          const summary = dialog.getByTestId("form-error-summary");
          await summary.scrollIntoViewIfNeeded(); await expect(summary).toBeVisible();
          await summary.getByRole("link").first().click(); await expect(name).toBeFocused();
          await expect(name).toBeVisible();
          if (viewport.width === 360) {
            await summary.getByRole("link").first().click(); await expect(name).toBeFocused(); await expect(name).toBeVisible();
            await page.goto(`/customers/${customerId}`);
          } else {
            await page.keyboard.press("Escape"); await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused();
          }
        }
        const archive = page.getByRole("button", { name: "Arkivera kund", exact: true });
        await archive.click();
        const confirmation = page.getByRole("status").filter({ hasText: "Arkivera den här kunden?" });
        await confirmation.scrollIntoViewIfNeeded(); await expect(confirmation).toBeVisible();
        await expect(confirmation).toBeVisible();
        await page.getByRole("button", { name: "Avbryt", exact: true }).click();
        expect(await adminQuery("select id from public.customers where id = $1 and archived_at is null", [customerId])).toEqual([{ id: customerId }]);
        expect(await adminQuery("select id from public.audit_events where tenant_id = $1", [isolated.tenantA.id])).toEqual([]);
      }
    } finally { await cleanupFixture(isolated); }
  });
});
