"""
Pixel-to-millimetre calibration.

Four independent methods are provided:

1. **Yellow-object method** – detect a yellow rubber glove (or any other
   bright-yellow reference object) whose physical size is known, measure
   its longest pixel dimension and compute mm/pixel.

2. **ArUco marker method** – detect a printed ArUco fiducial marker of
   known side-length in mm and derive mm/pixel from the detected corners.

3. **Manual method** – the caller supplies a pixel distance and the
   corresponding real-world mm distance.

4. **Stored method** – load / save a CalibrationData from / to a JSON
   file for persistent calibration across sessions.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Optional, Tuple

import cv2
import numpy as np

from .models import CalibrationData


# ── Yellow-object reference defaults ─────────────────────────────────────────

# HSV range for a bright yellow rubber / latex glove
_YELLOW_HSV_LOWER = np.array([18,  100,  80])
_YELLOW_HSV_UPPER = np.array([38,  255, 255])

# Default assumed physical length of the yellow reference object (mm)
# A standard adult rubber glove is ≈ 280 mm long; palm ≈ 150 mm.
# Adjust per the actual reference object used on-boat.
DEFAULT_YELLOW_OBJECT_MM: float = 150.0


class Calibrator:
    """
    Computes and stores a :class:`CalibrationData` using one of the four
    supported methods.
    """

    # ── Yellow-object calibration ─────────────────────────────────────────────

    @staticmethod
    def from_yellow_object(
        frame: np.ndarray,
        known_size_mm: float = DEFAULT_YELLOW_OBJECT_MM,
        min_area_px: int = 500,
    ) -> Optional[CalibrationData]:
        """
        Detect the largest yellow object in *frame* and derive mm/pixel.

        Returns ``None`` if no suitable yellow object is found.

        Args:
            frame:         BGR image.
            known_size_mm: Physical length of the yellow reference object in mm.
            min_area_px:   Minimum contour area (pixels²) to be considered valid.
        """
        hsv  = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        mask = cv2.inRange(hsv, _YELLOW_HSV_LOWER, _YELLOW_HSV_UPPER)

        # Morphological cleanup
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel, iterations=2)
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN,  kernel, iterations=1)

        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            return None

        valid = [c for c in contours if cv2.contourArea(c) >= min_area_px]
        if not valid:
            return None

        largest = max(valid, key=cv2.contourArea)

        # Measure the longest dimension using the minimum area bounding rect
        rect           = cv2.minAreaRect(largest)
        _, (rw, rh), _ = rect
        pixel_size     = max(rw, rh)

        if pixel_size < 5:
            return None

        area_ratio = cv2.contourArea(largest) / (frame.shape[0] * frame.shape[1])
        confidence = min(area_ratio * 20, 1.0) * 0.90   # larger object → higher confidence

        return CalibrationData.from_reference(
            pixel_size=pixel_size,
            mm_size=known_size_mm,
            method="yellow_object",
            confidence=confidence,
        )

    # ── ArUco marker calibration ──────────────────────────────────────────────

    @staticmethod
    def from_aruco(
        frame: np.ndarray,
        marker_size_mm: float,
        aruco_dict_id: int = cv2.aruco.DICT_4X4_50,  # type: ignore[attr-defined]
    ) -> Optional[CalibrationData]:
        """
        Detect an ArUco marker in *frame* and derive mm/pixel from its
        known physical side length.

        Args:
            frame:          BGR image.
            marker_size_mm: Physical side length of the printed marker in mm.
            aruco_dict_id:  ArUco dictionary to use (default DICT_4X4_50).

        Returns:
            ``CalibrationData`` or ``None`` if no marker found.
        """
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

        try:
            aruco_dict   = cv2.aruco.getPredefinedDictionary(aruco_dict_id)  # type: ignore[attr-defined]
            aruco_params = cv2.aruco.DetectorParameters()  # type: ignore[attr-defined]
            detector     = cv2.aruco.ArucoDetector(aruco_dict, aruco_params)  # type: ignore[attr-defined]
            corners, ids, _ = detector.detectMarkers(gray)
        except AttributeError:
            # Older OpenCV (< 4.7) API
            aruco_dict   = cv2.aruco.Dictionary_get(aruco_dict_id)  # type: ignore[attr-defined]
            aruco_params = cv2.aruco.DetectorParameters_create()  # type: ignore[attr-defined]
            corners, ids, _ = cv2.aruco.detectMarkers(gray, aruco_dict, parameters=aruco_params)  # type: ignore[attr-defined]

        if ids is None or len(ids) == 0:
            return None

        # Use the first detected marker
        marker_corners = corners[0].reshape(4, 2)
        # Average of all four side lengths (pixel)
        sides = [
            math.hypot(*(marker_corners[(i + 1) % 4] - marker_corners[i]))
            for i in range(4)
        ]
        pixel_size = float(np.mean(sides))

        if pixel_size < 5:
            return None

        return CalibrationData.from_reference(
            pixel_size=pixel_size,
            mm_size=marker_size_mm,
            method="aruco",
            confidence=0.98,
        )

    # ── Manual calibration ────────────────────────────────────────────────────

    @staticmethod
    def from_manual(
        pixel_distance: float,
        mm_distance:    float,
    ) -> CalibrationData:
        """
        Create a :class:`CalibrationData` from a user-supplied pixel
        measurement and the corresponding real-world distance in mm.
        """
        return CalibrationData.from_reference(
            pixel_size=pixel_distance,
            mm_size=mm_distance,
            method="manual",
            confidence=1.0,
        )

    # ── Stored calibration ────────────────────────────────────────────────────

    @staticmethod
    def save(calib: CalibrationData, path: str | Path) -> None:
        """Persist *calib* to a JSON file at *path*."""
        data = {
            "mm_per_pixel":  calib.mm_per_pixel,
            "method":        calib.method,
            "reference_mm":  calib.reference_mm,
            "reference_px":  calib.reference_px,
            "confidence":    calib.confidence,
        }
        Path(path).write_text(json.dumps(data, indent=2))

    @staticmethod
    def load(path: str | Path) -> Optional[CalibrationData]:
        """
        Load a :class:`CalibrationData` previously saved with :meth:`save`.

        Returns ``None`` if the file does not exist or is malformed.
        """
        p = Path(path)
        if not p.exists():
            return None
        try:
            data = json.loads(p.read_text())
            return CalibrationData(
                mm_per_pixel=float(data["mm_per_pixel"]),
                method="stored",
                reference_mm=float(data.get("reference_mm", 0)),
                reference_px=float(data.get("reference_px", 0)),
                confidence=float(data.get("confidence", 1.0)),
            )
        except (KeyError, ValueError, json.JSONDecodeError):
            return None

    # ── Two-point interactive calibration helper ──────────────────────────────

    @staticmethod
    def two_point_interactive(
        frame: np.ndarray,
        known_distance_mm: float,
        window_name: str = "Calibration – click two points of known distance",
    ) -> Optional[CalibrationData]:
        """
        Opens an OpenCV window, lets the user click two reference points,
        and computes mm/pixel from the pixel distance between them.

        Args:
            frame:             BGR image to display.
            known_distance_mm: Physical distance between the two points in mm.
            window_name:       Window title.

        Returns:
            ``CalibrationData`` or ``None`` if the window was closed early.
        """
        points: list[Tuple[int, int]] = []
        display = frame.copy()

        def on_click(event, x, y, flags, param):  # noqa: ANN001
            if event == cv2.EVENT_LBUTTONDOWN and len(points) < 2:
                points.append((x, y))
                cv2.circle(display, (x, y), 6, (0, 255, 0), -1)
                if len(points) == 2:
                    cv2.line(display, points[0], points[1], (0, 255, 0), 2)
                cv2.imshow(window_name, display)

        cv2.imshow(window_name, display)
        cv2.setMouseCallback(window_name, on_click)
        instruction = "Click 2 points of known distance, then press ENTER.  ESC to cancel."
        print(instruction)

        while True:
            key = cv2.waitKey(50) & 0xFF
            if key == 13 and len(points) == 2:   # ENTER
                break
            if key == 27:                          # ESC
                cv2.destroyWindow(window_name)
                return None
            cv2.imshow(window_name, display)

        cv2.destroyWindow(window_name)

        if len(points) < 2:
            return None

        px, py = points[0]
        qx, qy = points[1]
        pixel_dist = math.hypot(qx - px, qy - py)
        if pixel_dist < 1:
            return None

        return CalibrationData.from_reference(
            pixel_size=pixel_dist,
            mm_size=known_distance_mm,
            method="interactive",
            confidence=0.95,
        )
