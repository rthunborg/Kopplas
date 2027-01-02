import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { SupabaseClient } from "@supabase/supabase-js";
import { readCenterPageRows } from "@/server/notifications/center-page";
import { parseCenterPage, type CenterPage, type CenterReadRequest } from "@/components/notifications/center-page-contract";

type RestClient = ReturnType<SupabaseClient["schema"]>;
type FetchPort = NonNullable<RestClient["fetch"]>;
type ReaderClient = Parameters<typeof readCenterPageRows>[0];
// Resolve the existing transitive SDK from its owning package, not a new dependency.
const packageRequire = createRequire(createRequire(import.meta.url).resolve("@supabase/supabase-js"));
const { PostgrestClient } = packageRequire("@supabase/postgrest-js") as {
  PostgrestClient: new (url: string, options: { schema: string; fetch: FetchPort }) => RestClient;
};
const scope = { tenantId: "aaaaaaaa-0000-4000-8000-000000000001", recipientUserId: "bbbbbbbb-0000-4000-8000-000000000002" };
const filters = { moduleOrCategory: "all", readState: "all" as const, fromDate: "" };
const request = (): CenterReadRequest => ({ filters: { ...filters }, after: null });
const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
function notices(count: number, category = "quote.follow_up_due", createdAt = "2026-07-16T12:00:00.123456Z") {
  return Array.from({ length: count }, (_, index) => ({ id: id(9000 - index), category,
    title: "Testnotis", body: "", route: "/notifications", read_at: null, created_at: createdAt }));
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
type HeldBody = ReturnType<typeof deferred> & { release?: () => void };
type Reply = { status?: number; data?: unknown; abort?: boolean; unknownStatus?: boolean; held?: HeldBody };
type Trace = { phase: "observer" | "sdk"; response: Response; statusReads: number; okReads: number; textReads: number; returnedUnused: boolean };
type Forward = { input: Parameters<FetchPort>[0]; init: Parameters<FetchPort>[1]; trace?: Trace };

/** No Supabase/Auth constructor runs: schema operates on a receiver holding inert rest. */
function fixture(replies: readonly Reply[]) {
  const failures: string[] = [];
  const clones: RestClient[] = [];
  const traces: Trace[] = [];
  const forwards = new Map<Parameters<FetchPort>[1], Forward>();
  let calls = 0, responseClones = 0;
  const invariant = (ok: boolean, message: string) => { if (!ok) failures.push(message); };
  const nativeStatus = Object.getOwnPropertyDescriptor(Response.prototype, "status")!.get!;
  const nativeOk = Object.getOwnPropertyDescriptor(Response.prototype, "ok")!.get!;
  const opaqueFetch: FetchPort = async (input, init) => {
    calls++;
    const forward = forwards.get(init);
    invariant(forward?.input === input && forward?.init === init, "input/init must be forwarded unchanged");
    const reply = replies[calls - 1];
    if (!reply) { failures.push("unexpected extra forwarding"); throw new Error("Unexpected forwarding"); }
    if (reply.abort) throw new DOMException("Synthetic abort", "AbortError");
    const status = reply.status ?? 200;
    const body = JSON.stringify(reply.data ?? []);
    let payload: BodyInit | null = status === 204 ? null : body;
    if (reply.held) {
      payload = new ReadableStream<Uint8Array>({ start(controller) {
        reply.held!.release = () => { controller.enqueue(new TextEncoder().encode(body)); controller.close(); };
      } });
    }
    const response = reply.unknownStatus ? Response.error()
      : new Response(payload, { status, headers: { "content-type": "application/json" } });
    const trace: Trace = { phase: "observer", response, statusReads: 0, okReads: 0, textReads: 0, returnedUnused: false };
    if (forward) forward.trace = trace;
    traces.push(trace);
    Object.defineProperty(response, "status", { get() {
      if (trace.phase === "observer") { trace.statusReads++; invariant(!response.bodyUsed, "status observed before consumption"); }
      return nativeStatus.call(response) as number;
    } });
    Object.defineProperty(response, "ok", { get() {
      if (trace.phase === "observer") { trace.okReads++; invariant(!response.bodyUsed, "success observed before consumption"); }
      return nativeOk.call(response) as boolean;
    } });
    Object.defineProperty(response, "clone", { value() { responseClones++; throw new Error("Response clone forbidden"); } });
    Object.defineProperty(response, "text", { value() {
      trace.textReads++; invariant(trace.phase === "sdk", "only SDK consumes the body");
      reply.held?.resolve();
      return Response.prototype.text.call(response);
    } });
    return response;
  };
  const rest = new PostgrestClient("https://notifications.invalid/rest/v1", { schema: "public", fetch: opaqueFetch });
  const originalSchema = rest.schema.bind(rest);
  Object.defineProperty(rest, "schema", { value: (schema: string) => {
    invariant(schema === "public", "only public schema requested");
    const clone = originalSchema(schema);
    clones.push(clone);
    invariant(clone !== rest && clone.fetch === opaqueFetch, "schema clone preserves original transport");
    let current = clone.fetch;
    Object.defineProperty(clone, "fetch", { configurable: true, enumerable: true, get: () => current,
      set: (observe: FetchPort) => { current = async (input, init) => {
        const forward: Forward = { input, init };
        forwards.set(init, forward);
        try {
          const response = await observe(input, init);
          invariant(response === forward.trace?.response, "identical Response returned to SDK");
          invariant(!response.bodyUsed, "Response still unconsumed before SDK");
          if (forward.trace) { forward.trace.returnedUnused = !response.bodyUsed; forward.trace.phase = "sdk"; }
          return response;
        } finally { forwards.delete(init); }
      }; }
    });
    return clone;
  } });
  const receiver: object = Object.create(SupabaseClient.prototype) as object;
  Object.defineProperty(receiver, "rest", { value: rest });
  const client = receiver as ReaderClient;
  return {
    read: (input = request()) => readCenterPageRows(client, scope, input),
    get calls() { return calls; }, clones,
    assertClean(expectedCalls: number) {
      assert.deepEqual(failures, []);
      assert.equal(calls, expectedCalls);
      assert.equal(clones.length, expectedCalls);
      assert.equal(new Set(clones).size, expectedCalls);
      assert.equal(rest.fetch, opaqueFetch);
      assert.equal(responseClones, 0);
      assert.equal(forwards.size, 0);
      for (const trace of traces) {
        assert.ok(trace.statusReads > 0 && trace.okReads > 0);
        assert.equal(trace.returnedUnused, true);
        assert.equal(trace.textReads, 1);
      }
    },
  };
}
function unavailable(page: CenterPage, denied = false) {
  assert.ok(parseCenterPage(page));
  assert.equal(page.unavailable, true);
  assert.deepEqual(page.items, []);
  assert.equal(page.unreadCount, 0);
  assert.deepEqual(page.scanStatus, { kind: "hidden" });
  assert.equal(page.page.hasMore, false);
  assert.equal(page.page.nextCursor, null);
  assert.equal(page.denied === true, denied);
}
function ready(page: CenterPage, count: number, hasMore = false) {
  assert.ok(parseCenterPage(page));
  assert.equal(page.unavailable, false);
  assert.equal(page.items.length, count);
  assert.equal(page.page.hasMore, hasMore);
}

test("genuine empty 200 is a successful complete page", async () => {
  const h = fixture([{ data: [] }]);
  const page = await h.read(); ready(page, 0);
  assert.equal(page.page.nextCursor, null); h.assertClean(1);
});
for (const data of [[], notices(1)]) test(`404 array of ${data.length} rows never becomes empty success`, async () => {
  const h = fixture([{ status: 404, data }]); unavailable(await h.read()); h.assertClean(1);
});
test("malformed successful response remains unavailable", async () => {
  const h = fixture([{ data: [{ id: "malformed" }] }]); unavailable(await h.read()); h.assertClean(1);
});
test("native unknown-status error response fails closed", async () => {
  const h = fixture([{ unknownStatus: true }]); unavailable(await h.read()); h.assertClean(1);
});
for (const status of [401, 403]) test(`${status} preserves explicit denial`, async () => {
  const h = fixture([{ status, data: [] }]); unavailable(await h.read(), true); h.assertClean(1);
});
for (const count of [1, 100]) test(`206 with ${count} rows cannot assert completion`, async () => {
  const h = fixture([{ status: 206, data: notices(count) }]); unavailable(await h.read()); h.assertClean(1);
});
test("206 with actual full lookahead returns only the bounded page", async () => {
  const h = fixture([{ status: 206, data: notices(101) }]);
  const page = await h.read(); ready(page, 100, true);
  assert.equal(page.page.nextCursor?.id, id(8901));
  assert.ok(!page.items.some(item => item.id === id(8900))); h.assertClean(1);
});
test("aborted forwarding stays unavailable without a second attempt", async () => {
  const h = fixture([{ abort: true }]); unavailable(await h.read()); h.assertClean(1);
});
for (const badFirst of [true, false]) test(`held ${badFirst ? "404 then 200" : "200 then 404"} replies stay read-local`, async () => {
  const held: HeldBody = deferred();
  const h = fixture([{ status: badFirst ? 404 : 200, data: [], held }, { status: badFirst ? 200 : 404, data: [] }]);
  const pending = h.read();
  await Promise.race([held.promise, pending.then(() => { throw new Error("Expected held body admission"); })]);
  let second: CenterPage;
  try { second = await h.read(); } finally { held.release?.(); }
  const first = await pending;
  if (badFirst) { unavailable(first); ready(second, 0); } else { ready(first, 0); unavailable(second); }
  h.assertClean(2);
});
test("manual retry retains the same filters and older-page target after masked error", async () => {
  const selection = { moduleOrCategory: "booking.changed", readState: "unread" as const, fromDate: "2026-07-16" };
  const data = notices(101, "booking.changed");
  const h = fixture([{ data }, { status: 404, data: [] }, { data: data.slice(100) }]);
  const first = await h.read({ filters: selection, after: null }); ready(first, 100, true);
  const input: CenterReadRequest = { filters: selection, after: first.page.nextCursor };
  const before = JSON.stringify(input);
  const failed = await h.read(input); unavailable(failed);
  assert.deepEqual(failed.page.filters, selection); assert.deepEqual(failed.page.after, input.after);
  assert.equal(JSON.stringify(input), before);
  const retry = await h.read(input); ready(retry, 1);
  assert.deepEqual(retry.page.filters, selection); assert.deepEqual(retry.page.after, input.after);
  assert.equal(retry.items[0].id, id(8900)); assert.equal(retry.page.nextCursor, null);
  assert.equal(JSON.stringify(input), before); h.assertClean(3);
});
test("an observed clone refuses duplicate forwarding before calling the delegate", async () => {
  const h = fixture([{ data: [] }]); ready(await h.read(), 0);
  const observedFetch = h.clones[0].fetch; assert.ok(observedFetch);
  await assert.rejects(() => observedFetch(new Request("https://notifications.invalid/unused"), {}));
  h.assertClean(1);
});
