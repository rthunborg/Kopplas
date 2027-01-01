import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { Script } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import type { CalendarFeedAction, CalendarFeedIntent, CalendarFeedStatus } from "@/features/calendar-feed/types";
import type { CalendarFeedActionState } from "@/features/calendar-feed/action-state";

type Read = { ok: true; status: CalendarFeedStatus } | { ok: false };
interface Harness {
  statuses: Read[];
  replayRevisions: number[];
  reads: (string | undefined)[];
  manages: CalendarFeedIntent[];
  click(label: string): Promise<void>;
  has(label: string): boolean;
  disabled(label: string): boolean;
  text(): string;
  hasRaw(): boolean;
  effects: { newIntent: number; url: number; clipboard: number };
}

// Small, closed handler/hook model. The real component and action-state helper execute;
// no reconciliation algorithm is duplicated here and no server module can be imported.
const createHarness = new Script(String.raw`(function () {
  return function harness(initial, initialState) {
    const cells = [], statuses = [], reads = [], manages = [], replayRevisions = [];
    const effects = {newIntent: 0, url: 0, clipboard: 0};
    let index = 0, tree = null;
    const react = {
      useState(value) {
        const slot = index++;
        if (!cells[slot]) cells[slot] = {value: typeof value === 'function' ? value() : value};
        const cell = cells[slot];
        return [cell.value, next => {cell.value = typeof next === 'function' ? next(cell.value) : next;}];
      },
      useRef(value) {const slot = index++; if (!cells[slot]) cells[slot] = {current: value}; return cells[slot];},
    };
    const element = (type, props) => typeof type === 'function' ? type(props || {}) : {type, props: props || {}};
    function nodes(value) {
      if (value == null || typeof value !== 'object') return [];
      if (Array.isArray(value)) return value.flatMap(nodes);
      return [value, ...nodes(value.props?.children)];
    }
    const text = value => value == null || typeof value === 'boolean' ? '' : Array.isArray(value)
      ? value.map(text).join('') : typeof value === 'object' ? text(value.props?.children) : String(value);
    function load(file, imports) {
      const source = fs.readFileSync(path.join(root, file), 'utf8');
      const js = ts.transpileModule(source, {compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
      }, fileName: file}).outputText;
      const m = {exports: {}};
      new Script(js, {filename: file}).runInNewContext({module: m, exports: m.exports, Date, Intl,
        crypto: {randomUUID() {effects.newIntent++; throw Error('NEW_INTENT_REFUSED');}},
        URL: class {constructor() {effects.url++; throw Error('URL_REFUSED');}},
        navigator: {clipboard: {writeText() {effects.clipboard++; throw Error('CLIPBOARD_REFUSED');}}},
        require(name) {assert.ok(Object.hasOwn(imports, name), 'Unexpected import: ' + name); return imports[name];},
      });
      return m.exports;
    }
    const state = load('src/features/calendar-feed/action-state.ts', {});
    const Component = load('src/components/calendar-feed/CalendarSubscription.tsx', {
      react, 'react/jsx-runtime': {jsx: element, jsxs: element},
      'next/link': {__esModule: true, default: props => element('a', props)},
      '@/components/crm/Dialog': {Dialog: ({open, children}) => open ? element('div', {children}) : null},
      '@/features/calendar-feed/action-state': state,
      '@/features/calendar-feed/actions': {
        async readCalendarFeedSettingsAction(attemptId) {
          reads.push(attemptId); assert.ok(statuses.length, 'Expected a fixed status response'); return statuses.shift();
        },
        async manageCalendarFeedAction(request) {
          manages.push(request);
          return {outcome: 'replayed', revision: replayRevisions.shift() ?? 5, issuedPath: null};
        },
      },
    }).CalendarSubscription;
    function render() {index = 0; tree = Component({initial, initialState});}
    function button(label) {
      const matches = nodes(tree).filter(node => node.type === 'button' && text(node) === label);
      assert.equal(matches.length, 1, 'Expected one exact control: ' + label); return matches[0];
    }
    render();
    return {statuses, replayRevisions, reads, manages, effects,
      async click(label) {
        const b = button(label); assert.notEqual(b.props.disabled, true);
        const pending = b.props.onClick(); render(); await pending; render();
      },
      has(label) {return nodes(tree).some(node => node.type === 'button' && text(node) === label);},
      disabled(label) {return button(label).props.disabled === true;},
      text() {return text(tree);},
      hasRaw() {return nodes(tree).some(node => node.type === 'input' && node.props.id === 'calendar-feed-url');},
    };
  };
})()`).runInNewContext({ fs, path, Script, ts, assert, Date, Intl, root: process.cwd() }) as
  (initial: CalendarFeedStatus, initialState: CalendarFeedActionState) => Harness;

