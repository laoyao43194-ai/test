"""
Lobster Vision — Flask web application.

Module 2 compliant per technical specification §§ 2.1–2.4.

Endpoints
---------
GET  /                          Landing page (upload form + live-camera UI)
POST /api/scan                  Single-frame scan → JSON compliance result
POST /api/scan/multi            Multi-frame batch scan (§ 2.4 pipeline)
POST /api/calibrate             Store scale calibration for a session
GET  /api/health                Health-check

§ 2.4 Multi-frame protocol (/api/scan/multi):
  • Accepts a JSON body with a list of up to 10 base64-encoded frames
    plus optional per-frame gyroscope tilt angles.
  • Returns the averaged compliance result (top-3 frames, conf > 0.9).
  • The response includes a ``haptic_pattern`` field consumed by the
    front-end Web Vibration API.

§ 2.1 Gyroscope tilt check:
  • Any endpoint accepts an optional ``tilt_deg`` field.
  • If abs(tilt_deg) > 15 the response includes
    ``"tilt_warning": true`` and ``"tilt_message": "请平持手机"``.
"""

from __future__ import annotations

import base64
import io
import json
import os
import time
import uuid
from typing import List, Optional

import cv2
import numpy as np
from flask import Flask, Response, jsonify, render_template, request, send_from_directory

from lobster_vision import (
    ImagePreprocessor,
    LobsterDetector,
    MeasurementEngine,
    MultiFramePipeline,
    ResultVisualizer,
    process_lobster_scan,
)
from lobster_vision.compliance import ComplianceResult, evaluate_detection
from lobster_vision.measurement import ScaleCalibration
from lobster_vision.pipeline import FRAME_BUFFER_SIZE, MAX_TILT_DEG

app = Flask(__name__, template_folder="templates", static_folder="static")
app.config["MAX_CONTENT_LENGTH"] = 32 * 1024 * 1024  # 32 MB for multi-frame batches

# Module-level singletons (thread-safe for read-only use)
_detector = LobsterDetector()
_preprocessor = ImagePreprocessor()
_visualizer = ResultVisualizer()

# Per-session calibration store (in-memory; production would use a DB / session cookie)
_calibrations: dict[str, ScaleCalibration] = {}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _load_image_from_request(req: "flask.Request") -> Optional[np.ndarray]:
    """Decode image from multipart upload or base64 field."""
    if "file" in req.files and req.files["file"].filename:
        file_bytes = req.files["file"].read()
        arr = np.frombuffer(file_bytes, dtype=np.uint8)
        return cv2.imdecode(arr, cv2.IMREAD_COLOR)

    b64 = req.form.get("image_b64") or (
        req.get_json(silent=True) or {}
    ).get("image_b64")
    if b64:
        if "," in b64:
            b64 = b64.split(",", 1)[1]
        try:
            raw = base64.b64decode(b64)
            arr = np.frombuffer(raw, dtype=np.uint8)
            return cv2.imdecode(arr, cv2.IMREAD_COLOR)
        except Exception:
            return None

    return None


def _resolve_calibration(req: "flask.Request") -> Optional[ScaleCalibration]:
    """Return calibration object from session store or inline request params."""
    data = req.form or (req.get_json(silent=True) or {})

    if data.get("ref_px") and data.get("ref_mm"):
        try:
            return ScaleCalibration.from_reference_pixels(
                float(data["ref_px"]), float(data["ref_mm"])
            )
        except (ValueError, TypeError):
            pass

    session_id = str(data.get("session_id", ""))
    if session_id in _calibrations:
        return _calibrations[session_id]

    return ScaleCalibration.default()


def _tilt_check(tilt_deg: float) -> dict:
    """Return tilt warning fields if tilt exceeds the 15° limit (§ 2.1)."""
    if abs(tilt_deg) > MAX_TILT_DEG:
        return {
            "tilt_warning": True,
            "tilt_message": "请平持手机",  # "Please hold the phone flat"
            "tilt_message_en": "Hold the phone parallel to the lobster",
        }
    return {"tilt_warning": False, "tilt_message": ""}


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.route("/")
def index() -> str:
    return render_template("index.html")


@app.route("/api/health")
def health() -> Response:
    return jsonify({"status": "ok", "version": "2.0.0", "timestamp": time.time()})


@app.route("/api/scan", methods=["POST"])
def scan() -> Response:
    """
    Single-frame lobster scan → compliance JSON + annotated image.

    Accepts multipart/form-data OR JSON with:
      • file / image_b64  – image data
      • tilt_deg          – gyroscope tilt angle (optional, float)
      • session_id        – for persistent calibration
      • ref_px / ref_mm   – inline calibration

    Returns JSON with compliance verdict, haptic_pattern, tilt_warning, etc.
    """
    image_bgr = _load_image_from_request(request)
    if image_bgr is None:
        return jsonify({"error": "No valid image provided"}), 400

    data = request.form or (request.get_json(silent=True) or {})
    try:
        tilt_deg = float(data.get("tilt_deg", 0.0))
    except (ValueError, TypeError):
        tilt_deg = 0.0

    calibration = _resolve_calibration(request)

    # S1: Pre-process
    processed = _preprocessor.process(image_bgr)

    # S2–S3: Detect landmarks
    detection = _detector.detect(processed)

    # S4: Measure
    engine = MeasurementEngine(calibration)
    if detection.eye_socket and detection.carapace_end:
        length_mm = engine.measure(
            detection.eye_socket,
            detection.carapace_end,
            detection.orientation_deg,
        )
    else:
        length_mm = 0.0

    compliance: ComplianceResult = evaluate_detection(detection, length_mm)
    compliance.scale_calibrated = calibration is not None and calibration.calibrated

    # Annotate image
    annotated = _visualizer.draw(image_bgr, detection, compliance)
    _, buf = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 88])
    img_b64 = base64.b64encode(buf).decode("ascii")

    result = compliance.to_dict()
    result["annotated_image_b64"] = img_b64
    result["detection_details"] = {
        "eye_socket": detection.eye_socket,
        "carapace_end": detection.carapace_end,
        "egg_regions_count": len(detection.egg_regions),
        "orientation_deg": round(detection.orientation_deg, 1),
    }
    result.update(_tilt_check(tilt_deg))

    return jsonify(result)


