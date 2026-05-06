/**
 * Lobster Compliance & Grading Module — Step 3
 *
 * Implements real-time compliance validation and market-grade assignment
 * for harvested lobsters. Three priority tiers:
 *   1. Berried (egg-bearing) female → immediate release
 *   2. V-Notch (conservation mark) → immediate release
 *   3. Claw-count grading → Grade_A (2 claws) / Grade_B (cull)
 */

"use strict";

// ---------------------------------------------------------------------------
// Market pricing (USD per lb, live weight)
// ---------------------------------------------------------------------------
const MARKET_PRICES = {
  Grade_A: 28.5,  // hard-shell, both claws intact
  Grade_B: 18.0,  // cull — single-claw or missing both claws
};

// ---------------------------------------------------------------------------
// Alert definitions
//   tone   — base frequency in Hz for Web Audio API buzz
//   pattern — on/off durations in ms (Web Notifications / Vibrate API)
//   label   — human-readable display string
// ---------------------------------------------------------------------------
const ALERT_CATALOG = {
  FERTILE_FEMALE_RELEASE: {
    tone: 880,
    pattern: [200, 100, 200, 100, 200],
    label: "RELEASE — Berried Female",
    severity: "release",
  },
  V_NOTCH_RELEASE: {
    tone: 660,
    pattern: [300, 150, 300],
    label: "RELEASE — V-Notch Protected",
    severity: "release",
  },
  GRADE_A_KEEP: {
    tone: 440,
    pattern: [120],
    label: "KEEP — Grade A",
    severity: "keep",
  },
  GRADE_B_KEEP: {
    tone: 330,
    pattern: [120, 80, 120],
    label: "KEEP — Grade B (Cull)",
    severity: "keep_cull",
  },
};

// ---------------------------------------------------------------------------
// Audio alert (Web Audio API; silently skipped in non-browser environments)
// ---------------------------------------------------------------------------
let _audioCtx = null;

function _getAudioContext() {
  if (typeof AudioContext !== "undefined") {
    _audioCtx = _audioCtx || new AudioContext();
  } else if (typeof webkitAudioContext !== "undefined") {
    _audioCtx = _audioCtx || new webkitAudioContext(); // eslint-disable-line new-cap
  }
  return _audioCtx;
}

/**
 * Play a short buzzer tone for the given alert type.
 * Safe to call in Node.js (no-op) and in browsers where AudioContext is
 * blocked until a user gesture (catches and ignores the error).
 *
 * @param {string} alertType — key in ALERT_CATALOG
 * @returns {void}
 */
function playAlert(alertType) {
  const def = ALERT_CATALOG[alertType];
  if (!def) return;

  try {
    const ctx = _getAudioContext();
    if (!ctx) return;

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.type = def.severity === "release" ? "sawtooth" : "sine";
    oscillator.frequency.setValueAtTime(def.tone, ctx.currentTime);

    // Envelope: quick attack → sustain → fast release
    gainNode.gain.setValueAtTime(0, ctx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.4, ctx.currentTime + 0.02);
    gainNode.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.25);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.3);
  } catch (_) {
    // Silently suppress: blocked AudioContext, SSR, Node.js, etc.
  }
}

// ---------------------------------------------------------------------------
// Core validation & grading function
// ---------------------------------------------------------------------------

/**
 * @typedef {Object} ScanData
 * @property {boolean} hasEggs      — true if abdominal egg clusters detected
 * @property {boolean} hasVNotch    — true if tail V-notch conservation mark detected
 * @property {number}  clawsCount   — number of intact claws (0 | 1 | 2)
 * @property {number}  [lengthMm]   — carapace length in mm (from Step 1 scan)
 * @property {string}  [scanId]     — optional unique scan identifier
 */

/**
 * @typedef {Object} ValidationResult
 * @property {"KEEP"|"RELEASE"}  action
 * @property {string}            reason        — short description
 * @property {string}            alertType     — key from ALERT_CATALOG
 * @property {string}            [grade]       — "Grade_A" | "Grade_B" (KEEP only)
 * @property {number}            [estimatedPrice] — market price per lb (KEEP only)
 * @property {Object}            [alert]       — full alert definition from ALERT_CATALOG
 */

/**
 * Validate a lobster scan and determine action + grade.
 *
 * Priority order (highest first):
 *   1. Berried female (eggs) → RELEASE
 *   2. V-Notch mark          → RELEASE
 *   3. Claw-count grading    → KEEP with Grade_A or Grade_B
 *
 * @param {ScanData} scanData
 * @returns {ValidationResult}
 */
const validateLobster = (scanData) => {
  // --- 1. Berried female: egg clusters on abdomen -------------------------
  if (scanData.hasEggs) {
    const alertType = "FERTILE_FEMALE_RELEASE";
    playAlert(alertType);
    return {
      action: "RELEASE",
      reason: "Berried",
      alertType,
      alert: ALERT_CATALOG[alertType],
    };
  }

  // --- 2. V-Notch: conservation mark on tail fan -------------------------
  if (scanData.hasVNotch) {
    const alertType = "V_NOTCH_RELEASE";
    playAlert(alertType);
    return {
      action: "RELEASE",
      reason: "Protected",
      alertType,
      alert: ALERT_CATALOG[alertType],
    };
  }

  // --- 3. Grading: count intact claws ------------------------------------
  let grade = "Grade_A";
  if (scanData.clawsCount < 2) {
    grade = "Grade_B"; // cull lobster — reduced settlement price
  }

  const alertType = grade === "Grade_A" ? "GRADE_A_KEEP" : "GRADE_B_KEEP";
  playAlert(alertType);

  return {
    action: "KEEP",
    reason: grade === "Grade_A" ? "Full specimen" : "Cull specimen",
    alertType,
    alert: ALERT_CATALOG[alertType],
    grade,
    estimatedPrice: MARKET_PRICES[grade],
  };
};

// ---------------------------------------------------------------------------
// Exports (CommonJS for Node.js; also attached to window for browser use)
// ---------------------------------------------------------------------------
if (typeof module !== "undefined" && module.exports) {
  module.exports = { validateLobster, playAlert, MARKET_PRICES, ALERT_CATALOG };
} else if (typeof window !== "undefined") {
  window.LobsterCompliance = { validateLobster, playAlert, MARKET_PRICES, ALERT_CATALOG };
}
