import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as ts from "typescript";
import * as validation from "@/server/commands/files/validation";
import * as fileIndex from "@/features/files/file-index";
import { readEntityFilePages, ENTITY_FILE_PAGE_BUDGET } from "@/features/files/entity-file-pages";
import { RLS_PAGE_SIZE } from "@/server/read-models/pagination";
import type { EntityFilesReadResult } from "@/features/files/read";

const OWNER = "10000000-0000-0000-0000-000000000001";
const SELECT = "id, file_id, is_locked, created_at, files!inner(id, display_name, mime_type, size_bytes, lifecycle_state)";
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
function link(n: number, patch: Record<string, unknown> = {}) {
  return {
    id: id(n), file_id: id(n), is_locked: false, created_at: "2026-12-31T12:00:00.123456+00:00",
    files: { id: id(n), display_name: `Synthetic ${n}.pdf`, mime_type: "application/pdf", size_bytes: 12, lifecycle_state: "linked" },
    ...patch,
  };
}
const links = (count: number) => Array.from({ length: count }, (_, i) => link(count - i));
type Reply = { data: unknown; error: unknown; count: unknown };
type Change = (reply: Reply, from: number) => Reply | Promise<Reply>;

/** Synthetic read boundary only. The thenable preserves the baseline's legitimate one-shot form. */
function fixture(rows: unknown[], change?: Change) {
  const queries: Query[] = [];
  const ranges: [number, number][] = [];
  class Query {
    columns = "";
    options: unknown;
    filters: [string, unknown][] = [];
    orders: [string, { ascending: boolean }][] = [];
    select(columns: string, options?: unknown): this {
      this.columns = columns; this.options = options; return this;
    }
    eq(column: string, value: unknown): this { this.filters.push([column, value]); return this; }
    is(column: string, value: null): this { this.filters.push([column, value]); return this; }
    order(column: string, options: { ascending: boolean }): this {
      this.orders.push([column, options]); return this;
    }
    range(from: number, to: number): Promise<Reply> {
      ranges.push([from, to]);
      const reply = { data: rows.slice(from, to + 1), error: null, count: rows.length };
      return Promise.resolve(change ? change(reply, from) : reply);
    }
    then(resolve: (reply: Reply) => unknown, reject?: (reason: unknown) => unknown) {
      const reply = { data: rows.slice(0, 1000), error: null, count: rows.length };
      return Promise.resolve(change ? change(reply, 0) : reply).then(resolve, reject);
    }
  }
  const client = {
    from(table: string) {
      assert.equal(table, "file_links");
      const query = new Query(); queries.push(query); return query;
    },
  };
  return { client, queries, ranges };
}

