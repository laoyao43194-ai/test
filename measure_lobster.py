#!/usr/bin/env python3
"""
measure_lobster.py – CLI entry point for the lobster measurement pipeline.

Usage examples:

  # Measure a single image (with known calibration factor)
  python measure_lobster.py --image lobster.jpg --factor 0.22

  # Live webcam measurement
  python measure_lobster.py --camera 0 --factor 0.22

  # Process a video file
  python measure_lobster.py --video footage.mp4 --factor 0.22

  # Auto-calibrate using a yellow glove in the frame
  python measure_lobster.py --image lobster.jpg --yellow-glove-mm 150

  # Interactive two-point calibration on a reference image
  python measure_lobster.py --image lobster.jpg --interactive-calib --calib-mm 100

  # Run the built-in synthetic demo (no real lobster image needed)
  python measure_lobster.py --demo

  # Save calibration to file for reuse
  python measure_lobster.py --image lobster.jpg --factor 0.22 --save-calib calib.json

  # Load previously saved calibration
  python measure_lobster.py --image lobster.jpg --load-calib calib.json
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
from typing import Optional

import cv2
import numpy as np

# Make the package importable when run from repo root
sys.path.insert(0, str(Path(__file__).parent))

from lobster_measure import MeasurementEngine, SizeClass
from lobster_measure.calibration import Calibrator
from lobster_measure.models import LEGAL_MAX_MM, LEGAL_MIN_MM


# ── Synthetic demo ────────────────────────────────────────────────────────────

def make_synthetic_lobster(
    width:  int = 960,
    height: int = 640,
    carapace_mm: float = 95.0,
    mm_per_pixel: float = 0.20,
) -> np.ndarray:
    """
    Generate a synthetic top-down lobster silhouette for testing.

    The image contains:
    * A realistic body outline (ellipse + tapered abdomen segments)
    * Two dark eye-socket circles near the head
    * A visible transverse groove at the carapace/abdomen junction
    * A yellow reference bar of known size
    """
    # Shell colour (dark olive / greenish-brown)
    shell_colour  = (38, 68, 52)
    accent_colour = (30, 55, 42)
    groove_colour = (18, 28, 22)

    # ── Layout: always honour mm_per_pixel; expand frame width if needed ────────
    carapace_px  = carapace_mm / mm_per_pixel
    cap_w        = int(carapace_px * 0.55)   # semi-major of cephalothorax ellipse
    total_abd    = int(carapace_px * 0.85)
    total_body_w = 110 + cap_w * 2 + total_abd + 60  # antenna + carapace + abdomen + tail

    # Ensure the frame is wide enough to contain the full lobster
    width        = max(width, total_body_w + 40)

    body_start_x = 110 + 20             # fixed left margin + antenna clearance
    body_cx      = body_start_x + cap_w  # cephalothorax ellipse centre x
    body_cy      = height // 2

    # ── Background (light deck; clearly distinct from dark shell) ─────────────
    frame = np.full((height, width, 3), (195, 185, 170), dtype=np.uint8)
    rng   = np.random.default_rng(seed=42)
    noise = rng.integers(-12, 12, (height, width, 3), dtype=np.int16)
    frame = np.clip(frame.astype(np.int16) + noise, 0, 255).astype(np.uint8)

    # ── Cephalothorax (carapace) ──────────────────────────────────────────────
    cap_h = int(height * 0.24)        # semi-minor
    cv2.ellipse(frame, (body_cx, body_cy), (cap_w, cap_h), 0, 0, 360, shell_colour, -1)
    # Surface texture
    for i in range(5):
        r = int(cap_h * (0.3 + i * 0.14))
        cv2.ellipse(frame, (body_cx, body_cy), (int(cap_w * 0.8), r), 0, 0, 360, accent_colour, 1)

    # ── Abdomen (6 segments) ──────────────────────────────────────────────────
    seg_count  = 6
    abd_start  = body_cx + cap_w
    for s in range(seg_count):
        taper   = 1.0 - s / (seg_count + 1) * 0.55
        seg_w   = total_abd // seg_count
        seg_h   = int(cap_h * taper)
        sx      = abd_start + s * seg_w
        pts     = np.array([
            [sx,          body_cy - seg_h],
            [sx + seg_w,  body_cy - int(seg_h * (1 - 0.08))],
            [sx + seg_w,  body_cy + int(seg_h * (1 - 0.08))],
            [sx,          body_cy + seg_h],
        ], dtype=np.int32)
        cv2.fillPoly(frame, [pts], shell_colour)
        cv2.polylines(frame, [pts], True, groove_colour, 2)

    # Tail fan
    tail_x  = abd_start + total_abd
    fan_pts = np.array([
        [tail_x,      body_cy],
        [tail_x + 35, body_cy - cap_h // 2],
        [tail_x + 50, body_cy],
        [tail_x + 35, body_cy + cap_h // 2],
    ], dtype=np.int32)
    cv2.fillPoly(frame, [fan_pts], shell_colour)

    # ── Carapace / abdomen groove (the target transverse edge) ────────────────
    groove_x = abd_start
    cv2.line(frame, (groove_x, body_cy - cap_h - 2), (groove_x, body_cy + cap_h + 2),
             groove_colour, 5)
    cv2.line(frame, (groove_x - 1, body_cy - cap_h - 2), (groove_x - 1, body_cy + cap_h + 2),
             (60, 80, 65), 2)

    # ── Head region (rostrum + antennae) ─────────────────────────────────────
    head_x = body_start_x + int(cap_w * 0.1)
    # Rostrum spike
    cv2.line(frame, (body_start_x + cap_w // 5, body_cy),
             (body_start_x - 20, body_cy), (45, 75, 58), 5)

    # Antennae
    for sign in (-1, 1):
        cv2.line(frame,
                 (body_start_x + cap_w // 4, body_cy + sign * cap_h // 3),
                 (body_start_x - 100, body_cy + sign * cap_h),
                 (35, 60, 48), 2)

    # ── Eye sockets (anchor A) ────────────────────────────────────────────────
    eye_socket_x = body_start_x + int(carapace_px * 0.05)
    for sign in (-1, 1):
        eye_y = body_cy + sign * int(cap_h * 0.30)
        # Dark socket depression
        cv2.circle(frame, (eye_socket_x, eye_y), 13, (15, 20, 15), -1)
        cv2.circle(frame, (eye_socket_x, eye_y), 8,  (10, 10, 10), -1)
        # Eyestalk
        cv2.circle(frame, (eye_socket_x - 5, eye_y - sign * 4), 5, (8, 12, 8), -1)

    # ── Yellow reference bar (for auto-calibration) ───────────────────────────
    ref_len_mm = 150.0
    ref_px     = int(ref_len_mm / mm_per_pixel)
    rx, ry     = 30, 30
    cv2.rectangle(frame, (rx, ry), (rx + ref_px, ry + 22), (0, 220, 240), -1)
    cv2.putText(frame, f"{ref_len_mm:.0f} mm ref", (rx + 4, ry + 16),
                cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1, cv2.LINE_AA)

    # ── Measurement guide lines ───────────────────────────────────────────────
    # Carapace end marker (ground truth for visual inspection)
    true_cap_end_x = grove_x = abd_start
    cv2.line(frame, (grove_x, 10), (grove_x, 30), (180, 180, 180), 1)

    # Eye socket marker (ground truth)
    cv2.line(frame, (eye_socket_x, 10), (eye_socket_x, 30), (180, 180, 180), 1)

    return frame


# ── CLI argument handling ─────────────────────────────────────────────────────

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Lobster carapace measurement – AI visual measurement tool",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    src = p.add_mutually_exclusive_group()
    src.add_argument("--image",  metavar="PATH", help="Path to a single image file")
    src.add_argument("--video",  metavar="PATH", help="Path to a video file")
    src.add_argument("--camera", metavar="IDX",  type=int, default=None,
                     help="Camera device index (e.g. 0 for default webcam)")
    src.add_argument("--demo",   action="store_true",
                     help="Run the built-in synthetic demo (no real image needed)")

    cal = p.add_mutually_exclusive_group()
    cal.add_argument("--factor", metavar="MM_PX", type=float,
                     help="Calibration factor: mm per pixel (e.g. 0.22)")
    cal.add_argument("--yellow-glove-mm", metavar="MM", type=float,
                     help="Auto-calibrate from yellow object of this size in mm")
    cal.add_argument("--interactive-calib", action="store_true",
                     help="Interactive two-point calibration (requires --calib-mm)")
    cal.add_argument("--load-calib", metavar="PATH",
                     help="Load calibration from a JSON file")

    p.add_argument("--calib-mm", metavar="MM", type=float, default=100.0,
                   help="Reference distance in mm for --interactive-calib (default 100)")
    p.add_argument("--save-calib", metavar="PATH",
                   help="Save computed calibration to a JSON file")
    p.add_argument("--show-body",    action="store_true", help="Overlay body segmentation mask")
    p.add_argument("--no-confidence",action="store_true", help="Hide confidence bar")
    p.add_argument("--output",  metavar="PATH", help="Save annotated image/video to this path")
    p.add_argument("--legal-min", metavar="MM", type=float, default=LEGAL_MIN_MM,
                   help=f"Legal minimum size mm (default {LEGAL_MIN_MM})")
    p.add_argument("--legal-max", metavar="MM", type=float, default=LEGAL_MAX_MM,
                   help=f"Legal maximum size mm (default {LEGAL_MAX_MM})")
    return p


# ── Main ─────────────────────────────────────────────────────────────────────

def main() -> None:  # noqa: C901 – this is an intentionally long CLI function
    args = build_parser().parse_args()

    # ── Build engine ──────────────────────────────────────────────────────────
    engine = MeasurementEngine(
        legal_min_mm    = args.legal_min,
        legal_max_mm    = args.legal_max,
        smooth_frames   = 3,
        auto_calibrate  = False,  # we'll calibrate explicitly below
        show_body_mask  = args.show_body,
        show_confidence = not args.no_confidence,
    )

    # Apply calibration
    if args.factor:
        engine.calibration = args.factor
    elif args.load_calib:
        if not engine.load_calibration(args.load_calib):
            print(f"[ERROR] Could not load calibration from {args.load_calib!r}")
            sys.exit(1)
        print(f"[INFO]  Loaded calibration: {engine.calibration.mm_per_pixel:.4f} mm/px "
              f"({engine.calibration.method})")

    # ── Demo mode ─────────────────────────────────────────────────────────────
    if args.demo:
        _run_demo(engine, args)
        return

    # ── Image mode ───────────────────────────────────────────────────────────
    if args.image:
        frame = cv2.imread(args.image)
        if frame is None:
            print(f"[ERROR] Could not read image: {args.image!r}")
            sys.exit(1)

        # Late calibration options that need the frame
        if args.yellow_glove_mm:
            calib = Calibrator.from_yellow_object(frame, known_size_mm=args.yellow_glove_mm)
            if calib:
                engine.calibration = calib
                print(f"[INFO]  Yellow-object calibration: {calib.mm_per_pixel:.4f} mm/px")
            else:
                print("[WARN]  Yellow object not detected; proceeding without mm calibration")

        if args.interactive_calib:
            calib = Calibrator.two_point_interactive(frame, args.calib_mm)
            if calib:
                engine.calibration = calib
                print(f"[INFO]  Interactive calibration: {calib.mm_per_pixel:.4f} mm/px")
            else:
                print("[WARN]  Calibration cancelled")

        result = engine.measure(frame)
        _print_result(result)

        if args.save_calib and engine.calibration:
            engine.save_calibration(args.save_calib)
            print(f"[INFO]  Calibration saved to {args.save_calib!r}")

        if args.output:
            cv2.imwrite(args.output, result.annotated_frame)
            print(f"[INFO]  Annotated image saved to {args.output!r}")
        else:
            cv2.imshow("Lobster Measurement", result.annotated_frame)
            cv2.waitKey(0)
            cv2.destroyAllWindows()
        return

    # ── Video / Camera mode ───────────────────────────────────────────────────
    source = args.video if args.video else (args.camera if args.camera is not None else 0)
    writer: Optional[cv2.VideoWriter] = None

    for result in engine.measure_video(source=source, display=True):
        if args.output and writer is None and result.annotated_frame is not None:
            h, w = result.annotated_frame.shape[:2]
            fourcc = cv2.VideoWriter_fourcc(*"mp4v")
            writer = cv2.VideoWriter(args.output, fourcc, 25.0, (w, h))
        if writer is not None and result.annotated_frame is not None:
            writer.write(result.annotated_frame)

    if writer:
        writer.release()
        print(f"[INFO]  Annotated video saved to {args.output!r}")


# ── Demo helper ───────────────────────────────────────────────────────────────

def _run_demo(engine: MeasurementEngine, args) -> None:
    """Run the built-in synthetic lobster demo."""
    print("\n" + "=" * 60)
    print("  LOBSTER MEASUREMENT  –  SYNTHETIC DEMO")
    print("=" * 60)
    print("Generating synthetic test frames …\n")

    mm_per_pixel = 0.20   # camera-like pixel density

    test_cases = [
        ("UNDERSIZE",  75.0,  SizeClass.SMALL),
        ("LEGAL",     100.0,  SizeClass.KEEP),
        ("OVERSIZE",  140.0,  SizeClass.OVERSIZE),
    ]

    for label, carapace_mm, expected in test_cases:
        frame = make_synthetic_lobster(
            carapace_mm=carapace_mm,
            mm_per_pixel=mm_per_pixel,
        )

        # Calibrate from the yellow reference bar in the synthetic image
        from lobster_measure.calibration import Calibrator
        calib = Calibrator.from_yellow_object(frame, known_size_mm=150.0)
        if calib:
            engine.calibration = calib
        else:
            engine.calibration = mm_per_pixel

        result = engine.measure(frame)

        mm_detected = f"{result.mm_length:.1f}" if result.mm_length else "N/A"
        check_mark  = "✓" if result.size_class == expected else f"✗ expected {expected.value}"
        print(f"  [{label}]  ground-truth: {carapace_mm:.1f} mm  "
              f"→  detected: {mm_detected} mm  "
              f"→  {result.size_class.value}  ({check_mark})")

        if args.output:
            out_path = Path(args.output).stem + f"_demo_{label.lower()}.jpg"
            cv2.imwrite(out_path, result.annotated_frame)
            print(f"           saved → {out_path}")
        else:
            cv2.imshow(f"Demo: {label} ({carapace_mm:.0f} mm)", result.annotated_frame)
            print("           Press any key to continue …")
            cv2.waitKey(0)

    cv2.destroyAllWindows()
    print("\nDemo complete.")


# ── Print helpers ─────────────────────────────────────────────────────────────

def _print_result(result) -> None:
    print("\n" + "─" * 50)
    print("  MEASUREMENT RESULT")
    print("─" * 50)
    if result.keypoints.eye_socket:
        e = result.keypoints.eye_socket
        print(f"  Eye socket   (A): ({e.x}, {e.y})  conf={e.confidence:.2f}")
    else:
        print("  Eye socket   (A): NOT DETECTED")

    if result.keypoints.carapace_end:
        c = result.keypoints.carapace_end
        print(f"  Carapace end (B): ({c.x}, {c.y})  conf={c.confidence:.2f}")
    else:
        print("  Carapace end (B): NOT DETECTED")

    if result.pixel_distance:
        print(f"  Pixel distance  : {result.pixel_distance:.1f} px")

    if result.mm_length:
        print(f"  Carapace length : {result.mm_length:.1f} mm")
    else:
        print("  Carapace length : N/A (calibration missing)")

    status_map = {
        SizeClass.SMALL:    "UNDERSIZE – RETURN TO SEA",
        SizeClass.KEEP:     "LEGAL SIZE – KEEP",
        SizeClass.OVERSIZE: "OVERSIZE – RETURN TO SEA",
        SizeClass.UNKNOWN:  "UNKNOWN – COULD NOT MEASURE",
    }
    print(f"  Classification  : {result.size_class.value}  ({status_map[result.size_class]})")
    print(f"  Processing time : {result.processing_ms:.1f} ms")
    print("─" * 50 + "\n")


if __name__ == "__main__":
    main()
