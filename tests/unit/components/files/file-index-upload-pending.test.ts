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
