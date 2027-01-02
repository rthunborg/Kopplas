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
  const retryArea = useRef<HTMLSpanElement>(null);
  const recoveredArea = useRef<HTMLDivElement>(null);
  const retryFocus = useRef<{ membershipId: string; area: HTMLSpanElement; release: () => void } | null>(null);
  useEffect(() => () => {
    const owned = retryFocus.current;
    retryFocus.current = null;
    owned?.release();
  }, []);
  useEffect(() => {
    const owned = retryFocus.current;
    if (!owned || (reading && !pending && owned.membershipId === detail.id)) return;
    retryFocus.current = null;
    owned.release();
    const target = recoveredArea.current;
    const doc = owned.area.ownerDocument;
    if (pending || resource.error || owned.membershipId !== detail.id || !target?.isConnected ||
      target.ownerDocument !== doc || !doc.hasFocus() || doc.activeElement !== doc.body) return;
    target.focus({ preventScroll: true });
  }, [detail.id, pending, reading, resource.error]);
  useEffect(() => { if (!reading) readInFlight.current = false; }, [reading]);
  function retryResource() {
    if (!resource.error || pending || reading || readInFlight.current) return;
    readInFlight.current = true;
    const previousFocus = retryFocus.current;
    retryFocus.current = null;
    previousFocus?.release();
    const area = retryArea.current;
    if (area && area.ownerDocument.activeElement && area.contains(area.ownerDocument.activeElement)) {
      const doc = area.ownerDocument;
      const cancel = () => {
        if (retryFocus.current !== owned) return;
        retryFocus.current = null;
        release();
      };
      const outsideFocus = (event: FocusEvent) => {
        // Removing the owned button can naturally focus body during commit.
        if (event.target === doc.body && !area.isConnected) return;
        if (!area.contains(event.target as Node | null)) cancel();
      };
      const outsidePointer = (event: PointerEvent) => {
        if (!area.contains(event.target as Node | null)) cancel();
      };
      const release = () => {
        doc.removeEventListener("focusin", outsideFocus, true);
        doc.removeEventListener("pointerdown", outsidePointer, true);
      };
      const owned = { membershipId: detail.id, area, release };
      retryFocus.current = owned;
      doc.addEventListener("focusin", outsideFocus, true);
      doc.addEventListener("pointerdown", outsidePointer, true);
    }
    try { startRead(() => router.refresh()); }
    catch (error) {
      const owned = retryFocus.current;
      retryFocus.current = null;
      owned?.release();
      throw error;
    }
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
    <Button type="button" size="lg" className="mt-3" onClick={() => setShowPermissions((visible) => !visible)} aria-expanded={showPermissions}>Effektiva behörigheter</Button>
    {showPermissions && <section className="mt-3 rounded border p-3" aria-labelledby="effective-permissions-heading"><h2 id="effective-permissions-heading" className="font-semibold">Effektiva behörigheter</h2>{detail.effectivePermissions.length === 0 ? <p>Inga aktiva behörigheter.</p> : <ul>{detail.effectivePermissions.map((grant) => <li key={`${grant.module}:${grant.capability}`}>{grant.moduleLabel} ({grant.wave}) · {grant.capability} — beviljas av {grant.grantingRoles.join(", ")}</li>)}</ul>}</section>}
    <form action={submit} className="mt-4 flex flex-wrap gap-ds-4"><input type="hidden" name="membershipId" value={detail.id}/><input ref={lifecycleOperation} type="hidden" name="operationId" />
      {detail.status === "active" && <><Button type="submit" size="lg" name="action" value="reset" onClick={() => prepareOperation(lifecycleOperation, "reset")} disabled={pending}>Återställ inloggning</Button><Button type="submit" size="lg" name="action" value="disable" onClick={() => prepareOperation(lifecycleOperation, "disable")} disabled={pending}>Inaktivera</Button><Button type="submit" size="lg" name="action" value="end" onClick={() => prepareOperation(lifecycleOperation, "end")} disabled={pending}>Avsluta</Button></>}
      {detail.status === "disabled" && <Button type="submit" size="lg" name="action" value="reactivate" onClick={() => prepareOperation(lifecycleOperation, "reactivate")} disabled={pending}>Återaktivera</Button>}
      {detail.status === "invited" && <><Button type="submit" size="lg" name="action" value="resend" onClick={() => prepareOperation(lifecycleOperation, "resend")} disabled={pending}>Skicka igen</Button><Button type="submit" size="lg" name="action" value="revoke" onClick={() => prepareOperation(lifecycleOperation, "revoke")} disabled={pending}>Återkalla inbjudan</Button></>}
      {detail.status === "expired" && <><Button type="submit" size="lg" name="action" value="resend" onClick={() => prepareOperation(lifecycleOperation, "resend")} disabled={pending}>Skicka ny inbjudan</Button><Button type="submit" size="lg" name="action" value="revoke" onClick={() => prepareOperation(lifecycleOperation, "revoke")} disabled={pending}>Återkalla inbjudan</Button></>}
    </form>
    {detail.status === "active" && <form action={submit} className="mt-3 flex flex-wrap items-end gap-ds-5"><input type="hidden" name="membershipId" value={detail.id}/><input ref={reRoleOperation} type="hidden" name="operationId"/><input type="hidden" name="action" value="re_role"/><label className="grid min-w-0 flex-1 basis-full gap-ds-3 text-label font-medium text-text-primary sm:basis-0">Roller<select name="roles" multiple defaultValue={detail.roles} aria-label="Roller" className="w-full min-w-0 rounded-control border-0 bg-sunken px-ds-5 py-ds-3 font-normal text-body text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"><option value="tenant_admin">Företagsadmin</option><option value="projektledare">Projektledare</option><option value="montor">Montör</option><option value="saljare">Säljare</option><option value="ekonomi">Ekonomi</option></select></label><label className="grid min-w-0 flex-1 basis-full gap-ds-3 text-label font-medium text-text-primary sm:basis-0">Orsak<input name="reason" required className="min-h-control-lg w-full min-w-0 rounded-control border-0 bg-sunken px-ds-5 py-ds-3 font-normal text-body text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink" /></label><Button type="submit" size="lg" onClick={() => prepareOperation(reRoleOperation, "re_role")} disabled={pending}>Ändra roller</Button></form>}
    {state.status !== "idle" && <p role={state.status === "error" ? "alert" : "status"}>{state.message}</p>}
    {resource.error ? <div className="mt-6 space-y-3">
      <p role="alert">{resource.error}</p>
      <span ref={retryArea} className="inline-flex items-center gap-1">
        <Button type="button" aria-disabled={pending || reading} onClick={retryResource}>Försök läsa arbetstid igen</Button>
        <PendingHint pending={reading} label="Läser arbetstid…" />
      </span>
    </div> : <div ref={recoveredArea} role="group" aria-labelledby="resource-schedule-heading" tabIndex={-1}><PersonSchedulePanel membershipId={detail.id} inactive={detail.status === "disabled"} profile={resource.profile} defaultSchedule={resource.defaultSchedule} workRoles={resource.workRoles} resourceSaveFailureOnce={resourceSaveFailureOnce}/></div>}
    <ul className="mt-6 divide-y">{detail.events.map((event) => <li key={event.id} className="py-2">{event.eventType} · {event.createdAt}</li>)}</ul></section><Link className="px-6" href="/admin/users" onNavigate={(event) => {
      if (pending || (!reading && !readInFlight.current)) return;
      // Next admits only ordinary navigation after native modifier/cancellation checks.
      event.preventDefault();
      window.location.assign("/admin/users");
    }}>Tillbaka till användare</Link></>;
}
