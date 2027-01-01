import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Script } from "node:vm";
import { test } from "node:test";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import type { CrmActionState } from "@/features/crm/action-state";

type Kind = "contact" | "facility";
type Phase = "initial" | "pending" | "error";

function compile(source: string, filename: string, imports: Record<string, unknown>) {
  const moduleObject = { exports: {} as Record<string, unknown> };
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }, fileName: filename }).outputText;
  new Script(output, { filename }).runInNewContext({ module: moduleObject, exports: moduleObject.exports,
    require(name: string) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected form import: ${name}`);
      return imports[name];
    },
  });
  return moduleObject.exports;
}
function source(relativePath: string) { return readFileSync(resolve(process.cwd(), relativePath), "utf8"); }
const shared = { react: React, "react/jsx-runtime": jsxRuntime };
const initial = compile(source("src/features/crm/action-state.ts"), "action-state.ts", {}).CRM_ACTION_INITIAL as CrmActionState;
const fields = compile(source("src/components/crm/FormField.tsx"), "FormField.tsx", shared);

// Reuse the real stateless footer without importing unrelated CustomerDialog actions.
const customerSource = source("src/components/crm/CustomerDialog.tsx");
const customerAst = ts.createSourceFile("CustomerDialog.tsx", customerSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const footer = customerAst.statements.filter(node => ts.isFunctionDeclaration(node) && node.name?.text === "DialogActions");
assert.equal(footer.length, 1);
const actions = compile(footer[0].getText(customerAst), "DialogActions.tsx", { "react/jsx-runtime": jsxRuntime });

function render(kind: Kind, mode: "create" | "edit", phase: Phase) {
  let dispatches = 0;
  const refuse = () => { dispatches++; throw new Error("REAL_ACTION_REFUSED"); };
  const failed: CrmActionState = {
    ...initial, status: "error", code: "VALIDATION_FAILED", formError: "Kontrollera uppgifterna.",
    fieldErrors: { name: "Kontrollera namnet." },
    values: { name: "Submitted synthetic name", role_label: "Submitted role", email: "fixture@example.test",
      phone: "synthetic-phone", facility_id: "synthetic-facility", is_primary: "false",
      address_line1: "Submitted address", postal_code: "111 11", city: "Synthetic city" },
  };
  const state = phase === "error" ? failed : initial;
  const component = kind === "contact" ? "ContactDialog" : "FacilityDialog";
  const exports = compile(source(`src/components/crm/${component}.tsx`), `${component}.tsx`, {
    ...shared,
    react: { ...React, useActionState: () => [state, refuse, phase === "pending"] },
    "./Dialog": { Dialog: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children) },
    "./CustomerDialog": actions,
    "./FormField": fields,
    "@/features/crm/action-state": { CRM_ACTION_INITIAL: initial },
    "@/features/crm/actions": {
      createContactAction: refuse, updateContactAction: refuse, createFacilityAction: refuse, updateFacilityAction: refuse,
    },
  });
  const Component = exports[component] as React.ComponentType<Record<string, unknown>>;
  const defaults = mode === "edit" ? kind === "contact" ? {
    id: "synthetic-record", name: "Original contact", role_label: "Original role", facility_id: "synthetic-facility",
    email: "original@example.test", phone: "original-phone", is_primary: true,
  } : {
    id: "synthetic-record", name: "Original facility", address_line1: "Original address",
    address_line2: null, postal_code: "111 11", city: "Original city",
  } : undefined;
  const html = renderToStaticMarkup(React.createElement(Component, {
    open: true, mode, customerId: "synthetic-customer", onClose: refuse, defaults,
    ...(kind === "contact" ? { facilities: [{ id: "synthetic-facility", name: "Synthetic facility" }] } : {}),
  }));
  assert.equal(dispatches, 0, "Rendering must not dispatch, dismiss or call a real action");
  return html;
}

function attribute(tag: string, name: string) {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
}
function inputTags(html: string) { return html.match(/<input\b[^>]*>/g) ?? []; }
function namedInput(html: string, name: string) {
  const matches = inputTags(html).filter(tag => attribute(tag, "name") === name);
  assert.equal(matches.length, 1, `Expected one ${name} input`);
  return matches[0];
}

for (const kind of ["contact", "facility"] as const) {
  for (const mode of ["create", "edit"] as const) {
    test(`3.2/35.6 ${kind} ${mode}: visible fields lock only during pending and error output rearms`, () => {
      for (const phase of ["initial", "pending", "error"] as const) {
        const html = render(kind, mode, phase);
        const fieldsets = [...html.matchAll(/<fieldset\b([^>]*)>([\s\S]*?)<\/fieldset>/g)];
        assert.equal(fieldsets.length, 2);
        for (const fieldset of fieldsets) {
          assert.equal(/\bdisabled(?:=|\s|$)/.test(fieldset[1]), phase === "pending",
            "Native inherited fieldset disabling covers editable descendants after dispatch");
        }
        const visible = fieldsets.flatMap(fieldset => [
          ...inputTags(fieldset[2]).filter(tag => attribute(tag, "type") !== "hidden"),
          ...(fieldset[2].match(/<select\b[^>]*>/g) ?? []),
        ]);
        assert.equal(visible.length, kind === "contact" ? 6 : 4);
        assert.equal(/<form\b[^>]*aria-busy="true"/.test(html), phase === "pending");

        const footerButtons = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/g)];
        assert.equal(footerButtons.length, 2);
        assert.ok(footerButtons.some(button => button[2] === (phase === "pending" ? "Sparar…" : "Spara")));
        assert.ok(footerButtons.every(button => /\bdisabled(?:=|\s|$)/.test(button[1]) === (phase === "pending")));

        // Identity inputs remain before/outside the editable fieldsets and retain their shape.
        const beforeFields = html.slice(0, html.indexOf("<fieldset"));
        const customer = namedInput(beforeFields, "customer_id");
        assert.equal(attribute(customer, "type"), "hidden");
        assert.equal(attribute(customer, "value"), "synthetic-customer");
        assert.ok(!customer.includes("disabled"));
        if (mode === "edit") assert.equal(attribute(namedInput(beforeFields, "id"), "value"), "synthetic-record");
        else assert.ok(!inputTags(html).some(tag => attribute(tag, "name") === "id"));

        if (kind === "contact") {
          const primary = inputTags(html).filter(tag => attribute(tag, "name") === "is_primary");
          assert.equal(primary.length, 2);
          assert.equal(attribute(primary[0], "type"), "checkbox");
          assert.equal(attribute(primary[1], "type"), "hidden");
          assert.equal(attribute(primary[1], "value"), "false");
          assert.equal(primary[0].includes("checked="), phase !== "error" && mode === "edit");
          const select = /<select\b[^>]*name="facility_id"[^>]*>([\s\S]*?)<\/select>/.exec(html);
          assert.ok(select);
          if (phase === "error" || mode === "edit") {
            const option = (select[1].match(/<option\b[^>]*>/g) ?? []).find(tag => attribute(tag, "value") === "synthetic-facility");
            assert.ok(option?.includes("selected="));
          }
        }
        if (phase === "error") {
          const name = namedInput(html, "name");
          assert.equal(attribute(name, "value"), "Submitted synthetic name");
          assert.equal(attribute(name, "aria-invalid"), "true");
          assert.ok(attribute(name, "aria-describedby"));
          assert.ok(html.includes("Kontrollera namnet.") && html.includes("Kontrollera uppgifterna."));
          if (kind === "facility") assert.equal(attribute(namedInput(html, "address_line1"), "value"), "Submitted address");
        }
      }
    });
  }
}
