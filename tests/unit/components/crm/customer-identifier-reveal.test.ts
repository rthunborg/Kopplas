import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { ComponentType, ProfilerOnRenderCallback } from "react";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const React = require("react") as typeof import("react");
const jsxRuntime = require("react/jsx-runtime") as typeof import("react/jsx-runtime");
const root = new URL("../../../../src/components/crm/", import.meta.url);
const detailSource = readFileSync(new URL("CustomerDetail.tsx", root), "utf8");
const presentationSource = readFileSync(new URL("customer-presentation.ts", root), "utf8");

// Deliberately nonnumeric presentation placeholders, never valid personal data.
// They have the same mask; changed suffixes cannot accidentally earn this test.
const VALUE_A: string = "ALPHA_MASKED";
const VALUE_B: string = "BRAVO_MASKED";
type Row = {
  id: string; customer_type: "private" | "company"; display_name: string;
  personnummer: string | null; org_nr: string | null; archived_at: null;
  contact_name: null; email: null; phone: null; address_line1: null;
  address_line2: null; postal_code: null; city: null;
};
type ShimNode = {
  nodeName: string; textContent: string; disabled: boolean; children: ShimNode[];
  parentNode: ShimNode | null; getAttribute(name: string): string | null;
  appendChild(node: ShimNode): void; removeChild(node: ShimNode): void;
};
type ShimDocument = { body: ShimNode; createElement(name: string): ShimNode };
type Root = { render(node: unknown): void; unmount(): void };
type Frame = {
  fieldPresent: boolean; rawVisible: boolean; maskedVisible: boolean;
  placeholderVisible: boolean; toggle: "SHOW" | "HIDE" | "NONE";
};

// Minimal in-memory React host, derived from the separately qualified isolated
// harness. No browser, query library, private artifact dependency or I/O is used.
// The only queried nodes are the existing field and labelled reveal controls.
const domProgram = String.raw`
class Element {
  constructor(name, doc) {
    this.ownerDocument = doc;
    this.nodeName = this.tagName = name.toUpperCase();
    this.nodeType = 1;
    this.namespaceURI = 'http://www.w3.org/1999/xhtml';
    this.style = {};
    this.children = [];
    this.attrs = {};
    this.events = {};
    this.open = false;
    this.modalCalls = 0;
    this.closeCalls = 0;
  }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  hasAttribute(name) { return Object.hasOwn(this.attrs, name); }
  removeAttribute(name) { delete this.attrs[name]; }
  addEventListener(name, callback, capture) { if (!capture) this.events[name] = callback; }
  removeEventListener() {}
  appendChild(node) { return this.insertBefore(node, null); }
  insertBefore(node, before) {
    node.parentNode?.removeChild(node);
    const index = before === null ? this.children.length : this.children.indexOf(before);
    assert.ok(index >= 0, 'React insertion must name an actual sibling');
    this.children.splice(index, 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node) {
    const index = this.children.indexOf(node);
    assert.ok(index >= 0, 'React removal must name an actual child');
    this.children.splice(index, 1);
    node.parentNode = null;
    return node;
  }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  focus() { this.ownerDocument.activeElement = this; }
  closest() { return null; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { top: 0 }; }
  showModal() {
    assert.equal(this.nodeName, 'DIALOG');
    this.open = true;
    this.setAttribute('open', '');
    this.modalCalls += 1;
  }
  close() {
    assert.equal(this.nodeName, 'DIALOG');
    this.open = false;
    this.removeAttribute('open');
    this.closeCalls += 1;
  }
}
Object.defineProperty(Element.prototype, 'value', {
  get() { return this._value ?? this.attrs.value ?? ''; },
  set(value) { this._value = String(value); },
});
Object.defineProperty(Element.prototype, 'defaultValue', {
  get() { return this._defaultValue ?? ''; },
  set(value) { this._defaultValue = String(value); if (this._value === undefined) this.value = value; },
});
Object.defineProperty(Element.prototype, 'disabled', {
  get() { return this.hasAttribute('disabled'); },
  set(value) { if (value) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); },
});
Object.defineProperty(Element.prototype, 'textContent', {
  get() { return this.nodeType === 3 ? this.nodeValue : (this._text ?? '') + this.children.map(node => node.textContent).join(''); },
  set(value) {
    this._text = String(value);
    for (const child of this.children) child.parentNode = null;
    this.children = [];
  },
});
const walk = node => [node, ...node.children.flatMap(walk)];
const text = node => node.textContent;

Object.defineProperty(Element.prototype,'options',{get(){return walk(this).filter(n=>n.nodeName==='OPTION')}});
Object.defineProperty(Element.prototype,'firstChild',{get(){return this.children[0]??null}});
Object.defineProperty(Element.prototype,'lastChild',{get(){return this.children.at(-1)??null}});
  const doc = new Element('document', null);
  doc.nodeType = 9;
  doc.createElement = name => new Element(name, doc);
  doc.createElementNS = (_namespace, name) => doc.createElement(name);
  doc.createTextNode = value => Object.assign(new Element('#text', doc), { nodeType: 3, nodeValue: String(value) });
  doc.addEventListener = () => {};
  doc.removeEventListener = () => {};
  doc.body = doc.createElement('body');
  doc.documentElement = doc.createElement('html');
  doc.documentElement.appendChild(doc.body);
  doc.activeElement = doc.body;
  global.window = doc.defaultView = {
    document: doc, HTMLIFrameElement: class {},
    addEventListener() {}, removeEventListener() {},
  };
  global.document = doc;


return { doc, walk };
`;

