"""
MeasurementEngine – main orchestration class.

Ties together body segmentation, eye-socket detection, carapace-end
detection, calibration and visualisation into a single coherent pipeline.

Typical single-frame usage:

    engine = MeasurementEngine(calibration_factor_mm_per_pixel=0.25)
    result = engine.measure(frame)
    cv2.imshow("result", result.annotated_frame)

Real-time video usage:

    for result in engine.measure_video(source=0):   # 0 = default webcam
        cv2.imshow("result", result.annotated_frame)
        if cv2.waitKey(1) & 0xFF == ord('q'):
            break

Size thresholds (millimetres, default Australian spiny lobster):
    SMALL    < 82.5 mm   → undersize, return to sea
    KEEP     82.5–127 mm → legal, retain
    OVERSIZE > 127 mm    → protected, return to sea
"""

from __future__ import annotations

import time
from collections import deque
from typing import Generator, Iterator, Optional, Union

import cv2
import numpy as np

from .body_segmenter       import LobsterBodySegmenter
from .calibration          import Calibrator
from .carapace_detector    import CarapaceEndDetector
from .eye_socket_detector  import EyeSocketDetector
from .models import (
    LEGAL_MAX_MM,
    LEGAL_MIN_MM,
    CalibrationData,
    LobsterKeypoints,
    MeasurementResult,
    SizeClass,
)
from .visualizer import Visualizer


