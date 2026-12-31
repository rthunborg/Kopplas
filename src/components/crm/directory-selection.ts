import { matchesQuery, toCustomerListItem } from "./customer-presentation";
import type { CustomerDirectory, DirectoryFacility, DirectoryJob } from "@/features/crm/workspace-read";

type Selection = {
  query: string;
  typeFilter: string;
  sort: string;
  checkedId: string | null;
  currentCustomerId?: string;
  facilityId: string | null;
};

/** Checkbox state is independent of route selection. A filtered-out route may
 * never borrow a different customer's facilities or jobs. */
export function selectDirectory(directory: CustomerDirectory, selection: Selection) {
  const items = directory.rows.map(toCustomerListItem);
  const byCustomer = new Map<string, DirectoryFacility[]>();
  const byFacility = new Map<string, DirectoryJob[]>();
  for (const facility of directory.facilities ?? []) {
    const records = byCustomer.get(facility.customerId) ?? [];
    records.push(facility);
    byCustomer.set(facility.customerId, records);
  }
  const query = selection.query.trim().toLowerCase();
  const filtered = items.filter(item =>
    (selection.typeFilter === "all" || item.type === selection.typeFilter)
    && (matchesQuery(item, query) || byCustomer.get(item.id)?.some(f =>
      `${f.name} ${f.address}`.toLowerCase().includes(query))),
  ).sort((a, b) => {
    const direction = selection.sort === "name-desc" ? -1 : 1;
    return direction * a.displayName.localeCompare(b.displayName, "sv") || a.id.localeCompare(b.id);
  });
  const current = selection.currentCustomerId !== undefined
    ? filtered.find(item => item.id === selection.currentCustomerId)
    : filtered.find(item => item.id === selection.checkedId) ?? filtered[0];
  const facilities = current ? byCustomer.get(current.id) ?? [] : [];
  const chosen = facilities.find(f => f.id === selection.facilityId);
  const matching = current && query.length > 0 && !matchesQuery(current, query)
    ? facilities.find(f => `${f.name} ${f.address}`.toLowerCase().includes(query))
    : undefined;
  const facility = chosen ?? matching ?? facilities[0];
  if (current && directory.jobs.state === "ready") {
    for (const job of directory.jobs.rows) {
      if (job.customerId !== current.id) continue;
      const records = byFacility.get(job.facilityId) ?? [];
      records.push(job);
      byFacility.set(job.facilityId, records);
    }
  }
  return { items, filtered, current, facilities, facility, facilityActive: Boolean(chosen),
    byCustomer, byFacility, jobs: facility ? byFacility.get(facility.id) ?? [] : [] };
}
