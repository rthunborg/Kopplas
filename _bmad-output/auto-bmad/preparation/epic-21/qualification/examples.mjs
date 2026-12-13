// Invented observations for review. IDs, replay digest and account codes are opaque labels.
// The planned Stockholm interval spans the spring clock change, but contains two local days.
export const reservation = {
  tenantId: "T", orderId: "O", customerId: "C",
  servicePeriod: { startDate: "2026-03-28", endDateExclusive: "2026-03-30" },
  lines: [
    { lineId: "L1", description: "Maskinhyra A", unitPriceExVatOre: 12345 },
    { lineId: "L2", description: "Maskinhyra B", unitPriceExVatOre: 8000 },
  ],
};

// These are earlier Kopplas events. A first partial return left L2 out until the second return.
export const priorReturns = [
  { tenantId: "T", orderId: "O", lineId: "L1", returnEventId: "E1",
    approval: { approvedBy: "operator", approvedAt: "2026-03-29T09:00:00Z" } },
  { tenantId: "T", orderId: "O", lineId: "L2", returnEventId: "E2", approval: { approvedBy: "operator", approvedAt: "2026-04-01T10:00:00Z" } },
];

export const waiting = [
  { tenantId: "T", sourceType: "rental", sourceId: "R1", customerId: "C",
    orderId: "O", lineId: "L1", returnEventId: "E1", description: "Maskinhyra A",
    servicePeriod: { startDate: "2026-03-28", endDateExclusive: "2026-03-30" },
    quantity: 2, unit: "dag", unitPriceExVatOre: 12345, discountOre: 0, netOre: 24690,
    approval: { approvedBy: "operator", approvedAt: "2026-03-29T09:00:00Z" }, disputed: false },
  { tenantId: "T", sourceType: "rental", sourceId: "R2", customerId: "C",
    orderId: "O", lineId: "L2", returnEventId: "E2", description: "Maskinhyra B",
    servicePeriod: { startDate: "2026-03-28", endDateExclusive: "2026-03-30" },
    quantity: 2, unit: "dag", unitPriceExVatOre: 8000, discountOre: 0, netOre: 16000,
    approval: { approvedBy: "operator", approvedAt: "2026-04-01T10:00:00Z" }, disputed: false },
];

export const originalReceipt = {
  tenantId: "T", actor: "operator", command: "return", key: "attempt-A",
  payloadHash: "digest-A", returnEventId: "E1", lineId: "L1",
};

// Future E26 observation for one machine-cost example with resolved accounting facts.
export const resolved = {
  ...structuredClone(waiting[0]),
  vatType: "STANDARD_VAT_25", vatRateBp: 2500, deductionClassification: "NONE",
  account: "account-A", project: "project-A", costCenter: "center-A",
  basisId: null, invoicedAt: null,
};
