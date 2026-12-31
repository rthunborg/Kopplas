import assert from "node:assert/strict";
import test from "node:test";
import {
  documentFilterIdentity,
  documentFilterParams,
  filterDocumentRows,
  parseDocumentFilters,
} from "@/features/documents/filters";

const composed = "\u00c5tg\u00e4rd";
const decomposed = "A\u030atga\u0308rd";
const row = { linkId: "authorized", displayName: `${composed}.pdf`, mimeType: "application/pdf" };

for (const [name, query] of [[composed, decomposed], [decomposed, composed]]) {
  test(`display-name substring search matches canonical Swedish equivalents (${name === composed ? "NFC" : "NFD"} row)`, () => {
    const source = { ...row, displayName: `${name}.pdf` };
    assert.deepEqual(filterDocumentRows([source], { q: query, mode: "active" }), [source]);
    assert.equal(source.displayName, `${name}.pdf`, "Search must not rewrite display metadata");
  });
}

test("canonical name comparison retains case, trim, substring and row identity semantics", () => {
  const source = Object.freeze({ ...row, displayName: `Protokoll ${decomposed}.pdf` });
  const rows = Object.freeze([source]);
  const matches = filterDocumentRows(rows, { q: `  ${composed.toUpperCase()}  `, mode: "active" });
  assert.equal(matches.length, 1);
  assert.equal(matches[0], source);
  assert.equal(rows[0], source);
  assert.equal(source.displayName, `Protokoll ${decomposed}.pdf`);
});

test("Swedish letters remain distinct and compatibility or accent folding is not introduced", () => {
  const rows = [
    { linkId: "a", displayName: "A.pdf" },
    { linkId: "ring", displayName: "\u00c5.pdf" },
    { linkId: "umlaut", displayName: "\u00c4.pdf" },
    { linkId: "o", displayName: "O.pdf" },
    { linkId: "o-umlaut", displayName: "\u00d6.pdf" },
    { linkId: "fullwidth", displayName: "\uff21.pdf" },
  ];
  const ids = (q: string) => filterDocumentRows(rows, { q, mode: "active" }).map(item => item.linkId);
  assert.deepEqual(ids("a"), ["a"]);
  assert.deepEqual(ids("a\u030a"), ["ring"]);
  assert.deepEqual(ids("a\u0308"), ["umlaut"]);
  assert.deepEqual(ids("o"), ["o"]);
  assert.deepEqual(ids("o\u0308"), ["o-umlaut"]);
});

test("canonical display names still treat punctuation literally and leave MIME matching unchanged", () => {
  const rows = [
    { ...row, linkId: "literal", displayName: `${decomposed} %_ [A].pdf` },
    { ...row, linkId: "decoy", displayName: `${composed} XX A.pdf`, mimeType: "image/png" },
    { ...row, linkId: "owner-only", displayName: "Other.png", mimeType: "image/png", ownerLabel: `${composed} %_ [A]` },
  ];
  assert.deepEqual(filterDocumentRows(rows, { q: `${composed} %_ [a]`, mode: "active" }).map(item => item.linkId), ["literal"]);
  assert.deepEqual(filterDocumentRows(rows, { q: " APPLICATION/PDF ", mode: "active" }).map(item => item.linkId), ["literal"]);
  // Synthetic non-ASCII MIME isolates the unchanged literal MIME branch, not an upload-valid MIME.
  assert.deepEqual(filterDocumentRows([{ mimeType: `application/x-${decomposed}` }], { q: composed, mode: "active" }), []);
});

test("canonical name search preserves the AND predicate and active versus archived modes", () => {
  const base = {
    ...row, displayName: `${decomposed}.pdf`, module: "crm", ownerType: "customer",
    ownerId: "owner", purpose: "crm_document", createdAt: "2026-03-29T01:00:00Z", lifecycleState: "linked",
  };
  const rows = [base,
    { ...base, linkId: "other-module", module: "jobs" },
    { ...base, linkId: "other-owner", ownerId: "different" },
    { ...base, linkId: "other-type", ownerType: "contact" },
    { ...base, linkId: "other-purpose", purpose: "job_evidence" },
    { ...base, linkId: "earlier", createdAt: "2026-03-28T22:59:59Z" },
    { ...base, linkId: "archived", lifecycleState: "archived", archived: true },
  ];
  const filters = {
    q: composed, module: "crm", ownerType: "customer", ownerId: "owner", purpose: "crm_document",
    from: "2026-03-29", to: "2026-03-29", mode: "active" as const,
  };
  assert.deepEqual(filterDocumentRows(rows, filters).map(item => item.linkId), ["authorized"]);
  assert.deepEqual(filterDocumentRows(rows, { ...filters, mode: "archived" }).map(item => item.linkId), ["archived"]);
});

test("parser, URL and cursor identity keep their exact prior query representation and limits", () => {
  const raw = ` ${decomposed} `;
  const parsed = parseDocumentFilters(new URLSearchParams({ q: raw, cursor: "opaque", mode: "active" }));
  assert.ok(parsed.ok);
  assert.equal(parsed.data.q, decomposed);
  assert.equal(documentFilterParams(parsed.data).get("q"), decomposed);
  assert.equal(documentFilterParams(parsed.data).get("cursor"), "opaque");
  assert.equal(documentFilterIdentity(parsed.data), JSON.stringify([decomposed.toLowerCase(), "", "", "", "", "", "", "active"]));
  assert.notEqual(documentFilterIdentity(parsed.data), documentFilterIdentity({ ...parsed.data, q: composed }));
  assert.equal(parseDocumentFilters(new URLSearchParams({ q: "x".repeat(1025) })).ok, false);
  assert.equal(parseDocumentFilters(new URLSearchParams("q=a&q=b")).ok, false);
});
