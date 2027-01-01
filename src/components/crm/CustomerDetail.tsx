"use client";

/**
 * Customer detail hub (Story 3.2, Task 2) — the `/customers/[customerId]` Kund hub.
 *
 * Renders the customer summary (identity/address/contact), the access-controlled
 * personnummer (MASKED, reveal-on-click) for a `private` customer ONLY, the Facilities
 * (Anläggningar) and Contacts (Kontakter) sub-sections with add/edit/archive wired to
 * the 3.1 commands via dialogs, and HONEST "not yet built" affordances for the Phase-A
 * areas whose owning story does not exist yet (calculations/quotes/jobs/files/events).
 *
 * NO deferred-module section, route, or placeholder appears anywhere (AC2/AC6). All
 * mutations go through the server actions → 3.1 envelope commands; this component is
 * presentation + interaction only, never the security boundary.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CustomerDialog, type CustomerEditDefaults } from "./CustomerDialog";
import { CustomerTypeBadge } from "./CustomerTypeBadge";
import { FacilityDialog, type FacilityEditDefaults } from "./FacilityDialog";
import {
  ContactDialog,
  type ContactEditDefaults,
  type FacilityOption,
} from "./ContactDialog";
import { ArchiveButton } from "./ArchiveButton";
import { maskPersonnummer } from "./customer-presentation";
import type {
  ContactRow,
  CustomerDetailRow,
  FacilityRow,
} from "@/features/crm/read";

function currentNavigationEntryKey() {
  return (window as unknown as {navigation?:{currentEntry?:{key:string}}}).navigation?.currentEntry?.key;
}

/**
 * The Phase-A related areas whose owning story does not exist yet (honest empties). "Filer"
 * is now built (Story 8.2 — the entity file panel is rendered when `filesPanel` is passed),
 * so it is omitted here to avoid a false "not yet built" claim next to the live panel.
 */
const NOT_YET_BUILT_AREAS: ReadonlyArray<{ label: string; note: string }> = [
  { label: "Kalkyler", note: "Byggs i Epic 5 (kalkyler)." },
  { label: "Offerter", note: "Byggs i Epic 6 (offerter)." },
  { label: "Händelsehistorik", note: "Byggs i en senare story." },
];

const groupHeading = "border-t border-border-strong bg-n-100 px-4 py-[11px] text-body font-medium text-text-primary sm:px-6";
// On the four-column card, let the address and email occupy the two middle tracks.
const groupFields = "grid gap-x-5 gap-y-4 px-4 pt-4 pb-5 sm:grid-cols-3 sm:px-6 xl:grid-cols-4 xl:[&>div:nth-child(2)]:col-span-2";
const createAction = "min-h-control-lg rounded-full border border-border-strong bg-card px-3.5 text-table font-medium text-text-primary hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:pointer-fine:min-h-control-md";
// Limit the CRM treatment to the Documents link, panel surface and upload form.
// The native filename, preview actions and validation states stay with Files.
const files = [
  "min-w-0 space-y-3 [overflow-wrap:anywhere] [&>a]:text-text-primary [&>a]:underline-offset-4",
  "[&>section]:border-transparent [&>section]:bg-n-025",
  "[&_input[type=file]::file-selector-button]:rounded-full [&_input[type=file]::file-selector-button]:bg-n-100 [&_input[type=file]::file-selector-button]:text-ink [&_input[type=file]:hover::file-selector-button]:bg-n-200",
  "[&_li>form:first-of-type>button]:text-ink [&_li>a]:text-ink",
  "[&_li>form:first-of-type>button:focus-visible]:ring-ink [&_li>a:focus-visible]:ring-ink",
  "[&>section>form>button[type=submit]]:rounded-full [&>section>form>button[type=submit]]:bg-ink [&>section>form>button[type=submit]:hover]:bg-n-800",
].join(" ");

