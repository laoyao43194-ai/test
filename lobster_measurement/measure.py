"""
measure.py
----------
Core AI measurement function.

    result = measure_lobster(frame)

This is the single public entry point that drives the full pipeline:

    BGR frame
        │
        ▼
    ┌──────────────────────────────────────────────┐
    │  Stage 1: YOLOv8-seg  →  lobster mask        │
    │           (falls back to HSV contour)         │
    └──────────────┬───────────────────────────────┘
                   │  binary mask  +  bbox
                   ▼
    ┌──────────────────────────────────────────────┐
    │  Stage 2: PCA + contour geometry             │
    │   → Eye Socket (眼窝)                        │
    │   → Carapace End (头胸甲边缘)                │
    └──────────────┬───────────────────────────────┘
                   │  two (x, y) landmark points
                   ▼
    ┌──────────────────────────────────────────────┐
    │  Stage 3: Euclidean pixel distance           │
    │           + optional calibration → mm        │
    └──────────────┬───────────────────────────────┘
                   │  MeasurementResult
                   ▼
    ┌──────────────────────────────────────────────┐
    │  Stage 4: Visualizer → annotated frame       │
    └──────────────────────────────────────────────┘
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Optional, Tuple

import numpy as np

from .calibration import Calibration
from .detector import LobsterDetector, Point
from .visualizer import VisConfig, draw_measurement

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Result type
# ---------------------------------------------------------------------------


@dataclass
class MeasurementResult:
    """
    Full output of a single ``measure_lobster`` call.

    Attributes
    ----------
    eye_socket : (x, y)
        Pixel coordinate of the anterior eye-socket landmark.
    carapace_end : (x, y)
        Pixel coordinate of the posterior carapace-end landmark.
    pixel_distance : float
        Euclidean distance between the two landmarks, in pixels.
    real_length_mm : float | None
        Calibrated carapace length in mm. ``None`` when no calibration is
        provided.
    confidence : float
        Detection confidence in [0, 1].
    annotated_frame : np.ndarray
        BGR frame with all visual annotations painted on.
    mask : np.ndarray
        Binary uint8 silhouette mask (same resolution as input frame).
    body_axis_angle_deg : float
        Angle of the lobster's principal body axis in degrees (0 = rightward).
    is_legal_size : bool | None
        Whether the lobster meets the minimum legal carapace length.
        ``None`` when ``real_length_mm`` or ``min_legal_mm`` is unavailable.
    """

    eye_socket: Point
    carapace_end: Point
    pixel_distance: float
    real_length_mm: Optional[float]
    confidence: float
    annotated_frame: np.ndarray
    mask: np.ndarray
    body_axis_angle_deg: float
    is_legal_size: Optional[bool] = None

    # Human-readable summary
    def __str__(self) -> str:
        length_str = (
            f"{self.real_length_mm:.1f} mm" if self.real_length_mm is not None
            else f"{self.pixel_distance:.0f} px (uncalibrated)"
        )
        legal_str = (
            "" if self.is_legal_size is None
            else f"  |  {'✓ LEGAL' if self.is_legal_size else '✗ UNDERSIZED'}"
        )
        return (
            f"LobsterMeasurement: {length_str}{legal_str} "
            f"[conf={self.confidence:.0%}]"
        )


# ---------------------------------------------------------------------------
# Module-level singleton detector (lazy initialisation)
# ---------------------------------------------------------------------------

_detector: Optional[LobsterDetector] = None


def _get_detector(**kwargs) -> LobsterDetector:
    global _detector
    if _detector is None:
        _detector = LobsterDetector(**kwargs)
    return _detector


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def measure_lobster(
    frame: np.ndarray,
    calibration: Optional[Calibration] = None,
    min_legal_mm: Optional[float] = 83.0,
    vis_cfg: Optional[VisConfig] = None,
    detector: Optional[LobsterDetector] = None,
) -> Optional[MeasurementResult]:
    """
    Measure the carapace length of a lobster from a single camera frame.

    The function locates two anatomical landmarks:
      • **Eye Socket** (眼窝)       – anterior tip of the carapace, at
                                      the base of the eye stalk / rostrum.
      • **Carapace End** (头胸甲边缘) – the posterior boundary of the
                                       cephalothorax, where the abdomen
                                       (tail) begins.

    The straight-line distance between these points in real-world units is
    the official **carapace length** used by fisheries management worldwide.

    Parameters
    ----------
    frame : np.ndarray
        Single BGR video frame (H, W, 3) as returned by ``cv2.VideoCapture``
        or similar.  The frame must be in uint8 format.

    calibration : Calibration | None
        Scale factor (pixels per mm).  Supply a ``Calibration`` instance to
        receive ``real_length_mm`` in the result.  When ``None``, only the
        pixel distance is computed.

        Recommended calibration approach for mobile apps: place a credit card
        (85.6 mm long) in the frame and call::

            cal = Calibration.from_reference(ref_px_width=<tap_span>, ref_real_mm=85.6)

    min_legal_mm : float | None
        Minimum legal carapace length in mm (default 83 mm — Australian
        standard for *Panulirus cygnus*).  Set ``None`` to skip legality
        check.  ``result.is_legal_size`` will be ``True`` / ``False`` when
        ``real_length_mm`` is available.

    vis_cfg : VisConfig | None
        Visual styling overrides.  Pass ``VisConfig(show_confidence=False)``
        to suppress the confidence badge, etc.

    detector : LobsterDetector | None
        Pre-built detector instance.  Pass your own to use a custom-trained
        YOLO model or to share an instance across calls in a video loop::

            det = LobsterDetector(model_path="my_lobster_seg.pt", lobster_class_id=0)
            for frame in video_stream:
                result = measure_lobster(frame, detector=det)

    Returns
    -------
    MeasurementResult | None
        ``None`` when no lobster is detected in the frame with sufficient
        confidence.

    Examples
    --------
    Minimal usage (webcam, no calibration)::

        import cv2
        from lobster_measurement import measure_lobster

        cap = cv2.VideoCapture(0)
        while True:
            ret, frame = cap.read()
            result = measure_lobster(frame)
            if result:
                cv2.imshow("Lobster AI", result.annotated_frame)
            if cv2.waitKey(1) == ord('q'):
                break

    With calibration::

        from lobster_measurement import measure_lobster, Calibration

        cal = Calibration.from_reference(ref_px_width=312, ref_real_mm=85.6)
        result = measure_lobster(frame, calibration=cal)
        if result:
            print(result)   # LobsterMeasurement: 94.3 mm  |  ✓ LEGAL [conf=87%]
    """
    if frame is None:
        raise ValueError("frame must not be None")
    if frame.ndim != 3 or frame.shape[2] != 3:
        raise ValueError("frame must be a 3-channel BGR numpy array (H, W, 3)")

    # ------------------------------------------------------------------ #
    #  Stage 1+2 : Detect lobster → extract eye socket + carapace end     #
    # ------------------------------------------------------------------ #
    det = detector if detector is not None else _get_detector()

    detection = det.detect(frame)

    if detection is None:
        logger.info("No lobster detected in frame.")
        return None

    eye_socket   = detection.eye_socket
    carapace_end = detection.carapace_end
    confidence   = detection.confidence

    # ------------------------------------------------------------------ #
    #  Stage 3 : Compute carapace length                                  #
    # ------------------------------------------------------------------ #
    pixel_distance = float(np.linalg.norm(
        np.array(carapace_end) - np.array(eye_socket)
    ))

    real_length_mm: Optional[float] = None
    if calibration is not None:
        real_length_mm = calibration.to_mm(pixel_distance)
        logger.info(
            "Carapace length: %.1f mm (%.0f px, conf=%.0f%%)",
            real_length_mm,
            pixel_distance,
            confidence * 100,
        )
    else:
        logger.info(
            "Carapace length: %.0f px (no calibration, conf=%.0f%%)",
            pixel_distance,
            confidence * 100,
        )

    # ------------------------------------------------------------------ #
    #  Legality check                                                      #
    # ------------------------------------------------------------------ #
    is_legal: Optional[bool] = None
    if real_length_mm is not None and min_legal_mm is not None:
        is_legal = real_length_mm >= min_legal_mm

    # ------------------------------------------------------------------ #
    #  Stage 4 : Annotate frame                                            #
    # ------------------------------------------------------------------ #
    annotated = draw_measurement(
        frame=frame,
        eye_socket=eye_socket,
        carapace_end=carapace_end,
        pixel_distance=pixel_distance,
        mask=detection.mask,
        real_length_mm=real_length_mm,
        confidence=confidence,
        body_axis_angle_deg=detection.body_axis_angle_deg,
        cfg=vis_cfg,
    )

    # Stamp legal status onto the frame
    if is_legal is not None:
        _draw_legal_badge(annotated, is_legal, real_length_mm, min_legal_mm)

    return MeasurementResult(
        eye_socket=eye_socket,
        carapace_end=carapace_end,
        pixel_distance=pixel_distance,
        real_length_mm=real_length_mm,
        confidence=confidence,
        annotated_frame=annotated,
        mask=detection.mask,
        body_axis_angle_deg=detection.body_axis_angle_deg,
        is_legal_size=is_legal,
    )


# ---------------------------------------------------------------------------
# Convenience: measure from a file path
# ---------------------------------------------------------------------------


def measure_from_file(
    image_path: str,
    calibration: Optional[Calibration] = None,
    min_legal_mm: Optional[float] = 83.0,
    **kwargs,
) -> Optional[MeasurementResult]:
    """
    Load an image from disk and call ``measure_lobster``.

    Parameters
    ----------
    image_path : str
        Path to any image format supported by OpenCV.
    calibration : Calibration | None
        See ``measure_lobster``.
    min_legal_mm : float | None
        See ``measure_lobster``.

    Returns
    -------
    MeasurementResult | None
    """
    import cv2  # local import so module-level code stays light

    frame = cv2.imread(str(image_path))
    if frame is None:
        raise FileNotFoundError(f"Could not read image: {image_path}")
    return measure_lobster(frame, calibration=calibration, min_legal_mm=min_legal_mm, **kwargs)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


def _draw_legal_badge(
    img: np.ndarray,
    is_legal: bool,
    length_mm: Optional[float],
    min_legal_mm: Optional[float],
) -> None:
    """Stamp a green LEGAL / red UNDERSIZED banner at the top-left."""
    import cv2  # local import

    h, w = img.shape[:2]
    if is_legal:
        color = (50, 200, 50)
        text  = f"LEGAL  ✓  {length_mm:.1f} mm >= {min_legal_mm:.0f} mm"
    else:
        color = (0, 60, 220)
        text  = f"UNDERSIZED  ✗  {length_mm:.1f} mm < {min_legal_mm:.0f} mm"

    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.8, 2)
    pad = 10
    cv2.rectangle(img, (0, 0), (tw + pad * 2, th + pad * 2), (0, 0, 0), -1)
    cv2.rectangle(img, (0, 0), (tw + pad * 2, th + pad * 2), color, 2)
    cv2.putText(
        img, text, (pad, th + pad),
        cv2.FONT_HERSHEY_SIMPLEX, 0.8,
        color, 2, cv2.LINE_AA,
    )
