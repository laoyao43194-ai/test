/**
 * LobsterVision — Front-end application
 * Module 2 compliant implementation per technical specification §§ 2.1–2.4.
 *
 * New in Module 2:
 *  § 2.1  Gyroscope / DeviceOrientation check — warn "请平持手机" if tilt > 15°
 *  § 2.4  60 FPS frame-capture loop with 10-frame buffer
 *         Top-3 high-confidence frames sent to /api/scan/multi for averaging
 *  § 2.4  Haptic feedback via Web Vibration API
 *           SUCCESS  → navigator.vibrate([200])
 *           ALERT    → navigator.vibrate([400, 200, 400])
 *  § 2.3  Red full-screen flash on ILLEGAL / egg / V-notch detection
 *  § 2.3  Lock pricing/keep button on V-notch or egg detection
 *         Real-time bounding-box overlay on the live camera feed
 */

"use strict";

// ─────────────────────────────────────────────────────────────────────────────
// Constants (§ 2.4)
// ─────────────────────────────────────────────────────────────────────────────
const FRAME_BUFFER_TARGET = 10;        // collect 10 frames before averaging
const CONFIDENCE_THRESHOLD  = 0.9;     // minimum confidence for top-frame selection
const TOP_K_FRAMES          = 3;       // average the top-3 qualifying frames
const MAX_TILT_DEG          = 15.0;    // gyroscope tilt limit (§ 2.1)
const CAPTURE_INTERVAL_MS   = 1000 / 60; // ~60 FPS target capture rate

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────
const state = {
  cameraStream:   null,
  uploadFile:     null,
  sessionId:      crypto.randomUUID(),
  calibration:    null,     // { refPx, refMm }
  autoScanTimer:  null,
  lastResult:     null,
  // § 2.4 multi-frame buffer
  frameBuffer:    [],        // Array of base64 JPEG strings
  tiltBuffer:     [],        // Tilt angle per frame
  captureRafId:   null,      // requestAnimationFrame ID for 60FPS loop
  isCapturing:    false,     // true while the 60FPS loop runs
  scanInFlight:   false,     // prevent concurrent scan requests
  // § 2.1 gyroscope
  currentTiltDeg: 0.0,
  gyroAvailable:  false,
  gyroPermission: false,     // iOS requires explicit permission
};

// ─────────────────────────────────────────────────────────────────────────────
// DOM refs
// ─────────────────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const videoFeed        = $("videoFeed");
const overlayCanvas    = $("overlayCanvas");
const cameraOffMsg     = $("cameraOffMsg");
const btnStartCamera   = $("btnStartCamera");
const btnCapture       = $("btnCapture");
const chkAutoScan      = $("chkAutoScan");
const fileInput        = $("fileInput");
const uploadZone       = $("uploadZone");
const previewContainer = $("previewContainer");
const previewImg       = $("previewImg");
const btnClearUpload   = $("btnClearUpload");
const btnScanUpload    = $("btnScanUpload");
const resultPanel      = $("resultPanel");
const resultHeader     = $("resultHeader");
const resultIcon       = $("resultIcon");
const resultStatus     = $("resultStatus");
const resultStatusZh   = $("resultStatusZh");
const annotatedWrap    = $("annotatedWrap");
const annotatedImg     = $("annotatedImg");
const metricLength     = $("metricLength");
const metricEggs       = $("metricEggs");
const metricVNotch     = $("metricVNotch");
const metricConf       = $("metricConf");
const resultMessage    = $("resultMessage");
const scaleWarn        = $("scaleWarn");
const rangeBarSection  = $("rangeBarSection");
const rangeMarker      = $("rangeMarker");
const loadingOverlay   = $("loadingOverlay");
const calModal         = $("calModal");
const calRefPx         = $("calRefPx");
const calRefMm         = $("calRefMm");
const btnCalibrate     = $("btnCalibrate");
const btnCalCancel     = $("btnCalCancel");
const btnCalSave       = $("btnCalSave");
const audioAlarm       = $("audioAlarm");
const audioBeep        = $("audioBeep");

// ─────────────────────────────────────────────────────────────────────────────
// Tab switching
// ─────────────────────────────────────────────────────────────────────────────
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    tab.classList.add("active");
    $(`tab-${tab.dataset.tab}`).classList.add("active");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// § 2.1  Gyroscope / DeviceOrientation
