import { RLS_PAGE_SIZE } from "../../server/read-models/pagination";

export type JobListPageResponse = {
  readonly data: unknown;
  readonly error: unknown;
  readonly count?: unknown;
};

/** List-only adapter shape. The existing detail-facing JobReadClient stays unchanged. */
export type JobListPageQuery = {
  eq(column: string, value: string): JobListPageQuery;
  is(column: string, value: null): JobListPageQuery;
  order(column: string, options: { ascending: boolean }): JobListPageQuery;
  range(from: number, to: number): PromiseLike<JobListPageResponse>;
};
export type JobListPageClient = {
  from(table: string): { select(columns: string, options: { count: "exact" }): JobListPageQuery };
};

export const JOB_LIST_PAGE_BUDGET = 200;
export type CompleteJobList =
  | { readonly ok: true; readonly data: readonly Record<string, unknown>[] }
  | { readonly ok: false };

type Stamp = { readonly baseMs: number; readonly micros: number };

/** Compare actual instants without collapsing PostgreSQL microseconds into milliseconds. */
function stamp(value: unknown): Stamp | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)(?:\.(\d{1,6}))?(Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]!) return null;
  const baseMs = Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}${match[6]}`);
  if (!Number.isSafeInteger(baseMs)) return null;
  return { baseMs, micros: Number((match[5] ?? "").padEnd(6, "0")) };
}

/**
 * Complete the thin RLS-scoped index before any display filter. Exact counts and
 * stable updated_at DESC/id ASC ordering reject capped, repeated or observably
 * drifting pages. The finite work budget is never a successful partial result.
 * This is not a transactional snapshot across requests.
 */
export async function readAllJobListPages(
  readPage: (from: number, to: number) => PromiseLike<JobListPageResponse>,
): Promise<CompleteJobList> {
  try {
    const data: Record<string, unknown>[] = [];
    const seen = new Set<string>();
    let total: number | undefined;
    let previous: { readonly id: string; readonly updated: Stamp } | undefined;
    for (let page = 0; page < JOB_LIST_PAGE_BUDGET; page += 1) {
      const from = page * RLS_PAGE_SIZE;
      const result = await readPage(from, from + RLS_PAGE_SIZE - 1);
      if (!result || result.error !== null || !Array.isArray(result.data)
        || typeof result.count !== "number" || !Number.isSafeInteger(result.count) || result.count < 0
        || result.count > JOB_LIST_PAGE_BUDGET * RLS_PAGE_SIZE
        || (total !== undefined && result.count !== total)) return { ok: false };
      total = result.count;
      if (from > total || result.data.length !== Math.min(RLS_PAGE_SIZE, total - from)) return { ok: false };
      for (const raw of result.data) {
        if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ok: false };
        const row = raw as Record<string, unknown>;
        if (typeof row.id !== "string" || row.id.length === 0 || row.id.length > 128) return { ok: false };
        const id = row.id.toLowerCase(), updated = stamp(row.updated_at);
        if (updated === null || seen.has(id)) return { ok: false };
        if (previous !== undefined) {
          const time = previous.updated.baseMs - updated.baseMs || previous.updated.micros - updated.micros;
          if (time < 0 || (time === 0 && previous.id >= id)) return { ok: false };
        }
        seen.add(id); previous = { id, updated }; data.push(row);
      }
      if (data.length === total) return { ok: true, data };
    }
    return { ok: false };
  } catch { return { ok: false }; }
}
