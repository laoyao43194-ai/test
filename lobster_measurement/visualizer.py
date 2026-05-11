"""
visualizer.py
-------------
Draws measurement overlays onto a BGR frame:

  • Semi-transparent coloured mask of the detected lobster
  • Labelled landmark dots (eye socket / carapace end)
  • Measurement line with length annotation
  • Optional body-axis guide
  • Confidence badge
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Tuple

import cv2
import numpy as np


# ---------------------------------------------------------------------------
# Colour palette (BGR)
# ---------------------------------------------------------------------------

CYAN    = (255, 230,   0)
GREEN   = ( 50, 205,  50)
RED     = (  0,  60, 220)
ORANGE  = (  0, 140, 255)
WHITE   = (255, 255, 255)
BLACK   = (  0,   0,   0)
YELLOW  = (  0, 220, 255)


# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

@dataclass
class VisConfig:
    mask_alpha: float = 0.35          # mask overlay opacity
    mask_color: Tuple[int, int, int] = (30, 180, 100)  # BGR
    landmark_radius: int = 10
    line_thickness: int = 3
    font: int = cv2.FONT_HERSHEY_SIMPLEX
    font_scale: float = 0.85
    font_thickness: int = 2
    show_axis: bool = True
    show_confidence: bool = True


# ---------------------------------------------------------------------------
# Main draw function
# ---------------------------------------------------------------------------


def draw_measurement(
    frame: np.ndarray,
    eye_socket: Tuple[int, int],
    carapace_end: Tuple[int, int],
    pixel_distance: float,
    mask: Optional[np.ndarray] = None,
    real_length_mm: Optional[float] = None,
    confidence: Optional[float] = None,
    body_axis_angle_deg: Optional[float] = None,
    cfg: Optional[VisConfig] = None,
) -> np.ndarray:
    """
    Render measurement annotations onto a copy of *frame*.

    Parameters
    ----------
    frame : np.ndarray
        Original BGR image.
    eye_socket : (x, y)
        Pixel coordinates of the eye socket landmark.
    carapace_end : (x, y)
        Pixel coordinates of the carapace end landmark.
    pixel_distance : float
        Euclidean pixel distance between the two landmarks.
    mask : np.ndarray | None
        Binary uint8 mask to overlay.
    real_length_mm : float | None
        Calibrated length in mm to display (if available).
    confidence : float | None
        Detection confidence to display.
    body_axis_angle_deg : float | None
        Angle of the lobster's principal axis (for axis guide line).
    cfg : VisConfig | None
        Styling options.

    Returns
    -------
    np.ndarray
        Annotated BGR frame (copy of input).
    """
    if cfg is None:
        cfg = VisConfig()

    out = frame.copy()

    # 1. Mask overlay
    if mask is not None:
        out = _overlay_mask(out, mask, cfg)

    # 2. Measurement line
    cv2.line(out, eye_socket, carapace_end, YELLOW, cfg.line_thickness, cv2.LINE_AA)

    # Dashed endpoints
    _draw_cross(out, eye_socket, GREEN, cfg.landmark_radius, cfg.line_thickness)
    _draw_cross(out, carapace_end, RED,   cfg.landmark_radius, cfg.line_thickness)

    # 3. Landmark dots with labels
    cv2.circle(out, eye_socket,   cfg.landmark_radius, GREEN, -1, cv2.LINE_AA)
    cv2.circle(out, carapace_end, cfg.landmark_radius, RED,   -1, cv2.LINE_AA)

    _put_label(out, "Eye Socket (眼窝)",      eye_socket,   GREEN, cfg, offset=(-15, -18))
    _put_label(out, "Carapace End (头胸甲)",  carapace_end, RED,   cfg, offset=(10,  -18))

    # 4. Length annotation at mid-point
    mid = (
        (eye_socket[0] + carapace_end[0]) // 2,
        (eye_socket[1] + carapace_end[1]) // 2,
    )
    if real_length_mm is not None:
        label = f"{real_length_mm:.1f} mm  ({pixel_distance:.0f} px)"
    else:
        label = f"{pixel_distance:.0f} px"

    _put_label(out, label, mid, YELLOW, cfg, offset=(0, -22), bg=True)

    # 5. Optional body axis guide
    if cfg.show_axis and body_axis_angle_deg is not None:
        _draw_axis(out, eye_socket, carapace_end, body_axis_angle_deg, cfg)

    # 6. Confidence badge
    if cfg.show_confidence and confidence is not None:
        _draw_confidence_badge(out, confidence)

    return out


# ---------------------------------------------------------------------------
# Drawing helpers
# ---------------------------------------------------------------------------

def _overlay_mask(
    frame: np.ndarray,
    mask: np.ndarray,
    cfg: VisConfig,
) -> np.ndarray:
    colored = np.zeros_like(frame, dtype=np.uint8)
    colored[mask > 127] = cfg.mask_color
    return cv2.addWeighted(frame, 1.0, colored, cfg.mask_alpha, 0)


def _draw_cross(
    img: np.ndarray,
    pt: Tuple[int, int],
    color: Tuple[int, int, int],
    radius: int,
    thickness: int,
) -> None:
    x, y = pt
    cv2.line(img, (x - radius, y), (x + radius, y), color, thickness, cv2.LINE_AA)
    cv2.line(img, (x, y - radius), (x, y + radius), color, thickness, cv2.LINE_AA)


def _put_label(
    img: np.ndarray,
    text: str,
    pt: Tuple[int, int],
    color: Tuple[int, int, int],
    cfg: VisConfig,
    offset: Tuple[int, int] = (0, 0),
    bg: bool = False,
) -> None:
    x = pt[0] + offset[0]
    y = pt[1] + offset[1]

    (tw, th), baseline = cv2.getTextSize(
        text, cfg.font, cfg.font_scale, cfg.font_thickness
    )

    if bg:
        pad = 6
        cv2.rectangle(
            img,
            (x - pad, y - th - pad),
            (x + tw + pad, y + baseline + pad),
            BLACK,
            -1,
        )
        cv2.rectangle(
            img,
            (x - pad, y - th - pad),
            (x + tw + pad, y + baseline + pad),
            color,
            1,
        )

    cv2.putText(
        img, text, (x, y),
        cfg.font, cfg.font_scale,
        BLACK, cfg.font_thickness + 2, cv2.LINE_AA,
    )
    cv2.putText(
        img, text, (x, y),
        cfg.font, cfg.font_scale,
        color, cfg.font_thickness, cv2.LINE_AA,
    )


def _draw_axis(
    img: np.ndarray,
    pt_a: Tuple[int, int],
    pt_b: Tuple[int, int],
    angle_deg: float,
    cfg: VisConfig,
) -> None:
    """Draw a thin dashed line along the body principal axis."""
    import math
    mid_x = (pt_a[0] + pt_b[0]) // 2
    mid_y = (pt_a[1] + pt_b[1]) // 2
    length = int(np.linalg.norm(np.array(pt_b) - np.array(pt_a)) * 1.1)
    rad = math.radians(angle_deg)
    dx = math.cos(rad) * length // 2
    dy = math.sin(rad) * length // 2
    start = (int(mid_x - dx), int(mid_y - dy))
    end   = (int(mid_x + dx), int(mid_y + dy))
    _dashed_line(img, start, end, CYAN, 1)


def _dashed_line(
    img: np.ndarray,
    pt1: Tuple[int, int],
    pt2: Tuple[int, int],
    color: Tuple[int, int, int],
    thickness: int,
    dash_length: int = 12,
    gap_length: int = 8,
) -> None:
    dist = np.linalg.norm(np.array(pt2) - np.array(pt1))
    if dist == 0:
        return
    steps = int(dist / (dash_length + gap_length))
    dx = (pt2[0] - pt1[0]) / max(dist, 1)
    dy = (pt2[1] - pt1[1]) / max(dist, 1)
    for i in range(steps + 1):
        s_dist = i * (dash_length + gap_length)
        e_dist = s_dist + dash_length
        sx = int(pt1[0] + dx * s_dist)
        sy = int(pt1[1] + dy * s_dist)
        ex = int(pt1[0] + dx * min(e_dist, dist))
        ey = int(pt1[1] + dy * min(e_dist, dist))
        cv2.line(img, (sx, sy), (ex, ey), color, thickness, cv2.LINE_AA)


def _draw_confidence_badge(img: np.ndarray, confidence: float) -> None:
    h, w = img.shape[:2]
    bar_w = 160
    bar_h = 22
    pad   = 12
    x0, y0 = w - bar_w - pad, pad

    filled_w = int(bar_w * confidence)
    bar_color = GREEN if confidence >= 0.7 else (ORANGE if confidence >= 0.4 else RED)

    cv2.rectangle(img, (x0, y0), (x0 + bar_w, y0 + bar_h), BLACK, -1)
    cv2.rectangle(img, (x0, y0), (x0 + filled_w, y0 + bar_h), bar_color, -1)
    cv2.rectangle(img, (x0, y0), (x0 + bar_w, y0 + bar_h), WHITE, 1)

    label = f"Conf: {confidence:.0%}"
    cv2.putText(
        img, label,
        (x0 + 4, y0 + bar_h - 5),
        cv2.FONT_HERSHEY_SIMPLEX, 0.52,
        WHITE, 1, cv2.LINE_AA,
    )
