import { RLS_PAGE_SIZE } from "./pagination";

export const PERSONAL_JOB_PAGE_BUDGET = 200;
export type PersonalJobRpcClient = {
  rpc(name: string, args?: Record<string, unknown>, options?: { count: "exact" }): unknown;
};
type Response = { readonly data?: unknown; readonly error?: unknown; readonly count?: unknown };
type Ranged = { range(from: number, to: number): PromiseLike<Response> };
export type PersonalJobRead = { readonly ok: true; readonly data: Record<string, unknown>[] } | { readonly ok: false };
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
 * The default request path MUST be ranged. Only an explicitly injected historical
 * non-range adapter may retain the prior response contract. That branch makes no
 * independent completeness claim: CRM's existing countedClient checks exact count
 * before stripping it. An arbitrary Promise is not evidence of scope/completeness.
 * Range-capable injected SDK clients always take the strict branch; no error or
 * malformed later page ever switches to the compatibility branch.
 */
export async function readPersonalJobPages(client: PersonalJobRpcClient, tenantId: string, injected: boolean): Promise<PersonalJobRead> {
  try {
    const args = { p_tenant_id: tenantId, p_personal: true, p_job_id: null };
    const first = client.rpc("read_job_cards", args, { count: "exact" });
    const hasRange = record(first) && "range" in first;
    if (!hasRange) {
      if (!injected) return { ok: false };
      const legacy: unknown = await first;
      if (!record(legacy) || legacy.error || !Array.isArray(legacy.data) || !legacy.data.every(record)) return { ok: false };
      return { ok: true, data: legacy.data };
    }
    if (!record(first) || typeof first.range !== "function") return { ok: false };
    const data: Record<string, unknown>[] = [], seen = new Set<string>();
    let total: number | undefined, previous: { id: string; updated: { base: number; micros: number } } | undefined;
    for (let page = 0; page < PERSONAL_JOB_PAGE_BUDGET; page += 1) {
      const query = page === 0 ? first : client.rpc("read_job_cards", args, { count: "exact" });
      if (!record(query) || typeof query.range !== "function") return { ok: false };
      const from = page * RLS_PAGE_SIZE;
      // SETOF jsonb is already ordered by SQL updated_at DESC,id. Do not invent
      // top-level RPC columns or change the function/relationship predicates.
      const response: unknown = await (query as unknown as Ranged).range(from, from + RLS_PAGE_SIZE - 1);
      if (!record(response) || response.error !== null || !Array.isArray(response.data)
        || typeof response.count !== "number" || !Number.isSafeInteger(response.count) || response.count < 0
        || response.count > PERSONAL_JOB_PAGE_BUDGET * RLS_PAGE_SIZE
        || (total !== undefined && response.count !== total)) return { ok: false };
      total = response.count;
      if (from > total || response.data.length !== Math.min(RLS_PAGE_SIZE, total - from)) return { ok: false };
      for (const row of response.data) {
        if (!record(row) || typeof row.id !== "string" || !UUID.test(row.id)) return { ok: false };
        const id = row.id.toLowerCase(), updated = instant(row.updatedAt);
        if (updated === null || seen.has(id)) return { ok: false };
        if (previous) {
          const time = previous.updated.base - updated.base || previous.updated.micros - updated.micros;
          if (time < 0 || (time === 0 && previous.id >= id)) return { ok: false };
        }
        seen.add(id); previous = { id, updated }; data.push(row);
      }
      if (data.length === total) return { ok: true, data };
    }
    return { ok: false };
  } catch { return { ok: false }; }
}
