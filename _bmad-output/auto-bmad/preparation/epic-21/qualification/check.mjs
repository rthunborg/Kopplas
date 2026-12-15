// Review-only assertions over synthetic observations. No handlers, persistence or billing engine.
import assert from "node:assert/strict";
import test from "node:test";
import { isOreAmount, lineNetOre } from "../../../../../src/lib/money/ore.ts";
import { isDeductionClassificationCompatibleWithSummaryCategory } from "../../../../../src/lib/money/domain.ts";
import { reservation, priorReturns, waiting, originalReceipt, resolved } from "./examples.mjs";

function checkSources(events, rows) {
  assert.equal(rows.length, events.length, "one source per returned line in this example");
  assert.equal(new Set(rows.map(r => r.lineId)).size, rows.length, "duplicate line");
  assert.equal(new Set(rows.map(r => r.sourceId)).size, rows.length, "duplicate source");
  for (const row of rows) {
    const event = events.find(e => e.lineId === row.lineId);
    const line = reservation.lines.find(l => l.lineId === row.lineId);
    assert.ok(event && line, "return provenance");
    assert.equal(event.tenantId, reservation.tenantId, "event tenant");
    assert.equal(event.orderId, reservation.orderId, "event order");
    assert.ok(row.sourceId, "source identity");
    assert.ok(event.approval?.approvedBy && event.approval.approvedAt, "approval evidence missing");
    assert.ok(isOreAmount(row.unitPriceExVatOre) && isOreAmount(row.netOre), "integer öre");
    assert.equal(row.unitPriceExVatOre, line.unitPriceExVatOre, "reserved rate");
    assert.equal(row.quantity, 2, "two planned days");
    assert.deepEqual(lineNetOre(row.quantity, row.unitPriceExVatOre), { ok: true, value: row.netOre }, "line net");
    const { disputed, ...facts } = row;
    assert.equal(typeof disputed, "boolean", "current dispute status");
    assert.deepEqual(facts, {
      tenantId: reservation.tenantId, orderId: reservation.orderId, customerId: reservation.customerId,
      sourceType: "rental", sourceId: row.sourceId, ...line, returnEventId: event.returnEventId,
      servicePeriod: reservation.servicePeriod, quantity: 2, unit: "dag", discountOre: 0,
      netOre: row.netOre, approval: event.approval,
    }, "source facts and ownership");
  }
}

test("earlier partial and final returns retain terms across the Stockholm clock change", () => {
  checkSources(priorReturns.slice(0, 1), waiting.slice(0, 1));
  checkSources(priorReturns, waiting);
});

test("one group return can cover two lines with separate source IDs", () => {
  const events = priorReturns.map(e => ({ ...e, returnEventId: "E3", approval: priorReturns[1].approval }));
  const rows = waiting.map(r => ({ ...r, returnEventId: "E3", approval: priorReturns[1].approval }));
  checkSources(events, rows);
});

test("missing historical proof cannot become an approved source", () => {
  const events = structuredClone(priorReturns);
  events[0].approval = null;
  assert.throws(() => checkSources(events, waiting), /approval evidence missing/);
});

test("shared money helper rejects a safe daily rate whose two-day net overflows", () => {
  assert.deepEqual(lineNetOre(2, Number.MAX_SAFE_INTEGER), { ok: false, code: "ORE_OVERFLOW" });
});

for (const [label, change, reason] of [
  ["missing historical return source", rows => rows.pop(), /one source/],
  ["duplicate source with a new ID", rows => { rows[1] = { ...rows[0], sourceId: "R3" }; }, /duplicate line/],
  ["duplicate ID for different lines", rows => { rows[1].sourceId = "R1"; }, /duplicate source/],
  ["foreign tenant", rows => { rows[0].tenantId = "other"; }, /source facts/],
  ["wrong customer", rows => { rows[0].customerId = "other"; }, /source facts/],
  ["wrong return", rows => { rows[0].returnEventId = "E2"; }, /source facts/],
  ["wrong approval evidence", rows => { rows[1].approval = rows[0].approval; }, /source facts/],
  ["new catalog price", rows => { rows[0].unitPriceExVatOre = 9999; }, /reserved rate/],
  ["fractional öre", rows => { rows[0].unitPriceExVatOre = 1.5; }, /integer öre/],
  ["unsafe öre", rows => { rows[0].netOre = 2 ** 53; }, /integer öre/],
  ["early-return repricing", rows => { rows[0].quantity = 1; }, /two planned days/],
  ["late-return repricing", rows => { rows[1].quantity = 4; }, /two planned days/],
  ["net mismatch", rows => { rows[0].netOre++; }, /line net/],
  ["E21 basis assignment", rows => { rows[0].basisId = "B"; }, /source facts/],
  ["E21 job linkage", rows => { rows[0].jobId = "J"; }, /source facts/],
  ["E21 invoice status", rows => { rows[0].invoicedAt = "2026-04-04T08:00:00Z"; }, /source facts/],
]) {
  test("reject " + label, () => {
    const rows = structuredClone(waiting);
    change(rows);
    assert.throws(() => checkSources(priorReturns, rows), reason);
  });
}