const attemptId = "00000000-0000-4000-8000-000000000001";
const retryLabel = "Försök igen med samma ändring";
function status(overrides: Partial<CalendarFeedStatus> = {}): CalendarFeedStatus {
  return { active: true, revision: 4, membershipId: "synthetic-membership", lastUsedAt: null,
    usageCount: 0, attemptOutcome: "not-found", attemptAction: null, attemptRevision: null, ...overrides };
}
function setup(action: CalendarFeedAction, state = "unknown") {
  const request = Object.freeze({ action, revision: 4, attemptId });
  return { request, h: createHarness(status({ active: action !== "create" }), {
    status: state, request, canMutate: false,
  }) };
}
async function refresh(h: Harness, current: CalendarFeedStatus, label = "Uppdatera status") {
  h.statuses.push({ ok: true, status: current });
  await h.click(label);
}

for (const action of ["create", "rotate", "revoke"] as const) {
  test(`15.5 ${action}: unknown then retry is resolved only by matching committed metadata`, async () => {
    const { h } = setup(action);
    await refresh(h, status({ active: action !== "create" }), "Kontrollera resultat");
    assert.ok(h.has(retryLabel));
    await refresh(h, status({ active: action !== "revoke", revision: 5, attemptOutcome: "committed", attemptAction: action, attemptRevision: 4 }));
    assert.ok(!h.has(retryLabel));
    assert.equal(h.disabled(action === "revoke" ? "Skapa kalenderlänk" : "Rotera länk"), false);
    assert.ok(h.reads.every(value => value === attemptId));
    assert.equal(h.manages.length, 0);
    if (action === "revoke") {
      assert.ok(h.text().includes("Prenumerationen är återkallad."));
      assert.ok(!h.text().includes("Rotera uttryckligen"));
    } else assert.ok(h.text().includes("Rotera uttryckligen för en ny länk."));
  });
}

test("15.5 a changed membership retires the old attempt and repeated same-revision status never rearms it", async () => {
  const { h } = setup("rotate");
  await refresh(h, status(), "Kontrollera resultat");
  assert.ok(h.has(retryLabel));
  const other = status({ membershipId: "synthetic-other-membership" });
  await refresh(h, other);
  assert.ok(!h.has(retryLabel));
  assert.ok(h.text().includes("Statusen har ändrats."));
  await refresh(h, other);
  assert.ok(!h.has(retryLabel));
  assert.equal(h.manages.length, 0);
});

test("15.5 a superseding revision retires retry without claiming old commitment", async () => {
  const { h } = setup("rotate");
  await refresh(h, status(), "Kontrollera resultat");
  await refresh(h, status({ revision: 6 }));
  assert.ok(!h.has(retryLabel));
  assert.ok(h.text().includes("Statusen har ändrats."));
  assert.ok(!h.text().includes("Ändringen är sparad."));
  assert.equal(h.disabled("Rotera länk"), false);
});

test("15.5 mismatched action, expected revision, absent outcome or regressed revision stays ambiguous", async () => {
  for (const current of [
    status({ attemptOutcome: "committed", attemptAction: "revoke", attemptRevision: 4 }),
    status({ attemptOutcome: "committed", attemptAction: "rotate", attemptRevision: 3 }),
    status({ attemptOutcome: null }),
    status({ revision: 3 }),
  ]) {
    const { h } = setup("rotate", "retry");
    await refresh(h, current);
    assert.ok(!h.has(retryLabel));
    assert.ok(h.has("Kontrollera resultat"));
    assert.equal(h.disabled("Rotera länk"), true);
    assert.ok(!h.text().includes("Ändringen är sparad."));
    assert.equal(h.manages.length, 0);
  }
});

test("15.5 unresolved status and failed status read preserve immutable retry; revoke replay gets correct advice", async () => {
  const { h, request } = setup("revoke");
  await refresh(h, status(), "Kontrollera resultat");
  await refresh(h, status());
  assert.ok(h.has(retryLabel));
  h.statuses.push({ ok: false });
  await h.click("Uppdatera status");
  assert.ok(h.has(retryLabel));
  assert.ok(h.text().includes("Statusen kunde inte hämtas."));
  h.statuses.push({ ok: true, status: status({ active: false, revision: 5, attemptOutcome: "committed", attemptAction: "revoke", attemptRevision: 4 }) });
  await h.click(retryLabel);
  assert.equal(h.manages.length, 1);
  assert.equal(h.manages[0], request);
  assert.equal(h.text().includes("Prenumerationen är återkallad."), true);
  assert.ok(!h.text().includes("Rotera för att få en ny länk."));
  assert.ok(!h.hasRaw());
  assert.deepEqual(JSON.parse(JSON.stringify(h.effects)), { newIntent: 0, url: 0, clipboard: 0 });
});

test("15.5 direct committed revoke confirmation and create/rotate lost-URL advice remain action-specific", async () => {
  for (const action of ["create", "rotate", "revoke"] as const) {
    const { h } = setup(action);
    await refresh(h, status({ active: action !== "revoke", revision: 5, attemptOutcome: "committed", attemptAction: action, attemptRevision: 4 }), "Kontrollera resultat");
    assert.ok(!h.has(retryLabel));
    assert.equal(h.text().includes("Prenumerationen är återkallad."), action === "revoke");
    assert.equal(h.text().includes("Rotera uttryckligen för en ny länk."), action !== "revoke");
  }
});