export function CustomerDetail({
  customer,
  facilities,
  contacts,
  filesPanel,
  facilityFilePanels,
  contactFilePanels,
  bookingPanel,
}: {
  readonly customer: CustomerDetailRow;
  readonly facilities: readonly FacilityRow[];
  readonly contacts: readonly ContactRow[];
  /** The Story 8.2 customer entity file panel (server-rendered node), rendered when provided. */
  readonly filesPanel?: ReactNode;
  /** Per-facility Story 8.2 file panels keyed by facility id (own-tenant crm_document). */
  readonly facilityFilePanels?: Readonly<Record<string, ReactNode>>;
  /** Per-contact Story 8.2 file panels keyed by contact id (own-tenant crm_document). */
  readonly contactFilePanels?: Readonly<Record<string, ReactNode>>;
  readonly bookingPanel?: ReactNode;
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  // A changed identity/value gets a fresh opaque lifetime, even on return to A.
  // Only its explicit reveal enters state; identifiers never become keys or state.
  const pnrScope = useMemo(() => (
    customer.id && customer.customer_type === "private" && customer.personnummer ? {} : null
  ), [customer.id, customer.customer_type, customer.personnummer]);
  const [revealedPnrScope, setRevealedPnrScope] = useState<object | null>(null);
  const revealPnr = pnrScope !== null && revealedPnrScope === pnrScope;
  const [archivePending,setArchivePending]=useState(false);
  const liveArchiveGeneration=useRef<symbol|null>(null);
  const departureIntent=useRef(0);
  // A new mount or target has a new capability, even when the URL later returns to A.
  const archiveView=useMemo(() => ({capture: () => {
    const token=liveArchiveGeneration.current;
    const intent=departureIntent.current,href=window.location.href,entry=currentNavigationEntryKey();
    return {isCurrent: () => token!==null&&liveArchiveGeneration.current===token,
      // Entry/URL compare continuation intent only; neither is view-liveness authority.
      canContinue: () => departureIntent.current===intent&&window.location.href===href&&currentNavigationEntryKey()===entry,
      setPending: (pending: boolean) => { if(token!==null&&liveArchiveGeneration.current===token) setArchivePending(pending); }};
  }}),[]);
  useLayoutEffect(() => {
    // Next may retain the component while disconnecting its layout effects during traversal.
    const token=Symbol(customer.id); liveArchiveGeneration.current=token;
    queueMicrotask(() => { if(liveArchiveGeneration.current===token) setArchivePending(false); });
    const departed=() => {departureIntent.current++;};
    const clicked=(event:MouseEvent) => {
      const anchor=(event.target as Element)?.closest?.("a[href]") as HTMLAnchorElement|null;
      if(!anchor||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey
        ||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.origin!==location.origin) return;
      if(anchor.pathname!==location.pathname||anchor.search!==location.search) departed();
    };
    // Observe component-owned departure intent; never prevent navigation or rewrite history.
    document.addEventListener("click",clicked,true); window.addEventListener("popstate",departed);
    return () => {liveArchiveGeneration.current=null;document.removeEventListener("click",clicked,true);window.removeEventListener("popstate",departed);};
  },[customer.id]);

  const isPrivate = customer.customer_type === "private";

  // Only a checked server read supplies a new object; client-only renders keep its identity.
  const editDefaults: CustomerEditDefaults = useMemo(() => ({
    id: customer.id,
    customer_type: (customer.customer_type as CustomerEditDefaults["customer_type"]) ?? "company",
    display_name: customer.display_name,
    org_nr: customer.org_nr,
    personnummer: customer.personnummer,
    contact_name: customer.contact_name,
    email: customer.email,
    phone: customer.phone,
    address_line1: customer.address_line1,
    address_line2: customer.address_line2,
    postal_code: customer.postal_code,
    city: customer.city,
    archived_at: customer.archived_at,
  }),[customer]);

  const facilityOptions: FacilityOption[] = facilities.map((f) => ({
    id: f.id,
    name: f.name,
  }));

  return (
    <section className="min-w-0 space-y-5">
      <div className="min-w-0 rounded-card bg-sunken [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-5 pb-[18px] sm:px-6">
        <div className="grid min-w-0 gap-1">
          <p className="text-micro uppercase text-text-tertiary">
            Kundkort · {facilities.length} {facilities.length === 1 ? "anläggning" : "anläggningar"}
          </p>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="min-w-0 text-heading font-medium leading-7 text-text-primary">
              {customer.display_name}
            </h1>
            <span className="[&>span]:rounded-full [&>span]:bg-ink [&>span]:px-3 [&>span]:py-1 [&>span]:text-white">
              <CustomerTypeBadge type={customer.customer_type} />
            </span>
            {customer.archived_at && (
              <span className="rounded-chip bg-card px-2 py-0.5 text-caption text-text-tertiary">
                Arkiverad
              </span>
            )}
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 [&>button]:rounded-full sm:pointer-fine:[&>button]:min-h-control-md sm:pointer-fine:[&>button]:py-1">
          <Link href="/customers" className="inline-flex min-h-control-lg items-center rounded-control px-2 text-table text-text-secondary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:pointer-fine:min-h-control-md">
            Tillbaka till kunder
          </Link>
          <button
            type="button"
            onClick={() => { if(!archivePending) setEditOpen(true); }}
            disabled={archivePending}
            data-testid="edit-customer-button"
            className={createAction}
          >
            Redigera
          </button>
          {!customer.archived_at && (
            <ArchiveButton
              kind="customer"
              id={customer.id}
              customerView={archiveView}
              label="Arkivera kund"
              confirmMessage="Arkivera den här kunden? Den tas bort från den aktiva listan."
              onArchived={() => router.push("/customers")}
            />
          )}
        </div>
      </div>

      {/* Summary card. */}
      <h2 className={groupHeading}>Grunduppgifter</h2>
      <dl aria-label="Kunduppgifter" className={groupFields}>
        {isPrivate ? (
          <Field label="Personnummer">
            <span className="flex flex-wrap items-center gap-2">
              <span data-testid="customer-personnummer">
                {revealPnr
                  ? customer.personnummer ?? "—"
                  : maskPersonnummer(customer.personnummer)}
              </span>
              {customer.personnummer && (
                <button
                  type="button"
                  onClick={() => setRevealedPnrScope((current) => current === pnrScope ? null : pnrScope)}
                  className="inline-flex min-h-control-lg min-w-control-lg items-center justify-center rounded-control text-label font-medium text-text-primary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {revealPnr ? "Dölj" : "Visa"}
                </button>
              )}
            </span>
          </Field>
        ) : (
          <Field label="Organisationsnummer">{customer.org_nr ?? "—"}</Field>
        )}
        <Field label="Adress">
          {[customer.address_line1, customer.address_line2]
            .filter(Boolean)
            .join(", ") || "—"}
        </Field>
        <Field label="Ort">
          {[customer.postal_code, customer.city].filter(Boolean).join(" ") || "—"}
        </Field>
      </dl>
      <h2 className={groupHeading}>Kontakt</h2>
      <dl className={groupFields}>
        <Field label="Kontaktperson">{customer.contact_name ?? "—"}</Field>
        <Field label="E-post">{customer.email ?? "—"}</Field>
        <Field label="Telefon">{customer.phone ?? "—"}</Field>
      </dl>
      </div>

      {/* Facilities (Anläggningar). */}
      <FacilitiesSection
        customerId={customer.id}
        facilities={facilities}
        filePanels={facilityFilePanels}
      />

      {bookingPanel ? (
        <div className="min-w-0 [&>section>div:first-child>button]:rounded-full [&>section>div:first-child>button]:text-text-primary">
          {bookingPanel}
        </div>
      ) : null}

      {/* Contacts (Kontakter). */}
      <ContactsSection
        customerId={customer.id}
        contacts={contacts}
        facilities={facilities}
        facilityOptions={facilityOptions}
        filePanels={contactFilePanels}
      />

      {/* Files (Filer) — the Story 8.2 entity file panel (own-tenant upload + list). */}
      {filesPanel ? <div className={files}>{filesPanel}</div> : null}

      {/* Honest "not yet built" related areas — never a deferred module. */}
      <section aria-labelledby="customer-related-heading">
        <h2 id="customer-related-heading" className={groupHeading}>Relaterat</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {NOT_YET_BUILT_AREAS.map((area) => (
            <div
              key={area.label}
              data-testid="not-built-area"
              className="min-w-0 rounded-card border border-dashed border-border-default bg-card p-4"
            >
              <p className="text-body font-medium text-text-secondary">{area.label}</p>
              <p className="mt-1 text-label text-text-tertiary">{area.note}</p>
            </div>
          ))}
        </div>
      </section>

      <CustomerDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        mode="edit"
        defaults={editDefaults}
        existingCustomers={[]}
      />
    </section>
  );
}

function Field({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-micro uppercase text-text-tertiary">
        {label}
      </dt>
      <dd className="mt-1.5 rounded-[17px] bg-card px-3.5 py-1.5 text-ds-14 leading-[22px] text-text-primary">{children}</dd>
    </div>
  );
}

function FacilitiesSection({
  customerId,
  facilities,
  filePanels,
}: {
  readonly customerId: string;
  readonly facilities: readonly FacilityRow[];
  readonly filePanels?: Readonly<Record<string, ReactNode>>;
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<FacilityEditDefaults | null>(null);

  return (
    <section aria-labelledby="customer-facilities-heading" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-strong bg-n-100 px-4 py-1.5 sm:px-6">
        <h2 id="customer-facilities-heading" className="text-body font-medium text-text-primary">Anläggningar</h2>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          data-testid="new-facility-button"
          className={createAction}
        >
          Ny anläggning
        </button>
      </div>

      {facilities.length === 0 ? (
        <p
          data-testid="facilities-empty"
          className="mt-3 rounded-card border border-dashed border-border-default bg-card p-6 text-body text-text-secondary"
        >
          Inga anläggningar ännu. En kund kan ha noll eller flera anläggningar.
        </p>
      ) : (
        <ul className="mt-3 space-y-4">
          {facilities.map((f) => (
            <li key={f.id} className="min-w-0 space-y-4 rounded-card border border-border-default bg-card p-4 sm:p-6">
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <h3 className="text-body font-medium text-text-primary">{f.name}</h3>
                  <p className="mt-1 text-label text-text-tertiary">
                    {[f.address_line1, f.postal_code, f.city].filter(Boolean).join(" ") ||
                      "—"}
                  </p>
                </div>
                <div className="flex min-w-0 flex-wrap items-start gap-2 sm:max-w-1/2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        id: f.id,
                        name: f.name,
                        address_line1: f.address_line1,
                        address_line2: f.address_line2,
                        postal_code: f.postal_code,
                        city: f.city,
                      })
                    }
                    className="min-h-control-lg rounded-control px-3 py-2 text-label font-medium text-text-primary underline underline-offset-4 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    Redigera
                  </button>
                  <ArchiveButton
                    kind="facility"
                    id={f.id}
                    customerId={customerId}
                    label={`Arkivera anläggning ${f.name}`}
                    confirmMessage="Arkivera den här anläggningen?"
                    onArchived={() => router.refresh()}
                    compact
                  />
                </div>
              </div>
              {filePanels?.[f.id] ? <div className={files}>{filePanels[f.id]}</div> : null}
            </li>
          ))}
        </ul>
      )}

      <FacilityDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        mode="create"
        customerId={customerId}
      />
      <FacilityDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        mode="edit"
        customerId={customerId}
        defaults={editing ?? undefined}
      />
    </section>
  );
}

