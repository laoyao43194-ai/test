"""
Eye-socket (orbital notch) detector.

Anchor point A in the carapace measurement.

The eye socket is the V-shaped or circular notch where the eyestalk
inserts into the anterior-dorsal surface of the cephalothorax.  In a
top-down image it appears as a pair of dark circular shadows near the
front of the head.

Detection strategies (applied in order, first success wins):
  1. HoughCircles on CLAHE-enhanced inverted-grayscale, constrained to the
     head-region ROI.
  2. SimpleBlobDetector for dark, roughly-circular blobs.
  3. Darkest-local-minimum fallback: find the darkest connected region in
     the head ROI.
"""

from __future__ import annotations

from typing import List, Optional, Tuple

import cv2
import numpy as np

from .models import BodyInfo, DetectionPoint


class EyeSocketDetector:
    """Detects the eye-socket (orbital notch) anchor point."""

    # Fraction of body length that is the "head region" from the head tip
    HEAD_ROI_FRACTION: float = 0.35

    # HoughCircles parameters – tuned for typical lobster eye socket sizes
    HOUGH_DP            = 1.2
    HOUGH_MIN_DIST      = 12
    HOUGH_PARAM1        = 55   # Canny upper threshold
    HOUGH_PARAM2        = 22   # accumulator threshold (lower → more circles)
    HOUGH_MIN_RADIUS    = 4
    HOUGH_MAX_RADIUS    = 38

    def __init__(self, head_roi_fraction: float = HEAD_ROI_FRACTION):
        self.head_roi_fraction = head_roi_fraction

    # ── Public API ────────────────────────────────────────────────────────────

    def detect(
        self,
        frame: np.ndarray,
        body: Optional[BodyInfo] = None,
    ) -> Optional[DetectionPoint]:
        """
        Locate the eye-socket anchor point in *frame*.

        Returns a :class:`DetectionPoint` or ``None`` if nothing plausible
        could be found.
        """
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        enhanced = self._enhance(gray)

        head_mask = self._build_head_mask(frame.shape[:2], body)

        # Strategy 1 – Hough Circles
        result = self._hough_circles(enhanced, head_mask)
        if result:
            best = self._select_best(result, body, frame.shape[:2])
            if best:
                return best

        # Strategy 2 – Blob detector
        result = self._blob_detector(enhanced, head_mask)
        if result:
            best = self._select_best(result, body, frame.shape[:2])
            if best:
                return best

        # Strategy 3 – Darkest local minimum in head ROI
        result = self._darkest_region(enhanced, head_mask)
        if result:
            return result

        return None

    # ── Image pre-processing ──────────────────────────────────────────────────

    @staticmethod
    def _enhance(gray: np.ndarray) -> np.ndarray:
        """CLAHE + light blur for better circle edge contrast."""
        clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        return cv2.GaussianBlur(enhanced, (7, 7), 1.5)

    # ── Head-region mask ──────────────────────────────────────────────────────

    def _build_head_mask(
        self,
        shape: Tuple[int, int],
        body: Optional[BodyInfo],
    ) -> np.ndarray:
        """
        Return a binary mask covering only the head region.

        If body information is available the mask is constructed from the
        head-end position and body bounding box.  Otherwise the full left
        third of the frame is used as a generous fallback.
        """
        h, w = shape
        mask = np.zeros((h, w), dtype=np.uint8)

        if body and body.detected and body.head_end and body.bbox:
            bx, by, bw, bh = body.bbox
            hx, hy = body.head_end
            head_len = int(bw * self.head_roi_fraction)

            # Determine which side of the bounding box the head is on
            if hx < bx + bw // 2:
                roi_x1 = max(0, bx - 5)
                roi_x2 = min(w, bx + head_len)
            else:
                roi_x1 = max(0, bx + bw - head_len)
                roi_x2 = min(w, bx + bw + 5)

            roi_y1 = max(0, by - 5)
            roi_y2 = min(h, by + bh + 5)
            mask[roi_y1:roi_y2, roi_x1:roi_x2] = 255

            # Intersect with body mask so we only look inside the shell
            if body.mask is not None:
                mask = cv2.bitwise_and(mask, body.mask)
        else:
            # Generous fallback: left half of the frame
            mask[:, : w // 2] = 255

        return mask

    # ── Strategy 1: Hough Circles ─────────────────────────────────────────────

    def _hough_circles(
        self,
        enhanced: np.ndarray,
        mask: np.ndarray,
    ) -> List[DetectionPoint]:
        """Detect circles on the inverted enhanced image (dark → bright)."""
        inverted = cv2.bitwise_not(enhanced)
        masked = cv2.bitwise_and(inverted, inverted, mask=mask)

        circles = cv2.HoughCircles(
            masked,
            cv2.HOUGH_GRADIENT,
            dp=self.HOUGH_DP,
            minDist=self.HOUGH_MIN_DIST,
            param1=self.HOUGH_PARAM1,
            param2=self.HOUGH_PARAM2,
            minRadius=self.HOUGH_MIN_RADIUS,
            maxRadius=self.HOUGH_MAX_RADIUS,
        )
        if circles is None:
            return []

        results: List[DetectionPoint] = []
        for x, y, r in np.round(circles[0]).astype(int):
            # Verify the centre is inside the mask
            if mask[y, x] == 0:
                continue
            # Confidence based on darkness at the circle centre
            darkness = 1.0 - enhanced[y, x] / 255.0
            results.append(DetectionPoint(x=int(x), y=int(y), confidence=0.5 + darkness * 0.4, radius=int(r)))
        return results

    # ── Strategy 2: Blob Detector ─────────────────────────────────────────────

    def _blob_detector(
        self,
        enhanced: np.ndarray,
        mask: np.ndarray,
    ) -> List[DetectionPoint]:
        """Detect dark circular blobs using SimpleBlobDetector."""
        params = cv2.SimpleBlobDetector_Params()
        params.filterByColor = True
        params.blobColor = 0         # dark blobs
        params.filterByArea = True
        params.minArea = 30
        params.maxArea = 3_500
        params.filterByCircularity = True
        params.minCircularity = 0.45
        params.filterByConvexity = True
        params.minConvexity = 0.70
        params.filterByInertia = True
        params.minInertiaRatio = 0.30

        detector = cv2.SimpleBlobDetector_create(params)
        keypoints = detector.detect(enhanced)

        results: List[DetectionPoint] = []
        for kp in keypoints:
            ix, iy = int(kp.pt[0]), int(kp.pt[1])
            if 0 <= iy < mask.shape[0] and 0 <= ix < mask.shape[1]:
                if mask[iy, ix] > 0:
                    conf = min(kp.size / 20.0, 1.0) * 0.75
                    results.append(DetectionPoint(x=ix, y=iy, confidence=conf, radius=int(kp.size / 2)))
        return results

    # ── Strategy 3: Darkest region fallback ───────────────────────────────────

    @staticmethod
    def _darkest_region(
        enhanced: np.ndarray,
        mask: np.ndarray,
    ) -> Optional[DetectionPoint]:
        """
        Find the darkest connected region within the head mask.
        This is a coarse fallback when circle-based approaches fail.
        """
        roi = cv2.bitwise_and(enhanced, enhanced, mask=mask)
        # Invert so darkest → brightest
        inv = cv2.bitwise_not(roi)
        # Blank out pixels outside the mask
        inv[mask == 0] = 0

        # Threshold at the 95th percentile of in-mask pixel brightness
        in_mask_pixels = inv[mask > 0]
        if len(in_mask_pixels) == 0:
            return None
        threshold = int(np.percentile(in_mask_pixels, 95))
        if threshold < 20:
            return None

        _, binary = cv2.threshold(inv, threshold, 255, cv2.THRESH_BINARY)
        contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            return None

        best = max(contours, key=cv2.contourArea)
        M = cv2.moments(best)
        if M["m00"] == 0:
            return None
        cx = int(M["m10"] / M["m00"])
        cy = int(M["m01"] / M["m00"])
        return DetectionPoint(x=cx, y=cy, confidence=0.30)

    # ── Selection logic ───────────────────────────────────────────────────────

    @staticmethod
    def _select_best(
        candidates: List[DetectionPoint],
        body: Optional[BodyInfo],
        shape: Tuple[int, int],
    ) -> Optional[DetectionPoint]:
        """
        Given a list of candidate points, choose the one most likely to be
        the eye socket:

        * Prefer points closer to the head tip (if known).
        * Break ties by confidence.
        """
        if not candidates:
            return None
        if len(candidates) == 1:
            return candidates[0]

        h, w = shape

        if body and body.head_end:
            hx, hy = body.head_end
            def score(pt: DetectionPoint) -> float:
                dist = pt.distance_to(DetectionPoint(hx, hy))
                normalised_dist = dist / max(w, h)
                return pt.confidence - normalised_dist * 0.5
        else:
            def score(pt: DetectionPoint) -> float:
                return pt.confidence

        return max(candidates, key=score)
