"use client";

import React from "react";
import Image from "next/image";

export interface FishResult {
  species: string;
  commonName: string;
  confidence: number;
  estimatedLength: string;
  estimatedWeight: string;
  isLegal: boolean;
  minSize: string;
  season: string;
  bag: string;
  tips: string[];
}

interface ResultViewProps {
  imageSrc: string;
  result: FishResult;
  onScanAgain: () => void;
  onSave: () => void;
}

export default function ResultView({
  imageSrc,
  result,
  onScanAgain,
  onSave,
}: ResultViewProps) {
  return (
    <div className="flex flex-col flex-1 overflow-y-auto fade-in">
      {/* Hero image */}
      <div className="relative h-56 flex-shrink-0">
        <Image
          src={imageSrc}
          alt="Your catch"
          fill
          className="object-cover"
          unoptimized
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#0a1628]" />

        {/* Confidence badge */}
        <div className="absolute top-4 right-4 bg-[#0a1628]/80 backdrop-blur-sm border border-[#0ea5e9]/30 rounded-full px-3 py-1.5 flex items-center gap-1.5">
          <div className="w-2 h-2 rounded-full bg-[#22c55e] animate-pulse" />
          <span className="text-xs font-semibold text-white">
            {result.confidence}% match
          </span>
        </div>

        {/* Legal status */}
        <div
          className={`absolute top-4 left-4 rounded-full px-3 py-1.5 backdrop-blur-sm flex items-center gap-1.5 ${
            result.isLegal
              ? "bg-[#22c55e]/20 border border-[#22c55e]/40"
              : "bg-[#ef4444]/20 border border-[#ef4444]/40"
          }`}
        >
          <span className="text-sm">{result.isLegal ? "✅" : "⚠️"}</span>
          <span
            className={`text-xs font-bold ${
              result.isLegal ? "text-[#22c55e]" : "text-[#ef4444]"
            }`}
          >
            {result.isLegal ? "LEGAL SIZE" : "UNDERSIZED"}
          </span>
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-col gap-4 px-4 pb-6 -mt-2">
        {/* Species name */}
        <div>
          <h2 className="text-2xl font-bold text-white">{result.commonName}</h2>
          <p className="text-[#7fb3d3] text-sm italic">{result.species}</p>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Est. Length"
            value={result.estimatedLength}
            icon="📏"
          />
          <StatCard
            label="Est. Weight"
            value={result.estimatedWeight}
            icon="⚖️"
          />
        </div>

        {/* Regulations card */}
        <div className="bg-[#0f2033] border border-[#162844] rounded-2xl p-4">
          <h3 className="text-sm font-bold text-[#0ea5e9] uppercase tracking-wider mb-3 flex items-center gap-2">
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z"
              />
            </svg>
            Regulations
          </h3>
          <div className="flex flex-col gap-2">
            <RegRow label="Min. Size" value={result.minSize} />
            <RegRow label="Season" value={result.season} />
            <RegRow label="Daily Bag" value={result.bag} />
          </div>
        </div>

        {/* Tips */}
        {result.tips.length > 0 && (
          <div className="bg-[#0f2033] border border-[#162844] rounded-2xl p-4">
            <h3 className="text-sm font-bold text-[#fbbf24] uppercase tracking-wider mb-3 flex items-center gap-2">
              <span>💡</span> Pro Tips
            </h3>
            <ul className="flex flex-col gap-2">
              {result.tips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-[#b0c8d9]">
                  <span className="text-[#0ea5e9] mt-0.5">•</span>
                  {tip}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex gap-3 mt-2">
          <button
            onClick={onScanAgain}
            className="flex-1 py-4 rounded-2xl bg-[#162844] border border-[#1e3a5f] text-white font-semibold text-base active:bg-[#1e3a5f] transition-colors flex items-center justify-center gap-2"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99"
              />
            </svg>
            Scan Again
          </button>
          <button
            onClick={onSave}
            className="flex-1 py-4 rounded-2xl bg-[#0ea5e9] text-white font-semibold text-base active:bg-[#0284c7] transition-colors flex items-center justify-center gap-2 shadow-[0_4px_20px_rgba(14,165,233,0.3)]"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z"
              />
            </svg>
            Save Catch
          </button>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: string;
}) {
  return (
    <div className="bg-[#0f2033] border border-[#162844] rounded-2xl p-4 flex flex-col gap-1">
      <span className="text-xl">{icon}</span>
      <span className="text-xl font-bold text-white">{value}</span>
      <span className="text-xs text-[#7fb3d3]">{label}</span>
    </div>
  );
}

function RegRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-xs text-[#7fb3d3]">{label}</span>
      <span className="text-sm font-semibold text-white">{value}</span>
    </div>
  );
}
