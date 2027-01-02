import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { BookingFacts } from "../../../../src/features/resources/booking-types";
import type { ResolverData, ResolverRead, ResolutionPreview } from "../../../../src/features/scheduling/conflict-resolver-types";

const require = createRequire(import.meta.url);
const ts = require("typescript") as typeof import("typescript");
const source = readFileSync(new URL("../../../../src/components/scheduling/ConflictResolver.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  fileName: "ConflictResolver.tsx",
}).outputText;

type Node = { type: unknown; props: Record<string, unknown> };
type Effect = { deps: readonly unknown[]; cleanup?: () => void };
type Availability = { status: "available" | "busy" | "unknown"; measurementDate: string; loadMinutes: number; capacityMinutes: number };
type Suggestions = {
  status: "success";
  slots: Array<{ startsAt: string; endsAt: string; availability: Availability }>;
  people: Array<{ personId: string; availability: Availability }>;
};
const A = "00000000-0000-4000-8000-000000000001";
const P = "00000000-0000-4000-8000-000000000002";
const Q = "00000000-0000-4000-8000-000000000003";
const GROUP = "synthetic-complete-group";
const SLOT_OLD = "2027-01-04T10:00:00Z";
const SLOT_FRESH = "2027-01-04T12:00:00Z";
function facts(description = "Synthetic booking"): BookingFacts {
  return {
    startsAt: "2027-01-04T08:00:00Z", endsAt: "2027-01-04T09:00:00Z", allDay: false,
    workRoleId: null, jobId: null, customerId: null, facilityId: null, contactId: null,
    description, status: "planned", assigneeIds: [P], seriesId: null, occurrenceIndex: null, isException: false,
  };
}
function data(overrides: Partial<ResolverData> = {}): ResolverData {
  return {
    groups: [{ logicalId: GROUP, keys: ["synthetic-key"], personId: P, bookingIds: [A], rule: "outside_work_hours",
      startsAt: "2027-01-04T08:00:00Z", endsAt: "2027-01-04T09:00:00Z", status: "open" }],
    bookings: [{ id: A, payload: facts(), seriesId: null, nominalDate: null, isException: false }],
    checkedAt: "2027-01-01T10:00:00Z",
    options: { canManage: true, people: [P, Q].map((id, index) => ({ id, label: `Synthetic person ${index + 1}`, defaultWorkRoleId: null, workRoleIds: [] })),
      workRoles: [], jobs: [], customers: [], facilities: [], contacts: [], error: null },
    history: [], ...overrides,
  };
}
function success(value = data()): ResolverRead { return { status: "success", data: value }; }
function available(status: Availability["status"] = "available"): Availability {
  return { status, measurementDate: "2027-01-04", loadMinutes: 60, capacityMinutes: 480 };
}
function proposals(start = SLOT_OLD, status: Availability["status"] = "available"): Suggestions {
  return {
    status: "success", slots: [{ startsAt: start, endsAt: start.replace(":00:00Z", ":30:00Z"), availability: available() }],
    people: [{ personId: Q, availability: available(status) }],
  };
}
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (value === null || typeof value !== "object" || !("props" in value)) return [];
  const node = value as Node;
  return [node, ...nodes(node.props.children)];
}
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join("");
  if (value === null || value === undefined || typeof value === "boolean") return "";
  if (typeof value === "object" && "props" in value) return text((value as Node).props.children);
  return String(value);
}
function same(a: readonly unknown[], b: readonly unknown[]) {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

// Real parent JSX and callbacks; modeled React state/effects only. Child boundary
// callbacks are invoked explicitly, not represented as browser/DOM clicks.
// No action, clock, server client, DB, router or browser implementation is loaded.
function setup(options: {
  read?: () => Promise<ResolverRead>;
  suggest?: (target: string, replace?: string) => Promise<Suggestions>;
} = {}) {
  const slots: unknown[] = [];
  const effects: Array<() => void> = [];
  let cursor = 0;
  let tree: Node;
  let command = 0;
  const counts = { reads: 0, suggestions: 0, previews: 0, saves: 0 };
  const queried: Array<{ target: string; replace?: string }> = [];
  const react = {
    useState<T>(initial: T) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index] as T, (next: T | ((previous: T) => T)) => {
        slots[index] = typeof next === "function" ? (next as (value: T) => T)(slots[index] as T) : next;
      }] as const;
    },
    useRef<T>(initial: T) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index] as { current: T };
    },
    useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
      const index = cursor++;
      const previous = slots[index] as Effect | undefined;
      if (!previous || !same(previous.deps, deps)) effects.push(() => {
        previous?.cleanup?.();
        const cleanup = effect();
        slots[index] = { deps, cleanup: typeof cleanup === "function" ? cleanup : undefined };
      });
    },
  };
  const preview: ResolutionPreview = {
    receipt: "synthetic-inert-preview", warnings: [], targets: [], affectedBookingIds: [A], untouchedBookingIds: [], occurrences: [],
  };
  const actions = {
    async readConflictResolverAction(scope: unknown) {
      assert.deepEqual(Object.keys(scope as object), [], "original fixed scope is unchanged");
      counts.reads += 1;
      return options.read ? options.read() : success(data({ checkedAt: "2027-01-01T11:00:00Z" }));
    },
    async conflictSuggestionsAction(target: string, replace?: string) {
      counts.suggestions += 1;
      queried.push({ target, replace });
      return options.suggest ? options.suggest(target, replace) : proposals();
    },
    async previewConflictResolutionAction() { counts.previews += 1; return { status: "success", preview }; },
    async saveConflictResolutionAction() {
      counts.saves += 1;
      return { status: "success", result: { outcome: "accepted", affectedBookingIds: [A] } };
    },
  };
  const exports: { ConflictResolver?: (props: { initial: ResolverRead; scope: object }) => Node } = {};
  runInNewContext(compiled, {
    exports,
    crypto: { randomUUID: () => `synthetic-command-${++command}` },
    history: { state: {}, pushState() {}, back() {} },
    window: { addEventListener() {}, removeEventListener() {} },
    setTimeout: () => 0,
    document: { getElementById: () => null },
    require(name: string) {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return {
        Fragment: "fragment",
        jsx: (type: unknown, props: Record<string, unknown>) => ({ type, props }),
        jsxs: (type: unknown, props: Record<string, unknown>) => ({ type, props }),
      };
      if (name === "@/features/resources/booking-conflict-actions") return actions;
      if (name === "@/features/scheduling/conflict-resolver") return {
        CONFLICT_RULE_LABELS: { outside_work_hours: "Utanför arbetstid" },
        conflictScopeLabel: () => "Alla konflikter", conflictResolverHref: () => "/scheduling/conflicts",
      };
      if (name === "@/features/scheduling/conflict-resolver-state") return {
        currentResolverResponse: (current: number, response: number) => current === response,
        resolverOutcomeNotice: () => "Konflikten har accepterats.",
        resolverAttemptAfter: () => { throw new Error("unrequested unknown attempt path"); },
        resolverAttemptForFailure: () => { throw new Error("unrequested failed command path"); },
      };
      if (name === "../resources/BookingEditor") return { BookingEditor: "BookingEditor" };
      if (name === "../crm/Dialog") return { Dialog: "Dialog" };
      if (name === "../resources/BookingConflictPanel") return { formatBookingTime: (value: string) => value };
      if (name === "./ConflictQueue") return { ConflictQueue: "ConflictQueue" };
      if (name === "./ConflictDetail") return { ConflictDetail: "ConflictDetail" };
      throw new Error("Unapproved resolver test dependency");
    },
  });
  const Component = exports.ConflictResolver;
  assert.ok(Component);
  const initial = success();
  function render() {
    cursor = 0;
    tree = Component!({ initial, scope: {} });
    for (const effect of effects.splice(0)) effect();
  }
  async function act(run: () => unknown) {
    const result = run();
    render();
    try { await result; }
    finally { render(); }
  }
  // Void event handlers start the same finite, injected async chain; drain only
  // those microtasks. No timers, polling, app requests or actual time are used.
  async function settle() {
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
    render();
  }
  function child(name: string) {
    const node = nodes(tree).find(node => node.type === name);
    assert.ok(node, `expected child boundary ${name}`);
    return node;
  }
  function button(label: string) {
    const node = nodes(tree).find(node => node.type === "button" && text(node) === label);
    assert.ok(node, `expected actual parent control ${label}`);
    return node;
  }
  function click(label: string) {
    const node = button(label);
    assert.notEqual(node.props.disabled, true, "a disabled control cannot be clicked");
    return act(node.props.onClick as () => unknown);
  }
  function section() { return nodes(tree).find(node => node.props["aria-label"] === "Förslag"); }
  async function selectTarget() {
    await act(() => (child("ConflictQueue").props.onSelect as (id: string) => void)(GROUP));
    await act(() => (child("ConflictDetail").props.onTarget as (id: string) => void)(A));
  }
  async function action(kind: "move" | "reassign" | "accept") {
    await act(() => (child("ConflictDetail").props.onAction as (kind: string) => Promise<void>)(kind));
  }
  function replacement() {
    const node = nodes(tree).find(node => node.props["aria-label"] === "Person att ersätta");
    assert.ok(node, "replacement selection must be visible only in its mode");
    return node;
  }
  async function replace(value: string) {
    await act(() => (replacement().props.onChange as (event: unknown) => void)({ target: { value } }));
    await settle();
  }
  render();
  return {
    counts, queried, render, act, settle, child, button, click, section, replacement, replace, selectTarget, action,
    text: () => text(tree),
    hasEditor: () => nodes(tree).some(node => node.type === "BookingEditor"),
    dispose() {
      for (const slot of slots) {
        if (slot && typeof slot === "object" && "cleanup" in slot) (slot as Effect).cleanup?.();
      }
    },
  };
}

