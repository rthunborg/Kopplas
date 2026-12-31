import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// The actual page/effect runs against inert structural seams. Observe the
// otherwise detached completion promise so navigation defects can be asserted
// without creating an unhandled rejection in the test process. No SDK imports.
const source = readFileSync(new URL("../../../src/app/auth/invite/complete/page.tsx", import.meta.url), "utf8");
const detach = "void complete();";
assert.equal(source.split(detach).length, 2);
const observedSource = source.replace(detach, "recordCompletion(complete());");
const GENERIC = "Länken kunde inte bekräftas. Begär en ny länk och försök igen.";
const PENDING = "Verifierar länken…";
const fakeAccess = "synthetic-access-only";
const fakeRefresh = "synthetic-refresh-only";
type Session = { data: { session: unknown }; error: unknown };
type User = { data: { user: unknown }; error: unknown };
type Options = {
  hash?: string;
  search?: string;
  initialize?: () => void;
  setSession?: () => Promise<Session>;
  getUser?: () => Promise<User>;
  refresh?: () => void;
  scrub?: () => void;
};

function evaluate(sourceText: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const exports: Record<string, unknown> = {};
  const code = ts.transpileModule(sourceText, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, {
    exports, URL, URLSearchParams, ...globals,
    require(name: string) {
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error("Unexpected module in inert callback test.");
    },
  }, { timeout: 1000, contextCodeGeneration: { strings: false, wasm: false } });
  return exports;
}
const destination = evaluate(readFileSync(new URL("../../../src/features/admin-users/auth-email-callback.ts", import.meta.url), "utf8"), {});
const feedback = evaluate(readFileSync(new URL("../../../src/features/admin-users/auth-email-link-feedback.ts", import.meta.url), "utf8"), {});

