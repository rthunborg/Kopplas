"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { DashboardPipelineResult } from "@/server/read-models/dashboard";
import { QuotePipelineWidget } from "./QuotePipelineWidget";

/** Refresh repeats server authority and reads; no values survive in a local cache. */
export function DashboardRetry({ result }: { readonly result: DashboardPipelineResult }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [offlineResult, setOfflineResult] = useState<Extract<DashboardPipelineResult, { ok: false }> | null>(null);
  if (offlineResult !== null && offlineResult !== result) {
    setOfflineResult(null);
  }
  useEffect(() => {
    const reconnect = () => setOfflineResult(null);
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, []);
  const retry = () => {
    // A known offline browser cannot dispatch this connected read. Keep its current error/action.
    if (pending) return;
    if (navigator.onLine === false) {
      if (!result.ok) setOfflineResult(result);
      return;
    }
    setOfflineResult(null);
    startTransition(() => router.refresh());
  };
  return <QuotePipelineWidget state={pending ? "loading" : result.ok ? "loaded" : "error"}
    descriptor={!pending && result.ok ? result.data.descriptor : undefined}
    completedAt={!pending && result.ok ? result.data.completedAt : undefined}
    onRetry={retry} offlineRetry={!pending && !result.ok && offlineResult === result} />;
}