type Reader = (opts: { ownerType: "job" | "quote_version"; ownerId: string }) => Promise<EntityFilesReadResult>;
function actualReader(createClient: () => unknown) {
  const source = readFileSync(new URL("../../../../src/features/files/read.ts", import.meta.url), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const compiled: { exports: { readEntityFiles?: Reader } } = { exports: {} };
  let factoryCalls = 0;
  vm.runInNewContext(output, {
    module: compiled, exports: compiled.exports,
    require(name: string) {
      if (name === "@/server/db/supabase-server-client") return {
        createSupabaseServerClient: async () => { factoryCalls += 1; return createClient(); },
      };
      if (name === "./entity-file-pages") return { readEntityFilePages };
      if (name === "@/server/commands/files/validation") return validation;
      if (name === "./file-index") return fileIndex;
      throw new Error("Unapproved entity-read test import");
    },
  }, { timeout: 1000 });
  const read = compiled.exports.readEntityFiles;
  assert.ok(read);
  return { read, factoryCalls: () => factoryCalls };
}
const read = (reader: ReturnType<typeof actualReader>, ownerType: "job" | "quote_version" = "job") =>
  reader.read({ ownerType, ownerId: OWNER });
const collect = (rows: unknown[], change?: Change) => readEntityFilePages(async (from, to) => {
  const reply = { data: rows.slice(from, to + 1), error: null, count: rows.length };
  return change ? change(reply, from) : reply;
});

// Real readEntityFiles, not a second implementation of its lifecycle/lock/public projection.
test("[P0] 8.2-4.1 older active locked link survives 1000 lifecycle-hidden rows", async () => {
  const rows = links(1001).map((row, i) => ({
    ...row, files: { ...row.files, lifecycle_state: i < 1000 ? (i % 2 ? "deleted" : "archived") : "locked" },
    object_path: "PRIVATE_SYNTHETIC_PATH", bucket_id: "PRIVATE_SYNTHETIC_BUCKET",
  }));
  const f = fixture(rows), reader = actualReader(() => f.client);

  const result = await read(reader, "quote_version");

  assert.equal(result.error, null);
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0]?.linkId, id(1));
  assert.equal(result.files[0]?.isLocked, true);
  assert.equal(result.files[0]?.displayName, "Synthetic 1.pdf");
  assert.equal(reader.factoryCalls(), 1);
  assert.deepEqual(f.ranges, [[0, 499], [500, 999], [1000, 1499]]);
  for (const query of f.queries) {
    assert.equal(query.columns, SELECT);
    assert.deepEqual(JSON.parse(JSON.stringify(query.options)), { count: "exact" });
    assert.deepEqual(query.filters, [["owner_type", "quote_version"], ["owner_id", OWNER], ["archived_at", null]]);
    assert.deepEqual(JSON.parse(JSON.stringify(query.orders)), [["created_at", { ascending: false }], ["id", { ascending: false }]]);
  }
  assert.deepEqual(Object.keys(result.files[0]!).sort(), [
    "createdAt", "displayName", "fileId", "isLocked", "lifecycleState", "linkId", "mimeType", "sizeBytes",
  ]);
  assert.equal(JSON.stringify(result).includes("PRIVATE_SYNTHETIC"), false);
});

test("[P0] empty, exact500, exact1000 and short pages finish without an extra boundary read", async () => {
  for (const count of [0, 500, 1000, 501]) {
    const f = fixture(links(count)), reader = actualReader(() => f.client);
    const result = await read(reader);
    assert.equal(result.error, null);
    assert.equal(result.files.length, count);
    assert.equal(f.ranges.length, Math.max(1, Math.ceil(count / RLS_PAGE_SIZE)));
  }
});

test("[P0] same timestamp uses descending unique link ID across page boundaries", async () => {
  const good = links(501);
  assert.equal((await collect(good)).ok, true);
  const reversed = [...good];
  [reversed[499], reversed[500]] = [reversed[500]!, reversed[499]!];
  assert.deepEqual(await collect(reversed), { ok: false });
  const duplicate = [...good]; duplicate[500] = duplicate[499]!;
  assert.deepEqual(await collect(duplicate), { ok: false });
});

test("[P0] timestamp comparison retains microseconds and normalizes offset instants", async () => {
  const newer = link(1, { created_at: "2026-12-31T13:00:00.000002+01:00" });
  const older = link(2, { created_at: "2026-12-31T12:00:00.000001Z" });
  assert.equal((await collect([newer, older])).ok, true);
  assert.deepEqual(await collect([older, newer]), { ok: false });
});

test("[P0] later query failure discards the entire prefix and hides raw detail", async () => {
  const f = fixture(links(501), (reply, from) => from === 0 ? reply : {
    ...reply, error: { message: "PRIVATE_SYNTHETIC_DATABASE_ERROR" },
  });
  const reader = actualReader(() => f.client);
  const result = await read(reader);
  assert.equal(result.files.length, 0);
  assert.equal(result.error, "Filerna kunde inte läsas in just nu. Försök igen om en stund.");
  assert.equal(JSON.stringify(result).includes("PRIVATE_SYNTHETIC"), false);
  assert.equal(f.ranges.length, 2);
});