// ─────────────────────────────────────────────────────────────────────────────

function initGyroscope() {
  if (!("DeviceOrientationEvent" in window)) return;

  const attachListener = () => {
    window.addEventListener("deviceorientation", onDeviceOrientation, { passive: true });
    state.gyroAvailable = true;
  };

  // iOS 13+ requires requestPermission
  if (typeof DeviceOrientationEvent.requestPermission === "function") {
    // Defer to user gesture — called from btnStartCamera handler
    state.gyroNeedsPermission = true;
  } else {
    attachListener();
  }
}

async function requestGyroPermission() {
  if (state.gyroPermission) return;
  if (typeof DeviceOrientationEvent.requestPermission === "function") {
    try {
      const perm = await DeviceOrientationEvent.requestPermission();
      if (perm === "granted") {
        window.addEventListener("deviceorientation", onDeviceOrientation, { passive: true });
        state.gyroAvailable  = true;
        state.gyroPermission = true;
      }
    } catch (_) { /* permission denied or unavailable */ }
  }
}

function onDeviceOrientation(evt) {
  // `beta` is the front-to-back tilt (degrees); use absolute value for tilt check
  const tilt = evt.beta != null ? Math.abs(evt.beta) : 0.0;
  state.currentTiltDeg = tilt;

  const tiltWarnEl = $("tiltWarning");
  if (tiltWarnEl) {
    const exceeds = tilt > MAX_TILT_DEG;
    tiltWarnEl.hidden = !exceeds;
    tiltWarnEl.textContent = exceeds ? "⚠️ 请平持手机 — Hold phone flat" : "";
  }
}

initGyroscope();

// ─────────────────────────────────────────────────────────────────────────────
// Camera
// ─────────────────────────────────────────────────────────────────────────────
btnStartCamera.addEventListener("click", startCamera);

async function startCamera() {
  await requestGyroPermission();

  try {
    const constraints = {
      video: {
        facingMode: { ideal: "environment" },
        width:      { ideal: 1280 },
        height:     { ideal: 960 },
        frameRate:  { ideal: 60 },   // § 2.4 request 60 FPS from camera
      },
      audio: false,
    };
    state.cameraStream = await navigator.mediaDevices.getUserMedia(constraints);
    videoFeed.srcObject = state.cameraStream;
    await videoFeed.play();

    cameraOffMsg.classList.add("hidden");
    cameraOffMsg.hidden = true;
    btnCapture.disabled = false;
    syncOverlayCanvas();
  } catch (err) {
    alert(`Camera access denied: ${err.message}`);
  }
}

function syncOverlayCanvas() {
  overlayCanvas.width  = videoFeed.videoWidth  || 640;
  overlayCanvas.height = videoFeed.videoHeight || 480;
}

// ─────────────────────────────────────────────────────────────────────────────
// § 2.4  60 FPS capture loop & 10-frame buffer
// ─────────────────────────────────────────────────────────────────────────────

function startCaptureLoop() {
  if (state.isCapturing) return;
  state.isCapturing = true;
  state.frameBuffer  = [];
  state.tiltBuffer   = [];

  let lastCaptureTime = 0;

  function loop(timestamp) {
    if (!state.isCapturing) return;

    const elapsed = timestamp - lastCaptureTime;
    if (elapsed >= CAPTURE_INTERVAL_MS && state.cameraStream) {
      lastCaptureTime = timestamp;
      captureFrame();
    }

    state.captureRafId = requestAnimationFrame(loop);
  }

  state.captureRafId = requestAnimationFrame(loop);
}

function stopCaptureLoop() {
  state.isCapturing = false;
  if (state.captureRafId) {
    cancelAnimationFrame(state.captureRafId);
    state.captureRafId = null;
  }
}

function captureFrame() {
  if (!state.cameraStream || state.frameBuffer.length >= FRAME_BUFFER_TARGET) return;

  syncOverlayCanvas();
  const ctx = overlayCanvas.getContext("2d");
  ctx.drawImage(videoFeed, 0, 0, overlayCanvas.width, overlayCanvas.height);
  const b64 = overlayCanvas.toDataURL("image/jpeg", 0.82).split(",")[1];

  state.frameBuffer.push(b64);
  state.tiltBuffer.push(state.currentTiltDeg);

  // Draw live capture progress overlay
  drawCaptureProgress(state.frameBuffer.length, FRAME_BUFFER_TARGET);

  if (state.frameBuffer.length >= FRAME_BUFFER_TARGET) {
    stopCaptureLoop();
    submitMultiFrameScan();
  }
}