test("explicit move recheck retires old slots immediately, keeps target and requires a new suggestion request", async () => {
  const freshRead = deferred<ResolverRead>();
  let suggestion = 0;
  const view = setup({
    read: () => freshRead.promise,
    suggest: async () => proposals(++suggestion === 1 ? SLOT_OLD : SLOT_FRESH),
  });
  await view.selectTarget();
  await view.action("move");
  assert.ok(view.section());
  assert.match(view.text(), /10:00:00Z/);

  const checking = view.click("Kontrollera igen");
  assert.equal(view.button("Kontrollera igen").props.disabled, true);
  assert.equal(view.section(), undefined);
  freshRead.resolve(success(data({ checkedAt: "2027-01-01T11:00:00Z" })));
  await checking;
  assert.equal(view.section(), undefined);
  assert.equal(view.hasEditor(), false);
  assert.equal(view.child("ConflictDetail").props.target, A);
  assert.deepEqual(view.counts, { reads: 1, suggestions: 1, previews: 0, saves: 0 });

  await view.action("move");
  assert.equal(view.counts.suggestions, 2);
  assert.match(view.text(), /12:00:00Z/);
  assert.doesNotMatch(view.text(), /10:00:00Z/);
  view.dispose();
});

test("explicit reassign recheck clears old mode, options and replacement; deliberate selection fetches again", async () => {
  let suggestion = 0;
  const view = setup({ suggest: async () => proposals(SLOT_FRESH, ++suggestion === 1 ? "available" : "busy") });
  await view.selectTarget();
  await view.action("reassign");
  await view.replace(P);
  assert.equal(view.replacement().props.value, P);
  assert.equal(view.counts.suggestions, 1);
  assert.match(view.text(), /Tillgänglig/);

  await view.click("Kontrollera igen");
  assert.equal(view.section(), undefined);
  assert.equal(view.child("ConflictDetail").props.target, A);
  assert.equal(view.counts.suggestions, 1);
  await view.action("reassign");
  assert.equal(view.replacement().props.value, "");
  assert.equal(view.counts.suggestions, 1, "opening mode must not guess whom to replace");
  assert.doesNotMatch(view.text(), /Tillgänglig/);
  await view.replace(P);
  assert.equal(view.counts.suggestions, 2);
  const candidate = nodes(view.section()).find(node => node.type === "button" && text(node).includes("Upptagen"));
  assert.ok(candidate);
  assert.equal(candidate.props.disabled, true);
  assert.deepEqual(view.queried, [{ target: A, replace: P }, { target: A, replace: P }]);
  view.dispose();
});

