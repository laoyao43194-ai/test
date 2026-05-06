#!/usr/bin/env python3
"""
demo.py  –  Lobster AI Measurement Demo
========================================

Two modes:

  1. Static image
     python demo.py --image path/to/lobster.jpg [--ref-mm 85.6 --ref-px 312]

  2. Live webcam feed
     python demo.py --camera 0 [--ref-mm 85.6 --ref-px 312]

Press  q  or  ESC  to quit the webcam window.
Press  s          to save the current annotated frame.
"""

import argparse
import sys
import time
from pathlib import Path

import cv2
import numpy as np

# ---------------------------------------------------------------------------
# Make sure the package is importable when running from the repo root
# ---------------------------------------------------------------------------
sys.path.insert(0, str(Path(__file__).parent))

from lobster_measurement import measure_lobster, Calibration
from lobster_measurement.detector import LobsterDetector
from lobster_measurement.visualizer import VisConfig


def build_calibration(args) -> Calibration | None:
    if args.ref_px and args.ref_mm:
        cal = Calibration.from_reference(
            ref_px_width=float(args.ref_px),
            ref_real_mm=float(args.ref_mm),
        )
        print(f"[Calibration] {cal}")
        return cal
    print("[Calibration] None provided – displaying pixel distances only.")
    return None


def run_on_image(image_path: str, cal, min_legal_mm: float) -> None:
    frame = cv2.imread(image_path)
    if frame is None:
        print(f"ERROR: Could not read image '{image_path}'")
        sys.exit(1)

    t0 = time.perf_counter()
    result = measure_lobster(frame, calibration=cal, min_legal_mm=min_legal_mm)
    elapsed = (time.perf_counter() - t0) * 1000

    if result is None:
        print("No lobster detected.")
        return

    print(result)
    print(f"  Eye Socket   : {result.eye_socket}")
    print(f"  Carapace End : {result.carapace_end}")
    print(f"  Pixel dist   : {result.pixel_distance:.1f} px")
    if result.real_length_mm:
        print(f"  Real length  : {result.real_length_mm:.2f} mm")
    print(f"  Inference    : {elapsed:.1f} ms")

    out_path = Path(image_path).with_suffix(".annotated.jpg")
    cv2.imwrite(str(out_path), result.annotated_frame)
    print(f"  Saved → {out_path}")

    cv2.imshow("Lobster AI Measurement", result.annotated_frame)
    cv2.waitKey(0)
    cv2.destroyAllWindows()


def run_live(camera_idx: int, cal, min_legal_mm: float) -> None:
    cap = cv2.VideoCapture(camera_idx)
    if not cap.isOpened():
        print(f"ERROR: Cannot open camera {camera_idx}")
        sys.exit(1)

    det = LobsterDetector()          # shared across frames to avoid reloading
    vis = VisConfig(show_axis=True)
    frame_count = 0
    fps_start = time.perf_counter()

    print("Live feed started.  Press  q / ESC  to quit,  s  to save frame.")

    while True:
        ret, frame = cap.read()
        if not ret:
            print("Camera read failed – stopping.")
            break

        result = measure_lobster(
            frame,
            calibration=cal,
            min_legal_mm=min_legal_mm,
            vis_cfg=vis,
            detector=det,
        )

        display = result.annotated_frame if result else frame.copy()

        # FPS counter
        frame_count += 1
        elapsed = time.perf_counter() - fps_start
        if elapsed > 0:
            fps = frame_count / elapsed
            cv2.putText(
                display,
                f"FPS: {fps:.1f}",
                (10, display.shape[0] - 12),
                cv2.FONT_HERSHEY_SIMPLEX, 0.6,
                (200, 200, 200), 1, cv2.LINE_AA,
            )

        cv2.imshow("Lobster AI Measurement  [q=quit  s=save]", display)

        key = cv2.waitKey(1) & 0xFF
        if key in (ord("q"), 27):
            break
        if key == ord("s") and result:
            save_path = f"lobster_frame_{frame_count:04d}.jpg"
            cv2.imwrite(save_path, result.annotated_frame)
            print(f"Saved → {save_path}")

    cap.release()
    cv2.destroyAllWindows()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Lobster AI Measurement Demo",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--image",  type=str, help="Path to a static image file")
    group.add_argument("--camera", type=int, help="Webcam device index (e.g. 0)")

    parser.add_argument("--ref-px",  type=float, default=None,
                        help="Width of reference object in pixels")
    parser.add_argument("--ref-mm",  type=float, default=None,
                        help="Width of reference object in mm (e.g. 85.6 for credit card)")
    parser.add_argument("--min-legal-mm", type=float, default=83.0,
                        help="Minimum legal carapace length in mm")

    args = parser.parse_args()
    cal = build_calibration(args)

    if args.image:
        run_on_image(args.image, cal, args.min_legal_mm)
    else:
        run_live(args.camera, cal, args.min_legal_mm)


if __name__ == "__main__":
    main()