function load(source: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const fixture = { exports: {} as Record<string, unknown> };
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } });
  runInNewContext(outputText, {
    module: fixture, exports: fixture.exports, ...globals,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), "Only closed inert view imports are permitted");
      return imports[name];
    },
  }, { timeout: 1_000 });
  return fixture.exports;
}
const presentation = load(presentationSource, {});
const mask = presentation.maskPersonnummer as (value: string | null) => string;
assert.ok(!/\d/.test(VALUE_A + VALUE_B), "Fixtures must remain nonnumeric");
assert.ok(VALUE_A !== VALUE_B, "Fixtures must be distinct");
assert.ok(mask(VALUE_A) === mask(VALUE_B), "Distinct fixtures must have equal actual masks");
assert.ok(mask(VALUE_A) !== VALUE_A, "Real presentation helper must actually mask");

function customer(value: string | null, id = "SYNTHETIC_RECORD_A", type: Row["customer_type"] = "private"): Row {
  return { id, customer_type: type, display_name: "Synthetic customer",
    personnummer: value, org_nr: type === "private" ? null : "ORGANISATION_LABEL",
    contact_name: null, email: null, phone: null, address_line1: null,
    address_line2: null, postal_code: null, city: null, archived_at: null };
}
function harness() {
  const descriptors = new Map(["window", "document"].map(name =>
    [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const));
  const { doc, walk } = runInNewContext(`(function(){${domProgram}})()`, {
    assert, global: globalThis,
  }, { timeout: 1_000 }) as { doc: ShimDocument; walk(node: ShimNode): ShimNode[] };
  const { createRoot } = require("react-dom/client") as { createRoot(node: unknown): Root };
  const { flushSync } = require("react-dom") as { flushSync(run: () => void): void };
  const effects = { navigation: 0, dialogOpens: 0, archiveActions: 0 };
  const forbiddenNavigation = () => { effects.navigation++; throw new Error("No navigation may run"); };
  const closedDialog = (props: { open?: boolean }) => {
    if (props.open) { effects.dialogOpens++; throw new Error("No dialog action may run"); }
    return null;
  };
  const Detail = load(detailSource, {
    react: React, "react/jsx-runtime": jsxRuntime,
    "next/navigation": { useRouter: () => ({ push: forbiddenNavigation, replace: forbiddenNavigation, refresh: forbiddenNavigation }) },
    "next/link": { __esModule: true, default: (props: { href: string; children?: import("react").ReactNode }) =>
      React.createElement("a", { href: props.href }, props.children) },
    "./CustomerDialog": { CustomerDialog: closedDialog },
    "./CustomerTypeBadge": { CustomerTypeBadge: () => React.createElement("span", null, "Synthetic type") },
    "./FacilityDialog": { FacilityDialog: closedDialog },
    "./ContactDialog": { ContactDialog: closedDialog },
    "./ArchiveButton": { ArchiveButton: () => null },
    "./customer-presentation": presentation,
  }, {
    window: Reflect.get(globalThis, "window"), document: doc, queueMicrotask,
  }).CustomerDetail as ComponentType<{ customer: Row; facilities: never[]; contacts: never[] }>;
  const container = doc.createElement("main"); doc.body.appendChild(container);
  const root = createRoot(container), frames: Frame[] = [];
  let expected: string | null = null;
  const field = () => {
    const found = walk(container).filter(node => node.getAttribute("data-testid") === "customer-personnummer");
    assert.ok(found.length <= 1, "At most one existing identifier field");
    return found[0] ?? null;
  };
  const toggles = () => walk(container).filter(node => node.nodeName === "BUTTON"
    && (node.textContent === "Visa" || node.textContent === "Dölj"));
  const capture: ProfilerOnRenderCallback = () => {
    const node = field(), buttons = toggles();
    assert.ok(buttons.length <= 1, "At most one explicit reveal/hide control");
    frames.push({
      fieldPresent: Boolean(node),
      rawVisible: typeof expected === "string" && node?.textContent === expected,
      maskedVisible: Boolean(node && node.textContent === mask(expected)),
      placeholderVisible: node?.textContent === "—",
      toggle: buttons.length === 0 ? "NONE" : buttons[0].textContent === "Visa" ? "SHOW" : "HIDE",
    });
  };
  const render = (row: Row) => {
    expected = row.personnummer;
    const first = frames.length;
    // Same production key for same ID; genuine React remount for another record.
    flushSync(() => root.render(React.createElement(React.Profiler, { id: "fixed-view", onRender: capture },
      React.createElement(Detail, { key: row.id + "-detail", customer: row, facilities: [], contacts: [] }))));
    assert.ok(frames.length > first, "An actual commit must be observed");
    return { first: frames[first], node: field() };
  };
  const toggle = (label: "Visa" | "Dölj") => {
    const found = toggles().filter(node => node.textContent === label);
    assert.equal(found.length, 1, "Use only the actual labelled toggle");
    assert.equal(found[0].disabled, false);
    const propsKey = Object.keys(found[0]).find(name => name.startsWith("__reactProps"));
    assert.ok(propsKey, "React must install the real handler");
    const props = Reflect.get(found[0], propsKey) as { onClick(event: unknown): void };
    const first = frames.length;
    flushSync(() => props.onClick({ currentTarget: found[0], target: found[0], preventDefault() {} }));
    assert.ok(frames.length > first, "Explicit toggle must commit");
    return frames[first];
  };
  return {
    render, toggle,
    async dispose() {
      try {
        flushSync(() => root.unmount());
        await new Promise<void>(resolve => setImmediate(resolve));
        assert.equal(effects.navigation + effects.dialogOpens + effects.archiveActions, 0);
        container.parentNode?.removeChild(container);
      } finally {
        for (const [name, descriptor] of descriptors) {
          if (descriptor) Object.defineProperty(globalThis, name, descriptor);
          else Reflect.deleteProperty(globalThis, name);
        }
      }
    },
  };
}
async function withHarness(run: (h: ReturnType<typeof harness>) => void) {
  // Restore host globals even when a setup assertion fails before a root exists.
  const descriptors = new Map(["window", "document"].map(name =>
    [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const));
  let h: ReturnType<typeof harness> | undefined;
  try {
    h = harness();
    run(h);
  } finally {
    try { await h?.dispose(); } finally {
      for (const [name, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    }
  }
}
function expectMasked(frame: Frame) {
  assert.ok(frame.fieldPresent && frame.maskedVisible && !frame.rawVisible, "Current identifier must be masked on this first commit");
  assert.equal(frame.toggle, "SHOW");
}
function expectRevealed(frame: Frame) {
  assert.ok(frame.fieldPresent && frame.rawVisible && !frame.maskedVisible, "Only explicit current reveal may show the full placeholder");
  assert.equal(frame.toggle, "HIDE");
}

test("initial private identifier is masked and explicit Show/Hide still works", async () => {
  await withHarness(h => {
    expectMasked(h.render(customer(VALUE_A)).first);
    expectRevealed(h.toggle("Visa"));
    expectMasked(h.toggle("Dölj"));
  });
});

test("unchanged same-record value preserves deliberate reveal on ordinary rerender", async () => {
  await withHarness(h => {
    const row = customer(VALUE_A); h.render(row); h.toggle("Visa");
    expectRevealed(h.render(row).first);
    expectRevealed(h.render({ ...row, display_name: "Synthetic revised name" }).first);
  });
});

test("distinct equal-mask replacement is masked on the first changed commit until renewed", async () => {
  await withHarness(h => {
    h.render(customer(VALUE_A)); h.toggle("Visa");
    expectMasked(h.render(customer(VALUE_B)).first);
    expectRevealed(h.toggle("Visa"));
    expectMasked(h.toggle("Dölj"));
  });
});

test("replacement while already masked never exposes the new value", async () => {
  await withHarness(h => {
    expectMasked(h.render(customer(VALUE_A)).first);
    expectMasked(h.render(customer(VALUE_B)).first);
  });
});

test("A to B to A cannot resurrect an earlier reveal without renewed consent", async () => {
  await withHarness(h => {
    h.render(customer(VALUE_A)); h.toggle("Visa");
    expectMasked(h.render(customer(VALUE_B)).first);
    expectMasked(h.render(customer(VALUE_A)).first);
    expectRevealed(h.toggle("Visa"));
  });
});

test("explicitly revealing B does not carry its consent back to A or a later B lifetime", async () => {
  await withHarness(h => {
    h.render(customer(VALUE_A)); h.toggle("Visa");
    expectMasked(h.render(customer(VALUE_B)).first); expectRevealed(h.toggle("Visa"));
    expectMasked(h.render(customer(VALUE_A)).first); expectRevealed(h.toggle("Visa"));
    expectMasked(h.render(customer(VALUE_B)).first);
  });
});

test("A to missing to A starts a new masked lifetime", async () => {
  await withHarness(h => {
    h.render(customer(VALUE_A)); h.toggle("Visa");
    const missing = h.render(customer(null)).first;
    assert.ok(missing.fieldPresent && missing.placeholderVisible && !missing.rawVisible);
    assert.equal(missing.toggle, "NONE");
    expectMasked(h.render(customer(VALUE_A)).first);
    expectRevealed(h.toggle("Visa"));
  });
});

test("initial missing identifier stays a placeholder without reveal controls", async () => {
  await withHarness(h => {
    for (const row of [customer(null), customer(null)]) {
      const frame = h.render(row).first;
      assert.ok(frame.placeholderVisible && !frame.rawVisible);
      assert.equal(frame.toggle, "NONE");
    }
  });
});

test("valid nonprivate projection has no private identifier or toggle", async () => {
  await withHarness(h => {
    const row = customer(null, "SYNTHETIC_COMPANY", "company");
    for (const current of [row, { ...row, display_name: "Synthetic revised company" }]) {
      const frame = h.render(current).first;
      assert.equal(frame.fieldPresent, false); assert.equal(frame.toggle, "NONE");
    }
  });
});

test("different production record keys remount and return to masked defaults", async () => {
  await withHarness(h => {
    const original = h.render(customer(VALUE_A)).node; h.toggle("Visa");
    const replacement = h.render(customer(VALUE_B, "SYNTHETIC_RECORD_B"));
    expectMasked(replacement.first);
    assert.ok(replacement.node !== original, "Different record must use genuine React key identity");
    h.toggle("Visa"); expectMasked(h.render(customer(VALUE_A)).first);
  });
});
