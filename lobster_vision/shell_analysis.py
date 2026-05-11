"""
Soft-shell detection via carapace colour histogram analysis.

Background:
  Hard-shell lobsters have a dark, saturated carapace (deep blue-green
  to brownish-red depending on species). Soft-shell (recently moulted)
  lobsters appear pale, translucent and desaturated—their HSV
  saturation is significantly lower and their value (brightness) higher
  for the same hue band.

Algorithm:
  1. Isolate the dorsal carapace region using the anchor bounding box.
  2. Convert the ROI to HSV.
  3. Build a saturation histogram and compare against the species
     reference distribution stored as ``HARD_SHELL_SAT_PROFILE``.
  4. Classify as soft if the Bhattacharyya distance exceeds the
     empirical threshold, *or* if the median saturation is below
     ``SOFT_SHELL_SAT_THRESHOLD``.
"""

from __future__ import annotations

import enum
from dataclasses import dataclass
from typing import Optional, Tuple

import numpy as np


# ------------------------------------------------------------------
# Tuning parameters (can be overridden per-species)
# ------------------------------------------------------------------

# Saturation [0, 255] below which the carapace is probably soft-shell.
SOFT_SHELL_SAT_THRESHOLD: int = 60

# Saturation [0, 255] above which the carapace is definitely hard-shell,
# regardless of the Bhattacharyya histogram distance.  A highly-saturated
# carapace cannot be a freshly-moulted soft-shell.
HARD_SHELL_SAT_OVERRIDE: int = 100

# Bhattacharyya distance above which the histogram is "too different"
# from a typical hard-shell carapace (only evaluated in the ambiguous
# saturation range [SOFT_SHELL_SAT_THRESHOLD, HARD_SHELL_SAT_OVERRIDE]).
BHATTACHARYYA_SOFT_THRESHOLD: float = 0.45

# Reference saturation histogram for a typical hard-shell carapace.
# 16 bins over [0, 255], pre-normalised to sum=1.
#
# Hard-shell lobsters have a dark, highly-saturated carapace.  In HSV
# (OpenCV scale 0-255) the saturation clusters in the upper half, roughly
# bins 9-13 (saturation ≈ 144-224).  The profile below reflects this:
# low weight for pale/unsaturated bins 0-6, peak around bins 10-12.
HARD_SHELL_SAT_PROFILE = np.array(
    [0.01, 0.01, 0.01, 0.02, 0.03, 0.04, 0.05, 0.07,
     0.09, 0.11, 0.13, 0.14, 0.13, 0.10, 0.05, 0.02],
    dtype=np.float64,
)
HARD_SHELL_SAT_PROFILE /= HARD_SHELL_SAT_PROFILE.sum()  # normalise


class ShellType(enum.Enum):
    HARD = "hard"
    SOFT = "soft"
    UNKNOWN = "unknown"


@dataclass
class ShellAnalysisResult:
    shell_type: ShellType
    confidence: float          # [0.0, 1.0]
    median_saturation: float   # median HSV-S value of the ROI [0, 255]
    bhattacharyya_distance: float


