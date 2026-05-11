"use client";

import { SettlementFlow } from "@/components/SettlementFlow";
import {
  MOCK_CATCH,
  MOCK_WINNING_BID_DOMESTIC,
  MOCK_WINNING_BID_EXPORT,
} from "@/lib/mock-data";
import { useState } from "react";
import { Globe, User } from "lucide-react";

export default function SettlementPage() {
  const [scenario, setScenario] = useState<"domestic" | "export">("domestic");

  const bid = scenario === "domestic" ? MOCK_WINNING_BID_DOMESTIC : MOCK_WINNING_BID_EXPORT;

  return (
    <div>
      {/* Scenario Switcher (demo only) */}
      <div className="max-w-2xl mx-auto px-4 pt-4">
        <div className="rounded-xl border border-white/10 bg-white/5 p-3 flex items-center gap-2">
          <p className="text-xs text-gray-400 mr-auto">Demo scenario:</p>
          <button
            onClick={() => setScenario("domestic")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              scenario === "domestic"
                ? "bg-blue-600 text-white"
                : "bg-white/10 text-gray-400 hover:bg-white/20"
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Domestic Buyer (HST)
          </button>
          <button
            onClick={() => setScenario("export")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              scenario === "export"
                ? "bg-amber-600 text-white"
                : "bg-white/10 text-gray-400 hover:bg-white/20"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            International Exporter (Zero-rated)
          </button>
        </div>
      </div>

      <SettlementFlow
        key={scenario}
        catchRecord={MOCK_CATCH}
        winningBid={bid}
        initialQrScanned={true}
      />
    </div>
  );
}
