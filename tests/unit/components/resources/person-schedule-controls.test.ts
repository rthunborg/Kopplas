import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = new URL("../../../../", import.meta.url);
function load(relative: string): Record<string, unknown> {
  const filename = fileURLToPath(new URL(relative, root));
  const code = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled = { exports: {} as Record<string, unknown> };
  const localRequire = (specifier: string) => {
    if (specifier === "@/features/resources/actions") return {
      saveResourceProfileAction: () => { throw new Error("Presentation tests must never execute server actions"); },
    };
    if (specifier === "@/components/ui/Button") return load("src/components/ui/Button.tsx");
    if (specifier === "react" || specifier === "react/jsx-runtime") return require(specifier);
    throw new Error(`Unexpected dependency: ${specifier}`);
  };
  new Function("require", "module", "exports", code)(localRequire, compiled, compiled.exports);
  return compiled.exports;
}
const { PersonSchedulePanel } = load("src/components/resources/PersonSchedulePanel.tsx") as {
  PersonSchedulePanel: React.ComponentType<Record<string, unknown>>;
};
const shifts = [{ weekday: 1, start: "07:30:12", end: "16:15:34", breaks: [{ start: "12:00:19", end: "12:30:21" }] }];
function render(inactive = false) {
  return renderToStaticMarkup(React.createElement(PersonSchedulePanel, {
    membershipId: "synthetic-member", inactive, defaultSchedule: shifts,
    profile: { defaultWorkRoleId: "synthetic-role", employmentPercentage: 80, shifts,
      exceptions: [{ kind: "training", date: "2026-07-14", start: "09:00:15", end: "11:30:45" }],
      calendarDays: [{ date: "2026-07-15", variant: "reduced_capacity", reductionPercent: 25 }] },
    workRoles: [{ id: "synthetic-role", name: "Installation och service" }], resourceSaveFailureOnce: true,
  }));
}
function decode(value: string) {
  return value.replaceAll("&quot;", '\"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
}

test("the real form retains seven named weekday groups, four controls each and precise hidden schedule", () => {
  const html = render();
  const days = ["Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag", "Söndag"];
  assert.equal((html.match(/<form\b/g) ?? []).length, 1);
  assert.equal((html.match(/<fieldset\b/g) ?? []).length, 7);
  days.forEach((day, offset) => {
    const group = [...html.matchAll(/<fieldset\b[^>]*>(.*?)<\/fieldset>/g)][offset][1];
    assert.match(group, new RegExp(`<legend[^>]*>${day}</legend>`));
    ["start", "slut", "rast start", "rast slut"].forEach((label) => assert.ok(group.includes(`${day} ${label}</span>`)));
    ["Start", "End", "BreakStart", "BreakEnd"].forEach((suffix) => assert.ok(group.includes(`name="weekday${offset + 1}${suffix}"`)));
    assert.equal((group.match(/type="time"/g) ?? []).length, 4);
  });
  const payload = html.match(/name="existingSchedule" value="([^"]*)"/);
  assert.ok(payload);
  assert.deepEqual(JSON.parse(decode(payload[1])), shifts);
  assert.match(html, /name="weekday1Start"[^>]*value="07:30"/);
  assert.match(html, /name="weekday1End"[^>]*value="16:15"/);
});

test("role, exception, capacity and save controls preserve their ordinary form payload and boundaries", () => {
  const html = render();
  assert.match(html, /name="membershipId" value="synthetic-member"/);
  assert.match(html, /name="resourceSaveFailureOnce" value="true"/);
  assert.match(html, /<option value="synthetic-role" selected="">Installation och service<\/option>/);
  for (const value of ["absence", "sick_leave", "leave", "training", "blocked_time"]) assert.ok(html.includes(`value="${value}"`));
  // React may serialize type and constraints ahead of the field name.
  const inputs = [...html.matchAll(/<input\b[^>]+>/g)].map(([tag]) => tag);
  function checkInput(name: string, value: string, type: string, bounded = false) {
    const matches = inputs.filter((tag) => tag.includes(' name="' + name + '"'));
    assert.equal(matches.length, 1, name);
    assert.ok(matches[0].includes(' type="' + type + '"'));
    assert.ok(matches[0].includes(' value="' + value + '"'));
    if (bounded) {
      assert.ok(matches[0].includes(' min="1"'));
      assert.ok(matches[0].includes(' max="100"'));
    }
  }
  checkInput("employmentPercentage", "80", "number", true);
  checkInput("personExceptionDate", "2026-07-14", "date");
  checkInput("calendarReduction", "25", "number", true);
  const submit = html.match(/<button\b[^>]*data-testid="resource-save"[^>]*>Spara<\/button>/);
  assert.ok(submit);
  assert.ok(submit[0].includes('type="submit"'));
  assert.ok(submit[0].includes('name="resourceFailureAttempt"'));
  assert.ok(submit[0].includes('value="initial"'));
  assert.doesNotMatch(submit[0], /\sdisabled(?:=|\s|>)/);
  assert.match(render(true), /data-testid="resource-profile-status"[^>]*>Inaktiverad<\/p>/);
});
