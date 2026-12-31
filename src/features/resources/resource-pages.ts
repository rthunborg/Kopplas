import { RLS_PAGE_SIZE } from "../../server/read-models/pagination";
import { buildScheduleReadShifts } from "./schedule-read";
import { isStoredTime, minutesForTime } from "./work-hours";

type Shift = { readonly weekday: number; readonly start: string; readonly end: string; readonly breaks: readonly { readonly start: string; readonly end: string }[] };
type Exception = { readonly kind: string; readonly date: string; readonly start: string | null; readonly end: string | null };
export type ResourceProfileRead = { readonly id: string; readonly defaultWorkRoleId: string | null; readonly employmentPercentage: number | null; readonly shifts: readonly Shift[]; readonly exceptions: readonly Exception[]; readonly calendarDays: readonly { readonly date: string; readonly variant: string; readonly reductionPercent: number | null }[] };
export type ResourceReadResult = { readonly profile: ResourceProfileRead | null; readonly defaultSchedule: readonly Shift[]; readonly workRoles: readonly { readonly id: string; readonly name: string }[]; readonly error: string | null };
export type ResourceReadResponse = { readonly data: unknown; readonly error: unknown; readonly count?: unknown };
export type ResourcePageReads = {
  readonly readProfile: (tenantId: string, membershipId: string) => PromiseLike<ResourceReadResponse>;
  readonly readProfileHours: (tenantId: string, profileId: string, from: number, to: number) => PromiseLike<ResourceReadResponse>;
  readonly readTemplateHours: (tenantId: string, from: number, to: number) => PromiseLike<ResourceReadResponse>;
  readonly readWorkRoles: (tenantId: string, from: number, to: number) => PromiseLike<ResourceReadResponse>;
  readonly readCalendarDays: (tenantId: string, from: number, to: number) => PromiseLike<ResourceReadResponse>;
};

// Resource-work bound only: exhaustion returns an error, never a partial baseline.
export const RESOURCE_PAGE_BUDGET = 200;
const ERROR = "Resursuppgifterna kunde inte läsas. Försök igen om en stund.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EXCEPTIONS = new Set(["absence", "sick_leave", "leave", "training", "blocked_time"]);
type Identified = { readonly id: string };
type Profile = Identified & { readonly tenant_id: string; readonly membership_id: string; readonly default_work_role_id: string | null; readonly employment_percentage: number | null };
type Hour = Identified & { readonly tenant_id: string; readonly person_profile_id: string | null; readonly entry_kind: "weekly_shift" | "weekly_break" | "exception"; readonly weekday: number | null; readonly local_date: string | null; readonly exception_kind: string | null; readonly starts_at: string | null; readonly ends_at: string | null };
type Role = Identified & { readonly tenant_id: string; readonly display_name: string; readonly is_active: true };
type CalendarDay = Identified & { readonly tenant_id: string; readonly local_date: string; readonly variant: "closed" | "reduced_capacity"; readonly reduction_percent: number | null };

export function resourceReadError(): ResourceReadResult {
  return { profile: null, defaultSchedule: [], workRoles: [], error: ERROR };
}
function record(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value); }
function uuid(value: unknown): value is string { return typeof value === "string" && UUID.test(value); }
function sameId(left: unknown, right: string): boolean { return uuid(left) && left.toLowerCase() === right.toLowerCase(); }
function localDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]!;
}
function positiveRange(start: unknown, end: unknown): boolean {
  return typeof start === "string" && typeof end === "string" && isStoredTime(start) && isStoredTime(end) && minutesForTime(start) < minutesForTime(end);
}
function decodeProfile(value: unknown, tenantId: string, membershipId: string): Profile | null {
  if (!record(value) || !uuid(value.id) || !sameId(value.tenant_id, tenantId) || !sameId(value.membership_id, membershipId)
    || !(value.default_work_role_id === null || uuid(value.default_work_role_id))
    || !(value.employment_percentage === null || (typeof value.employment_percentage === "number" && Number.isInteger(value.employment_percentage) && value.employment_percentage >= 1 && value.employment_percentage <= 100))) return null;
  return value as Profile;
}
function decodeHour(value: unknown, tenantId: string, profileId: string | null): Hour | null {
  if (!record(value) || !uuid(value.id) || !sameId(value.tenant_id, tenantId)
    || (profileId === null ? value.person_profile_id !== null : !sameId(value.person_profile_id, profileId))) return null;
  if (value.entry_kind === "weekly_shift" || value.entry_kind === "weekly_break") {
    if (typeof value.weekday !== "number" || !Number.isInteger(value.weekday) || value.weekday < 1 || value.weekday > 7
      || value.local_date !== null || value.exception_kind !== null || !positiveRange(value.starts_at, value.ends_at)) return null;
  } else if (value.entry_kind === "exception") {
    if (profileId === null || value.weekday !== null || !localDate(value.local_date)
      || typeof value.exception_kind !== "string" || !EXCEPTIONS.has(value.exception_kind)
      || !((value.starts_at === null && value.ends_at === null) || positiveRange(value.starts_at, value.ends_at))) return null;
  } else return null;
  return value as Hour;
}
function decodeRole(value: unknown, tenantId: string): Role | null {
  return record(value) && uuid(value.id) && sameId(value.tenant_id, tenantId) && typeof value.display_name === "string" && value.is_active === true ? value as Role : null;
}
function decodeDay(value: unknown, tenantId: string): CalendarDay | null {
  if (!record(value) || !uuid(value.id) || !sameId(value.tenant_id, tenantId) || !localDate(value.local_date)) return null;
  if (!(value.variant === "closed" && value.reduction_percent === null)
    && !(value.variant === "reduced_capacity" && typeof value.reduction_percent === "number" && Number.isInteger(value.reduction_percent) && value.reduction_percent >= 1 && value.reduction_percent <= 100)) return null;
  return value as CalendarDay;
}

