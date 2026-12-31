import { RLS_PAGE_SIZE } from "@/server/read-models/pagination";

/** Fail closed above 100,000 visible links; never publish a prefix at this safety bound. */
export const ENTITY_FILE_PAGE_BUDGET = 200;

interface FileLinkRow {
  readonly id: string;
  readonly file_id: string;
  readonly is_locked: boolean | null;
  readonly created_at: string;
  readonly files: {
    readonly id: string;
    readonly display_name: string | null;
    readonly mime_type: string | null;
    readonly size_bytes: number | null;
    readonly lifecycle_state: string;
  } | null;
}

type CompleteLinks = { readonly ok: true; readonly data: FileLinkRow[] } | { readonly ok: false };
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const uuid = (value: unknown): value is string => typeof value === "string"
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const nullableString = (value: unknown) => value === null || typeof value === "string";

function instant(value: unknown): { seconds: number; micros: number } | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)(?:\.(\d{1,6}))?(Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]!) return null;
  const seconds = Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}${match[6]}`);
  return Number.isSafeInteger(seconds)
    ? { seconds, micros: Number((match[5] ?? "").padEnd(6, "0")) } : null;
}

function linkRow(value: unknown): value is FileLinkRow {
  if (!record(value) || !uuid(value.id) || !uuid(value.file_id)
    || !(value.is_locked === null || typeof value.is_locked === "boolean")
    || instant(value.created_at) === null) return false;
  if (value.files === null) return true; // Preserve the existing nullable-embed lifecycle drop.
  const file = value.files;
  return record(file) && uuid(file.id) && file.id.toLowerCase() === value.file_id.toLowerCase()
    && nullableString(file.display_name) && nullableString(file.mime_type)
    && (file.size_bytes === null || (typeof file.size_bytes === "number"
      && Number.isSafeInteger(file.size_bytes) && file.size_bytes >= 0))
    && typeof file.lifecycle_state === "string" && file.lifecycle_state.length > 0;
}

/**
 * Pure collector only. The caller owns the same request client, select and owner predicates.
 * Exact counts distinguish a complete boundary page from a truncated response: a full final
 * page succeeds without an extra probe. No fallback or partial rows escape a failed traversal.
 * Offset pages are not a transactional snapshot; observed count/order/duplicate drift refuses.
 */
export async function readEntityFilePages(
  readPage: (from: number, to: number) => PromiseLike<unknown>,
): Promise<CompleteLinks> {
  try {
    const data: FileLinkRow[] = [], seen = new Set<string>();
    let total: number | undefined;
    let previous: { id: string; time: { seconds: number; micros: number } } | undefined;
    for (let page = 0; page < ENTITY_FILE_PAGE_BUDGET; page += 1) {
      const from = page * RLS_PAGE_SIZE;
      const response: unknown = await readPage(from, from + RLS_PAGE_SIZE - 1);
      if (!record(response) || response.error !== null || !Array.isArray(response.data)
        || typeof response.count !== "number" || !Number.isSafeInteger(response.count)
        || response.count < 0 || response.count > ENTITY_FILE_PAGE_BUDGET * RLS_PAGE_SIZE
        || (total !== undefined && response.count !== total)) return { ok: false };
      total = response.count;
      if (from > total || response.data.length !== Math.min(RLS_PAGE_SIZE, total - from)) return { ok: false };
      for (const row of response.data) {
        if (!linkRow(row)) return { ok: false };
        const id = row.id.toLowerCase(), time = instant(row.created_at)!;
        if (seen.has(id)) return { ok: false };
        if (previous) {
          const order = previous.time.seconds - time.seconds || previous.time.micros - time.micros;
          if (order < 0 || (order === 0 && previous.id <= id)) return { ok: false };
        }
        seen.add(id); previous = { id, time }; data.push(row);
      }
      if (data.length === total) return { ok: true, data };
    }
    return { ok: false };
  } catch { return { ok: false }; }
}
