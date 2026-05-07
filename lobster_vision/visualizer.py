"""
Result visualisation — draws measurement overlays onto lobster images.

Produces annotated BGR images containing:
  • Coloured border frame (green / red / orange / grey)
  • Measurement line from eye socket to carapace end with mm label
  • Egg cluster circles (magenta)
  • V-notch marker (cyan)
  • Status badge with bilingual text
  • Confidence and scale-calibration indicators
"""

from __future__ import annotations

import math
from typing import Optional, Tuple

import cv2
import numpy as np

from .compliance import ComplianceResult, ComplianceStatus
from .detector import DetectionResult


# ---------------------------------------------------------------------------
# Font / style constants
# ---------------------------------------------------------------------------

_FONT = cv2.FONT_HERSHEY_DUPLEX
_FONT_SCALE_LG = 0.9
_FONT_SCALE_SM = 0.55
_THICKNESS = 2
_BORDER_THICKNESS = 12
_ALPHA_BADGE = 0.65   # badge background transparency

# Status display strings
_STATUS_LABEL: dict[ComplianceStatus, str] = {
    ComplianceStatus.ILLEGAL_RELEASE: "ILLEGAL — RELEASE NOW",
    ComplianceStatus.TOO_SMALL:       "TOO SMALL — RELEASE",
    ComplianceStatus.OVERSIZE:        "OVERSIZE — CHECK RULES",
    ComplianceStatus.KEEP_GRADE_A:    "LEGAL — KEEP GRADE A",
    ComplianceStatus.UNKNOWN:         "UNKNOWN — MEASURE MANUALLY",
}

_STATUS_LABEL_ZH: dict[ComplianceStatus, str] = {
    ComplianceStatus.ILLEGAL_RELEASE: "违规 — 立即放生",
    ComplianceStatus.TOO_SMALL:       "偏小 — 须放生",
    ComplianceStatus.OVERSIZE:        "超大 — 核查规定",
    ComplianceStatus.KEEP_GRADE_A:    "合规 — A级留存",
    ComplianceStatus.UNKNOWN:         "无法判定 — 请人工测量",
}