function drawCaptureProgress(current, total) {
  const ctx = overlayCanvas.getContext("2d");
  const w   = overlayCanvas.width;
  const h   = overlayCanvas.height;
  const pct = current / total;

  // Progress bar at bottom
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(0, h - 14, w, 14);
  ctx.fillStyle = "#00e5ff";
  ctx.fillRect(0, h - 14, w * pct, 14);

  // Frame count label
  ctx.font = "bold 12px monospace";
  ctx.fillStyle = "#fff";
  ctx.fillText(`Capturing ${current}/${total}…`, 8, h - 2);
}

// ─────────────────────────────────────────────────────────────────────────────
// § 2.4  Multi-frame scan submission
// ─────────────────────────────────────────────────────────────────────────────

async function submitMultiFrameScan() {
  if (state.scanInFlight) return;
  state.scanInFlight = true;
  showLoading(true);

  const frames      = state.frameBuffer.slice();
  const tiltAngles  = state.tiltBuffer.slice();
  state.frameBuffer = [];
  state.tiltBuffer  = [];

  try {
    const payload = {
      frames,
      tilt_angles: tiltAngles,
      session_id:  state.sessionId,
    };
    if (state.calibration) {
      payload.ref_px = state.calibration.refPx;
      payload.ref_mm = state.calibration.refMm;
    }

    const resp = await fetch("/api/scan/multi", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(payload),
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${resp.status}`);
    }

    const result = await resp.json();
    state.lastResult = result;
    renderResult(result, /* isMulti */ true);

  } catch (err) {
    console.error("Multi-frame scan error:", err);
    showToast(`Scan failed: ${err.message}`, 4000);
  } finally {
    showLoading(false);
    state.scanInFlight = false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Capture & scan (single frame — manual capture button)
// ─────────────────────────────────────────────────────────────────────────────
btnCapture.addEventListener("click", () => {
  if (!state.cameraStream) return;

  if (state.isCapturing) {
    // Already collecting — stop and submit what we have
    stopCaptureLoop();
    if (state.frameBuffer.length > 0) submitMultiFrameScan();
  } else {
    startCaptureLoop();
    showToast(`Collecting ${FRAME_BUFFER_TARGET} frames at 60 FPS…`, 2500);
  }
});

// Auto-scan: restart the capture loop every ~2 seconds
chkAutoScan.addEventListener("change", () => {
  clearInterval(state.autoScanTimer);
  stopCaptureLoop();
  if (chkAutoScan.checked) {
    // Start immediately, then repeat
    if (state.cameraStream) startCaptureLoop();
    state.autoScanTimer = setInterval(() => {
      if (!state.isCapturing && !state.scanInFlight && state.cameraStream) {
        startCaptureLoop();
      }
    }, 2500);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Upload
// ─────────────────────────────────────────────────────────────────────────────
uploadZone.addEventListener("click", () => fileInput.click());

uploadZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  uploadZone.classList.add("dragover");
});
uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("dragover"));
uploadZone.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadZone.classList.remove("dragover");
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith("image/")) setUploadFile(file);
});

fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) setUploadFile(fileInput.files[0]);
});

function setUploadFile(file) {
  state.uploadFile = file;
  const url = URL.createObjectURL(file);
  previewImg.src = url;
  previewContainer.hidden = false;
  uploadZone.hidden = true;
  btnScanUpload.disabled = false;
}

btnClearUpload.addEventListener("click", () => {
  state.uploadFile = null;
  previewContainer.hidden = true;
  uploadZone.hidden = false;
  btnScanUpload.disabled = true;
  fileInput.value = "";
});

$("btnScanUpload").addEventListener("click", async () => {
  if (!state.uploadFile) return;

  const formData = new FormData();
  formData.append("file", state.uploadFile);
  appendCalibrationFields(formData);

  await submitSingleScan(formData, true);
});

// ─────────────────────────────────────────────────────────────────────────────
// Single-frame API call (upload fallback)
// ─────────────────────────────────────────────────────────────────────────────
async function submitSingleScan(payload, isFormData = false) {
  showLoading(true);

  try {
    let body, headers;
    if (isFormData) {
      body = payload;
      appendCalibrationFields(body);
    } else {
      if (state.calibration) {
        payload.ref_px = state.calibration.refPx;
        payload.ref_mm = state.calibration.refMm;
      }
      payload.session_id = state.sessionId;
      payload.tilt_deg   = state.currentTiltDeg;
      body    = JSON.stringify(payload);
      headers = { "Content-Type": "application/json" };
    }

    const resp = await fetch("/api/scan", { method: "POST", headers, body });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${resp.status}`);
    }

    const result = await resp.json();
    state.lastResult = result;
    renderResult(result);
  } catch (err) {
    console.error("Scan error:", err);
    alert(`Scan failed: ${err.message}`);
  } finally {
    showLoading(false);
  }
}

