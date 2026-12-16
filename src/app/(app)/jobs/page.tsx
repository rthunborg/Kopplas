import { Suspense } from "react";
import { JobDirectory } from "@/components/jobs/JobDirectory";
import { ReadLoadingRegion } from "@/components/ui/ReadLoadingRegion";

export const dynamic = "force-dynamic";

export default async function JobsPage({ searchParams }: {
  searchParams?: Promise<{ view?: string; create?: string }>;
}) {
  const query = await searchParams;
  return (
    <div className="w-full min-w-0">
      <Suspense fallback={<ReadLoadingRegion label="Läser jobb…" />}>
        <JobDirectory mine={query?.view === "mine"} create={query?.create === "1"} />
      </Suspense>
    </div>
  );
}
