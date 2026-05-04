"use client";

import React, { useState, useCallback } from "react";
import CameraView from "@/components/CameraView";
import ProcessingOverlay from "@/components/ProcessingOverlay";
import ResultView, { FishResult } from "@/components/ResultView";

type AppState = "camera" | "processing" | "result";

const MOCK_RESULT: FishResult = {
  species: "Micropterus salmoides",
  commonName: "Largemouth Bass",
  confidence: 94,
  estimatedLength: '14.2"',
  estimatedWeight: "2.4 lbs",
  isLegal: true,
  minSize: '12"',
  season: "Year-round",
  bag: "5 per day",
  tips: [
    "Handle gently — wet hands protect their slime coat.",
    "Water temp is optimal for top-water lures right now.",
    "Release quickly in warm weather to reduce stress.",
  ],
};

export default function Home() {
  const [state, setState] = useState<AppState>("camera");
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FishResult | null>(null);

  const handleCapture = useCallback((imageSrc: string) => {
    setCapturedImage(imageSrc);
    setState("processing");
    setError(null);

    // Simulate AI processing delay
    setTimeout(() => {
      setResult(MOCK_RESULT);
      setState("result");
    }, 3500);
  }, []);

  const handleCameraError = useCallback((errorMessage: string) => {
    setError(errorMessage);
  }, []);

  const handleCancel = useCallback(() => {
    setCapturedImage(null);
    setResult(null);
    setState("camera");
  }, []);

  const handleScanAgain = useCallback(() => {
    setCapturedImage(null);
    setResult(null);
    setState("camera");
  }, []);

  const handleSave = useCallback(() => {
    // Placeholder for saving functionality
    alert("Catch saved to your log! 🎣");
  }, []);

  return (
    <main className="flex flex-col h-full bg-[#0a1628] relative overflow-hidden">
      {/* Header */}
      <Header />

      {/* Content */}
      <div className="flex flex-col flex-1 overflow-hidden relative">
        {/* Camera view — always mounted, hidden during result */}
        <div
          className={`absolute inset-0 flex flex-col ${
            state === "result" ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
        >
          <CameraView onCapture={handleCapture} onError={handleCameraError} />
        </div>

        {/* Result view */}
        {state === "result" && result && capturedImage && (
          <div className="absolute inset-0 flex flex-col overflow-y-auto">
            <ResultView
              imageSrc={capturedImage}
              result={result}
              onScanAgain={handleScanAgain}
              onSave={handleSave}
            />
          </div>
        )}

        {/* Processing overlay */}
        {state === "processing" && capturedImage && (
          <ProcessingOverlay imageSrc={capturedImage} onCancel={handleCancel} />
        )}
      </div>

      {/* Error toast */}
      {error && state === "camera" && (
        <ErrorToast message={error} onDismiss={() => setError(null)} />
      )}
    </main>
  );
}

function Header() {
  return (
    <header className="flex-shrink-0 bg-[#0a1628] safe-top">
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
        {/* Logo & title */}
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#0ea5e9] flex items-center justify-center shadow-[0_0_12px_rgba(14,165,233,0.4)]">
            <svg
              className="w-5 h-5 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5"
              />
            </svg>
          </div>
          <div>
            <h1 className="text-base font-bold text-white leading-none">
              ScanCatch
            </h1>
            <p className="text-[10px] text-[#0ea5e9] font-medium tracking-wide">
              AI FISH IDENTIFIER
            </p>
          </div>
        </div>

        {/* Right controls */}
        <div className="flex items-center gap-2">
          <button
            aria-label="History"
            className="w-9 h-9 rounded-xl bg-[#0f2033] border border-white/5 flex items-center justify-center active:bg-[#162844] transition-colors"
          >
            <svg
              className="w-4.5 h-4.5 text-[#7fb3d3]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
              style={{ width: "18px", height: "18px" }}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
              />
            </svg>
          </button>
          <button
            aria-label="Settings"
            className="w-9 h-9 rounded-xl bg-[#0f2033] border border-white/5 flex items-center justify-center active:bg-[#162844] transition-colors"
          >
            <svg
              className="w-4.5 h-4.5 text-[#7fb3d3]"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.8}
              style={{ width: "18px", height: "18px" }}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
              />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}

function ErrorToast({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  return (
    <div className="absolute bottom-24 left-4 right-4 z-50 bg-[#ef4444]/90 backdrop-blur-sm text-white rounded-xl p-4 flex items-start gap-3 fade-in shadow-lg">
      <svg
        className="w-5 h-5 flex-shrink-0 mt-0.5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
        />
      </svg>
      <div className="flex-1 text-sm font-medium">{message}</div>
      <button onClick={onDismiss} className="text-white/70 hover:text-white">
        <svg
          className="w-4 h-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M6 18 18 6M6 6l12 12"
          />
        </svg>
      </button>
    </div>
  );
}
