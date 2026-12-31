"use client";
import { useState } from "react";
import { bookingLabel, bookingField, primaryAction, ghostAction } from "@/components/resources/booking-controls";
import { Dialog } from "../crm/Dialog";
import { bookingLocalInput } from "../resources/BookingEditor";
import { stockholmLocalToUtc,parseUtcInstant } from "@/features/scheduling/time-zone";
import type { SchedulingReadData } from "@/features/scheduling/view-types";
import type { SlotSelection } from "./SchemaView";
export function IntervalSelectionDialog({initial,data,onClose,onSelect}:{readonly initial:SlotSelection;readonly data:SchedulingReadData;readonly onClose:()=>void;readonly onSelect:(slot:SlotSelection)=>void}){
  const[start,setStart]=useState(bookingLocalInput(initial.startsAt)),[end,setEnd]=useState(bookingLocalInput(initial.endsAt)),[personId,setPerson]=useState(initial.personId??""),[error,setError]=useState(false);
  return <Dialog variant="compact" open title="Välj bokningsintervall" onClose={onClose}>
    <form className="space-y-[18px]" onSubmit={event=>{event.preventDefault();try{const startsAt=stockholmLocalToUtc(`${start}:00`),endsAt=stockholmLocalToUtc(`${end}:00`);if(parseUtcInstant(startsAt)>=parseUtcInstant(endsAt))throw new Error("interval");onSelect({startsAt,endsAt,...(personId?{personId}:{})});}catch{setError(true);}}}>
      <label className={bookingLabel}>Start<input aria-label="Intervall start" type="datetime-local" className={bookingField} value={start} onChange={e=>setStart(e.target.value)} required/></label>
      <label className={bookingLabel}>Slut<input aria-label="Intervall slut" type="datetime-local" className={bookingField} value={end} onChange={e=>setEnd(e.target.value)} required/></label>
      <label className={bookingLabel}>Person<select aria-label="Intervall person" className={bookingField} value={personId} onChange={e=>setPerson(e.target.value)}><option value="">Välj i bokningseditorn</option>{data.options?.people.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      {error&&<p role="alert">Välj ett giltigt positivt intervall.</p>}
      <div className="flex flex-wrap items-center gap-2.5 border-t border-n-150 pt-4">
        <button className={primaryAction} type="submit">Öppna bokningseditor</button>
        <button className={ghostAction} type="button" onClick={onClose}>Avbryt</button>
      </div>
    </form>
  </Dialog>;
}
