"use client";

import { useActionState } from "react";
import type { RecoveryPasswordState } from "@/server/auth/password-recovery";

const field = "mt-ds-4 block min-h-control-lg w-full rounded-control border-0 bg-sunken px-ds-5 focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ink";
const initial: RecoveryPasswordState = { status: "idle", message: "" };

export function PasswordUpdateForm({ save, unavailableMessage }: {
  save: (previous: RecoveryPasswordState, form: FormData) => Promise<RecoveryPasswordState>;
  unavailableMessage?: string;
}) {
  const [state, action, saving] = useActionState(save, initial);

  if (state.status === "saved" || state.status === "lost") {
    return <p className="mt-ds-5" role={state.status === "saved" ? "status" : "alert"}>{state.message}</p>;
  }
  if (unavailableMessage) return <p className="mt-ds-5" role="alert">{unavailableMessage}</p>;
  return <form action={action} className="mt-ds-6 grid gap-ds-5" aria-busy={saving}>
    <p>Lösenordet måste innehålla minst 8 tecken.</p>
    <label>Nytt lösenord<input name="password" type="password" autoComplete="new-password" required minLength={8} className={field} /></label>
    <label>Bekräfta lösenord<input name="passwordConfirmation" type="password" autoComplete="new-password" required minLength={8} className={field} /></label>
    {state.status === "error" && <p role="alert">{state.message}</p>}
    <button disabled={saving} className="min-h-control-lg rounded-control bg-ink px-ds-5 font-medium text-inverse-text disabled:bg-inset disabled:text-text-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
      {saving ? "Sparar…" : "Spara lösenord"}
    </button>
  </form>;
}
