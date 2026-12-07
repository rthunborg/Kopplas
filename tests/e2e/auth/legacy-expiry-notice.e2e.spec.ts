import type { BrowserContext, Page } from "@playwright/test";
import { test } from "./native-recipient-network-fixture";

const origin = "https://127.0.0.1:58343";
const confirmation = "/auth/invite/confirm";
const completion = "/auth/invite/complete";
const providerDescription = "Email link is invalid or has expired";
const unavailable = "Länken har gått ut eller är inte längre giltig. Begär en ny länk och försök igen.";
const generic = "Länken kunde inte bekräftas. Begär en ny länk och försök igen.";
const rawKeys = /(?:access_token|refresh_token|token_hash|error_code|error_description|otp_expired|access_denied)/i;

const observations = [
  { role: "RECOVERY_UNAVAILABLE", inputSearch: "", outputSearch: "", copy: unavailable },
  { role: "INVITE_STAYS_GENERIC", inputSearch: "?type=invite", outputSearch: "?recoveryLink=generic", copy: generic },
] as const;

type Observation = typeof observations[number];
type Phase = "SIGNED_OUT" | "NAVIGATION" | "REDIRECT" | "INHERITANCE" | "COPY_AND_SCRUB" | "AUTH_QUIET" | "PAGE_CLOSE" | "COMPLETE";
type ClosedObservation = {
  role: Observation["role"];
  phase: Phase;
  redirect307: boolean;
  inheritedBeforeHydration: boolean;
  fixedCopyAndScrub: boolean;
  browserAuthQuiet: boolean;
  pageClosed: boolean;
};

function insist(condition: unknown): asserts condition {
  if (!condition) throw new Error("LEGACY_EXPIRY_NOTICE_OBSERVATION_REFUSED");
}

async function observe(context: BrowserContext, observation: Observation): Promise<ClosedObservation> {
  const result: ClosedObservation = { role: observation.role, phase: "SIGNED_OUT", redirect307: false,
    inheritedBeforeHydration: false, fixedCopyAndScrub: false, browserAuthQuiet: false, pageClosed: false };
  let page: Page | undefined;
  let foreignOrAuthAttempted = false;
  const observeRequest = (request: { url(): string }) => {
    try {
      const requestUrl = new URL(request.url());
      if (requestUrl.origin !== origin || requestUrl.pathname.startsWith("/auth/v1/")) foreignOrAuthAttempted = true;
    } catch { foreignOrAuthAttempted = true; }
  };
  context.on("request", observeRequest);
  try {
    insist(context.pages().length === 0 && (await context.cookies()).length === 0);
    result.phase = "NAVIGATION";
    page = await context.newPage();
    await page.addInitScript(({ expectedOrigin, expectedPath, expectedDescription }) => {
      if (window.top !== window || location.origin !== expectedOrigin || location.pathname !== expectedPath) return;
      const fields = new URLSearchParams(location.hash.slice(1));
      const inherited = fields.size === 3 && fields.get("error") === "access_denied"
        && fields.get("error_code") === "otp_expired" && fields.get("error_description") === expectedDescription;
      Object.defineProperty(window, "__eraExpiryFragmentAtDocumentStart", { value: inherited });
    }, { expectedOrigin: origin, expectedPath: completion, expectedDescription: providerDescription });

    const fragment = new URLSearchParams({ error: "access_denied", error_code: "otp_expired", error_description: providerDescription });
    const final = await page.goto(`${origin}${confirmation}${observation.inputSearch}#${fragment}`, { waitUntil: "load" });
    result.phase = "REDIRECT";
    const request = final?.request();
    const entry = request?.redirectedFrom();
    const redirect = await entry?.response();
    insist(final && request && entry && redirect);
    insist(final.status() === 200 && request.isNavigationRequest() && request.frame() === page.mainFrame()
      && request.method() === "GET" && entry.isNavigationRequest() && entry.method() === "GET"
      && entry.redirectedFrom() === null && request.redirectedTo() === null && redirect.status() === 307);
    const entryUrl = new URL(entry.url());
    const targetUrl = new URL(request.url());
    insist(entryUrl.origin === origin && entryUrl.pathname === confirmation && entryUrl.search === observation.inputSearch
      && targetUrl.origin === origin && targetUrl.pathname === completion && targetUrl.search === observation.outputSearch
      && await redirect.headerValue("location") === `${origin}${completion}${observation.outputSearch}`);
    result.redirect307 = true;

    result.phase = "INHERITANCE";
    insist(await page.evaluate(() => (window as Window & { __eraExpiryFragmentAtDocumentStart?: unknown })
      .__eraExpiryFragmentAtDocumentStart === true));
    result.inheritedBeforeHydration = true;

    result.phase = "COPY_AND_SCRUB";
    await page.waitForFunction(({ expected, expectedSearch }) => location.hash === "" && location.search === expectedSearch
      && document.querySelectorAll("[role=status]").length === 1
      && document.querySelector("[role=status]")?.textContent === expected,
    { expected: observation.copy, expectedSearch: observation.outputSearch }, { timeout: 10_000 });
    insist(await page.evaluate(({ expectedOrigin, expectedPath, expectedSearch, forbidden, description }) => {
      const value = new URL(location.href);
      const text = document.body.innerText;
      return value.origin === expectedOrigin && value.pathname === expectedPath && value.search === expectedSearch && !value.hash
        && !new RegExp(forbidden, "i").test(text) && !text.includes(description);
    }, { expectedOrigin: origin, expectedPath: completion, expectedSearch: observation.outputSearch,
      forbidden: rawKeys.source, description: providerDescription }));
    result.fixedCopyAndScrub = true;

    result.phase = "AUTH_QUIET";
    insist(page.frames().length === 1 && context.pages().length === 1 && (await context.cookies()).length === 0
      && await page.evaluate(() => localStorage.length === 0 && sessionStorage.length === 0));
    result.browserAuthQuiet = !foreignOrAuthAttempted;
    insist(result.browserAuthQuiet);
    result.phase = "COMPLETE";
  } catch { /* The output retains only the closed phase and booleans. */ }
  finally {
    if (page) {
      try { await page.close(); result.pageClosed = page.isClosed() && context.pages().length === 0; }
      catch { /* The outer context and carrier still own teardown. */ }
    }
    result.browserAuthQuiet = result.browserAuthQuiet && !foreignOrAuthAttempted;
    if (result.phase === "COMPLETE" && !result.browserAuthQuiet) result.phase = "AUTH_QUIET";
    if (result.phase === "COMPLETE" && !result.pageClosed) result.phase = "PAGE_CLOSE";
    context.off("request", observeRequest);
  }
  return result;
}

test.use({ trace: "off", video: "off", screenshot: "off", serviceWorkers: "block", ignoreHTTPSErrors: false,
  storageState: { cookies: [], origins: [] }, acceptDownloads: false });

test("LEGACY_RECOVERY_EXPIRY_NOTICE_REDIRECTS", async ({ context }, info) => {
  insist(process.env.NEXT_PUBLIC_APP_URL === origin && info.project.name === "chromium" && info.project.use.baseURL === origin
    && info.project.retries === 0 && info.retry === 0);
  const closed: ClosedObservation[] = [];
  for (const observation of observations) closed.push(await observe(context, observation));
  await info.attach("era-legacy-expiry-notice-closed", { body: Buffer.from(JSON.stringify({ schemaVersion: 1, observations: closed })),
    contentType: "application/json" });
  insist(closed.every(result => result.phase === "COMPLETE"));
});
