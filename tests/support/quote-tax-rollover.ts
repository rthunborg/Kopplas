import type { CustomerVisibleQuoteSnapshotSource } from "@/server/commands/quotes/snapshot-build";

export const december = "2026-12-31T22:59:59.999Z";
export const january = "2026-12-31T23:00:00.000Z";

// Synthetic quote estimates only. Each scheme has its own date and disjoint labour.
export function rolloverSource(
  paymentDate: string | null = null,
  finalPaymentDate: string | null = null,
): CustomerVisibleQuoteSnapshotSource {
  const classifications = [
    ...(paymentDate ? ["ROT_LABOR"] : []),
    ...(finalPaymentDate ? ["GREEN_SOLAR_LABOR"] : []),
  ];
  if (!classifications.length) classifications.push("NONE");
  const deductionChoice = paymentDate
    ? (finalPaymentDate ? "ROT_AND_GREEN" : "ROT")
    : (finalPaymentDate ? "GREEN" : "NONE");
  const personAllowanceSlots = deductionChoice === "NONE" ? [] :
    ["PERSON_1", "PERSON_2"].map((slot) => ({
      slot,
      ...(paymentDate ? {
        remainingRotAllowanceOre: 2_000,
        remainingCombinedRotRutAllowanceOre: 2_000,
      } : {}),
      ...(finalPaymentDate ? { remainingGreenAllowanceOre: 1_000 } : {}),
    }));

  return {
    header: {
      id: "calc", customer_id: "customer", facility_id: null, contact_id: null,
      title: "Test", status: "draft",
      tax_input_snapshot: {
        schemaVersion: 2, documentVatType: "STANDARD_VAT_25", buyerVatNumber: null,
        deductionChoice, paymentDate, finalPaymentDate, personAllowanceSlots,
        greenBasisMethod: "ACTUAL_ELIGIBLE_COSTS", genuineFixedPrice: false,
        fixedPriceOre: null, fixedPriceCategorySplitOre: null, fixedPriceRowIds: null,
      },
    },
    sections: [{ id: "section", title: "Test", display_mode: "detailed", sort_order: 1 }],
    rows: classifications.map((classification, i) => ({
      id: `row-${i}`, section_id: "section", row_type: "labor", quantity: 1, unit: "h",
      source_kind: "work_role", unit_sell_ore: 10_000, vat_rate_bp: 2500,
      vat_type: "STANDARD_VAT_25", included_in_invoice_total: true,
      deduction_classification: classification, is_hidden: false, is_optional: false,
      is_selected: null, label: "Test", description: null, quote_note: null, sort_order: i + 1,
    })),
    identity: {
      company_name: "Test AB", org_nr: null, address_line1: null, address_line2: null,
      postal_code: null, city: null, email: null, phone: null, logo_url: null,
      default_vat_display: "company_excl", vat_rate_bp: 2500,
    },
    customer: { display_name: "Test", customer_type: "private", facility_name: null, contact_name: null },
    terms: null, attachments: [], lowMarginWarning: { present: false, thresholdPercent: null },
  };
}
