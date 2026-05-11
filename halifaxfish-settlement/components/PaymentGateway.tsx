"use client";

import React, { useState } from "react";
import {
  CreditCard,
  Building2,
  Shield,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  DollarSign,
} from "lucide-react";
import { PaymentMethod, SmartInvoice } from "@/lib/types";
import { formatCAD } from "@/lib/settlement-engine";
import { cn } from "@/lib/utils";

interface PaymentOption {
  id: PaymentMethod;
  title: string;
  subtitle: string;
  description: string;
  icon: React.ReactNode;
  badge?: string;
  badgeColor?: string;
  pros: string[];
  estimatedTime: string;
}

const PAYMENT_OPTIONS: PaymentOption[] = [
  {
    id: "interac",
    title: "Interac e-Transfer",
    subtitle: "Option A – Instant Bank Transfer",
    description:
      "Send funds directly to the fisherman's bank account via Canada's standard e-Transfer network. Funds typically arrive within minutes.",
    icon: <Building2 className="h-6 w-6" />,
    badge: "RECOMMENDED",
    badgeColor: "bg-green-500 text-white",
    pros: ["Near-instant settlement", "Zero platform cut on transfer", "Familiar to all Canadians"],
    estimatedTime: "~30 seconds to 30 minutes",
  },
  {
    id: "stripe",
    title: "Stripe Connect Direct Deposit",
    subtitle: "Option A – Instant Bank Transfer",
    description:
      "Route payment through Stripe Connect for automated ACH/EFT direct deposit. Ideal for buyers with existing Stripe business accounts.",
    icon: <CreditCard className="h-6 w-6" />,
    badge: "DIGITAL",
    badgeColor: "bg-blue-500 text-white",
    pros: ["Automated record-keeping", "Multi-currency support", "Stripe fraud protection"],
    estimatedTime: "1–2 business days",
  },
  {
    id: "escrow",
    title: "Platform Escrow",
    subtitle: "Option B – Escrow Service (担保交易)",
    description:
      "Buyer deposits the full bid amount into the HalifaxFish escrow wallet when winning the auction. Funds are released to the fisherman ONLY after the Digital Handover QR code is scanned and confirmed.",
    icon: <Shield className="h-6 w-6" />,
    badge: "SECURE",
    badgeColor: "bg-purple-500 text-white",
    pros: [
      "Maximum protection for both parties",
      "Funds locked until QR scan confirmed",
      "Dispute resolution available",
    ],
    estimatedTime: "Instant release upon QR confirmation",
  },
  {
    id: "credit_ledger",
    title: "Credit Ledger",
    subtitle: "Option C – Account Period Record (账期记录)",
    description:
      "For established long-term buyer-fisherman relationships. Record this transaction as a credit entry in the ledger. The outstanding balance accumulates and is settled in a weekly manual payout run.",
    icon: <BookOpen className="h-6 w-6" />,
    badge: "CREDIT",
    badgeColor: "bg-cyan-500 text-white",
    pros: ["No immediate cash movement required", "Batch weekly settlements", "Track running balance"],
    estimatedTime: "Weekly settlement cycle",
  },
];

interface PaymentGatewayProps {
  invoice: SmartInvoice;
  onPaymentMethodSelected: (method: PaymentMethod, details?: Record<string, string>) => void;
  disabled?: boolean;
}

