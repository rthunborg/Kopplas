"use client";
import { Button } from "@/components/ui/Button";
import { useActionState, useState, type ChangeEvent, type FormEvent } from "react";
import { saveResourceProfileAction, type ResourceActionState } from "@/features/resources/actions";
// Native time controls are minute-granular. The full PostgreSQL value remains in
// the hidden read-model payload and is retained by the server action when unchanged.
function timeForInput(value: string | undefined): string | undefined { return value?.slice(0, 5); }
const WEEKDAYS = ["Måndag", "Tisdag", "Onsdag", "Torsdag", "Fredag", "Lördag", "Söndag"] as const;
const controlClass = "mt-1.5 block min-h-11 w-full min-w-0 max-w-full rounded-full border border-transparent bg-n-050 px-3 py-2 text-sm font-normal tracking-normal text-text-primary normal-case focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink lg:pointer-fine:min-h-[34px] lg:pointer-fine:py-1";
const labelClass = "block min-w-0 text-ds-11 leading-4 font-medium tracking-[0.07em] text-text-tertiary uppercase";
const RESOURCE_INITIAL: ResourceActionState = { status: "idle", message: "" };
export function PersonSchedulePanel({ membershipId, inactive, profile, defaultSchedule, workRoles, resourceSaveFailureOnce }: { readonly membershipId: string; readonly inactive: boolean; readonly profile?: { readonly defaultWorkRoleId: string | null; readonly employmentPercentage: number | null; readonly shifts: readonly { readonly weekday:number;readonly start:string;readonly end:string;readonly breaks:readonly {readonly start:string;readonly end:string}[] }[]; readonly exceptions: readonly { readonly kind:string;readonly date:string;readonly start:string|null;readonly end:string|null }[]; readonly calendarDays: readonly { readonly date:string; readonly variant:string; readonly reductionPercent:number|null }[] } | null; readonly defaultSchedule: readonly { readonly weekday:number;readonly start:string;readonly end:string;readonly breaks:readonly {readonly start:string;readonly end:string}[] }[]; readonly workRoles: readonly { readonly id:string;readonly name:string }[]; readonly resourceSaveFailureOnce: boolean }) {
  const calendarDay = profile?.calendarDays.find((day) => day.variant === "reduced_capacity");
  const retryScenario = resourceSaveFailureOnce;
  const [state, action, pending] = useActionState(saveResourceProfileAction, RESOURCE_INITIAL);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [draftRevision, setDraftRevision] = useState(0);
  const [submission, setSubmission] = useState<{ prior: ResourceActionState; revision: number } | null>(null);
  const currentSuccess = !pending && state.status === "success" && submission !== null
    && state !== submission.prior && submission.revision === draftRevision;
  const unsaved = draftRevision > 0 && !currentSuccess;
  const draftValue = (name: string, fallback?: string | number | null) => draft[name] ?? (fallback === undefined || fallback === null ? "" : String(fallback));
  const retainDraft = (event: FormEvent<HTMLFormElement>) => {
    const values: Record<string, string> = {};
    for (const [name, value] of new FormData(event.currentTarget).entries()) if (typeof value === "string") values[name] = value;
    setDraftRevision(current => current + 1);
    setDraft(values);
  };
  const retainSelectDraft = (event: ChangeEvent<HTMLSelectElement>) => {
    const form = event.currentTarget.form;
    if (!form) return;
    const values: Record<string, string> = {};
    for (const [name, value] of new FormData(form).entries()) if (typeof value === "string") values[name] = value;
    setDraftRevision(current => current + 1);
    setDraft(values);
  };
  return <section className="@container mt-6 min-w-0 rounded-control border border-border-default bg-card p-3 text-text-primary sm:p-4" aria-labelledby="resource-schedule-heading">
    <h2 id="resource-schedule-heading" className="text-ds-17 font-medium tracking-tight">Arbetstid och kapacitet</h2>
    <p data-testid="resource-profile-status" className="mt-1 text-sm">{inactive ? "Inaktiverad" : "Aktiv"}</p>
    <p className="mt-1 text-ds-13 text-text-secondary">Schemat är ett kapacitetsunderlag. Bokning och omfördelning tillkommer senare.</p>
    <form action={action} onReset={(event) => {
      // Every visible field is controlled by the retained draft. React's action
      // auto-reset must not restore a select's older server default after reply.
      event.preventDefault();
    }} onSubmitCapture={() => { setSubmission({ prior: state, revision: draftRevision }); }} onChange={retainDraft} className="mt-4 grid min-w-0 grid-cols-1 gap-x-3.5 gap-y-3 @[32rem]:grid-cols-2"><input type="hidden" name="membershipId" value={membershipId}/><input type="hidden" name="existingSchedule" value={JSON.stringify(profile?.shifts ?? defaultSchedule)}/><input type="hidden" name="existingExceptions" value={JSON.stringify(profile?.exceptions ?? [])}/><input type="hidden" name="existingCalendarDate" value={calendarDay?.date ?? ""}/><input type="hidden" name="resourceSaveFailureOnce" value={retryScenario ? "true" : "false"}/>
      <label className={labelClass}>Standardroll<select className={controlClass} name="defaultWorkRoleId" data-testid="resource-default-work-role" value={draftValue("defaultWorkRoleId", profile?.defaultWorkRoleId)} onChange={retainSelectDraft}><option value="">Ingen standardroll</option>{workRoles.map((role)=><option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
      <label className={labelClass}>Anställningsgrad<input className={controlClass} name="employmentPercentage" type="number" min="1" max="100" value={draftValue("employmentPercentage", profile?.employmentPercentage)}/></label>
      {WEEKDAYS.map((label, offset) => { const weekday = offset + 1; const shift = (profile?.shifts ?? defaultSchedule).find((candidate) => candidate.weekday === weekday); const pause = shift?.breaks[0]; return <fieldset key={weekday} className="col-span-full grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 border-t border-border-default pt-2 @[36rem]:grid-cols-4"><legend className="pr-3 text-ds-13 font-medium text-text-primary">{label}</legend><label className={labelClass}><span className="sr-only">{label} start</span><span aria-hidden="true">Start</span><input className={controlClass} name={`weekday${weekday}Start`} type="time" data-testid={`resource-weekday-${weekday}-start`} value={draftValue(`weekday${weekday}Start`, timeForInput(shift?.start))}/></label><label className={labelClass}><span className="sr-only">{label} slut</span><span aria-hidden="true">Slut</span><input className={controlClass} name={`weekday${weekday}End`} type="time" data-testid={`resource-weekday-${weekday}-end`} value={draftValue(`weekday${weekday}End`, timeForInput(shift?.end))}/></label><label className={labelClass}><span className="sr-only">{label} rast start</span><span aria-hidden="true">Rast start</span><input className={controlClass} name={`weekday${weekday}BreakStart`} type="time" data-testid={`resource-break-${weekday}-start`} value={draftValue(`weekday${weekday}BreakStart`, timeForInput(pause?.start))}/></label><label className={labelClass}><span className="sr-only">{label} rast slut</span><span aria-hidden="true">Rast slut</span><input className={controlClass} name={`weekday${weekday}BreakEnd`} type="time" data-testid={`resource-break-${weekday}-end`} value={draftValue(`weekday${weekday}BreakEnd`, timeForInput(pause?.end))}/></label></fieldset>; })}
      <label className={labelClass}>Personligt undantag<select className={controlClass} name="personExceptionKind" value={draftValue("personExceptionKind", profile?.exceptions[0]?.kind)} onChange={retainSelectDraft}><option value="">Inget</option><option value="absence">Frånvaro</option><option value="sick_leave">Sjukfrånvaro</option><option value="leave">Ledighet</option><option value="training">Utbildning</option><option value="blocked_time">Spärrad tid</option></select></label>
      <label className={labelClass}>Datum för personligt undantag<input className={controlClass} name="personExceptionDate" type="date" data-testid="resource-person-exception-date" value={draftValue("personExceptionDate", profile?.exceptions[0]?.date)}/></label>
      <label className={labelClass}>Start för personligt undantag<input className={controlClass} name="personExceptionStart" type="time" value={draftValue("personExceptionStart", timeForInput(profile?.exceptions[0]?.start ?? undefined))}/></label><label className={labelClass}>Slut för personligt undantag<input className={controlClass} name="personExceptionEnd" type="time" value={draftValue("personExceptionEnd", timeForInput(profile?.exceptions[0]?.end ?? undefined))}/></label>
      <label className={labelClass}>Undantagsdatum<input className={controlClass} name="exceptionDate" type="date" data-testid="resource-exception-date" value={draftValue("exceptionDate", calendarDay?.date)}/></label>
      <label className={labelClass}>Kalenderreduktion (%)<input className={controlClass} name="calendarReduction" type="number" min="1" max="100" data-testid="resource-calendar-day-reduction" value={draftValue("calendarReduction", calendarDay?.reductionPercent)}/></label>
      {state.status === "error" && retryScenario ? <Button size="md" variant="primary" className="col-span-full w-fit max-w-full rounded-full! max-lg:min-h-11 pointer-coarse:min-h-11" type="submit" name="resourceFailureAttempt" value="retry" data-testid="resource-retry-save" disabled={pending}>{pending ? "Sparar…" : "Försök igen"}</Button> : <Button size="md" variant="primary" className="col-span-full w-fit max-w-full rounded-full! max-lg:min-h-11 pointer-coarse:min-h-11" type="submit" name="resourceFailureAttempt" value="initial" data-testid="resource-save" disabled={pending}>{pending ? "Sparar…" : "Spara"}</Button>}
    </form>
    {state.status === "error" && <p data-testid="resource-save-error" role="alert">{state.message}</p>}
    {currentSuccess && <p data-testid="resource-save-status" role="status">{state.message}</p>}
    {unsaved && <p data-testid="resource-unsaved-status" role="status">Du har osparade ändringar.</p>}
  </section>;
}
