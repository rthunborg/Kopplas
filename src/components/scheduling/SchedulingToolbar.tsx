"use client";
import { bookingField, bookingLabel, primaryAction, secondaryAction } from "@/components/resources/booking-controls";
import type { SchedulingReadInput,SchedulingReadData,SchedulingView } from "@/features/scheduling/view-types";
import { SCHEDULING_VIEWS } from "@/features/scheduling/view-types";
import { navigateSchedulingDate,viewModes } from "@/features/scheduling/view-model";
import { BookingConflictChip } from "../resources/BookingConflictChip";
import { schedulingPeriod } from "@/features/scheduling/view-model";
import { defaultSchedulingInput } from "@/features/scheduling/view-preferences";
export const VIEW_LABELS:Record<SchedulingView,string>={schema:"Schema",resources:"Resurser",team:"Team",capacity:"Beläggning",personal:"Min kalender"};

export function SchedulingToolbar({input,data,onChange,onCreate,onInterval,onView,onInvalid,unavailable=false}:{readonly input:SchedulingReadInput;readonly data:SchedulingReadData;readonly onChange:(input:SchedulingReadInput)=>void;readonly onCreate:()=>void;readonly onInterval:()=>void;readonly onView:(view:SchedulingView)=>void;readonly onInvalid?:()=>void;readonly unavailable?:boolean}){const navigate=(direction:-1|1)=>{try{onChange({...input,date:navigateSchedulingDate(input.date,input.mode,direction)});}catch{onInvalid?.();}};
  return <div className="space-y-3">
    <div role="tablist" aria-label="Planeringsvy" className="flex flex-wrap gap-1">{(data.canManage?SCHEDULING_VIEWS:["personal"] as const).map(view=><button key={view} type="button" role="tab" aria-selected={input.view===view} data-testid={`scheduling-view-${view}`} onClick={()=>onView(view)} className={input.view === view ? primaryAction : secondaryAction}>{VIEW_LABELS[view]}</button>)}</div>
    <div className="flex flex-wrap items-end gap-2">
      <button className={secondaryAction} aria-label="Föregående period" onClick={()=>navigate(-1)}>‹</button>
      <button className={secondaryAction} onClick={()=>onChange({...input,date:defaultSchedulingInput().date})}>Idag</button>
      <button className={secondaryAction} aria-label="Nästa period" onClick={()=>navigate(1)}>›</button>
      <label className={bookingLabel}>Datum<input aria-label="Datum" type="date" min="0001-01-01" max="9999-12-31" className={bookingField} value={input.date} onChange={e=>{if(e.target.value)onChange({...input,date:e.target.value});}}/></label>
      <label className={bookingLabel}>Period<select aria-label="Period" className={bookingField} value={input.mode} onChange={e=>onChange({...input,mode:e.target.value as SchedulingReadInput["mode"]})}>{viewModes(input.view).map(mode=><option key={mode} value={mode}>{mode==="day"?"Dag":mode==="week"?"Vecka":"Månad"}</option>)}</select></label>
      {data.canManage&&<button type="button" className={primaryAction} data-testid="scheduling-new-booking" disabled={unavailable} onClick={onCreate}>Ny bokning</button>}
      {data.canManage&&<button type="button" className={secondaryAction} disabled={unavailable} onClick={onInterval}>Välj intervall</button>}
      {data.openConflictCount!==undefined&&<BookingConflictChip count={data.openConflictCount} canManage={data.canManage} scope={{start:schedulingPeriod(input.date,input.mode).start,end:schedulingPeriod(input.date,input.mode).end}} />}
    </div>
    {data.canManage&&<div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {([{key:"personIds",label:"Person",options:data.roster??[]},{key:"workRoleIds",label:"Arbetsroll",options:data.workRoles??[]},{key:"jobIds",label:"Jobb",options:data.options?.jobs??[]},{key:"customerIds",label:"Kund",options:data.options?.customers??[]}] as const).map(filter=><label key={filter.key} className={bookingLabel}>{filter.label}<select className={bookingField} aria-label={filter.label} value={input.filters[filter.key][0]??""} onChange={e=>onChange({...input,filters:{...input.filters,[filter.key]:e.target.value?[e.target.value]:[]}})}><option value="">Alla</option>{filter.options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>)}
      <label className={bookingLabel}>Status<select aria-label="Status" className={bookingField} value={input.filters.status} onChange={e=>onChange({...input,filters:{...input.filters,status:e.target.value as SchedulingReadInput["filters"]["status"]}})}><option value="planned">Planerade</option><option value="cancelled">Avbrutna</option><option value="all">Alla</option></select></label>
      <button className={secondaryAction} onClick={()=>onChange(defaultSchedulingInput(input.view,input.date))}>Återställ filter</button>
    </div>}
  </div>;
}



