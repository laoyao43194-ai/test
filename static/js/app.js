/**
 * LobsterVision — Front-end application
 *
 * Handles:
 *  - Camera access and frame capture
 *  - Image upload / drag-drop
 *  - API calls to /api/scan
 *  - Result rendering: annotated image, metrics, range-bar marker
 *  - Calibration modal
 *  - Sound cues (alarm / beep)
 *  - Auto-scan timer
 */

"use strict";

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────
const state = {
  cameraStream: null,
  uploadFile: null,
  sessionId: crypto.randomUUID(),
  calibration: null,   // { refPx, refMm }
  autoScanTimer: null,
  lastResult: null,
};

// ─────────────────────────────────────────────────────────────────────────────
// DOM refs
// ─────────────────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const videoFeed       = $("videoFeed");
const overlayCanvas   = $("overlayCanvas");
const cameraOffMsg    = $("cameraOffMsg");
const btnStartCamera  = $("btnStartCamera");
const btnCapture      = $("btnCapture");
const chkAutoScan     = $("chkAutoScan");
const fileInput       = $("fileInput");
const uploadZone      = $("uploadZone");
const previewContainer= $("previewContainer");
const previewImg      = $("previewImg");
const btnClearUpload  = $("btnClearUpload");
const btnScanUpload   = $("btnScanUpload");
const resultPanel     = $("resultPanel");
const resultHeader    = $("resultHeader");
const resultIcon      = $("resultIcon");
const resultStatus    = $("resultStatus");
const resultStatusZh  = $("resultStatusZh");
const annotatedWrap   = $("annotatedWrap");
const annotatedImg    = $("annotatedImg");
const metricLength    = $("metricLength");
const metricEggs      = $("metricEggs");
const metricVNotch    = $("metricVNotch");
const metricConf      = $("metricConf");
const resultMessage   = $("resultMessage");
const scaleWarn       = $("scaleWarn");
const rangeBarSection = $("rangeBarSection");
const rangeMarker     = $("rangeMarker");
const loadingOverlay  = $("loadingOverlay");
const calModal        = $("calModal");
const calRefPx        = $("calRefPx");
const calRefMm        = $("calRefMm");
const btnCalibrate    = $("btnCalibrate");
const btnCalCancel    = $("btnCalCancel");
const btnCalSave      = $("btnCalSave");
const audioAlarm      = $("audioAlarm");
const audioBeep       = $("audioBeep");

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
// Camera
// ─────────────────────────────────────────────────────────────────────────────
btnStartCamera.addEventListener("click", startCamera);