/** Count/identity checks refuse a capped, repeated or observably drifting sequence. Not a snapshot. */
async function collect<T extends Identified>(
  read: (from: number, to: number) => PromiseLike<ResourceReadResponse>,
  decode: (value: unknown) => T | null,
  after: (previous: T, next: T) => boolean,
): Promise<T[] | null> {
  const rows: T[] = []; const seen = new Set<string>(); let total: number | undefined;
  for (let page = 0; page < RESOURCE_PAGE_BUDGET; page += 1) {
    const from = page * RLS_PAGE_SIZE;
    const result = await read(from, from + RLS_PAGE_SIZE - 1);
    if (!result || result.error !== null || !Array.isArray(result.data) || typeof result.count !== "number"
      || !Number.isSafeInteger(result.count) || result.count < 0 || result.count > RESOURCE_PAGE_BUDGET * RLS_PAGE_SIZE
      || (total !== undefined && result.count !== total)) return null;
    total = result.count;
    if (from > total || result.data.length !== Math.min(RLS_PAGE_SIZE, total - from)) return null;
    for (const raw of result.data) {
      const row = decode(raw);
      if (!row || seen.has(row.id.toLowerCase()) || (rows.length > 0 && !after(rows[rows.length - 1]!, row))) return null;
      seen.add(row.id.toLowerCase()); rows.push(row);
    }
    if (rows.length === total) return rows;
  }
  return null;
}
const afterId = (previous: Identified, next: Identified) => previous.id.toLowerCase() < next.id.toLowerCase();
const compareText = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
function compareException(left: Hour, right: Hour): number {
  const time = (value: string | null) => value === null ? -1 : minutesForTime(value);
  return compareText(left.local_date!, right.local_date!)
    || time(left.starts_at) - time(right.starts_at)
    || time(left.ends_at) - time(right.ends_at)
    || compareText(left.exception_kind!, right.exception_kind!)
    || compareText(left.id.toLowerCase(), right.id.toLowerCase());
}

/** Real read/shaping path behind the cookie-client adapter; callbacks also enable pure synthetic tests. */
export async function readResourcePages(reads: ResourcePageReads, tenantId: string, membershipId: string): Promise<ResourceReadResult> {
  try {
    if (!uuid(tenantId) || !uuid(membershipId)) return resourceReadError();
    const profileResult = await reads.readProfile(tenantId, membershipId);
    if (!profileResult || profileResult.error !== null) return resourceReadError();
    const profile = profileResult.data === null ? null : decodeProfile(profileResult.data, tenantId, membershipId);
    if (profileResult.data !== null && profile === null) return resourceReadError();
    const [hours, template, roles, days] = await Promise.all([
      profile === null ? Promise.resolve([] as Hour[]) : collect((from, to) => reads.readProfileHours(tenantId, profile.id, from, to), (value) => decodeHour(value, tenantId, profile.id), afterId),
      collect((from, to) => reads.readTemplateHours(tenantId, from, to), (value) => decodeHour(value, tenantId, null), afterId),
      collect((from, to) => reads.readWorkRoles(tenantId, from, to), (value) => decodeRole(value, tenantId),
        // Keep the database display-name collation; only tied names use UUID order.
        (previous, next) => previous.display_name !== next.display_name || afterId(previous, next)),
      collect((from, to) => reads.readCalendarDays(tenantId, from, to), (value) => decodeDay(value, tenantId),
        (previous, next) => previous.local_date < next.local_date || (previous.local_date === next.local_date && afterId(previous, next))),
    ]);
    if (hours === null || template === null || roles === null || days === null) return resourceReadError();
    return {
      profile: profile === null ? null : {
        id: profile.id, defaultWorkRoleId: profile.default_work_role_id, employmentPercentage: profile.employment_percentage,
        shifts: buildScheduleReadShifts(hours),
        // The old embed was unordered. Date/time/kind makes the first exception
        // stable when a save regenerates row UUIDs; every remaining row stays.
        exceptions: hours.filter((entry) => entry.entry_kind === "exception").sort(compareException).map((entry) => ({ kind: entry.exception_kind!, date: entry.local_date!, start: entry.starts_at, end: entry.ends_at })),
        calendarDays: days.map((day) => ({ date: day.local_date, variant: day.variant, reductionPercent: day.reduction_percent })),
      },
      defaultSchedule: buildScheduleReadShifts(template),
      workRoles: roles.map((role) => ({ id: role.id, name: role.display_name })),
      error: null,
    };
  } catch { return resourceReadError(); }
}