test("[P0] later malformed data, short pages and changed exact counts refuse all rows", async () => {
  const cases: Change[] = [
    (reply, from) => from === 0 ? reply : { ...reply, data: null },
    (reply, from) => from === 0 ? reply : { ...reply, data: [] },
    (reply, from) => from === 0 ? reply : { ...reply, count: 502 },
    (reply, from) => from === 0 ? reply : Promise.reject(new Error("PRIVATE_SYNTHETIC_REJECTION")),
  ];
  for (const change of cases) assert.deepEqual(await collect(links(501), change), { ok: false });
});

test("[P0] missing, invalid or capped metadata is not evidence of an empty or complete read", async () => {
  const replies: Reply[] = [
    { data: [], error: null, count: undefined },
    { data: [], error: null, count: -1 },
    { data: [], error: null, count: 0.5 },
    { data: null, error: null, count: 0 },
    { data: [], error: undefined, count: 0 },
    { data: [], error: null, count: 1 },
    { data: [link(1)], error: null, count: 2 },
  ];
  for (const reply of replies) assert.deepEqual(await collect([], () => reply), { ok: false });
});

test("[P0] malformed selected link or file fields cannot publish a prefix", async () => {
  const base = link(1);
  const malformed: unknown[] = [
    null, [], { ...base, id: "bad" }, { ...base, is_locked: "true" },
    { ...base, created_at: "2026-02-30T12:00:00Z" },
    { ...base, files: [] }, { ...base, files: { ...base.files, id: id(2) } },
    { ...base, files: { ...base.files, display_name: {} } },
    { ...base, files: { ...base.files, lifecycle_state: null } },
    { ...base, files: { ...base.files, size_bytes: -1 } },
  ];
  for (const row of malformed) assert.deepEqual(await collect([row]), { ok: false });
});

test("[P0] nullable file metadata and link/file lock alternatives keep the original projection", async () => {
  const rows = [
    link(4, { is_locked: true }),
    link(3, { is_locked: null, files: { ...link(3).files, display_name: null, mime_type: null, size_bytes: null } }),
    link(2, { files: null }),
    link(1, { files: { ...link(1).files, lifecycle_state: "archived" } }),
  ];
  const f = fixture(rows), result = await read(actualReader(() => f.client));
  assert.equal(result.error, null);
  assert.equal(result.files.length, 2);
  assert.equal(result.files[0]?.isLocked, true);
  assert.equal(result.files[1]?.displayName, "Bifogad fil");
  assert.equal(result.files[1]?.isLocked, false);
  assert.equal(result.files[1]?.mimeType, null);
  assert.equal(result.files[1]?.sizeBytes, null);
});

test("[P0] a complete safety-boundary page succeeds; known overflow refuses without a prefix", async () => {
  const rows = links(ENTITY_FILE_PAGE_BUDGET * RLS_PAGE_SIZE);
  let calls = 0;
  const complete = await readEntityFilePages(async (from, to) => {
    calls += 1;
    return { data: rows.slice(from, to + 1), error: null, count: rows.length };
  });
  assert.equal(complete.ok, true);
  if (complete.ok) assert.equal(complete.data.length, rows.length);
  assert.equal(calls, ENTITY_FILE_PAGE_BUDGET);
  calls = 0;
  const overflow = await readEntityFilePages(async () => {
    calls += 1;
    return { data: rows.slice(0, RLS_PAGE_SIZE), error: null, count: rows.length + 1 };
  });
  assert.deepEqual(overflow, { ok: false });
  assert.equal(calls, 1);
});

test("[P0] client construction rejection and separate reads preserve the generic empty/error distinction", async () => {
  const failed = actualReader(() => { throw new Error("PRIVATE_SYNTHETIC_CLIENT_ERROR"); });
  assert.equal((await read(failed)).files.length, 0);
  assert.equal((await read(failed)).error, "Filerna kunde inte läsas in just nu. Försök igen om en stund.");
  const f = fixture([]), success = await read(actualReader(() => f.client));
  assert.equal(success.error, null);
  assert.equal(success.files.length, 0);
});
