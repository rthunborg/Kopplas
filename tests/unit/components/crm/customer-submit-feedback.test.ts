import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source=readFileSync(new URL("../../../../src/components/crm/CustomerDialog.tsx",import.meta.url),"utf8");
const feedback=source.slice(source.indexOf("  const errorSummaryRef="),source.indexOf("  const mounted="));
const submission=source.slice(source.indexOf("  const formAction="),source.indexOf("  const dupNames="));

test("only the exact local offline reply requests one-use error presentation",() => {
  assert.match(submission,/const offlineError: CrmActionState=/);
  assert.match(submission,/offlineErrorRef\.current=offlineError;\s*setState\(offlineError\)/);
  assert.match(feedback,/if\(offlineErrorRef\.current!==state\) return;/);
  assert.match(feedback,/offlineErrorRef\.current=null;/);
  assert.doesNotMatch(feedback,/formError|startsWith|setState/);
});

test("confirmation and field-error boundaries consume the request without stealing focus",() => {
  const consumed=feedback.indexOf("offlineErrorRef.current=null;");
  const confirmation=feedback.indexOf("if(decision||refreshConsent");
  assert.ok(consumed>=0&&confirmation>consumed);
  assert.match(feedback,/Object\.values\(state\.fieldErrors\)\.some\(Boolean\)/);
  assert.match(feedback,/\[state,decision,refreshConsent\]/);
});

test("only an offscreen summary scrolls and focuses outside the regular tab order",() => {
  assert.match(feedback,/if\(bounds\.top>=0&&bounds\.bottom<=window\.innerHeight\) return;/);
  assert.match(feedback,/scrollIntoView\(\{block:"nearest",behavior:"instant"\}\)/);
  assert.match(feedback,/focus\(\{preventScroll:true\}\)/);
  assert.equal((source.match(/<FormErrorSummary\s/g)??[]).length,1);
  assert.match(source,/<div ref=\{errorSummaryRef\} tabIndex=\{-1\}>\s*<FormErrorSummary/);
  assert.match(submission,/invalidEmail\.focus\(\); return;/);
  assert.match(submission,/querySelector<HTMLElement>\('\[aria-invalid="true"\]'\)\?\.focus\(\)/);
});