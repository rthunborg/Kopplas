import { RLS_PAGE_SIZE } from "@/server/read-models/pagination";

/** A fail-closed read limit, not a lifecycle-retention limit or a partial-history promise. */
export const MEMBERSHIP_HISTORY_PAGE_BUDGET = 200;
interface HistoryRow { readonly id: string; readonly event_type: string; readonly created_at: string }
type CompleteHistory = { readonly ok: true; readonly data: HistoryRow[] } | { readonly ok: false };
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const uuid = (value: unknown): value is string => typeof value === "string"
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

function instant(value: unknown): { base: number; micros: number } | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)(?:\.(\d{1,6}))?(Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]!) return null;
  const base = Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}${match[6]}`);
  return Number.isSafeInteger(base) ? { base, micros: Number((match[5] ?? "").padEnd(6, "0")) } : null;
}

/**
 * Pure collector; the detail reader retains membership admission and every RLS predicate.
 * Exact totals prove complete full boundary pages, avoiding an extra overflow request.
 * No partial history escapes an error, malformed response or observed paging drift.
 * Separate offset reads are not a transactional snapshot or a new access authority.
 */
export async function readMembershipHistory(
  readPage: (from: number, to: number) => PromiseLike<unknown>,
): Promise<CompleteHistory> {
  try {
    const data: HistoryRow[] = [], seen = new Set<string>();
    let total: number | undefined;
    let previous: { id: string; time: { base: number; micros: number } } | undefined;
    for (let page = 0; page < MEMBERSHIP_HISTORY_PAGE_BUDGET; page += 1) {
      const from = page * RLS_PAGE_SIZE;
      const response: unknown = await readPage(from, from + RLS_PAGE_SIZE - 1);
      if (!record(response) || response.error !== null || !Array.isArray(response.data)
        || typeof response.count !== "number" || !Number.isSafeInteger(response.count)
        || response.count < 0 || response.count > MEMBERSHIP_HISTORY_PAGE_BUDGET * RLS_PAGE_SIZE
        || (total !== undefined && response.count !== total)) return { ok: false };
      total = response.count;
      if (from > total || response.data.length !== Math.min(RLS_PAGE_SIZE, total - from)) return { ok: false };
      for (const row of response.data) {
        if (!record(row) || !uuid(row.id) || typeof row.event_type !== "string" || row.event_type.length === 0
          || typeof row.created_at !== "string") return { ok: false };
        const time = instant(row.created_at), id = row.id.toLowerCase();
        if (time === null || seen.has(id)) return { ok: false };
        if (previous) {
          const order = previous.time.base - time.base || previous.time.micros - time.micros;
          if (order < 0 || (order === 0 && previous.id <= id)) return { ok: false };
        }
        seen.add(id); previous = { id, time };
        // Keep only the existing safe history columns, even for an injected malformed superset.
        data.push({ id: row.id, event_type: row.event_type, created_at: row.created_at });
      }
      if (data.length === total) return { ok: true, data };
    }
    return { ok: false };
  } catch { return { ok: false }; }
}
