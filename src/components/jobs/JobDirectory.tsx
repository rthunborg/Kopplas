import { readTimeReportActionDescriptor } from "@/server/read-models/time-reports";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/NavigationPendingHint";
import { JobList } from "@/components/jobs/JobList";
import { readJobList } from "@/features/jobs/read";
import { readMyJobs, readJobCardOptions } from "@/server/read-models/my-jobs";
import { resolveTenantContext } from "@/server/auth/resolve-tenant-context";
import { resolveCapability } from "@/server/authz/permission-matrix";
import { BookingEntry } from "@/components/resources/BookingEntry";
import { readBookingHost, readBookingEditorOptions } from "@/features/resources/bookings-read";

/** Reuse the same user-scoped roster on the index and after the detail is admitted. */
export async function JobDirectory({selectedJobId, mine, create}: {
  readonly selectedJobId?: string;
  readonly mine: boolean;
  readonly create?: boolean;
}) {
  const context = await resolveTenantContext();
  if (!context.ok) {
    return <>
      {/* Preserve the list's fragment position and requested create state for recovery. */}
      {null}
      <JobList selectedJobId={selectedJobId} explicitMine={mine} initialCreate={create}
        rows={[]} loadError="Jobben kunde inte läsas in."
        customerOptions={[]} canCreate={false} personal={mine} />
    </>;
  }
  const roles = context.ok ? context.data.roles ?? [context.data.role] : [];
  const capability = (name: string) => resolveCapability({ roles, module: "jobs", capability: name }).granted;
  const canViewAll = capability("Jobs.ViewAll");
  const personal = !canViewAll || mine;
  const canCreate = capability("Jobs.Create");
  const { rows, error } = await (personal ? readMyJobs() : readJobList());
  const options = canCreate && !selectedJobId ? await readJobCardOptions() : undefined;
  const canBook = resolveCapability({ roles, module: "resources", capability: "Bookings.Manage" }).granted;
  const bookingPanel = canBook && !selectedJobId ? <BookingEntry reportAction={await readTimeReportActionDescriptor()} {...await readBookingHost({})} options={await readBookingEditorOptions()} host="toolbar" /> : undefined;
  return <>
    {canViewAll && <nav aria-label="Urval av jobb" className="mb-2 flex flex-wrap gap-4 text-label text-text-secondary [&_a]:inline-flex [&_a]:min-h-control-lg [&_a]:items-center [&_a[aria-current]]:font-medium [&_a[aria-current]]:text-text-primary"><Link href="/jobs" aria-label="Alla jobb" aria-current={!personal ? "page" : undefined} className="underline">Alla jobb<span className="shrink-0"><NavigationPendingHint label="Läser alla jobb…" /></span></Link><Link href="/jobs?view=mine" aria-label="Mina jobb" aria-current={personal ? "page" : undefined} className="underline">Mina jobb<span className="shrink-0"><NavigationPendingHint label="Läser mina jobb…" /></span></Link></nav>}
    <JobList selectedJobId={selectedJobId} explicitMine={mine} initialCreate={create} rows={rows} loadError={error} customerOptions={options?.customers ?? []} optionsLoadError={options?.error != null} cardOptions={options} canCreate={canCreate} personal={personal} bookingPanel={bookingPanel} />
  </>;
}
