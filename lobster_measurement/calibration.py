"""
calibration.py
--------------
Converts a pixel distance to a real-world length in millimetres.

Two calibration strategies are supported:

1. **Reference Object** (recommended for mobile use)
   Place a known-size reference card / coin in the frame.  The user taps its
   two edges; we derive pixels-per-mm from that.

2. **Fixed Setup** (lab / conveyor)
   Camera height and lens parameters are fixed; a constant pixels-per-mm
   factor is stored in a YAML config file.

Usage
-----
    cal = Calibration.from_reference(ref_px_width=312, ref_real_mm=85.6)
    length_mm = cal.to_mm(pixel_distance=450)

    cal2 = Calibration.from_config("calibration.yaml")
    length_mm2 = cal2.to_mm(pixel_distance=450)
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional, Tuple

import numpy as np
import yaml  # type: ignore

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Calibration dataclass
# ---------------------------------------------------------------------------


@dataclass
class Calibration:
    """
    Encapsulates the pixel → real-world scale factor.

    Attributes
    ----------
    pixels_per_mm : float
        How many image pixels correspond to 1 mm in the real world.
    method : str
        Human-readable label for the calibration method.
    confidence : float
        0–1 estimate of calibration reliability.
    """

    pixels_per_mm: float
    method: str = "unknown"
    confidence: float = 1.0
    _history: list = field(default_factory=list, repr=False)

    # ------------------------------------------------------------------
    # Factory constructors
    # ------------------------------------------------------------------

    @classmethod
    def from_reference(
        cls,
        ref_px_width: float,
        ref_real_mm: float,
        method: str = "reference_object",
    ) -> "Calibration":
        """
        Derive scale from a reference object of known real-world size.

        Parameters
        ----------
        ref_px_width : float
            Pixel span of the reference object as measured in the frame.
        ref_real_mm : float
            Actual physical width of the reference object in millimetres.
            Common references:
              • Credit card short edge : 53.98 mm
              • Credit card long  edge : 85.60 mm
              • Australian 50c coin    : 31.65 mm
              • US quarter coin        : 24.26 mm
        """
        if ref_real_mm <= 0 or ref_px_width <= 0:
            raise ValueError("Reference dimensions must be positive.")
        ppm = ref_px_width / ref_real_mm
        logger.info(
            "Calibration from reference: %.1f px / %.1f mm = %.3f px/mm",
            ref_px_width,
            ref_real_mm,
            ppm,
        )
        return cls(pixels_per_mm=ppm, method=method)

    @classmethod
    def from_config(cls, path: str | Path) -> "Calibration":
        """
        Load calibration from a YAML or JSON config file.

        Expected YAML structure::

            pixels_per_mm: 4.72
            method: fixed_setup
            confidence: 0.95
        """
        path = Path(path)
        if not path.exists():
            raise FileNotFoundError(f"Calibration config not found: {path}")

        with path.open() as fh:
            if path.suffix in (".yaml", ".yml"):
                data = yaml.safe_load(fh)
            else:
                data = json.load(fh)

        ppm = float(data["pixels_per_mm"])
        method = str(data.get("method", "config_file"))
        confidence = float(data.get("confidence", 1.0))
        return cls(pixels_per_mm=ppm, method=method, confidence=confidence)

    @classmethod
    def from_two_points(
        cls,
        pt1: Tuple[int, int],
        pt2: Tuple[int, int],
        real_mm: float,
        method: str = "two_point_tap",
    ) -> "Calibration":
        """
        Derive scale from two user-tapped pixel coordinates and their known
        real-world separation (useful for in-app manual calibration).
        """
        px_dist = float(np.linalg.norm(np.array(pt2) - np.array(pt1)))
        return cls.from_reference(px_dist, real_mm, method=method)

    # ------------------------------------------------------------------
    # Conversion
    # ------------------------------------------------------------------

    def to_mm(self, pixel_distance: float) -> float:
        """Convert a pixel distance to millimetres."""
        if self.pixels_per_mm <= 0:
            raise ValueError("pixels_per_mm must be positive.")
        return pixel_distance / self.pixels_per_mm

    def to_pixels(self, mm: float) -> float:
        """Convert a real-world length in mm to pixels."""
        return mm * self.pixels_per_mm

    # ------------------------------------------------------------------
    # Running-average update (for live recalibration)
    # ------------------------------------------------------------------

    def update(self, ref_px_width: float, ref_real_mm: float, weight: float = 0.1) -> None:
        """
        Exponential moving average update – allows slow drift correction in a
        live video feed without full re-calibration.

        Parameters
        ----------
        ref_px_width : float
            New reference measurement in pixels.
        ref_real_mm : float
            Known physical size in mm.
        weight : float
            EMA weight for the new measurement (0 < weight < 1).
        """
        new_ppm = ref_px_width / ref_real_mm
        self._history.append(self.pixels_per_mm)
        self.pixels_per_mm = (1 - weight) * self.pixels_per_mm + weight * new_ppm
        logger.debug(
            "Calibration updated: %.3f → %.3f px/mm", self._history[-1], self.pixels_per_mm
        )

    # ------------------------------------------------------------------
    # Serialisation
    # ------------------------------------------------------------------

    def save(self, path: str | Path) -> None:
        """Persist calibration to a YAML file."""
        path = Path(path)
        data = {
            "pixels_per_mm": self.pixels_per_mm,
            "method": self.method,
            "confidence": self.confidence,
        }
        with path.open("w") as fh:
            yaml.dump(data, fh, default_flow_style=False)
        logger.info("Calibration saved to %s", path)

    def __repr__(self) -> str:
        return (
            f"Calibration(pixels_per_mm={self.pixels_per_mm:.3f}, "
            f"method='{self.method}', confidence={self.confidence:.2f})"
        )
