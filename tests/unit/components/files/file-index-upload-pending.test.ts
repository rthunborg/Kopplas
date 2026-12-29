import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Native fieldset disabling protects every mutable submitted control together.
// Real React/browser pending behavior is qualified separately; these source
// contracts prevent dropping a control outside that boundary during refactors.
const source = readFileSync(resolve("src/components/files/FileIndexUpload.tsx"), "utf8");

test("upload pending locks the local controls and collapse toggle", () => {
  const fieldset = source.match(/<fieldset\b[^>]*disabled=\{pending\}[^>]*>([\s\S]*?)<\/fieldset>/)?.[1];
  assert.ok(fieldset, "pending must disable a native fieldset");
  for (const name of ["purpose", "owner_type", "owner_id", "file"]) {
    assert.ok(fieldset.includes(`name="${name}"`), `${name} remains inside the disabled boundary`);
  }
  assert.ok(fieldset.includes('data-testid="file-index-upload-submit"'));
  const toggle = source.match(/<Button\b[\s\S]*?<\/Button>/g)?.find((tag) => tag.includes('data-testid="upload-file-button"'));
  assert.ok(toggle?.includes("disabled={pending}"), "cannot collapse an in-flight upload");
});

test("pending feedback replaces prior outcomes without changing success reset", () => {
  assert.match(source, /<fieldset\b[^>]*aria-busy=\{pending\}/);
  assert.match(source, /\{pending \? \(\s*<p role="status" data-testid="file-index-upload-pending"/);
  assert.equal((source.match(/data-testid="file-index-upload-pending"/g) ?? []).length, 1);
  assert.match(source, /const showSuccess\s*=\s*!pending &&/);
  assert.match(source, /const errorState:[\s\S]*?=\s*pending\s*\? null/);
  assert.match(source, /key=\{state.status === "success" && state.fileId \? state.fileId : "initial"\}/);
  assert.match(source, /action=\{formAction\}/);
});

test("localized file picker preserves native form ownership and reflects the current selection", () => {
  const input = source.match(/<input\b[^>]*id="file-index-upload-input"[\s\S]*?\/>/)?.[0];
  assert.ok(input?.includes('type="file"'));
  assert.ok(input?.includes('name="file"'));
  assert.ok(input?.includes('onChange={onFileChange}'));
  assert.ok(input?.includes('aria-describedby="file-index-upload-name"'));
  assert.match(source, /<label\s+htmlFor="file-index-upload-input"[\s\S]*?Välj en fil att ladda upp/);
  assert.match(source, /setFileName\(file\?\.name \?\? null\)/);
  assert.match(source, /serverStateStale && fileName \? fileName : "Ingen fil vald"/);
  assert.match(source, /peer-focus-visible:outline-2/);
  assert.doesNotMatch(source, /onDrop=|onDragOver=/);
});


// Exercise the actual private form body with controlled React hooks. This is
// interaction evidence, not native Flight, file persistence or provider proof.
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";

type FormNode = { type: unknown; props: Record<string, unknown> & { onClick: () => void; onChange: (value: unknown) => void; onFocus: () => void; onBlur: () => void } };
function nodes(value: unknown): FormNode[] {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap(nodes);
  const node = value as FormNode;
  return [node, ...nodes(node.props?.children)];
}
function uploadHarness() {
  let cursor = 0; let refreshing = false; let refreshes = 0; let submissions = 0;
  const slots: unknown[] = [];
  const effects: (() => void)[] = [];
  const initialState = { status: "idle" };
  const body = {};
  const fixtureDocument = { body, activeElement: body };
  const focused: string[] = [];
  let hasOwner = true;
  const state = (initial: unknown): [unknown, (value: unknown) => void] => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial;
    return [slots[index], (value) => { slots[index] = value; }];
  };
  const jsx = (type: unknown, props: FormNode["props"]) => ({ type, props });
  const fixtureModule = { exports: {} as { testUploadBody: (props: unknown) => FormNode } };
  const require = createRequire(import.meta.url);
  runInNewContext(ts.transpileModule(source + "\nexports.testUploadBody = UploadFormBody;", {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, {
    exports: fixtureModule.exports,
    module: fixtureModule,
    document: fixtureDocument,
    require: (id: string) => {
      if (id === "react") return {
        useState: state,
        useRef: (initial: unknown) => state({ current: initial })[0],
        useEffect: (effect: () => void) => effects.push(effect),
        useTransition: () => [refreshing, (work: () => void) => { refreshing = true; work(); }],
      };
      if (id === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (id === "next/navigation") return { useRouter: () => ({ refresh: () => { refreshes++; } }) };
      if (id.endsWith("/FormField")) return { SelectField: "SelectField" };
      if (id.endsWith("/Button")) return { Button: "Button" };
      if (id.endsWith("/actions")) return { uploadFileAction: () => { submissions++; } };
      if (id.endsWith("/upload-policy")) return { MAX_UPLOAD_SIZE_DISPLAY: "25 MB", isAllowedMimeType: () => true, isWithinSizeLimit: () => true };
      if (id.endsWith("/upload-action-state")) return { UPLOAD_ACTION_INITIAL: initialState, UPLOAD_ERROR_MESSAGES: {} };
      return require(id);
    },
  });
  return {
    render: (optionsLoadError = true, pending = false) => {
      cursor = 0; effects.length = 0;
      const tree = fixtureModule.exports.testUploadBody({
        state: initialState, formAction: () => { submissions++; }, pending, optionsLoadError,
        ownerOptions: { customer: [], calculation: [], job: [{ id: "owned-job", label: "Synthetic job" }] },
      });
      const formRef = tree.props.ref as { current: unknown };
      formRef.current = { querySelector: (selector: string) => {
        if (selector.includes('owner_id') && !hasOwner) return null;
        return { focus: () => { focused.push(selector); } };
      } };
      effects.forEach(effect => effect()); return tree;
    },
    settle: () => { refreshing = false; },
    refreshes: () => refreshes,
    submissions: () => submissions,
    focused: () => focused,
    focusElsewhere: () => { fixtureDocument.activeElement = { elsewhere: true } as typeof body; },
    emptyOwners: () => { hasOwner = false; },
  };
}
function byTestId(tree: FormNode, id: string) {
  return nodes(tree).find(node => node.props["data-testid"] === id || node.props.testId === id);
}

test("owner-list retry is read-only, suppresses duplicates and preserves file/type through failure and recovery", () => {
  const h = uploadHarness(); let tree = h.render();
  byTestId(tree, "file-index-upload-owner-type")!.props.onChange("job");
  byTestId(tree, "file-index-upload-input")!.props.onChange({ currentTarget: { files: [{ name: "synthetic.pdf", type: "application/pdf", size: 12 }] } });
  tree = h.render(); const retry = byTestId(tree, "file-index-upload-options-retry")!;
  assert.equal(retry.props.type, "button");
  retry.props.onClick(); retry.props.onClick(); assert.equal(h.refreshes(), 1);
  tree = h.render(); assert.equal(byTestId(tree, "file-index-upload-options-retry")!.props["aria-disabled"], true);
  assert.equal(byTestId(tree, "file-index-upload-options-retry")!.props.disabled, false);
  assert.ok(nodes(tree).some(node => node.props.role === "status" && node.props.children === "Hämtar ägarlistor…"));
  assert.ok(nodes(tree).some(node => node.type === "fieldset" && node.props.disabled === false));
  h.settle(); tree = h.render();
  assert.ok(byTestId(tree, "file-index-upload-options-error"));
  assert.equal(byTestId(tree, "file-index-upload-submit")!.props.disabled, true);
  byTestId(tree, "file-index-upload-options-retry")!.props.onClick(); assert.equal(h.refreshes(), 2);
  h.settle(); tree = h.render(false);
  assert.equal(byTestId(tree, "file-index-upload-options-retry"), undefined);
  assert.equal(byTestId(tree, "file-index-upload-options-error"), undefined);
  assert.equal(byTestId(tree, "file-index-upload-owner-type")!.props.defaultValue, "job");
  assert.ok(nodes(tree).some(node => node.props.id === "file-index-upload-name" && node.props.children === "synthetic.pdf"));
  assert.ok(nodes(tree).some(node => node.props.name === "purpose" && node.props.value === "job_evidence"));
  assert.equal(byTestId(tree, "file-index-upload-success"), undefined);
  assert.equal(h.submissions(), 0);
});

test("upload-in-flight retains its native locks and cannot start owner-option reread", () => {
  const h = uploadHarness(); const tree = h.render(true, true);
  const retry = byTestId(tree, "file-index-upload-options-retry")!;
  assert.equal(retry.props.disabled, true); retry.props.onClick();
  assert.equal(h.refreshes(), 0); assert.equal(h.submissions(), 0);
  assert.ok(nodes(tree).some(node => node.type === "fieldset" && node.props.disabled === true));
  assert.equal(byTestId(tree, "file-index-upload-submit")!.props.disabled, true);
});


test("retry retains its keyboard focus on another failure and hands off only its own replaced focus", () => {
  const h = uploadHarness(); let tree = h.render();
  const retry = byTestId(tree, "file-index-upload-options-retry")!;
  retry.props.onFocus(); retry.props.onClick(); tree = h.render();
  assert.equal(byTestId(tree, "file-index-upload-options-retry")!.props.disabled, false);
  h.settle(); tree = h.render();
  assert.equal(h.focused().length, 0);
  assert.ok(byTestId(tree, "file-index-upload-options-retry"));
  h.render(false);
  assert.deepEqual(h.focused(), ['select[name="owner_id"]']);
});

test("recovery falls back to type for empty owners and never steals another control's focus", () => {
  const empty = uploadHarness(); let tree = empty.render();
  byTestId(tree, "file-index-upload-options-retry")!.props.onFocus();
  empty.emptyOwners(); empty.render(false);
  assert.deepEqual(empty.focused(), ['select[name="owner_type"]']);
  const moved = uploadHarness(); tree = moved.render();
  const retry = byTestId(tree, "file-index-upload-options-retry")!;
  retry.props.onFocus(); retry.props.onBlur(); moved.render(false);
  assert.deepEqual(moved.focused(), []);
  const outside = uploadHarness(); tree = outside.render();
  byTestId(tree, "file-index-upload-options-retry")!.props.onFocus();
  outside.focusElsewhere(); outside.render(false);
  assert.deepEqual(outside.focused(), []);
});


test("owner-list retry has a distinct visible and accessible name from the directory retry", () => {
  const h = uploadHarness(); let tree = h.render();
  const expected = "Läs in ägarlistorna igen";
  for (const phase of ["failed", "pending", "failed-again"]) {
    const retry = byTestId(tree, "file-index-upload-options-retry")!;
    assert.equal(retry.props.children, expected, `${phase}: visible owner-list purpose`);
    assert.equal(retry.props["aria-label"] ?? retry.props.children, expected, `${phase}: accessible owner-list purpose`);
    assert.notEqual(retry.props.children, "Försök igen", "generic name remains reserved for the directory retry");
    if (phase === "failed") retry.props.onClick();
    else h.settle();
    tree = h.render();
  }
  assert.equal(h.refreshes(), 1);
  assert.equal(h.submissions(), 0);
});