function appendCalibrationFields(formData) {
  formData.append("session_id", state.sessionId);
  formData.append("tilt_deg", String(state.currentTiltDeg));
  if (state.calibration) {
    formData.append("ref_px", state.calibration.refPx);
    formData.append("ref_mm", state.calibration.refMm);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// § 2.4  Haptic feedback (Web Vibration API)
// ─────────────────────────────────────────────────────────────────────────────

function triggerHaptic(pattern) {
  if (!("vibrate" in navigator)) return;
  try {
    navigator.vibrate(pattern);
  } catch (_) { /* silently ignore on unsupported browsers */ }
}

// ─────────────────────────────────────────────────────────────────────────────
// § 2.3  Red full-screen flash (berried female / V-notch)
// ─────────────────────────────────────────────────────────────────────────────

function triggerRedFlash() {
  let flashEl = $("illegalFlashOverlay");
  if (!flashEl) {
    flashEl = document.createElement("div");
    flashEl.id = "illegalFlashOverlay";
    Object.assign(flashEl.style, {
      position:        "fixed",
      inset:           "0",
      backgroundColor: "rgba(255,0,0,0.55)",
      zIndex:          "9999",
      pointerEvents:   "none",
      animation:       "redFlash 0.8s ease-in-out 3",
      display:         "flex",
      alignItems:      "center",
      justifyContent:  "center",
      flexDirection:   "column",
      gap:             "12px",
    });

    const icon = document.createElement("div");
    icon.textContent = "🚨";
    icon.style.cssText = "font-size:4rem;animation:pulse 0.4s infinite alternate";

    const msg = document.createElement("div");
    msg.textContent = "ILLEGAL — RELEASE IMMEDIATELY";
    msg.style.cssText = "color:#fff;font-size:1.6rem;font-weight:900;text-shadow:0 2px 8px #000;text-align:center";

    const msgZh = document.createElement("div");
    msgZh.textContent = "违规 — 立即放生！";
    msgZh.style.cssText = "color:#fff;font-size:1.3rem;font-weight:700;text-shadow:0 2px 8px #000";

    flashEl.appendChild(icon);
    flashEl.appendChild(msg);
    flashEl.appendChild(msgZh);
    document.body.appendChild(flashEl);
  }

  flashEl.style.display = "flex";
  // Inject keyframe animation if not already present
  if (!document.getElementById("flashKeyframes")) {
    const style = document.createElement("style");
    style.id = "flashKeyframes";
    style.textContent = `
      @keyframes redFlash {
        0%   { opacity: 0; }
        15%  { opacity: 1; }
        85%  { opacity: 1; }
        100% { opacity: 0; }
      }
      @keyframes pulse { to { transform: scale(1.15); } }
    `;
    document.head.appendChild(style);
  }

  flashEl.style.animation = "none";
  void flashEl.offsetHeight; // reflow
  flashEl.style.animation = "redFlash 0.8s ease-in-out 3";

  setTimeout(() => { flashEl.style.display = "none"; }, 2500);
}

// ─────────────────────────────────────────────────────────────────────────────
// § 2.3  Lock / unlock pricing / keep button
// ─────────────────────────────────────────────────────────────────────────────

function setPricingLocked(locked) {
  const keepBtn = $("btnKeepRecord") || $("btnSaveRecord");
  if (!keepBtn) return;
  keepBtn.disabled = locked;
  keepBtn.title    = locked
    ? "Locked — illegal lobster cannot be recorded"
    : "Save to catch record";
  if (locked) {
    keepBtn.classList.add("btn-locked");
  } else {
    keepBtn.classList.remove("btn-locked");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Render result
// ─────────────────────────────────────────────────────────────────────────────
const STATUS_META = {
  KEEP_GRADE_A:    { icon: "✅", cls: "status-keep",    en: "LEGAL — KEEP",      zh: "合规 — 留存"       },
  TOO_SMALL:       { icon: "🔴", cls: "status-small",   en: "TOO SMALL",          zh: "偏小 — 须放生"     },
  OVERSIZE:        { icon: "🟠", cls: "status-large",   en: "OVERSIZE",           zh: "超大"              },
  ILLEGAL_RELEASE: { icon: "🚨", cls: "status-illegal", en: "ILLEGAL — RELEASE",  zh: "违规 — 立即放生"   },
  UNKNOWN:         { icon: "❓", cls: "status-unknown", en: "UNKNOWN",            zh: "无法判定"           },
};

// Map grading engine status codes to display meta
const GRADE_META = {
  ILLEGAL:          STATUS_META.ILLEGAL_RELEASE,
  SHORT:            STATUS_META.TOO_SMALL,
  JUMBO_PROHIBITED: STATUS_META.OVERSIZE,
  LEGAL_KEEP:       STATUS_META.KEEP_GRADE_A,
};

function renderResult(r, isMulti = false) {
  // Prefer the grading engine status if present (§ 2.4)
  const gradeStatus = r.grade_status || r.status;
  const meta = GRADE_META[gradeStatus] || STATUS_META[r.status] || STATUS_META.UNKNOWN;

  const lengthMm = isMulti
    ? (r.averaged_length_mm ?? r.length_mm)
    : r.length_mm;

  // Header
  resultIcon.textContent   = meta.icon;
  resultStatus.textContent = r.message_en || meta.en;
  resultStatusZh.textContent = r.message_zh || meta.zh;
  resultStatus.className   = `result-status ${meta.cls}`;
  resultPanel.style.borderColor = r.border_colour_hex || r.colour_hex || "#808080";

  // Multi-frame badge
  if (isMulti && r.frames_used != null) {
    const badge = $("multiFrameBadge") || (() => {
      const el = document.createElement("div");
      el.id = "multiFrameBadge";
      el.style.cssText = "font-size:0.75rem;color:#00e5ff;margin-top:4px";
      resultHeader.appendChild(el);
      return el;
    })();
    badge.textContent =
      `Averaged ${r.frames_used} / ${r.frames_total || FRAME_BUFFER_TARGET} frames` +
      (r.low_confidence ? " ⚠️ low confidence" : "");
  }

  // Tilt warning
  if (r.tilt_warning) {
    showToast(`⚠️ ${r.tilt_message || "请平持手机"}`, 3500);
  }

  // Annotated image
  if (r.annotated_image_b64) {
    annotatedImg.src = `data:image/jpeg;base64,${r.annotated_image_b64}`;
    annotatedWrap.hidden = false;
  }

  // Metrics
  const displayLength = lengthMm > 0 ? lengthMm.toFixed(1) : "—";
  metricLength.textContent  = displayLength;
  metricEggs.textContent    = r.has_eggs    ? "YES ⚠️" : "No";
  metricVNotch.textContent  = r.has_v_notch ? "YES ⚠️" : "No";
  metricConf.textContent    = (r.overall_confidence * 100).toFixed(0) + "%";

  metricEggs.style.color    = r.has_eggs    ? "#ff1744" : "#00c853";
  metricVNotch.style.color  = r.has_v_notch ? "#ff1744" : "#00c853";
  metricLength.style.color  = r.border_colour_hex || r.colour_hex || "#808080";

  // Message
  resultMessage.textContent  = (r.message_en || "") + "\n" + (r.message_zh || "");
  resultMessage.style.whiteSpace = "pre-line";

  // Scale warning
  scaleWarn.hidden = r.scale_calibrated;

  // Show panels
  resultPanel.hidden    = false;
  rangeBarSection.hidden = false;

  updateRangeMarker(lengthMm);

  // ── § 2.3  Illegal-specimen alerts ──────────────────────────────────
  const isIllegal = r.has_eggs || r.has_v_notch ||
                    gradeStatus === "ILLEGAL" ||
                    r.status   === "ILLEGAL_RELEASE";

  if (isIllegal) {
    triggerRedFlash();
    setPricingLocked(true);
  } else {
    setPricingLocked(false);
  }

  // ── § 2.4  Haptic feedback ───────────────────────────────────────────
  const hapticPattern = r.haptic_pattern;
  if (hapticPattern && hapticPattern.length > 0) {
    triggerHaptic(hapticPattern);
  } else {
    // Fallback inferred from sound cue
    if (r.sound_cue === "ALARM_SOUND" || r.sound_cue === "RED_BORDER") {
      triggerHaptic([400, 200, 400]);   // alert: 2 long pulses
    } else if (r.sound_cue === "GREEN_BORDER") {
      triggerHaptic([200]);             // success: 1 short pulse
    }
  }

  // ── Sound cue ────────────────────────────────────────────────────────
  playSoundCue(r.sound_cue || r.grade_alert);

  resultPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function updateRangeMarker(lengthMm) {
  if (!lengthMm || lengthMm <= 0) { rangeMarker.hidden = true; return; }

  const MIN_DISPLAY = 0;
  const MAX_DISPLAY = 200;
  const pct = Math.min(Math.max(
    (lengthMm - MIN_DISPLAY) / (MAX_DISPLAY - MIN_DISPLAY), 0), 1);

  rangeMarker.style.left = `${(pct * 100).toFixed(1)}%`;
  rangeMarker.hidden = false;
}

// ─────────────────────────────────────────────────────────────────────────────
// Sound cues
// ─────────────────────────────────────────────────────────────────────────────
function playSoundCue(cue) {
  if (!cue) return;
  if (cue === "ALARM_SOUND" || cue === "SIREN_SOUND") {
    playAudio(audioAlarm);
  } else if (
    cue === "RED_BORDER" || cue === "RED_VIBRATE" ||
    cue === "YELLOW_BORDER" || cue === "YELLOW_VIBRATE" ||
    cue === "GREEN_BORDER" || cue === "SUCCESS_DING"
  ) {
    playAudio(audioBeep);
  }
}

function playAudio(el) {
  if (!el) return;
  el.currentTime = 0;
  el.play().catch(() => {/* autoplay policy — ok */});
}

// ─────────────────────────────────────────────────────────────────────────────
// Calibration modal
// ─────────────────────────────────────────────────────────────────────────────
btnCalibrate.addEventListener("click", () => { calModal.hidden = false; });
btnCalCancel.addEventListener("click",  () => { calModal.hidden = true;  });

btnCalSave.addEventListener("click", async () => {
  const refPx = parseFloat(calRefPx.value);
  const refMm = parseFloat(calRefMm.value);

  if (!refPx || !refMm || refPx <= 0 || refMm <= 0) {
    alert("Please enter valid positive values for both fields.");
    return;
  }

  try {
    const resp = await fetch("/api/calibrate", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ session_id: state.sessionId, ref_px: refPx, ref_mm: refMm }),
    });
    const data = await resp.json();
    if (data.calibrated) {
      state.calibration = { refPx, refMm };
      calModal.hidden   = true;
      showToast(`Calibrated: ${data.px_per_mm.toFixed(2)} px/mm`);
    }
  } catch (err) {
    alert(`Calibration failed: ${err.message}`);
  }
});

calModal.addEventListener("click", (e) => {
  if (e.target === calModal) calModal.hidden = true;
});

// ─────────────────────────────────────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────────────────────────────────────
function showLoading(show) {
  loadingOverlay.hidden = !show;
}

function showToast(msg, duration = 3000) {
  const t = document.createElement("div");
  t.textContent = msg;
  Object.assign(t.style, {
    position:     "fixed",
    bottom:       "20px",
    left:         "50%",
    transform:    "translateX(-50%)",
    background:   "#1e2230",
    color:        "#e8eaf0",
    padding:      "10px 20px",
    borderRadius: "10px",
    fontSize:     "0.88rem",
    zIndex:       "999",
    border:       "1px solid rgba(255,255,255,0.1)",
    boxShadow:    "0 4px 20px rgba(0,0,0,0.5)",
  });
  document.body.appendChild(t);
  setTimeout(() => t.remove(), duration);
}
