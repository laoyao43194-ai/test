/**
 * haptic.js — Haptic Feedback Engine
 *
 * Wraps the Vibration API with named patterns matching the spec:
 *
 *   HEAVY_TRIPLE_VIBRATE  – three strong pulses (KEEP / payment confirmed)
 *   LONG_WARNING_VIBRATE  – one long buzz     (ILLEGAL / size violation)
 *   SHORT_TICK            – brief confirmation tick
 *   DOUBLE_TICK           – double tick for UI interaction
 *
 * Falls back gracefully when the Vibration API is unavailable (desktop/iOS).
 */

const Haptic = (() => {
  const SUPPORTED = 'vibrate' in navigator;

  if (!SUPPORTED) {
    console.info('[Haptic] Vibration API not available – haptics disabled');
  }

  // Duration arrays: [on, off, on, off, ...] in ms
  const PATTERNS = {
    HEAVY_TRIPLE_VIBRATE:  [220, 90, 220, 90, 220],   // 3 × strong pulses
    LONG_WARNING_VIBRATE:  [700],                       // 1 × long warning
    SHORT_TICK:            [40],                        // subtle confirm
    DOUBLE_TICK:           [40, 60, 40],                // two quick ticks
    GENTLE_PULSE:          [100, 80, 100],              // two soft pulses
  };

  function play(patternName) {
    if (!SUPPORTED) return;
    const pattern = PATTERNS[patternName];
    if (!pattern) {
      console.warn(`[Haptic] Unknown pattern: "${patternName}"`);
      return;
    }
    navigator.vibrate(pattern);
  }

  function cancel() {
    if (SUPPORTED) navigator.vibrate(0);
  }

  return { play, cancel, PATTERNS, SUPPORTED };
})();

export default Haptic;
