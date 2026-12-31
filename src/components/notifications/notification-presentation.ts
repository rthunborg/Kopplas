import { stockholmBusinessDate } from "@/lib/datetime/business-date";

export type NotificationPresentationItem = {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly body: string;
  readonly route: string;
  readonly readAt: string | null;
  readonly createdAt: string;
};

export type NotificationScanPresentationStatus =
  | { readonly kind: "hidden" }
  | { readonly kind: "never" }
  | { readonly kind: "failed" }
  | { readonly kind: "elapsed"; readonly elapsedMinutes: number };

export type NotificationFilters = {
  readonly moduleOrCategory: string;
  readonly readState: "all" | "unread" | "read";
  readonly fromDate: string;
};

export function formatUnreadNotificationCount(items: readonly NotificationPresentationItem[]): string {
  const unread = items.filter((item) => !item.readAt).length;
  return unread > 9 ? "9+" : String(unread);
}

/** Counts only the bell's personal window, once per unread item on a supplied route. */
export function unreadByNavigation(
  items: readonly Pick<NotificationPresentationItem, "route" | "readAt">[],
  navigation: readonly { readonly href: string }[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  const destinations = [...navigation].sort((a, b) => b.href.length - a.href.length);
  for (const { route, readAt } of items) {
    if (readAt !== null || !route.startsWith("/") || route.startsWith("//")) continue;
    const [path] = route.split(/[?#]/, 1);
    // Ignore non-canonical paths rather than associating an ambiguous URL with a module.
    if (path.includes("\\") || path.split("/").some(part => /^(?:\.|%2e){1,2}$/i.test(part))) continue;
    const match = destinations.find(({ href }) => path === href || path.startsWith(`${href}/`));
    if (match) counts.set(match.href, (counts.get(match.href) ?? 0) + 1);
  }
  return counts;
}

export function sortLatestNotificationItems<T extends NotificationPresentationItem>(items: readonly T[]): T[] {
  // Parse the zoned whole second separately so Date's millisecond precision
  // cannot discard PostgreSQL microseconds. Unknown timestamps never outrank valid ones.
  const instant = (value: string): bigint | null => {
    const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}(?::?\d{2})?)$/.exec(value);
    if (!match || Number(match[2].slice(0, 2)) > 23) return null;
    const day = Date.parse(`${match[1]}T00:00:00Z`);
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== match[1]) return null;
    const zone = match[4].length === 3 ? `${match[4]}:00` : match[4];
    const seconds = Date.parse(`${match[1]}T${match[2]}${zone}`);
    if (!Number.isFinite(seconds)) return null;
    return BigInt(seconds) * BigInt(1000) + BigInt((match[3] ?? "").padEnd(6, "0"));
  };
  return items.map((item, index) => ({ item, index, instant: instant(item.createdAt) }))
    .sort((left, right) => {
      if (left.instant === right.instant) return left.index - right.index;
      if (left.instant === null) return 1;
      if (right.instant === null) return -1;
      return left.instant > right.instant ? -1 : 1;
    }).map(({ item }) => item);
}

export function filterNotificationItems<T extends NotificationPresentationItem>(
  items: readonly T[],
  { moduleOrCategory, readState, fromDate }: NotificationFilters,
): T[] {
  const categoryPrefix = moduleOrCategory === "quotes" ? "quote" : moduleOrCategory;
  const isOnOrAfterFromDate = (createdAt: string) => {
    if (!fromDate) return true;
    try {
      return stockholmBusinessDate(createdAt) >= fromDate;
    } catch {
      return false;
    }
  };
  return items.filter((item) =>
    (moduleOrCategory === "all" || item.category === categoryPrefix || item.category.startsWith(`${categoryPrefix}.`))
    && (readState === "all" || (readState === "unread" ? !item.readAt : !!item.readAt))
    && isOnOrAfterFromDate(item.createdAt),
  );
}

export function formatNotificationScanStatus(status: NotificationScanPresentationStatus): string | null {
  if (status.kind === "hidden") return null;
  if (status.kind === "never") return "Ingen tidigare skanning.";
  if (status.kind === "failed") return "Senaste skanning misslyckades. Försök igen senare.";
  if (status.elapsedMinutes < 60) return "Senaste skanning: mindre än en timme sedan.";
  const hours = Math.floor(status.elapsedMinutes / 60);
  return `Senaste skanning: Skannad för ${hours} tim sedan.`;
}
