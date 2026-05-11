"""
Core measurement pipeline with anti-interference hardening.

Design goals for on-deck fishing conditions
-------------------------------------------
* Wet, reflective surfaces → lighting compensation before detection.
* Struggling / moving lobster → anchor positions averaged over N frames.
* Outlier rejection → IQR filter before taking the median length.
* Single-function entry point (``robust_measurement``) that matches
  the pseudocode specification in the feature requirement.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from statistics import median
from typing import Iterator, List, Optional, Tuple

import numpy as np

from .anchor import AnchorCandidate, DynamicAnchorDetector
from .lighting import LightingCompensator, LightingStatus
from .shell_analysis import ShellAnalysisResult, ShellType, analyze_shell_texture

logger = logging.getLogger(__name__)

# Number of frames to accumulate for a stable measurement.
MEASUREMENT_FRAMES: int = 5

# Pixel → millimetre scale factor placeholder.
# In production this is derived from the reference card detected in-frame.
DEFAULT_PX_PER_MM: float = 1.0


@dataclass
class MeasurementResult:
    """Full output returned to the mobile layer after a measurement cycle."""

    length_mm: float
    """Final carapace / total body length in millimetres."""

    is_soft_shell: bool
    """True when carapace colour histogram indicates a recently-moulted lobster."""

    shell_analysis: ShellAnalysisResult
    """Detailed soft-shell classification output."""

    lighting: LightingStatus
    """Lighting metadata from the last processed frame."""

    torch_required: bool
    """Signal to the mobile layer: activate the device torch for the next cycle."""

    frame_count: int
    """Number of frames actually used in the final median calculation."""

    raw_measurements_mm: List[float]
    """Per-frame length estimates before outlier rejection."""


# ---------------------------------------------------------------------------
# Low-level per-frame detection
# ---------------------------------------------------------------------------

def detect_and_calculate(
    frame: "np.ndarray",
    px_per_mm: float = DEFAULT_PX_PER_MM,
    anchor_detector: Optional[DynamicAnchorDetector] = None,
) -> Optional[float]:
    """
    Run the lobster detector on a single pre-processed frame and return
    the estimated body length in millimetres.

    Returns *None* if no lobster is detected with sufficient confidence.

    Parameters
    ----------
    frame:
        BGR image, already lighting-compensated.
    px_per_mm:
        Calibration factor derived from the reference card in the scene.
    anchor_detector:
        Optional shared anchor tracker; when provided the function feeds
        detected keypoints into it so they contribute to the temporal
        average.
    """
    head, tail = _detect_keypoints(frame)
    if head is None or tail is None:
        return None

    if anchor_detector is not None:
        anchor_detector.update(
            AnchorCandidate(point=head, confidence=0.9),
            AnchorCandidate(point=tail, confidence=0.9),
        )
        stable = anchor_detector.get_stable_anchors()
        if stable is not None:
            head, tail = stable

    dist_px = float(np.linalg.norm(np.array(head) - np.array(tail)))
    return dist_px / px_per_mm


# ---------------------------------------------------------------------------
# Multi-frame robust measurement  (primary public entry point)
# ---------------------------------------------------------------------------

def robust_measurement(
    video_stream: "VideoStreamProtocol",
    n_frames: int = MEASUREMENT_FRAMES,
    px_per_mm: float = DEFAULT_PX_PER_MM,
) -> MeasurementResult:
    """
    Capture *n_frames* from *video_stream*, reject outliers, and return
    the median body length together with shell-type classification.

    This function is the single entry point consumed by the mobile layer.
    The caller is responsible for:
      * Calling ``video_stream.read()`` in a loop (handled here).
      * Acting on ``result.torch_required`` to toggle the device torch.
      * Triggering haptic feedback when this function returns successfully.

    Parameters
    ----------
    video_stream:
        An object with a ``read()`` method that yields BGR ``np.ndarray``
        frames (OpenCV VideoCapture-compatible interface).
    n_frames:
        Number of frames to sample. Default 5 gives a good balance of
        speed (< 500 ms at 30 fps) and temporal stability.
    px_per_mm:
        Pixels-per-millimetre calibration factor.

    Returns
    -------
    MeasurementResult
        Always returned even if some frames failed; ``frame_count`` tells
        the caller how many frames contributed to the median.

    Raises
    ------
    RuntimeError
        When zero frames could be successfully measured (total failure).
    """
    compensator = LightingCompensator()
    anchor_detector = DynamicAnchorDetector(window_size=n_frames)

    measurements: List[float] = []
    last_lighting: Optional[LightingStatus] = None
    last_frame: Optional["np.ndarray"] = None

    for frame_idx, raw_frame in enumerate(_iter_frames(video_stream, n_frames)):
        if raw_frame is None:
            logger.warning("Frame %d: read returned None, skipping.", frame_idx)
            continue

        # --- lighting compensation -------------------------------------------
        lighting_status = compensator.process(raw_frame)
        enhanced = lighting_status.frame_enhanced
        last_lighting = lighting_status
        last_frame = enhanced

        # --- single-frame measurement ----------------------------------------
        length = detect_and_calculate(enhanced, px_per_mm, anchor_detector)
        if length is not None:
            measurements.append(length)
            logger.debug(
                "Frame %d: %.1f mm  (luma=%.0f, torch=%s)",
                frame_idx,
                length,
                lighting_status.mean_luminance,
                lighting_status.torch_required,
            )
        else:
            logger.debug("Frame %d: no lobster detected.", frame_idx)

    if not measurements:
        raise RuntimeError(
            "robust_measurement: could not detect a lobster in any of the "
            f"{n_frames} sampled frames. Check lighting and framing."
        )

    # --- outlier rejection (IQR method) -------------------------------------
    clean_measurements = _reject_outliers(measurements)
    final_length = median(clean_measurements)

    # --- soft-shell classification ------------------------------------------
    shell_result = analyze_shell_texture(last_frame) if last_frame is not None else _unknown_shell()

    return MeasurementResult(
        length_mm=final_length,
        is_soft_shell=(shell_result.shell_type == ShellType.SOFT),
        shell_analysis=shell_result,
        lighting=last_lighting,
        torch_required=last_lighting.torch_required if last_lighting else False,
        frame_count=len(clean_measurements),
        raw_measurements_mm=measurements,
    )


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _iter_frames(
    video_stream: "VideoStreamProtocol",
    n: int,
) -> Iterator[Optional["np.ndarray"]]:
    """Yield up to *n* frames from *video_stream*."""
    count = 0
    while count < n:
        ok, frame = video_stream.read()
        yield frame if ok else None
        count += 1


def _reject_outliers(values: List[float]) -> List[float]:
    """
    Remove values that fall outside 1.5 × IQR of the distribution.
    Falls back to the original list if fewer than 3 values are present.
    """
    if len(values) < 3:
        return values

    arr = np.array(values)
    q1, q3 = float(np.percentile(arr, 25)), float(np.percentile(arr, 75))
    iqr = q3 - q1

    # If IQR is 0 all values are identical – no outliers to remove.
    if iqr == 0:
        return values

    lower, upper = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    clean = [v for v in values if lower <= v <= upper]
    return clean if clean else values


def _detect_keypoints(
    frame: "np.ndarray",
) -> Tuple[Optional[Tuple[float, float]], Optional[Tuple[float, float]]]:
    """
    Locate the head and tail tip of the lobster in *frame*.

    Production implementation: replace this stub with your ML model
    inference call (e.g. YOLOv8 pose estimation or a custom landmark
    detector).  The stub returns a fixed pair derived from contour
    analysis of a thresholded frame so the rest of the pipeline is
    exercisable without the full model.
    """
    try:
        import cv2  # type: ignore
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        contours, _ = cv2.findContours(
            thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        if not contours:
            return None, None
        largest = max(contours, key=cv2.contourArea)
        if cv2.contourArea(largest) < 500:  # too small, probably noise
            return None, None
        pts = largest[:, 0, :]
        # Use the two most-extreme points along the major axis as head/tail
        rect = cv2.minAreaRect(largest)
        box = cv2.boxPoints(rect).astype(np.float64)
        # The two pairs of corners that are furthest apart give the long axis
        d01 = float(np.linalg.norm(box[0] - box[1]))
        d12 = float(np.linalg.norm(box[1] - box[2]))
        if d01 >= d12:
            mid_a = ((box[0] + box[3]) / 2).tolist()
            mid_b = ((box[1] + box[2]) / 2).tolist()
        else:
            mid_a = ((box[0] + box[1]) / 2).tolist()
            mid_b = ((box[2] + box[3]) / 2).tolist()
        return tuple(mid_a), tuple(mid_b)
    except ImportError:
        # Without OpenCV just return the frame corners as a stub
        h, w = frame.shape[:2]
        return (0.0, h / 2.0), (float(w), h / 2.0)


def _unknown_shell() -> ShellAnalysisResult:
    from .shell_analysis import ShellAnalysisResult, ShellType
    return ShellAnalysisResult(
        shell_type=ShellType.UNKNOWN,
        confidence=0.0,
        median_saturation=0.0,
        bhattacharyya_distance=0.0,
    )


# ---------------------------------------------------------------------------
# Typing stub (runtime duck-typing; no actual import needed)
# ---------------------------------------------------------------------------

class VideoStreamProtocol:  # pragma: no cover
    """
    Minimal interface expected by ``robust_measurement``.

    Compatible with ``cv2.VideoCapture`` and any custom camera wrapper.
    """

    def read(self) -> Tuple[bool, Optional["np.ndarray"]]:
        raise NotImplementedError
