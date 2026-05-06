"""
Lobster body segmentation.

Isolates the lobster from background so downstream detectors
can constrain their search regions and avoid false positives.
"""

from __future__ import annotations

from typing import Optional, Tuple

import cv2
import numpy as np

from .models import BodyInfo


# HSV colour ranges that cover common lobster appearances.
# Note: live lobsters have a minimum saturation ~30 so we exclude
# near-achromatic grey/white backgrounds.
_HSV_RANGES: list[Tuple[np.ndarray, np.ndarray]] = [
    # Live lobsters: dark greenish-brown / olive-black (moderate saturation)
    (np.array([0,   25,  10]),  np.array([100, 200,  90])),
    # Very dark / almost black shell (low saturation but very low value)
    (np.array([0,    0,   0]),  np.array([180, 100,  45])),
    # Cooked / orange-red
    (np.array([0,  100, 100]),  np.array([20,  255, 255])),
    # Reddish-brown (some species / certain lighting)
    (np.array([5,   50,  50]),  np.array([25,  255, 200])),
]

_MORPH_KERNEL = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
_MORPH_KERNEL_SM = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))


class LobsterBodySegmenter:
    """
    Segments the lobster body from its background using HSV colour
    thresholding followed by morphological cleanup and contour selection.
    """

    def __init__(self, min_area_ratio: float = 0.02):
        """
        Args:
            min_area_ratio: Minimum lobster area as a fraction of the total
                            frame area.  Detections smaller than this are
                            discarded as noise.
        """
        self.min_area_ratio = min_area_ratio

    # ── Public API ────────────────────────────────────────────────────────────

    def segment(self, frame: np.ndarray) -> BodyInfo:
        """
        Detect the lobster body in *frame* and return a :class:`BodyInfo`.

        If no sufficiently large object is found, an empty ``BodyInfo``
        (``detected == False``) is returned so callers can degrade gracefully.
        """
        h, w = frame.shape[:2]
        min_area = self.min_area_ratio * h * w

        # Build a combined foreground mask from all colour ranges
        mask = self._colour_mask(frame)

        # Morphological cleanup: close small gaps, remove speckle
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, _MORPH_KERNEL, iterations=2)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN,  _MORPH_KERNEL_SM, iterations=1)

        # Find contours
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            return BodyInfo()

        # Keep only sufficiently large contours; pick the largest
        valid = [c for c in contours if cv2.contourArea(c) >= min_area]
        if not valid:
            # Relax requirement and just take the largest overall
            valid = contours
        lobster_contour = max(valid, key=cv2.contourArea)

        # Filled body mask
        body_mask = np.zeros((h, w), dtype=np.uint8)
        cv2.drawContours(body_mask, [lobster_contour], -1, 255, cv2.FILLED)

        # Oriented bounding rect (angle, centre, dimensions)
        rect = cv2.minAreaRect(lobster_contour)
        bbox_plain = cv2.boundingRect(lobster_contour)  # (x, y, w, h)
        angle_deg = rect[2]  # −90..0 degrees from cv2

        head_tip, tail_tip = self._find_head_tail(lobster_contour, angle_deg)

        confidence = min(cv2.contourArea(lobster_contour) / (h * w * 0.15), 1.0)

        return BodyInfo(
            mask=body_mask,
            contour=lobster_contour,
            bbox=bbox_plain,
            angle_deg=angle_deg,
            head_end=head_tip,
            tail_end=tail_tip,
            confidence=confidence,
        )

    # ── Internal helpers ──────────────────────────────────────────────────────

    def _colour_mask(self, frame: np.ndarray) -> np.ndarray:
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        combined = np.zeros(frame.shape[:2], dtype=np.uint8)
        for lower, upper in _HSV_RANGES:
            m = cv2.inRange(hsv, lower, upper)
            combined = cv2.bitwise_or(combined, m)
        return combined

    def _find_head_tail(
        self,
        contour: np.ndarray,
        angle_deg: float,
    ) -> Tuple[Optional[Tuple[int, int]], Optional[Tuple[int, int]]]:
        """
        Identify the head (anterior) and tail ends of the lobster.

        Strategy: the cephalothorax is always the widest part of the body
        and lies at the anterior end.  We compute the column-by-column
        cross-section profile and locate the x position of maximum width
        (widest_x).  Since the cephalothorax is anterior, widest_x will be
        closer to the head end than to the tail end.  The tip on the same
        side as widest_x is the head; the opposite tip is the tail.

        Falls back to a contour-projection heuristic if the mask is unavailable.
        """
        pts = contour.reshape(-1, 2).astype(np.float32)

        # Bounding extent in x
        x_min = int(pts[:, 0].min())
        x_max = int(pts[:, 0].max())
        if x_max <= x_min:
            return None, None

        mid_x = (x_min + x_max) / 2.0

        # ── Width-profile peak approach ───────────────────────────────────────
        # Compute a temporary filled mask from the contour and measure width
        x_span = x_max - x_min + 1
        y_min  = int(pts[:, 1].min())
        y_max  = int(pts[:, 1].max())
        y_span = y_max - y_min + 1
        if x_span > 0 and y_span > 0:
            local_mask = np.zeros((y_span, x_span), dtype=np.uint8)
            shifted    = contour.copy()
            shifted[:, :, 0] -= x_min
            shifted[:, :, 1] -= y_min
            cv2.drawContours(local_mask, [shifted], -1, 255, cv2.FILLED)

            col_widths = (local_mask > 0).sum(axis=0).astype(float)
            # Smooth to remove noise
            kernel_len = max(3, len(col_widths) // 20)
            col_widths_sm = np.convolve(col_widths, np.ones(kernel_len) / kernel_len, mode="same")
            widest_col = int(np.argmax(col_widths_sm))
            widest_x   = widest_col + x_min
        else:
            widest_x = x_min

        # Determine which end is the head: the end CLOSER to widest_x
        # (the cephalothorax max-width lies near the head, not the tail)
        head_on_left = widest_x < mid_x

        # ── Tip centres ───────────────────────────────────────────────────────
        threshold  = 0.06  # outermost 6 % → tip cluster
        span       = x_max - x_min
        left_mask  = pts[:, 0] <= (x_min + span * threshold)
        right_mask = pts[:, 0] >= (x_max - span * threshold)

        left_pts   = pts[left_mask]
        right_pts  = pts[right_mask]

        left_centre  = left_pts.mean(axis=0)  if len(left_pts)  > 0 else pts.mean(axis=0)
        right_centre = right_pts.mean(axis=0) if len(right_pts) > 0 else pts.mean(axis=0)

        if head_on_left:
            head = tuple(left_centre.astype(int).tolist())
            tail = tuple(right_centre.astype(int).tolist())
        else:
            head = tuple(right_centre.astype(int).tolist())
            tail = tuple(left_centre.astype(int).tolist())

        return head, tail