async function startCamera() {
  try {
    const constraints = {
      video: {
        facingMode: { ideal: "environment" },
        width:  { ideal: 1280 },
        height: { ideal: 960 },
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
// Capture & scan (camera)
// ─────────────────────────────────────────────────────────────────────────────
btnCapture.addEventListener("click", captureAndScan);

async function captureAndScan() {
  if (!state.cameraStream) return;
  syncOverlayCanvas();

  const ctx = overlayCanvas.getContext("2d");
  ctx.drawImage(videoFeed, 0, 0, overlayCanvas.width, overlayCanvas.height);
  const b64 = overlayCanvas.toDataURL("image/jpeg", 0.88).split(",")[1];

  await submitScan({ image_b64: b64 });
}

// Auto-scan
chkAutoScan.addEventListener("change", () => {
  clearInterval(state.autoScanTimer);
  if (chkAutoScan.checked) {
    state.autoScanTimer = setInterval(captureAndScan, 3000);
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

  await submitScan(formData, true);
});

// ─────────────────────────────────────────────────────────────────────────────
// API call
// ─────────────────────────────────────────────────────────────────────────────
async function submitScan(payload, isFormData = false) {
  showLoading(true);

  try {
    let body, headers;
    if (isFormData) {
      body = payload;  // FormData
      appendCalibrationFields(body);
    } else {
      // JSON body (base64 camera frame)
      if (state.calibration) {
        payload.ref_px = state.calibration.refPx;
        payload.ref_mm = state.calibration.refMm;
      }
      payload.session_id = state.sessionId;
      body = JSON.stringify(payload);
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
  if (state.calibration) {
    formData.append("ref_px", state.calibration.refPx);
    formData.append("ref_mm", state.calibration.refMm);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Render result
// ─────────────────────────────────────────────────────────────────────────────
const STATUS_META = {
  KEEP_GRADE_A:    { icon: "✅", cls: "status-keep",    en: "LEGAL — KEEP",    zh: "合规 — 留存" },
  TOO_SMALL:       { icon: "🔴", cls: "status-small",   en: "TOO SMALL",       zh: "偏小 — 须放生" },
  OVERSIZE:        { icon: "🟠", cls: "status-large",   en: "OVERSIZE",        zh: "超大" },
  ILLEGAL_RELEASE: { icon: "🚨", cls: "status-illegal", en: "ILLEGAL — RELEASE", zh: "违规 — 立即放生" },
  UNKNOWN:         { icon: "❓", cls: "status-unknown", en: "UNKNOWN",         zh: "无法判定" },
};

function renderResult(r) {
  const meta = STATUS_META[r.status] || STATUS_META.UNKNOWN;

  // Header
  resultIcon.textContent = meta.icon;
  resultStatus.textContent    = r.message_en || meta.en;
  resultStatusZh.textContent  = r.message_zh || meta.zh;
  resultStatus.className      = `result-status ${meta.cls}`;
  resultPanel.style.borderColor = r.border_colour_hex;

  // Annotated image
  if (r.annotated_image_b64) {
    annotatedImg.src = `data:image/jpeg;base64,${r.annotated_image_b64}`;
    annotatedWrap.hidden = false;
  }

  // Metrics
  metricLength.textContent  = r.length_mm > 0 ? r.length_mm.toFixed(1) : "—";
  metricEggs.textContent    = r.has_eggs    ? "YES ⚠️" : "No";
  metricVNotch.textContent  = r.has_v_notch ? "YES ⚠️" : "No";
  metricConf.textContent    = (r.overall_confidence * 100).toFixed(0) + "%";

  // Colour metrics
  metricEggs.style.color   = r.has_eggs    ? "#ff1744" : "#00c853";
  metricVNotch.style.color = r.has_v_notch ? "#ff1744" : "#00c853";
  metricLength.style.color = r.border_colour_hex;

  // Message
  resultMessage.textContent = r.message_en + "\n" + r.message_zh;
  resultMessage.style.whiteSpace = "pre-line";

  // Scale warning
  scaleWarn.hidden = r.scale_calibrated;

  // Show panels
  resultPanel.hidden = false;
  rangeBarSection.hidden = false;

  // Range bar marker position
  updateRangeMarker(r.length_mm);

  // Sound cue
  playSoundCue(r.sound_cue);

  // Scroll result into view
  resultPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function updateRangeMarker(lengthMm) {
  if (!lengthMm || lengthMm <= 0) { rangeMarker.hidden = true; return; }

  // Range bar represents 0–200 mm linearly
  const MIN_DISPLAY = 0;
  const MAX_DISPLAY = 200;
  const pct = Math.min(Math.max((lengthMm - MIN_DISPLAY) / (MAX_DISPLAY - MIN_DISPLAY), 0), 1);

  rangeMarker.style.left = `${(pct * 100).toFixed(1)}%`;
  rangeMarker.hidden = false;
}

// ─────────────────────────────────────────────────────────────────────────────
// Sound cues
// ─────────────────────────────────────────────────────────────────────────────
function playSoundCue(cue) {
  if (cue === "ALARM_SOUND") {
    playAudio(audioAlarm);
  } else if (cue === "RED_BORDER" || cue === "YELLOW_BORDER" || cue === "GREEN_BORDER") {
    playAudio(audioBeep);
  }
}

function playAudio(el) {
  if (!el) return;
  el.currentTime = 0;
  el.play().catch(() => {/* autoplay policy - ok */});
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
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: state.sessionId, ref_px: refPx, ref_mm: refMm }),
    });
    const data = await resp.json();
    if (data.calibrated) {
      state.calibration = { refPx, refMm };
      calModal.hidden = true;
      showToast(`✅ Calibrated: ${data.px_per_mm.toFixed(2)} px/mm`);
    }
  } catch (err) {
    alert(`Calibration failed: ${err.message}`);
  }
});

// Close modal on backdrop click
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
    position: "fixed",
    bottom: "20px",
    left: "50%",
    transform: "translateX(-50%)",
    background: "#1e2230",
    color: "#e8eaf0",
    padding: "10px 20px",
    borderRadius: "10px",
    fontSize: "0.88rem",
    zIndex: "999",
    border: "1px solid rgba(255,255,255,0.1)",
    boxShadow: "0 4px 20px rgba(0,0,0,0.5)",
    animation: "slideUp 0.3s ease",
  });
  document.body.appendChild(t);
  setTimeout(() => t.remove(), duration);
}
