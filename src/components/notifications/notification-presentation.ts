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
  | { readonly kind: "elapsed"; readonly elapsedMinutes: number; readonly partial?: true };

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
  return [...items].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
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
  if (status.partial === true) return "Den senaste skanningen är inte slutförd.";
  if (status.elapsedMinutes < 60) return "Senaste skanning: mindre än en timme sedan.";
  const hours = Math.floor(status.elapsedMinutes / 60);
  return `Senaste skanning: Skannad för ${hours} tim sedan.`;
}
