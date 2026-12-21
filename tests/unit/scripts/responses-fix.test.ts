import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import "../../../scripts/pr-feedback/responses-fix.test.mjs";

test("Responses proposal workflow stays manual, main-bound and read-only", () => {
  const yaml = readFileSync(".github/workflows/responses-fix.yml", "utf8").replace(/\r\n/g, "\n");
  assert.match(yaml, /on:\n  workflow_dispatch:/);
  assert.match(yaml, /vars\.PR_FIX_ENABLED == 'false'/);
  assert.match(yaml, /vars\.RESPONSES_FIX_TARGET == format/);
  assert.doesNotMatch(yaml, /: write|write-all|pull_request_target|issue_comment:|schedule:|git push|codex-action|PR_FIX_APP/);
  assert.equal(yaml.match(/persist-credentials: false/g)?.length, 4);
  assert.equal(yaml.match(/ref: \$\{\{ github.sha \}\}/g)?.length, 4);
  assert.equal(yaml.match(/deployment: false/g)?.length, 2);
  assert.equal(yaml.match(/secrets\.RESPONSES_FIX_KEY/g)?.length, 1);
  assert.equal(yaml.match(/secrets\.MODEL_PERMIT/g)?.length, 1);
  assert.equal(yaml.match(/secrets\.RELEASE_PERMIT/g)?.length, 1);
  for (const line of yaml.split("\n").filter(l => l.includes("uses:"))) {
    assert.match(line, /@([a-f0-9]{40})$/);
  }
  const modelStep = yaml.slice(yaml.indexOf("      - id: result", yaml.indexOf("\n  model:")), yaml.indexOf("\n  validate:"));
  assert.match(modelStep, /responses-fix-entry\.mjs model/);
  assert.doesNotMatch(modelStep, /github\.token|GITHUB_TOKEN|GH_TOKEN/);
  assert.ok(yaml.indexOf("responses-fix-reservation") < yaml.indexOf("responses-fix-entry.mjs refresh"));
});
