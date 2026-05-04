"use client";

import React, { useRef, useState, useCallback } from "react";
import Webcam from "react-webcam";

interface CameraViewProps {
  onCapture: (imageSrc: string) => void;
  onError: (error: string) => void;
}

const videoConstraints = {
  facingMode: { ideal: "environment" },
  width: { ideal: 1920 },
  height: { ideal: 1080 },
};

export default function CameraView({ onCapture, onError }: CameraViewProps) {
  const webcamRef = useRef<Webcam>(null);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [flashActive, setFlashActive] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const handleUserMedia = useCallback(() => {
    setIsCameraReady(true);
    setPermissionDenied(false);
  }, []);

  const handleUserMediaError = useCallback(
    (error: string | DOMException) => {
      const message =
        typeof error === "string"
          ? error
          : error.message || "Camera access denied";
      if (
        message.includes("Permission") ||
        message.includes("NotAllowed") ||
        message.includes("denied")
      ) {
        setPermissionDenied(true);
      }
      onError(message);
    },
    [onError]
  );

  const capturePhoto = useCallback(() => {
    if (!webcamRef.current || !isCameraReady) return;

    setFlashActive(true);
    setTimeout(() => setFlashActive(false), 350);

    const imageSrc = webcamRef.current.getScreenshot({
      width: 1280,
      height: 720,
    });

    if (imageSrc) {
      onCapture(imageSrc);
    }
  }, [isCameraReady, onCapture]);

  if (permissionDenied) {
    return (
      <div className="flex flex-col items-center justify-center flex-1 gap-6 px-6 text-center">
        <div className="w-20 h-20 rounded-full bg-[#162844] flex items-center justify-center">
          <svg
            className="w-10 h-10 text-[#ef4444]"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M2 2l20 20"
            />
          </svg>
        </div>
        <div>
          <h3 className="text-xl font-bold text-white mb-2">Camera Access Denied</h3>
          <p className="text-[#7fb3d3] text-sm leading-relaxed">
            ScanCatch needs camera access to identify your catch. Please allow
            camera permissions in your browser settings and refresh.
          </p>
        </div>
        <button
          onClick={() => window.location.reload()}
          className="px-6 py-3 bg-[#0ea5e9] text-white font-semibold rounded-xl"
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="relative flex-1 flex flex-col">
      {/* Camera feed */}
      <div className="relative flex-1 overflow-hidden bg-black">
        <Webcam
          ref={webcamRef}
          audio={false}
          screenshotFormat="image/jpeg"
          screenshotQuality={0.92}
          videoConstraints={videoConstraints}
          onUserMedia={handleUserMedia}
          onUserMediaError={handleUserMediaError}
          className="absolute inset-0 w-full h-full object-cover"
          mirrored={false}
          forceScreenshotSourceSize={false}
        />

        {/* Shutter flash overlay */}
        {flashActive && (
          <div className="absolute inset-0 bg-white flash pointer-events-none z-20" />
        )}

        {/* Viewfinder overlay */}
        {isCameraReady && (
          <div className="absolute inset-0 pointer-events-none z-10">
            {/* Dim corners */}
            <div className="absolute inset-0 bg-black/30" />

            {/* Clear center zone */}
            <div
              className="absolute"
              style={{
                top: "10%",
                left: "5%",
                right: "5%",
                bottom: "20%",
                background: "transparent",
                boxShadow: "0 0 0 9999px rgba(0,0,0,0.35)",
                borderRadius: "12px",
              }}
            />

            {/* Corner brackets */}
            <ViewfinderCorners />

            {/* Scan line */}
            <div
              className="scan-line absolute left-[6%] right-[6%] h-0.5 z-20"
              style={{
                background:
                  "linear-gradient(90deg, transparent, #0ea5e9, transparent)",
                boxShadow: "0 0 8px #0ea5e9",
              }}
            />

            {/* Aim instructions */}
            <div className="absolute bottom-[22%] left-0 right-0 flex justify-center">
              <span className="text-white/80 text-xs font-medium bg-black/40 px-3 py-1.5 rounded-full backdrop-blur-sm">
                Center your catch in the frame
              </span>
            </div>
          </div>
        )}

        {/* Loading camera */}
        {!isCameraReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0a1628] z-30">
            <div className="flex flex-col items-center gap-4">
              <div className="w-12 h-12 rounded-full border-2 border-[#0ea5e9]/30 border-t-[#0ea5e9] spinner" />
              <p className="text-[#7fb3d3] text-sm">Starting camera...</p>
            </div>
          </div>
        )}
      </div>

      {/* Capture button area */}
      <div className="flex-shrink-0 bg-[#0a1628] pt-6 pb-8 safe-bottom flex flex-col items-center gap-4 px-6">
        <CaptureButton
          onCapture={capturePhoto}
          disabled={!isCameraReady}
        />
        <p className="text-[#7fb3d3] text-xs text-center">
          AI will identify species, size &amp; regulations
        </p>
      </div>
    </div>
  );
}

function ViewfinderCorners() {
  const cornerClass =
    "absolute w-8 h-8 border-[#0ea5e9]";
  const style = { borderWidth: "3px" };

  return (
    <>
      {/* Top-left */}
      <div
        className={cornerClass}
        style={{
          ...style,
          top: "calc(10% - 1px)",
          left: "calc(5% - 1px)",
          borderRight: "none",
          borderBottom: "none",
          borderRadius: "4px 0 0 0",
        }}
      />
      {/* Top-right */}
      <div
        className={cornerClass}
        style={{
          ...style,
          top: "calc(10% - 1px)",
          right: "calc(5% - 1px)",
          borderLeft: "none",
          borderBottom: "none",
          borderRadius: "0 4px 0 0",
        }}
      />
      {/* Bottom-left */}
      <div
        className={cornerClass}
        style={{
          ...style,
          bottom: "calc(20% - 1px)",
          left: "calc(5% - 1px)",
          borderRight: "none",
          borderTop: "none",
          borderRadius: "0 0 0 4px",
        }}
      />
      {/* Bottom-right */}
      <div
        className={cornerClass}
        style={{
          ...style,
          bottom: "calc(20% - 1px)",
          right: "calc(5% - 1px)",
          borderLeft: "none",
          borderTop: "none",
          borderRadius: "0 0 4px 0",
        }}
      />
    </>
  );
}

function CaptureButton({
  onCapture,
  disabled,
}: {
  onCapture: () => void;
  disabled: boolean;
}) {
  const [pressing, setPressing] = useState(false);

  return (
    <button
      onPointerDown={() => setPressing(true)}
      onPointerUp={() => {
        setPressing(false);
        if (!disabled) onCapture();
      }}
      onPointerLeave={() => setPressing(false)}
      disabled={disabled}
      aria-label="Scan Catch"
      className={`
        relative flex items-center justify-center
        w-24 h-24 rounded-full
        bg-[#0ea5e9] 
        shadow-[0_0_0_4px_rgba(14,165,233,0.3),0_0_30px_rgba(14,165,233,0.4)]
        transition-all duration-150
        active:scale-95
        disabled:opacity-40 disabled:cursor-not-allowed
        ${!disabled ? "btn-pulse" : ""}
        ${pressing ? "scale-95 shadow-none" : ""}
      `}
    >
      {/* Outer ring */}
      <div className="absolute inset-[-6px] rounded-full border-2 border-white/20" />
      {/* Camera icon */}
      <svg
        className="w-10 h-10 text-white"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={1.8}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z"
        />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM18.75 10.5h.008v.008h-.008V10.5Z"
        />
      </svg>
    </button>
  );
}
