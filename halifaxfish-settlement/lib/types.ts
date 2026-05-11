// ─── Core Domain Types ────────────────────────────────────────────────────────

export type FishSpecies =
  | "lobster"
  | "snow_crab"
  | "halibut"
  | "cod"
  | "haddock"
  | "herring"
  | "mackerel"
  | "other";

export type CatchGrade = "A" | "B" | "C" | "ungraded";

export interface FishermanInfo {
  id: string;
  name: string;
  licenseNumber: string;
  vesselName: string;
  vesselId: string;
  bankAccountHint?: string; // last 4 digits for display
  phone?: string;
  email?: string;
}

export interface BuyerInfo {
  id: string;
  name: string;
  companyName?: string;
  licenseNumber: string;
  phone?: string;
  email?: string;
  isInternationalExporter: boolean;
  preferredPaymentMethod?: PaymentMethod;
}

export interface CatchRecord {
  catchId: string;
  species: FishSpecies;
  speciesLabel: string;
  grade: CatchGrade;
  estimatedWeightKg: number;
  landingDate: string; // ISO date
  vesselId: string;
  qrCodeData: string; // encoded catch handover token
  fisherman: FishermanInfo;
  notes?: string;
}

export interface AuctionBid {
  bidId: string;
  catchId: string;
  buyer: BuyerInfo;
  bidPricePerKg: number; // in CAD
  bidTimestamp: string; // ISO datetime
  isWinningBid: boolean;
}

// ─── Settlement / Invoice Types ────────────────────────────────────────────────

export type PaymentMethod = "interac" | "stripe" | "escrow" | "credit_ledger";
export type SettlementStatus =
  | "pending"
  | "awaiting_payment"
  | "escrow_held"
  | "completed"
  | "credited";
export type TaxCategory = "zero_rated" | "hst_applicable";
export type CurrencyCode = "CAD" | "USD";

export interface FeeLineItem {
  description: string;
  rate: number; // e.g. 0.01 for 1%
  amount: number; // computed in CAD
}

export interface TaxLineItem {
  type: "HST" | "GST" | "zero_rated";
  rate: number; // e.g. 0.15 for 15%
  amount: number; // in CAD
  note?: string;
}

export interface InvoiceLineItem {
  description: string;
  quantity: number; // kg
  unitPrice: number; // CAD/kg
  subtotal: number; // CAD
}

export interface SmartInvoice {
  invoiceNumber: string;
  generatedAt: string; // ISO datetime
  catchRecord: CatchRecord;
  buyer: BuyerInfo;

  // Weight reconciliation
  estimatedWeightKg: number;
  finalVerifiedWeightKg: number;
  weightDifferenceKg: number;

  // Pricing
  winningBidPricePerKg: number; // CAD/kg
  grossPayout: number; // finalVerifiedWeightKg * winningBidPricePerKg

  // Deductions
  fees: FeeLineItem[];
  totalFees: number;

  // Tax
  taxCategory: TaxCategory;
  taxes: TaxLineItem[];
  totalTax: number;

  // Totals
  netPayoutToFisherman: number; // grossPayout - totalFees
  totalDueFromBuyer: number; // grossPayout + totalTax

  // Currency
  currency: CurrencyCode;
  exchangeRateNote?: string;

  // Export flag
  isExportReady: boolean;
  exportDocumentationRequired?: string[];

  // Payment
  selectedPaymentMethod?: PaymentMethod;
  paymentStatus: SettlementStatus;
  paymentReference?: string;

  // Credit ledger
  creditDueDate?: string; // ISO date for credit settlements
}

// ─── Payment Gateway Types ─────────────────────────────────────────────────────

export interface InteracPaymentDetails {
  recipientEmail: string;
  recipientName: string;
  securityQuestion?: string;
  securityAnswer?: string;
  referenceNote: string;
  amount: number;
}

export interface StripePaymentDetails {
  connectedAccountId?: string;
  amount: number; // in cents
  currency: string;
  description: string;
  statementDescriptor?: string;
}

export interface EscrowDetails {
  escrowId: string;
  catchId: string;
  buyerId: string;
  fishermanId: string;
  amount: number;
  depositedAt?: string;
  releasedAt?: string;
  qrConfirmationRequired: boolean;
  status: "pending_deposit" | "held" | "released" | "disputed";
}

export interface CreditLedgerEntry {
  entryId: string;
  catchId: string;
  invoiceNumber: string;
  fishermanId: string;
  buyerId: string;
  amount: number;
  dueDate: string; // ISO date
  settledAt?: string;
  weekEndingDate: string;
  notes?: string;
  status: "outstanding" | "partial" | "settled";
}

// ─── Settlement Session ────────────────────────────────────────────────────────

export interface SettlementSession {
  sessionId: string;
  catchRecord: CatchRecord;
  winningBid: AuctionBid;
  qrScannedAt?: string;
  finalVerifiedWeightKg?: number;
  invoice?: SmartInvoice;
  paymentMethod?: PaymentMethod;
  escrowDetails?: EscrowDetails;
  creditEntry?: CreditLedgerEntry;
  completedAt?: string;
  status: SettlementStatus;
}

// ─── Utility ──────────────────────────────────────────────────────────────────

export const PLATFORM_SERVICE_FEE_RATE = 0.01; // 1%
export const HST_RATE = 0.15; // 15% Nova Scotia HST
export const DEFAULT_CURRENCY: CurrencyCode = "CAD";
export const FUEL_ADVANCE_LABEL = "Fuel Advance Recovery";
export const PLATFORM_FEE_LABEL = "Platform Service Fee (1%)";
