"use client";
import Link from "next/link";
import { formatReportMinutes, personalWeek } from "@/features/time-reports/domain";
import type { TimeReport, TimeReportReadResult } from "@/features/time-reports/types";
import { timeReportButtonClass } from "./TimeReportForm";

export function TimeReportLinks({report,onNavigate}:{readonly onNavigate?:(event:React.MouseEvent<HTMLAnchorElement>)=>void;readonly report:Pick<TimeReport,"bookingId"|"jobId"|"jobLabel">}) {return <div className="flex flex-wrap gap-2 text-sm">{report.bookingId&&<Link onClick={onNavigate} onAuxClick={onNavigate} href="/scheduling" className="inline-flex min-h-11 items-center rounded-md border border-zinc-200 px-3 underline">Bokning</Link>}{report.jobId&&<Link onClick={onNavigate} onAuxClick={onNavigate} href={`/jobs/${report.jobId}`} className="inline-flex min-h-11 items-center rounded-md border border-zinc-200 px-3 underline">{report.jobLabel??"Jobb"}</Link>}{!report.jobId&&<span className="py-3">Utan jobb</span>}</div>;}

export function PersonalTimesheet({result,weekStart,onRetry,onReport}:{readonly result:TimeReportReadResult|{ok:false;code:string};readonly weekStart:string;readonly onRetry:()=>void;readonly onReport?:(report:TimeReport)=>void}) {
 if (!result.ok) return <div role="alert" className="space-y-3 rounded-card border border-risk-text bg-risk-surface p-4 text-risk-text">
   <p>{result.code === "ACCESS_DENIED" || result.code === "INVALID_INPUT" ? "Tidrapporterna kan inte visas." : "Anslutning krävs. Veckan kunde inte läsas."}</p>
   <button type="button" className={timeReportButtonClass} onClick={onRetry}>Försök igen</button>
 </div>;

 const week = personalWeek({weekStart,userId:result.data.userId,reports:result.data.reports,bookedDates:result.data.bookedDates});
 // Only the already authorized, submitted reports in the visible personal week
 // contribute to the read-only matrix. A dash means no submitted report, not no work.
 const groups = new Map<string|null, { label:string; byDate:Map<string,number>; total:number }>();
 for (const day of week.days) {
   for (const report of day.reports) {
     let group = groups.get(report.jobId);
     if (!group) {
       group = {
         label: report.jobId === null ? "Utan jobb" : report.jobLabel ?? result.data.jobs.find(job=>job.id===report.jobId)?.label ?? "Jobb",
         byDate: new Map(),
         total: 0,
       };
       groups.set(report.jobId, group);
     }
     group.byDate.set(day.date, (group.byDate.get(day.date) ?? 0) + report.minutes);
     group.total += report.minutes;
   }
 }
 const dayLabel = (date:string) => new Intl.DateTimeFormat("sv-SE",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(`${date}T12:00:00Z`));
 const detailLabel = (date:string) => new Intl.DateTimeFormat("sv-SE",{weekday:"long",day:"numeric",month:"short",timeZone:"UTC"}).format(new Date(`${date}T12:00:00Z`));
 const summaryGrid = "grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7";

 return <section aria-label="Min vecka" className="min-w-0 space-y-4">
   <div className="rounded-card bg-sunken px-4 py-3">
     <h2 className="text-caption uppercase tracking-wide text-text-secondary">Veckans tid</h2>
     <p className="mt-1 flex flex-wrap items-baseline gap-2 text-body font-medium">Rapporterat: <span className="text-heading font-medium tabular-nums" data-testid="time-report-week-total">{formatReportMinutes(week.totalMinutes)}</span></p>
   </div>
   <section aria-label="Rapporterad tid per jobb och dag" className="min-w-0 rounded-card bg-sunken">
     <header className="px-4 py-3">
       <h2 className="text-body font-medium">Rapporterad tid per jobb och dag</h2>
       <p className="mt-1 text-label text-text-secondary">Streck betyder att ingen tidrapport finns i urvalet.</p>
     </header>
     {groups.size===0 ? <p className="px-4 pb-4 text-body text-text-secondary">Inga tidrapporter den här veckan.</p> :
       <ul className="divide-y divide-border-subtle border-t border-border-subtle">
         {[...groups.entries()].map(([jobId,group])=><li key={jobId??"unlinked"} className="grid min-w-0 gap-3 px-4 py-3 lg:grid-cols-[minmax(8rem,1.3fr)_minmax(0,5fr)_minmax(4rem,0.65fr)] lg:items-center" data-testid={`time-report-week-job-${jobId??"unlinked"}`}>
           <h3 className="min-w-0 break-words text-body font-medium">{group.label}</h3>
           <dl className={summaryGrid}>
             {week.days.map(day=><div key={day.date} className="min-w-0 rounded-control bg-card px-2 py-2">
               <dt className="break-words text-caption text-text-secondary"><time dateTime={day.date}>{dayLabel(day.date)}</time></dt>
               <dd className="mt-1 break-words text-body font-medium tabular-nums" data-testid={`time-report-week-cell-${jobId??"unlinked"}-${day.date}`}>{group.byDate.has(day.date) ? formatReportMinutes(group.byDate.get(day.date)!) : <><span aria-hidden="true">—</span><span className="sr-only">Ingen rapporterad tid</span></>}</dd>
             </div>)}
           </dl>
           <p className="text-caption text-text-secondary lg:text-right">Vecka <span className="block text-body font-medium tabular-nums text-text-primary" data-testid={`time-report-week-job-total-${jobId??"unlinked"}`}>{formatReportMinutes(group.total)}</span></p>
         </li>)}
       </ul>}
     <div className="grid min-w-0 gap-2 border-t border-border-strong px-4 py-3 lg:grid-cols-[minmax(8rem,1.3fr)_minmax(0,5fr)_minmax(4rem,0.65fr)] lg:items-center">
       <h3 className="text-body font-medium">Per dag</h3>
       <dl className={summaryGrid}>{week.days.map(day=><div key={day.date} className="min-w-0 rounded-control bg-card px-2 py-2">
         <dt className="break-words text-caption text-text-secondary"><time dateTime={day.date}>{dayLabel(day.date)}</time></dt>
         <dd className="mt-1 break-words text-body font-medium tabular-nums" data-testid={`time-report-week-day-total-${day.date}`}>{formatReportMinutes(day.minutes)}</dd>
         {day.missing&&<span className="block break-words text-caption text-warn-text">Tid saknas</span>}
       </div>)}</dl>
     </div>
   </section>
   <div className="space-y-3">
     <h2 className="text-body font-medium">Tidrapporter per dag</h2>
     <div className="grid gap-3 lg:grid-cols-2">
       {week.days.map(day=><article key={day.date} className="min-w-0 space-y-2 rounded-card bg-sunken p-4">
         <h2 className="text-body font-medium"><time dateTime={day.date}>{detailLabel(day.date)}</time> · {formatReportMinutes(day.minutes)}</h2>
         {day.missing&&<p data-testid={`time-report-missing-${day.date}`} className="text-label font-medium text-warn-text">Tid saknas · planerad bokning, ingen tidrapport för dagen</p>}
         {day.reports.length===0 ? <p className="text-label text-text-secondary">Inga tidrapporter</p> :
           <ul className="space-y-3">{day.reports.map(report=><li key={report.id} data-testid={`time-report-row-${report.id}`} className="min-w-0 space-y-1 border-t border-border-subtle pt-2">
             <p>Rapporterad · {formatReportMinutes(report.minutes)}</p>
             {report.note&&<p className="break-words whitespace-pre-wrap text-sm">{report.note}</p>}
             <TimeReportLinks report={report}/>
             {report.reviewedAt&&<p className="text-sm">Granskningsnotering: {report.reviewNote??"Ingen notering"}</p>}
             {onReport&&<button type="button" className="inline-flex min-h-control-lg items-center rounded-full border border-border-strong bg-card px-3 text-label font-medium text-text-primary hover:bg-page focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:pointer-fine:min-h-control-md" onClick={()=>onReport(report)}>Visa tidrapport</button>}
           </li>)}</ul>}
       </article>)}
     </div>
   </div>
 </section>;
}
