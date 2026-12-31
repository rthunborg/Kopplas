import { conflictResolverHref } from "@/features/scheduling/conflict-resolver";
import type { ConflictScope } from "@/features/scheduling/conflict-resolver-types";
export function BookingConflictChip({ count, canManage=false, scope={} }: { readonly count: number; readonly canManage?: boolean; readonly scope?: ConflictScope }) {
  const props={"data-testid":"booking-open-conflict-count","aria-label":`${count} öppna konflikter`,className:"inline-flex min-h-control-lg items-center rounded-[999px] border border-n-150 bg-inset px-3 py-1 text-ds-13 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:pointer-fine:min-h-control-md"};
  return canManage ? <a {...props} href={conflictResolverHref(scope)}>Konflikter ({count})</a> : <span {...props}>Konflikter ({count})</span>;
}