@app.route("/api/scan/multi", methods=["POST"])
def scan_multi() -> Response:
    """
    Multi-frame lobster scan — Module 2 § 2.4 implementation.

    Accepts JSON body::

        {
          "frames": ["<base64_jpeg>", ...],   // up to 10 frames
          "tilt_angles": [0.0, 1.2, ...],     // optional, degrees per frame
          "session_id": "...",                 // optional calibration session
          "ref_px": 250, "ref_mm": 100        // optional inline calibration
        }

    Pipeline:
      1. S1 pre-process each frame (CLAHE, white-balance, glare suppression)
      2. S3 landmark detection on each frame
      3. Filter by tilt (≤ 15° preferred), sort by confidence
      4. Select top-3 frames with overall_confidence > 0.9
      5. Average carapace length across selected frames
      6. Grade and return result with haptic_pattern for the Vibration API

    Returns::

        {
          "status": "LEGAL_KEEP",
          "averaged_length_mm": 95.2,
          "frames_used": 3,
          "low_confidence": false,
          "tilt_warning": false,
          "haptic_pattern": [200],
          "action": "SAVE_TO_RECORD",
          ...
        }
    """
    body = request.get_json(silent=True) or {}
    frames_b64: List[str] = body.get("frames", [])
    tilt_angles: List[float] = body.get("tilt_angles", [])

    if not frames_b64:
        return jsonify({"error": "No frames provided"}), 400

    if len(frames_b64) > FRAME_BUFFER_SIZE:
        frames_b64 = frames_b64[:FRAME_BUFFER_SIZE]

    # Pad tilt angles if not provided
    while len(tilt_angles) < len(frames_b64):
        tilt_angles.append(0.0)

    # Decode frames
    frames_bgr: List[np.ndarray] = []
    for b64 in frames_b64:
        if "," in b64:
            b64 = b64.split(",", 1)[1]
        try:
            raw = base64.b64decode(b64)
            arr = np.frombuffer(raw, dtype=np.uint8)
            img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
            if img is not None:
                frames_bgr.append(img)
        except Exception:
            continue

    if not frames_bgr:
        return jsonify({"error": "No decodable frames"}), 400

    # Pad tilt angles to match decoded frame count
    tilt_angles = tilt_angles[: len(frames_bgr)]
    while len(tilt_angles) < len(frames_bgr):
        tilt_angles.append(0.0)

    calibration = _resolve_calibration(request)
    pipeline = MultiFramePipeline(calibration=calibration)
    pipeline_result = pipeline.process_batch(frames_bgr, tilt_angles)

    compliance = pipeline_result.compliance_result
    grade = pipeline_result.grade_result

    # Annotate the best frame for visual feedback
    best_frame_scan = (
        pipeline_result.frame_results[0]
        if pipeline_result.frame_results
        else None
    )
    annotated_b64 = ""
    if best_frame_scan is not None and frames_bgr:
        annotated = _visualizer.draw(
            frames_bgr[best_frame_scan.frame_index % len(frames_bgr)],
            best_frame_scan.detection,
            compliance,
        )
        _, buf = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 88])
        annotated_b64 = base64.b64encode(buf).decode("ascii")

    result = compliance.to_dict()
    result.update({
        "averaged_length_mm": round(pipeline_result.averaged_length_mm, 1),
        "frames_used": pipeline_result.frames_used,
        "frames_total": len(frames_bgr),
        "low_confidence": pipeline_result.low_confidence,
        "tilt_warning": pipeline_result.tilt_warning,
        "tilt_message": "请平持手机" if pipeline_result.tilt_warning else "",
        "grade_status": grade.status,
        "grade_action": grade.action,
        "grade_alert": grade.alert,
        "annotated_image_b64": annotated_b64,
    })

    return jsonify(result)


@app.route("/api/calibrate", methods=["POST"])
def calibrate() -> Response:
    """
    Store a scale calibration for a session.

    Body (JSON or form):
      • session_id – unique session identifier
      • ref_px     – measured span of reference object in pixels
      • ref_mm     – known real-world size in mm

    Returns the computed px_per_mm ratio.
    """
    data = request.get_json(silent=True) or request.form
    try:
        session_id = str(data.get("session_id", uuid.uuid4()))
        ref_px = float(data["ref_px"])
        ref_mm = float(data["ref_mm"])
    except (KeyError, TypeError, ValueError) as exc:
        return jsonify({"error": f"Invalid calibration data: {exc}"}), 400

    cal = ScaleCalibration.from_reference_pixels(ref_px, ref_mm)
    _calibrations[session_id] = cal

    return jsonify({
        "session_id": session_id,
        "px_per_mm": round(cal.px_per_mm, 4),
        "calibrated": True,
    })


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="0.0.0.0", port=port, debug=debug)
