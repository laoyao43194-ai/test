"use client";

import React from "react";
import { SmartInvoice } from "@/lib/types";
import { formatCAD } from "@/lib/settlement-engine";
import {
  Scale,
  FileCheck,
  Globe,
  Info,
  CheckCircle2,
  XCircle,
} from "lucide-react";

interface TaxCurrencyPanelProps {
  invoice: SmartInvoice;
}

export function TaxCurrencyPanel({ invoice }: TaxCurrencyPanelProps) {
  const isZeroRated = invoice.taxCategory === "zero_rated";
  const hstLine = invoice.taxes.find((t) => t.type === "HST");

  return (
    <div className="space-y-4">
      <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
        <Scale className="h-5 w-5 text-blue-600" />
        Tax & Currency Details
      </h3>

      {/* Currency Block */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-blue-100 p-2">
            <Globe className="h-4 w-4 text-blue-600" />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-900">Currency</p>
            <p className="text-xs text-gray-500">All transactions in Canadian Dollars</p>
          </div>
          <span className="ml-auto rounded-full bg-blue-600 px-3 py-1 text-xs font-bold text-white">
            CAD
          </span>
        </div>
        <p className="text-xs text-gray-500 pl-10">
          HalifaxFish Platform settles all transactions in{" "}
          <strong>Canadian Dollars (CAD)</strong> by default. International buyers may
          convert using their bank&apos;s current rate. Exchange rate documentation is
          the buyer&apos;s responsibility.
        </p>
      </div>

      {/* HST Block */}
      <div
        className={`rounded-xl border p-4 space-y-3 ${
          isZeroRated
            ? "border-green-200 bg-green-50"
            : "border-amber-200 bg-amber-50"
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`rounded-lg p-2 ${
              isZeroRated ? "bg-green-200" : "bg-amber-200"
            }`}
          >
            <Scale
              className={`h-4 w-4 ${
                isZeroRated ? "text-green-700" : "text-amber-700"
              }`}
            />
          </div>
          <div className="flex-1">
            <p className="text-sm font-semibold text-gray-900">
              Harmonized Sales Tax (HST) – Nova Scotia
            </p>
            <p className="text-xs text-gray-500">
              Rate: 15% (5% GST + 10% provincial component)
            </p>
          </div>
          <div className="flex items-center gap-1">
            {isZeroRated ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-green-600" />
                <span className="text-xs font-bold text-green-700">ZERO-RATED</span>
              </>
            ) : (
              <>
                <XCircle className="h-4 w-4 text-amber-600" />
                <span className="text-xs font-bold text-amber-700">HST APPLICABLE</span>
              </>
            )}
          </div>
        </div>

        {isZeroRated ? (
          <div className="pl-10 space-y-1">
            <p className="text-xs text-green-700 font-medium">
              This transaction is exempt from HST.
            </p>
            <p className="text-xs text-green-600">
              Raw seafood sold for export by an international buyer is zero-rated under the
              Canadian Excise Tax Act (ETA), Schedule VI, Part V. No HST is charged
              on this invoice.
            </p>
            <div className="flex items-start gap-1.5 mt-2">
              <Info className="h-3.5 w-3.5 text-green-600 shrink-0 mt-0.5" />
              <p className="text-xs text-green-600">
                Zero-rating applies only to unprocessed/minimally processed raw seafood
                destined for export. Verify buyer&apos;s export license.
              </p>
            </div>
          </div>
        ) : (
          <div className="pl-10 space-y-1">
            <p className="text-xs text-amber-700 font-medium">
              HST is charged on this transaction.
            </p>
            {hstLine && (
              <div className="flex justify-between items-center rounded bg-white/60 px-3 py-2">
                <span className="text-xs text-gray-700">
                  HST @ {(hstLine.rate * 100).toFixed(0)}% on {formatCAD(invoice.grossPayout)}
                </span>
                <span className="text-sm font-bold text-amber-800">
                  {formatCAD(hstLine.amount)}
                </span>
              </div>
            )}
            <p className="text-xs text-amber-600">
              {hstLine?.note}
            </p>
          </div>
        )}
      </div>

      {/* Tax Toggle Toggle (UI info) */}
      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex items-start gap-2">
          <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
          <div className="text-xs text-gray-600 space-y-1">
            <p className="font-semibold text-gray-800">
              HST Toggle – Processed vs. Raw Goods
            </p>
            <p>
              Administrators can toggle HST applicability per transaction in the settings
              panel. By default:
            </p>
            <ul className="list-disc list-inside space-y-0.5 ml-2">
              <li>
                <strong>Raw seafood for export</strong> → Zero-rated (0% HST)
              </li>
              <li>
                <strong>Processed goods (smoked, canned, frozen meals)</strong> → 15% HST
              </li>
              <li>
                <strong>Domestic retail/restaurant buyers</strong> → 15% HST
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Export Ready Tag */}
      {invoice.isExportReady && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-amber-200 p-2">
              <FileCheck className="h-4 w-4 text-amber-700" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-amber-900">Export Ready</p>
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
                  EXPORT
                </span>
              </div>
              <p className="text-xs text-amber-700 mt-1">
                Buyer <strong>{invoice.buyer.name}</strong> ({invoice.buyer.companyName}) is
                flagged as an international exporter. Additional documentation is required for this
                shipment.
              </p>
              {invoice.exportDocumentationRequired && (
                <ul className="mt-2 space-y-1">
                  {invoice.exportDocumentationRequired.map((doc) => (
                    <li key={doc} className="flex items-start gap-1.5 text-xs text-amber-800">
                      <FileCheck className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                      {doc}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
