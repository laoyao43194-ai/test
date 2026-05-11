"""
lobster_measure – AI-powered lobster carapace measurement.

Quick start:

    from lobster_measure import MeasurementEngine
    import cv2

    engine = MeasurementEngine(calibration_factor_mm_per_pixel=0.25)

    # Single image
    frame  = cv2.imread("lobster.jpg")
    result = engine.measure(frame)
    cv2.imshow("result", result.annotated_frame)
    cv2.waitKey(0)

    # Live camera
    for result in engine.measure_video(source=0):
        cv2.imshow("live", result.annotated_frame)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break
"""

from .calibration         import Calibrator
from .measurement_engine  import MeasurementEngine
from .models import (
    LEGAL_MAX_MM,
    LEGAL_MIN_MM,
    BodyInfo,
    CalibrationData,
    DetectionPoint,
    LobsterKeypoints,
    MeasurementResult,
    SizeClass,
)
from .visualizer import Visualizer

__all__ = [
    "MeasurementEngine",
    "Calibrator",
    "Visualizer",
    "SizeClass",
    "MeasurementResult",
    "LobsterKeypoints",
    "DetectionPoint",
    "CalibrationData",
    "BodyInfo",
    "LEGAL_MIN_MM",
    "LEGAL_MAX_MM",
]

__version__ = "0.1.0"
