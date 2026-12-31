import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { ReactNode } from "react";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const { createElement } = require("react") as typeof import("react");
const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
const runtime: unknown = require("react/jsx-runtime");
const root = new URL("../../../../src/", import.meta.url);
const tenantId = "synthetic-own-tenant";
const nextAttempt = "2030-01-02T03:04:00Z";
const privateMarker = "SYNTHETIC_PRIVATE_DETAIL";
type Item = {
  id: string; reference: string; state: "queued" | "retry" | "sending" | "sent" | "failed" | "suppressed" | "cancelled";
  attempts: number; nextAttemptAt: string | null;
};
type Model = { data: Item[]; error: { code: string } | null };
function row(state: string, attempts: number) {
  return {
    id: `synthetic-outbox-${state}-${attempts}`, subject_type: "quote", subject_id: "synthetic-subject",
    logical_period: "2026-01-02", state, attempts, next_attempt_at: nextAttempt,
    recipient_hash: privateMarker, recipient_normalized: privateMarker,
    template_params: { internal: privateMarker }, provider_message_id: privateMarker,
    failure_detail: privateMarker, tenant_id: tenantId,
  };
}
const snapshot = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

/** Actual read model + actual table SSR. Authorization, context and the one RPC
 * are synthetic import seams; no actual resolver, matrix, client, mail or SDK is loaded. */
