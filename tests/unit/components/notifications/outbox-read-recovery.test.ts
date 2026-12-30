import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import ts from "typescript";
const require = createRequire(import.meta.url), React = require("react"), runtime = require("react/jsx-runtime");
let code: string | null = null, pending = false, refreshes = 0, handler: (() => void) | undefined;
const items: unknown[] = [];
const scanStatus = { kind: "hidden" };
function load(relative: string): Record<string, unknown> {
    const compiled = { exports: {} as Record<string, unknown> };
    const output = ts.transpileModule(readFileSync(new URL("../../../../src/" + relative, import.meta.url), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const imports = (name: string): unknown => {
        if (name === "@/server/notifications/read-model")
            return { readPersonalNotifications: async () => ({ items, unavailable: false, scanStatus }) };
        if (name === "@/server/read-models/email-outbox")
            return { readEmailOutboxQueue: async () => ({ data: [], error: code ? { code } : null }) };
        if (name === "@/components/notifications/NotificationsCenter")
            return { NotificationsCenter: (props: Record<string, unknown>) => {
                    assert.equal(props.initialItems, items);
                    assert.equal(props.unavailable, false);
                    assert.equal(props.scanStatus, scanStatus);
                    return createElement("p", null, "Personal center");
                } };
        if (name === "@/components/notifications/EmailOutboxQueue")
            return load("components/notifications/EmailOutboxQueue.tsx");
        if (name === "@/components/notifications/EmailOutboxReadRetry")
            return load("components/notifications/EmailOutboxReadRetry.tsx");
        if (name === "@/components/ui/Button")
            return load("components/ui/Button.tsx");
        if (name === "@/components/ui/NavigationPendingHint")
            return load("components/ui/NavigationPendingHint.tsx");
        if (name === "./NavigationPendingHint.module.css")
            return { default: { slot: "slot", pending: "pending" } };
        if (name === "next/link")
            return { useLinkStatus: () => { throw new Error("Link status must not run in read retry proof"); } };
        if (name === "next/navigation")
            return { useRouter: () => ({ refresh: () => { refreshes++; } }) };
        if (name === "react" && relative.endsWith("EmailOutboxReadRetry.tsx"))
            return { ...React, useTransition: () => [pending, (callback: () => void) => callback()] };
        if (name === "react/jsx-runtime")
            return { ...runtime, jsx: (type: unknown, props: Record<string, unknown>, key: unknown) => {
                    if (relative === "components/notifications/EmailOutboxReadRetry.tsx" && typeof type === "function" && props.type === "button" && typeof props.onClick === "function")
                        handler = props.onClick as () => void;
                    return runtime.jsx(type, props, key);
                } };
        assert.ok(["react", "react/jsx-runtime"].includes(name));
        return require(name);
    };
    runInNewContext(output, { module: compiled, exports: compiled.exports, require: imports });
    return compiled.exports;
}
async function render() {
    handler = undefined;
    const Page = load("app/(app)/notifications/page.tsx").default as () => Promise<import("react").ReactNode>;
    return renderToStaticMarkup(await Page());
}
test("explicit unavailable is recoverable while center remains first and intact", async () => {
    code = "UNAVAILABLE";
    pending = false;
    refreshes = 0;
    const html = await render();
    assert.match(html, /E-postkön kunde inte läsas/);
    assert.match(html, /Hämta e-postkön igen/);
    assert.ok(html.indexOf("Personal center") < html.indexOf("E-postutkö"));
    assert.ok(handler);
    handler();
    handler();
    assert.equal(refreshes, 1);
    pending = true;
    try {
        const busy = await render();
        assert.match(busy, /aria-disabled="true"/);
        assert.match(busy, /Hämtar e-postkön/);
        assert.ok(handler);
        handler();
        assert.equal(refreshes, 1);
        assert.doesNotMatch(busy, /<button[^>]* disabled=/);
    }
    finally {
        pending = false;
    }
});
test("forbidden and unknown errors expose no admin queue state or recovery; successful empty queue remains", async () => {
    for (const value of ["FORBIDDEN", "UNKNOWN"]) {
        code = value;
        const html = await render();
        assert.match(html, /Personal center/);
        assert.doesNotMatch(html, /E-postutkö|e-postkön|Inga e-postmeddelanden/);
        assert.equal(handler, undefined);
    }
    code = null;
    const html = await render();
    assert.match(html, /Inga e-postmeddelanden i kön/);
    assert.doesNotMatch(html, /Hämta e-postkön igen|kunde inte läsas/);
});
