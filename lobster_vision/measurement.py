"""
Measurement engine: pixel-space distance → real-world mm.

Scale calibration options
--------------------------
1. **Reference object** (preferred for field use): a known-size marker
   (e.g. a 100 mm calibration card) is placed in the frame alongside the
   lobster.  Call `ScaleCalibration.from_reference_pixels(px, mm)`.

2. **Fixed camera rig**: camera height and focal length are fixed, so the
   px-per-mm ratio is constant for all images.
   Call `ScaleCalibration(px_per_mm=<value>)`.

3. **Default / uncalibrated**: a nominal 2.5 px/mm is assumed (suitable for
   a typical macro-mode smartphone held ~30 cm from the subject).  Results
   should be treated as estimates; the UI will show a calibration warning.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional, Tuple

import numpy as np


Point = Tuple[int, int]

# Default scale – reasonable starting estimate for phone-at-arm's-length shots
_DEFAULT_PX_PER_MM = 2.5

# Measurement standard: Maine / Massachusetts lobster rule
# Legal minimum carapace length (eye socket to carapace end)
LEGAL_MIN_MM = 82.5
LEGAL_MAX_MM = 127.0


@dataclass
class ScaleCalibration:
    """Encapsulates the px-per-mm scale factor and calibration metadata."""

    px_per_mm: float = _DEFAULT_PX_PER_MM
    calibrated: bool = False
    reference_px: Optional[float] = None   # measured reference span in pixels
    reference_mm: Optional[float] = None   # known real-world size of reference

    # ------------------------------------------------------------------ #
    # Factory helpers
    # ------------------------------------------------------------------ #

    @classmethod
    def from_reference_pixels(
        cls,
        reference_px: float,
        reference_mm: float,
    ) -> "ScaleCalibration":
        """
        Create a calibration from a measured reference object.

        Parameters
        ----------
        reference_px : float
            Pixel length of the reference object in the image.
        reference_mm : float
            Known real-world length of the reference object in mm.
        """
        if reference_px <= 0 or reference_mm <= 0:
            raise ValueError("reference_px and reference_mm must be positive")
        px_per_mm = reference_px / reference_mm
        return cls(
            px_per_mm=px_per_mm,
            calibrated=True,
            reference_px=reference_px,
            reference_mm=reference_mm,
        )

    @classmethod
    def default(cls) -> "ScaleCalibration":
        """Return uncalibrated default scale."""
        return cls(px_per_mm=_DEFAULT_PX_PER_MM, calibrated=False)

    # ------------------------------------------------------------------ #
    # Conversion helpers
    # ------------------------------------------------------------------ #

    def px_to_mm(self, pixels: float) -> float:
        """Convert a pixel distance to millimetres."""
        return pixels / self.px_per_mm

    def mm_to_px(self, mm: float) -> float:
        """Convert millimetres to pixel distance."""
        return mm * self.px_per_mm


class MeasurementEngine:
    """
    Computes carapace length from detected anatomical landmarks.

    The standard measurement for American lobsters (*Homarus americanus*)
    runs from the rear of the eye socket (眼窝後緣) to the posterior edge of
    the carapace (甲壳末端), along the dorsal midline.

    For images where the lobster is not perfectly horizontal, the engine
    corrects for the observed orientation angle to give the projected
    dorsal-midline length.
    """

    def __init__(self, calibration: Optional[ScaleCalibration] = None) -> None:
        self.calibration = calibration or ScaleCalibration.default()

    # ------------------------------------------------------------------ #
    # Primary measurement
    # ------------------------------------------------------------------ #

    def measure(
        self,
        eye_socket: Point,
        carapace_end: Point,
        orientation_deg: float = 0.0,
    ) -> float:
        """
        Return carapace length in mm.

        Parameters
        ----------
        eye_socket : (x, y)
            Pixel coordinate of the eye socket landmark.
        carapace_end : (x, y)
            Pixel coordinate of the carapace posterior edge.
        orientation_deg : float
            Major-axis tilt of the lobster from horizontal (degrees).
            Used to project the pixel distance onto the true body axis.

        Returns
        -------
        float
            Carapace length in mm.  Returns 0.0 if either landmark is None.
        """
        if eye_socket is None or carapace_end is None:
            return 0.0

        dx = carapace_end[0] - eye_socket[0]
        dy = carapace_end[1] - eye_socket[1]
        pixel_dist = math.hypot(dx, dy)

        # Project onto the body major axis to remove perspective tilt error
        if abs(orientation_deg) > 1.0:
            rad = math.radians(orientation_deg)
            # Component along the major axis direction
            pixel_dist = abs(dx * math.cos(rad) + dy * math.sin(rad))

        return self.calibration.px_to_mm(pixel_dist)

    # ------------------------------------------------------------------ #
    # Midline path measurement (more accurate for curved bodies)
    # ------------------------------------------------------------------ #

    def measure_along_mask(
        self,
        mask: np.ndarray,
        eye_socket: Point,
        carapace_end: Point,
    ) -> float:
        """
        Compute dorsal midline length by tracing the skeleton of the body mask.

        More accurate than straight-line distance for specimens that are
        slightly curled.  Falls back to straight-line measurement if the
        skeleton path cannot be traced.

        Returns length in mm.
        """
        if mask is None or eye_socket is None or carapace_end is None:
            return self.measure(eye_socket, carapace_end)

        try:
            from scipy.ndimage import distance_transform_edt
            from skimage.morphology import skeletonize

            binary = (mask > 0).astype(np.uint8)
            skeleton = skeletonize(binary).astype(np.uint8)

            # Simple path length heuristic: sum of skeleton pixels between
            # the x-range of the two landmarks
            x_min = min(eye_socket[0], carapace_end[0])
            x_max = max(eye_socket[0], carapace_end[0])
            strip = skeleton[:, x_min:x_max]
            path_px = float(np.sum(strip))

            if path_px > 0:
                return self.calibration.px_to_mm(path_px)
        except ImportError:
            pass  # scikit-image not available; fall back

        return self.measure(eye_socket, carapace_end)
