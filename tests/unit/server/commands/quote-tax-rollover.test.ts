import assert from "node:assert/strict";
import { test } from "node:test";

import { TAX_POLICY_REGISTRY, resolveTaxPolicy } from "@/lib/money";
import { parseTaxAnswerSnapshotV2 } from "@/lib/quote-snapshot";
import {
  buildFreshQuoteSnapshotFromCustomerVisibleSource as capture,
  snapshotToPayload,
} from "@/server/commands/quotes/snapshot-build";
import { december, january, rolloverSource } from "@/tests-support/quote-tax-rollover";

const oldId = "SE-TAX-2026-v1";
const newId = "SE-TAX-2027-v1";
const dec31 = "2026-12-31";
const jan1 = "2027-01-01";

test("ordinary quotes cross Stockholm midnight with a fresh review and an unchanged frozen predecessor", () => {
  const source = rolloverSource();
  const calculationId = source.header.id;
  const before = capture(source, { calculationId, capturedAt: december });
  const previous = before.snapshot.taxAnswerSnapshot;
  assert.ok(previous && Object.isFrozen(previous));
  assert.equal(before.quoteCaptureDate, dec31);
  assert.equal(before.snapshot.taxRuleVersion, oldId);
  assert.equal(previous.payableOre, 12_500);
  const bytes = JSON.stringify(snapshotToPayload(before.snapshot));

  assert.throws(() => capture(source, {
    calculationId, capturedAt: january, reviewedQuoteCaptureDate: before.quoteCaptureDate,
    reviewedSnapshotDigest: before.currentReviewDigest,
  }), { code: "VALIDATION_FAILED" });
  const after = capture(source, { calculationId, capturedAt: january });
  assert.equal(after.quoteCaptureDate, jan1);
  assert.notEqual(after.currentReviewDigest, before.currentReviewDigest);
  const answer = after.snapshot.taxAnswerSnapshot;
  assert.ok(answer);
  assert.equal(after.snapshot.taxRuleVersion, newId);
  assert.deepEqual(answer.taxRuleVersions, [newId]);
  assert.deepEqual(answer.vatPolicy, {
    id: newId, validFrom: jan1, validTo: "2028-01-01",
    resolvingFact: "QUOTE_CAPTURE_DATE", resolvingDate: jan1, values: previous.vatPolicy.values,
  });
  assert.equal(answer.vatOre, 2_500);
  assert.equal(answer.payableOre, 12_500);
  assert.equal(JSON.stringify(snapshotToPayload(before.snapshot)), bytes);
  assert.equal(parseTaxAnswerSnapshotV2(JSON.parse(bytes).taxAnswerSnapshot).ok, true);
});

for (const date of [dec31, jan1]) {
  for (const scheme of ["ROT", "GREEN"]) {
    test(`December quote resolves ${scheme} independently on ${date}`, () => {
      const rot = scheme === "ROT";
      const source = rolloverSource(rot ? date : null, rot ? null : date);
      const { snapshot } = capture(source, { calculationId: source.header.id, capturedAt: december });
      const answer = snapshot.taxAnswerSnapshot;
      assert.ok(answer);
      assert.equal(answer.vatPolicy.id, oldId);
      const selected = rot ? answer.rot : answer.green;
      assert.equal(selected.policy?.id, date === jan1 ? newId : oldId);
      assert.equal(selected.policy?.resolvingDate, date);
      assert.equal(selected.policy?.resolvingFact, rot ? "ROT_PAYMENT_DATE" : "GREEN_FINAL_PAYMENT_DATE");
      assert.deepEqual(answer.taxRuleVersions, date === jan1 ? [oldId, newId] : [oldId]);
      assert.equal(snapshot.taxRuleVersion, answer.taxRuleVersions.join("+"));
      assert.equal(selected.calculatedOre, rot ? 3_750 : 1_875);
      assert.equal(selected.claimOre, rot ? 3_700 : 1_800);
      assert.equal(answer.payableOre, rot ? 8_800 : 10_700);
      assert.deepEqual(selected.allocations, [
        { slot: "PERSON_1", ore: rot ? 2_000 : 1_000 },
        { slot: "PERSON_2", ore: rot ? 1_700 : 800 },
      ]);
      assert.equal(parseTaxAnswerSnapshotV2(answer).ok, true);
    });
  }
}

test("disjoint ROT and green work freeze each fact and exactly two ordered versions", () => {
  const source = rolloverSource(dec31, jan1);
  const { snapshot } = capture(source, { calculationId: source.header.id, capturedAt: december });
  const answer = snapshot.taxAnswerSnapshot;
  assert.ok(answer);
  assert.equal(answer.rot.policy?.id, oldId);
  assert.equal(answer.green.policy?.id, newId);
  assert.equal(answer.payableOre, 19_500);
  assert.equal(snapshot.taxRuleVersion, oldId + "+" + newId);
  assert.equal(parseTaxAnswerSnapshotV2(answer).ok, true);
  for (const ids of [[oldId], [newId, oldId], [oldId, newId, newId]]) {
    assert.equal(parseTaxAnswerSnapshotV2({ ...answer, taxRuleVersions: ids }).ok, false);
  }
});

test("2027 ends exclusively and no unsupported date falls back to 2026", () => {
  const resolve = (effectiveDate: string) => resolveTaxPolicy({ registry: TAX_POLICY_REGISTRY, effectiveDate });
  const last = resolve("2027-12-31");
  assert.ok(last.ok);
  assert.equal(last.value.id, newId);
  assert.ok(Object.isFrozen(last.value) && Object.isFrozen(last.value.green.rateBpByCategory));
  assert.deepEqual(resolve("2027-02-29"), { ok: false, code: "TAX_POLICY_INVALID_DATE" });
  assert.deepEqual(resolve("2028-01-01"), { ok: false, code: "TAX_POLICY_NO_MATCH" });
  for (const source of [rolloverSource("2028-01-01"), rolloverSource(null, "2028-01-01")]) {
    assert.throws(() => capture(source, { calculationId: source.header.id, capturedAt: january }),
      { code: "VALIDATION_FAILED" });
  }
});
