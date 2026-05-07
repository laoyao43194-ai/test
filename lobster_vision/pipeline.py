"""
Module 2 — § 2.4: Multi-Frame Sampling Pipeline.

Hardware optimisation specification:
  • Frame rate lock : 60 FPS sampling
  • Buffer size     : collect 10 consecutive frames
  • Selection rule  : take the top-3 frames whose overall_confidence > 0.9
  • Aggregation     : average the carapace length across the selected frames

If fewer than 3 frames exceed the confidence threshold the pipeline falls
back to the best-available frames rather than failing, but marks the result
as ``low_confidence=True`` so the UI can show a calibration warning.

The pipeline also handles the gyroscope tilt check (§ 2.1 Reference Surface):
  - Accepted tilt angle: ≤ 15 degrees from horizontal
  - If tilt > 15° the frame is discarded and a warning is flagged

Typical usage (server-side batch)::

    pipeline = MultiFramePipeline()
    for frame_bgr, tilt_deg in incoming_frames:
        result = pipeline.push(frame_bgr, tilt_deg)
        if result is not None:
            # result is ready — 10 frames accumulated
            print(result.averaged_length_mm, result.grade_result)

Or all-at-once::

    result = pipeline.process_batch(frames_list, tilt_angles)
"""

from __future__ import annotations

import statistics
from dataclasses import dataclass, field
from typing import List, Optional, Tuple

import numpy as np

from .compliance import ComplianceResult, ComplianceStatus, evaluate_detection
from .detector import DetectionResult, LobsterDetector
from .grading import GradeResult, evaluate_lobster_grade
from .measurement import MeasurementEngine, ScaleCalibration
from .preprocessor import ImagePreprocessor, PreprocessConfig


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

FRAME_BUFFER_SIZE: int = 10          # frames to accumulate before averaging
MIN_CONFIDENCE_THRESHOLD: float = 0.9  # minimum overall confidence for top frames
TOP_K_FRAMES: int = 3                # number of top frames to average
MAX_TILT_DEG: float = 15.0           # gyroscope tilt limit (degrees)


# ---------------------------------------------------------------------------
# Per-frame result
# ---------------------------------------------------------------------------

@dataclass
class FrameScanResult:
    """Scan result for a single camera frame."""

    frame_index: int
    length_mm: float
    overall_confidence: float
    detection: DetectionResult
    compliance: ComplianceResult
    tilt_deg: float
    tilt_ok: bool


# ---------------------------------------------------------------------------
# Averaged pipeline result
# ---------------------------------------------------------------------------

@dataclass
class PipelineResult:
    """
    Aggregated result after processing a full frame buffer.

    Attributes
    ----------
    averaged_length_mm : float
        Mean carapace length across the selected high-confidence frames.
    grade_result : GradeResult
        Regulatory grade derived from the averaged measurement.
    compliance_result : ComplianceResult
        Legacy compliance object (kept for backward compatibility with the
        existing Flask API layer).
    frames_used : int
        Number of frames that contributed to the average (≤ TOP_K_FRAMES).
    low_confidence : bool
        True when fewer than TOP_K_FRAMES met the confidence threshold.
    tilt_warning : bool
        True when at least one frame was rejected due to excessive tilt.
    frame_results : list[FrameScanResult]
        Individual scan results for all frames in the buffer.
    """

    averaged_length_mm: float
    grade_result: GradeResult
    compliance_result: ComplianceResult
    frames_used: int
    low_confidence: bool
    tilt_warning: bool
    frame_results: List[FrameScanResult] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Main pipeline
# ---------------------------------------------------------------------------

