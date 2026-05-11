import {
  SmartInvoice,
  CatchRecord,
  BuyerInfo,
  AuctionBid,
  FeeLineItem,
  TaxLineItem,
  TaxCategory,
  SettlementStatus,
  CreditLedgerEntry,
  EscrowDetails,
  PLATFORM_SERVICE_FEE_RATE,
  HST_RATE,
  DEFAULT_CURRENCY,
  PLATFORM_FEE_LABEL,
} from "./types";
import { formatISO, addDays, endOfWeek } from "date-fns";

// ─── Invoice Number Generator ─────────────────────────────────────────────────

export function generateInvoiceNumber(catchId: string): string {
  const date = new Date();
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = catchId.slice(-4).toUpperCase();
  return `HFX-${ymd}-${suffix}`;
}

// ─── Tax Calculation ──────────────────────────────────────────────────────────

/**
 * Determine tax category:
 * - Raw seafood sold for export → zero-rated
 * - Processed goods or domestic retail → HST applicable
 */
export function determineTaxCategory(
  buyer: BuyerInfo,
  isProcessedGoods = false
): TaxCategory {
  if (buyer.isInternationalExporter && !isProcessedGoods) {
    return "zero_rated";
  }
  return "hst_applicable";
}

export function computeTaxLines(
  grossAmount: number,
  taxCategory: TaxCategory
): TaxLineItem[] {
  if (taxCategory === "zero_rated") {
    return [
      {
        type: "zero_rated",
        rate: 0,
        amount: 0,
        note: "Zero-rated: raw seafood export – HST not applicable (ETA s.123)",
      },
    ];
  }
  return [
    {
      type: "HST",
      rate: HST_RATE,
      amount: round2(grossAmount * HST_RATE),
      note: "Nova Scotia Harmonized Sales Tax (HST)",
    },
  ];
}

// ─── Fee Calculation ──────────────────────────────────────────────────────────

export interface FeeOptions {
  platformFeeRate?: number;
  fuelAdvanceAmount?: number;
  additionalFees?: Array<{ description: string; rate?: number; amount?: number }>;
}

export function computeFees(
  grossPayout: number,
  options: FeeOptions = {}
): FeeLineItem[] {
  const fees: FeeLineItem[] = [];

  const feeRate = options.platformFeeRate ?? PLATFORM_SERVICE_FEE_RATE;
  fees.push({
    description: PLATFORM_FEE_LABEL,
    rate: feeRate,
    amount: round2(grossPayout * feeRate),
  });

  if (options.fuelAdvanceAmount && options.fuelAdvanceAmount > 0) {
    fees.push({
      description: "Fuel Advance Recovery",
      rate: 0,
      amount: round2(options.fuelAdvanceAmount),
    });
  }

  for (const extra of options.additionalFees ?? []) {
    const amount = extra.amount ?? (extra.rate ? round2(grossPayout * extra.rate) : 0);
    fees.push({
      description: extra.description,
      rate: extra.rate ?? 0,
      amount,
    });
  }

  return fees;
}

// ─── Export Documentation ─────────────────────────────────────────────────────

export function getExportDocumentationList(species: string): string[] {
  return [
    "Canadian Seafood Export Certificate (CFIA)",
    "Health Certificate – CFIA Form HCEXP",
    "Bill of Lading",
    `Species-specific export permit: ${species}`,
    "Buyer's Import License (destination country)",
  ];
}

// ─── Smart Invoice Generator ──────────────────────────────────────────────────

export interface InvoiceInput {
  catchRecord: CatchRecord;
  winningBid: AuctionBid;
  finalVerifiedWeightKg: number;
  feeOptions?: FeeOptions;
  isProcessedGoods?: boolean;
}

export function generateSmartInvoice(input: InvoiceInput): SmartInvoice {
  const { catchRecord, winningBid, finalVerifiedWeightKg, feeOptions, isProcessedGoods } =
    input;
  const buyer = winningBid.buyer;

  const grossPayout = round2(finalVerifiedWeightKg * winningBid.bidPricePerKg);
  const fees = computeFees(grossPayout, feeOptions);
  const totalFees = round2(fees.reduce((s, f) => s + f.amount, 0));
  const netPayoutToFisherman = round2(grossPayout - totalFees);

  const taxCategory = determineTaxCategory(buyer, isProcessedGoods);
  const taxes = computeTaxLines(grossPayout, taxCategory);
  const totalTax = round2(taxes.reduce((s, t) => s + t.amount, 0));
  const totalDueFromBuyer = round2(grossPayout + totalTax);

  const isExportReady = buyer.isInternationalExporter;
  const exportDocumentationRequired = isExportReady
    ? getExportDocumentationList(catchRecord.speciesLabel)
    : undefined;

  return {
    invoiceNumber: generateInvoiceNumber(catchRecord.catchId),
    generatedAt: new Date().toISOString(),
    catchRecord,
    buyer,
    estimatedWeightKg: catchRecord.estimatedWeightKg,
    finalVerifiedWeightKg,
    weightDifferenceKg: round2(finalVerifiedWeightKg - catchRecord.estimatedWeightKg),
    winningBidPricePerKg: winningBid.bidPricePerKg,
    grossPayout,
    fees,
    totalFees,
    taxCategory,
    taxes,
    totalTax,
    netPayoutToFisherman,
    totalDueFromBuyer,
    currency: DEFAULT_CURRENCY,
    isExportReady,
    exportDocumentationRequired,
    paymentStatus: "pending",
  };
}

// ─── Escrow Builder ───────────────────────────────────────────────────────────

export function createEscrowEntry(invoice: SmartInvoice): EscrowDetails {
  return {
    escrowId: `ESC-${Date.now()}`,
    catchId: invoice.catchRecord.catchId,
    buyerId: invoice.buyer.id,
    fishermanId: invoice.catchRecord.fisherman.id,
    amount: invoice.totalDueFromBuyer,
    qrConfirmationRequired: true,
    status: "pending_deposit",
  };
}

// ─── Credit Ledger Builder ────────────────────────────────────────────────────

export function createCreditLedgerEntry(invoice: SmartInvoice): CreditLedgerEntry {
  const now = new Date();
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 }); // Monday-based week
  return {
    entryId: `CRD-${Date.now()}`,
    catchId: invoice.catchRecord.catchId,
    invoiceNumber: invoice.invoiceNumber,
    fishermanId: invoice.catchRecord.fisherman.id,
    buyerId: invoice.buyer.id,
    amount: invoice.netPayoutToFisherman,
    dueDate: formatISO(addDays(weekEnd, 2), { representation: "date" }),
    weekEndingDate: formatISO(weekEnd, { representation: "date" }),
    status: "outstanding",
  };
}

// ─── Settlement Status Transition ─────────────────────────────────────────────

export function advanceSettlementStatus(
  current: SettlementStatus,
  method: "interac" | "stripe" | "escrow" | "credit_ledger"
): SettlementStatus {
  if (method === "escrow") return "escrow_held";
  if (method === "credit_ledger") return "credited";
  return "awaiting_payment";
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatCAD(amount: number): string {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatWeight(kg: number): string {
  return `${kg.toFixed(2)} kg`;
}
