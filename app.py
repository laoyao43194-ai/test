"""
Lobster Vision — Flask web application.

Endpoints
---------
GET  /                      Landing page (upload form + live-camera UI)
POST /api/scan              Accept image upload, return JSON compliance result
POST /api/calibrate         Accept reference measurement for scale calibration
GET  /api/health            Health-check

The front-end can also call /api/scan with a base64-encoded frame from the
browser camera (field: image_b64) for near-real-time scanning.
"""

from __future__ import annotations

import base64
import io
import json
import os
import time
import uuid
from typing import Optional

import cv2
import numpy as np
from flask import Flask, Response, jsonify, render_template, request, send_from_directory

from lobster_vision import (
    LobsterDetector,
    MeasurementEngine,
    ResultVisualizer,
    process_lobster_scan,
)
from lobster_vision.compliance import ComplianceResult, evaluate_detection
from lobster_vision.measurement import ScaleCalibration

app = Flask(__name__, template_folder="templates", static_folder="static")
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB max upload

# Module-level singletons (thread-safe for read-only use)
_detector = LobsterDetector()
_visualizer = ResultVisualizer()

# Per-session calibration store (in-memory; production would use a DB / session cookie)
_calibrations: dict[str, ScaleCalibration] = {}


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.route("/")
def index() -> str:
    return render_template("index.html")


@app.route("/api/health")
def health() -> Response:
    return jsonify({"status": "ok", "version": "1.0.0", "timestamp": time.time()})


@app.route("/api/scan", methods=["POST"])
def scan() -> Response:
    """
    Scan a lobster image and return compliance JSON + annotated image.

    Accepts multipart/form-data with:
      • file       – JPEG/PNG image file  (or)
      • image_b64  – base64-encoded JPEG

    Optional fields:
      • session_id – reuse a previously set calibration
      • ref_px     – reference object length in pixels  ┐ for inline
      • ref_mm     – reference object length in mm       ┘ calibration

    Returns JSON::

        {
          "status": "KEEP_GRADE_A",
          "sound_cue": "GREEN_BORDER",
          "length_mm": 95.3,
          "has_eggs": false,
          "has_v_notch": false,
          "overall_confidence": 0.72,
          "scale_calibrated": false,
          "border_colour_hex": "#00C800",
          "message_en": "...",
          "message_zh": "...",
          "annotated_image_b64": "..."   // base64 JPEG of annotated frame
        }
    """
    image_bgr = _load_image_from_request(request)
    if image_bgr is None:
        return jsonify({"error": "No valid image provided"}), 400

    # Resolve calibration
    calibration = _resolve_calibration(request)

    # Run detection pipeline
    detection = _detector.detect(image_bgr)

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
        # Strip optional data-URI prefix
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

    # Inline calibration takes precedence
    if data.get("ref_px") and data.get("ref_mm"):
        try:
            return ScaleCalibration.from_reference_pixels(
                float(data["ref_px"]), float(data["ref_mm"])
            )
        except (ValueError, TypeError):
            pass

    # Session calibration
    session_id = str(data.get("session_id", ""))
    if session_id in _calibrations:
        return _calibrations[session_id]

    return ScaleCalibration.default()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="0.0.0.0", port=port, debug=debug)
