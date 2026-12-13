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
    assert.deepEqual(row, {
      tenantId: reservation.tenantId, orderId: reservation.orderId, customerId: reservation.customerId,
      sourceType: "rental", sourceId: row.sourceId, ...line, returnEventId: event.returnEventId,
      servicePeriod: reservation.servicePeriod, quantity: 2, unit: "dag", discountOre: 0,
      netOre: row.netOre, approval: event.approval, disputed: false,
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

function checkReplay({ receipt, sources, authorized }) {
  assert.equal(authorized, true, "current authority");
  assert.deepEqual(receipt, originalReceipt, "same request and outcome");
  assert.deepEqual(sources, waiting, "stable source history");
}

test("retry reconciles to the same event and source identities", () => {
  checkReplay({ receipt: structuredClone(originalReceipt), sources: structuredClone(waiting), authorized: true });
});

for (const [field, value] of Object.entries({
  tenantId: "other", actor: "other", command: "issue", key: "attempt-B",
  payloadHash: "digest-B", returnEventId: "new-event",
})) {
  test("reject replay receipt with changed " + field, () => {
    assert.throws(() => checkReplay({
      receipt: { ...originalReceipt, [field]: value }, sources: waiting, authorized: true,
    }), /same request/);
  });
}

test("reject replay after revocation or with a second source", () => {
  assert.throws(() => checkReplay({ receipt: originalReceipt, sources: waiting, authorized: false }), /current authority/);
  assert.throws(() => checkReplay({ receipt: originalReceipt, sources: [...waiting, waiting[0]], authorized: true }), /stable source/);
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
