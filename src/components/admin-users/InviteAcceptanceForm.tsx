"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import type { InvitationContinuationState } from "@/features/admin-users/auth-email-callback";
import { continueInvitationAuthenticationAction, acceptAdminInvitationAction, type InvitationAcceptanceActionState } from "@/features/admin-users/actions";

const INITIAL: InvitationAcceptanceActionState = { status: "idle", message: "" };

const secondary = "min-h-control-lg rounded-control border border-border-strong px-4 font-medium text-text-primary disabled:bg-inset disabled:text-text-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const primary = "min-h-control-lg rounded-control bg-ink px-4 font-medium text-white hover:bg-n-800 disabled:bg-inset disabled:text-text-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const field = "mt-1 block min-h-control-lg w-full rounded-control border-0 bg-sunken px-3 text-body text-text-primary focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ink";

// Local numeric generations reset state without putting the invitation attempt in a React key.
function useInvitationIdentity(membershipId: string, attempt: string) {
  const [identity, setIdentity] = useState({ membershipId, attempt, generation: 0 });
  if (identity.membershipId !== membershipId || identity.attempt !== attempt) {
    const generation = identity.generation + 1;
    setIdentity({ membershipId, attempt, generation });
    return generation;
  }
  return identity.generation;
}

function useSubmissionGate(busy: boolean, result: unknown, otherResult?: unknown, confirmed = false) {
  const gate = useRef({ busy: false, accepted: false });
  const previous = useRef({ busy, result, otherResult });
  useEffect(() => {
    if (confirmed) gate.current.accepted = true;
    // Initial effects must not release a submission before its pending render.
    else if (!busy && (previous.current.busy || previous.current.result !== result || previous.current.otherResult !== otherResult)) gate.current.busy = false;
    previous.current = { busy, result, otherResult };
  }, [busy, result, otherResult, confirmed]);
  return {
    onSubmit: (event: FormEvent<HTMLElement>) => {
      if (gate.current.busy || gate.current.accepted || busy || confirmed) event.preventDefault();
      else gate.current.busy = true;
    },
    restart: (onRestart: () => void) => {
      if (!gate.current.busy && !gate.current.accepted && !busy && !confirmed) onRestart();
    },
  };
}

function ActivationSuccess({ message }: { message: string }) {
  return <section className="mt-3" aria-live="polite"><p role="status">{message}</p><Link className="mt-4 inline-block text-blue-700" href="/">Fortsätt</Link></section>;
}

function ActivationFields({ membershipId, attempt, state, action, pending, disabled, onSubmit }: {
  membershipId: string; attempt: string; state: InvitationAcceptanceActionState;
  action: (form: FormData) => void; pending: boolean; disabled: boolean; onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return <form action={action} onSubmit={onSubmit} className="mt-3"><p>Din inloggning är bekräftad. Åtkomsten aktiveras först när inbjudan fortfarande är giltig.</p><input type="hidden" name="membershipId" value={membershipId}/><input type="hidden" name="attempt" value={attempt}/>{state.status === "error" && <p role="alert" className="mt-3">{state.message}</p>}<button disabled={disabled} className="mt-4 rounded bg-blue-700 px-4 py-2 text-white">{pending ? "Aktiverar…" : "Aktivera åtkomst"}</button></form>;
}

export function InviteAcceptanceForm({ membershipId, attempt }: { membershipId: string; attempt: string }) {
  const identity = useInvitationIdentity(membershipId, attempt);
  return <LegacyInviteAcceptanceStep key={identity} membershipId={membershipId} attempt={attempt} />;
}

function LegacyInviteAcceptanceStep({ membershipId, attempt }: { membershipId: string; attempt: string }) {
  const [state, action, pending] = useActionState(acceptAdminInvitationAction, INITIAL);
  const gate = useSubmissionGate(pending, state, undefined, state.status === "success");
  if (state.status === "success") return <ActivationSuccess message={state.message} />;
  return <ActivationFields membershipId={membershipId} attempt={attempt} state={state} action={action} pending={pending} disabled={pending} onSubmit={gate.onSubmit} />;
}

function AuthenticatedInvitationStep({ membershipId, attempt, state, action, pending, onRestart }: {
  membershipId: string; attempt: string; state: InvitationContinuationState;
  action: (form: FormData) => void; pending: boolean; onRestart: () => void;
}) {
  const [activation, activate, activating] = useActionState(acceptAdminInvitationAction, INITIAL);
  const busy = pending || activating;
  const gate = useSubmissionGate(busy, state, activation, activation.status === "success");
  if (activation.status === "success") return <ActivationSuccess message={activation.message} />;
  return <section onSubmitCapture={gate.onSubmit}>
    {state.metadata && <p>Registrerad sista giltighetstid: <time dateTime={state.metadata.deadline}>{state.metadata.deadline}</time> (UTC). Status: {state.metadata.status === "current" ? "aktuell vid kontrollen" : "utgången"}.</p>}
    <p role={state.status === "error" ? "alert" : "status"}>{state.message}</p>
    {state.metadata?.status === "current" && <ActivationFields membershipId={membershipId} attempt={attempt} state={activation} action={activate} pending={activating} disabled={busy} />}
    <form action={action} className="mt-4"><input type="hidden" name="membershipId" value={membershipId} /><input type="hidden" name="attempt" value={attempt} /><input type="hidden" name="intent" value="inspect" />
      <button disabled={busy} className={secondary}>Kontrollera inbjudan igen</button>
    </form>
    <button type="button" disabled={busy} className="mt-4 min-h-control-lg underline focus-visible:outline-2 focus-visible:outline-ink" onClick={() => gate.restart(onRestart)}>Börja om med en annan e-postadress</button>
  </section>;
}


/** Passive until recipient submit. Restart never sends mail or changes the invite clock. */
export function InvitationContinuationForm({ membershipId, attempt }: { membershipId: string; attempt: string }) {
  const [epoch, setEpoch] = useState(0);
  const identity = useInvitationIdentity(membershipId, attempt);
  return <InvitationAuthenticationStep key={`${identity}:${epoch}`} membershipId={membershipId} attempt={attempt} onRestart={() => setEpoch((value) => value + 1)} />;
}

function InvitationAuthenticationStep({ membershipId, attempt, onRestart }: { membershipId: string; attempt: string; onRestart: () => void }) {
  const initial: InvitationContinuationState = { phase: "email", status: "idle", message: "", revision: 0 };
  const [state, action, pending] = useActionState(continueInvitationAuthenticationAction, initial);
  if (state.phase === "authenticated") return <AuthenticatedInvitationStep key={state.revision} membershipId={membershipId} attempt={attempt} state={state} action={action} pending={pending} onRestart={onRestart} />;
  const context = <><input type="hidden" name="membershipId" value={membershipId} /><input type="hidden" name="attempt" value={attempt} /></>;
  return <section>
    {<>
      {state.phase === "email" ? <>
        <form action={action} className="mt-4">{context}<input type="hidden" name="intent" value="existing" />
          <button disabled={pending} className={secondary}>Använd befintlig inloggning</button>
        </form>
        <form action={action} className="mt-4 grid gap-3">{context}<input type="hidden" name="intent" value="request" />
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
