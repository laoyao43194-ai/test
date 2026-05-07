"""
Module 2 — S1: Image Pre-processing Pipeline.

Implements the first stage of the algorithm pipeline described in the
AI visual-recognition specification:

  S1: Auto contrast adjustment + histogram equalisation
      Purpose: eliminate strong-light reflections (water stains / glare on
               wet deck), suppress deep shadows, and normalise the dynamic
               range so that subsequent segmentation and landmark detectors
               receive consistent input regardless of lighting conditions.

Algorithm choices
-----------------
* **CLAHE** (Contrast Limited Adaptive Histogram Equalization) is applied to
  the L channel of the LAB colour space.  Unlike global histogram equalisation
  it avoids amplifying noise in already-uniform regions and handles the
  typical specular highlights seen on wet lobster shells.
* A mild bilateral filter reduces high-frequency sensor noise while
  preserving the hard edges needed for Canny-based carapace detection.
* Optionally, a white-balance step normalises per-channel means so that
  water colour / yellow-tinted deck lights do not bias the HSV thresholds
  used for body segmentation downstream.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple

import cv2
import numpy as np


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

@dataclass
class PreprocessConfig:
    """Tunable parameters for the preprocessing stage."""

    # CLAHE clip limit — higher values allow stronger local contrast boost
    clahe_clip_limit: float = 2.0
    # CLAHE tile grid size — controls locality of contrast normalisation
    clahe_tile_grid: Tuple[int, int] = (8, 8)

    # Bilateral filter parameters
    apply_bilateral: bool = True
    bilateral_d: int = 9            # diameter of pixel neighbourhood
    bilateral_sigma_color: float = 75.0
    bilateral_sigma_space: float = 75.0

    # White-balance / illuminant normalisation
    apply_white_balance: bool = True

    # Glare suppression: inpaint saturated highlight regions
    apply_glare_suppression: bool = True
    glare_threshold: int = 245      # pixel value above which a pixel is "glare"
    glare_inpaint_radius: int = 3

    @classmethod
    def default(cls) -> "PreprocessConfig":
        return cls()

    @classmethod
    def fast(cls) -> "PreprocessConfig":
        """Lighter preset for low-power devices / real-time use."""
        return cls(
            apply_bilateral=False,
            apply_glare_suppression=False,
        )


# ---------------------------------------------------------------------------
# Main preprocessor
# ---------------------------------------------------------------------------

class ImagePreprocessor:
    """
    Applies the S1 pre-processing pipeline to a raw camera frame.

    Usage::

        preprocessor = ImagePreprocessor()
        clean = preprocessor.process(raw_bgr_frame)
        # Pass `clean` to LobsterDetector.detect()
    """

    def __init__(self, config: PreprocessConfig | None = None) -> None:
        self.cfg = config or PreprocessConfig.default()
        self._clahe = cv2.createCLAHE(
            clipLimit=self.cfg.clahe_clip_limit,
            tileGridSize=self.cfg.clahe_tile_grid,
        )

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def process(self, image_bgr: np.ndarray) -> np.ndarray:
        """
        Run the full S1 pipeline and return a pre-processed BGR image.

        The output image has the same shape and dtype as the input.
        The input is never modified in-place.
        """
        if image_bgr is None or image_bgr.size == 0:
            return image_bgr

        img = image_bgr.copy()

        # Step 1 — suppress specular glare spots
        if self.cfg.apply_glare_suppression:
            img = self._suppress_glare(img)

        # Step 2 — white-balance normalisation
        if self.cfg.apply_white_balance:
            img = self._white_balance(img)

        # Step 3 — CLAHE contrast enhancement (operates in LAB colour space)
        img = self._clahe_enhance(img)

        # Step 4 — bilateral noise reduction
        if self.cfg.apply_bilateral:
            img = cv2.bilateralFilter(
                img,
                self.cfg.bilateral_d,
                self.cfg.bilateral_sigma_color,
                self.cfg.bilateral_sigma_space,
            )

        return img

    # ------------------------------------------------------------------
    # Internal steps
    # ------------------------------------------------------------------

    def _suppress_glare(self, img: np.ndarray) -> np.ndarray:
        """
        Replace saturated highlight pixels with inpainted estimates.

        On a wet fishing deck the lobster surface and water puddles often
        produce bright specular highlights that saturate all three channels.
        Replacing those pixels before CLAHE prevents them from pulling the
        adaptive histogram and masking fine texture.
        """
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        _, glare_mask = cv2.threshold(
            gray, self.cfg.glare_threshold, 255, cv2.THRESH_BINARY
        )
        # Dilate slightly so the edges of the highlight are also replaced
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        glare_mask = cv2.dilate(glare_mask, kernel, iterations=1)

        if cv2.countNonZero(glare_mask) == 0:
            return img

        return cv2.inpaint(img, glare_mask, self.cfg.glare_inpaint_radius,
                           cv2.INPAINT_TELEA)

    @staticmethod
    def _white_balance(img: np.ndarray) -> np.ndarray:
        """
        Simple grey-world white balance.

        Scales each BGR channel so that its mean equals the overall mean
        of all channels.  This mitigates yellow deck lighting, green water
        reflections, or orange sunset tones that would shift the HSV ranges
        used by the body segmentation detector.
        """
        b, g, r = cv2.split(img.astype(np.float32))
        mean_b = np.mean(b)
        mean_g = np.mean(g)
        mean_r = np.mean(r)
        overall = (mean_b + mean_g + mean_r) / 3.0

        if overall < 1.0:
            return img  # avoid division by zero on black images

        scale_b = overall / (mean_b + 1e-6)
        scale_g = overall / (mean_g + 1e-6)
        scale_r = overall / (mean_r + 1e-6)

        balanced = cv2.merge([
            np.clip(b * scale_b, 0, 255).astype(np.uint8),
            np.clip(g * scale_g, 0, 255).astype(np.uint8),
            np.clip(r * scale_r, 0, 255).astype(np.uint8),
        ])
        return balanced

    def _clahe_enhance(self, img: np.ndarray) -> np.ndarray:
        """
        Apply CLAHE to the L (lightness) channel of the LAB colour space.

        Working in LAB keeps chroma (AB channels) unchanged so that the
        colour-based egg and body detectors downstream are not perturbed.
        """
        lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
        l_chan, a_chan, b_chan = cv2.split(lab)
        l_eq = self._clahe.apply(l_chan)
        lab_eq = cv2.merge([l_eq, a_chan, b_chan])
        return cv2.cvtColor(lab_eq, cv2.COLOR_LAB2BGR)