for (const failure of ["returned", "thrown"] as const) {
  test(`${failure} read failure and explicit retry never resurrect old reassign proposals`, async () => {
    let read = 0;
    const view = setup({ read: async () => {
      if (++read === 1) {
        if (failure === "thrown") throw new Error("synthetic read failure");
        return { status: "error", message: "Konflikterna kunde inte kontrolleras. Försök igen." };
      }
      return success(data({ checkedAt: "2027-01-01T11:00:00Z" }));
    } });
    await view.selectTarget();
    await view.action("reassign");
    await view.replace(P);
    await view.click("Kontrollera igen");
    assert.equal(view.section(), undefined);
    assert.match(view.text(), /kunde inte kontrolleras/);
    assert.equal(view.hasEditor(), false);
    await view.click("Försök igen");
    assert.equal(view.section(), undefined);
    assert.equal(view.child("ConflictDetail").props.target, A);
    assert.deepEqual(view.counts, { reads: 2, suggestions: 1, previews: 0, saves: 0 });
    await view.action("reassign");
    assert.equal(view.replacement().props.value, "");
    assert.equal(view.counts.suggestions, 1);
    view.dispose();
  });
}

test("disappeared logical group still clears target and selection", async () => {
  let read = 0;
  const view = setup({ read: async () => success(++read === 1 ? data({ groups: [] }) : data()) });
  await view.selectTarget();
  await view.action("move");
  await view.click("Kontrollera igen");
  assert.equal(view.section(), undefined);
  assert.equal(view.hasEditor(), false);
  assert.match(view.text(), /Inga konflikter/);
  assert.equal(view.counts.suggestions, 1);
  await view.click("Kontrollera igen");
  assert.equal(view.child("ConflictQueue").props.selected, null);
  assert.match(view.text(), /Välj en konflikt för att se alla berörda bokningar/);
  assert.equal(view.section(), undefined);
  view.dispose();
});

