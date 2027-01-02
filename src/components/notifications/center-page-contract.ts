import type { NotificationItem, NotificationScanStatus } from "@/server/notifications/read-model";
import type { NotificationFilters } from "./notification-presentation";

export const CENTER_PAGE_SIZE = 100;
export const ALL_CENTER_FILTERS: NotificationFilters = { moduleOrCategory: "all", readState: "all", fromDate: "" };
export type CenterCursor = { version: 1; filters: NotificationFilters; createdAt: string; id: string };
export type CenterReadRequest = { filters: NotificationFilters; after: CenterCursor | null };
export type CenterPageMetadata = { version: 1; filters: NotificationFilters; after: CenterCursor | null; hasMore: boolean; nextCursor: CenterCursor | null };
export type CenterPage = { items: NotificationItem[]; unreadCount: number; unavailable: boolean; scanStatus: NotificationScanStatus; page: CenterPageMetadata; denied?: true };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const categories = ["quote.follow_up_due", "booking.changed", "time_report.nudge"];
const selections = ["all", "quotes", ...categories];
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
function closed(v: Record<string, unknown>, keys: string[]) { return Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k)); }
export function centerInstant(value: unknown): bigint | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:[.](\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!m || m[1] === "0000") return null;
  const [y, month, day, h, min, sec] = m.slice(1,7).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || h > 23 || min > 59 || sec > 59) return null;
  const d = new Date(0); d.setUTCFullYear(y, month - 1, day); d.setUTCHours(h,min,sec,0);
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== month-1 || d.getUTCDate() !== day) return null;
  let offset = 0;
  if (m[8] !== "Z") { const oh=Number(m[8].slice(1,3)), om=Number(m[8].slice(4,6)); if(oh>15 || om>59)return null; offset=(oh*60+om)*(m[8][0]==="+"?1:-1); }
  return BigInt(d.getTime())*BigInt(1000) + BigInt((m[7] || "").padEnd(6,"0") || "0") - BigInt(offset)*BigInt(60000000);
}
function validDate(v: unknown): v is string { return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && centerInstant(v+"T00:00:00Z") !== null; }
export function validCenterFilters(v: unknown): v is NotificationFilters { return object(v) && closed(v,["moduleOrCategory","readState","fromDate"]) && typeof v.moduleOrCategory === "string" && selections.includes(v.moduleOrCategory) && typeof v.readState === "string" && ["all","read","unread"].includes(v.readState) && (v.fromDate === "" || validDate(v.fromDate)); }
export function sameCenterFilters(a: NotificationFilters,b: NotificationFilters) { return a.moduleOrCategory===b.moduleOrCategory && a.readState===b.readState && a.fromDate===b.fromDate; }
export function validCenterCursor(v: unknown): v is CenterCursor { return object(v) && closed(v,["version","filters","createdAt","id"]) && v.version===1 && validCenterFilters(v.filters) && typeof v.id==="string" && UUID.test(v.id) && centerInstant(v.createdAt)!==null; }
export function sameCenterCursor(a: CenterCursor|null,b: CenterCursor|null): boolean { return a===null || b===null ? a===b : a.version===b.version && sameCenterFilters(a.filters,b.filters) && a.createdAt===b.createdAt && a.id===b.id; }
export function validCenterRequest(v: unknown): v is CenterReadRequest { return object(v) && closed(v,["filters","after"]) && validCenterFilters(v.filters) && (v.after===null || (validCenterCursor(v.after) && sameCenterFilters(v.after.filters,v.filters))); }
export function firstCenterPage(filters: NotificationFilters=ALL_CENTER_FILTERS): CenterPageMetadata { return {version:1,filters:{...filters},after:null,hasMore:false,nextCursor:null}; }
export function centerPageUrl(input: CenterReadRequest): string {
  if(!validCenterRequest(input))throw new Error("Invalid center page request");
  const q=new URLSearchParams({view:"center",module:input.filters.moduleOrCategory,read:input.filters.readState,from:input.filters.fromDate});
  if(input.after)q.set("after",JSON.stringify(input.after));
  return "/api/notifications?"+q.toString();
}
export function parseCenterRequest(q: URLSearchParams): CenterReadRequest|null {
  if(q.get("view")!=="center")return null;
  for(const key of q.keys())if(!["view","module","read","from","after"].includes(key)||q.getAll(key).length!==1)return null;
  const filters={moduleOrCategory:q.get("module")??"all",readState:q.get("read")??"all",fromDate:q.get("from")??""};
  let after:unknown=null; const text=q.get("after");
  if(text!==null){if(text.length>1024)return null;try{after=JSON.parse(text);}catch{return null;}}
  const input={filters,after};return validCenterRequest(input)?input:null;
}
export function compareCenterItems(a: Pick<NotificationItem,"createdAt"|"id">,b: Pick<NotificationItem,"createdAt"|"id">): number {
  const x=centerInstant(a.createdAt),y=centerInstant(b.createdAt);if(x===null||y===null)throw new Error("Invalid notification instant");
  return x>y?-1:x<y?1:a.id>b.id?-1:a.id<b.id?1:0;
}
export function centerItemMatches(item: NotificationItem,filters: NotificationFilters): boolean {
  const category=filters.moduleOrCategory==="quotes"?"quote.follow_up_due":filters.moduleOrCategory;
  if(category!=="all"&&item.category!==category)return false;
  if(filters.readState==="unread"&&item.readAt!==null || filters.readState==="read"&&item.readAt===null)return false;
  if(filters.fromDate){const us=centerInstant(item.createdAt);if(us===null)return false;const ms=us/BigInt(1000)-(us<BigInt(0)&&us%BigInt(1000)!==BigInt(0)?BigInt(1):BigInt(0));const parts=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Stockholm",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(Number(ms)));const part=(t:string)=>parts.find(p=>p.type===t)?.value??"";if(`${part("year").padStart(4,"0")}-${part("month")}-${part("day")}`<filters.fromDate)return false;}
  return true;
}
export function parseCenterItem(value: unknown): NotificationItem | null {
  if (!object(value) || !closed(value, ["id", "category", "title", "body", "route", "readAt", "createdAt"])) return null;
  if (typeof value.id !== "string" || !UUID.test(value.id)
    || typeof value.category !== "string" || !categories.includes(value.category)
    || typeof value.title !== "string" || value.title.length > 200
    || typeof value.body !== "string" || value.body.length > 2000
    || typeof value.route !== "string" || value.route.length > 2048
    || !/^\/(?!\/)/.test(value.route) || /[\\\u0000-\u0020]/.test(value.route)
    || typeof value.createdAt !== "string" || centerInstant(value.createdAt) === null
    || (value.readAt !== null && (typeof value.readAt !== "string" || centerInstant(value.readAt) === null))) return null;
  return {
    id: value.id, category: value.category, title: value.title, body: value.body,
    route: value.route, readAt: value.readAt, createdAt: value.createdAt,
  };
}

export function parseCenterPage(value: unknown, expected?: CenterReadRequest): CenterPage | null {
  if (expected && !validCenterRequest(expected)) return null;
  if (!object(value)) return null;
  const envelopeKeys = ["items", "unreadCount", "unavailable", "scanStatus", "page"];
  if (Object.hasOwn(value, "denied")) envelopeKeys.push("denied");
  if (!closed(value, envelopeKeys) || typeof value.unavailable !== "boolean"
    || !Array.isArray(value.items) || value.items.length > CENTER_PAGE_SIZE
    || !Number.isSafeInteger(value.unreadCount) || !object(value.page)) return null;
  const page = value.page;
  if (!closed(page, ["version", "filters", "after", "hasMore", "nextCursor"])
    || page.version !== 1 || !validCenterFilters(page.filters)
    || !(page.after === null || validCenterCursor(page.after))
    || typeof page.hasMore !== "boolean"
    || !(page.nextCursor === null || validCenterCursor(page.nextCursor))) return null;
  const input = { filters: page.filters, after: page.after };
  if (!validCenterRequest(input)) return null;
  if (expected && (!sameCenterFilters(expected.filters, input.filters)
    || !sameCenterCursor(expected.after, input.after))) return null;

  const scan = value.scanStatus;
  if (!object(scan)) return null;
  let scanStatus: NotificationScanStatus;
  if (scan.kind === "elapsed") {
    const scanKeys = Object.hasOwn(scan, "partial") ? ["kind", "elapsedMinutes", "partial"] : ["kind", "elapsedMinutes"];
    if (!closed(scan, scanKeys) || typeof scan.elapsedMinutes !== "number"
      || !Number.isSafeInteger(scan.elapsedMinutes) || scan.elapsedMinutes < 0
      || (Object.hasOwn(scan, "partial") && scan.partial !== true)) return null;
    scanStatus = { kind: "elapsed", elapsedMinutes: scan.elapsedMinutes, ...(scan.partial === true ? { partial: true as const } : {}) };
  } else if (scan.kind === "hidden" || scan.kind === "never" || scan.kind === "failed") {
    if (!closed(scan, ["kind"])) return null;
    scanStatus = { kind: scan.kind };
  } else return null;

  const items: NotificationItem[] = [];
  const ids = new Set<string>();
  for (const raw of value.items) {
    const item = parseCenterItem(raw);
    if (!item || ids.has(item.id) || !centerItemMatches(item, input.filters)
      || (items.length > 0 && compareCenterItems(items[items.length - 1], item) >= 0)
      || (input.after !== null && (item.id === input.after.id || compareCenterItems(item, input.after) <= 0))) return null;
    ids.add(item.id);
    items.push(item);
  }
  const unreadCount = items.filter(item => item.readAt === null).length;
  if (value.unreadCount !== unreadCount) return null;
  if (value.unavailable) {
    if (items.length || unreadCount !== 0 || scanStatus.kind !== "hidden"
      || page.hasMore || page.nextCursor !== null
      || (Object.hasOwn(value, "denied") && value.denied !== true)) return null;
  } else {
    if (Object.hasOwn(value, "denied")) return null;
    if (page.hasMore) {
      const last = items[items.length - 1];
      if (items.length !== CENTER_PAGE_SIZE || !validCenterCursor(page.nextCursor)
        || !sameCenterFilters(page.nextCursor.filters, input.filters)
        || page.nextCursor.id !== last.id || page.nextCursor.createdAt !== last.createdAt) return null;
    } else if (page.nextCursor !== null) return null;
  }
  return {
    items, unreadCount, unavailable: value.unavailable, scanStatus,
    page: { version: 1, filters: input.filters, after: input.after, hasMore: page.hasMore, nextCursor: page.nextCursor },
    ...(value.denied === true ? { denied: true as const } : {}),
  };
}
