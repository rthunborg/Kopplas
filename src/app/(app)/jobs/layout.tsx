import { RouteAccessBoundary } from "@/components/app-shell/RouteAccessBoundary";

import { JobFiltersProvider } from "@/components/jobs/JobList";

export default function JobsLayout({ children }: { readonly children: React.ReactNode }) {
  return <RouteAccessBoundary route="/jobs"><JobFiltersProvider>{children}</JobFiltersProvider></RouteAccessBoundary>;
}
