import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Exercise the actual page with local hook/JSX stubs. The provider module is
// replaced before evaluation; no SDK, cookie, request or real Auth action runs.
const source = readFileSync(new URL("../../../src/app/(auth)/password/update/page.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
type Element = { type: unknown; props: Record<string, unknown> };
type Result = { error: null | { message: string } };
type Change = (event: { target: { value: string } }) => void;
type Submit = (event: { preventDefault(): void }) => Promise<void>;
const syntheticEntry = "fabricated-entry-only";
const success = "Your password has been updated. You can now continue to the app.";
const failure = "Unable to update your password. Request another reset link and try again.";
const validation = "Choose matching passwords with at least 8 characters.";

function deferred() {
  let resolve!: (value: Result) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<Result>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function mount(update: (input: { password: string }) => Promise<Result>) {
  const slots: unknown[] = [];
  let cursor = 0;
  const jsx = (type: unknown, props: Record<string, unknown>): Element => ({ type, props });
  const exports: { default?: () => Element } = {};
  const react = {
    useState(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value: unknown) => { slots[index] = value; }];
    },
    useRef(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
  };
  runInNewContext(compiled, {
    exports,
    require(name: string) {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "@/server/db/supabase-browser-client") {
        return { createSupabaseBrowserClient: () => ({ auth: { updateUser: update } }) };
      }
      throw new Error("Unexpected module in inert password page test.");
    },
  });
  if (!exports.default) throw new Error("Page did not export a component.");
  const component = exports.default;
  let tree: Element;
  function render() { cursor = 0; tree = component(); }
  function elements(type: string): Element[] {
    const found: Element[] = [];
    function walk(value: unknown): void {
      if (Array.isArray(value)) { value.forEach(walk); return; }
      if (!value || typeof value !== "object" || !("props" in value)) return;
      const element = value as Element;
      if (element.type === type) found.push(element);
      walk(element.props.children);
    }
    walk(tree);
    return found;
  }
  function change(index: number, value: string) {
    (elements("input")[index].props.onChange as Change)({ target: { value } });
    render();
  }
  function fill() { change(0, syntheticEntry); change(1, syntheticEntry); }
  function submit() {
    const pending = (elements("form")[0].props.onSubmit as Submit)({ preventDefault() {} });
    render();
    return pending;
  }
  function message() { return elements("p").map((element) => element.props.children).join(""); }
  render();
  return { render, elements, change, fill, submit, message };
}

test("password update retains local minimum/matching validation without provider calls", async () => {
  let calls = 0;
  const page = mount(async () => { calls += 1; return { error: null }; });
  page.change(0, "short"); page.change(1, "short");
  await page.submit(); page.render();
  assert.equal(page.message(), validation);
  page.change(0, syntheticEntry);
  await page.submit(); page.render();
  assert.equal(page.message(), validation);
  assert.equal(calls, 0);
  assert.equal(page.elements("input").every((input) => input.props.required === true && input.props.minLength === 8), true);
});

test("a valid submit synchronously rejects duplicates before pending paint and locks both fields", async () => {
  const response = deferred(); let calls = 0; let correctShape = false;
  const page = mount(async (input) => {
    calls += 1;
    correctShape = Object.keys(input).length === 1 && input.password === syntheticEntry;
    return response.promise;
  });
  page.fill();
  const submit = page.elements("form")[0].props.onSubmit as Submit;
  const first = submit({ preventDefault() {} });
  const duplicate = submit({ preventDefault() {} });
  assert.equal(calls, 1);
  page.render();
  assert.equal(page.elements("input").every((input) => input.props.disabled === true), true);
  assert.equal(page.elements("button")[0].props.disabled, true);
  assert.equal(page.elements("button")[0].props.children, "Saving…");
  page.change(0, "ignored-edit"); page.change(1, "ignored-edit");
  assert.equal(page.elements("input").every((input) => input.props.value === syntheticEntry), true);
  response.resolve({ error: null });
  await first; await duplicate; page.render();
  assert.equal(correctShape, true);
  assert.equal(calls, 1);
});

test("confirmed success preserves the callback status and clears both controlled fields", async () => {
  const page = mount(async () => ({ error: null }));
  page.fill(); await page.submit(); page.render();
  assert.equal(page.message(), success);
  assert.equal(page.elements("p")[0].props.role, "status");
  assert.equal(page.elements("input").every((input) => input.props.value === "" && input.props.disabled === false), true);
  assert.equal(page.elements("button")[0].props.disabled, false);
  assert.equal(page.elements("button")[0].props.children, "Update password");
});

test("editing either field clears a previously confirmed success", async () => {
  for (const index of [0, 1]) {
    const page = mount(async () => ({ error: null }));
    page.fill(); await page.submit(); page.render();
    assert.equal(page.message(), success);
    page.change(index, syntheticEntry);
    assert.equal(page.message(), "");
  }
});

test("returned provider errors stay generic, retain correction input and permit deliberate recovery", async () => {
  let calls = 0;
  const page = mount(async () => {
    calls += 1;
    return calls === 1 ? { error: { message: "inert-provider-detail" } } : { error: null };
  });
  page.fill(); await page.submit(); page.render();
  assert.equal(page.message(), failure);
  assert.equal(page.message().includes("inert-provider-detail"), false);
  assert.equal(page.elements("input").every((input) => input.props.value === syntheticEntry && input.props.disabled === false), true);
  page.change(1, syntheticEntry);
  assert.equal(page.message(), "");
  await page.submit(); page.render();
  assert.equal(calls, 2);
  assert.equal(page.message(), success);
});

test("a rejected call is ambiguous, releases pending and never retries automatically", async () => {
  const response = deferred(); let calls = 0;
  const page = mount(async () => { calls += 1; return response.promise; });
  page.fill(); const pending = page.submit();
  response.reject(new Error("inert-provider-detail"));
  await pending; page.render();
  assert.equal(calls, 1);
  assert.equal(page.message(), "The password update could not be confirmed. Try signing in, or request another reset link before trying again.");
  assert.equal(page.message().includes("inert-provider-detail"), false);
  assert.notEqual(page.message(), success);
  assert.notEqual(page.message(), failure);
  assert.equal(page.elements("button")[0].props.disabled, false);
  assert.equal(page.elements("input").every((input) => input.props.disabled === false), true);
  page.change(0, syntheticEntry);
  assert.equal(page.message(), "");
  // Only this explicit new submit is allowed to call the inert boundary again.
  await page.submit(); page.render();
  assert.equal(calls, 2);
});

test("synchronous client-boundary throws also release the local submit gate", async () => {
  let calls = 0;
  const page = mount(() => { calls += 1; throw new Error("inert-provider-detail"); });
  page.fill(); await page.submit(); page.render();
  assert.equal(calls, 1);
  assert.equal(page.elements("button")[0].props.disabled, false);
  assert.equal(page.message().startsWith("The password update could not be confirmed."), true);
  await page.submit(); page.render();
  assert.equal(calls, 2);
});