function setup(options: {
  rows?: ReturnType<typeof row>[] | null; contextOk?: boolean; contextRoles?: readonly unknown[];
  omitContextRoles?: boolean; contextRole?: string; rpcError?: boolean;
} = {}) {
  const calls = { context: 0, capability: 0, client: 0, rpc: [] as { name: string; args: Record<string, unknown> }[], roles: [] as readonly unknown[][], receivedClient: undefined as unknown };
  const client = { rpc: async (name: string, args: Record<string, unknown>) => {
    calls.rpc.push({ name, args: {...args} });
    return { data: options.rows === undefined ? [] : options.rows, error: options.rpcError ? { message: privateMarker } : null };
  } };
  function load(relative: string) {
    assert.ok(relative === "server/read-models/email-outbox.ts" || relative === "components/notifications/EmailOutboxQueue.tsx");
    const code = ts.transpileModule(readFileSync(new URL(relative, root), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const holder = { exports: {} as Record<string, unknown> };
    const imports: Record<string, unknown> = {
      "react/jsx-runtime": runtime,
      "@/server/db/supabase-server-client": { createSupabaseServerClient: async () => { calls.client += 1; return client; } },
      "@/server/auth/resolve-tenant-context": { resolveTenantContext: async (args: { client?: unknown }) => {
        calls.context += 1; calls.receivedClient = args.client;
        return options.contextOk === false ? { ok: false, code: "TENANT_MEMBERSHIP_REQUIRED", message: privateMarker } : {
          ok: true, data: { tenantId, role: options.contextRole ?? "tenant_admin",
            ...(options.omitContextRoles ? {} : { roles: options.contextRoles ?? ["tenant_admin"] }) },
        };
      } },
      "@/server/authz/permission-matrix": { resolveCapability: (args: { roles: readonly unknown[]; module: string; capability: string }) => {
        calls.capability += 1;
        assert.equal(args.module, "notifications"); assert.equal(args.capability, "Notifications.View");
        calls.roles = [...calls.roles, [...args.roles]];
        return { granted: args.roles.includes("tenant_admin") };
      } },
    };
    runInNewContext(code, { module: holder, exports: holder.exports, require(name: string) {
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error("Unapproved outbox status test import");
    } }, { timeout: 1000 });
    return holder.exports;
  }
  const read = load("server/read-models/email-outbox.ts").readEmailOutboxQueue as (options?: { client?: object; roles?: readonly unknown[] }) => Promise<Model>;
  const Queue = load("components/notifications/EmailOutboxQueue.tsx").EmailOutboxQueue as (props: { items: readonly Item[] }) => ReactNode;
  return { read, client, calls, render: (items: readonly Item[]) => renderToStaticMarkup(createElement(Queue, { items })) };
}
function assertRead(h: ReturnType<typeof setup>, injected: boolean) {
  assert.equal(h.calls.context, 1); assert.equal(h.calls.capability, 1);
  assert.equal(h.calls.client, injected ? 0 : 1);
  assert.equal(h.calls.receivedClient, injected ? h.client : undefined);
  assert.deepEqual(h.calls.rpc, [{ name: "read_email_outbox_queue", args: { p_tenant_id: tenantId } }]);
}
function assertNoControlsOrPrivateData(html: string) {
  assert.doesNotMatch(html, /<form|<button|<input|<a[\s>]/);
  assert.ok(!html.includes(privateMarker)); assert.ok(!html.includes(tenantId));
}

for (const state of ["sending", "sent"] as const) {
  for (const attempts of [0, 4]) {
    test(`${state} after ${attempts} attempts retains its recorded status and never displays a next attempt`, async () => {
      const raw = row(state, attempts), before = JSON.stringify(raw);
      const h = setup({ rows: [raw] }); const model = await h.read(); assertRead(h, false);
      assert.equal(model.error, null);
      assert.deepEqual(snapshot(model.data), [{
        id: raw.id, reference: "quote:synthetic-subject:2026-01-02", state, attempts, nextAttemptAt: null,
      }]);
      const html = h.render(model.data);
      assert.match(html, state === "sending" ? /<td(?:\s[^>]*)?>Skickas<\/td>/ : /<td(?:\s[^>]*)?>Skickad<\/td>/);
      assert.doesNotMatch(html, /Nästa försök:|<time\b|<td(?:\s[^>]*)?>Köad<|<td(?:\s[^>]*)?>Försök igen</);
      assert.match(html, /<td(?:\s[^>]*)?>—<\/td>/); assertNoControlsOrPrivateData(html);
      assert.equal(JSON.stringify(raw), before);
    });
  }
}

test("all other mapping and next-attempt rules retain their original semantics and labels", async () => {
  const fixtures = [
    { raw: row("queued", 0), state: "queued", next: nextAttempt },
    { raw: row("queued", 3), state: "retry", next: nextAttempt },
    { raw: row("failed", 3), state: "failed", next: null },
    { raw: row("suppressed", 0), state: "suppressed", next: null },
    { raw: row("cancelled", 4), state: "cancelled", next: null },
    { raw: row("legacy-unknown", 0), state: "queued", next: nextAttempt },
    { raw: row("legacy-unknown", 2), state: "retry", next: nextAttempt },
  ];
  const h = setup({ rows: fixtures.map(f => f.raw) }); const model = await h.read(); assertRead(h, false);
  assert.equal(model.error, null);
  assert.deepEqual(snapshot(model.data.map(item => ({ state: item.state, attempts: item.attempts, next: item.nextAttemptAt }))),
    fixtures.map(f => ({ state: f.state, attempts: f.raw.attempts, next: f.next })));
  const html = h.render(model.data);
  for (const copy of ["Köad", "Försök igen", "Misslyckad — kunde inte levereras", "Undertryckt", "Avbruten", "Nästa försök:"]) assert.ok(html.includes(copy));
  assertNoControlsOrPrivateData(html);
});

test("default and injected clients keep the exact tenant RPC and unchanged redacted DTO", async () => {
  for (const injected of [false, true]) {
    const h = setup({ rows: [row("sent", 2)] });
    const model = await h.read(injected ? { client: h.client } : undefined); assertRead(h, injected);
    assert.equal(model.error, null);
    assert.deepEqual(Object.keys(model.data[0]).sort(), ["attempts", "id", "nextAttemptAt", "reference", "state"]);
    const serialized = JSON.stringify(model);
    for (const forbidden of [privateMarker, "recipient_hash", "recipient_normalized", "template_params", "provider_message_id", "failure_detail", "tenant_id"]) assert.ok(!serialized.includes(forbidden));
    assertNoControlsOrPrivateData(h.render(model.data));
  }
});

test("denied tenant context withholds rows before capability, client or RPC", async () => {
  const h = setup({ contextOk: false, rows: [row("sent", 2)] }); const model = await h.read();
  assert.deepEqual(snapshot(model), { data: [], error: { code: "FORBIDDEN" } });
  assert.equal(h.calls.context, 1); assert.equal(h.calls.capability, 0); assert.equal(h.calls.client, 0); assert.equal(h.calls.rpc.length, 0);
});

test("explicit roles and current context roles remain authoritative with existing legacy fallback", async () => {
  const explicit = setup({ rows: [row("sent", 2)] });
  assert.deepEqual(snapshot(await explicit.read({ roles: ["montor"] })), { data: [], error: { code: "FORBIDDEN" } });
  assert.equal(explicit.calls.rpc.length, 0); assert.equal(explicit.calls.client, 0); assert.deepEqual(explicit.calls.roles, [["montor"]]);
  const context = setup({ contextRole: "tenant_admin", contextRoles: ["montor"], rows: [row("sending", 0)] });
  assert.deepEqual(snapshot(await context.read()), { data: [], error: { code: "FORBIDDEN" } });
  assert.equal(context.calls.rpc.length, 0); assert.deepEqual(context.calls.roles, [["montor"]]);
  const legacy = setup({ omitContextRoles: true, rows: [row("sent", 2)] });
  assert.equal((await legacy.read()).data[0].state, "sent"); assertRead(legacy, false);
  assert.deepEqual(legacy.calls.roles, [["tenant_admin"]]);
});

test("RPC error remains unavailable and never exposes partial data or synthetic failure details", async () => {
  const h = setup({ rows: [row("sent", 2)], rpcError: true }); const model = await h.read(); assertRead(h, false);
  assert.deepEqual(snapshot(model), { data: [], error: { code: "UNAVAILABLE" } });
  assert.ok(!JSON.stringify(model).includes(privateMarker));
});

test("successful empty and null results retain the existing empty table without new controls", async () => {
  for (const data of [[], null]) {
    const h = setup({ rows: data }); const model = await h.read(); assertRead(h, false);
    assert.deepEqual(snapshot(model), { data: [], error: null });
    const html = h.render(model.data); assert.match(html, /Inga e-postmeddelanden i kön/);
    assertNoControlsOrPrivateData(html);
  }
});
