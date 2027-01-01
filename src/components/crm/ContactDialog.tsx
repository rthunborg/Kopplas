"use client";

/**
 * Contact create/edit dialog (Story 3.2, Task 2.4 / 3) — wired to the 3.1
 * `createContact` / `updateContact` envelope commands via a server action.
 *
 * Requires `customer_id` + `name`; `facility_id` (optional — bind to a facility),
 * `email`/`phone`/`role_label` (optional), and `is_primary` (optional convenience flag,
 * NOT an enforced "exactly one primary" — owner 2026-06-18). Same accessible-dialog
 * shape: programmatic error association, input preserved on failure, focus returned to
 * the invoking control on close.
 */
import { useActionState, useEffect, useLayoutEffect, useRef } from "react";
import { Dialog } from "./Dialog";
import { DialogActions } from "./CustomerDialog";
import {
  CheckboxField,
  FormErrorSummary,
  SelectField,
  TextField,
} from "./FormField";
import {
  createContactAction,
  updateContactAction,
} from "@/features/crm/actions";
import { CRM_ACTION_INITIAL } from "@/features/crm/action-state";

export interface ContactEditDefaults {
  readonly id: string;
  readonly name: string;
  readonly facility_id: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly role_label: string | null;
  readonly is_primary: boolean;
}

/** A facility option the contact may bind (id + display name). */
export interface FacilityOption {
  readonly id: string;
  readonly name: string;
}

export function ContactDialog({
  open,
  ...props
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly mode: "create" | "edit";
  readonly customerId: string;
  readonly facilities: readonly FacilityOption[];
  readonly defaults?: ContactEditDefaults;
}) {
  if (!open) return null;
  // Keep the action and its busy state local to this open record.
  return (
    <ContactDialogBody
      key={`${props.customerId}:${props.mode}:${props.defaults?.id ?? "new"}`}
      {...props}
    />
  );
}

function ContactDialogBody({
  onClose,
  mode,
  customerId,
  facilities,
  defaults,
}: {
  readonly onClose: () => void;
  readonly mode: "create" | "edit";
  readonly customerId: string;
  readonly facilities: readonly FacilityOption[];
  readonly defaults?: ContactEditDefaults;
}) {
  const action = mode === "create" ? createContactAction : updateContactAction;
  const [state, formAction, pending] = useActionState(action, CRM_ACTION_INITIAL);
  // A second submit can arrive before React renders the disabled controls.
  const inFlight = useRef(false);
  useLayoutEffect(() => {
    if (!pending && state.status === "error") inFlight.current = false;
  }, [pending, state]);

  // Initial focus is owned by the shared `Dialog` (it focuses the first CONTENT field
  // on open); the body must NOT also focus, which would race the parent effect.
  useEffect(() => {
    if (state.status === "success") onClose();
  }, [state.status, onClose]);

  const v = (field: string, fallback: string | null | undefined): string =>
    state.values[field] ?? fallback ?? "";

  const facilityOptions = [
    { value: "", label: "Ingen anläggning" },
    ...facilities.map((f) => ({ value: f.id, label: f.name })),
  ];

  const form = (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (pending || inFlight.current) event.preventDefault();
        else inFlight.current = true;
      }}
      className="flex min-w-0 flex-col gap-6"
      aria-busy={pending}
      noValidate
    >
      <FormErrorSummary message={state.formError} fieldErrors={state.fieldErrors} />
      <input type="hidden" name="customer_id" value={customerId} />
      {mode === "edit" && defaults && (
        <input type="hidden" name="id" value={defaults.id} />
      )}

      <fieldset disabled={pending} className="min-w-0 space-y-4">
        <legend className="mb-3 text-section font-medium text-text-primary">Kontaktuppgifter</legend>
        <TextField
          name="name"
          label="Namn"
          required
          defaultValue={v("name", defaults?.name)}
          error={state.fieldErrors.name}
        />
        <TextField
          name="role_label"
          label="Roll (valfritt)"
          defaultValue={v("role_label", defaults?.role_label)}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            name="email"
            label="E-post"
            type="email"
            defaultValue={v("email", defaults?.email)}
            error={state.fieldErrors.email}
          />
          <TextField
            name="phone"
            label="Telefon"
            defaultValue={v("phone", defaults?.phone)}
            error={state.fieldErrors.phone}
          />
        </div>
      </fieldset>
      <fieldset disabled={pending} className="min-w-0 space-y-4 border-t border-border-subtle pt-4">
        <legend className="text-section font-medium text-text-primary">Koppling och kontaktval</legend>
        {facilities.length > 0 && (
          <SelectField
            key={v("facility_id", defaults?.facility_id)}
            name="facility_id"
            label="Anläggning (valfritt)"
            options={facilityOptions}
            defaultValue={v("facility_id", defaults?.facility_id)}
            error={state.fieldErrors.facility_id}
          />
        )}
        <CheckboxField
          name="is_primary"
          label="Primär kontakt"
          defaultChecked={state.status === "error" ? ["on", "true", "1"].includes(state.values.is_primary ?? "") : defaults?.is_primary ?? false}
        />
        {/* Checked value comes first; an unchecked field still submits an explicit false. */}
        <input type="hidden" name="is_primary" value="false" />
      </fieldset>

      <DialogActions onClose={onClose} pending={pending} />
    </form>
  );

  return (
    <Dialog
      open
      busy={pending}
      onClose={onClose}
      title={mode === "create" ? "Ny kontakt" : "Redigera kontakt"}
      variant="sheet"
    >
      {form}
    </Dialog>
  );
}
