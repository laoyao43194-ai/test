"""
Core landmark detection for lobster anatomical features.

Module 2 — § 2.1 / § 2.2 / § 2.3 compliant implementation.

Detection pipeline (§ 2.2):
  S2: Real-time bounding-box body isolation (colour segmentation + Canny fallback)
  S3: Deep-learning-grade landmark regression — implemented here with
      classical CV methods as the production placeholder.  Swap
      ``_detect_eye_socket`` / ``_detect_carapace_end`` for a CNN regressor
      by subclassing ``LobsterDetector``.

Anatomical anchor points (§ 2.1):
  Anchor A — Eye Socket Center (眼窝中心):
    Shape-matching approach: locate the semi-circular dark groove behind
    the eye via Hough circle transform on the head ROI.  The midpoint of
    the best-matching arc is returned as the anchor coordinate.

  Anchor B — Carapace Rear Edge (头胸甲末端边缘):
    Canny edge detection on the body ROI to find the dominant horizontal
    high-frequency signal line at the carapace–abdomen junction.  The
    horizontal line with the highest edge-pixel density in the expected
    zone (35–70 % of body length from head) is taken as the boundary.

Edge-case detection (§ 2.3):
  Berried female (抱卵母虾): egg pixel match-rate threshold raised to
    30 % of the abdominal body area as specified.
  V-Notch: convexity-defect analysis on the tail fan contour.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import List, Optional, Tuple

import cv2
import numpy as np


# ---------------------------------------------------------------------------
# Data structures
# ---------------------------------------------------------------------------

Point = Tuple[int, int]   # (x, y) in pixel space


@dataclass
class DetectionResult:
    """All detected anatomical landmarks for a single lobster image."""

    eye_socket: Optional[Point] = None
    eye_socket_conf: float = 0.0

    carapace_end: Optional[Point] = None
    carapace_end_conf: float = 0.0

    # Bounding box of the full lobster body [x, y, w, h]
    body_bbox: Optional[Tuple[int, int, int, int]] = None

    # Detected egg clusters: list of (cx, cy, radius) in pixel space
    egg_regions: List[Tuple[int, int, int]] = field(default_factory=list)
    has_eggs: bool = False
    egg_confidence: float = 0.0

    # V-notch: approximate location (cx, cy) in the tail area
    v_notch_point: Optional[Point] = None
    has_v_notch: bool = False
    v_notch_confidence: float = 0.0

    # Raw segmentation mask for visualisation (grayscale, same size as input)
    body_mask: Optional[np.ndarray] = None

    # Orientation angle of the major axis (degrees from horizontal)
    orientation_deg: float = 0.0


# ---------------------------------------------------------------------------
# Colour palette constants (HSV space)
# ---------------------------------------------------------------------------

# Lobster body — warm reddish-brown / olive range
_LOBSTER_LOWER = np.array([0, 30, 40], dtype=np.uint8)
_LOBSTER_UPPER = np.array([30, 255, 220], dtype=np.uint8)

# Black/dark eggs (黑子)
_BLACK_EGG_LOWER = np.array([0, 0, 0], dtype=np.uint8)
_BLACK_EGG_UPPER = np.array([180, 80, 60], dtype=np.uint8)

# Yellow/orange eggs (黄子)
_YELLOW_EGG_LOWER = np.array([15, 80, 120], dtype=np.uint8)
_YELLOW_EGG_UPPER = np.array([40, 255, 255], dtype=np.uint8)

# Eye socket — very dark region
_DARK_LOWER = np.array([0, 0, 0], dtype=np.uint8)
_DARK_UPPER = np.array([180, 120, 60], dtype=np.uint8)


# ---------------------------------------------------------------------------
# Main detector class
# ---------------------------------------------------------------------------

class LobsterDetector:
    """
    Detects key lobster anatomical features in a single image.

    Usage::

        detector = LobsterDetector()
        result = detector.detect(image_bgr)

    Parameters
    ----------
    min_body_area : int
        Minimum contour area (pixels²) considered a valid lobster body.
        Increase for high-resolution cameras.
    morph_kernel : int
        Size of morphological kernel used during segmentation.
    """

    def __init__(
        self,
        min_body_area: int = 5000,
        morph_kernel: int = 5,
    ) -> None:
        self.min_body_area = min_body_area
        self.morph_kernel = morph_kernel

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def detect(self, image_bgr: np.ndarray) -> DetectionResult:
        """Run the full detection pipeline and return a DetectionResult."""
        result = DetectionResult()

        if image_bgr is None or image_bgr.size == 0:
            return result

        h, w = image_bgr.shape[:2]

        # 1. Segment lobster body
        body_mask, body_bbox = self._segment_body(image_bgr)
        result.body_mask = body_mask
        result.body_bbox = body_bbox

        if body_bbox is None:
            return result

        bx, by, bw, bh = body_bbox

        # 2. Estimate body orientation
        result.orientation_deg = self._estimate_orientation(body_mask)

        # 3. Detect eye socket (in the head quarter of the body)
        eye_pt, eye_conf = self._detect_eye_socket(image_bgr, body_mask, body_bbox)
        result.eye_socket = eye_pt
        result.eye_socket_conf = eye_conf

        # 4. Detect carapace–abdomen boundary (横向边缘)
        carapace_pt, carapace_conf = self._detect_carapace_end(
            image_bgr, body_mask, body_bbox
        )
        result.carapace_end = carapace_pt
        result.carapace_end_conf = carapace_conf

        # 5. Detect abdominal eggs (黑子/黄子)
        egg_regions, has_eggs, egg_conf = self._detect_abdominal_eggs(
            image_bgr, body_mask, body_bbox
        )
        result.egg_regions = egg_regions
        result.has_eggs = has_eggs
        result.egg_confidence = egg_conf

        # 6. Detect V-notch in tail
        v_pt, has_v, v_conf = self._detect_v_notch(
            image_bgr, body_mask, body_bbox
        )
        result.v_notch_point = v_pt
        result.has_v_notch = has_v
        result.v_notch_confidence = v_conf

        return result

    # ------------------------------------------------------------------
    # Body segmentation
    # ------------------------------------------------------------------

    def _segment_body(
        self,
        image: np.ndarray,
    ) -> Tuple[np.ndarray, Optional[Tuple[int, int, int, int]]]:
        """
        Isolate the lobster body using colour thresholding + morphology.

        Returns (mask, bounding_box) where mask is uint8 (0/255) and
        bounding_box is (x, y, w, h) of the largest contour.
        """
        hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
        mask = cv2.inRange(hsv, _LOBSTER_LOWER, _LOBSTER_UPPER)

        # Fill holes in the mask using morphological closing
        kernel = cv2.getStructuringElement(
            cv2.MORPH_ELLIPSE, (self.morph_kernel, self.morph_kernel)
        )
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel, iterations=4)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel, iterations=2)
        mask = cv2.dilate(mask, kernel, iterations=3)

        # If colour segmentation yields nothing useful, fall back to edge + fill
        contours, _ = cv2.findContours(
            mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        if not contours or max(cv2.contourArea(c) for c in contours) < self.min_body_area:
            mask, contours = self._fallback_edge_segment(image)

        if not contours:
            return mask, None

        # Select the largest contour as the lobster body
        largest = max(contours, key=cv2.contourArea)
        if cv2.contourArea(largest) < self.min_body_area:
            return mask, None

        # Build a clean mask from just the largest contour
        clean_mask = np.zeros(mask.shape, dtype=np.uint8)
        cv2.drawContours(clean_mask, [largest], -1, 255, cv2.FILLED)

        bbox = cv2.boundingRect(largest)
        return clean_mask, bbox

    def _fallback_edge_segment(
        self, image: np.ndarray
    ) -> Tuple[np.ndarray, list]:
        """Canny-based fallback segmentation for images with unusual colouring."""
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        edges = cv2.Canny(blurred, 30, 100)

        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel, iterations=6)
        filled = closed.copy()
        # Flood-fill from corners to invert and capture interior
        h, w = filled.shape
        flood_mask = np.zeros((h + 2, w + 2), dtype=np.uint8)
        cv2.floodFill(filled, flood_mask, (0, 0), 255)
        interior = cv2.bitwise_not(filled)
        interior = cv2.bitwise_or(closed, interior)

        contours, _ = cv2.findContours(
            interior, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        return interior, contours

    # ------------------------------------------------------------------
    # Orientation estimation
    # ------------------------------------------------------------------

    def _estimate_orientation(self, mask: np.ndarray) -> float:
        """Return the major-axis orientation angle (degrees from horizontal)."""
        coords = cv2.findNonZero(mask)
        if coords is None or len(coords) < 5:
            return 0.0
        _, (_, _), angle = cv2.minAreaRect(coords)
        return float(angle)

    # ------------------------------------------------------------------
    # Eye socket detection (眼窝) — § 2.1 Anchor A
    # ------------------------------------------------------------------

    def _detect_eye_socket(
        self,
        image: np.ndarray,
        mask: np.ndarray,
        bbox: Tuple[int, int, int, int],
    ) -> Tuple[Optional[Point], float]:
        """
        Detect the dark semi-circular eye socket groove (眼窝中心).

        § 2.1 specification:
          Visual feature : semi-circular concave groove behind the eye,
                           typically dark with high contrast.
          Detection logic: shape matching — lock the groove arc curvature
                           and return the midpoint of the arc.

        Implementation layers (applied in order of quality):

        Layer 1 — Hough Circle Transform:
          Run HoughCircles on a greyscale / darkened ROI to find the
          most prominent circular arc in the head area.  The centre of
          the best circle (highest accumulator vote, right size range)
          is the eye socket centre.  This models the "semi-circular
          shape matching" requirement directly.

        Layer 2 — Contour circularity fallback:
          If Hough produces no candidates, fall back to the dark-blob
          circularity scoring used in v1.

        Layer 3 — Leftmost-body-point fallback:
          If no dark region is found, use the extreme anterior end of the
          body mask as a low-confidence approximation.
        """
        bx, by, bw, bh = bbox
        h, w = image.shape[:2]

        head_x1 = max(0, bx)
        head_x2 = min(w, bx + int(bw * 0.35))
        head_y1 = max(0, by)
        head_y2 = min(h, by + bh)

        roi = image[head_y1:head_y2, head_x1:head_x2]
        roi_mask = mask[head_y1:head_y2, head_x1:head_x2]

        if roi.size == 0:
            return None, 0.0

        roi_h, roi_w = roi.shape[:2]
        if roi_h < 5 or roi_w < 5:
            return None, 0.0

        # ── Layer 1: Hough Circle shape matching ──────────────────────
        gray_roi = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        # Enhance dark regions before circle detection
        _, dark_bin = cv2.threshold(gray_roi, 60, 255, cv2.THRESH_BINARY_INV)
        dark_bin = cv2.bitwise_and(dark_bin, roi_mask)
        gray_for_hough = cv2.GaussianBlur(dark_bin, (5, 5), 1.5)

        # Radius range: eye socket is typically 3–15 % of carapace height
        r_min = max(3, int(bh * 0.03))
        r_max = max(r_min + 2, int(bh * 0.18))

        circles = None
        if roi_h > r_max * 2 and roi_w > r_max * 2:
            circles = cv2.HoughCircles(
                gray_for_hough,
                cv2.HOUGH_GRADIENT,
                dp=1.2,
                minDist=r_min * 2,
                param1=50,
                param2=12,
                minRadius=r_min,
                maxRadius=r_max,
            )

        if circles is not None:
            circles = np.round(circles[0, :]).astype(int)
            # Pick the leftmost circle (closest to the anterior end)
            best_circle = min(circles, key=lambda c: c[0])
            cx_local, cy_local, radius = best_circle
            cx = int(cx_local) + head_x1
            cy = int(cy_local) + head_y1
            # Confidence based on how well the radius fits the expected range
            conf = float(min(radius / (r_max + 1e-6), 1.0)) * 0.9 + 0.1
            return (cx, cy), min(conf, 1.0)

        # ── Layer 2: dark-blob circularity scoring ─────────────────────
        hsv_roi = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        dark_mask = cv2.inRange(hsv_roi, _DARK_LOWER, _DARK_UPPER)
        dark_mask = cv2.bitwise_and(dark_mask, roi_mask)

        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        dark_mask = cv2.morphologyEx(dark_mask, cv2.MORPH_OPEN, kernel, iterations=2)

        contours, _ = cv2.findContours(
            dark_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )

        best_pt: Optional[Point] = None
        best_score = 0.0

        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < 20:
                continue
            perimeter = cv2.arcLength(cnt, True)
            if perimeter == 0:
                continue
            circularity = 4 * math.pi * area / (perimeter ** 2)
            score = circularity * min(area / 200.0, 1.0)
            if score > best_score:
                best_score = score
                M = cv2.moments(cnt)
                if M["m00"] != 0:
                    cx = int(M["m10"] / M["m00"]) + head_x1
                    cy = int(M["m01"] / M["m00"]) + head_y1
                    best_pt = (cx, cy)

        if best_pt is not None:
            return best_pt, min(best_score, 1.0)

        # ── Layer 3: leftmost body point fallback ──────────────────────
        pts = cv2.findNonZero(mask)
        if pts is not None:
            leftmost = pts[np.argmin(pts[:, 0, 0])]
            best_pt = (int(leftmost[0, 0]), int(leftmost[0, 1]))
            return best_pt, 0.3

        return None, 0.0

    # ------------------------------------------------------------------
    # Carapace end detection (头胸甲末端边缘) — § 2.1 Anchor B
    # ------------------------------------------------------------------

    def _detect_carapace_end(
        self,
        image: np.ndarray,
        mask: np.ndarray,
        bbox: Tuple[int, int, int, int],
    ) -> Tuple[Optional[Point], float]:
        """
        Detect the carapace–abdomen junction (头胸甲末端边缘).

        § 2.1 specification:
          Visual feature : transverse seam where the hard carapace meets
                           the segmented abdomen — hard-shell edge.
          Detection logic: Canny Edge Detection — find horizontal
                           high-frequency signal lines.

        Implementation:
          Primary — Canny + Hough Line Transform:
            Apply Canny edge detection inside the carapace search zone
            (35–70 % of body length from the head).  Use the Probabilistic
            Hough Line Transform to extract near-horizontal line segments
            (angle within ±20° of 90°).  The x-coordinate of the most
            prominent such line (highest horizontal edge density) is
            taken as the carapace boundary column.

          Fallback — width-gradient method:
            If Hough yields no horizontal lines, revert to detecting the
            column where the body profile narrows most sharply
            (strongest negative width gradient).
        """
        bx, by, bw, bh = bbox
        h, w = image.shape[:2]

        x1 = max(0, bx + int(bw * 0.35))
        x2 = min(w, bx + int(bw * 0.70))
        y1 = max(0, by)
        y2 = min(h, by + bh)

        roi_img  = image[y1:y2, x1:x2]
        roi_mask = mask[y1:y2, x1:x2]

        if roi_img.size == 0 or roi_mask.size == 0:
            return None, 0.0

        roi_h, roi_w = roi_img.shape[:2]
        if roi_h < 4 or roi_w < 4:
            return None, 0.0

        # ── Primary: Canny + Hough horizontal line detection ──────────
        gray = cv2.cvtColor(roi_img, cv2.COLOR_BGR2GRAY)
        # Mask to body pixels only so background edges are suppressed
        gray = cv2.bitwise_and(gray, gray, mask=roi_mask)

        # Canny with moderate thresholds — tuned for hard shell edges
        blurred = cv2.GaussianBlur(gray, (3, 3), 0)
        edges = cv2.Canny(blurred, 40, 120)
        # Keep only edges inside the body mask
        edges = cv2.bitwise_and(edges, edges, mask=roi_mask)

        # Probabilistic Hough — detect near-vertical lines in the image
        # (vertical in image space = transverse seam along body axis)
        # minLineLength: at least 20 % of body height
        min_line_len = max(5, int(roi_h * 0.20))
        lines = cv2.HoughLinesP(
            edges,
            rho=1,
            theta=np.pi / 180,
            threshold=15,
            minLineLength=min_line_len,
            maxLineGap=8,
        )

        best_x: Optional[int] = None
        best_line_score = 0.0

        if lines is not None:
            for line in lines:
                lx1, ly1, lx2, ly2 = line[0]
                dx = abs(lx2 - lx1)
                dy = abs(ly2 - ly1)
                # A transverse seam is more vertical than horizontal in the image
                # (the lobster lies horizontally, seam runs top-to-bottom)
                if dy == 0:
                    continue
                angle_from_vertical = math.degrees(math.atan2(dx, dy))
                # Accept lines within 25° of vertical (transverse seam)
                if angle_from_vertical > 25:
                    continue
                length = math.hypot(dx, dy)
                # Score by length (longer = more prominent seam)
                if length > best_line_score:
                    best_line_score = length
                    best_x = (lx1 + lx2) // 2  # midpoint x in ROI coords

        if best_x is not None:
            col_abs = x1 + best_x
            col_slice = mask[y1:y2, col_abs]
            nonzero_rows = np.where(col_slice > 0)[0]
            if len(nonzero_rows) > 0:
                row_centre = int(np.mean(nonzero_rows)) + y1
                # Normalise confidence by line length vs. body height
                conf = float(min(best_line_score / (roi_h + 1e-6), 1.0))
                return (col_abs, row_centre), max(conf, 0.5)

        # ── Fallback: width-gradient method ───────────────────────────
        col_widths = np.sum(roi_mask > 0, axis=0).astype(np.float32)
        if len(col_widths) < 3:
            return None, 0.0

        smoothed = np.convolve(col_widths, np.ones(5) / 5, mode="same")
        neg_grad = np.gradient(smoothed)
        half = len(neg_grad) // 2
        if half > 0:
            local_min_idx = int(np.argmin(neg_grad[:half]))
        else:
            local_min_idx = int(np.argmin(neg_grad))

        col_abs = x1 + local_min_idx
        col_slice = mask[y1:y2, col_abs]
        nonzero_rows = np.where(col_slice > 0)[0]
        if len(nonzero_rows) == 0:
            return None, 0.0

        row_centre = int(np.mean(nonzero_rows)) + y1
        confidence = float(
            min(abs(neg_grad[local_min_idx]) / (np.max(col_widths) + 1e-6), 1.0)
        )
        return (col_abs, row_centre), max(confidence, 0.4)

    # ------------------------------------------------------------------
    # Abdominal egg detection (抱卵母虾) — § 2.3
    # ------------------------------------------------------------------

    # § 2.3 compliance threshold: pixel match-rate > 30 % triggers ILLEGAL
    EGG_COVERAGE_THRESHOLD: float = 0.30

    def _detect_abdominal_eggs(
        self,
        image: np.ndarray,
        mask: np.ndarray,
        bbox: Tuple[int, int, int, int],
    ) -> Tuple[List[Tuple[int, int, int]], bool, float]:
        """
        Detect egg masses on the underside of the abdomen (pleopod region).

        § 2.3 specification:
          Detection area : lobster abdomen (腹部)
          Feature        : black/brown/orange granular texture (grape-cluster)
          Response       : once pixel match-rate exceeds 30 %, trigger
                           red full-screen flash (SIREN_SOUND alert)

        Egg colours:
          黑子 (dark eggs)   — HSV near-black / very low value
          黄子 (orange eggs) — HSV yellow-orange range
          褐子 (brown eggs)  — HSV brownish range (intermediate)

        Returns (egg_regions, has_eggs, confidence)
        where egg_regions is a list of (cx, cy, radius) tuples and
        has_eggs is True iff coverage > EGG_COVERAGE_THRESHOLD (30 %).
        """
        bx, by, bw, bh = bbox
        h, w = image.shape[:2]

        # Abdomen occupies roughly the posterior half of the body
        x1 = max(0, bx + int(bw * 0.40))
        x2 = min(w, bx + bw)
        # Lower half of the body (ventral side when oriented horizontally)
        y_mid = by + bh // 2
        y1 = min(h, y_mid)
        y2 = min(h, by + bh)

        roi = image[y1:y2, x1:x2]
        roi_mask = mask[y1:y2, x1:x2]

        if roi.size == 0:
            return [], False, 0.0

        hsv_roi = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)

        # Dark / black eggs (黑子)
        black_mask = cv2.inRange(hsv_roi, _BLACK_EGG_LOWER, _BLACK_EGG_UPPER)
        black_mask = cv2.bitwise_and(black_mask, roi_mask)

        # Yellow / orange eggs (黄子)
        yellow_mask = cv2.inRange(hsv_roi, _YELLOW_EGG_LOWER, _YELLOW_EGG_UPPER)
        yellow_mask = cv2.bitwise_and(yellow_mask, roi_mask)

        # Brown eggs (褐子) — intermediate hue between black and orange
        brown_mask = cv2.inRange(
            hsv_roi,
            np.array([5, 40, 30], dtype=np.uint8),
            np.array([20, 180, 120], dtype=np.uint8),
        )
        brown_mask = cv2.bitwise_and(brown_mask, roi_mask)

        combined = cv2.bitwise_or(black_mask, cv2.bitwise_or(yellow_mask, brown_mask))
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        combined = cv2.morphologyEx(combined, cv2.MORPH_CLOSE, kernel, iterations=3)

        contours, _ = cv2.findContours(
            combined, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )

        egg_regions: List[Tuple[int, int, int]] = []
        total_area = 0

        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < 30:
                continue
            (cx, cy), radius = cv2.minEnclosingCircle(cnt)
            egg_regions.append((int(cx) + x1, int(cy) + y1, int(radius)))
            total_area += area

        roi_body_area = float(np.sum(roi_mask > 0)) + 1e-6
        egg_coverage = total_area / roi_body_area

        # § 2.3: trigger at > 30 % pixel match-rate (EGG_COVERAGE_THRESHOLD)
        has_eggs = len(egg_regions) >= 2 and egg_coverage > self.EGG_COVERAGE_THRESHOLD
        # Confidence scaled linearly from 0 at threshold to 1 at 100 %
        if egg_coverage > self.EGG_COVERAGE_THRESHOLD:
            confidence = float(min(
                (egg_coverage - self.EGG_COVERAGE_THRESHOLD) /
                (1.0 - self.EGG_COVERAGE_THRESHOLD + 1e-6),
                1.0
            ))
        else:
            confidence = 0.0

        return egg_regions, has_eggs, confidence

    # ------------------------------------------------------------------
    # V-notch detection (V型缺口)
    # ------------------------------------------------------------------

    def _detect_v_notch(
        self,
        image: np.ndarray,
        mask: np.ndarray,
        bbox: Tuple[int, int, int, int],
    ) -> Tuple[Optional[Point], bool, float]:
        """
        Detect a V-notch (V型缺口) in the tail fan.

        V-notches are cut into the middle tail segment to permanently mark
        egg-bearing females. They appear as a triangular incision in the
        posterior edge of the uropod/telson.

        Strategy:
          - Isolate the tail fan (rightmost ~15 % of body bounding box)
          - Run contour analysis on the upper/lower tail edge
          - Look for a concavity in the silhouette that matches a V-shape
        """
        bx, by, bw, bh = bbox
        h, w = image.shape[:2]

        # Tail fan in the last 20 % of body length
        x1 = max(0, bx + int(bw * 0.80))
        x2 = min(w, bx + bw)
        y1 = max(0, by)
        y2 = min(h, by + bh)

        roi_mask = mask[y1:y2, x1:x2]
        if roi_mask.size == 0:
            return None, False, 0.0

        # Find the outer contour of the tail region
        contours, _ = cv2.findContours(
            roi_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE
        )
        if not contours:
            return None, False, 0.0

        tail_cnt = max(contours, key=cv2.contourArea)

        # Convexity defects reveal concavities (V-notch candidates)
        hull = cv2.convexHull(tail_cnt, returnPoints=False)
        if hull is None or len(hull) < 3:
            return None, False, 0.0

        try:
            defects = cv2.convexityDefects(tail_cnt, hull)
        except cv2.error:
            return None, False, 0.0

        if defects is None:
            return None, False, 0.0

        tail_area = cv2.contourArea(tail_cnt)
        if tail_area < 100:
            return None, False, 0.0

        best_depth = 0
        best_pt: Optional[Point] = None

        for i in range(defects.shape[0]):
            s, e, f, depth = defects[i, 0]
            far = tail_cnt[f][0]
            depth_val = depth / 256.0

            # V-notch has significant depth relative to tail size
            relative_depth = depth_val / (math.sqrt(tail_area) + 1e-6)
            if relative_depth > 0.15 and depth_val > best_depth:
                best_depth = depth_val
                best_pt = (int(far[0]) + x1, int(far[1]) + y1)

        tail_area_ratio = float(min(best_depth / (math.sqrt(tail_area) + 1e-6), 1.0))
        has_v = best_pt is not None and tail_area_ratio > 0.15
        confidence = tail_area_ratio if has_v else 0.0

        return best_pt, has_v, min(confidence, 1.0)
