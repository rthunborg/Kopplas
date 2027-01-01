"use client";
import { useRef, useState } from "react";
import { Dialog } from "@/components/crm/Dialog";
import { readTimeReportsAction } from "@/features/time-reports/actions";
import { formatReportMinutes, reportWeekStart, shiftReportDate } from "@/features/time-reports/domain";
import { currentTimeReportResponse } from "@/features/time-reports/action-state";
import { isReportDate } from "@/features/time-reports/validation";
import type { TimeReport, TimeReportQuery, TimeReportReadResult } from "@/features/time-reports/types";
import { PersonalTimesheet, TimeReportLinks } from "./PersonalTimesheet";
import { TimeReportEntry } from "./TimeReportEntry";
import { TimeReportReview } from "./TimeReportReview";
const navigationButton = "inline-flex min-h-control-lg shrink-0 items-center justify-center rounded-full border border-border-strong bg-card px-3 text-label font-medium text-text-primary hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-60 sm:pointer-fine:min-h-control-md";
const filterField = "min-h-control-lg w-full min-w-0 rounded-full bg-sunken px-3 text-body text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:pointer-fine:min-h-control-md";
const modeTab = "min-h-control-lg rounded-full px-4 text-label font-medium text-text-secondary hover:bg-n-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-selected:bg-ink aria-selected:text-white sm:pointer-fine:min-h-control-md";