// A replay reconciles E1/L1. The pre-retry observation includes any intervening audited changes.
function checkReplay({ receipt, before, sources, authorized }) {
  assert.equal(authorized, true, "current authority");
  assert.deepEqual(receipt, originalReceipt, "same request and outcome");
  const affected = row => row.tenantId === receipt.tenantId && row.lineId === receipt.lineId &&
    row.returnEventId === receipt.returnEventId;
  const immutable = ({ disputed, ...facts }) => facts;
  for (const rows of [before, sources]) {
    assert.deepEqual(rows.filter(affected).map(immutable), [immutable(waiting[0])], "original return facts");
  }
  const byId = rows => new Map(rows.map(row => [row.sourceId, row]));
  assert.equal(sources.length, before.length, "source count");
  assert.deepEqual(byId(sources), byId(before), "preserve current holds and later returns");
}

const firstReturn = waiting.slice(0, 1);
const heldFirst = { ...structuredClone(waiting[0]), disputed: true };
const heldWithLaterReturn = [heldFirst, waiting[1]];
const retry = (before, sources) => checkReplay({
  receipt: structuredClone(originalReceipt), authorized: true, before, sources,
});

for (const [label, before] of [
  ["while L2 remains out", firstReturn],
  ["after an audited hold on L1", [heldFirst]],
  ["after the L2 return", waiting],
  ["with both the L1 hold and the later L2 return", heldWithLaterReturn],
]) {
  test("reconcile E1 " + label, () => {
    checkSources(priorReturns.slice(0, before.length), before);
    retry(before, structuredClone(before).reverse());
  });
}

for (const [label, change, reason] of [
  ["replaces the original source", rows => { rows[0].sourceId = "R3"; }, /original return facts/],
  ["reprices L1", rows => { rows[0].netOre++; }, /original return facts/],
  ["duplicates L1", rows => rows.push(rows[0]), /original return facts/],
  ["clears the L1 hold", rows => { rows[0].disputed = false; }, /preserve current holds/],
  ["drops the L2 return", rows => rows.pop(), /source count/],
  ["rewrites the L2 return", rows => { rows[1].returnEventId = "E3"; }, /later returns/],
  ["places a hold on L2", rows => { rows[1].disputed = true; }, /preserve current holds/],
]) {
  test("reject replay that " + label, () => {
    const after = structuredClone(heldWithLaterReturn);
    change(after);
    assert.throws(() => retry(heldWithLaterReturn, after), reason);
  });
}

for (const [field, value] of Object.entries({
  tenantId: "other", actor: "other", command: "issue", key: "attempt-B",
  payloadHash: "digest-B", returnEventId: "new-event",
})) {
  test("reject replay receipt with changed " + field, () => {
    assert.throws(() => checkReplay({
      receipt: { ...originalReceipt, [field]: value }, before: firstReturn, sources: firstReturn, authorized: true,
    }), /same request/);
  });
}

test("reject replay after revocation or when it invents a later return", () => {
  assert.throws(() => checkReplay({ receipt: originalReceipt, before: firstReturn, sources: firstReturn, authorized: false }), /current authority/);
  assert.throws(() => retry(firstReturn, waiting), /source count/);
});

// E26-only prediction for R1. The input is a fully resolved observation of this single example.
function checkPick(row) {
  assert.ok(row.approval?.approvedBy && row.approval.approvedAt && row.disputed === false, "approval or hold");
  assert.ok(row.basisId === null && row.invoicedAt === null, "consumption");
  assert.ok(row.account && row.project && row.costCenter, "unresolved mapping");
  assert.ok(isDeductionClassificationCompatibleWithSummaryCategory(row.deductionClassification, "other"), "machine cost");
  assert.deepEqual(row, resolved, "resolved R1 facts");
}

test("approved waiting source still requires E26 mapping", () => {
  checkPick(structuredClone(resolved));
  assert.throws(() => checkPick({ ...waiting[0], basisId: null, invoicedAt: null }), /unresolved mapping/);
});

for (const [label, patch, reason] of [
  ["unapproved", { approval: null }, /approval/],
  ["disputed", { disputed: true }, /hold/],
  ["already invoiced", { invoicedAt: "2026-04-04T08:00:00Z" }, /consumption/],
  ["already linked to draft", { basisId: "B" }, /consumption/],
  ["foreign tenant", { tenantId: "other" }, /resolved R1/],
  ["missing VAT type", { vatType: null }, /resolved R1/],
  ["inconsistent VAT rate", { vatRateBp: 0 }, /resolved R1/],
  ["ROT on machine cost", { deductionClassification: "ROT_LABOR" }, /machine cost/],
  ["green on machine cost", { deductionClassification: "GREEN_SOLAR_MATERIAL" }, /machine cost/],
]) {
  test("reject E26 pick when " + label, () => assert.throws(() => checkPick({ ...resolved, ...patch }), reason));
}

test("only one basis may claim the same tenant, source type and source ID", () => {
  const claim = { tenantId: "T", sourceType: "rental", sourceId: "R1", basisId: "B" };
  const unique = claims => assert.equal(
    new Set(claims.map(c => JSON.stringify([c.tenantId, c.sourceType, c.sourceId]))).size,
    claims.length, "double claim",
  );
  unique([claim, { ...claim, tenantId: "other", basisId: "C" }]);
  assert.throws(() => unique([claim, { ...claim, basisId: "C" }]), /double claim/);
});

test("reject mutation of approved version or its copied line", () => {
  const { basisId, invoicedAt, ...line } = resolved;
  const approved = { basisId: "B", version: 1, line: structuredClone(line) };
  const unchanged = later => assert.deepEqual(later, approved, "original version must survive");
  unchanged(structuredClone(approved));
  assert.throws(() => unchanged({ ...approved, version: 2 }), /original version/);
  const changed = structuredClone(approved);
  changed.line.netOre++;
  assert.throws(() => unchanged(changed), /original version/);
});
