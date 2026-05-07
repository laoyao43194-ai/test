"""
Module 2 — Lobster Grading Engine.

Implements the specification's grade-determination pseudocode verbatim:

    MIN_LEGAL_SIZE = 82.5   # Halifax / DFO common standard (mm)
    MAX_LEGAL_SIZE = 127.0

    def evaluate_lobster_grade(detected_length, abnormal_features):
        if abnormal_features['has_eggs'] or abnormal_features['has_v_notch']:
            return {"status": "ILLEGAL", "action": "RELEASE_IMMEDIATELY",
                    "alert": "SIREN_SOUND"}
        if detected_length < MIN_LEGAL_SIZE:
            return {"status": "SHORT", "action": "RELEASE",
                    "alert": "RED_VIBRATE"}
        if detected_length > MAX_LEGAL_SIZE:
            return {"status": "JUMBO_PROHIBITED", "action": "RELEASE",
                    "alert": "YELLOW_VIBRATE"}
        return {"status": "LEGAL_KEEP", "action": "SAVE_TO_RECORD",
                "alert": "SUCCESS_DING"}

This module also translates the raw grade result into haptic feedback
patterns that the front-end can execute via the Web Vibration API.

Haptic feedback spec (§ 2.4):
  SUCCESS        → 1 short pulse  (200 ms)
  ALERT (illegal / short / jumbo) → 2 long pulses (400 ms on, 200 ms off, 400 ms)
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, TypedDict

# ---------------------------------------------------------------------------
# Regulatory constants
# ---------------------------------------------------------------------------

MIN_LEGAL_SIZE: float = 82.5   # mm — Halifax / DFO minimum carapace length
MAX_LEGAL_SIZE: float = 127.0  # mm — maximum keeper size


# ---------------------------------------------------------------------------
# Type definitions
# ---------------------------------------------------------------------------

class AbnormalFeatures(TypedDict):
    """Abnormality flags consumed by evaluate_lobster_grade."""
    has_eggs: bool     # berried female (抱卵母虾)
    has_v_notch: bool  # V-notch protection mark on tail fan


@dataclass
class GradeResult:
    """
    Structured result from evaluate_lobster_grade().

    Fields map directly to the spec's dict output plus additional
    convenience attributes for the compliance and haptic subsystems.
    """

    # Core spec fields
    status: str        # ILLEGAL | SHORT | JUMBO_PROHIBITED | LEGAL_KEEP
    action: str        # RELEASE_IMMEDIATELY | RELEASE | SAVE_TO_RECORD
    alert: str         # SIREN_SOUND | RED_VIBRATE | YELLOW_VIBRATE | SUCCESS_DING

    # Derived helpers
    detected_length: float
    has_eggs: bool
    has_v_notch: bool

    # Haptic vibration pattern for Web Vibration API
    # Format: [on_ms, off_ms, on_ms, ...]   (single element = single pulse)
    haptic_pattern: List[int]

    # Human-readable bilingual messages
    message_en: str = ""
    message_zh: str = ""

    # UI colour hint
    colour_hex: str = "#808080"

    def to_dict(self) -> Dict:
        """Serialise to a JSON-safe dict for API responses."""
        return {
            "status": self.status,
            "action": self.action,
            "alert": self.alert,
            "detected_length_mm": round(self.detected_length, 1),
            "has_eggs": self.has_eggs,
            "has_v_notch": self.has_v_notch,
            "haptic_pattern": self.haptic_pattern,
            "message_en": self.message_en,
            "message_zh": self.message_zh,
            "colour_hex": self.colour_hex,
        }


# ---------------------------------------------------------------------------
# Haptic patterns (§ 2.4)
# ---------------------------------------------------------------------------

_HAPTIC_SUCCESS: List[int] = [200]                    # 1 short pulse
_HAPTIC_ALERT:   List[int] = [400, 200, 400]          # 2 long pulses

# ---------------------------------------------------------------------------
# Colour map
# ---------------------------------------------------------------------------

_COLOUR_MAP: Dict[str, str] = {
    "ILLEGAL":         "#FF0000",
    "SHORT":           "#FF0000",
    "JUMBO_PROHIBITED":"#FFA500",
    "LEGAL_KEEP":      "#00C800",
}


# ---------------------------------------------------------------------------
# Core grading function (verbatim spec implementation)
# ---------------------------------------------------------------------------

def evaluate_lobster_grade(
    detected_length: float,
    abnormal_features: AbnormalFeatures,
) -> GradeResult:
    """
    Determine the regulatory grade for a measured lobster.

    Implements the specification pseudocode exactly:

      Priority 1 — biological protection (eggs / V-notch) → ILLEGAL
      Priority 2 — undersized → SHORT
      Priority 3 — oversized  → JUMBO_PROHIBITED
      Default    — legal keeper → LEGAL_KEEP

    Parameters
    ----------
    detected_length : float
        Carapace length in mm (eye socket → carapace rear edge).
    abnormal_features : AbnormalFeatures
        Dict with bool keys ``has_eggs`` and ``has_v_notch``.

    Returns
    -------
    GradeResult
        Structured result with status, action, alert, and haptic pattern.
    """
    has_eggs = bool(abnormal_features.get("has_eggs", False))
    has_v_notch = bool(abnormal_features.get("has_v_notch", False))

    # ── Priority 1: biological / legal protection ──────────────────────────
    if has_eggs or has_v_notch:
        reasons_en = []
        reasons_zh = []
        if has_eggs:
            reasons_en.append("egg-bearing female (berried)")
            reasons_zh.append("抱卵母虾")
        if has_v_notch:
            reasons_en.append("V-notch protected broodstock")
            reasons_zh.append("V型缺口受保护亲虾")

        return GradeResult(
            status="ILLEGAL",
            action="RELEASE_IMMEDIATELY",
            alert="SIREN_SOUND",
            detected_length=detected_length,
            has_eggs=has_eggs,
            has_v_notch=has_v_notch,
            haptic_pattern=_HAPTIC_ALERT,
            message_en=f"ILLEGAL — release immediately. {', '.join(reasons_en)}.",
            message_zh=f"违规 — 立即放生！原因：{'、'.join(reasons_zh)}。",
            colour_hex=_COLOUR_MAP["ILLEGAL"],
        )

    # ── Priority 2: undersized ─────────────────────────────────────────────
    if detected_length < MIN_LEGAL_SIZE:
        return GradeResult(
            status="SHORT",
            action="RELEASE",
            alert="RED_VIBRATE",
            detected_length=detected_length,
            has_eggs=False,
            has_v_notch=False,
            haptic_pattern=_HAPTIC_ALERT,
            message_en=(
                f"SHORT — carapace {detected_length:.1f} mm "
                f"(minimum {MIN_LEGAL_SIZE} mm). Must release."
            ),
            message_zh=(
                f"偏小 — 甲壳长 {detected_length:.1f} mm"
                f"（最小 {MIN_LEGAL_SIZE} mm），须放生。"
            ),
            colour_hex=_COLOUR_MAP["SHORT"],
        )

    # ── Priority 3: oversized ──────────────────────────────────────────────
    if detected_length > MAX_LEGAL_SIZE:
        return GradeResult(
            status="JUMBO_PROHIBITED",
            action="RELEASE",
            alert="YELLOW_VIBRATE",
            detected_length=detected_length,
            has_eggs=False,
            has_v_notch=False,
            haptic_pattern=_HAPTIC_ALERT,
            message_en=(
                f"JUMBO — carapace {detected_length:.1f} mm "
                f"(maximum {MAX_LEGAL_SIZE} mm). Must release."
            ),
            message_zh=(
                f"超大 — 甲壳长 {detected_length:.1f} mm"
                f"（最大 {MAX_LEGAL_SIZE} mm），须放生（核查当地规定）。"
            ),
            colour_hex=_COLOUR_MAP["JUMBO_PROHIBITED"],
        )

    # ── Default: legal keeper ──────────────────────────────────────────────
    return GradeResult(
        status="LEGAL_KEEP",
        action="SAVE_TO_RECORD",
        alert="SUCCESS_DING",
        detected_length=detected_length,
        has_eggs=False,
        has_v_notch=False,
        haptic_pattern=_HAPTIC_SUCCESS,
        message_en=f"LEGAL KEEP — Grade A. Carapace {detected_length:.1f} mm.",
        message_zh=f"合规 — A级留存。甲壳长 {detected_length:.1f} mm。",
        colour_hex=_COLOUR_MAP["LEGAL_KEEP"],
    )
