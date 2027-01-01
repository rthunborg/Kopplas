import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { Script } from "node:vm";
import ts from "typescript";
import type { MyDayReadResult } from "@/features/my-day/types";

type Query = { date: string; mode: "day" | "week"; noticePage: number };
interface Harness {
  calls: { input: Query }[];
  click(label: string): void;
  changeDate(date: string): void;
  settle(index: number, result: MyDayReadResult, reject?: boolean): Promise<void>;
  updateInitial(result: MyDayReadResult): void;
  text(): string;
  close(): void;
}

// Closed hook/JSX model runs the real component and real pure date/request domain.
// It models state, deferred replies and unmount cleanup; it is not ReactDOM or browser proof.
// The model contains no retry implementation or expected-page assertions.
const createHarness = new Script(String.raw`(function () {
  const allowed = new Set([
    'src/components/my-day/MyDayWorkspace.tsx',
    'src/features/my-day/domain.ts',
    'src/features/time-reports/domain.ts',
    'src/features/time-reports/validation.ts',
    'src/features/scheduling/time-zone.ts',
  ]);
  const plain = value => JSON.parse(JSON.stringify(value));
const nativeNode = (type, props) => ({type, props: props ?? {}});
const text = value => value == null || typeof value === 'boolean' ? '' : Array.isArray(value)
  ? value.map(text).join('') : typeof value === 'object' ? text(value.props?.children) : String(value);
function nodes(value) {
  if (value == null || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap(nodes);
  return [value, ...nodes(value.props?.children)];
}
function harness(initial) {
  const frames = new Map(), calls = [], cache = new Map();
  const initialDate = initial.data.date;
  let current = null, dirty = false, tree = null, seen = new Set();
  const react = {
    useState(value) {
      const owner = current, index = owner.index++;
      if (!owner.cells[index]) owner.cells[index] = {value: typeof value === 'function' ? value() : value};
      const cell = owner.cells[index];
      return [cell.value, next => {
        const value = typeof next === 'function' ? next(cell.value) : next;
        if (!Object.is(value, cell.value)) {cell.value = value; dirty = true;}
      }];
    },
    useRef(value) {
      const owner = current, index = owner.index++;
      if (!owner.cells[index]) owner.cells[index] = {current: value};
      return owner.cells[index];
    },
    useEffect(effect, deps) {
      const owner = current, index = owner.index++, previous = owner.cells[index];
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        owner.cells[index] = {deps, cleanup: previous?.cleanup, pending: effect};
      }
    },
  };
  function element(type, props, key) {
    if (typeof type !== 'function') return nativeNode(type, props);
    const identity = type.name + ':' + String(key ?? '');
    let owner = frames.get(identity);
    if (!owner) {owner = {cells: [], index: 0}; frames.set(identity, owner);}
    seen.add(identity);
    const previous = current; current = owner; owner.index = 0;
    try {return type(props ?? {});} finally {current = previous;}
  }
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    assert.ok(allowed.has(file), 'Unexpected source import: ' + file);
    const bytes = fs.readFileSync(path.join(root, file));
    const moduleObject = {exports: {}}; cache.set(file, moduleObject);
    const js = ts.transpileModule(bytes.toString('utf8'), {
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true}, fileName: file,
    }).outputText;
    new vm.Script(js, {filename: file}).runInNewContext({module: moduleObject, exports: moduleObject.exports, Date, Intl,
      require(name) {
        if (name === 'react') return react;
        if (name === 'react/jsx-runtime') return {jsx: element, jsxs: element};
        if (name === 'next/link') return {__esModule: true, default: function Link(props) {return nativeNode('a', props);}};
        if (name === '@/features/my-day/actions') return {readMyDayAction: input => new Promise((resolve, reject) => {
          calls.push({input: plain(input), resolve, reject});
        })};
        if (name === '@/components/time-reports/TimeReportEntry') return {TimeReportEntry: () => {throw Error('TIME_ACTION_REFUSED');}};
        if (name === './MyDayBookingCard') return {myDayControlClass: 'synthetic-control', MyDayBookingCard: () => {throw Error('BOOKING_CONTENT_REFUSED');}};
        const stem = name.startsWith('@/') ? 'src/' + name.slice(2)
          : name.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(file), name)) : null;
        assert.ok(stem, 'External import refused');
        const target = [stem, stem + '.ts', stem + '/index.ts'].find(candidate => allowed.has(candidate));
        assert.ok(target, 'Missing sealed dependency'); return load(target);
      },
    });
    return moduleObject.exports;
  }
  const Component = load('src/components/my-day/MyDayWorkspace.tsx').MyDayWorkspace;
  function render() {
    for (let count = 0; count < 10; count++) {
      dirty = false; seen = new Set(); tree = element(Component, {initial, initialDate});
      for (const [identity, owner] of frames) if (!seen.has(identity)) {
        for (const cell of owner.cells) cell?.cleanup?.(); frames.delete(identity);
      }
      for (const owner of frames.values()) for (const cell of owner.cells) if (cell?.pending) {
        cell.cleanup?.(); const effect = cell.pending; cell.pending = null; cell.cleanup = effect();
      }
      if (!dirty) return;
    }
    throw Error('MODEL_RENDER_DID_NOT_SETTLE');
  }
  function findButton(label) {
    const found = nodes(tree).filter(node => node.type === 'button' && text(node) === label);
    assert.equal(found.length, 1, 'Expected one exact visible button: ' + label); return found[0];
  }
  function click(label) {const button = findButton(label); assert.notEqual(button.props.disabled, true); button.props.onClick(); render();}
  function changeDate(date) {
    const input = nodes(tree).find(node => node.type === 'input' && node.props['aria-label'] === 'Datum');
    assert.ok(input); input.props.onChange({target: {value: date}}); render();
  }
  async function settle(index, result, reject = false) {
    assert.ok(calls[index]); if (reject) calls[index].reject(new Error('synthetic-transient')); else calls[index].resolve(result);
    for (let i = 0; i < 6; i++) await Promise.resolve(); render();
  }
  function close() {for (const owner of frames.values()) for (const cell of owner.cells) cell?.cleanup?.();}
  render(); return {calls, click, changeDate, settle, close, text: () => text(tree), updateInitial(fresh) { initial = fresh; render(); }};
}

  return harness;
})()`).runInNewContext({ fs, path, vm: { Script }, ts, assert, Date, Intl, root: process.cwd() }) as
  (initial: MyDayReadResult) => Harness;

