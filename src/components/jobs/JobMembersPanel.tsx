"use client";

import { Button } from "@/components/ui/Button";
import { useRef, useState, type FormEvent } from "react";
import {
  assignJobMemberAction, removeJobMemberAction, setJobLeadAction,
  updateJobPlanDatesAction, refetchJobMembersAction,
} from "@/features/jobs/actions";
import { createJobMembersDraft, transitionJobMembersDraft, type JobMembersDraft,
  createJobMemberField, editJobMemberField, receiveJobMemberField, consentJobMemberField, confirmJobMemberField, type JobMemberField } from "@/features/jobs/job-members-domain";
import type { JobMembersProjection } from "@/server/read-models/job-members";

type Operation = "assign" | "remove" | "lead" | "dates";
type Input = {
  commandId: string; jobId: string; expectedState: string;
  personProfileId?: string | null;
  planned_start_date?: string | null; planned_end_date?: string | null;
};
type Fields = {person: JobMemberField<string>; lead: JobMemberField<string>; dates: JobMemberField<{start: string; end: string}>};
function initialFields(projection: JobMembersProjection): Fields {
  return {person: createJobMemberField("", projection.expectedState),
    lead: createJobMemberField(projection.leadPersonProfileId ?? "", projection.expectedState),
    dates: createJobMemberField({start: projection.plannedStartDate ?? "", end: projection.plannedEndDate ?? ""}, projection.expectedState)};
}
function receiveFields(fields: Fields, projection: JobMembersProjection, attempt?: Attempt, consent?: Operation): Fields {
  const token = projection.expectedState;
  const nextLead = projection.leadPersonProfileId ?? "";
  const nextDates = {start: projection.plannedStartDate ?? "", end: projection.plannedEndDate ?? ""};
  const next = {
    person: attempt?.operation === "assign" ? confirmJobMemberField(fields.person, attempt.input.personProfileId ?? "", "", token) : receiveJobMemberField(fields.person, "", token),
    lead: attempt?.operation === "lead" ? confirmJobMemberField(fields.lead, attempt.input.personProfileId ?? "", nextLead, token) : receiveJobMemberField(fields.lead, nextLead, token),
    dates: attempt?.operation === "dates" ? confirmJobMemberField(fields.dates, {start: attempt.input.planned_start_date ?? "", end: attempt.input.planned_end_date ?? ""}, nextDates, token) : receiveJobMemberField(fields.dates, nextDates, token),
  };
  if (consent === "assign") next.person = consentJobMemberField(next.person, "", token);
  if (consent === "lead") next.lead = consentJobMemberField(next.lead, nextLead, token);
  if (consent === "dates") next.dates = consentJobMemberField(next.dates, nextDates, token);
  return next;
}
type Attempt = { operation: Operation; input: Input; draft: JobMembersDraft };
type Lane = {
  pending: boolean; error: string | null; saved: boolean; notice?: string;
  feedbackSource?: "save" | "refresh";
  recovery: "uncertain" | "stale" | "ready" | null;
  attempt: Attempt | null;
};
/** Presentation only: a fresh read never confirms an unsaved change. */
export function JobMemberReadWriteFeedback({state, prefix}: {
  state: Pick<Lane, "pending" | "error" | "feedbackSource" | "recovery" | "attempt">; prefix: string;
}) {
  if (state.pending) return <p role="status" className="text-sm text-text-secondary">{state.feedbackSource === "refresh" ? "Hämtar aktuella uppgifter…" : "Sparar…"}</p>;
  const reference = state.attempt && <p className="mt-2 break-words">Referens: {state.attempt.input.commandId}</p>;
  if (state.feedbackSource === "refresh" && state.recovery === "ready" && !state.error) return <div role="status" data-testid={`${prefix}-read-status`} className="text-sm text-text-secondary">
    <p>Aktuella uppgifter är hämtade. Hämtningen bekräftar inte om ändringen sparades. Kontrollera uppgifterna innan du försöker spara igen.</p>
    {reference}
  </div>;
  if (!state.error) return null;
  return <div role="alert" data-testid={`${prefix}-error`} className="min-w-0 rounded-control border border-risk-dot/30 bg-risk-surface p-3 text-sm text-risk-text [overflow-wrap:anywhere]">
    <p>{state.feedbackSource !== "refresh" && "Inte bekräftat sparat. "}{state.error}</p>
    {reference}
  </div>;
}
const emptyLane: Lane = { pending: false, error: null, saved: false, recovery: null, attempt: null };
const control = "min-h-control-md max-lg:min-h-control-lg w-full min-w-0 max-w-full rounded-control border border-border-default bg-card px-3 py-1 text-ds-13 text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-border-subtle disabled:bg-inset disabled:text-text-disabled";
const action = "max-lg:min-h-control-lg shrink-0 whitespace-normal break-words";
const mutations = { assign: assignJobMemberAction, remove: removeJobMemberAction, lead: setJobLeadAction, dates: updateJobPlanDatesAction };

