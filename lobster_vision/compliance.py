"""
Compliance decision engine.

Module 2 — integrates the grading engine (§ 2.4 alert / haptic spec).

Implements the full regulatory logic for lobster catch compliance:

  Priority order (highest to lowest):
    1. Egg-bearing female (抱卵) → ILLEGAL, release immediately
       Response: SIREN_SOUND + RED full-screen flash + long×2 vibration
    2. V-notched tail (V型缺口)  → ILLEGAL, release (protected broodstock)
       Response: SIREN_SOUND + RED full-screen flash + long×2 vibration
    3. Carapace length < 82.5 mm → SHORT, must release
       Response: RED_VIBRATE + long×2 vibration
    4. Carapace length > 127.0 mm → JUMBO_PROHIBITED, must release
       Response: YELLOW_VIBRATE + long×2 vibration
    5. 82.5 ≤ length ≤ 127.0 mm → LEGAL_KEEP, Grade A
       Response: SUCCESS_DING + short×1 vibration

Haptic feedback patterns (§ 2.4):
  SUCCESS : [200]           (1 short pulse, 200 ms)
  ALERT   : [400, 200, 400] (2 long pulses with 200 ms gap)

Reference regulations:
  - DFO Halifax common standard: 82.5 mm minimum, 127.0 mm maximum
  - Federal V-notch protection: any female with a V-notch must be returned
  - Egg-bearing females: immediate release required in all US/CA jurisdictions
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import List, Optional, Tuple

import numpy as np

from .detector import DetectionResult
from .grading import GradeResult, evaluate_lobster_grade
from .measurement import LEGAL_MAX_MM, LEGAL_MIN_MM, MeasurementEngine, ScaleCalibration


# ---------------------------------------------------------------------------
# Status definitions
# ---------------------------------------------------------------------------

class ComplianceStatus(str, Enum):
    ILLEGAL_RELEASE = "ILLEGAL_RELEASE"   # eggs or V-notch → immediate release
    TOO_SMALL = "TOO_SMALL"               # below minimum size
    OVERSIZE = "OVERSIZE"                 # above maximum size
    KEEP_GRADE_A = "KEEP_GRADE_A"         # legal keeper
    UNKNOWN = "UNKNOWN"                   # could not determine (poor detection)


# Colour codes for UI border overlays (BGR for OpenCV, hex for web)
_BORDER_COLOUR_BGR: dict[ComplianceStatus, Tuple[int, int, int]] = {
    ComplianceStatus.ILLEGAL_RELEASE: (0, 0, 255),    # Red
    ComplianceStatus.TOO_SMALL:       (0, 0, 255),    # Red
    ComplianceStatus.OVERSIZE:        (0, 165, 255),  # Orange
    ComplianceStatus.KEEP_GRADE_A:    (0, 200, 0),    # Green
    ComplianceStatus.UNKNOWN:         (128, 128, 128),# Grey
}

_BORDER_COLOUR_HEX: dict[ComplianceStatus, str] = {
    ComplianceStatus.ILLEGAL_RELEASE: "#FF0000",
    ComplianceStatus.TOO_SMALL:       "#FF0000",
    ComplianceStatus.OVERSIZE:        "#FFA500",
    ComplianceStatus.KEEP_GRADE_A:    "#00C800",
    ComplianceStatus.UNKNOWN:         "#808080",
}

# Sound cue identifiers consumed by the front-end
_SOUND_CUE: dict[ComplianceStatus, str] = {
    ComplianceStatus.ILLEGAL_RELEASE: "ALARM_SOUND",
    ComplianceStatus.TOO_SMALL:       "RED_BORDER",
    ComplianceStatus.OVERSIZE:        "YELLOW_BORDER",
    ComplianceStatus.KEEP_GRADE_A:    "GREEN_BORDER",
    ComplianceStatus.UNKNOWN:         "NONE",
}


# ---------------------------------------------------------------------------
# Result dataclass
# ---------------------------------------------------------------------------

@dataclass
class ComplianceResult:
    """Full compliance verdict for a single lobster scan."""

    status: ComplianceStatus
    sound_cue: str
    length_mm: float

    has_eggs: bool
    has_v_notch: bool

    # Confidence scores [0, 1] from the underlying detectors
    eye_conf: float
    carapace_conf: float
    egg_conf: float
    v_notch_conf: float

    # Overall detection quality; below ~0.4 the result is unreliable
    overall_confidence: float

    # Human-readable explanation (bilingual)
    message_en: str = ""
    message_zh: str = ""

    # Border colour for the UI overlay
    border_colour_hex: str = "#808080"
    border_colour_bgr: Tuple[int, int, int] = (128, 128, 128)

    # Whether the measurement scale was calibrated (vs. estimated)
    scale_calibrated: bool = False

    # § 2.4 haptic feedback pattern for the Web Vibration API
    # [200] = 1 short pulse (success); [400, 200, 400] = 2 long pulses (alert)
    haptic_pattern: List[int] = field(default_factory=lambda: [200])

    # Action code (from grading engine): RELEASE_IMMEDIATELY | RELEASE | SAVE_TO_RECORD
    action: str = "SAVE_TO_RECORD"

    def __post_init__(self) -> None:
        self.border_colour_hex = _BORDER_COLOUR_HEX[self.status]
        self.border_colour_bgr = _BORDER_COLOUR_BGR[self.status]
        if not self.message_en:
            self.message_en = _MESSAGE_EN[self.status](self)
        if not self.message_zh:
            self.message_zh = _MESSAGE_ZH[self.status](self)

    def to_dict(self) -> dict:
        """Serialise to a JSON-safe dict for API responses."""
        return {
            "status": self.status.value,
            "sound_cue": self.sound_cue,
            "action": self.action,
            "length_mm": round(self.length_mm, 1),
            "has_eggs": self.has_eggs,
            "has_v_notch": self.has_v_notch,
            "overall_confidence": round(self.overall_confidence, 3),
            "scale_calibrated": self.scale_calibrated,
            "border_colour_hex": self.border_colour_hex,
            "message_en": self.message_en,
            "message_zh": self.message_zh,
            "haptic_pattern": self.haptic_pattern,
        }


# ---------------------------------------------------------------------------
# Message builders
# ---------------------------------------------------------------------------

def _msg_illegal_en(r: ComplianceResult) -> str:
    reasons = []
    if r.has_eggs:
        reasons.append("egg-bearing (berried female)")
    if r.has_v_notch:
        reasons.append("V-notched tail (protected broodstock)")
    return f"ILLEGAL — must release immediately. Reason: {', '.join(reasons)}."


def _msg_illegal_zh(r: ComplianceResult) -> str:
    reasons = []
    if r.has_eggs:
        reasons.append("抱卵（黑子/黄子）")
    if r.has_v_notch:
        reasons.append("尾部V型缺口（受保护亲虾）")
    return f"违规 — 必须立即放生。原因：{'、'.join(reasons)}。"


_MESSAGE_EN: dict[ComplianceStatus, object] = {
    ComplianceStatus.ILLEGAL_RELEASE: _msg_illegal_en,
    ComplianceStatus.TOO_SMALL:  lambda r: (
        f"TOO SMALL — carapace length {r.length_mm:.1f} mm "
        f"(minimum {LEGAL_MIN_MM} mm). Must release."
    ),
    ComplianceStatus.OVERSIZE:   lambda r: (
        f"OVERSIZE — carapace length {r.length_mm:.1f} mm "
        f"(maximum {LEGAL_MAX_MM} mm). Must release (check local rules)."
    ),
    ComplianceStatus.KEEP_GRADE_A: lambda r: (
        f"LEGAL KEEPER — Grade A. Carapace length {r.length_mm:.1f} mm."
    ),
    ComplianceStatus.UNKNOWN:    lambda r: (
        "UNKNOWN — detection confidence too low. Measure manually."
    ),
}

_MESSAGE_ZH: dict[ComplianceStatus, object] = {
    ComplianceStatus.ILLEGAL_RELEASE: _msg_illegal_zh,
    ComplianceStatus.TOO_SMALL:  lambda r: (
        f"偏小 — 甲壳长 {r.length_mm:.1f} mm（最小 {LEGAL_MIN_MM} mm），须放生。"
    ),
    ComplianceStatus.OVERSIZE:   lambda r: (
        f"超大 — 甲壳长 {r.length_mm:.1f} mm（最大 {LEGAL_MAX_MM} mm），须放生（请核查当地规定）。"
    ),
    ComplianceStatus.KEEP_GRADE_A: lambda r: (
        f"合规 — A级留存。甲壳长 {r.length_mm:.1f} mm。"
    ),
    ComplianceStatus.UNKNOWN:    lambda r: (
        "无法判定 — 识别置信度过低，请人工测量。"
    ),
}


# ---------------------------------------------------------------------------
# Core decision function
# ---------------------------------------------------------------------------

def process_lobster_scan(
    image: np.ndarray,
    calibration: Optional[ScaleCalibration] = None,
) -> ComplianceResult:
    """
    Full-pipeline lobster compliance scan.

    Accepts a BGR image (numpy array) and returns a ComplianceResult.

    This is the primary entry point matching the pseudocode specification::

        def process_lobster_scan(image):
            length = get_distance(eye_socket, carapace_end)
            has_eggs = detect_abdominal_eggs(image)
            has_v_notch = detect_tail_notch(image)
            if has_eggs or has_v_notch:
                return "ILLEGAL_RELEASE", "ALARM_SOUND"
            elif length < 82.5:
                return "TOO_SMALL", "RED_BORDER"
            elif length > 127.0:
                return "OVERSIZE", "YELLOW_BORDER"
            else:
                return "KEEP_GRADE_A", "GREEN_BORDER"
    """
    # -- imports here to avoid circular dependency --
    from .detector import LobsterDetector

    detector = LobsterDetector()
    engine = MeasurementEngine(calibration)

    detection: DetectionResult = detector.detect(image)

    # Compute carapace length
    if detection.eye_socket and detection.carapace_end:
        length_mm = engine.measure(
            detection.eye_socket,
            detection.carapace_end,
            detection.orientation_deg,
        )
    else:
        length_mm = 0.0

    has_eggs = detection.has_eggs
    has_v_notch = detection.has_v_notch

    # Overall detection confidence
    landmark_conf = (detection.eye_socket_conf + detection.carapace_end_conf) / 2.0
    overall_conf = landmark_conf

    # ---------- Core decision logic (matches spec pseudocode) ----------
    if has_eggs or has_v_notch:
        status = ComplianceStatus.ILLEGAL_RELEASE
    elif length_mm == 0.0 or overall_conf < 0.2:
        status = ComplianceStatus.UNKNOWN
    elif length_mm < LEGAL_MIN_MM:
        status = ComplianceStatus.TOO_SMALL
    elif length_mm > LEGAL_MAX_MM:
        status = ComplianceStatus.OVERSIZE
    else:
        status = ComplianceStatus.KEEP_GRADE_A
    # -------------------------------------------------------------------

    # Derive haptic pattern and action via the grading engine (§ 2.4)
    grade: GradeResult = evaluate_lobster_grade(
        length_mm, {"has_eggs": has_eggs, "has_v_notch": has_v_notch}
    )

    return ComplianceResult(
        status=status,
        sound_cue=_SOUND_CUE[status],
        action=grade.action,
        length_mm=length_mm,
        has_eggs=has_eggs,
        has_v_notch=has_v_notch,
        eye_conf=detection.eye_socket_conf,
        carapace_conf=detection.carapace_end_conf,
        egg_conf=detection.egg_confidence,
        v_notch_conf=detection.v_notch_confidence,
        overall_confidence=overall_conf,
        scale_calibrated=(calibration is not None and calibration.calibrated),
        haptic_pattern=grade.haptic_pattern,
    )


# ---------------------------------------------------------------------------
# Convenience wrapper for DetectionResult objects
# ---------------------------------------------------------------------------

def evaluate_detection(
    detection: DetectionResult,
    length_mm: float,
) -> ComplianceResult:
    """
    Evaluate compliance from a pre-computed DetectionResult and length.

    Useful when the detector and measurement engine are called separately
    (e.g. in a batch processing pipeline).
    """
    has_eggs = detection.has_eggs
    has_v_notch = detection.has_v_notch
    landmark_conf = (detection.eye_socket_conf + detection.carapace_end_conf) / 2.0

    if has_eggs or has_v_notch:
        status = ComplianceStatus.ILLEGAL_RELEASE
    elif length_mm == 0.0 or landmark_conf < 0.2:
        status = ComplianceStatus.UNKNOWN
    elif length_mm < LEGAL_MIN_MM:
        status = ComplianceStatus.TOO_SMALL
    elif length_mm > LEGAL_MAX_MM:
        status = ComplianceStatus.OVERSIZE
    else:
        status = ComplianceStatus.KEEP_GRADE_A

    grade: GradeResult = evaluate_lobster_grade(
        length_mm, {"has_eggs": has_eggs, "has_v_notch": has_v_notch}
    )

    return ComplianceResult(
        status=status,
        sound_cue=_SOUND_CUE[status],
        action=grade.action,
        length_mm=length_mm,
        has_eggs=has_eggs,
        has_v_notch=has_v_notch,
        eye_conf=detection.eye_socket_conf,
        carapace_conf=detection.carapace_end_conf,
        egg_conf=detection.egg_confidence,
        v_notch_conf=detection.v_notch_confidence,
        overall_confidence=landmark_conf,
        haptic_pattern=grade.haptic_pattern,
    )