class MeasurementEngine:
    """
    End-to-end lobster carapace measurement engine.

    Args:
        calibration:
            A :class:`CalibrationData` instance, or a plain ``float`` to use
            directly as the mm/pixel factor, or ``None`` to require the
            caller to supply calibration before mm measurements are available.
        legal_min_mm:    Lower bound for legal size (default 82.5 mm).
        legal_max_mm:    Upper bound for legal size (default 127.0 mm).
        smooth_frames:   Number of recent frames to average for temporal
                         smoothing (0 = no smoothing).  Useful for live video.
        auto_calibrate:  If ``True``, attempt yellow-object auto-calibration
                         when no calibration has been set.
        show_body_mask:  Show the segmented body region on the annotated frame.
        show_confidence: Show the confidence bar on the annotated frame.
    """

    def __init__(
        self,
        calibration:    Optional[Union[CalibrationData, float]] = None,
        legal_min_mm:   float = LEGAL_MIN_MM,
        legal_max_mm:   float = LEGAL_MAX_MM,
        smooth_frames:  int   = 3,
        auto_calibrate: bool  = True,
        show_body_mask: bool  = False,
        show_confidence:bool  = True,
    ):
        # Components
        self._segmenter  = LobsterBodySegmenter()
        self._eye_det    = EyeSocketDetector()
        self._cap_det    = CarapaceEndDetector()
        self._visualizer = Visualizer(
            show_body_mask=show_body_mask,
            show_confidence=show_confidence,
        )

        # Calibration
        if isinstance(calibration, (int, float)):
            self._calibration: Optional[CalibrationData] = CalibrationData(
                mm_per_pixel=float(calibration), method="direct"
            )
        else:
            self._calibration = calibration

        self.legal_min_mm   = legal_min_mm
        self.legal_max_mm   = legal_max_mm
        self.auto_calibrate = auto_calibrate

        # Temporal smoothing buffer
        self._smooth_n   = max(0, smooth_frames)
        self._mm_history: deque[float] = deque(maxlen=max(1, smooth_frames))

    # ── Calibration management ────────────────────────────────────────────────

    @property
    def calibration(self) -> Optional[CalibrationData]:
        return self._calibration

    @calibration.setter
    def calibration(self, value: Union[CalibrationData, float, None]) -> None:
        if isinstance(value, (int, float)):
            self._calibration = CalibrationData(mm_per_pixel=float(value), method="direct")
        else:
            self._calibration = value
        self._mm_history.clear()

    def set_calibration_from_mm_per_pixel(self, mm_per_pixel: float) -> None:
        """Convenience setter for a plain mm/pixel factor."""
        self.calibration = mm_per_pixel

    def try_auto_calibrate(self, frame: np.ndarray) -> bool:
        """
        Attempt auto-calibration from a yellow reference object in *frame*.

        Returns ``True`` if calibration was successful and the engine is now
        calibrated.
        """
        calib = Calibrator.from_yellow_object(frame)
        if calib is not None:
            self._calibration = calib
            self._mm_history.clear()
            return True
        return False

    def load_calibration(self, path: str) -> bool:
        """Load calibration from a JSON file.  Returns True on success."""
        calib = Calibrator.load(path)
        if calib:
            self._calibration = calib
            self._mm_history.clear()
            return True
        return False

    def save_calibration(self, path: str) -> bool:
        """Save current calibration to a JSON file.  Returns True on success."""
        if self._calibration is None:
            return False
        Calibrator.save(self._calibration, path)
        return True

    # ── Core single-frame measurement ─────────────────────────────────────────

    def measure(self, frame: np.ndarray) -> MeasurementResult:
        """
        Run the full measurement pipeline on a single BGR *frame*.

        Returns a :class:`MeasurementResult` containing:
        * ``keypoints``        – detected eye-socket and carapace-end points
        * ``mm_length``        – carapace length in mm (or ``None``)
        * ``size_class``       – SMALL / KEEP / OVERSIZE / UNKNOWN
        * ``annotated_frame``  – BGR image with all annotations drawn
        """
        t_start = time.perf_counter()

        # ── Step 0: auto-calibrate if needed ─────────────────────────────────
        if self._calibration is None and self.auto_calibrate:
            self.try_auto_calibrate(frame)

        # ── Step 1: Lobster body segmentation ─────────────────────────────────
        body = self._segmenter.segment(frame)

        # ── Step 2: Detect Anchor A – Eye Socket ──────────────────────────────
        eye_socket = self._eye_det.detect(frame, body if body.detected else None)

        # ── Step 3: Detect Anchor B – Carapace End ────────────────────────────
        carapace_end = self._cap_det.detect(
            frame,
            body       = body if body.detected else None,
            eye_socket = eye_socket,
        )

        keypoints = LobsterKeypoints(
            eye_socket=eye_socket,
            carapace_end=carapace_end,
        )

        # ── Step 4: Calculate pixel distance → physical mm ────────────────────
        mm_length = None
        if keypoints.both_detected and self._calibration is not None:
            raw_mm = self._calibration.pixels_to_mm(keypoints.pixel_distance)
            self._mm_history.append(raw_mm)
            # Temporal median to reduce jitter
            mm_length = float(np.median(list(self._mm_history)))

        # ── Step 5: Classify ──────────────────────────────────────────────────
        size_class = self._classify(mm_length)

        # ── Step 6: Assemble result & annotate frame ──────────────────────────
        result = MeasurementResult(
            keypoints      = keypoints,
            size_class     = size_class,
            mm_length      = mm_length,
            calibration    = self._calibration,
            body           = body,
            processing_ms  = (time.perf_counter() - t_start) * 1000,
        )
        result.annotated_frame = self._visualizer.draw(frame, result)
        return result

    # ── Real-time video loop ──────────────────────────────────────────────────

    def measure_video(
        self,
        source: Union[int, str] = 0,
        display: bool = True,
        window_name: str = "Lobster Measurement",
        quit_key: str = "q",
    ) -> Generator[MeasurementResult, None, None]:
        """
        Process frames from a video source (webcam index or file path).

        Yields :class:`MeasurementResult` for every frame.  The caller can
        break the loop by returning from a ``for`` loop or calling ``close()``
        on the generator.

        Example::

            for result in engine.measure_video(0):
                print(result.mm_length)
                if some_condition:
                    break

        Args:
            source:      Camera index (int) or path to a video file.
            display:     If ``True``, show annotated frames in an OpenCV window.
            window_name: Window title when *display* is ``True``.
            quit_key:    Key character to press to stop the loop (default ``q``).
        """
        cap = cv2.VideoCapture(source)
        if not cap.isOpened():
            raise RuntimeError(f"Cannot open video source: {source!r}")

        try:
            while True:
                ret, frame = cap.read()
                if not ret:
                    break

                result = self.measure(frame)
                yield result

                if display:
                    cv2.imshow(window_name, result.annotated_frame)
                    key = cv2.waitKey(1) & 0xFF
                    if key == ord(quit_key):
                        break
        finally:
            cap.release()
            if display:
                cv2.destroyAllWindows()

    # ── Classification helper ─────────────────────────────────────────────────

    def _classify(self, mm_length: Optional[float]) -> SizeClass:
        if mm_length is None:
            return SizeClass.UNKNOWN
        if mm_length < self.legal_min_mm:
            return SizeClass.SMALL
        if mm_length > self.legal_max_mm:
            return SizeClass.OVERSIZE
        return SizeClass.KEEP

    # ── Convenience class-method constructors ─────────────────────────────────

    @classmethod
    def from_calibration_file(cls, path: str, **kwargs) -> "MeasurementEngine":
        """Create an engine pre-loaded with calibration from a JSON file."""
        engine = cls(**kwargs)
        engine.load_calibration(path)
        return engine

    @classmethod
    def from_aruco_frame(
        cls,
        frame: np.ndarray,
        marker_size_mm: float,
        **kwargs,
    ) -> "MeasurementEngine":
        """Create an engine calibrated from an ArUco marker visible in *frame*."""
        calib = Calibrator.from_aruco(frame, marker_size_mm)
        return cls(calibration=calib, **kwargs)