test("after recheck a fresh deliberate proposal uses the fresh booking payload without an automatic save", async () => {
  const current = facts("Fresh synthetic description");
  const view = setup({
    read: async () => success(data({ bookings: [{ id: A, payload: current, seriesId: null, nominalDate: null, isException: false }] })),
    suggest: async () => proposals(SLOT_FRESH),
  });
  await view.selectTarget();
  await view.action("move");
  await view.click("Kontrollera igen");
  assert.equal(view.hasEditor(), false);
  await view.action("move");
  const proposal = nodes(view.section()).find(node => node.type === "button" && text(node).includes(SLOT_FRESH));
  assert.ok(proposal);
  await view.act(proposal.props.onClick as () => void);
  const editor = view.child("BookingEditor");
  const draft = editor.props.draft as BookingFacts;
  assert.equal(editor.props.bookingId, A);
  assert.equal(draft.description, current.description);
  assert.equal(draft.startsAt, SLOT_FRESH);
  assert.deepEqual(draft.assigneeIds, current.assigneeIds);
  assert.equal(view.counts.previews, 0, "inert editor child cannot issue preview or save");
  assert.equal(view.counts.saves, 0);
  view.dispose();
});

test("shared editor-close reload retains its previous behavior rather than using explicit recheck", async () => {
  const view = setup();
  await view.selectTarget();
  await view.action("reassign");
  await view.replace(P);
  const proposal = nodes(view.section()).find(node => node.type === "button" && text(node).includes("Synthetic person 2"));
  assert.ok(proposal);
  await view.act(proposal.props.onClick as () => void);
  assert.equal(view.hasEditor(), true);
  await view.act(view.child("BookingEditor").props.onClose as () => void);
  await view.settle();
  assert.equal(view.hasEditor(), false);
  assert.equal(view.counts.reads, 1);
  assert.ok(view.section(), "this task must not reset proposals from a shared completion reload");
  assert.equal(view.replacement().props.value, P);
  assert.equal(view.counts.suggestions, 1);
  assert.equal(view.counts.saves, 0);
  view.dispose();
});
