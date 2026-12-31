"use client";

import { ProvisioningConfirmation } from "./ProvisioningConfirmation";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { approveOperatorProvisioningAction, previewOperatorProvisioningAction } from "@/features/operator-console/actions";
import { OPERATOR_CONSOLE_INITIAL } from "@/features/operator-console/action-state";
import type { OperatorPreviewState } from "@/features/operator-console/actions";

export function ProvisioningWizard() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [validationMessage, setValidationMessage] = useState("");
  const validationRef = useRef<HTMLParagraphElement>(null);
  const [preview, previewAction, previewPending] = useActionState<OperatorPreviewState, FormData>(previewOperatorProvisioningAction, OPERATOR_CONSOLE_INITIAL);
  const [approval, approvalAction, approvalPending] = useActionState<OperatorPreviewState, FormData>(approveOperatorProvisioningAction, OPERATOR_CONSOLE_INITIAL);
  useEffect(() => { if (validationMessage) validationRef.current?.focus(); }, [validationMessage]);
  const busy = previewPending || approvalPending;
  const inFlight = useRef<"preview" | "approval" | null>(null);
  const rejectedApproval = useRef(-1);
  const generation = useRef(0);
  const [scope, setScope] = useState(0);
  const [previewScope, setPreviewScope] = useState(-1);
  const [approvalScope, setApprovalScope] = useState(-1);
  const [previewReceipt, setPreviewReceipt] = useState({ result: preview, scope: -1 });
  const [approvalReceipt, setApprovalReceipt] = useState({ result: approval, scope: -1 });
  if (previewReceipt.result !== preview) setPreviewReceipt({ result: preview, scope: previewScope });
  if (approvalReceipt.result !== approval) setApprovalReceipt({ result: approval, scope: approvalScope });
  const previewCurrent = previewReceipt.result === preview && previewReceipt.scope === scope;
  const approvalCurrent = approvalReceipt.result === approval && approvalReceipt.scope === scope;
  const settlement = useRef({ busy, preview, approval });
  useEffect(() => {
    // Initial effects cannot release a just-submitted, not-yet-rendered claim.
    if (!busy && (settlement.current.busy || settlement.current.preview !== preview || settlement.current.approval !== approval)) inFlight.current = null;
    rejectedApproval.current = approval.status === "error" ? approvalScope : -1;
    settlement.current = { busy, preview, approval };
  }, [busy, preview, approval, approvalScope]);
  const invalidate = () => {
    const next = ++generation.current;
    setScope(next);
    setValidationMessage("");
    return next;
  };
  const retainFields = useCallback((form: HTMLFormElement | null) => {
    if (!form) return;
    const retain = (event: Event) => event.preventDefault();
    form.addEventListener("reset", retain);
    return () => form.removeEventListener("reset", retain);
  }, []);
  const back = () => {
    if (busy || inFlight.current) return;
    setValidationMessage("");
    setStep((current) => Math.max(1, current - 1) as 1 | 2 | 3);
  };
  const advance = () => {
    if (busy || inFlight.current) return;
    const missing = step === 1
      ? ["legalName", "organizationNumber"]
      : step === 2 ? ["contractStartDate"] : [];
    if (missing.some((name) => !(document.querySelector(`[name=\"${name}\"]`) as HTMLInputElement | null)?.value)) {
      setValidationMessage("Fyll i de obligatoriska uppgifterna innan du fortsätter.");
      return;
    }
    setValidationMessage("");
    setStep((current) => Math.min(3, current + 1) as 1 | 2 | 3);
  };

  return <section aria-labelledby="provisioning-heading" className="rounded border p-5">
    <h2 id="provisioning-heading" className="text-xl font-semibold">Provisionera ny tenant</h2>
    <form ref={retainFields} action={previewAction} className="mt-4 grid gap-3"
      onInputCapture={invalidate} onChangeCapture={invalidate}
      onSubmitCapture={(event) => {
        if (busy || inFlight.current) { event.preventDefault(); return; }
        inFlight.current = "preview";
        setPreviewScope(invalidate());
      }}>
      <div hidden={step !== 1}><h3>Företagsuppgifter</h3><label>Företagsnamn<input name="legalName" disabled={busy} required={step === 1} className="ml-2 border" /></label><label>Organisationsnummer<input name="organizationNumber" disabled={busy} required={step === 1} className="ml-2 border" /></label>{step === 1 && <button type="button" disabled={busy} onClick={advance}>Fortsätt</button>}</div>
      <div hidden={step < 2}><h3>Baslinje</h3><p>Baslinjen väljs och kontrolleras på servern.</p><label>Avtalsstart<input name="contractStartDate" disabled={busy} type="date" required={step === 2} className="ml-2 border" /></label>{step === 2 && <><Button type="button" variant="secondary" size="lg" disabled={busy} onClick={back}>Tillbaka</Button><button type="button" disabled={busy} onClick={advance}>Fortsätt</button></>}</div>
      <div hidden={step !== 3}><h3>Bjud in första Admin</h3><label>Namn<input name="firstAdminName" disabled={busy} required={step === 3} className="ml-2 border" /></label><label>E-post<input name="firstAdminEmail" disabled={busy} type="email" required={step === 3} className="ml-2 border" /></label><Button type="button" variant="secondary" size="lg" disabled={busy} onClick={back}>Tillbaka</Button><button disabled={busy} type="submit">{previewPending ? "Förhandsgranskar…" : "Förhandsgranska"}</button></div>
      {validationMessage && <p ref={validationRef} role="alert" tabIndex={-1}>{validationMessage}</p>}
      {!busy && previewCurrent && preview.status === "error" && <p role="alert" tabIndex={-1}>{preview.message}</p>}
    </form>
      {!previewPending && previewCurrent && !(approvalCurrent && approval.status === "error") && preview.status === "success" && preview.approvalHandle && preview.confirmation && <section aria-live="polite" className="mt-4 grid gap-2"><p role="status">{preview.message}</p><h3>Bekräfta förhandsgranskning</h3><ProvisioningConfirmation confirmation={preview.confirmation} /><form action={approvalAction} onSubmitCapture={(event) => {
        if (busy || inFlight.current || rejectedApproval.current === generation.current || !previewCurrent || previewReceipt.scope !== generation.current) { event.preventDefault(); return; }
        inFlight.current = "approval";
        setApprovalScope(generation.current);
      }}><input type="hidden" name="approvalHandle" value={preview.approvalHandle} /><button disabled={busy} name="explicitApproval" value="true">{approvalPending ? "Godkänner…" : "Godkänn provisionering"}</button></form></section>}
      {!busy && approvalCurrent && approval.status !== "idle" && <section className="mt-3" aria-live="polite"><p role={approval.status === "error" ? "alert" : "status"}>{approval.message}</p>{approval.status === "error" && <p>Förhandsgranska uppgifterna igen innan du godkänner.</p>}{approval.status === "success" && approval.tenantId && <Link href={`/operator/${approval.tenantId}`}>Öppna provisioneringsstatus</Link>}</section>}
  </section>;
}
