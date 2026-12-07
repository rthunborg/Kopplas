"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { InvitationContinuationState } from "@/features/admin-users/auth-email-callback";
import { continueInvitationAuthenticationAction, acceptAdminInvitationAction, type InvitationAcceptanceActionState } from "@/features/admin-users/actions";

const INITIAL: InvitationAcceptanceActionState = { status: "idle", message: "" };
const secondary = "min-h-control-lg rounded-control border border-border-strong px-ds-5 font-medium text-text-primary disabled:bg-inset disabled:text-text-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const primary = "min-h-control-lg rounded-control bg-ink px-ds-5 font-medium text-inverse-text hover:bg-n-800 disabled:bg-inset disabled:text-text-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const field = "mt-ds-4 block min-h-control-lg w-full rounded-control border-0 bg-sunken px-ds-5 text-body text-text-primary focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ink";

function InviteAcceptanceForm({ membershipId, attempt }: { membershipId: string; attempt: string }) {
  const [state, action, pending] = useActionState(acceptAdminInvitationAction, INITIAL);
  if (state.status === "success") return <section className="mt-ds-5"><p role="status">{state.message}</p><Link className="mt-ds-4 inline-block underline" href="/">Fortsätt</Link></section>;
  return <form action={action} className="mt-ds-5" aria-busy={pending}>
    <p>Du är inloggad med lösenord. Aktivera åtkomsten medan inbjudan fortfarande gäller.</p>
    <input type="hidden" name="membershipId" value={membershipId} />
    <input type="hidden" name="attempt" value={attempt} />
    {state.status === "error" && <p role="alert" className="mt-ds-4">{state.message}</p>}
    <button disabled={pending} className={`mt-ds-5 ${primary}`}>{pending ? "Aktiverar…" : "Aktivera åtkomst"}</button>
  </form>;
}


/** Passive until recipient submit. Restart never sends mail or changes the invite clock. */
export function InvitationContinuationForm({ membershipId, attempt }: { membershipId: string; attempt: string }) {
  const [epoch, setEpoch] = useState(0);
  return <InvitationAuthenticationStep key={epoch} membershipId={membershipId} attempt={attempt} onRestart={() => setEpoch((value) => value + 1)} />;
}

function InvitationAuthenticationStep({ membershipId, attempt, onRestart }: { membershipId: string; attempt: string; onRestart: () => void }) {
  const initial: InvitationContinuationState = { phase: "email", status: "idle", message: "", revision: 0 };
  const [state, action, pending] = useActionState(continueInvitationAuthenticationAction, initial);
  const context = <><input type="hidden" name="membershipId" value={membershipId} /><input type="hidden" name="attempt" value={attempt} /></>;
  const passwordForm = <form action={action} className="mt-ds-6 grid gap-ds-5" aria-busy={pending}>
    {context}<input type="hidden" name="intent" value="password" />
    <label>E-post<input name="email" type="email" autoComplete="username" required maxLength={254} className={field} /></label>
    <label>Lösenord<input name="password" type="password" autoComplete="current-password" required className={field} /></label>
    <button disabled={pending} className={primary}>{pending ? "Kontrollerar…" : "Logga in med lösenord"}</button>
    <Link href="/password/reset" className="underline underline-offset-4">Välj eller återställ lösenord</Link>
  </form>;
  return <section className="mt-ds-5">
    {state.phase === "authenticated" ? <>
      {state.metadata && <p>Registrerad sista giltighetstid: <time dateTime={state.metadata.deadline}>{state.metadata.deadline}</time> (UTC). Status: {state.metadata.status === "current" ? "aktuell vid kontrollen" : "utgången"}.</p>}
      <p role={state.status === "error" ? "alert" : "status"}>{state.message}</p>
      {state.metadata?.status === "current" && (state.metadata.passwordAuthenticated
        ? <InviteAcceptanceForm membershipId={membershipId} attempt={attempt} />
        : passwordForm)}
      {!state.metadata && passwordForm}
      <form action={action} className="mt-4">{context}<input type="hidden" name="intent" value="inspect" />
        <button disabled={pending} className={secondary}>Kontrollera inbjudan igen</button>
      </form>
    </> : <>
      {state.phase === "email" ? <>
        {passwordForm}
        <form action={action} className="mt-4">{context}<input type="hidden" name="intent" value="existing" />
          <button disabled={pending} className={secondary}>Använd befintlig inloggning</button>
        </form>
        <form action={action} className="mt-ds-6 grid gap-ds-5">{context}<input type="hidden" name="intent" value="request" />
          <p>Du kan kontrollera inbjudans giltighet genom att verifiera e-postadressen.</p>
          <label>E-postadressen som fick inbjudan<input name="email" type="email" autoComplete="email" required maxLength={254} className={field} /></label>
          <button disabled={pending} className={primary}>{pending ? "Kontrollerar…" : "Begär verifieringskod"}</button>
        </form>
      </> : <>
        <form action={action} className="mt-4 grid gap-3" key={state.revision}>{context}<input type="hidden" name="intent" value="verify" /><input type="hidden" name="email" value={state.email} />
          <label>Verifieringskod<input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" minLength={6} maxLength={10} required className={field} /></label>
          <button disabled={pending} className={primary}>{pending ? "Verifierar…" : "Verifiera inloggning"}</button>
        </form>
        <form action={action} className="mt-4">{context}<input type="hidden" name="intent" value="request" /><input type="hidden" name="email" value={state.email} />
          <button disabled={pending} className={secondary}>Begär en ny kod</button>
        </form>
      </>}
      {state.message && <p role={state.status === "error" ? "alert" : "status"}>{state.message}</p>}
    </>}
    <button type="button" disabled={pending} className="mt-4 min-h-control-lg underline focus-visible:outline-2 focus-visible:outline-ink" onClick={onRestart}>Börja om med en annan e-postadress</button>
  </section>;
}
