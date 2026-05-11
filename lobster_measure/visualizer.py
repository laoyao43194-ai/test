"""
Result visualisation for the lobster measurement pipeline.

Draws on the frame:
  • Coloured border indicating size classification (RED / GREEN / YELLOW / GREY)
  • Anchor point A (eye socket) – filled circle + label
  • Anchor point B (carapace end) – filled circle + label
  • Dashed measurement line between A and B
  • Semi-transparent measurement panel (length in mm + classification text)
  • Optional: body segmentation overlay and confidence bars
"""

from __future__ import annotations

from typing import Optional, Tuple

import cv2
import numpy as np

from .models import (
    FRAME_COLOR,
    STATUS_TEXT,
    BodyInfo,
    CalibrationData,
    DetectionPoint,
    MeasurementResult,
    SizeClass,
)


# ── Colour palette (BGR) ──────────────────────────────────────────────────────

_EYE_COLOUR       = (255, 160,   0)   # Deep-sky-blue  → anchor A
_CAP_COLOUR       = (0,   200, 255)   # Orange-yellow  → anchor B
_LINE_COLOUR      = (255, 255, 255)   # White dashed line
_PANEL_BG         = (20,  20,  20)    # Near-black semi-transparent panel
_TEXT_COLOUR      = (230, 230, 230)   # Light grey general text
_TITLE_COLOUR     = (255, 255, 255)   # White title
_BORDER_THICKNESS = 8                 # px – coloured frame border