def analyze_shell_texture(
    frame: "np.ndarray",
    carapace_bbox: Optional[Tuple[int, int, int, int]] = None,
) -> ShellAnalysisResult:
    """
    Classify the lobster carapace as hard-shell or soft-shell.

    Parameters
    ----------
    frame:
        BGR image from the camera, ideally lighting-compensated.
    carapace_bbox:
        Optional (x, y, w, h) bounding box of the dorsal carapace.
        When *None*, the central 50 % of the frame is used as a
        rough proxy (sufficient when the lobster fills the frame).

    Returns
    -------
    ShellAnalysisResult
    """
    roi = _extract_roi(frame, carapace_bbox)
    if roi is None or roi.size == 0:
        return ShellAnalysisResult(
            shell_type=ShellType.UNKNOWN,
            confidence=0.0,
            median_saturation=0.0,
            bhattacharyya_distance=0.0,
        )

    hsv_roi = _to_hsv(roi)
    sat_channel = hsv_roi[:, :, 1].ravel()

    median_sat = float(np.median(sat_channel))

    # Build a 16-bin saturation histogram normalised to sum=1
    hist, _ = np.histogram(sat_channel, bins=16, range=(0, 256))
    hist = hist.astype(np.float64)
    total = hist.sum()
    if total > 0:
        hist /= total

    bhat_dist = _bhattacharyya_distance(hist, HARD_SHELL_SAT_PROFILE)

    # Classification logic (three-zone):
    #   1. Definitely soft  – median saturation is very low.
    #   2. Definitely hard  – median saturation is high (overrides histogram).
    #   3. Ambiguous range  – fall back to Bhattacharyya histogram distance.
    if median_sat < SOFT_SHELL_SAT_THRESHOLD:
        is_soft = True
    elif median_sat >= HARD_SHELL_SAT_OVERRIDE:
        is_soft = False
    else:
        is_soft = bhat_dist > BHATTACHARYYA_SOFT_THRESHOLD

    # Confidence: how far from the respective boundary are we?
    if is_soft:
        sat_score = 1.0 - min(median_sat / SOFT_SHELL_SAT_THRESHOLD, 1.0)
        dist_score = min(
            (bhat_dist - BHATTACHARYYA_SOFT_THRESHOLD)
            / (1.0 - BHATTACHARYYA_SOFT_THRESHOLD + 1e-9),
            1.0,
        )
        confidence = float(max(sat_score, dist_score))
        shell_type = ShellType.SOFT
    else:
        sat_score = min(
            (median_sat - SOFT_SHELL_SAT_THRESHOLD)
            / (255.0 - SOFT_SHELL_SAT_THRESHOLD + 1e-9),
            1.0,
        )
        dist_score = 1.0 - min(
            bhat_dist / (BHATTACHARYYA_SOFT_THRESHOLD + 1e-9), 1.0
        )
        confidence = float(max(sat_score, dist_score))
        shell_type = ShellType.HARD

    return ShellAnalysisResult(
        shell_type=shell_type,
        confidence=confidence,
        median_saturation=median_sat,
        bhattacharyya_distance=bhat_dist,
    )


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _extract_roi(
    frame: "np.ndarray",
    bbox: Optional[Tuple[int, int, int, int]],
) -> Optional["np.ndarray"]:
    if frame is None or frame.ndim < 2:
        return None
    h, w = frame.shape[:2]
    if bbox is not None:
        x, y, bw, bh = bbox
        x, y = max(0, x), max(0, y)
        bw = min(bw, w - x)
        bh = min(bh, h - y)
        if bw <= 0 or bh <= 0:
            return None
        return frame[y: y + bh, x: x + bw]
    # Default: central 50 % of the frame
    y0, y1 = h // 4, 3 * h // 4
    x0, x1 = w // 4, 3 * w // 4
    return frame[y0:y1, x0:x1]


def _to_hsv(bgr: "np.ndarray") -> "np.ndarray":
    try:
        import cv2  # type: ignore
        return cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    except ImportError:
        # Pure-numpy approximation (slower but dependency-free)
        rgb = bgr[:, :, ::-1].astype(np.float32) / 255.0
        r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
        cmax = np.maximum(np.maximum(r, g), b)
        cmin = np.minimum(np.minimum(r, g), b)
        delta = cmax - cmin + 1e-9

        h = np.zeros_like(cmax)
        mask_r = (cmax == r)
        mask_g = (cmax == g) & ~mask_r
        mask_b = ~mask_r & ~mask_g
        h[mask_r] = 60 * (((g[mask_r] - b[mask_r]) / delta[mask_r]) % 6)
        h[mask_g] = 60 * ((b[mask_g] - r[mask_g]) / delta[mask_g] + 2)
        h[mask_b] = 60 * ((r[mask_b] - g[mask_b]) / delta[mask_b] + 4)

        s = np.where(cmax > 0, delta / cmax, 0.0)
        v = cmax

        hsv = np.stack(
            [h / 2.0, s * 255.0, v * 255.0], axis=2
        ).astype(np.uint8)
        return hsv


def _bhattacharyya_distance(h1: "np.ndarray", h2: "np.ndarray") -> float:
    """
    Compute the Bhattacharyya distance between two normalised histograms.
    Returns a value in [0, ∞); 0 means identical distributions.
    """
    bc = float(np.sum(np.sqrt(h1 * h2 + 1e-12)))
    bc = min(bc, 1.0)
    return -np.log(bc + 1e-12)
