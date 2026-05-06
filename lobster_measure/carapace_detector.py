"""
Carapace-end (cephalothorax/abdomen junction) detector.

Anchor point B in the carapace measurement.

The carapace end is the transverse groove separating the large smooth
cephalothorax shell from the segmented abdomen.  Seen from above, the
groove is a line that runs **across** (perpendicular to) the body axis.

For a lobster lying horizontally in the frame the grove is a near-vertical
line.  For a vertical lobster it is near-horizontal.  The detector adapts
to the body orientation when body info is available.

Detection strategies (applied in order, first success wins):
  1. HoughLinesP on Canny edges, filtered for lines close to the
     perpendicular of the body axis (default: near-vertical, ±25°).
  2. Transverse Sobel-gradient column scan: compute the gradient
     perpendicular to the body axis and find the peak column.
  3. Body-width transverse scan: scan body-mask slices perpendicular to
     the major axis and find the steepest change in cross-section.
"""

from __future__ import annotations

import math
from typing import List, Optional, Tuple

import cv2
import numpy as np

from .models import BodyInfo, DetectionPoint


# Maximum deviation from perpendicular to body axis to accept a line (degrees)
_MAX_ANGLE_DEG = 25.0


class CarapaceEndDetector:
    """Detects the carapace/abdomen boundary anchor point."""

    # The carapace occupies roughly the anterior 45–60 % of body length.
    # We search for the junction in this posterior window of the carapace.
    SEARCH_START_FRACTION: float = 0.25   # ignore first 25 % (head region)
    SEARCH_END_FRACTION:   float = 0.75   # ignore last 25 % (pure abdomen)

    def __init__(
        self,
        search_start: float = SEARCH_START_FRACTION,
        search_end:   float = SEARCH_END_FRACTION,
    ):
        self.search_start = search_start
        self.search_end   = search_end

    # ── Public API ────────────────────────────────────────────────────────────

    def detect(
        self,
        frame:      np.ndarray,
        body:       Optional[BodyInfo]  = None,
        eye_socket: Optional[DetectionPoint] = None,
    ) -> Optional[DetectionPoint]:
        """
        Locate the carapace-end anchor point in *frame*.

        *eye_socket* is used when available to restrict the search to
        positions posterior (further from the head) to the eye socket.
        """
        gray       = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        enhanced   = self._enhance(gray)
        edges      = cv2.Canny(enhanced, 40, 120)
        body_angle = self._body_axis_angle(body)

        search_mask = self._build_search_mask(frame.shape[:2], body, eye_socket)

        # Strategy 1 – Hough Lines (perpendicular to body axis)
        result = self._hough_lines(edges, search_mask, body_angle)
        if result:
            best = self._select_best(result, body, eye_socket, frame.shape[:2])
            if best:
                return best

        # Strategy 2 – Transverse Sobel gradient column scan
        result = self._sobel_peak(enhanced, search_mask, body, body_angle)
        if result:
            return result

        # Strategy 3 – Body-width transverse scan
        if body and body.mask is not None:
            result = self._width_change_scan(body, eye_socket, frame.shape[:2])
            if result:
                return result

        return None

    # ── Image enhancement ─────────────────────────────────────────────────────

    @staticmethod
    def _enhance(gray: np.ndarray) -> np.ndarray:
        clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        return cv2.GaussianBlur(enhanced, (5, 5), 1.0)

    # ── Search-region mask ────────────────────────────────────────────────────

    def _build_search_mask(
        self,
        shape:      Tuple[int, int],
        body:       Optional[BodyInfo],
        eye_socket: Optional[DetectionPoint],
    ) -> np.ndarray:
        h, w = shape
        mask = np.zeros((h, w), dtype=np.uint8)

        if body and body.detected and body.bbox:
            bx, by, bw, bh = body.bbox
            x1 = bx + int(bw * self.search_start)
            x2 = bx + int(bw * self.search_end)

            # If the eye socket is known, restrict to posterior side
            if eye_socket is not None:
                eye_x = eye_socket.x
                body_centre_x = bx + bw // 2
                if eye_x < body_centre_x:
                    # Eye is on the left → carapace end is to the right of the eye
                    x1 = max(x1, eye_x + 10)
                else:
                    # Eye is on the right → carapace end is to the left of the eye
                    x2 = min(x2, eye_x - 10)

            mask[by: by + bh, max(0, x1): min(w, x2)] = 255

            if body.mask is not None:
                mask = cv2.bitwise_and(mask, body.mask)
        else:
            # Fallback: middle third of the frame
            mask[:, w // 3: 2 * w // 3] = 255
            # Bias towards posterior side if eye known
            if eye_socket is not None:
                if eye_socket.x < w // 2:
                    mask[:, : eye_socket.x] = 0
                else:
                    mask[:, eye_socket.x:] = 0

        return mask

    # ── Body-axis angle helper ────────────────────────────────────────────────

    @staticmethod
    def _body_axis_angle(body: Optional[BodyInfo]) -> float:
        """
        Return the body major-axis angle in degrees (0° = horizontal right).

        Falls back to 0° (horizontal) when no body information is available.
        """
        if body and body.detected and body.contour is not None:
            rect = cv2.minAreaRect(body.contour)
            _, (w, h), angle = rect
            # minAreaRect returns angle in [-90, 0]; normalise to body direction
            if w < h:
                angle += 90
            return float(angle)
        return 0.0  # default: lobster lies horizontally

    # ── Strategy 1: Hough Lines (transverse to body axis) ────────────────────

    def _hough_lines(
        self,
        edges:       np.ndarray,
        search_mask: np.ndarray,
        body_angle:  float = 0.0,
    ) -> List[DetectionPoint]:
        """
        Detect lines PERPENDICULAR to the body axis (= transverse groove).

        For a horizontal lobster (body_angle ≈ 0°) this means vertical lines
        (image angle ≈ 90°).
        """
        masked_edges = cv2.bitwise_and(edges, edges, mask=search_mask)

        lines = cv2.HoughLinesP(
            masked_edges,
            rho=1,
            theta=np.pi / 180,
            threshold=30,
            minLineLength=15,
            maxLineGap=18,
        )
        if lines is None:
            return []

        # Target image angle: 90° + body_angle (perpendicular to body axis)
        target_angle = 90.0 + body_angle

        results: List[DetectionPoint] = []
        for line in lines:
            x1, y1, x2, y2 = line[0]
            # Angle of this line segment in degrees
            seg_angle = math.degrees(math.atan2(y2 - y1, x2 - x1)) % 180
            # Angular distance from target (modular, 0–90 range)
            diff = abs((seg_angle - target_angle % 180 + 90) % 180 - 90)
            if diff > _MAX_ANGLE_DEG:
                continue
            length = math.hypot(x2 - x1, y2 - y1)
            mid_x  = (x1 + x2) // 2
            mid_y  = (y1 + y2) // 2
            conf   = min(length / 50.0, 1.0) * 0.88
            results.append(DetectionPoint(x=mid_x, y=mid_y, confidence=conf, radius=int(length // 2)))
        return results

    # ── Strategy 2: Transverse Sobel gradient column scan ────────────────────

    def _sobel_peak(
        self,
        enhanced:    np.ndarray,
        search_mask: np.ndarray,
        body:        Optional[BodyInfo],
        body_angle:  float = 0.0,
    ) -> Optional[DetectionPoint]:
        """
        For a lobster lying roughly horizontally, scan each column and find
        the one whose vertical extent has the strongest transverse (sobelx)
        gradient – that is the carapace/abdomen groove column.
        """
        # sobelx detects changes in the horizontal direction → vertical edges
        sobelx = cv2.Sobel(enhanced, cv2.CV_64F, 1, 0, ksize=5)
        sobely = cv2.Sobel(enhanced, cv2.CV_64F, 0, 1, ksize=5)

        # Favour edges aligned with the body axis normal (perpendicular direction)
        # For a horizontal lobster: sobelx dominates; for a vertical one: sobely.
        ax = math.cos(math.radians(body_angle + 90))  # perpendicular to body axis
        ay = math.sin(math.radians(body_angle + 90))
        edge_strength = np.abs(ax * sobelx + ay * sobely)

        # Zero out pixels outside search region
        edge_strength[search_mask == 0] = 0.0

        # Column-sum profile
        col_profile = edge_strength.sum(axis=0)
        if col_profile.max() < 1:
            return None

        profile_smooth = np.convolve(col_profile, np.ones(9) / 9, mode="same")
        # Zero out columns outside search mask entirely
        mask_cols = search_mask.sum(axis=0)
        profile_smooth[mask_cols == 0] = 0.0

        peak_x = int(np.argmax(profile_smooth))

        # Vertical centre of the body at peak_x
        valid_rows = np.where(search_mask[:, peak_x] > 0)[0]
        if len(valid_rows) == 0:
            return None
        peak_y = int(valid_rows.mean())

        conf = min(profile_smooth[peak_x] / max(enhanced.shape[0] * 8.0, 1), 1.0) * 0.68
        return DetectionPoint(x=peak_x, y=peak_y, confidence=conf)

    # ── Strategy 3: Body-width transverse scan ────────────────────────────────

    def _width_change_scan(
        self,
        body:        BodyInfo,
        eye_socket:  Optional[DetectionPoint],
        shape:       Tuple[int, int],
    ) -> Optional[DetectionPoint]:
        """
        Scan the body mask column by column and find where the vertical
        extent (width in the y direction) changes most sharply.  That
        transition marks the carapace/abdomen boundary.
        """
        mask = body.mask
        h, w = mask.shape[:2]
        bx, by, bw, bh = body.bbox

        x_start = bx + int(bw * self.search_start)
        x_end   = bx + int(bw * self.search_end)
        if eye_socket:
            mid = bx + bw // 2
            if eye_socket.x < mid:
                x_start = max(x_start, eye_socket.x + 5)
            else:
                x_end = min(x_end, eye_socket.x - 5)

        widths = []
        for x in range(max(0, x_start), min(w, x_end)):
            col = mask[:, x]
            ys = np.where(col > 0)[0]
            widths.append(int(ys.max() - ys.min()) if len(ys) > 1 else 0)

        if len(widths) < 3:
            return None

        widths_arr = np.array(widths, dtype=float)
        diffs = np.abs(np.diff(widths_arr))
        # Smooth to avoid noise spikes
        diffs_smooth = np.convolve(diffs, np.ones(5) / 5, mode="same")
        peak_idx = int(np.argmax(diffs_smooth))
        peak_x   = x_start + peak_idx

        # Vertical centre of the body at that x position
        col = mask[:, peak_x]
        ys = np.where(col > 0)[0]
        peak_y = int(ys.mean()) if len(ys) > 0 else h // 2

        conf = min(float(diffs_smooth[peak_idx]) / bh, 1.0) * 0.55
        return DetectionPoint(x=peak_x, y=peak_y, confidence=conf)

    # ── Selection logic ───────────────────────────────────────────────────────

    @staticmethod
    def _select_best(
        candidates: List[DetectionPoint],
        body:       Optional[BodyInfo],
        eye_socket: Optional[DetectionPoint],
        shape:      Tuple[int, int],
    ) -> Optional[DetectionPoint]:
        """
        Pick the best carapace-end candidate:

        * Must be posterior to the eye socket (if known).
        * Prefer longer lines (higher confidence).
        * Prefer the point closest to the expected carapace-midpoint.
        """
        if not candidates:
            return None

        h, w = shape

        # Filter out anything anterior to (or too close to) the eye socket
        valid = candidates
        if eye_socket:
            body_mid = w // 2
            if eye_socket.x < body_mid:
                valid = [p for p in candidates if p.x > eye_socket.x + 5]
            else:
                valid = [p for p in candidates if p.x < eye_socket.x - 5]
        if not valid:
            valid = candidates  # relax if all filtered

        return max(valid, key=lambda p: p.confidence)