test("15.5 the in-memory one-time field survives matching status but is removed on membership change", async () => {
  const request = { action: "rotate" as const, revision: 4, attemptId };
  const h = createHarness(status({ revision: 5 }), {
    status: "fresh-issued", request, canMutate: true, confirmedRevision: 5, rawUrl: "INERT-PLACEHOLDER-NOT-A-URL",
  });
  assert.ok(h.hasRaw());
  await refresh(h, status({ revision: 5, attemptOutcome: null }));
  assert.ok(h.hasRaw());
  await refresh(h, status({ revision: 5, membershipId: "synthetic-other-membership" }));
  assert.ok(!h.hasRaw());
  assert.equal(h.manages.length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(h.effects)), { newIntent: 0, url: 0, clipboard: 0 });
});

test("15.5 historical commitment never overrides a newer current subscription during explicit lookup", async () => {
  for (const action of ["create", "rotate", "revoke"] as const) {
    for (const initialState of ["unknown", "retry"]) {
      const { h } = setup(action, initialState);
      const current = status({
        active: action === "revoke", revision: 6, attemptOutcome: "committed",
        attemptAction: action, attemptRevision: 4,
      });
      await refresh(h, current, initialState === "unknown" ? "Kontrollera resultat" : "Uppdatera status");
      assert.ok(!h.has(retryLabel));
      assert.ok(h.text().includes("Statusen har ändrats."));
      assert.ok(!h.text().includes("Prenumerationen är återkallad."));
      assert.ok(!h.text().includes("Rotera uttryckligen för en ny länk."));
      assert.equal(h.disabled(current.active ? "Rotera länk" : "Skapa kalenderlänk"), false);
      assert.equal(h.manages.length, 0);
      assert.ok(!h.hasRaw());
    }
  }
});

test("15.5 replay latest revision is not the old attempt result, and newer readback wins", async () => {
  for (const action of ["create", "rotate", "revoke"] as const) {
    const { h, request } = setup(action, "retry");
    h.replayRevisions.push(6);
    const current = status({
      active: action === "revoke", revision: 6, attemptOutcome: "committed",
      attemptAction: action, attemptRevision: 4,
    });
    h.statuses.push({ ok: true, status: current });
    await h.click(retryLabel);
    assert.equal(h.manages.length, 1);
    assert.equal(h.manages[0], request);
    assert.ok(!h.has(retryLabel));
    assert.ok(h.text().includes("Statusen har ändrats."));
    assert.ok(!h.text().includes("Prenumerationen är återkallad."));
    assert.ok(!h.text().includes("Rotera för att få en ny länk."));
    assert.equal(h.disabled(current.active ? "Rotera länk" : "Skapa kalenderlänk"), false);
    assert.ok(!h.hasRaw());
    assert.deepEqual(JSON.parse(JSON.stringify(h.effects)), { newIntent: 0, url: 0, clipboard: 0 });
  }
});

test("15.5 a newer post-replay read retires old advice even when replay initially observed its own result revision", async () => {
  for (const action of ["create", "rotate", "revoke"] as const) {
    const { h } = setup(action, "retry");
    h.statuses.push({ ok: true, status: status({ active: action === "revoke", revision: 6 }) });
    await h.click(retryLabel); // Existing default replay fixture returns latest revision5.
    assert.ok(h.text().includes("Statusen har ändrats."));
    assert.ok(!h.text().includes("Prenumerationen är återkallad."));
    assert.ok(!h.text().includes("Rotera för att få en ny länk."));
    assert.ok(!h.has(retryLabel));
  }
});

test("15.5 failed post-replay readback confirms only history and requests current status", async () => {
  for (const action of ["create", "rotate", "revoke"] as const) {
    const { h, request } = setup(action, "retry");
    h.replayRevisions.push(6);
    h.statuses.push({ ok: false });
    await h.click(retryLabel);
    assert.equal(h.manages[0], request);
    assert.equal(h.manages.length, 1);
    assert.ok(h.text().includes("Ändringen är sparad. Kontrollera aktuell status."));
    assert.ok(h.text().includes("Statusen kunde inte uppdateras."));
    assert.ok(!h.text().includes("Prenumerationen är återkallad."));
    assert.ok(!h.text().includes("Rotera för att få en ny länk."));
    assert.ok(!h.has(retryLabel));
    await refresh(h, status({ active: action === "revoke", revision: 6 }));
    assert.ok(!h.text().includes("Prenumerationen är återkallad."));
    assert.ok(!h.text().includes("Rotera för att få en ny länk."));
    assert.equal(h.manages.length, 1);
  }
});

test("15.5 an older read after a newer replay observation cannot restore old action advice", async () => {
  const { h } = setup("revoke", "retry");
  h.replayRevisions.push(6);
  h.statuses.push({ ok: true, status: status({ active: false, revision: 5 }) });
  await h.click(retryLabel);
  assert.ok(h.text().includes("Statusen har ändrats."));
  assert.ok(!h.text().includes("Prenumerationen är återkallad."));
  assert.ok(!h.has(retryLabel));
});
