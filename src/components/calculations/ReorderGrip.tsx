"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { reorderTo } from "@/features/calculations/ordering";

type Drag = { pointer: number; x: number; y: number; moved: boolean; revision: string; frame?: number; host?: HTMLElement };
type Point = Pick<PointerEvent<HTMLButtonElement>, "clientX" | "clientY">;

// The embedded editor scrolls inside a job. The standalone editor may use
// either main or the document. Never move a sibling panel's scroll position.
function scrollHost(grip: HTMLElement) {
  for (let host = grip.parentElement; host; host = host.parentElement) {
    if (host.scrollHeight > host.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(host).overflowY)) return host;
  }
  return document.documentElement;
}
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** The surrounding editor form owns validation, submission and recovery.
 * A move always uses one complete permutation of its original sibling set. */
export function ReorderGrip({ kind, ids, index, revision, pending }: {
  kind: "section" | "row";
  ids: readonly string[];
  index: number;
  revision: string;
  pending: boolean;
}) {
  const grip = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null);
  const highlight = useRef<HTMLElement | null>(null);
  const suppressClick = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState<{position: number; revision: string} | null>(null);
  const [warning, setWarning] = useState("");
  const staleChoice = choice !== null && choice.revision !== revision;
  const label = kind === "row" ? "rad" : "sektion";
  const attribute = kind === "row" ? "data-order-row" : "data-order-section";

  const clearTarget = useCallback(() => {
    highlight.current?.removeAttribute("data-drop-target");
    highlight.current = null;
  }, []);
  const cancel = useCallback(() => {
    if (drag.current?.frame) cancelAnimationFrame(drag.current.frame);
    clearTarget();
    drag.current = null;
  }, [clearTarget]);
  useEffect(() => cancel, [cancel]);
  useEffect(() => {
    if (choice && !dialog.current?.open) dialog.current?.showModal();
  }, [choice]);

  function submit(position: number, original: string) {
    if (pending || original !== revision) {
      setWarning("Ordningen har ändrats. Kontrollera placeringen och försök igen.");
      return;
    }
    const field = input.current;
    if (!field || !Number.isInteger(position) || position < 0 || position >= ids.length || position === index) return;
    field.value = reorderTo(ids, index, position).join(",");
    field.form?.requestSubmit();
  }

  function destination(event: Point) {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(`[${attribute}]`);
    const position = ids.indexOf(target?.getAttribute(attribute) ?? "");
    return position < 0 || position === index ? null : { target, position };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 6) return;
    active.moved = true;
    suppressClick.current = true;
    if (active.frame) cancelAnimationFrame(active.frame);
    const host = active.host ??= scrollHost(event.currentTarget);
    const point = { clientX: event.clientX, clientY: event.clientY };
    const advance = () => {
      if (drag.current !== active) return;
      const rect = host.getBoundingClientRect();
      const bounds = { top: Math.max(0, rect.top), bottom: Math.min(window.innerHeight, rect.bottom) };
      if (point.clientX < rect.left || point.clientX > rect.right) return;
      const step = point.clientY < bounds.top + 32 ? -12 : point.clientY > bounds.bottom - 32 ? 12 : 0;
      if (!step) return;
      const before = host.scrollTop;
      host.scrollTop += step;
      if (before === host.scrollTop) return;
      indicate(point);
      active.frame = requestAnimationFrame(advance);
    };
    indicate(point);
    active.frame = requestAnimationFrame(advance);
  }
  function indicate(point: Point) {
    const target = destination(point)?.target ?? null;
    if (target !== highlight.current) {
      clearTarget();
      highlight.current = target;
      target?.setAttribute("data-drop-target", "");
    }
  }
  return <>
    <input ref={input} type="hidden" name={kind === "row" ? "ordered_row_ids" : "ordered_section_ids"} />
    <button ref={grip} type="button" data-testid={`${kind}-grip`}
      aria-haspopup="dialog" aria-label={`Flytta ${label} ${index + 1}`}
      title={`Dra eller välj plats för ${label} ${index + 1}`}
      disabled={ids.length < 2 || pending}
      className={`inline-flex min-h-control-lg min-w-control-lg touch-none cursor-grab items-center justify-center rounded-control text-text-tertiary hover:bg-hover active:cursor-grabbing disabled:cursor-default disabled:text-n-300 lg:min-h-control-md lg:min-w-control-sm ${focus}`}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick.current = false;
        setWarning("");
        event.currentTarget.focus({preventScroll: true});
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false, revision };
      }}
      onPointerMove={move}
      onPointerUp={event => {
        const active = drag.current;
        if (!active || active.pointer !== event.pointerId) return;
        move(event);
        cancel();
        if (active.moved) submit(destination(event)?.position ?? -1, active.revision);
      }}
      onBlur={cancel} onLostPointerCapture={cancel} onPointerCancel={cancel}
      onKeyDown={event => { if (event.key === "Escape") { suppressClick.current = true; cancel(); } }}
      onClick={event => {
        if (event.detail !== 0 && suppressClick.current) return;
        setWarning("");
        setChoice({position: index, revision});
      }}>
      <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
        {[3, 9, 15].map(y => <g key={y}><circle cx="3" cy={y} r="1.5" /><circle cx="9" cy={y} r="1.5" /></g>)}
      </svg>
    </button>
    {warning && <p role="alert" className="text-caption text-risk-text">{warning}</p>}
    {choice && <dialog ref={dialog} aria-label={`Flytta ${label} ${index + 1}`} onClose={() => { setChoice(null); grip.current?.focus(); }}
      className="m-auto w-72 rounded-card border border-border-default bg-card p-5 text-label text-text-primary backdrop:bg-scrim">
      {staleChoice && <p role="alert" className="mb-3 text-caption text-risk-text">Kalkylen har ändrats. Stäng dialogen och öppna den igen för att välja en aktuell plats.</p>}
      <label className="grid gap-2 font-medium">
        Flytta {label} {index + 1} till plats
        <select data-testid={`${kind}-position`} value={choice.position + 1} disabled={staleChoice}
          className={`min-h-control-lg rounded-control border border-border-default bg-page px-2 ${focus}`}
          onChange={event => {
            event.stopPropagation();
            setChoice({...choice, position: Number(event.target.value) - 1});
          }}>
          {ids.map((id, i) => <option key={id} value={i + 1}>{i + 1}</option>)}
        </select>
      </label>
      <div className="mt-4 flex justify-end gap-3">
        <button type="button" data-testid={`${kind}-move-cancel`} className={`min-h-control-lg px-3 ${focus}`}
          onClick={() => dialog.current?.close()}>Avbryt</button>
        <button type="button" data-testid={`${kind}-move-confirm`} disabled={pending || staleChoice || choice.position === index}
          className={`min-h-control-lg rounded-control bg-ink px-4 text-white disabled:bg-n-600 ${focus}`}
          onClick={() => { dialog.current?.close(); submit(choice.position, choice.revision); }}>Flytta</button>
      </div>
    </dialog>}
  </>;
}
