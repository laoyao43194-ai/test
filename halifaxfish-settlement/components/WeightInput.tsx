"use client";

import React, { useState } from "react";
import { Scale, CheckCircle2, QrCode, AlertCircle } from "lucide-react";

interface WeightInputProps {
  estimatedWeightKg: number;
  onWeightConfirmed: (weightKg: number) => void;
  qrScanned?: boolean;
  catchId: string;
}

export function WeightInput({
  estimatedWeightKg,
  onWeightConfirmed,
  qrScanned = false,
  catchId,
}: WeightInputProps) {
  const [weight, setWeight] = useState<string>("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const weightNum = parseFloat(weight);
  const diff = weightNum - estimatedWeightKg;
  const diffPct = (diff / estimatedWeightKg) * 100;
  const isLarge = Math.abs(diffPct) > 10;

  function handleConfirm() {
    if (!weight || isNaN(weightNum) || weightNum <= 0) {
      setError("Please enter a valid weight greater than 0 kg.");
      return;
    }
    if (weightNum > estimatedWeightKg * 2) {
      setError("Weight is more than 2× the estimated amount. Please double-check.");
      return;
    }
    setError(null);
    setConfirmed(true);
    onWeightConfirmed(weightNum);
  }

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4 shadow-sm">
      {/* QR Scan Status */}
      <div
        className={`flex items-center gap-3 rounded-xl p-3 ${
          qrScanned ? "bg-green-50 border border-green-200" : "bg-amber-50 border border-amber-200"
        }`}
      >
        <QrCode
          className={`h-5 w-5 shrink-0 ${qrScanned ? "text-green-600" : "text-amber-600"}`}
        />
        <div>
          <p className={`text-sm font-semibold ${qrScanned ? "text-green-800" : "text-amber-800"}`}>
            {qrScanned ? "Digital Handover QR Scanned ✓" : "QR Handover Pending"}
          </p>
          <p className="text-xs text-gray-500">Catch ID: {catchId}</p>
        </div>
        {qrScanned && <CheckCircle2 className="h-5 w-5 text-green-500 ml-auto" />}
      </div>

      {/* Weight Input */}
      <div>
        <label className="block text-sm font-semibold text-gray-800 mb-1 flex items-center gap-1.5">
          <Scale className="h-4 w-4 text-blue-600" />
          Final Verified Weight
        </label>
        <p className="text-xs text-gray-500 mb-3">
          Enter the weight recorded on the certified dock scale after the physical handover. This
          value determines the final payout.
        </p>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="number"
              value={weight}
              onChange={(e) => {
                setWeight(e.target.value);
                setError(null);
                setConfirmed(false);
              }}
              placeholder={`e.g. ${estimatedWeightKg}`}
              min="0"
              step="0.1"
              disabled={confirmed}
              className="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-base font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400 font-medium">
              kg
            </span>
          </div>
          {!confirmed && (
            <button
              onClick={handleConfirm}
              className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 active:scale-95 transition-all"
            >
              Confirm
            </button>
          )}
        </div>

        {error && (
          <div className="mt-2 flex items-start gap-1.5 text-sm text-red-600">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            {error}
          </div>
        )}

        {/* Estimated vs. entered comparison */}
        {weight && !isNaN(weightNum) && weightNum > 0 && (
          <div className="mt-3 rounded-lg bg-gray-50 border border-gray-200 p-3 grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-[10px] text-gray-400 uppercase">Estimated</p>
              <p className="text-sm font-bold text-gray-700">{estimatedWeightKg.toFixed(2)} kg</p>
            </div>
            <div className="border-x border-gray-200">
              <p className="text-[10px] text-gray-400 uppercase">Final</p>
              <p className="text-sm font-bold text-blue-700">{weightNum.toFixed(2)} kg</p>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 uppercase">Δ</p>
              <p
                className={`text-sm font-bold ${
                  diff >= 0 ? "text-green-600" : "text-red-600"
                }`}
              >
                {diff >= 0 ? "+" : ""}
                {diff.toFixed(2)} kg
              </p>
              {isLarge && (
                <p className="text-[9px] text-amber-600 font-semibold">
                  {Math.abs(diffPct).toFixed(1)}% deviation
                </p>
              )}
            </div>
          </div>
        )}

        {isLarge && weight && !isNaN(weightNum) && (
          <div className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
            Weight deviates {Math.abs(diffPct).toFixed(1)}% from the estimated amount. This is
            unusual — please verify the scale reading before confirming.
          </div>
        )}
      </div>

      {confirmed && (
        <div className="flex items-center gap-2 rounded-xl bg-green-50 border border-green-200 p-3">
          <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-green-800">
              Final weight locked: {weightNum.toFixed(2)} kg
            </p>
            <p className="text-xs text-green-600">
              Invoice has been calculated. Proceed to payment.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
