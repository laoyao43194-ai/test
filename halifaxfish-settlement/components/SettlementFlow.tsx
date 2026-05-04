"use client";

import React, { useState, useCallback } from "react";
import {
  CatchRecord,
  AuctionBid,
  SmartInvoice,
  PaymentMethod,
  CreditLedgerEntry,
  EscrowDetails,
} from "@/lib/types";
import {
  generateSmartInvoice,
  createEscrowEntry,
  createCreditLedgerEntry,
  advanceSettlementStatus,
} from "@/lib/settlement-engine";
import { WeightInput } from "./WeightInput";
import { InvoiceSummary } from "./InvoiceSummary";
import { PaymentGateway } from "./PaymentGateway";
import { TaxCurrencyPanel } from "./TaxCurrencyPanel";
import { CreditLedger } from "./CreditLedger";
import {
  CheckCircle2,
  Download,
  RefreshCw,
  ChevronRight,
  Anchor,
  Receipt,
  CreditCard,
  Scale,
  BookOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface SettlementFlowProps {
  catchRecord: CatchRecord;
  winningBid: AuctionBid;
  initialQrScanned?: boolean;
}

type Step = "weight" | "invoice" | "payment" | "tax" | "complete";

const STEPS: { id: Step; label: string; icon: React.ReactNode }[] = [
  { id: "weight", label: "Verify Weight", icon: <Scale className="h-4 w-4" /> },
  { id: "invoice", label: "Invoice", icon: <Receipt className="h-4 w-4" /> },
  { id: "payment", label: "Payment", icon: <CreditCard className="h-4 w-4" /> },
  { id: "tax", label: "Tax & Currency", icon: <Scale className="h-4 w-4" /> },
  { id: "complete", label: "Complete", icon: <CheckCircle2 className="h-4 w-4" /> },
];

export function SettlementFlow({
  catchRecord,
  winningBid,
  initialQrScanned = true,
}: SettlementFlowProps) {
  const [currentStep, setCurrentStep] = useState<Step>("weight");
  const [finalWeight, setFinalWeight] = useState<number | null>(null);
  const [invoice, setInvoice] = useState<SmartInvoice | null>(null);
  const [escrowDetails, setEscrowDetails] = useState<EscrowDetails | null>(null);
  const [creditEntries, setCreditEntries] = useState<CreditLedgerEntry[]>([]);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfReady, setPdfReady] = useState(false);

  const currentStepIndex = STEPS.findIndex((s) => s.id === currentStep);

  // Step 1: Weight confirmed → generate invoice
  const handleWeightConfirmed = useCallback(
    (weightKg: number) => {
      setFinalWeight(weightKg);
      const newInvoice = generateSmartInvoice({
        catchRecord,
        winningBid,
        finalVerifiedWeightKg: weightKg,
        feeOptions: { platformFeeRate: 0.01 },
      });
      setInvoice(newInvoice);
      setTimeout(() => setCurrentStep("invoice"), 600);
    },
    [catchRecord, winningBid]
  );

  // Step 3: Payment method selected
  const handlePaymentMethodSelected = useCallback(
    (method: PaymentMethod, details?: Record<string, string>) => {
      if (!invoice) return;

      const updatedInvoice: SmartInvoice = {
        ...invoice,
        selectedPaymentMethod: method,
        paymentStatus: advanceSettlementStatus(invoice.paymentStatus, method),
        paymentReference: details?.recipientEmail
          ? `Interac → ${details.recipientEmail}`
          : undefined,
      };

      if (method === "escrow") {
        setEscrowDetails(createEscrowEntry(updatedInvoice));
      } else if (method === "credit_ledger") {
        const entry = createCreditLedgerEntry(updatedInvoice);
        updatedInvoice.creditDueDate = entry.dueDate;
        setCreditEntries((prev) => [...prev, entry]);
      }

      setInvoice(updatedInvoice);
      setTimeout(() => setCurrentStep("tax"), 600);
    },
    [invoice]
  );

  // Final: generate PDF and complete
  const handleGeneratePDF = useCallback(async () => {
    if (!invoice) return;
    setIsGeneratingPdf(true);
    try {
      const { generateInvoicePDF, downloadPDF } = await import("@/lib/pdf-generator");
      const blob = await generateInvoicePDF(invoice);
      downloadPDF(blob, `${invoice.invoiceNumber}.pdf`);
      setPdfReady(true);

      const completed: SmartInvoice = {
        ...invoice,
        paymentStatus:
          invoice.selectedPaymentMethod === "escrow"
            ? "escrow_held"
            : invoice.selectedPaymentMethod === "credit_ledger"
            ? "credited"
            : "completed",
      };
      setInvoice(completed);
      setCurrentStep("complete");
    } catch (err) {
      console.error("PDF generation failed", err);
    } finally {
      setIsGeneratingPdf(false);
    }
  }, [invoice]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900">
      {/* Top Nav */}
      <header className="sticky top-0 z-10 bg-slate-900/90 backdrop-blur border-b border-white/10">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="rounded-xl bg-blue-600 p-2">
            <Anchor className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-sm font-bold text-white leading-none">HalifaxFish</p>
            <p className="text-xs text-blue-300">Settlement & Payment</p>
          </div>
          <div className="ml-auto text-right">
            <p className="text-xs text-gray-400 leading-none">Catch</p>
            <p className="text-xs font-mono text-blue-300 leading-none mt-0.5">
              {catchRecord.catchId.slice(-8)}
            </p>
          </div>
        </div>
      </header>

      {/* Progress Stepper */}
      <div className="max-w-2xl mx-auto px-4 py-4">
        <div className="flex items-center gap-1 overflow-x-auto pb-2">
          {STEPS.map((step, i) => {
            const done = i < currentStepIndex;
            const active = step.id === currentStep;
            return (
              <React.Fragment key={step.id}>
                <div
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all",
                    active
                      ? "bg-blue-600 text-white shadow-lg shadow-blue-500/30"
                      : done
                      ? "bg-green-600/20 text-green-400"
                      : "bg-white/5 text-gray-500"
                  )}
                >
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <span className="opacity-70">{step.icon}</span>
                  )}
                  {step.label}
                </div>
                {i < STEPS.length - 1 && (
                  <ChevronRight className="h-3.5 w-3.5 text-gray-600 shrink-0" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-2xl mx-auto px-4 pb-8 space-y-4">

        {/* Step 1 – Weight */}
        {(currentStep === "weight" || finalWeight !== null) && (
          <div
            className={cn(
              "transition-all duration-300",
              currentStep !== "weight" && "opacity-60"
            )}
          >
            <WeightInput
              estimatedWeightKg={catchRecord.estimatedWeightKg}
              onWeightConfirmed={handleWeightConfirmed}
              qrScanned={initialQrScanned}
              catchId={catchRecord.catchId}
            />
          </div>
        )}

        {/* Step 2 – Invoice */}
        {invoice && currentStep !== "weight" && (
          <div className="animate-fade-in">
            <InvoiceSummary invoice={invoice} />
            {currentStep === "invoice" && (
              <button
                onClick={() => setCurrentStep("payment")}
                className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 px-6 text-white font-semibold text-sm hover:bg-blue-700 active:scale-95 transition-all shadow-md"
              >
                Review Invoice & Proceed to Payment
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Step 3 – Payment */}
        {invoice && (currentStep === "payment" || currentStep === "tax" || currentStep === "complete") && (
          <div
            className={cn(
              "rounded-2xl border border-white/10 bg-white/5 backdrop-blur p-4",
              (currentStep === "tax" || currentStep === "complete") && "opacity-60 pointer-events-none"
            )}
          >
            <PaymentGateway
              invoice={invoice}
              onPaymentMethodSelected={handlePaymentMethodSelected}
              disabled={currentStep === "tax" || currentStep === "complete"}
            />
          </div>
        )}

        {/* Escrow info box */}
        {escrowDetails && currentStep !== "weight" && (
          <div className="rounded-xl border border-purple-400/30 bg-purple-900/20 p-4 text-sm text-purple-200">
            <p className="font-semibold mb-1">Escrow Reference</p>
            <p className="font-mono text-xs text-purple-300">{escrowDetails.escrowId}</p>
            <p className="text-xs mt-1">
              Status: <strong>{escrowDetails.status.replace("_", " ").toUpperCase()}</strong>
            </p>
          </div>
        )}

        {/* Step 4 – Tax & Currency */}
        {invoice && (currentStep === "tax" || currentStep === "complete") && (
          <div className="rounded-2xl border border-white/10 bg-white p-4">
            <TaxCurrencyPanel invoice={invoice} />
            {currentStep === "tax" && (
              <button
                onClick={handleGeneratePDF}
                disabled={isGeneratingPdf}
                className="mt-4 w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 px-6 text-white font-semibold text-sm hover:bg-emerald-700 active:scale-95 transition-all shadow-md disabled:opacity-50"
              >
                {isGeneratingPdf ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Generating PDF Receipt...
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    Finalize & Download PDF Receipt
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Credit Ledger (if credit method used) */}
        {creditEntries.length > 0 && currentStep !== "weight" && (
          <div>
            <div className="flex items-center gap-2 mb-2 px-1">
              <BookOpen className="h-4 w-4 text-cyan-400" />
              <p className="text-sm font-semibold text-cyan-300">Credit Ledger</p>
            </div>
            <CreditLedger
              entries={creditEntries}
              fishermanName={catchRecord.fisherman.name}
            />
          </div>
        )}

        {/* Step 5 – Complete */}
        {currentStep === "complete" && invoice && (
          <div className="rounded-2xl border border-green-400/30 bg-green-900/20 p-6 text-center space-y-4">
            <div className="flex justify-center">
              <div className="rounded-full bg-green-500/20 p-4">
                <CheckCircle2 className="h-10 w-10 text-green-400" />
              </div>
            </div>
            <div>
              <p className="text-xl font-black text-green-300">Settlement Complete!</p>
              <p className="text-sm text-green-400 mt-1">
                Invoice {invoice.invoiceNumber} has been finalized.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-white/5 p-3">
                <p className="text-xs text-gray-400">Net to Fisherman</p>
                <p className="text-lg font-black text-white">
                  {new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(
                    invoice.netPayoutToFisherman
                  )}
                </p>
              </div>
              <div className="rounded-xl bg-white/5 p-3">
                <p className="text-xs text-gray-400">Total from Buyer</p>
                <p className="text-lg font-black text-white">
                  {new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(
                    invoice.totalDueFromBuyer
                  )}
                </p>
              </div>
            </div>
            {pdfReady && (
              <p className="text-xs text-green-400">
                PDF receipt downloaded. A copy has been recorded for both parties.
              </p>
            )}
            <button
              onClick={() => {
                setCurrentStep("weight");
                setFinalWeight(null);
                setInvoice(null);
                setEscrowDetails(null);
                setCreditEntries([]);
                setPdfReady(false);
              }}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/20 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-all"
            >
              <RefreshCw className="h-4 w-4" />
              Start New Settlement
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