function query(h: Harness, index: number): Query {
  return JSON.parse(JSON.stringify(h.calls[index].input)) as Query;
}

const date = "2026-11-02";
const nextDate = "2026-11-09";
const unavailable: MyDayReadResult = { ok: false, code: "UNAVAILABLE", message: "Anslutning krävs" };
function success(mode: "day" | "week", page: number, selectedDate = date, key = "synthetic-context", noticeFault = false): MyDayReadResult {
  return {
    ok: true, renderContextKey: key,
    data: {
      date: selectedDate, mode, dates: [selectedDate], bookings: [], activeJobs: [],
      jobsActive: false, canReportOwn: false, notices: noticeFault ? [] : [{
        id: `synthetic-page-${page}`, title: `Synthetic page ${page}`, body: "Synthetic notice",
        route: "/scheduling", createdAt: "2026-11-02T10:00:00Z",
      }],
      noticesHasMore: true, noticesMoreHref: null, noticePage: page, noticesUnavailable: noticeFault,
    },
  };
}

for (const mode of ["day", "week"] as const) {
  test(`15.6 ${mode}: next and previous retries retain the target through repeated returned/thrown failures`, async () => {
    for (const startPage of [1, 3]) {
      for (const thrown of [false, true]) {
        const h = createHarness(success(mode, startPage));
        try {
          h.click(startPage === 1 ? "Visa fler ändringar" : "Föregående ändringar");
          assert.equal(h.calls[0].input.noticePage, 2);
          await h.settle(0, unavailable, thrown);
          assert.ok(!h.text().includes("Synthetic page"));
          assert.ok(!h.text().includes("inga bokningar ännu"));

          h.click("Försök igen");
          assert.deepEqual(query(h, 1), { date, mode, noticePage: 2 });
          await h.settle(1, unavailable, !thrown);
          h.click("Försök igen");
          assert.deepEqual(query(h, 2), { date, mode, noticePage: 2 });
          await h.settle(2, success(mode, 2));
          assert.ok(h.text().includes("Ändringar, sida 2"));
        } finally { h.close(); }
      }
    }
  });

  test(`15.6 ${mode}: ordinary refresh and date/mode navigation still reset to page one`, async () => {
    const h = createHarness(success(mode, 3));
    try {
      h.click("Föregående ändringar");
      await h.settle(0, unavailable);
      h.click("Uppdatera");
      assert.deepEqual(query(h, 1), { date, mode, noticePage: 1 });
      await h.settle(1, success(mode, 1));
      h.click("Visa fler ändringar");
      await h.settle(2, unavailable);
      h.changeDate(nextDate);
      assert.deepEqual(query(h, 3), { date: nextDate, mode, noticePage: 1 });
      await h.settle(3, success(mode, 1, nextDate));
      h.click(mode === "day" ? "Visa hela veckan" : "Visa vald dag");
      assert.deepEqual(query(h, 4), { date: nextDate, mode: mode === "day" ? "week" : "day", noticePage: 1 });
    } finally { h.close(); }
  });

  test(`15.6 ${mode}: an abandoned paging failure cannot replace a new date's retry intent`, async () => {
    const h = createHarness(success(mode, 1));
    try {
      h.click("Visa fler ändringar");
      h.changeDate(nextDate);
      await h.settle(0, unavailable, true);
      assert.ok(!h.text().includes("Försök igen"));
      await h.settle(1, unavailable);
      h.click("Försök igen");
      assert.deepEqual(query(h, 2), { date: nextDate, mode, noticePage: 1 });
    } finally { h.close(); }
  });

  test(`15.6 ${mode}: new incoming result and fresh context do not borrow an old failure's page`, async () => {
    const h = createHarness(success(mode, 1));
    try {
      h.click("Visa fler ändringar");
      await h.settle(0, unavailable);
      h.updateInitial({ ...unavailable });
      h.click("Försök igen");
      assert.deepEqual(query(h, 1), { date, mode, noticePage: 1 });
      h.updateInitial(success(mode, 1, date, "synthetic-fresh-context"));
      await h.settle(1, unavailable);
      assert.ok(!h.text().includes("Försök igen"));
      h.click("Visa fler ändringar");
      await h.settle(2, unavailable);
      h.click("Försök igen");
      assert.deepEqual(query(h, 3), { date, mode, noticePage: 2 });
    } finally { h.close(); }
  });

  test(`15.6 ${mode}: first-page and notice-only warning behavior is unchanged`, async () => {
    const h = createHarness(success(mode, 2));
    try {
      h.click("Föregående ändringar");
      await h.settle(0, unavailable);
      h.click("Försök igen");
      assert.deepEqual(query(h, 1), { date, mode, noticePage: 1 });
      await h.settle(1, success(mode, 1));
      h.click("Visa fler ändringar");
      await h.settle(2, success(mode, 2, date, "synthetic-context", true));
      assert.ok(h.text().includes("Planeringsändringar kunde inte hämtas."));
      assert.ok(h.text().includes("Ändringar, sida 2"));
      assert.ok(!h.text().includes("Försök igen"));
    } finally { h.close(); }
  });
}
