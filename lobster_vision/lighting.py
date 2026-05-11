"""
Lighting compensation for on-deck lobster measurement.

Handles two problem scenarios:
  - Pre-dawn / night hauls: very low ambient light
  - Midday sun on wet deck: blown highlights and harsh reflections
"""

from __future__ import annotations

import enum
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

import numpy as np

if TYPE_CHECKING:
    import numpy.typing as npt

# Empirically-tuned thresholds (mean pixel luminance on [0,255] scale).
_DARK_THRESHOLD = 60      # below → request torch
_BRIGHT_THRESHOLD = 200   # above → apply glare suppression


class LightLevel(enum.Enum):
    DARK = "dark"
    NORMAL = "normal"
    BRIGHT = "bright"


@dataclass
class LightingStatus:
    level: LightLevel
    mean_luminance: float
    torch_required: bool
    frame_enhanced: "npt.NDArray[np.uint8]" = field(repr=False)


def measure_luminance(frame: "npt.NDArray[np.uint8]") -> float:
    """
    Return the mean luminance of a BGR or grayscale frame.

    Uses the ITU-R BT.601 luma weights for perceptual accuracy.
    """
    if frame.ndim == 2:
        return float(frame.mean())
    # BGR → luma: 0.114*B + 0.587*G + 0.299*R
    b, g, r = frame[:, :, 0], frame[:, :, 1], frame[:, :, 2]
    luma = 0.114 * b.astype(np.float32) + 0.587 * g.astype(np.float32) + 0.299 * r.astype(np.float32)
    return float(luma.mean())


def _clahe_enhance(frame: "npt.NDArray[np.uint8]") -> "npt.NDArray[np.uint8]":
    """
    Contrast-Limited Adaptive Histogram Equalization (CLAHE) for dark frames.
    Works in LAB color space to avoid hue shifts.
    """
    try:
        import cv2  # type: ignore
        lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
        l_ch = clahe.apply(l_ch)
        lab = cv2.merge([l_ch, a_ch, b_ch])
        return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
    except ImportError:
        # Fallback: simple gamma boost (γ = 0.5 brightens dark regions)
        gamma = 0.5
        table = np.array(
            [(i / 255.0) ** gamma * 255 for i in range(256)],
            dtype=np.uint8,
        )
        return table[frame]


def _suppress_glare(frame: "npt.NDArray[np.uint8]") -> "npt.NDArray[np.uint8]":
    """
    Reduce specular highlights from wet deck surfaces.

    Strategy: clip the top 2 % of luminance values and rescale, then
    apply a mild bilateral filter to smooth out blown pixels while
    preserving the lobster-shell edges.
    """
    try:
        import cv2  # type: ignore
        # Soft highlight clipping via CLAHE with low clip limit
        lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=1.5, tileGridSize=(8, 8))
        l_ch = clahe.apply(l_ch)
        lab = cv2.merge([l_ch, a_ch, b_ch])
        frame = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
        # Edge-preserving smoothing: d=9 is fine for ~1080p frames
        return cv2.bilateralFilter(frame, d=9, sigmaColor=75, sigmaSpace=75)
    except ImportError:
        # Fallback: simple percentile clipping
        p98 = np.percentile(frame, 98)
        clipped = np.clip(frame, 0, p98)
        return (clipped / p98 * 255).astype(np.uint8)


class LightingCompensator:
    """
    Stateless compensator that analyses each frame and returns an
    enhanced copy together with a signal for the mobile layer to
    activate / deactivate the device torch.
    """

    def __init__(
        self,
        dark_threshold: float = _DARK_THRESHOLD,
        bright_threshold: float = _BRIGHT_THRESHOLD,
    ) -> None:
        self.dark_threshold = dark_threshold
        self.bright_threshold = bright_threshold

    def process(self, frame: "npt.NDArray[np.uint8]") -> LightingStatus:
        """
        Analyse *frame* and return an enhanced copy with metadata.

        The caller is responsible for acting on ``torch_required``:
        on Android, use ``CameraManager.setTorchMode``; on iOS, use
        ``AVCaptureDevice.torchMode = .on``.
        """
        luma = measure_luminance(frame)

        if luma < self.dark_threshold:
            level = LightLevel.DARK
            enhanced = _clahe_enhance(frame)
            torch_required = True
        elif luma > self.bright_threshold:
            level = LightLevel.BRIGHT
            enhanced = _suppress_glare(frame)
            torch_required = False
        else:
            level = LightLevel.NORMAL
            enhanced = frame.copy()
            torch_required = False

        return LightingStatus(
            level=level,
            mean_luminance=luma,
            torch_required=torch_required,
            frame_enhanced=enhanced,
        )