class MultiFramePipeline:
    """
    Accumulates camera frames and returns an averaged compliance result.

    The pipeline:
      1. Pre-processes each frame (S1 CLAHE pipeline)
      2. Runs the anatomical landmark detector (S3)
      3. Converts pixel distance → mm (S4)
      4. Buffers results until FRAME_BUFFER_SIZE frames are collected
      5. Selects top-K by confidence and averages the length
      6. Returns a PipelineResult with grade, haptic cues, and bilingual msgs

    Thread safety: this class is NOT thread-safe.  Each concurrent camera
    stream should have its own MultiFramePipeline instance.
    """

    def __init__(
        self,
        calibration: Optional[ScaleCalibration] = None,
        preprocess_config: Optional[PreprocessConfig] = None,
        buffer_size: int = FRAME_BUFFER_SIZE,
        top_k: int = TOP_K_FRAMES,
        confidence_threshold: float = MIN_CONFIDENCE_THRESHOLD,
        max_tilt_deg: float = MAX_TILT_DEG,
    ) -> None:
        self._calibration = calibration or ScaleCalibration.default()
        self._preprocessor = ImagePreprocessor(preprocess_config)
        self._detector = LobsterDetector()
        self._engine = MeasurementEngine(self._calibration)
        self._buffer_size = buffer_size
        self._top_k = top_k
        self._confidence_threshold = confidence_threshold
        self._max_tilt_deg = max_tilt_deg
        self._buffer: List[FrameScanResult] = []
        self._frame_counter: int = 0

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def push(
        self,
        frame_bgr: np.ndarray,
        tilt_deg: float = 0.0,
    ) -> Optional[PipelineResult]:
        """
        Push a single camera frame into the buffer.

        Returns a PipelineResult once FRAME_BUFFER_SIZE frames have been
        accumulated, then resets the buffer.  Returns None otherwise.

        Parameters
        ----------
        frame_bgr : np.ndarray
            Raw BGR camera frame.
        tilt_deg : float
            Absolute tilt of the phone from horizontal (degrees), obtained
            from the device gyroscope.  Frames where tilt > max_tilt_deg are
            still scanned but flagged so the UI can show the warning.
        """
        scan = self._scan_frame(frame_bgr, tilt_deg)
        self._buffer.append(scan)

        if len(self._buffer) >= self._buffer_size:
            result = self._aggregate()
            self._buffer.clear()
            return result

        return None

    def process_batch(
        self,
        frames: List[np.ndarray],
        tilt_angles: Optional[List[float]] = None,
    ) -> PipelineResult:
        """
        Process a pre-collected list of frames all at once.

        Useful for server-side batch processing or unit testing.
        """
        if tilt_angles is None:
            tilt_angles = [0.0] * len(frames)

        scans: List[FrameScanResult] = []
        for idx, (frame, tilt) in enumerate(zip(frames, tilt_angles)):
            scan = self._scan_frame(frame, tilt, index_override=idx)
            scans.append(scan)

        return self._aggregate(override_buffer=scans)

    def reset(self) -> None:
        """Clear the internal frame buffer."""
        self._buffer.clear()
        self._frame_counter = 0

    # ------------------------------------------------------------------
    # Internal helpers
    # ------------------------------------------------------------------

    def _scan_frame(
        self,
        frame_bgr: np.ndarray,
        tilt_deg: float,
        index_override: Optional[int] = None,
    ) -> FrameScanResult:
        """Pre-process and scan a single frame, return FrameScanResult."""
        idx = index_override if index_override is not None else self._frame_counter
        self._frame_counter += 1

        tilt_ok = abs(tilt_deg) <= self._max_tilt_deg

        # S1: pre-process
        processed = self._preprocessor.process(frame_bgr)

        # S2–S3: detect landmarks
        detection = self._detector.detect(processed)

        # S4: measure
        if detection.eye_socket and detection.carapace_end:
            length_mm = self._engine.measure(
                detection.eye_socket,
                detection.carapace_end,
                detection.orientation_deg,
            )
        else:
            length_mm = 0.0

        # Overall confidence
        eye_c = detection.eye_socket_conf
        car_c = detection.carapace_end_conf
        overall_conf = (eye_c + car_c) / 2.0

        compliance = evaluate_detection(detection, length_mm)

        return FrameScanResult(
            frame_index=idx,
            length_mm=length_mm,
            overall_confidence=overall_conf,
            detection=detection,
            compliance=compliance,
            tilt_deg=tilt_deg,
            tilt_ok=tilt_ok,
        )

    def _aggregate(
        self,
        override_buffer: Optional[List[FrameScanResult]] = None,
    ) -> PipelineResult:
        """
        Select top-K confident frames and compute the averaged result.

        Selection strategy:
          1. Filter to frames that pass tilt check (if any pass)
          2. Sort by overall_confidence descending
          3. Take frames with confidence ≥ threshold; fall back to top-K if needed
          4. Average the carapace lengths of the selected frames
          5. For compliance flags (eggs / v-notch) use OR across selected frames
             so that any positive detection is surfaced
        """
        buf = override_buffer if override_buffer is not None else self._buffer

        tilt_warning = any(not f.tilt_ok for f in buf)

        # Prefer frames that passed the tilt check
        tilt_ok_frames = [f for f in buf if f.tilt_ok]
        candidate_pool = tilt_ok_frames if tilt_ok_frames else buf

        # Sort by confidence descending
        sorted_frames = sorted(
            candidate_pool, key=lambda f: f.overall_confidence, reverse=True
        )

        # Frames meeting the confidence threshold
        high_conf = [f for f in sorted_frames if f.overall_confidence >= self._confidence_threshold]

        if len(high_conf) >= self._top_k:
            selected = high_conf[: self._top_k]
            low_confidence = False
        elif high_conf:
            selected = high_conf  # use whatever met the threshold
            low_confidence = True
        else:
            selected = sorted_frames[: self._top_k] if sorted_frames else buf[: self._top_k]
            low_confidence = True

        # Aggregate length
        valid_lengths = [f.length_mm for f in selected if f.length_mm > 0]
        if valid_lengths:
            averaged_length = statistics.mean(valid_lengths)
        else:
            averaged_length = 0.0

        # Aggregate flags: any detection in any selected frame triggers alert
        any_eggs = any(f.detection.has_eggs for f in selected)
        any_v_notch = any(f.detection.has_v_notch for f in selected)

        # Grade using the averaged length and OR'd flags
        grade = evaluate_lobster_grade(
            averaged_length,
            {"has_eggs": any_eggs, "has_v_notch": any_v_notch},
        )

        # Build compliance result from the best single frame for full detail
        best_frame = selected[0] if selected else buf[0]
        best_detection = best_frame.detection
        best_detection.has_eggs = any_eggs
        best_detection.has_v_notch = any_v_notch
        compliance = evaluate_detection(best_detection, averaged_length)

        return PipelineResult(
            averaged_length_mm=averaged_length,
            grade_result=grade,
            compliance_result=compliance,
            frames_used=len(selected),
            low_confidence=low_confidence,
            tilt_warning=tilt_warning,
            frame_results=list(buf),
        )
