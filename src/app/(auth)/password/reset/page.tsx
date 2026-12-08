"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { normalizeAuthEmail, passwordRecoveryCallbackUrl } from "@/features/admin-users/auth-email-callback";
import { createSupabaseBrowserClient } from "@/server/db/supabase-browser-client";

export default function PasswordResetPage() {
  const [status, setStatus] = useState<"idle" | "pending" | "sent" | "unavailable">("idle");
  const inFlight = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const email = normalizeAuthEmail(new FormData(event.currentTarget).get("email"));
    const redirectTo = passwordRecoveryCallbackUrl(process.env.NEXT_PUBLIC_APP_URL, window.location.origin,
      process.env.NODE_ENV === "production", process.env.NEXT_PUBLIC_SUPABASE_URL);
    if (!email || !redirectTo) {
      setStatus("unavailable");
      return;
    }

    inFlight.current = true;
    setStatus("pending");
    try {
      // The public reset response stays the same for unknown, throttled or
      // unreachable accounts. Let a recipient request a fresh link explicitly.
      await createSupabaseBrowserClient().auth.resetPasswordForEmail(email, { redirectTo });
    } catch {
      // Delivery cannot be inferred from a failed or missing provider reply.
    } finally {
      inFlight.current = false;
      setStatus("sent");
    }
  }

  return <main className="mx-auto w-full max-w-sm px-gutter-field py-ds-8 text-text-primary">
    <h1 className="text-title font-medium">Återställ lösenord</h1>
    <p className="mt-ds-5">Ange e-postadressen för ditt konto.</p>
    <p className="mt-ds-4">Om du följer en företagsinbjudan kan du öppna samma inbjudan igen efteråt, så länge den fortfarande gäller.</p>
    <form method="post" onSubmit={submit} className="mt-ds-6 grid gap-ds-5" aria-busy={status === "pending"}>
      <label>E-post<input required name="email" type="email" autoComplete="email" maxLength={254}
        className="mt-ds-4 block min-h-control-lg w-full rounded-control border-0 bg-sunken px-ds-5 focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ink" /></label>
      <button disabled={status === "pending"} className="min-h-control-lg rounded-control bg-ink px-ds-5 font-medium text-inverse-text disabled:bg-inset disabled:text-text-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        {status === "pending" ? "Skickar…" : "Begär återställningslänk"}
      </button>
    </form>
    {status === "sent" && <p className="mt-ds-5" role="status">Om e-postadressen hör till ett konto skickas en kortlivad länk. Öppna den i samma webbläsare. Om länken saknas eller har gått ut kan du begära en ny efter en stund.</p>}
    {status === "unavailable" && <p className="mt-ds-5" role="alert">Återställningen kunde inte påbörjas. Kontrollera e-postadressen och försök igen.</p>}
    <Link href="/login" prefetch={false} className="mt-ds-5 inline-flex min-h-control-lg items-center underline underline-offset-4">Till inloggningen</Link>
  </main>;
}
