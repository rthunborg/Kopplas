import { chunkValues, RLS_PAGE_SIZE } from "./pagination";

export type OnboardingMembershipRead = {
  readonly data: unknown;
  readonly error: unknown;
  readonly count?: unknown;
};

/** Structural callbacks retain the caller's cookie client and resolved tenant. */
export type OnboardingMembershipReads = {
  readonly readMembershipPage: (tenantId: string, from: number, to: number) => PromiseLike<OnboardingMembershipRead>;
  readonly readRoleBatch: (tenantId: string, membershipIds: readonly string[]) => PromiseLike<OnboardingMembershipRead>;
};

export type AdditionalRoleBearingMember =
  | { readonly ok: true; readonly exists: boolean }
  | { readonly ok: false };

// A read-work budget, not a team-size rule: exhaustion hides the projection,
// never turns an incomplete scan into a negative answer. A positive may stop early.
export const ONBOARDING_MEMBERSHIP_PAGE_BUDGET = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = new Set(["active", "invited", "expired", "revoked", "disabled", "ended"]);

type Candidate = { readonly id: string; readonly expiresAt: number | null };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

// PostgREST timestamps include a full date/time and an explicit zone. Do not
// let Date.parse normalize an impossible calendar date into a future invitation.
function invitationExpiry(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.exec(value);
  if (!match) return Number.NaN;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]!) return Number.NaN;
  return Date.parse(value);
}

function exactRows(result: OnboardingMembershipRead): readonly unknown[] | null {
  if (!result || result.error !== null || !Array.isArray(result.data)
    || typeof result.count !== "number" || !Number.isSafeInteger(result.count) || result.count < 0) return null;
  return result.data;
}

/**
 * Existence only: no whole-tenant membership/role collection escapes this helper.
 * Ordered, exact-count pages prevent a capped prefix from becoming a negative.
 * All callbacks must retain tenant filtering; returned tenant/ID shapes are also
 * checked before any positive. Errors or detected traversal drift fail closed.
 */
export async function readAdditionalRoleBearingMember(
  reads: OnboardingMembershipReads,
  tenantId: string,
  currentMembershipId: string,
  now: () => number = Date.now,
): Promise<AdditionalRoleBearingMember> {
  try {
    if (!uuid(tenantId) || !uuid(currentMembershipId)) return { ok: false };
    const tenantKey = tenantId.toLowerCase();
    const currentKey = currentMembershipId.toLowerCase();
    let total: number | undefined;
    let previousId: string | undefined;
    for (let pageIndex = 0; pageIndex < ONBOARDING_MEMBERSHIP_PAGE_BUDGET; pageIndex += 1) {
      const from = pageIndex * RLS_PAGE_SIZE;
      const result = await reads.readMembershipPage(tenantId, from, from + RLS_PAGE_SIZE - 1);
      const rows = exactRows(result);
      if (rows === null || typeof result.count !== "number") return { ok: false };
      if (total !== undefined && result.count !== total) return { ok: false };
      total = result.count;
      if (from > total || rows.length !== Math.min(RLS_PAGE_SIZE, total - from)) return { ok: false };
      const observedAt = now();
      if (!Number.isFinite(observedAt)) return { ok: false };
      const candidates: Candidate[] = [];
      for (const row of rows) {
        if (!record(row) || !uuid(row.id) || !uuid(row.tenant_id)
          || row.tenant_id.toLowerCase() !== tenantKey || typeof row.status !== "string" || !STATUSES.has(row.status)
          || (row.invitation_expires_at !== null && typeof row.invitation_expires_at !== "string")) return { ok: false };
        const id = row.id.toLowerCase();
        if (previousId !== undefined && id <= previousId) return { ok: false };
        previousId = id;
        if (id === currentKey) continue;
        if (row.status === "active") candidates.push({ id, expiresAt: null });
        else if (row.status === "invited" && typeof row.invitation_expires_at === "string") {
          const expiresAt = invitationExpiry(row.invitation_expires_at);
          if (expiresAt > observedAt) candidates.push({ id, expiresAt });
        }
      }
      // chunkValues uses the shared <=50-ID gateway bound. Process one group at
      // a time and stop at the first valid witness, rather than loading all roles.
      const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
      for (const ids of chunkValues(candidates.map((candidate) => candidate.id))) {
        const assignments = await reads.readRoleBatch(tenantId, ids);
        const roleRows = exactRows(assignments);
        if (roleRows === null || roleRows.length !== assignments.count) return { ok: false };
        const requested = new Set(ids);
        const checkedIds: string[] = [];
        for (const row of roleRows) {
          if (!record(row) || !uuid(row.tenant_id) || row.tenant_id.toLowerCase() !== tenantKey
            || !uuid(row.membership_id) || !requested.has(row.membership_id.toLowerCase())) return { ok: false };
          checkedIds.push(row.membership_id.toLowerCase());
        }
        const checkedAt = now();
        if (!Number.isFinite(checkedAt)) return { ok: false };
        if (checkedIds.some((id) => {
          const candidate = byId.get(id);
          return candidate !== undefined && (candidate.expiresAt === null || candidate.expiresAt > checkedAt);
        })) return { ok: true, exists: true };
      }
      if (from + rows.length === total) return { ok: true, exists: false };
    }
    return { ok: false };
  } catch { return { ok: false }; }
}
