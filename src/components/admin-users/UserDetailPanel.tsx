"use client";

import { useActionState, useEffect, useRef, useState, useTransition, type RefObject } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { PendingHint } from "@/components/ui/NavigationPendingHint";
import { lifecycleAdminUserAction } from "@/features/admin-users/actions";
import { ADMIN_USERS_INITIAL, operationIdForAdminUsersSubmit } from "@/features/admin-users/action-state";
import type { AdminUserDetail } from "@/features/admin-users/read";
import { PersonSchedulePanel } from "@/components/resources/PersonSchedulePanel";
import type { ResourceReadResult } from "@/features/resources/read";

export function UserDetailPanel({ detail, resource, resourceSaveFailureOnce = false }: { detail: AdminUserDetail; resource: ResourceReadResult; readonly resourceSaveFailureOnce?: boolean }) {
  const [state, action, pending] = useActionState(lifecycleAdminUserAction, ADMIN_USERS_INITIAL);
  const router = useRouter();
  const [reading, startRead] = useTransition();
  const readInFlight = useRef(false);
  useEffect(() => { if (!reading) readInFlight.current = false; }, [reading]);
  function retryResource() {
    if (!resource.error || pending || reading || readInFlight.current) return;
    readInFlight.current = true;
    startRead(() => router.refresh());
  }
  const [showPermissions, setShowPermissions] = useState(false);
  const lifecycleOperation = useRef<HTMLInputElement>(null);
  const reRoleOperation = useRef<HTMLInputElement>(null);
  const submit = (form: FormData) => { const current = String(form.get("operationId") ?? ""); const next = operationIdForAdminUsersSubmit(state, current); if (next !== current) { form.set("operationId", next); const input = form.get("action") === "re_role" ? reRoleOperation : lifecycleOperation; if (input.current) { input.current.value = next; input.current.dataset.action = String(form.get("action") ?? ""); } } return action(form); };
  const prepareOperation = (input: RefObject<HTMLInputElement | null>, operationAction: string) => {
    if (input.current && input.current.dataset.action !== operationAction) { input.current.value = crypto.randomUUID(); input.current.dataset.action = operationAction; }
  };
  return <><section className="p-6" aria-labelledby="user-events-heading"><h1 id="user-events-heading" className="text-2xl font-semibold">Händelser</h1>
    <p className="mt-2">{detail.email ?? "Inbjuden användare"} · {detail.status} · {detail.roles.join(", ")}</p>
    <p className="mt-2 text-sm text-zinc-600">Inaktivering eller avslut tar bort åtkomsten för detta företag. E14/E15-omfördelning hanteras i ett senare steg.</p>
    <button className="mt-3" onClick={() => setShowPermissions((visible) => !visible)} aria-expanded={showPermissions}>Effektiva behörigheter</button>
    {showPermissions && <section className="mt-3 rounded border p-3" aria-labelledby="effective-permissions-heading"><h2 id="effective-permissions-heading" className="font-semibold">Effektiva behörigheter</h2>{detail.effectivePermissions.length === 0 ? <p>Inga aktiva behörigheter.</p> : <ul>{detail.effectivePermissions.map((grant) => <li key={`${grant.module}:${grant.capability}`}>{grant.moduleLabel} ({grant.wave}) · {grant.capability} — beviljas av {grant.grantingRoles.join(", ")}</li>)}</ul>}</section>}
    <form action={submit} className="mt-4 flex flex-wrap gap-2"><input type="hidden" name="membershipId" value={detail.id}/><input ref={lifecycleOperation} type="hidden" name="operationId" />
      {detail.status === "active" && <><button name="action" value="reset" onClick={() => prepareOperation(lifecycleOperation, "reset")} disabled={pending}>Återställ inloggning</button><button name="action" value="disable" onClick={() => prepareOperation(lifecycleOperation, "disable")} disabled={pending}>Inaktivera</button><button name="action" value="end" onClick={() => prepareOperation(lifecycleOperation, "end")} disabled={pending}>Avsluta</button></>}
      {detail.status === "disabled" && <button name="action" value="reactivate" onClick={() => prepareOperation(lifecycleOperation, "reactivate")} disabled={pending}>Återaktivera</button>}
      {detail.status === "invited" && <><button name="action" value="resend" onClick={() => prepareOperation(lifecycleOperation, "resend")} disabled={pending}>Skicka igen</button><button name="action" value="revoke" onClick={() => prepareOperation(lifecycleOperation, "revoke")} disabled={pending}>Återkalla inbjudan</button></>}
      {detail.status === "expired" && <><button name="action" value="resend" onClick={() => prepareOperation(lifecycleOperation, "resend")} disabled={pending}>Skicka ny inbjudan</button><button name="action" value="revoke" onClick={() => prepareOperation(lifecycleOperation, "revoke")} disabled={pending}>Återkalla inbjudan</button></>}
    </form>
    {detail.status === "active" && <form action={submit} className="mt-3 flex flex-wrap gap-2"><input type="hidden" name="membershipId" value={detail.id}/><input ref={reRoleOperation} type="hidden" name="operationId"/><input type="hidden" name="action" value="re_role"/><label>Roller<select name="roles" multiple defaultValue={detail.roles} aria-label="Roller"><option value="tenant_admin">Företagsadmin</option><option value="projektledare">Projektledare</option><option value="montor">Montör</option><option value="saljare">Säljare</option><option value="ekonomi">Ekonomi</option></select></label><label>Orsak<input name="reason" required /></label><button onClick={() => prepareOperation(reRoleOperation, "re_role")} disabled={pending}>Ändra roller</button></form>}
    {state.status !== "idle" && <p role={state.status === "error" ? "alert" : "status"}>{state.message}</p>}
    {resource.error ? <div className="mt-6 space-y-3">
      <p role="alert">{resource.error}</p>
      <span className="inline-flex items-center gap-1">
        <Button type="button" aria-disabled={pending || reading} onClick={retryResource}>Försök läsa arbetstid igen</Button>
        <PendingHint pending={reading} label="Läser arbetstid…" />
      </span>
    </div> : <PersonSchedulePanel membershipId={detail.id} inactive={detail.status === "disabled"} profile={resource.profile} defaultSchedule={resource.defaultSchedule} workRoles={resource.workRoles} resourceSaveFailureOnce={resourceSaveFailureOnce}/>}
    <ul className="mt-6 divide-y">{detail.events.map((event) => <li key={event.id} className="py-2">{event.eventType} · {event.createdAt}</li>)}</ul></section><Link className="px-6" href="/admin/users" onNavigate={(event) => {
      if (pending || (!reading && !readInFlight.current)) return;
      // Next admits only ordinary navigation after native modifier/cancellation checks.
      event.preventDefault();
      window.location.assign("/admin/users");
    }}>Tillbaka till användare</Link></>;
}