function harness(options: Options = {}) {
  const calls: string[] = [];
  const messages: string[] = [];
  const effects: Array<() => (() => void)> = [];
  let cleanup: (() => void) | undefined;
  let completion: Promise<void> | undefined;
  let validPair = false;
  let destinationPath: string | null = null;
  const location = {
    pathname: "/auth/invite/complete",
    search: options.search ?? "",
    hash: options.hash ?? `#type=recovery&access_token=${fakeAccess}&refresh_token=${fakeRefresh}`,
  };
  const router = {
    refresh() { calls.push("refresh"); options.refresh?.(); },
    replace(value: string) { calls.push("replace"); destinationPath = value; },
  };
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const page = evaluate(observedSource, {
    react: {
      useState(value: string) { messages.push(value); return [value, (next: string) => messages.push(next)]; },
      useEffect(effect: () => (() => void)) { effects.push(effect); },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "next/navigation": { useRouter: () => router },
    "@/features/admin-users/auth-email-callback": destination,
    "@/features/admin-users/auth-email-link-feedback": feedback,
    "@/server/db/supabase-browser-client": {
      createSupabaseBrowserClient() {
        calls.push("initialize");
        assert.equal(location.hash, "", "fragment must be scrubbed before any client initialization");
        options.initialize?.();
        return { auth: {
          async setSession(input: { access_token: string; refresh_token: string }) {
            calls.push("setSession");
            validPair = Object.keys(input).length === 2 && input.access_token === fakeAccess && input.refresh_token === fakeRefresh;
            return options.setSession ? options.setSession() : { data: { session: {} }, error: null };
          },
          async getUser() {
            calls.push("getUser");
            return options.getUser ? options.getUser() : { data: { user: {} }, error: null };
          },
        } };
      },
    },
  }, {
    recordCompletion(value: Promise<void>) { completion = value; },
    window: {
      location,
      history: { replaceState(_state: unknown, _unused: string, target: string) {
        calls.push("scrub");
        assert.equal(target, location.pathname + location.search);
        options.scrub?.();
        location.hash = "";
      } },
    },
  }).default as () => unknown;
  page();
  return {
    calls, messages,
    currentMessage: () => messages.at(-1),
    destination: () => destinationPath,
    validPair: () => validPair,
    start() {
      assert.equal(effects.length, 1);
      cleanup = effects[0]();
      assert.ok(completion);
      return completion;
    },
    retire() { assert.ok(cleanup); cleanup(); },
  };
}

for (const stage of ["initialize", "setSession", "getUser"] as const) {
  test(`callback ${stage} exception ends pending with generic feedback and no navigation`, async () => {
    const fail = () => { throw new Error("inert-private-provider-detail"); };
    const h = harness(stage === "initialize" ? { initialize: fail }
      : stage === "setSession" ? { setSession: async () => fail() }
      : { getUser: async () => fail() });
    assert.equal(h.currentMessage(), PENDING);
    await h.start();
    assert.equal(h.currentMessage(), GENERIC);
    assert.equal(h.currentMessage()?.includes("inert-private-provider-detail"), false);
    assert.deepEqual(h.calls, stage === "initialize" ? ["scrub", "initialize"]
      : stage === "setSession" ? ["scrub", "initialize", "setSession"]
      : ["scrub", "initialize", "setSession", "getUser"]);
    assert.equal(h.destination(), null);
  });
}

test("callback returned errors or absent verified session/user retain existing generic failure", async () => {
  const options: Options[] = [
    { setSession: async () => ({ data: { session: null }, error: { message: "inert-detail" } }) },
    { setSession: async () => ({ data: { session: null }, error: null }) },
    { getUser: async () => ({ data: { user: null }, error: { message: "inert-detail" } }) },
    { getUser: async () => ({ data: { user: null }, error: null }) },
  ];
  for (const option of options) {
    const h = harness(option); await h.start();
    assert.equal(h.currentMessage(), GENERIC);
    assert.equal(h.calls.includes("refresh"), false);
    assert.equal(h.calls.includes("replace"), false);
    assert.equal(h.calls.filter(call => call === "getUser").length, option.setSession ? 0 : 1);
  }
});

test("callback confirmed recovery preserves exact provider order and refresh-before-replace", async () => {
  const h = harness(); await h.start();
  assert.deepEqual(h.calls, ["scrub", "initialize", "setSession", "getUser", "refresh", "replace"]);
  assert.equal(h.validPair(), true);
  assert.equal(h.destination(), "/password/update");
  assert.deepEqual(h.messages, [PENDING]);
});

test("callback confirmed invitation preserves only the existing contextual destination", async () => {
  const h = harness({ hash: `#type=invite&access_token=${fakeAccess}&refresh_token=${fakeRefresh}`, search: "?membershipId=synthetic-member&attempt=synthetic-attempt&next=https%3A%2F%2Felsewhere.invalid" });
  await h.start();
  assert.equal(h.destination(), "/invite/accept?membershipId=synthetic-member&attempt=synthetic-attempt");
  assert.deepEqual(h.calls, ["scrub", "initialize", "setSession", "getUser", "refresh", "replace"]);
});

test("callback retired effect suppresses rejected verification feedback", async () => {
  let reject!: (reason: unknown) => void;
  const response = new Promise<User>((_resolve, no) => { reject = no; });
  const h = harness({ getUser: () => response });
  const completion = h.start();
  // setSession awaits before getUser; let that existing provider sequence enter.
  await Promise.resolve(); await Promise.resolve();
  h.retire(); reject(new Error("inert-private-provider-detail"));
  await completion;
  assert.deepEqual(h.messages, [PENDING]);
  assert.equal(h.destination(), null);
});

test("callback retired effect suppresses successful verification navigation", async () => {
  let resolve!: (value: User) => void;
  const response = new Promise<User>(yes => { resolve = yes; });
  const h = harness({ getUser: () => response });
  const completion = h.start();
  await Promise.resolve(); await Promise.resolve();
  h.retire(); resolve({ data: { user: {} }, error: null });
  await completion;
  assert.deepEqual(h.messages, [PENDING]);
  assert.equal(h.destination(), null);
});

test("callback missing or expired fragments scrub first and never initialize a client", async () => {
  const missing = harness({ hash: "" }); await missing.start();
  assert.deepEqual(missing.calls, ["scrub"]);
  assert.equal(missing.currentMessage(), GENERIC);
  const expired = harness({ hash: "#error=access_denied&error_code=otp_expired&type=recovery" });
  await expired.start();
  assert.deepEqual(expired.calls, ["scrub"]);
  assert.equal(expired.currentMessage(), "Länken har gått ut eller är inte längre giltig. Begär en ny länk och försök igen.");
});

test("callback does not mask navigation defects as verification failures", async () => {
  const h = harness({ refresh: () => { throw new Error("controlled navigation failure"); } });
  await assert.rejects(h.start(), /controlled navigation failure/);
  assert.deepEqual(h.calls, ["scrub", "initialize", "setSession", "getUser", "refresh"]);
  assert.deepEqual(h.messages, [PENDING]);
});

test("callback scrubbing failure never initializes the provider or reports verification success", async () => {
  const h = harness({ scrub: () => { throw new Error("controlled history failure"); } });
  await assert.rejects(h.start(), /controlled history failure/);
  assert.deepEqual(h.calls, ["scrub"]);
  assert.deepEqual(h.messages, [PENDING]);
});
