"""
Data models for the lobster measurement pipeline.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional, Tuple

import numpy as np


# ── Size thresholds (mm) ────────────────────────────────────────────────────
LEGAL_MIN_MM: float = 82.5   # Below this → return to sea (undersize)
LEGAL_MAX_MM: float = 127.0  # Above this → return to sea (oversize / berried female)


class SizeClass(Enum):
    """Classification result for a measured lobster."""
    SMALL    = "SMALL"    # < 82.5 mm  – undersize, must return to sea
    KEEP     = "KEEP"     # 82.5–127 mm – legal, may be retained
    OVERSIZE = "OVERSIZE" # > 127 mm   – protected, must return to sea
    UNKNOWN  = "UNKNOWN"  # Detection failed – could not measure


# Frame border colours in BGR
FRAME_COLOR: dict[SizeClass, Tuple[int, int, int]] = {
    SizeClass.SMALL:    (0,   0,   255),  # Red
    SizeClass.KEEP:     (0,   220,  0),   # Green
    SizeClass.OVERSIZE: (0,   215, 255),  # Gold / Yellow
    SizeClass.UNKNOWN:  (160, 160, 160),  # Grey
}

STATUS_TEXT: dict[SizeClass, str] = {
    SizeClass.SMALL:    "UNDERSIZE  –  RETURN TO SEA",
    SizeClass.KEEP:     "LEGAL SIZE  –  KEEP",
    SizeClass.OVERSIZE: "OVERSIZE  –  RETURN TO SEA",
    SizeClass.UNKNOWN:  "MEASURING…",
}


# ── Keypoint ─────────────────────────────────────────────────────────────────

@dataclass
class DetectionPoint:
    """A detected feature point with position and confidence."""
    x: int
    y: int
    confidence: float = 0.0
    radius: int = 0        # radius of the detected circle, if applicable

    @property
    def xy(self) -> Tuple[int, int]:
        return (self.x, self.y)

    def distance_to(self, other: "DetectionPoint") -> float:
        return math.hypot(self.x - other.x, self.y - other.y)

    def __iter__(self):
        """Allow tuple unpacking: x, y = point"""
        return iter((self.x, self.y))


@dataclass
class LobsterKeypoints:
    """Pair of anchor points required for carapace measurement."""
    eye_socket:    Optional[DetectionPoint] = None  # Anchor A – orbital notch
    carapace_end:  Optional[DetectionPoint] = None  # Anchor B – carapace/abdomen junction

    @property
    def both_detected(self) -> bool:
        return self.eye_socket is not None and self.carapace_end is not None

    @property
    def pixel_distance(self) -> Optional[float]:
        if self.both_detected:
            return self.eye_socket.distance_to(self.carapace_end)
        return None

    @property
    def overall_confidence(self) -> float:
        if not self.both_detected:
            return 0.0
        return (self.eye_socket.confidence + self.carapace_end.confidence) / 2.0


# ── Calibration ──────────────────────────────────────────────────────────────

@dataclass
class CalibrationData:
    """Pixel-to-millimetre mapping."""
    mm_per_pixel: float           # conversion factor
    method: str = "manual"        # "manual" | "yellow_object" | "aruco" | "stored"
    reference_mm: float = 0.0     # known physical size of reference object
    reference_px: float = 0.0     # measured pixel size of reference object
    confidence: float = 1.0

    @classmethod
    def from_reference(
        cls,
        pixel_size: float,
        mm_size: float,
        method: str = "manual",
        confidence: float = 1.0,
    ) -> "CalibrationData":
        return cls(
            mm_per_pixel=mm_size / pixel_size,
            method=method,
            reference_mm=mm_size,
            reference_px=pixel_size,
            confidence=confidence,
        )

    def pixels_to_mm(self, pixels: float) -> float:
        return pixels * self.mm_per_pixel

    def mm_to_pixels(self, mm: float) -> float:
        return mm / self.mm_per_pixel


# ── Body info ─────────────────────────────────────────────────────────────────

@dataclass
class BodyInfo:
    """
    Coarse information about the detected lobster body,
    used to constrain downstream feature detectors.
    """
    mask:       Optional[np.ndarray] = field(default=None, repr=False)  # uint8 binary
    contour:    Optional[np.ndarray] = field(default=None, repr=False)  # cv2 contour
    bbox:       Optional[Tuple[int, int, int, int]] = None   # (x, y, w, h)
    angle_deg:  float = 0.0    # body orientation in degrees
    head_end:   Optional[Tuple[int, int]] = None   # approximate head tip position
    tail_end:   Optional[Tuple[int, int]] = None   # approximate tail tip position
    confidence: float = 0.0

    @property
    def detected(self) -> bool:
        return self.contour is not None


# ── Final result ──────────────────────────────────────────────────────────────

@dataclass
class MeasurementResult:
    """Complete output of one measurement cycle."""
    keypoints:         LobsterKeypoints
    size_class:        SizeClass
    mm_length:         Optional[float] = None
    calibration:       Optional[CalibrationData] = None
    body:              Optional[BodyInfo] = field(default=None, repr=False)
    annotated_frame:   Optional[np.ndarray] = field(default=None, repr=False)
    processing_ms:     float = 0.0
    error_message:     Optional[str] = None

    @property
    def is_valid(self) -> bool:
        return self.mm_length is not None and self.size_class != SizeClass.UNKNOWN

    @property
    def pixel_distance(self) -> Optional[float]:
        return self.keypoints.pixel_distance