export function TimeReportWorkspace({initial,initialQuery,readAction=readTimeReportsAction}:{readonly initial:TimeReportReadResult;readonly initialQuery:TimeReportQuery;readonly readAction?:(query:TimeReportQuery)=>Promise<TimeReportReadResult>}) {

 const [pending,setPending]=useState<"refresh" | "replace" | null>(null);
 const [result,setResult]=useState(initial),[query,setQuery]=useState(initialQuery),[selected,setSelected]=useState<TimeReport|null>(null),[reviewBusy,setReviewBusy]=useState(false),[,setReviewDirty]=useState(false),sequence=useRef(0);

 const [authority,setAuthority]=useState(initial.ok?initial.data:null);
 const [accessDenied,setAccessDenied]=useState(!initial.ok&&initial.code==="ACCESS_DENIED");
 const [entryAdmitted,setEntryAdmitted]=useState(initial.ok&&initial.data.canReportOwn);
 const initialEntryActor=initial.ok&&initial.data.canReportOwn?initial.data.userId:null;
 const entryActor=useRef(initialEntryActor),ownChecking=useRef(false);
 const [entryActorForView,setEntryActorForView]=useState(initialEntryActor);
 const [selectionView,setSelectionView]=useState<{reviewer:boolean}|null>(null);
 const [readGeneration,setReadGeneration]=useState(0);
 const selection=useRef<{report:TimeReport;reviewer:boolean;actorId:string}|null>(null);
 const [selectedDenied,setSelectedDenied]=useState(false);
 const [reconciliation,setReconciliation]=useState<{report:TimeReport;sequence:number}|null>(null);
 const reviewBusyRef=useRef(false),reviewDirtyRef=useRef(false);
 function busyChange(value:boolean){reviewBusyRef.current=value;setReviewBusy(value);}
 function dirtyChange(value:boolean){reviewDirtyRef.current=value;setReviewDirty(value);}
 function selectReport(report:TimeReport){
  selection.current={report,reviewer:query.mode==="review"&&!!authority?.canReview,actorId:authority?.userId??""};
  setSelectionView({reviewer:query.mode==="review"&&!!authority?.canReview});
  setSelectedDenied(false);setReconciliation(null);setSelected(report);
 }
 function receive(read:TimeReportReadResult){
  setResult(read);
  if(read.ok){
   setAuthority(read.data);setAccessDenied(false);
   if(read.data.canReportOwn&&entryActor.current===null){entryActor.current=read.data.userId;setEntryActorForView(read.data.userId);setEntryAdmitted(true);}
   if(selection.current&&(read.data.userId!==selection.current.actorId||(selection.current.reviewer&&!read.data.canReview)))setSelectedDenied(true);
  }else if(read.code==="ACCESS_DENIED"){
   setAuthority(null);setAccessDenied(true);setReconciliation(null);
   if(selection.current)setSelectedDenied(true);
  }
 }

 const week=query.weekStart??query.week??(initial.ok?initial.data.weekStart:""),review=query.mode==="review";

 const refreshing = pending === "refresh" && result.ok && initial.ok
   && result.data.userId === initial.data.userId && result.data.weekStart === week
   && (!review || result.data.canReview);

 async function load(next: TimeReportQuery = query, intent: "replace" | "refresh" = "replace") {
   const current = ++sequence.current;
   setReadGeneration(current);setReconciliation(null);
   setQuery(next);
   // Uppdatera must never reveal the previous selection during a scope change or post-save read.
   setPending(previous => previous === "replace" ? "replace" : intent);
   try {
     const read = await readAction(next);
     if (currentTimeReportResponse(sequence.current, current)) {
       receive(read);
     }
   } catch {
     if (currentTimeReportResponse(sequence.current, current)) {
       setResult({ok:false,status:"error",code:"READ_FAILED"});
     }
   } finally {
     if (currentTimeReportResponse(sequence.current, current)) setPending(null);
   }
 }

 function refresh(){selection.current=null;setSelectionView(null);setSelected(null);setSelectedDenied(false);setReconciliation(null);dirtyChange(false);busyChange(false);void load();}

 async function checkOwnAccess(signal:AbortSignal):Promise<"current"|"unavailable"|"superseded">{
  if(signal.aborted||ownChecking.current)return "superseded";
  ownChecking.current=true;
  const current=++sequence.current,next:TimeReportQuery={weekStart:week,mode:"own"};
  setReadGeneration(current);
  setQuery(next);setPending("replace");setReconciliation(null);
  try{
   const read=await readAction(next);
   if(signal.aborted||!currentTimeReportResponse(sequence.current,current))return "superseded";
   receive(read);
   return read.ok&&read.data.userId===entryActor.current&&read.data.canReportOwn?"current":"unavailable";
  }catch{
   if(signal.aborted||!currentTimeReportResponse(sequence.current,current))return "superseded";
   setResult({ok:false,status:"error",code:"READ_FAILED"});return "unavailable";
  }finally{ownChecking.current=false;if(currentTimeReportResponse(sequence.current,current))setPending(null);}
 }

 async function checkSelectedAccess(signal:AbortSignal):Promise<"current"|"changed"|"unavailable"|"superseded">{
  const owner=selection.current;
  if(!owner)return "superseded";
  const current=++sequence.current;
  setReadGeneration(current);
  const next:TimeReportQuery={weekStart:reportWeekStart(owner.report.date),mode:owner.reviewer?"review":"own",...(owner.reviewer?{personId:owner.report.userId}:{})};
  setPending("replace");setReconciliation(null);
  try{
   const read=await readAction(next);
   if(signal.aborted||selection.current!==owner||!currentTimeReportResponse(sequence.current,current))return "superseded";
   if(!read.ok){receive(read);return "unavailable";}
   const allowed=read.data.userId===owner.actorId&&(owner.reviewer?read.data.canReview:read.data.canReportOwn&&read.data.userId===owner.report.userId);
   const matches=read.data.reports.filter(report=>report.id===owner.report.id&&report.userId===owner.report.userId);
   if(!allowed||matches.length!==1)return "unavailable";
   if(owner.reviewer)setReconciliation({report:owner.report,sequence:current});
   const fresh=matches[0];
   const fields=[...new Set([...Object.keys(owner.report),...Object.keys(fresh)])] as Array<keyof TimeReport>;
   if(fields.every(field=>fresh[field]===owner.report[field])){setSelectedDenied(false);return "current";}
   return "changed";
  }catch{return signal.aborted||selection.current!==owner||!currentTimeReportResponse(sequence.current,current)?"superseded":"unavailable";}
  finally{if(currentTimeReportResponse(sequence.current,current))setPending(null);}
 }


 return <main className="mx-auto max-w-6xl min-w-0 space-y-5 p-4 text-text-primary sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-title font-medium">Tidrapporter</h1>{entryAdmitted&&<TimeReportEntry accessDenied={accessDenied||!authority?.canReportOwn||authority.userId!==entryActorForView} onCheckAccess={checkOwnAccess} jobs={result.ok?result.data.jobs:[]} bookings={result.ok?result.data.bookings:[]} onSaved={()=>void load()}/>}</div>

  {accessDenied&&selected===null&&<button type="button" className={navigationButton} disabled={pending!==null} onClick={()=>void checkOwnAccess(new AbortController().signal)}>Kontrollera åtkomst till min vecka</button>}

  {authority?.canReview&&<nav role="tablist" aria-label="Tidrapportläge" className="inline-flex max-w-full items-center gap-1 rounded-full bg-sunken p-1"><button type="button" role="tab" aria-selected={!review} className={modeTab} onClick={()=>void load({weekStart:week,mode:"own"})}>Min vecka</button><button type="button" role="tab" aria-selected={review} className={modeTab} onClick={()=>void load({weekStart:week,mode:"review"})}>Granska</button></nav>}

  <div className="flex flex-wrap items-end gap-x-3 gap-y-2"><label className="space-y-1"><span className="block text-caption uppercase tracking-wide text-text-secondary">Vecka</span><input type="date" className={filterField} value={week} onChange={event=>{if(isReportDate(event.target.value))return load({...query,week:undefined,weekStart:reportWeekStart(event.target.value)});}}/></label><button type="button" disabled={!week} className={navigationButton} onClick={()=>void load({...query,week:undefined,weekStart:shiftReportDate(week,-7)})}>Föregående vecka</button><button type="button" disabled={!week} className={navigationButton} onClick={()=>void load({...query,week:undefined,weekStart:shiftReportDate(week,7)})}>Nästa vecka</button>
    <button type="button" className={navigationButton} onClick={()=>void load(query, "refresh")}>Uppdatera</button>
    <span role="status" className="min-h-10 min-w-0 flex-[1_0_8.5rem] self-center break-words text-label text-text-secondary">{refreshing ? "Uppdaterar tidrapporter…" : null}</span>
  </div>

  {review&&authority?.canReview&&<div className="grid gap-3 sm:grid-cols-2"><label className="min-w-0 space-y-1"><span className="block text-caption uppercase tracking-wide text-text-secondary">Person</span><select aria-label="Person" className={filterField} value={query.personId??""} onChange={event=>void load({...query,personId:event.target.value||undefined})}><option value="">Alla personer</option>{(result.ok?result.data.people:authority.people).map(person=><option key={person.id} value={person.id}>{person.label}</option>)}</select></label><label className="min-w-0 space-y-1"><span className="block text-caption uppercase tracking-wide text-text-secondary">Jobb</span><select aria-label="Jobb" className={filterField} value={query.jobId??""} onChange={event=>void load({...query,jobId:event.target.value||undefined})}><option value="">Alla jobb och utan jobb</option>{(result.ok?result.data.jobs:authority.jobs).map(job=><option key={job.id} value={job.id}>{job.label}</option>)}</select></label></div>}

  {pending && !refreshing ?<p role="status">Läser tidrapporter…</p>:review?(result.ok?<section aria-label="Granska tidrapporter" className="space-y-4"><p className="flex flex-wrap items-baseline gap-2 rounded-card bg-sunken px-4 py-3 text-body font-medium">Rapporterat i urvalet: <span className="text-heading font-medium tabular-nums" data-testid="time-report-review-total">{formatReportMinutes(result.data.totalMinutes)}</span></p><div className="grid gap-3 sm:grid-cols-2"><div className="min-w-0 rounded-card bg-sunken p-4"><h2 className="mb-2 text-caption uppercase tracking-wide text-text-secondary">Per person</h2><ul className="space-y-1 text-body">{result.data.byPerson.map(row=><li key={row.userId}>{result.data.people.find(person=>person.id===row.userId)?.label??`Person ${row.userId.slice(0,8)}`}: <span data-testid={`time-report-person-total-${row.userId}`}>{formatReportMinutes(row.minutes)}</span></li>)}</ul></div><div className="min-w-0 rounded-card bg-sunken p-4"><h2 className="mb-2 text-caption uppercase tracking-wide text-text-secondary">Per jobb</h2><ul className="space-y-1 text-body">{result.data.byJob.map(row=><li key={row.jobId??"unlinked"}>{row.jobId?result.data.jobs.find(job=>job.id===row.jobId)?.label??"Jobb":"Utan jobb"}: <span data-testid={row.jobId?`time-report-job-total-${row.jobId}`:"time-report-unlinked-total"}>{formatReportMinutes(row.minutes)}</span></li>)}</ul></div></div>{result.data.reports.length===0?<p>Inga tidrapporter i urvalet.</p>:<ul className="divide-y divide-border-subtle rounded-card bg-sunken">{result.data.reports.map(report=><li key={report.id} data-testid={`time-report-row-${report.id}`} className="grid min-w-0 gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] sm:items-center"><p className="min-w-0 break-words text-body font-medium">{report.personLabel??result.data.people.find(person=>person.id===report.userId)?.label??"Person"} · {report.date} · {formatReportMinutes(report.minutes)}</p><TimeReportLinks report={report}/><button type="button" className={`${navigationButton} justify-self-start sm:justify-self-end`} disabled={refreshing} onClick={()=>selectReport(report)}>Granska</button></li>)}</ul>}</section>:<PersonalTimesheet result={result} weekStart={week} onRetry={()=>void load()}/>):<PersonalTimesheet result={result} weekStart={week} onRetry={()=>void load()} onReport={selectReport}/>}

  <Dialog open={selected!==null} title={(selected!==null?selectionView?.reviewer:review)?"Granska tidrapport":"Tidrapport"} variant="sheet" busy={reviewBusy} onClose={()=>{if(!reviewBusyRef.current&&(!reviewDirtyRef.current||window.confirm("Du har osparade ändringar. Lämna utan att spara?"))){selection.current=null;setSelectionView(null);setSelected(null);setSelectedDenied(false);setReconciliation(null);dirtyChange(false);}}}>{selected&&<TimeReportReview key={selected.id} report={selected} canReview={!!selectionView?.reviewer} accessDenied={selectedDenied} canReconcile={reconciliation?.report===selected&&reconciliation.sequence===readGeneration} onCheckAccess={checkSelectedAccess} onSaved={()=>void load()} onRefresh={refresh} onBusyChange={busyChange} onDirtyChange={dirtyChange}/>}</Dialog>

 </main>;

}

