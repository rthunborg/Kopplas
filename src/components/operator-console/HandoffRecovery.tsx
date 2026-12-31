"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import {
  previewOperatorInviteRenewalAction,
  approveOperatorInviteRenewalAction,
  type OperatorPreviewState,
  reconcileOperatorFirstAdminInviteAction,
  retryOperatorFirstAdminInviteForTenantAction,
  retryReconciledOperatorFirstAdminInviteAction,
  type OperatorRecoveryState,
} from "@/features/operator-console/actions";
import { ProvisioningConfirmation } from "./ProvisioningConfirmation";
import { OPERATOR_CONSOLE_INITIAL } from "@/features/operator-console/action-state";

export function HandoffRecovery({ tenantId, requiresReconciliation, canRetry, requiresFreshApproval = false }: { readonly tenantId: string; readonly requiresReconciliation: boolean; readonly canRetry: boolean; readonly requiresFreshApproval?: boolean }) {
  const [reconciled, reconcileAction, reconciling] = useActionState<OperatorRecoveryState, FormData>(reconcileOperatorFirstAdminInviteAction.bind(null, tenantId), OPERATOR_CONSOLE_INITIAL);
  const [retry, retryAction, retrying] = useActionState(retryOperatorFirstAdminInviteForTenantAction.bind(null, tenantId), OPERATOR_CONSOLE_INITIAL);
  const [reconciledRetry, reconciledRetryAction, reconciledRetrying] = useActionState<OperatorRecoveryState, FormData>(retryReconciledOperatorFirstAdminInviteAction, OPERATOR_CONSOLE_INITIAL);
  const [preview, previewAction, previewing] = useActionState<OperatorPreviewState, FormData>(previewOperatorInviteRenewalAction.bind(null, tenantId), OPERATOR_CONSOLE_INITIAL);
  const [approval, approvalAction, approving] = useActionState<OperatorPreviewState, FormData>(approveOperatorInviteRenewalAction, OPERATOR_CONSOLE_INITIAL);
  const [approvalAttempt, setApprovalAttempt] = useState<{ readonly handle: string; readonly previous: OperatorPreviewState } | null>(null);
  const submissionStarted = useRef(false);
  const pending = reconciling || retrying || reconciledRetrying || previewing || approving;
  useEffect(() => {
    if (!pending) submissionStarted.current = false;
  }, [pending, reconciled, retry, reconciledRetry, preview, approval]);

  function preventConcurrentSubmission(event: FormEvent<HTMLElement>) {
    if (event.defaultPrevented) return;
    if (pending || submissionStarted.current) {
      event.preventDefault();
      return;
    }
    submissionStarted.current = true;
  }

  // Keep the action and its pending lock mounted through cookie-driven refreshes.
  // Only feedback from an explicit approval of this preview belongs beside it.
  const currentApproval = approvalAttempt && approvalAttempt.handle === preview.approvalHandle
    && approval !== approvalAttempt.previous ? approval : OPERATOR_CONSOLE_INITIAL;
  if (requiresFreshApproval || preview.approvalHandle) return <section className="mt-4 grid gap-2" aria-live="polite" aria-busy={pending} onSubmitCapture={preventConcurrentSubmission}>
    <p>En ny förhandsgranskning och ett nytt godkännande krävs för att förnya inbjudan.</p>
    {requiresReconciliation && <form action={reconcileAction}><button disabled={pending}>Kontrollera status</button></form>}
    {(!requiresReconciliation || reconciled.reconciliationHandle) && <form action={previewAction} onSubmit={event => {
      if (!event.defaultPrevented) setApprovalAttempt(null);
    }}><button disabled={pending}>Förhandsgranska ny inbjudan</button></form>}
    {preview.confirmation && preview.approvalHandle && <><ProvisioningConfirmation confirmation={preview.confirmation} /><form action={approvalAction} onSubmit={event => {
      if (!event.defaultPrevented && preview.approvalHandle) {
        setApprovalAttempt({ handle: preview.approvalHandle, previous: approval });
      }
    }}><input type="hidden" name="approvalHandle" value={preview.approvalHandle} /><button disabled={pending} name="explicitApproval" value="true">Godkänn ny inbjudan</button></form></>}
    {!pending && [reconciled, preview, currentApproval].map((result, index) => result.status !== "idle" && <p key={index} role={result.status === "error" ? "alert" : "status"}>{result.message}</p>)}
  </section>;
  if (requiresReconciliation) return <section className="mt-4" aria-live="polite" aria-busy={pending} onSubmitCapture={preventConcurrentSubmission}><form action={reconcileAction}><button disabled={pending} type="submit">{reconciling ? "Kontrollerar…" : "Kontrollera status"}</button></form>{reconciled.status !== "idle" && <p role={reconciled.status === "error" ? "alert" : "status"}>{reconciled.message}</p>}{reconciled.reconciliationHandle && <form action={reconciledRetryAction}><input type="hidden" name="reconciliationHandle" value={reconciled.reconciliationHandle} /><button disabled={pending} type="submit">{reconciledRetrying ? "Skickar…" : "Försök igen"}</button></form>}{reconciledRetry.status !== "idle" && <p role={reconciledRetry.status === "error" ? "alert" : "status"}>{reconciledRetry.message}</p>}</section>;
  if (canRetry) return <section className="mt-4" aria-live="polite" aria-busy={pending} onSubmitCapture={preventConcurrentSubmission}><form action={retryAction}><button disabled={pending} type="submit">{retrying ? "Skickar…" : "Försök igen"}</button></form>{retry.status !== "idle" && <p role={retry.status === "error" ? "alert" : "status"}>{retry.message}</p>}</section>;
  return <section className="mt-4" aria-live="polite" aria-busy={pending} onSubmitCapture={preventConcurrentSubmission}>{reconciledRetry.status !== "idle" && <p role={reconciledRetry.status === "error" ? "alert" : "status"}>{reconciledRetry.message}</p>}{retry.status !== "idle" && <p role={retry.status === "error" ? "alert" : "status"}>{retry.message}</p>}</section>;
}
