import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestServerClient } from "../factories/tenants";
import { observeQuoteSendRpcs } from "../support/quote-send-diagnostics";

function fixture(result: unknown, rejected?: Error) {
  let executions = 0;
  let single = false;
  const query = {
    single() { single = true; return this; },
    throwOnError() { return this; },
    then(onFulfilled: (value: unknown) => unknown, onRejected?: (error: unknown) => unknown) {
      executions++;
      return (rejected ? Promise.reject(rejected) : Promise.resolve(result)).then(onFulfilled, onRejected);
    },
  };
  const client = { rpc() { return query; } } as unknown as TestServerClient;
  return { client, query, executions: () => executions, single: () => single };
}

test("send observer preserves lazy fluent query, response identity, and sanitized diagnostics", async () => {
  const result = { data: null, error: { code: "23514", message: "sensitive proof MUST NOT be emitted" } };
  const original = fixture(result);
  const emitted: unknown[] = [];
  const observed = observeQuoteSendRpcs(original.client, (diagnostic) => emitted.push(diagnostic));
  assert.equal(observeQuoteSendRpcs(observed.client), observed);
  const query = observed.client.rpc("authorize_quote_final_send", {}).single().throwOnError();
  assert.equal(query, original.query);
  assert.equal(original.executions(), 0);
  assert.equal(await query, result);
  assert.equal(original.executions(), 1);
  assert.equal(original.single(), true);
  assert.deepEqual(emitted, [{ rpc: "authorize_quote_final_send", code: "23514", message: "command RPC failed" }]);
});

test("send observer leaves unrelated RPCs untouched and preserves rejection identity", async () => {
  const unrelated = fixture({ data: "unchanged", error: null });
  const observed = observeQuoteSendRpcs(unrelated.client);
  assert.equal(observed.client.rpc("unrelated_command", {}), unrelated.query);
  const failure = new Error("original rejection");
  const rejected = fixture(null, failure);
  await assert.rejects(
    async () => { await observeQuoteSendRpcs(rejected.client).client.rpc("authorize_quote_final_send", {}).throwOnError(); },
    (error) => error === failure,
  );
});


test("unrelated RPC preserves count options, argument arity, receiver and lazy ranged completion", async () => {
  const calls: unknown[][] = [];
  const ranges: [number, number][] = [];
  let executions = 0;
  let emitted = 0;
  const result = { data: [{ id: "synthetic-job" }], error: null, count: 1 };
  const query = {
    range(from: number, to: number) { ranges.push([from, to]); return this; },
    then(onFulfilled: (value: typeof result) => unknown, onRejected?: (error: unknown) => unknown) {
      executions += 1;
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  const target = {
    rpc(...args: unknown[]) {
      assert.equal(this, target, "the SDK method keeps its original receiver");
      calls.push(args);
      return query;
    },
  };
  const observed = observeQuoteSendRpcs(target as unknown as TestServerClient, () => { emitted += 1; });
  const args = { p_tenant_id: "synthetic-tenant", p_personal: true, p_job_id: null };
  const options = { count: "exact" } as const;
  const originalThen = query.then;
  const returned = observed.client.rpc("read_job_cards", args, options).range(0, 499);
  assert.equal(returned, query);
  assert.equal(query.then, originalThen, "unrelated RPC completion is not decorated");
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.length, 3);
  assert.equal(calls[0]?.[0], "read_job_cards");
  assert.equal(calls[0]?.[1], args);
  assert.equal(calls[0]?.[2], options, "exact count preference reaches the SDK unchanged");
  assert.deepEqual(ranges, [[0, 499]]);
  assert.equal(executions, 0, "constructing and ranging the builder does not execute it");
  assert.equal(await returned, result);
  assert.equal(executions, 1);
  assert.equal(result.count, 1);
  assert.equal(observed.client.rpc("unrelated_command", undefined, undefined), query);
  assert.equal(calls[1]?.length, 3, "explicit optional undefined arguments are retained");
  assert.deepEqual(calls[1], ["unrelated_command", undefined, undefined]);
  assert.equal(observed.client.rpc("unrelated_command"), query);
  assert.deepEqual(calls[2], ["unrelated_command"], "omitted arguments remain omitted");
  assert.equal(executions, 1, "unawaited unrelated calls stay lazy");
  assert.equal(emitted, 0);
  assert.deepEqual(observed.diagnostics, []);
});
