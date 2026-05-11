"use client";

import React from "react";
import { CreditLedgerEntry } from "@/lib/types";
import { formatCAD } from "@/lib/settlement-engine";
import { BookOpen, Calendar, User, CheckCircle2, Clock, AlertTriangle } from "lucide-react";

interface CreditLedgerProps {
  entries: CreditLedgerEntry[];
  fishermanName?: string;
}

export function CreditLedger({ entries, fishermanName }: CreditLedgerProps) {
  const outstanding = entries.filter((e) => e.status === "outstanding");
  const settled = entries.filter((e) => e.status === "settled");
  const totalOutstanding = outstanding.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-sm">
      {/* Header */}
      <div className="bg-cyan-700 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-white" />
          <div>
            <p className="text-sm font-bold text-white">Credit Ledger</p>
            {fishermanName && (
              <p className="text-xs text-cyan-200">Account: {fishermanName}</p>
            )}
          </div>
        </div>
        {totalOutstanding > 0 && (
          <div className="text-right">
            <p className="text-xs text-cyan-200">Outstanding</p>
            <p className="text-lg font-black text-white">{formatCAD(totalOutstanding)}</p>
          </div>
        )}
      </div>

      {/* Entries */}
      <div className="divide-y divide-gray-100">
        {entries.length === 0 && (
          <div className="p-6 text-center text-gray-400 text-sm">
            No ledger entries found.
          </div>
        )}

        {entries.map((entry) => (
          <div
            key={entry.entryId}
            className={`p-4 space-y-2 ${
              entry.status === "settled" ? "bg-gray-50 opacity-70" : "bg-white"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                {entry.status === "settled" ? (
                  <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                ) : new Date(entry.dueDate) < new Date() ? (
                  <AlertTriangle className="h-4 w-4 text-red-500 shrink-0" />
                ) : (
                  <Clock className="h-4 w-4 text-amber-500 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">
                    {entry.invoiceNumber}
                  </p>
                  <p className="text-xs text-gray-500 font-mono truncate">
                    Catch: {entry.catchId}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p
                  className={`text-base font-black ${
                    entry.status === "settled" ? "text-green-600 line-through" : "text-gray-900"
                  }`}
                >
                  {formatCAD(entry.amount)}
                </p>
                <span
                  className={`text-[10px] font-bold rounded-full px-2 py-0.5 ${
                    entry.status === "settled"
                      ? "bg-green-100 text-green-700"
                      : entry.status === "partial"
                      ? "bg-amber-100 text-amber-700"
                      : new Date(entry.dueDate) < new Date()
                      ? "bg-red-100 text-red-700"
                      : "bg-cyan-100 text-cyan-700"
                  }`}
                >
                  {entry.status === "settled"
                    ? "SETTLED"
                    : entry.status === "partial"
                    ? "PARTIAL"
                    : new Date(entry.dueDate) < new Date()
                    ? "OVERDUE"
                    : "OUTSTANDING"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 text-xs text-gray-500">
              <div className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                Due: {new Date(entry.dueDate).toLocaleDateString("en-CA")}
              </div>
              <div className="flex items-center gap-1">
                <User className="h-3 w-3" />
                Buyer: {entry.buyerId}
              </div>
              <div>Week ending: {new Date(entry.weekEndingDate).toLocaleDateString("en-CA")}</div>
              {entry.settledAt && (
                <div>Settled: {new Date(entry.settledAt).toLocaleDateString("en-CA")}</div>
              )}
            </div>

            {entry.notes && (
              <p className="text-xs text-gray-400 italic">{entry.notes}</p>
            )}
          </div>
        ))}
      </div>

      {/* Footer summary */}
      {entries.length > 0 && (
        <div className="bg-gray-50 px-4 py-3 flex items-center justify-between border-t border-gray-200">
          <div className="flex items-center gap-4 text-xs text-gray-500">
            <span>{outstanding.length} outstanding</span>
            <span>{settled.length} settled</span>
          </div>
          {totalOutstanding > 0 && (
            <p className="text-sm font-bold text-gray-900">
              Total owed: {formatCAD(totalOutstanding)} CAD
            </p>
          )}
        </div>
      )}
    </div>
  );
}
