import { test as base, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import https from "node:https";
import { X509Certificate, createHash } from "node:crypto";
import { runtimeRoot } from "./native-recipient-runtime-metadata.mjs";
import { witness } from "./native-recipient-case-diagnostic.mjs";
export type { Page, TestInfo } from "@playwright/test";
/** Ordinary page/context semantics, with no synthetic response or other origin. */
export const test = base.extend({
  context: async ({ context }, provide) => {
    let forbidden = false;
    await witness(base, "FIXTURE_CERTIFICATE_ENTERED");
    const root = runtimeRoot(), cert = new X509Certificate(readFileSync(join(root, "loopback.cer")));
    const manifest = JSON.parse(readFileSync(join(root, "certificate.json"), "utf8")) as { spki: string };
    await witness(base, "FIXTURE_TLS_HEALTH_ENTERED");
    await new Promise<void>((done, reject) => {
      const request = https.get("https://localhost:58343/__era_native_tls_ready", { ca: cert.toString(), timeout: 3_000, rejectUnauthorized: true, agent: false, family: 4, lookup(host, _options, done) { if (host !== "localhost") return done(new Error("NATIVE_TLS_LOCALHOST_REQUIRED"), "", 4); done(null, "127.0.0.1", 4); } }, response => {
        const peer = new X509Certificate((response.socket as import("node:tls").TLSSocket).getPeerCertificate().raw);
        const spki = createHash("sha256").update(peer.publicKey.export({ type: "spki", format: "der" })).digest("base64");
        let count = 0; const pieces: Buffer[] = [];
        response.on("data", (part: Buffer) => { count += part.length; if (count > 512) { request.destroy(); reject(new Error("NATIVE_TLS_HEALTH_CAP")); } else pieces.push(part); });
        response.on("end", () => { if (response.statusCode !== 200 || spki !== manifest.spki || Buffer.concat(pieces).toString() !== '{"kind":"ERA_NATIVE_TLS","origin":"https://localhost:58343"}') reject(new Error("NATIVE_TLS_HEALTH_IDENTITY")); else done(); });
      });
      request.on("error", () => reject(new Error("NATIVE_TLS_HEALTH_UNAVAILABLE"))); request.on("timeout", () => request.destroy());
    });
    await witness(base, "FIXTURE_TLS_HEALTH_PASSED");
    await witness(base, "FIXTURE_POLICY_ENTERED");
    await context.routeWebSocket(/.*/, socket => { forbidden = true; socket.close(); });
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === "https://localhost:58343" && !url.username && !url.password) await route.continue();
      else { forbidden = true; await route.abort("blockedbyclient"); }
    });
    await witness(base, "FIXTURE_POLICY_PASSED");
    await witness(base, "FIXTURE_CONTEXT_USE_ENTERED");
    try { await provide(context); } finally {
      // Preserve the original immediate one-time guard decision before any marker await.
      if (forbidden) {
        await witness(base, "FIXTURE_CONTEXT_TEARDOWN_ENTERED");
        await witness(base, "FIXTURE_POLICY_CLEANUP_FAILED");
        throw new Error("NATIVE_RECIPIENT_FOREIGN_BROWSER_TRANSPORT");
      }
      await witness(base, "FIXTURE_CONTEXT_TEARDOWN_ENTERED");
      await witness(base, "FIXTURE_POLICY_CLEANUP_PASSED");
    }
  },
});
export { expect };