class Visualizer:
    """Draws measurement annotations onto a copy of the frame."""

    def __init__(
        self,
        border_thickness: int  = _BORDER_THICKNESS,
        show_body_mask:   bool = False,
        show_confidence:  bool = True,
    ):
        self.border_thickness = border_thickness
        self.show_body_mask   = show_body_mask
        self.show_confidence  = show_confidence

    # ── Main entry point ──────────────────────────────────────────────────────

    def draw(
        self,
        frame:  np.ndarray,
        result: MeasurementResult,
    ) -> np.ndarray:
        """
        Return a fully annotated copy of *frame*.

        Nothing is drawn in-place; the original frame is never modified.
        """
        canvas = frame.copy()

        if self.show_body_mask and result.body and result.body.mask is not None:
            canvas = self._overlay_body_mask(canvas, result.body)

        self._draw_border(canvas, result.size_class)

        if result.keypoints.both_detected:
            self._draw_measurement_line(
                canvas,
                result.keypoints.eye_socket,
                result.keypoints.carapace_end,
            )

        if result.keypoints.eye_socket:
            self._draw_anchor(
                canvas,
                result.keypoints.eye_socket,
                colour=_EYE_COLOUR,
                label="A  Eye Socket",
            )

        if result.keypoints.carapace_end:
            self._draw_anchor(
                canvas,
                result.keypoints.carapace_end,
                colour=_CAP_COLOUR,
                label="B  Carapace End",
            )

        self._draw_info_panel(canvas, result)

        return canvas

    # ── Individual drawing helpers ────────────────────────────────────────────

    def _draw_border(self, canvas: np.ndarray, size_class: SizeClass) -> None:
        """Draw a coloured rectangle border around the entire frame."""
        h, w = canvas.shape[:2]
        colour = FRAME_COLOR[size_class]
        t = self.border_thickness
        # Top / bottom
        canvas[:t,  :] = colour
        canvas[h-t:, :] = colour
        # Left / right
        canvas[:, :t]  = colour
        canvas[:, w-t:] = colour

    @staticmethod
    def _draw_measurement_line(
        canvas: np.ndarray,
        pt_a:   DetectionPoint,
        pt_b:   DetectionPoint,
    ) -> None:
        """Draw a dashed white line between the two anchor points."""
        x1, y1 = pt_a.x, pt_a.y
        x2, y2 = pt_b.x, pt_b.y
        dist    = np.hypot(x2 - x1, y2 - y1)
        if dist < 1:
            return

        num_dashes = max(int(dist / 12), 3)
        for i in range(num_dashes):
            t0 = i       / num_dashes
            t1 = (i + 0.55) / num_dashes
            sx = int(x1 + t0 * (x2 - x1))
            sy = int(y1 + t0 * (y2 - y1))
            ex = int(x1 + t1 * (x2 - x1))
            ey = int(y1 + t1 * (y2 - y1))
            cv2.line(canvas, (sx, sy), (ex, ey), _LINE_COLOUR, 2, cv2.LINE_AA)

        # Small perpendicular ticks at each end
        nx = -(y2 - y1) / dist
        ny =  (x2 - x1) / dist
        tick = 8
        for px, py in [(x1, y1), (x2, y2)]:
            cv2.line(
                canvas,
                (int(px + nx * tick), int(py + ny * tick)),
                (int(px - nx * tick), int(py - ny * tick)),
                _LINE_COLOUR, 2, cv2.LINE_AA,
            )

    @staticmethod
    def _draw_anchor(
        canvas: np.ndarray,
        pt:     DetectionPoint,
        colour: Tuple[int, int, int],
        label:  str,
    ) -> None:
        """Draw a filled circle + outer ring + label for one anchor point."""
        x, y = pt.x, pt.y
        r    = max(pt.radius, 7)

        # Outer ring
        cv2.circle(canvas, (x, y), r + 4, colour, 2, cv2.LINE_AA)
        # Inner filled circle
        cv2.circle(canvas, (x, y), r, colour, -1, cv2.LINE_AA)
        # White centre dot
        cv2.circle(canvas, (x, y), max(r // 3, 2), (255, 255, 255), -1, cv2.LINE_AA)

        # Label with drop-shadow
        font    = cv2.FONT_HERSHEY_SIMPLEX
        scale   = 0.52
        thick   = 1
        tx, ty  = x + r + 6, y + 5
        cv2.putText(canvas, label, (tx + 1, ty + 1), font, scale, (0, 0, 0),     thick + 1, cv2.LINE_AA)
        cv2.putText(canvas, label, (tx,     ty),     font, scale, colour,         thick,     cv2.LINE_AA)

    def _draw_info_panel(
        self,
        canvas: np.ndarray,
        result: MeasurementResult,
    ) -> None:
        """Draw the semi-transparent information panel at the bottom of the frame."""
        h, w = canvas.shape[:2]

        panel_h    = 100
        panel_rect = np.array([[[0, h - panel_h], [w, h - panel_h], [w, h], [0, h]]])

        overlay          = canvas.copy()
        colour           = FRAME_COLOR[result.size_class]
        panel_bg_blended = tuple(int(c * 0.25 + _PANEL_BG[i] * 0.75) for i, c in enumerate(colour))
        cv2.fillPoly(overlay, panel_rect, panel_bg_blended)
        cv2.addWeighted(overlay, 0.78, canvas, 0.22, 0, canvas)

        # ── Status line ───────────────────────────────────────────────────────
        status_text  = STATUS_TEXT[result.size_class]
        status_scale = 0.85
        status_thick = 2
        (tw, _), _ = cv2.getTextSize(status_text, cv2.FONT_HERSHEY_DUPLEX, status_scale, status_thick)
        sx = max((w - tw) // 2, 10)
        sy = h - panel_h + 32
        cv2.putText(canvas, status_text, (sx + 1, sy + 1), cv2.FONT_HERSHEY_DUPLEX,
                    status_scale, (0, 0, 0), status_thick + 1, cv2.LINE_AA)
        cv2.putText(canvas, status_text, (sx, sy), cv2.FONT_HERSHEY_DUPLEX,
                    status_scale, FRAME_COLOR[result.size_class], status_thick, cv2.LINE_AA)

        # ── Measurement value ─────────────────────────────────────────────────
        if result.mm_length is not None:
            mm_text  = f"{result.mm_length:.1f} mm"
            mm_scale = 1.35
            mm_thick = 2
            (tw2, _), _ = cv2.getTextSize(mm_text, cv2.FONT_HERSHEY_DUPLEX, mm_scale, mm_thick)
            mx = max((w - tw2) // 2, 10)
            my = h - panel_h + 72
            cv2.putText(canvas, mm_text, (mx + 1, my + 1), cv2.FONT_HERSHEY_DUPLEX,
                        mm_scale, (0, 0, 0), mm_thick + 2, cv2.LINE_AA)
            cv2.putText(canvas, mm_text, (mx, my), cv2.FONT_HERSHEY_DUPLEX,
                        mm_scale, _TITLE_COLOUR, mm_thick, cv2.LINE_AA)
        else:
            no_calib = "Calibration required"
            cv2.putText(canvas, no_calib, (10, h - panel_h + 72),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.60, (120, 120, 120), 1, cv2.LINE_AA)

        # ── Confidence indicator (optional) ───────────────────────────────────
        if self.show_confidence and result.keypoints.both_detected:
            self._draw_confidence_bar(
                canvas, w - 140, h - panel_h + 20, 120, 14,
                value=result.keypoints.overall_confidence,
                label="Detect",
            )

        # ── Calibration method tag ────────────────────────────────────────────
        if result.calibration:
            tag = f"Cal: {result.calibration.method}"
            cv2.putText(canvas, tag, (10, h - 8),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.38, (100, 100, 100), 1, cv2.LINE_AA)

    # ── Confidence bar ────────────────────────────────────────────────────────

    @staticmethod
    def _draw_confidence_bar(
        canvas: np.ndarray,
        x: int, y: int, bar_w: int, bar_h: int,
        value: float,
        label: str = "",
    ) -> None:
        value = max(0.0, min(1.0, value))
        # Background
        cv2.rectangle(canvas, (x, y), (x + bar_w, y + bar_h), (50, 50, 50), -1)
        # Filled portion
        fill_w = int(bar_w * value)
        if fill_w > 0:
            green  = int(value * 200)
            red    = int((1 - value) * 200)
            colour = (0, green, red)
            cv2.rectangle(canvas, (x, y), (x + fill_w, y + bar_h), colour, -1)
        # Border
        cv2.rectangle(canvas, (x, y), (x + bar_w, y + bar_h), (120, 120, 120), 1)
        if label:
            cv2.putText(canvas, f"{label} {value * 100:.0f}%",
                        (x, y - 3), cv2.FONT_HERSHEY_SIMPLEX, 0.35, (180, 180, 180), 1, cv2.LINE_AA)

    # ── Body mask overlay ─────────────────────────────────────────────────────

    @staticmethod
    def _overlay_body_mask(canvas: np.ndarray, body: BodyInfo) -> np.ndarray:
        """Tint the detected lobster region with a subtle green overlay."""
        if body.mask is None:
            return canvas
        overlay  = canvas.copy()
        tint_col = (0, 80, 0)
        overlay[body.mask > 0] = (
            np.array(overlay[body.mask > 0], dtype=np.int32) + np.array(tint_col)
        ).clip(0, 255).astype(np.uint8)
        return cv2.addWeighted(overlay, 0.35, canvas, 0.65, 0)
