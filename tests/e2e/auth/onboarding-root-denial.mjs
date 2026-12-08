import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { requireNativeBrowserEndpoint, runtimeRoot } from "./native-recipient-runtime-metadata.mjs";
import { requireSingleDependencyGraph } from "./native-recipient-exact-app.mjs";

const need = value => { if (!value) throw new Error("ONBOARDING_DEFAULT_DENIAL_NOT_QUALIFIED"); };
let qualified;
function bounded(promise, milliseconds = 1500) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("ONBOARDING_DENIAL_DEADLINE")), milliseconds); })])
    .finally(() => clearTimeout(timer));
}

/** A denied request is owned by this private context; no child identity is promoted. */
export async function qualifyOnboardingDefaultDenial(browser) {
  requireNativeBrowserEndpoint();
  const source = requireSingleDependencyGraph();
  const intent = JSON.parse(readFileSync(join(runtimeRoot(), "run-intent.json"), "utf8"));
  need(JSON.stringify(source) === JSON.stringify(intent.source));
  const build = createHash("sha256").update(readFileSync(join(process.env.GITHUB_WORKSPACE, "app/.next/BUILD_ID"))).digest("hex");
  need(build === intent.buildIdSHA256);
  if (qualified) {
    need(qualified.head === source.carrierHead && qualified.build === build);
    return;
  }
  let hits = 0, connections = 0, bytes = 0, denied = 0, context, sink, primary, sinkClosed = false, contextClosed = false;
  let wake;
  const pending = new Set();
  const sinkSettled = new Promise(resolve => { wake = resolve; });
  try {
    sink = createServer((_, response) => { hits += 1; response.writeHead(404); response.end(); });
    sink.on("connection", socket => { connections += 1; socket.on("data", part => { bytes = Math.min(16_385, bytes + part.length); }); });
    await bounded(new Promise((resolve, reject) => { sink.once("error", reject); sink.listen(0, "127.0.0.1", resolve); }));
    const address = sink.address();
    need(address && typeof address === "object" && address.address === "127.0.0.1" && Number.isInteger(address.port));
    const target = `http://127.0.0.1:${address.port}/owned-denial`;
    context = await browser.newContext({ storageState: { cookies: [], origins: [] }, serviceWorkers: "block", acceptDownloads: false });
    await context.routeWebSocket(/.*/, socket => socket.close());
    await context.route("**/*", route => {
      const task = (async () => {
        need(route.request().url() === target && denied < 2);
        denied += 1;
        await route.abort("blockedbyclient");
      })();
      pending.add(task);
      task.then(() => { pending.delete(task); if (denied === 2 && pending.size === 0) wake(); }, () => { primary ??= new Error("ONBOARDING_DENIAL_HANDLER_FAILED"); wake(); });
      return task;
    });
    const page = await context.newPage();
    need(page.url() === "about:blank");
    await page.setContent('<button type="button" id="open">Open</button>');
    await page.evaluate(href => { document.getElementById("open").onclick = () => { window.open(href, "_blank"); }; }, target);
    await page.locator("#open").click({ timeout: 1500, noWaitAfter: true });
    await page.evaluate(href => { const frame = document.createElement("iframe"); frame.src = href; document.body.append(frame); }, target);
    await bounded(sinkSettled);
    need(!primary && denied === 2 && pending.size === 0 && hits === 0 && connections === 0 && bytes === 0);
  } catch (failure) { primary ??= failure; }
  finally {
    if (context) {
      try { await bounded(context.close()); contextClosed = true; } catch (failure) { primary ??= failure; }
    }
    if (sink) {
      try { await bounded(new Promise((resolve, reject) => sink.close(error => error ? reject(error) : resolve()))); sinkClosed = true; }
      catch (failure) { primary ??= failure; }
    }
  }
  need(!primary && contextClosed && sinkClosed && pending.size === 0 && denied === 2 && hits === 0 && connections === 0 && bytes === 0);
  qualified = Object.freeze({ head: source.carrierHead, build });
}

export function requireOnboardingDefaultDenial() {
  need(qualified && qualified.head === process.env.GITHUB_SHA);
}