export function PaymentGateway({
  invoice,
  onPaymentMethodSelected,
  disabled = false,
}: PaymentGatewayProps) {
  const [selected, setSelected] = useState<PaymentMethod | null>(
    invoice.selectedPaymentMethod ?? null
  );
  const [interacEmail, setInteracEmail] = useState(invoice.buyer.email ?? "");
  const [confirmed, setConfirmed] = useState(false);

  function handleSelect(method: PaymentMethod) {
    if (disabled) return;
    setSelected(method);
    setConfirmed(false);
  }

  function handleConfirm() {
    if (!selected) return;
    const details: Record<string, string> = {};
    if (selected === "interac") details.recipientEmail = interacEmail;
    onPaymentMethodSelected(selected, details);
    setConfirmed(true);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-900">Payment Gateway</h2>
        <div className="text-right">
          <p className="text-xs text-gray-500">Total Due from Buyer</p>
          <p className="text-2xl font-black text-blue-700">{formatCAD(invoice.totalDueFromBuyer)}</p>
          <p className="text-xs text-gray-500">Net to Fisherman: {formatCAD(invoice.netPayoutToFisherman)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {PAYMENT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            onClick={() => handleSelect(opt.id)}
            disabled={disabled}
            className={cn(
              "relative text-left rounded-xl border-2 p-4 transition-all duration-200 cursor-pointer",
              selected === opt.id
                ? "border-blue-600 bg-blue-50 shadow-md"
                : "border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/40",
              disabled && "opacity-50 cursor-not-allowed"
            )}
          >
            {opt.badge && (
              <span
                className={cn(
                  "absolute top-3 right-3 text-[10px] font-bold px-2 py-0.5 rounded-full",
                  opt.badgeColor
                )}
              >
                {opt.badge}
              </span>
            )}

            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "mt-0.5 rounded-lg p-2",
                  selected === opt.id ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600"
                )}
              >
                {opt.icon}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-900 text-sm leading-tight">{opt.title}</p>
                <p className="text-[11px] text-gray-500 mt-0.5">{opt.subtitle}</p>
              </div>
            </div>

            <p className="mt-3 text-xs text-gray-600 leading-snug">{opt.description}</p>

            <ul className="mt-3 space-y-1">
              {opt.pros.map((pro) => (
                <li key={pro} className="flex items-start gap-1.5 text-xs text-gray-600">
                  <CheckCircle2 className="h-3.5 w-3.5 text-green-500 mt-0.5 shrink-0" />
                  {pro}
                </li>
              ))}
            </ul>

            <div className="mt-3 flex items-center gap-1.5 text-xs text-gray-500">
              <DollarSign className="h-3.5 w-3.5" />
              Settlement time: <span className="font-medium text-gray-700">{opt.estimatedTime}</span>
            </div>

            {selected === opt.id && (
              <div className="absolute inset-0 rounded-xl ring-2 ring-blue-600 pointer-events-none" />
            )}
          </button>
        ))}
      </div>

      {/* Interac email input */}
      {selected === "interac" && !disabled && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4 space-y-2">
          <p className="text-sm font-semibold text-green-800 flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            Interac e-Transfer Details
          </p>
          <label className="block text-xs text-green-700">
            Recipient Email (fisherman&apos;s registered Interac email)
          </label>
          <input
            type="email"
            value={interacEmail}
            onChange={(e) => setInteracEmail(e.target.value)}
            placeholder="fisherman@example.com"
            className="w-full rounded-md border border-green-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
          />
          <p className="text-xs text-green-600">
            Amount to send: <strong>{formatCAD(invoice.totalDueFromBuyer)} CAD</strong> — include
            invoice number <strong>{invoice.invoiceNumber}</strong> in the message field.
          </p>
        </div>
      )}

      {/* Escrow info */}
      {selected === "escrow" && !disabled && (
        <div className="rounded-lg border border-purple-200 bg-purple-50 p-4 space-y-2">
          <p className="text-sm font-semibold text-purple-800 flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Escrow Workflow
          </p>
          <ol className="text-xs text-purple-700 space-y-1 list-decimal list-inside">
            <li>Buyer deposits {formatCAD(invoice.totalDueFromBuyer)} CAD into platform escrow wallet.</li>
            <li>Fisherman delivers catch and presents QR code handover.</li>
            <li>Buyer scans QR code to confirm digital handover.</li>
            <li>Platform automatically releases {formatCAD(invoice.netPayoutToFisherman)} CAD to fisherman.</li>
          </ol>
          <div className="flex items-start gap-1.5 mt-2">
            <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700">
              Funds are held securely until QR confirmation. Disputes must be raised within 24 hours.
            </p>
          </div>
        </div>
      )}

      {/* Credit Ledger info */}
      {selected === "credit_ledger" && !disabled && (
        <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-4 space-y-2">
          <p className="text-sm font-semibold text-cyan-800 flex items-center gap-2">
            <BookOpen className="h-4 w-4" />
            Credit Ledger Entry
          </p>
          <p className="text-xs text-cyan-700">
            {formatCAD(invoice.netPayoutToFisherman)} CAD will be recorded as an outstanding credit for{" "}
            <strong>{invoice.catchRecord.fisherman.name}</strong>. This amount will be included in
            the weekly batch payout processed every Friday. The buyer ({invoice.buyer.name}) is
            responsible for settling the balance by the due date.
          </p>
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700">
              Only available to verified long-term partners with a credit limit. Late payment may
              result in account suspension.
            </p>
          </div>
        </div>
      )}

      {/* Confirm button */}
      {selected && !confirmed && !disabled && (
        <button
          onClick={handleConfirm}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 px-6 text-white font-semibold text-sm hover:bg-blue-700 active:scale-95 transition-all shadow-md"
        >
          Confirm Payment Method: {PAYMENT_OPTIONS.find((o) => o.id === selected)?.title}
          <ArrowRight className="h-4 w-4" />
        </button>
      )}

      {confirmed && (
        <div className="flex items-center gap-2 rounded-xl bg-green-50 border border-green-200 p-4">
          <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-green-800">Payment method confirmed.</p>
            <p className="text-xs text-green-600">
              Proceed to finalize the settlement and generate the PDF receipt.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
