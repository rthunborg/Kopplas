"use client";
import { useEffect, useRef, useState } from "react";
import { annotateTimeReportAction } from "@/features/time-reports/actions";
import { formatReportMinutes, reportedBookedDelta } from "@/features/time-reports/domain";
import { annotationOutcomeAfter, timeReportNavigationAllowed } from "@/features/time-reports/action-state";
import { normalizeReportNote } from "@/features/time-reports/validation";
import type { AnnotationInput, TimeReport, TimeReportMutationResult } from "@/features/time-reports/types";
import { TimeReportLinks } from "./PersonalTimesheet";
import { timeReportButtonClass, timeReportFieldClass } from "./TimeReportForm";
type ReviewReport=Pick<TimeReport,"id"|"date"|"minutes"|"bookedMinutesAtFiling"|"bookingId"|"jobId"|"status"|"note"|"reviewNote"|"reviewRevision">&Partial<TimeReport>;
export function TimeReportReview({report,canReview,onAnnotate,onSaved,onRefresh,onBusyChange,onDirtyChange,accessDenied=false,onCheckAccess,canReconcile=false}:{readonly report:ReviewReport;readonly canReview:boolean;readonly onAnnotate?:(input:AnnotationInput)=>Promise<TimeReportMutationResult>|void;readonly onSaved?:()=>void;readonly onRefresh?:()=>void;readonly onBusyChange?:(busy:boolean)=>void;readonly onDirtyChange?:(dirty:boolean)=>void;readonly accessDenied?:boolean;readonly canReconcile?:boolean;readonly onCheckAccess?:(signal:AbortSignal)=>Promise<"current"|"changed"|"unavailable"|"superseded">}) {
 const [note,setNote]=useState(report.reviewNote??""),[state,setState]=useState<{status:string;message?:string;hasUnknownOutcome?:boolean}>({status:"draft"}),outcome=useRef<{status:string;hasUnknownOutcome?:boolean}>({status:"draft"}),attempt=useRef<AnnotationInput|null>(null),busy=useRef(false);
 useEffect(()=>{const guard=(event:BeforeUnloadEvent)=>{if(state.status==="pending"||state.status==="unknown"||(state.status!=="confirmed"&&note!==(report.reviewNote??""))){event.preventDefault();}};window.addEventListener("beforeunload",guard);return()=>window.removeEventListener("beforeunload",guard);},[state.status,note,report.reviewNote]);
 const [checkingAccess,setCheckingAccess]=useState(false),[accessMessage,setAccessMessage]=useState("");
 const accessRead=useRef<AbortController|null>(null),accessChecking=useRef(false),mounted=useRef(true),retryChecked=useRef(false);
 const [reviewOwner]=useState(canReview),[retryCheckAvailable,setRetryCheckAvailable]=useState(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;accessRead.current?.abort();};},[]);
 const localDraft=state.status!=="confirmed"&&note!==(report.reviewNote??"");
 const retryDenied=accessDenied&&(!canReconcile||!retryCheckAvailable);
 async function checkAccess(){
  if(!onCheckAccess||busy.current||accessChecking.current)return;
  const controller=new AbortController(),ownerAttempt=attempt.current,ownerOutcome=outcome.current;
  accessRead.current?.abort();accessRead.current=controller;retryChecked.current=false;setRetryCheckAvailable(false);accessChecking.current=true;setCheckingAccess(true);
  try{const checked=await onCheckAccess(controller.signal);
   if(!mounted.current||controller.signal.aborted||attempt.current!==ownerAttempt||outcome.current!==ownerOutcome)return;
   retryChecked.current=checked==="current"||checked==="changed";setRetryCheckAvailable(checked==="current"||checked==="changed");
   setAccessMessage(checked==="changed"?"Tidrapporten har ändrats. Läs in aktuella uppgifter innan du redigerar.":checked==="current"?"Åtkomsten är kontrollerad. Inget försök har skickats.":"Åtkomsten kunde inte bekräftas. Försök kontrollera igen.");
  }catch{if(mounted.current&&!controller.signal.aborted)setAccessMessage("Åtkomsten kunde inte bekräftas. Försök kontrollera igen.");}
  finally{if(mounted.current){accessChecking.current=false;setCheckingAccess(false);}}
 }
 function adoptCurrent(){
  if(!onRefresh||busy.current||!timeReportNavigationAllowed({status:outcome.current.status,dirty:outcome.current.status!=="confirmed"&&note!==(report.reviewNote??"")},()=>window.confirm("Du har osparade ändringar. Lämna utan att spara?")))return;
  onRefresh();
 }
 const locked=["pending","unknown","confirmed","refresh-required"].includes(state.status),delta=reportedBookedDelta(report);
 async function save(retry=false){if(busy.current||accessChecking.current||(accessDenied&&(!retry||!canReconcile||!retryChecked.current)))return;if(accessDenied&&retry){retryChecked.current=false;setRetryCheckAvailable(false);}if(!retry){if(attempt.current)return;const normalized=normalizeReportNote(note);if(!normalized.ok){setState({status:"error",message:"Anteckningen får ha högst 2 000 tecken."});return;}attempt.current=Object.freeze({attemptId:crypto.randomUUID(),reportId:report.id,expectedRevision:report.reviewRevision,note:normalized.value});}
  if(!attempt.current)return;busy.current=true;onBusyChange?.(true);outcome.current=annotationOutcomeAfter(outcome.current,"pending");setState(outcome.current);
  function settle(event:"success"|"unknown"|"stale"|"rejected",message?:string){accessRead.current?.abort();outcome.current=annotationOutcomeAfter(outcome.current,event);setState({...outcome.current,message});if(outcome.current.status==="error"||outcome.current.status==="refresh-required")attempt.current=null;}
  try {const result=await(onAnnotate??annotateTimeReportAction)(attempt.current);
   if(!result){settle("rejected","Anteckningen kunde inte bekräftas.");return;}
   if(result.status==="success"){settle("success");onDirtyChange?.(false);try{onSaved?.();}catch{}}
   else if(result.uncertain)settle("unknown",result.message);
   else if(result.code==="COMMAND_CONFLICT")settle("stale","Noteringen har ändrats eller försöket är inaktuellt. Läs in tidrapporten igen.");
   else settle("rejected",result.message);
  }catch{settle("unknown","Anslutning krävs. Samma notering måste bekräftas innan den ändras.");}finally{busy.current=false;onBusyChange?.(outcome.current.status==="unknown");}
 }
 function guardNavigation(event:React.MouseEvent<HTMLAnchorElement>){if(!timeReportNavigationAllowed({status:outcome.current.status,dirty:state.status!=="confirmed"&&note!==(report.reviewNote??"")},()=>window.confirm("Du har osparade ändringar. Lämna utan att spara?")))event.preventDefault();}

 return <section className="space-y-4" aria-label="Tidrapport">{!accessDenied&&<><p>{report.personLabel??"Tidrapport"} · <time dateTime={report.date}>{report.date}</time></p><p className="font-medium">Rapporterad · {formatReportMinutes(report.minutes)}</p>{report.note&&<p className="break-words whitespace-pre-wrap">{report.note}</p>}<TimeReportLinks report={report} onNavigate={guardNavigation}/>
  {report.bookedMinutesAtFiling!==null&&<div className="rounded-md border border-zinc-200 p-3"><p><span>Bokad tid vid rapportering</span>: <span data-testid="time-report-booked-at-filing">{formatReportMinutes(report.bookedMinutesAtFiling)}</span></p><p className={delta===0?"text-sm":"text-sm font-medium text-amber-900"}>Skillnad för denna rapport mot bokat vid rapportering: <span data-testid="time-report-booked-delta">{delta!>0?"+":delta!<0?"−":""}{formatReportMinutes(Math.abs(delta!))}</span></p></div>}
  {report.reviewedAt&&state.status!=="confirmed"&&<p data-testid="time-report-review-attribution" className="text-sm text-zinc-600">Antecknad av {report.reviewedBy??"granskare"} · <time dateTime={report.reviewedAt}>{new Date(report.reviewedAt).toLocaleString("sv-SE",{timeZone:"Europe/Stockholm"})}</time> · version {report.reviewRevision}</p>}
  </>}{(canReview||(accessDenied&&reviewOwner))?<form className="space-y-3" onSubmit={event=>{event.preventDefault();if(!locked&&!accessDenied)return save();}}><label className="block space-y-1"><span>{accessDenied?(localDraft?"Lokalt osparat utkast":"Sparad granskningsanteckning visas inte"):"Granskningsanteckning"}</span><textarea aria-label="Granskningsanteckning" rows={4} maxLength={2000} disabled={locked||accessDenied} className={timeReportFieldClass} value={accessDenied&&!localDraft?"":note} onChange={event=>{if(!accessDenied&&!attempt.current){setNote(event.target.value);onDirtyChange?.(event.target.value!==(report.reviewNote??""));}}}/></label><p className="text-sm text-zinc-600">En tom anteckning rensar noteringen. Rapporterad tid ändras inte.</p><p role="status" aria-live="polite">{state.status==="pending"?"Sparar…":state.status==="confirmed"?<span data-testid="time-report-review-status">Anteckningen är sparad.</span>:state.status==="unknown"?"Osänd notering":""}</p>{!accessDenied&&state.message&&<p role="alert" className="text-sm text-red-800">{state.message}</p>}{state.status==="unknown"?<button disabled={retryDenied} type="button" className={timeReportButtonClass} onClick={()=>save(true)}>Försök igen med samma försök</button>:state.status==="refresh-required"?<button disabled={accessDenied} type="button" className={timeReportButtonClass} onClick={onRefresh}>Läs in igen</button>:<button type="submit" disabled={locked||accessDenied} className={timeReportButtonClass}>Spara anteckning</button>}</form>:!accessDenied&&report.reviewNote&&<p className="whitespace-pre-wrap">Granskningsnotering: {report.reviewNote}</p>}
  {accessDenied&&<div className="space-y-2"><p role="alert">Åtkomsten till tidrapporten kunde inte bekräftas. Sparade uppgifter visas inte.</p>{onCheckAccess&&<button type="button" className={timeReportButtonClass} disabled={checkingAccess||state.status==="pending"} onClick={()=>void checkAccess()}>{checkingAccess?"Kontrollerar åtkomst…":"Kontrollera åtkomst"}</button>}{accessMessage&&<p role="status">{accessMessage}</p>}{canReconcile&&state.status!=="pending"&&state.status!=="unknown"&&<button type="button" className={timeReportButtonClass} onClick={adoptCurrent}>Läs in aktuella uppgifter</button>}</div>}
 </section>;
}