function ContactsSection({
  customerId,
  contacts,
  facilities,
  facilityOptions,
  filePanels,
}: {
  readonly customerId: string;
  readonly contacts: readonly ContactRow[];
  readonly facilities: readonly FacilityRow[];
  readonly facilityOptions: readonly FacilityOption[];
  readonly filePanels?: Readonly<Record<string, ReactNode>>;
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<ContactEditDefaults | null>(null);

  const facilityName = (id: string | null): string | null => {
    if (!id) return null;
    return facilities.find((f) => f.id === id)?.name ?? null;
  };

  return (
    <section aria-labelledby="customer-contacts-heading" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-strong bg-n-100 px-4 py-1.5 sm:px-6">
        <h2 id="customer-contacts-heading" className="text-body font-medium text-text-primary">Kontakter</h2>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          data-testid="new-contact-button"
          className={createAction}
        >
          Ny kontakt
        </button>
      </div>

      {contacts.length === 0 ? (
        <p
          data-testid="contacts-empty"
          className="mt-3 rounded-card border border-dashed border-border-default bg-card p-6 text-body text-text-secondary"
        >
          Inga kontakter ännu.
        </p>
      ) : (
        <ul className="mt-3 space-y-4">
          {contacts.map((c) => (
            <li key={c.id} className="min-w-0 space-y-4 rounded-card border border-border-default bg-card p-4 sm:p-6">
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <h3 className="flex flex-wrap items-center gap-2 text-body font-medium text-text-primary">
                    {c.name}
                    {c.is_primary && (
                      <span className="rounded-chip bg-sunken px-2 py-1 text-label font-medium text-text-secondary">
                        Primär
                      </span>
                    )}
                  </h3>
                  <p className="mt-1 text-label text-text-tertiary">
                    {[c.role_label, c.email, c.phone]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                  {facilityName(c.facility_id) && <p className="mt-3 inline-flex min-h-control-lg max-w-full items-center rounded-chip bg-sunken px-3 py-2 text-label text-text-secondary">
                    Anläggning: {facilityName(c.facility_id)}
                  </p>}
                </div>
                <div className="flex min-w-0 flex-wrap items-start gap-2 sm:max-w-1/2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        id: c.id,
                        name: c.name,
                        facility_id: c.facility_id,
                        email: c.email,
                        phone: c.phone,
                        role_label: c.role_label,
                        is_primary: c.is_primary,
                      })
                    }
                    className="min-h-control-lg rounded-control px-3 py-2 text-label font-medium text-text-primary underline underline-offset-4 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    Redigera
                  </button>
                  <ArchiveButton
                    kind="contact"
                    id={c.id}
                    customerId={customerId}
                    label={`Arkivera kontakt ${c.name}`}
                    confirmMessage="Arkivera den här kontakten?"
                    onArchived={() => router.refresh()}
                    compact
                  />
                </div>
              </div>
              {filePanels?.[c.id] ? <div className={files}>{filePanels[c.id]}</div> : null}
            </li>
          ))}
        </ul>
      )}

      <ContactDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        mode="create"
        customerId={customerId}
        facilities={facilityOptions}
      />
      <ContactDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        mode="edit"
        customerId={customerId}
        facilities={facilityOptions}
        defaults={editing ?? undefined}
      />
    </section>
  );
}
