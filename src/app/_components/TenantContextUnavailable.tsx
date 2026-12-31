"use client";

import { SignOutButton } from "@/components/app-shell/SignOutButton";

/** A typed, server-mapped transient failure. Never receives tenant context or raw errors. */
export function TenantContextUnavailable({ message }: { readonly message: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 text-zinc-900">
      <div role="alert" className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-zinc-900">Tillfälligt fel</h1>
        <p className="mt-2 text-sm text-zinc-600">{message}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => window.location.reload()}
            className="min-h-11 rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
            Försök igen
          </button>
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