/** Server projections supply all authority. A lane retains its immutable submission
 * separately from editable fields until a confirmed response resolves the attempt. */
export function JobMembersPanel({ jobId, initial }: { jobId: string; initial: JobMembersProjection }) {
  const [projection, setProjection] = useState(initial);
  const [receivedInitial, setReceivedInitial] = useState(initial);
  const [fields, setFields] = useState(() => initialFields(initial));
  const lock = useRef(false);
  const [crew, setCrew] = useState<Lane>(emptyLane);
  const [dates, setDates] = useState<Lane>(emptyLane);
  // React's guarded render adjustment keeps replacement server props from showing
  // stale pristine controls for a paint; dirty values retain their original token.
  if (receivedInitial !== initial) {
    setReceivedInitial(initial);
    setProjection(initial);
    setFields((current) => receiveFields(current, initial));
  }
  const person = fields.person.value, lead = fields.lead.value;
  const {start, end} = fields.dates.value;
  const busy = crew.pending || dates.pending;
  const canAssign = Boolean(person) && projection.eligiblePeople.some((p) => p.id === person)
    && !projection.members.some((m) => m.personProfileId === person);
  const receive = (next: JobMembersProjection, attempt?: Attempt, consent?: Operation) => {
    setProjection(next); setFields((current) => receiveFields(current, next, attempt, consent));
  };
  const baseline = (operation: Operation) => operation === "assign" ? fields.person.expectedState
    : operation === "lead" ? fields.lead.expectedState : operation === "dates" ? fields.dates.expectedState : projection.expectedState;

  async function send(attempt: Attempt, lane: "crew" | "dates") {
    if (lock.current) return;
    lock.current = true;
    const update = lane === "crew" ? setCrew : setDates;
    update((old) => ({ ...old, pending: true, error: null, saved: false, attempt, feedbackSource: "save" }));
    try {
      const result = await mutations[attempt.operation](attempt.input);
      if (result.ok) {
        receive(result.projection, attempt);
        const newerDraft = attempt.operation === "dates"
          ? (start || null) !== attempt.input.planned_start_date || (end || null) !== attempt.input.planned_end_date
          : attempt.operation === "lead" ? (lead || null) !== attempt.input.personProfileId
          : attempt.operation === "assign" && person !== attempt.input.personProfileId;
        update({ ...emptyLane, saved: true, ...(newerDraft ? { notice: "Det tidigare försöket är bekräftat sparat. Dina nya ändringar finns kvar som osparat utkast." } : {}) });
      } else {
        const stale = result.code === "PREVIEW_STALE" || result.code === "STALE_STATE" || result.code === "STALE" || result.code === "CONFLICT";
        const uncertain = result.code === "SERVER_ERROR";
        update({ pending: false, saved: false, feedbackSource: "save", error: result.message,
          recovery: stale ? "stale" : uncertain ? "uncertain" : null,
          attempt: stale || uncertain ? { ...attempt, draft: transitionJobMembersDraft(attempt.draft, { type: stale ? "stale" : "uncertain", commandId: attempt.input.commandId }) } : null });
      }
    } catch {
      update({ pending: false, saved: false, feedbackSource: "save", error: "Sparandet kunde inte bekräftas. Dina uppgifter finns kvar.", recovery: "uncertain", attempt: { ...attempt, draft: transitionJobMembersDraft(attempt.draft, { type: "uncertain", commandId: attempt.input.commandId }) } });
    } finally { lock.current = false; }
  }

  function submit(operation: Operation, fields: Omit<Input, "commandId" | "jobId" | "expectedState">, lane: "crew" | "dates") {
    const state = lane === "crew" ? crew : dates;
    if (lock.current || state.recovery) return;
    const commandId = crypto.randomUUID();
    const input = { commandId, jobId, expectedState: baseline(operation), ...fields };
    const operationName = operation === "lead" ? "set-lead" : operation === "dates" ? "planned-dates" : operation;
    const draft = transitionJobMembersDraft(createJobMembersDraft(operationName, input), { type: "submit", commandId });
    void send({ operation, input: draft.submission!.input as Input, draft }, lane);
  }

  async function refetch(lane: "crew" | "dates") {
    if (lock.current) return;
    lock.current = true;
    const update = lane === "crew" ? setCrew : setDates;
    update((old) => ({ ...old, pending: true, saved: false, error: null, feedbackSource: "refresh" }));
    try {
      const result = await refetchJobMembersAction(jobId);
      if (result.ok) {
        receive(result.projection, undefined, (lane === "crew" ? crew : dates).attempt?.operation);
        update((old) => ({ ...old, pending: false, recovery: "ready", error: null }));
      } else update((old) => ({ ...old, pending: false, error: result.message }));
    } catch { update((old) => ({ ...old, pending: false, error: "Aktuella uppgifter kunde inte hämtas. Försök igen." })); }
    finally { lock.current = false; }
  }

  function retry(lane: "crew" | "dates") {
    const state = lane === "crew" ? crew : dates;
    if (!state.attempt || busy || state.recovery === "stale" || (state.recovery === "ready" && state.attempt.operation === "assign" && !canAssign)) return;
    const previous = state.attempt;
    // An uncertain transport replays exactly the same command and payload.
    // A stale command can only become a new attempt after explicit server refetch.
    const next = state.recovery === "ready" ? { ...previous, input: {
      ...previous.input, commandId: crypto.randomUUID(), expectedState: baseline(previous.operation),
      ...(previous.operation === "dates" ? { planned_start_date: start || null, planned_end_date: end || null } : {}),
      ...(previous.operation === "lead" ? { personProfileId: lead || null } : {}),
      ...(previous.operation === "assign" ? { personProfileId: person } : {}),
    } } : previous;
    let draft = previous.draft;
    if (state.recovery === "ready") {
      draft = transitionJobMembersDraft(draft, { type: "refetched", current: { expectedState: baseline(previous.operation) } });
      draft = transitionJobMembersDraft(draft, { type: "edit", input: next.input });
      draft = transitionJobMembersDraft(draft, { type: "submit", commandId: next.input.commandId });
    } else draft = transitionJobMembersDraft(draft, { type: "retry" });
    void send({ ...next, draft, input: draft.submission!.input as Input }, lane);
  }

  function feedback(state: Lane, lane: "crew" | "dates") {
    const prefix = lane === "crew" ? "job-members" : "job-plan-dates";
    return <>
      <JobMemberReadWriteFeedback state={state} prefix={prefix} />
      {state.recovery && <div className="flex min-w-0 flex-wrap items-start gap-2 [&>p]:basis-full [&>p]:[overflow-wrap:anywhere]">
        {(state.recovery === "stale" || state.recovery === "ready") && <Button type="button" data-testid={`${prefix}-refetch`} disabled={busy} className={action} onClick={() => void refetch(lane)}>Hämta aktuella uppgifter</Button>}
        <Button type="button" data-testid={`${prefix}-retry`} disabled={busy || state.recovery === "stale" || (state.recovery === "ready" && state.attempt?.operation === "assign" && !canAssign)} className={action} onClick={() => retry(lane)}>Försök spara igen</Button>
        {state.recovery === "uncertain" && <p className="text-sm text-text-secondary">Försöket skickar samma ändring igen. Nya fältändringar finns kvar som utkast.</p>}
        {state.recovery === "ready" && <p className="text-sm text-text-secondary">Aktuell arbetsledare: {projection.members.find((member) => member.personProfileId === projection.leadPersonProfileId)?.label ?? "Ingen"}. Aktuella datum: {projection.plannedStartDate ?? "—"} – {projection.plannedEndDate ?? "—"}.</p>}
      </div>}
      {state.saved && <p role="status" data-testid={`${prefix}-save-status`} className="text-sm text-text-primary">{state.notice ?? (lane === "crew" ? "Medlemsändringen är sparad." : "Datumen är sparade.")}</p>}
    </>;
  }

  function editCrew() { setCrew((old) => ({ ...old, saved: false })); }
  function editDates() { setDates((old) => ({ ...old, saved: false })); }
  function saveDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit("dates", { planned_start_date: start || null, planned_end_date: end || null }, "dates");
  }

  return <section data-testid="job-members-panel" aria-label="Jobbets medlemmar och planering" className={`grid min-w-0 items-start gap-4 text-ds-13 ${projection.canUpdatePlannedDates ? "grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))]" : "grid-cols-1"}`}>
    <div className="@container/crew flex min-w-0 flex-col gap-4 rounded-card border border-border-subtle bg-card p-4 lg:p-5" aria-busy={crew.pending}>
      <h2 className="text-section font-medium text-text-primary">Medlemmar och arbetsledare</h2>
      {projection.members.length === 0 ? <p className="text-sm text-text-secondary">Inga medlemmar ännu.</p> : <ul className="flex min-w-0 flex-col gap-3">
        {projection.members.map((member) => <li key={member.id} data-testid={`job-member-${member.personProfileId}`} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border-subtle py-3">
          <div className="min-w-0 flex-1 basis-40"><p className="[overflow-wrap:anywhere] font-medium text-text-primary">{member.label}</p><p className="text-sm text-text-secondary">{member.designation === "arbetsledare" ? "Arbetsledare" : "Medlem"}</p></div>
          {projection.canManageCrew && (member.designation !== "arbetsledare" || projection.canSetLead) && <Button type="button" variant="ghost" className={action} disabled={busy || Boolean(crew.recovery)} onClick={() => submit("remove", { personProfileId: member.personProfileId }, "crew")}>Ta bort medlem</Button>}
        </li>)}
      </ul>}
      {projection.canManageCrew && <div className="flex min-w-0 flex-col gap-2 @min-[25rem]/crew:flex-row @min-[25rem]/crew:items-end">
        <label className="flex min-w-0 flex-col gap-1 text-ds-13 @min-[25rem]/crew:flex-1">Lägg till person<select className={control} value={person} disabled={busy} onChange={(event) => { setFields((old) => ({...old, person: editJobMemberField(old.person, event.target.value)})); editCrew(); }}>
          <option value="">Välj person…</option>
          {person && !canAssign && <option value={person} disabled>Tidigare val (välj en aktuell person)</option>}
          {projection.eligiblePeople.filter((candidate) => !projection.members.some((member) => member.personProfileId === candidate.id)).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label}</option>)}
        </select></label>
        <Button type="button" className={action} disabled={busy || !canAssign || Boolean(crew.recovery)} onClick={() => submit("assign", { personProfileId: person }, "crew")}>Lägg till medlem</Button>
      </div>}
      {projection.canSetLead && <div className="flex min-w-0 flex-col gap-2 @min-[25rem]/crew:flex-row @min-[25rem]/crew:items-end">
        <label className="flex min-w-0 flex-col gap-1 text-ds-13 @min-[25rem]/crew:flex-1">Ansvarig arbetsledare<select className={control} value={lead} disabled={busy} onChange={(event) => { setFields((old) => ({...old, lead: editJobMemberField(old.lead, event.target.value)})); editCrew(); }}>
          <option value="">Ingen arbetsledare</option>
          {projection.members.filter((member) => projection.eligiblePeople.some((candidate) => candidate.id === member.personProfileId)).map((member) => <option key={member.id} value={member.personProfileId}>{member.label}</option>)}
          {lead && !projection.members.some((member) => member.personProfileId === lead && projection.eligiblePeople.some((candidate) => candidate.id === lead)) && <option value={lead}>Tidigare val (kontrollera ändringen)</option>}
        </select></label>
        <Button type="button" variant="primary" className={action} disabled={busy || Boolean(crew.recovery)} onClick={() => submit("lead", { personProfileId: lead || null }, "crew")}>Spara arbetsledare</Button>
      </div>}
      {feedback(crew, "crew")}
    </div>
    {projection.canUpdatePlannedDates && <form onSubmit={saveDates} data-testid="job-planned-dates-form" aria-busy={dates.pending} className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,max(12rem,45%)),1fr))] items-end gap-3 rounded-card border border-border-subtle bg-card p-4 lg:p-5 [&>button]:col-span-full [&>[role]]:col-span-full [&>div]:col-span-full">
      <h3 className="text-section font-medium text-text-primary col-span-full">Planerade datum</h3>
      <label className="flex min-w-0 flex-col gap-1 text-ds-13">Planerat startdatum<input type="date" className={control} value={start} disabled={busy} onChange={(event) => { setFields((old) => ({...old, dates: editJobMemberField(old.dates, {...old.dates.value, start: event.target.value})})); editDates(); }} /></label>
      <label className="flex min-w-0 flex-col gap-1 text-ds-13">Planerat slutdatum<input type="date" className={control} value={end} disabled={busy} onChange={(event) => { setFields((old) => ({...old, dates: editJobMemberField(old.dates, {...old.dates.value, end: event.target.value})})); editDates(); }} /></label>
      <Button type="submit" variant="primary" className={action} disabled={busy || Boolean(dates.recovery)}>Spara datum</Button>
      {feedback(dates, "dates")}
    </form>}
  </section>;
}
