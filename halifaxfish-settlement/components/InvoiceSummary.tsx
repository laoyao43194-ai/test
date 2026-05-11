"use client";

import React from "react";
import { SmartInvoice } from "@/lib/types";
import { formatCAD, formatWeight } from "@/lib/settlement-engine";
import {
  Receipt,
  Fish,
  User,
  Scale,
  Banknote,
  Calendar,
  Hash,
} from "lucide-react";
import { Badge } from "./ui/Badge";

interface InvoiceSummaryProps {
  invoice: SmartInvoice;
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between py-2 px-3 rounded-lg ${
        highlight ? "bg-blue-600 text-white" : "bg-white"
      }`}
    >
      <span className={`text-xs ${highlight ? "text-blue-100 font-semibold" : "text-gray-500"}`}>
        {label}
      </span>
      <span className={`text-sm font-bold ${highlight ? "text-white" : "text-gray-900"}`}>
        {value}
      </span>
    </div>
  );
}

export function InvoiceSummary({ invoice }: InvoiceSummaryProps) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-gray-50 overflow-hidden shadow-sm">
      {/* Header */}
      <div className="bg-blue-700 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Receipt className="h-5 w-5 text-white" />
          <div>
            <p className="text-sm font-bold text-white">Smart Invoice</p>
            <p className="text-xs text-blue-200">{invoice.invoiceNumber}</p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap justify-end">
          {invoice.isExportReady && <Badge variant="export">Export Ready</Badge>}
          <Badge
            variant={
              invoice.paymentStatus === "completed"
                ? "success"
                : invoice.paymentStatus === "escrow_held"
                ? "escrow"
                : invoice.paymentStatus === "credited"
                ? "credit"
                : "warning"
            }
          >
            {invoice.paymentStatus.replace("_", " ").toUpperCase()}
          </Badge>
        </div>
      </div>

      {/* Catch & Party Info */}
      <div className="p-4 grid grid-cols-2 gap-3">
        <div className="col-span-2 rounded-xl border border-gray-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-2 text-gray-700">
            <Fish className="h-4 w-4 text-blue-600" />
            <span className="text-xs font-semibold uppercase tracking-wide text-blue-700">
              Catch
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            <span className="text-gray-500">Catch ID</span>
            <span className="font-mono text-gray-800 text-right truncate">
              {invoice.catchRecord.catchId}
            </span>
            <span className="text-gray-500">Species</span>
            <span className="text-gray-800 text-right">{invoice.catchRecord.speciesLabel}</span>
            <span className="text-gray-500">Grade</span>
            <span className="text-gray-800 font-semibold text-right">
              {invoice.catchRecord.grade}
            </span>
            <span className="text-gray-500">Landing Date</span>
            <span className="text-gray-800 text-right">
              {new Date(invoice.catchRecord.landingDate).toLocaleDateString("en-CA")}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-green-600" />
            <span className="text-xs font-semibold uppercase tracking-wide text-green-700">
              Seller
            </span>
          </div>
          <p className="text-sm font-semibold text-gray-900">
            {invoice.catchRecord.fisherman.name}
          </p>
          <p className="text-xs text-gray-500">{invoice.catchRecord.fisherman.vesselName}</p>
          <p className="text-xs text-gray-500">
            Lic: {invoice.catchRecord.fisherman.licenseNumber}
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-amber-600" />
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-700">
              Buyer
            </span>
          </div>
          <p className="text-sm font-semibold text-gray-900">{invoice.buyer.name}</p>
          <p className="text-xs text-gray-500">{invoice.buyer.companyName ?? "Individual"}</p>
          <p className="text-xs text-gray-500">Lic: {invoice.buyer.licenseNumber}</p>
        </div>
      </div>

      {/* Weight Reconciliation */}
      <div className="px-4 pb-3">
        <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-blue-600" />
            <span className="text-xs font-semibold uppercase tracking-wide text-blue-700">
              Weight Reconciliation
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-gray-50 p-2">
              <p className="text-[10px] text-gray-500">Estimated</p>
              <p className="text-sm font-bold text-gray-800">
                {formatWeight(invoice.estimatedWeightKg)}
              </p>
            </div>
            <div className="rounded-lg bg-blue-50 p-2 border border-blue-200">
              <p className="text-[10px] text-blue-600 font-medium">Final Verified</p>
              <p className="text-sm font-bold text-blue-800">
                {formatWeight(invoice.finalVerifiedWeightKg)}
              </p>
            </div>
            <div
              className={`rounded-lg p-2 ${
                invoice.weightDifferenceKg >= 0
                  ? "bg-green-50 border border-green-200"
                  : "bg-red-50 border border-red-200"
              }`}
            >
              <p className="text-[10px] text-gray-500">Δ Difference</p>
              <p
                className={`text-sm font-bold ${
                  invoice.weightDifferenceKg >= 0 ? "text-green-700" : "text-red-700"
                }`}
              >
                {invoice.weightDifferenceKg >= 0 ? "+" : ""}
                {formatWeight(invoice.weightDifferenceKg)}
              </p>
            </div>
          </div>
          <p className="text-xs text-gray-400 text-center">
            Bid price: {formatCAD(invoice.winningBidPricePerKg)}/kg
          </p>
        </div>
      </div>

      {/* Price Breakdown */}
      <div className="px-4 pb-3">
        <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-1">
          <div className="flex items-center gap-2 mb-2">
            <Banknote className="h-4 w-4 text-blue-600" />
            <span className="text-xs font-semibold uppercase tracking-wide text-blue-700">
              Price Breakdown
            </span>
          </div>
          <Row
            label={`${formatWeight(invoice.finalVerifiedWeightKg)} × ${formatCAD(invoice.winningBidPricePerKg)}/kg`}
            value={`= ${formatCAD(invoice.grossPayout)}`}
          />
          {invoice.fees.map((fee, i) => (
            <Row
              key={i}
              label={`− ${fee.description}`}
              value={`(${formatCAD(fee.amount)})`}
            />
          ))}
          {invoice.taxes.map((tax, i) => (
            <Row
              key={i}
              label={
                tax.type === "zero_rated"
                  ? "HST (Zero-Rated)"
                  : `+ ${tax.type} ${(tax.rate * 100).toFixed(0)}%`
              }
              value={tax.amount > 0 ? formatCAD(tax.amount) : "Nil"}
            />
          ))}
          <div className="border-t border-gray-100 pt-2 space-y-1">
            <Row
              label="Net to Fisherman"
              value={formatCAD(invoice.netPayoutToFisherman)}
            />
            <Row
              label="Total Due from Buyer"
              value={formatCAD(invoice.totalDueFromBuyer)}
              highlight
            />
          </div>
        </div>
      </div>

      {/* Timestamps */}
      <div className="px-4 pb-4 space-y-1">
        <div className="flex items-center gap-1.5 text-xs text-gray-400">
          <Calendar className="h-3.5 w-3.5" />
          Generated:{" "}
          {new Date(invoice.generatedAt).toLocaleString("en-CA", {
            timeZone: "America/Halifax",
            dateStyle: "medium",
            timeStyle: "short",
          })}{" "}
          ADT
        </div>
        <div className="flex items-center gap-1.5 text-xs text-gray-400">
          <Hash className="h-3.5 w-3.5" />
          Catch ID: {invoice.catchRecord.catchId}
        </div>
      </div>
    </div>
  );
}
