"use client";

import React from "react";
import Image from "next/image";

interface ProcessingOverlayProps {
  imageSrc: string;
  onCancel: () => void;
}

export default function ProcessingOverlay({
  imageSrc,
  onCancel,
}: ProcessingOverlayProps) {
  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-[#0a1628] fade-in">
      {/* Captured image behind */}
      <div className="absolute inset-0">
        <Image
          src={imageSrc}
          alt="Captured catch"
          fill
          className="object-cover opacity-40"
          unoptimized
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0a1628]/80 via-[#0a1628]/60 to-[#0a1628]" />
      </div>

      {/* Processing content */}
      <div className="relative flex-1 flex flex-col items-center justify-center gap-8 px-6">
        {/* Animated icon */}
        <div className="relative">
          {/* Outer pulsing rings */}
          <div className="absolute inset-0 rounded-full bg-[#0ea5e9]/10 animate-ping" />
          <div
            className="absolute inset-[-12px] rounded-full border border-[#0ea5e9]/20 animate-spin"
            style={{ animationDuration: "3s" }}
          />
          <div
            className="absolute inset-[-24px] rounded-full border border-[#0ea5e9]/10 animate-spin"
            style={{ animationDuration: "5s", animationDirection: "reverse" }}
          />

          {/* Center icon */}
          <div className="relative w-24 h-24 rounded-full bg-[#0f2033] border border-[#0ea5e9]/30 flex items-center justify-center shadow-[0_0_40px_rgba(14,165,233,0.2)]">
            <svg
              className="w-12 h-12 text-[#0ea5e9]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z"
              />
            </svg>
          </div>
        </div>

        {/* Text */}
        <div className="text-center">
          <h2 className="text-2xl font-bold text-white mb-2">
            Processing with AI...
          </h2>
          <p className="text-[#7fb3d3] text-sm leading-relaxed max-w-xs">
            Analyzing your catch for species identification, estimated weight,
            and local fishing regulations.
          </p>
        </div>

        {/* Progress steps */}
        <ProcessingSteps />

        {/* Spinner bar */}
        <div className="w-full max-w-xs h-1 bg-[#162844] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#0284c7] to-[#0ea5e9] rounded-full"
            style={{
              animation: "progress-bar 2.5s ease-in-out infinite",
              width: "60%",
            }}
          />
        </div>
      </div>

      {/* Cancel button */}
      <div className="relative pb-10 safe-bottom flex justify-center px-6">
        <button
          onClick={onCancel}
          className="px-8 py-3 rounded-xl border border-white/20 text-white/70 text-sm font-medium hover:bg-white/5 active:bg-white/10 transition-colors"
        >
          Cancel
        </button>
      </div>

      <style jsx>{`
        @keyframes progress-bar {
          0% { transform: translateX(-100%); }
          50% { transform: translateX(150%); }
          100% { transform: translateX(-100%); }
        }
      `}</style>
    </div>
  );
}

const STEPS = [
  { label: "Detecting fish species", icon: "🔍" },
  { label: "Estimating size & weight", icon: "📏" },
  { label: "Checking regulations", icon: "📋" },
];

function ProcessingSteps() {
  const [activeStep, setActiveStep] = React.useState(0);

  React.useEffect(() => {
    const interval = setInterval(() => {
      setActiveStep((s) => (s + 1) % STEPS.length);
    }, 900);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex flex-col gap-2 w-full max-w-xs">
      {STEPS.map((step, i) => (
        <div
          key={step.label}
          className={`flex items-center gap-3 px-4 py-2.5 rounded-xl transition-all duration-300 ${
            i === activeStep
              ? "bg-[#0ea5e9]/15 border border-[#0ea5e9]/30"
              : "opacity-40"
          }`}
        >
          <span className="text-lg">{step.icon}</span>
          <span className="text-sm text-white font-medium">{step.label}</span>
          {i === activeStep && (
            <div className="ml-auto w-4 h-4 rounded-full border-2 border-[#0ea5e9]/30 border-t-[#0ea5e9] spinner" />
          )}
          {i < activeStep && (
            <svg
              className="ml-auto w-4 h-4 text-[#22c55e]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="m4.5 12.75 6 6 9-13.5"
              />
            </svg>
          )}
        </div>
      ))}
    </div>
  );
}