class ResultVisualizer:
    """
    Renders compliance results onto a copy of the input image.

    Usage::

        vis = ResultVisualizer()
        annotated = vis.draw(image_bgr, detection, compliance)
        cv2.imwrite("result.jpg", annotated)
    """

    def draw(
        self,
        image: np.ndarray,
        detection: DetectionResult,
        compliance: ComplianceResult,
    ) -> np.ndarray:
        """
        Return an annotated copy of *image* (BGR, uint8).

        Layers drawn (bottom to top):
          1. Coloured border frame
          2. Body mask highlight (semi-transparent)
          3. Measurement line + distance label
          4. Egg cluster markers
          5. V-notch marker
          6. Eye socket / carapace-end keypoint circles
          7. Status badge
        """
        out = image.copy()
        colour = compliance.border_colour_bgr

        # 1. Body mask highlight
        if detection.body_mask is not None:
            self._draw_body_highlight(out, detection.body_mask, colour)

        # 2. Measurement line
        if detection.eye_socket and detection.carapace_end:
            self._draw_measurement_line(
                out,
                detection.eye_socket,
                detection.carapace_end,
                compliance.length_mm,
                colour,
            )

        # 3. Egg cluster circles
        for cx, cy, r in detection.egg_regions:
            cv2.circle(out, (cx, cy), max(r, 5), (255, 0, 255), 2)
            cv2.circle(out, (cx, cy), 3, (255, 0, 255), cv2.FILLED)
        if detection.has_eggs:
            self._draw_label(out, "Eggs/抱卵", (20, out.shape[0] - 80), (255, 0, 255))

        # 4. V-notch marker
        if detection.v_notch_point:
            vx, vy = detection.v_notch_point
            cv2.drawMarker(
                out, (vx, vy), (255, 255, 0),
                cv2.MARKER_TILTED_CROSS, 20, 2
            )
            self._draw_label(out, "V-Notch", (vx + 10, vy), (255, 255, 0))

        # 5. Border frame (drawn last so it's always visible)
        self._draw_border(out, colour)

        # 6. Status badge
        self._draw_status_badge(out, compliance)

        return out

    # ------------------------------------------------------------------ #
    # Private drawing helpers
    # ------------------------------------------------------------------ #

    def _draw_border(
        self,
        img: np.ndarray,
        colour: Tuple[int, int, int],
        thickness: int = _BORDER_THICKNESS,
    ) -> None:
        h, w = img.shape[:2]
        cv2.rectangle(img, (0, 0), (w - 1, h - 1), colour, thickness)

    def _draw_body_highlight(
        self,
        img: np.ndarray,
        mask: np.ndarray,
        colour: Tuple[int, int, int],
        alpha: float = 0.15,
    ) -> None:
        overlay = img.copy()
        overlay[mask > 0] = (
            int(overlay[mask > 0, 0].mean() * (1 - alpha) + colour[0] * alpha),
            int(overlay[mask > 0, 1].mean() * (1 - alpha) + colour[1] * alpha),
            int(overlay[mask > 0, 2].mean() * (1 - alpha) + colour[2] * alpha),
        )
        # Simpler vectorised blend
        coloured = np.zeros_like(img)
        coloured[:] = colour
        mask_3ch = np.stack([mask, mask, mask], axis=2) / 255.0
        blended = (img * (1 - alpha * mask_3ch) + coloured * alpha * mask_3ch)
        np.copyto(img, blended.astype(np.uint8))

    def _draw_measurement_line(
        self,
        img: np.ndarray,
        pt_a: Tuple[int, int],
        pt_b: Tuple[int, int],
        length_mm: float,
        colour: Tuple[int, int, int],
    ) -> None:
        # Main measurement line
        cv2.line(img, pt_a, pt_b, colour, 2, cv2.LINE_AA)

        # Tick marks at each end
        dx = pt_b[0] - pt_a[0]
        dy = pt_b[1] - pt_a[1]
        dist = math.hypot(dx, dy)
        if dist > 0:
            perp_x = int(-dy / dist * 8)
            perp_y = int(dx / dist * 8)
            for pt in (pt_a, pt_b):
                cv2.line(
                    img,
                    (pt[0] - perp_x, pt[1] - perp_y),
                    (pt[0] + perp_x, pt[1] + perp_y),
                    colour, 2, cv2.LINE_AA,
                )

        # Keypoint circles
        cv2.circle(img, pt_a, 6, (0, 255, 255), cv2.FILLED)   # eye socket – cyan
        cv2.circle(img, pt_a, 7, colour, 2)
        cv2.circle(img, pt_b, 6, (0, 200, 255), cv2.FILLED)   # carapace end – amber
        cv2.circle(img, pt_b, 7, colour, 2)

        # Labels
        self._draw_label(img, "Eye Socket", (pt_a[0] + 10, pt_a[1] - 10), (0, 255, 255))
        self._draw_label(img, "Carapace End", (pt_b[0] + 10, pt_b[1] - 10), (0, 200, 255))

        # Distance label at midpoint
        mid_x = (pt_a[0] + pt_b[0]) // 2
        mid_y = (pt_a[1] + pt_b[1]) // 2 - 16
        label = f"{length_mm:.1f} mm"
        self._draw_label(img, label, (mid_x, mid_y), colour, scale=0.8, bold=True)

    def _draw_label(
        self,
        img: np.ndarray,
        text: str,
        origin: Tuple[int, int],
        colour: Tuple[int, int, int],
        scale: float = _FONT_SCALE_SM,
        bold: bool = False,
    ) -> None:
        thickness = 2 if bold else 1
        # Shadow for readability
        cv2.putText(img, text, (origin[0] + 1, origin[1] + 1),
                    _FONT, scale, (0, 0, 0), thickness + 1, cv2.LINE_AA)
        cv2.putText(img, text, origin,
                    _FONT, scale, colour, thickness, cv2.LINE_AA)

    def _draw_status_badge(
        self,
        img: np.ndarray,
        compliance: ComplianceResult,
    ) -> None:
        h, w = img.shape[:2]
        colour = compliance.border_colour_bgr

        badge_h = 80
        # Semi-transparent dark background
        overlay = img.copy()
        cv2.rectangle(overlay, (0, h - badge_h), (w, h), (20, 20, 20), cv2.FILLED)
        cv2.addWeighted(overlay, _ALPHA_BADGE, img, 1 - _ALPHA_BADGE, 0, img)

        # Status text (English)
        label_en = _STATUS_LABEL[compliance.status]
        cv2.putText(img, label_en, (14, h - badge_h + 28),
                    _FONT, _FONT_SCALE_LG, colour, _THICKNESS, cv2.LINE_AA)

        # Status text (Chinese) — drawn without special font (uses ASCII fallback)
        label_zh = _STATUS_LABEL_ZH[compliance.status]
        cv2.putText(img, label_zh, (14, h - badge_h + 56),
                    _FONT, _FONT_SCALE_SM, colour, 1, cv2.LINE_AA)

        # Length + confidence on the right
        len_text = f"L={compliance.length_mm:.1f}mm  conf={compliance.overall_confidence:.0%}"
        (tw, _), _ = cv2.getTextSize(len_text, _FONT, _FONT_SCALE_SM, 1)
        cv2.putText(img, len_text, (w - tw - 14, h - badge_h + 28),
                    _FONT, _FONT_SCALE_SM, (200, 200, 200), 1, cv2.LINE_AA)

        if not compliance.scale_calibrated:
            warn = "Scale: estimated (uncalibrated)"
            (tw2, _), _ = cv2.getTextSize(warn, _FONT, 0.45, 1)
            cv2.putText(img, warn, (w - tw2 - 14, h - badge_h + 52),
                        _FONT, 0.45, (80, 160, 255), 1, cv2.LINE_AA)


# ---------------------------------------------------------------------------
# Convenience function
# ---------------------------------------------------------------------------

def annotate_image(
    image: np.ndarray,
    detection: DetectionResult,
    compliance: ComplianceResult,
) -> np.ndarray:
    """Convenience wrapper around ResultVisualizer.draw."""
    return ResultVisualizer().draw(image, detection, compliance)
