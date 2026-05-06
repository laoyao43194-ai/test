"""
detector.py
-----------
Two-stage detection pipeline:

  Stage 1 – YOLOv8-seg  →  lobster instance mask
  Stage 2 – Geometric / heuristic landmark extraction
             →  Eye Socket (眼窝) & Carapace End (头胸甲边缘)

The landmarks are computed from the mask contour using anatomical geometry:

  • Eye Socket  : The anterior (head) tip of the carapace. Identified as the
                  contour vertex that maximises distance along the principal
                  axis towards the narrow rostral end, filtered by being in
                  the top-30 % (by PCA projection) of the body axis.

  • Carapace End: The posterior boundary of the carapace – the widest
                  cross-sectional "waist" line, which marks where the
                  abdomen (tail) joins the cephalothorax.  We find the
                  transverse position of maximum body width and project it
                  onto the principal axis.

Both landmarks are returned as (x, y) integer pixel coordinates in the
original frame space.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Public types
# ---------------------------------------------------------------------------

Point = Tuple[int, int]  # (x, y) pixel coordinate


@dataclass
class DetectionResult:
    """Raw output from the detector before any calibration."""

    eye_socket: Point
    carapace_end: Point
    mask: np.ndarray          # binary uint8, same H×W as input frame
    bbox: Tuple[int, int, int, int]  # x1, y1, x2, y2 in frame coords
    confidence: float
    body_axis_angle_deg: float  # orientation of the lobster in the frame


# ---------------------------------------------------------------------------
# YOLO-backed detector
# ---------------------------------------------------------------------------

_DEFAULT_MODEL = "yolov8n-seg.pt"   # nano seg model – auto-downloaded on first run


class LobsterDetector:
    """
    Detects a lobster in a BGR frame and returns anatomical landmark points.

    Parameters
    ----------
    model_path : str | Path, optional
        Path to a custom-trained YOLOv8-seg `.pt` file.  If omitted the
        pre-trained COCO nano-seg model is used as a fallback (class 'lobster'
        is not in COCO; the fallback relies on the contour-only path).
    lobster_class_id : int | None
        YOLO class id for 'lobster' in your custom model.  Set to ``None``
        when using the COCO fallback (largest detected segment is assumed).
    conf_threshold : float
        Minimum detection confidence to accept.
    device : str
        Torch device string ('cpu', 'cuda', 'mps').
    """

    def __init__(
        self,
        model_path: Optional[str | Path] = None,
        lobster_class_id: Optional[int] = None,
        conf_threshold: float = 0.30,
        device: str = "cpu",
    ) -> None:
        self._conf = conf_threshold
        self._class_id = lobster_class_id
        self._model = None
        self._device = device

        try:
            from ultralytics import YOLO  # type: ignore

            path = str(model_path) if model_path else _DEFAULT_MODEL
            self._model = YOLO(path)
            logger.info("Loaded YOLO model: %s", path)
        except Exception as exc:  # pragma: no cover
            logger.warning(
                "Could not load YOLO model (%s). "
                "Falling back to contour-only detection.",
                exc,
            )

    # ------------------------------------------------------------------
    # Public entry point
    # ------------------------------------------------------------------

    def detect(self, frame: np.ndarray) -> Optional[DetectionResult]:
        """
        Detect the lobster in *frame* and return landmark coordinates.

        Parameters
        ----------
        frame : np.ndarray
            BGR uint8 image (H, W, 3).

        Returns
        -------
        DetectionResult | None
            ``None`` when no lobster is found with sufficient confidence.
        """
        if frame is None or frame.ndim != 3:
            raise ValueError("frame must be a 3-channel BGR numpy array")

        mask, bbox, confidence = self._get_mask(frame)
        if mask is None:
            logger.debug("No lobster mask produced.")
            return None

        return self._extract_landmarks(mask, bbox, confidence)

    # ------------------------------------------------------------------
    # Stage 1 – mask acquisition
    # ------------------------------------------------------------------

    def _get_mask(
        self, frame: np.ndarray
    ) -> Tuple[Optional[np.ndarray], Optional[tuple], float]:
        """Return (binary_mask, bbox, confidence) or (None, None, 0)."""
        if self._model is not None:
            return self._yolo_mask(frame)
        return self._heuristic_mask(frame)

    def _yolo_mask(
        self, frame: np.ndarray
    ) -> Tuple[Optional[np.ndarray], Optional[tuple], float]:
        results = self._model.predict(
            frame,
            conf=self._conf,
            device=self._device,
            verbose=False,
        )
        result = results[0]
        if result.masks is None or len(result.masks) == 0:
            logger.debug("YOLO found no masks; switching to heuristic.")
            return self._heuristic_mask(frame)

        boxes = result.boxes
        masks_data = result.masks.data.cpu().numpy()  # (N, H, W) float32 0-1
        confs = boxes.conf.cpu().numpy()
        cls_ids = boxes.cls.cpu().numpy().astype(int)

        # Pick the best matching detection
        best_idx = self._pick_best(cls_ids, confs, masks_data)
        if best_idx is None:
            return self._heuristic_mask(frame)

        raw_mask = masks_data[best_idx]
        # Resize mask to original frame dimensions
        h, w = frame.shape[:2]
        mask_resized = cv2.resize(raw_mask, (w, h), interpolation=cv2.INTER_NEAREST)
        binary = (mask_resized > 0.5).astype(np.uint8) * 255

        xyxy = boxes.xyxy[best_idx].cpu().numpy().astype(int)
        bbox = (int(xyxy[0]), int(xyxy[1]), int(xyxy[2]), int(xyxy[3]))

        return binary, bbox, float(confs[best_idx])

    def _pick_best(
        self,
        cls_ids: np.ndarray,
        confs: np.ndarray,
        masks: np.ndarray,
    ) -> Optional[int]:
        """Return index of the best lobster-like detection."""
        if self._class_id is not None:
            matches = np.where(cls_ids == self._class_id)[0]
            if len(matches) == 0:
                return None
            return int(matches[np.argmax(confs[matches])])

        # No specific class – pick the largest mask above threshold
        areas = masks.sum(axis=(1, 2))
        idx = int(np.argmax(areas))
        if confs[idx] >= self._conf:
            return idx
        return None

    def _heuristic_mask(
        self, frame: np.ndarray
    ) -> Tuple[Optional[np.ndarray], Optional[tuple], float]:
        """
        Pure-OpenCV fallback: HSV colour + edge segmentation.

        Works best when the lobster contrasts with the background (e.g. held
        against a ruler board or placed on a white tray).
        """
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)

        # Lobster shell is typically reddish-brown / dark green-brown
        # Two HSV ranges cover most colour-space variants
        lower1 = np.array([0,   40,  40])
        upper1 = np.array([20, 255, 200])
        lower2 = np.array([160, 40,  40])
        upper2 = np.array([180, 255, 200])

        mask1 = cv2.inRange(hsv, lower1, upper1)
        mask2 = cv2.inRange(hsv, lower2, upper2)
        color_mask = cv2.bitwise_or(mask1, mask2)

        # Morphological cleanup
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))
        color_mask = cv2.morphologyEx(color_mask, cv2.MORPH_CLOSE, kernel)
        color_mask = cv2.morphologyEx(color_mask, cv2.MORPH_OPEN, kernel)

        contours, _ = cv2.findContours(
            color_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        if not contours:
            return None, None, 0.0

        # Largest contour by area
        cnt = max(contours, key=cv2.contourArea)
        if cv2.contourArea(cnt) < 500:
            return None, None, 0.0

        mask = np.zeros(frame.shape[:2], dtype=np.uint8)
        cv2.drawContours(mask, [cnt], -1, 255, cv2.FILLED)

        x, y, w, h = cv2.boundingRect(cnt)
        bbox = (x, y, x + w, y + h)

        # Heuristic confidence: ratio of filled area to bbox area
        fill_ratio = cv2.contourArea(cnt) / max(w * h, 1)
        confidence = float(np.clip(fill_ratio, 0.0, 1.0))

        return mask, bbox, confidence

    # ------------------------------------------------------------------
    # Stage 2 – landmark extraction from mask
    # ------------------------------------------------------------------

    def _extract_landmarks(
        self,
        mask: np.ndarray,
        bbox: tuple,
        confidence: float,
    ) -> Optional[DetectionResult]:
        """
        Derive Eye Socket and Carapace End from the binary silhouette.

        Algorithm
        ---------
        1. PCA on the mask pixel coordinates → principal axis (body axis).
        2. Project all mask pixels onto the axis → scalar distribution.
        3. Eye Socket   = contour point closest to the *minimum* projection
           (anterior tip) within the front-20 % of the body.
        4. Carapace End = the cross-section (perpendicular slice) of maximum
           width, which anatomically aligns with the carapace-abdomen junction.
           We search only in the posterior 60-80 % of the body length along
           the axis.
        """
        ys, xs = np.where(mask > 127)
        if len(xs) < 50:
            return None

        pts = np.stack([xs, ys], axis=1).astype(np.float32)  # (N, 2)

        # 1. PCA
        mean = pts.mean(axis=0)
        centered = pts - mean
        _, _, vt = np.linalg.svd(centered, full_matrices=False)
        axis = vt[0]  # principal axis unit vector

        # 2. Project
        projections = centered @ axis  # scalar per pixel

        # 3. Eye Socket – anterior tip (minimum projection)
        eye_socket = self._anterior_tip(pts, projections, mask)

        # 4. Carapace End – carapace-abdomen junction
        carapace_end = self._carapace_junction(
            pts, projections, axis, mean, mask
        )

        if eye_socket is None or carapace_end is None:
            return None

        # Make sure eye_socket is on the head side (smaller x for typical
        # left→right orientation; swap if needed based on image context)
        eye_socket, carapace_end = self._orient_landmarks(
            eye_socket, carapace_end, mask
        )

        angle_deg = float(np.degrees(np.arctan2(axis[1], axis[0])))

        return DetectionResult(
            eye_socket=eye_socket,
            carapace_end=carapace_end,
            mask=mask,
            bbox=bbox,
            confidence=confidence,
            body_axis_angle_deg=angle_deg,
        )

    # ------------------------------------------------------------------
    # Landmark helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _anterior_tip(
        pts: np.ndarray,
        projections: np.ndarray,
        mask: np.ndarray,
    ) -> Optional[Point]:
        """
        Eye socket = contour point at the extreme anterior end.

        We take the contour (not all pixels) to land on the silhouette
        boundary, then pick the point with the smallest projection value
        in the anterior 15 % of the body.
        """
        contours, _ = cv2.findContours(
            mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE
        )
        if not contours:
            return None

        cnt = max(contours, key=cv2.contourArea)
        cnt_pts = cnt.reshape(-1, 2).astype(np.float32)

        mean = pts.mean(axis=0)
        _, _, vt = np.linalg.svd(pts - mean, full_matrices=False)
        axis = vt[0]
        cnt_proj = (cnt_pts - mean) @ axis

        # Anterior = minimum projection (most "forward" along body axis)
        threshold = cnt_proj.min() + 0.15 * (cnt_proj.max() - cnt_proj.min())
        candidates = cnt_pts[cnt_proj <= threshold]
        if len(candidates) == 0:
            candidates = cnt_pts

        # Among candidates, pick the centroid to reduce antenna noise
        tip = candidates.mean(axis=0)
        return (int(round(tip[0])), int(round(tip[1])))

    @staticmethod
    def _carapace_junction(
        pts: np.ndarray,
        projections: np.ndarray,
        axis: np.ndarray,
        mean: np.ndarray,
        mask: np.ndarray,
    ) -> Optional[Point]:
        """
        Carapace end = the cross-sectional position of maximum body width.

        The cephalothorax is the widest part of the lobster; immediately
        posterior to it the abdomen is narrower. We scan perpendicular slices
        along the principal axis and find the transition from widest to
        narrowing, searching only in the posterior 35–90 % zone to avoid the
        rostrum and eyes.
        """
        h, w = mask.shape
        perp = np.array([-axis[1], axis[0]])  # perpendicular to body axis

        proj_min = projections.min()
        proj_max = projections.max()
        body_length = proj_max - proj_min
        if body_length < 1:
            return None

        # Search range: 35 % – 90 % along the body (skip head and tail tip)
        search_start = proj_min + 0.35 * body_length
        search_end   = proj_min + 0.90 * body_length
        num_slices = 60

        slice_widths: list[Tuple[float, float]] = []  # (proj_val, width)

        for i in range(num_slices):
            t = search_start + (search_end - search_start) * i / (num_slices - 1)
            # Center point of this cross-section
            center = mean + t * axis
            cx, cy = float(center[0]), float(center[1])

            # Sample perpendicular line
            num_samples = max(h, w)
            half = np.linspace(-num_samples // 2, num_samples // 2, num_samples)
            sample_pts = center + np.outer(half, perp)

            # Clip to image bounds
            valid = (
                (sample_pts[:, 0] >= 0) & (sample_pts[:, 0] < w) &
                (sample_pts[:, 1] >= 0) & (sample_pts[:, 1] < h)
            )
            sample_pts = sample_pts[valid]
            if len(sample_pts) == 0:
                continue

            xi = sample_pts[:, 0].astype(int)
            yi = sample_pts[:, 1].astype(int)
            in_mask = mask[yi, xi] > 127
            width = float(in_mask.sum())
            slice_widths.append((t, width))

        if not slice_widths:
            return None

        widths_arr = np.array([sw[1] for sw in slice_widths])
        # Smooth to reduce noise
        kernel_size = max(3, len(widths_arr) // 10)
        if kernel_size % 2 == 0:
            kernel_size += 1
        smoothed = np.convolve(
            widths_arr, np.ones(kernel_size) / kernel_size, mode="same"
        )

        # The carapace end is just posterior to the widest point
        peak_idx = int(np.argmax(smoothed))

        # Find where width drops to 80 % of peak (junction drop-off)
        threshold_width = 0.80 * smoothed[peak_idx]
        junction_idx = peak_idx
        for j in range(peak_idx, len(smoothed)):
            if smoothed[j] < threshold_width:
                junction_idx = j
                break

        t_junction, _ = slice_widths[junction_idx]
        junction_center = mean + t_junction * axis
        return (int(round(junction_center[0])), int(round(junction_center[1])))

    @staticmethod
    def _orient_landmarks(
        pt_a: Point,
        pt_b: Point,
        mask: np.ndarray,
    ) -> Tuple[Point, Point]:
        """
        Ensure pt_a is the eye socket (anterior, narrower side).

        We compare the local width of the mask at each point: the eye socket
        side should be narrower (it is the head end with a rostrum/spike).
        """
        def local_width(pt: Point) -> float:
            x, y = pt
            h, w = mask.shape
            row = mask[max(0, y), :]
            run = np.sum(row > 127)
            return float(run)

        width_a = local_width(pt_a)
        width_b = local_width(pt_b)

        # The narrower side is the anterior (eye socket) end
        if width_a <= width_b:
            return pt_a, pt_b
        return pt_b, pt_a
