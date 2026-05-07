"""
Lobster Vision — AI-powered lobster measurement and compliance scanning.

Module 2 compliant implementation per technical specification:
  § 2.1  Anatomical anchor points (eye socket, carapace rear edge)
  § 2.2  Visual algorithm pipeline (S1 preprocess → S2 bbox → S3 landmarks → S4 px→mm)
  § 2.3  Edge-case detection (berried female 30 % threshold, V-notch)
  § 2.4  Hardware optimisation (multi-frame averaging, haptic feedback patterns)

Measurement standard: eye socket (眼窝) to carapace end (甲壳末端), mm.
Legal range: 82.5 mm – 127.0 mm (DFO Halifax / Maine DMR standard).
"""

from .compliance import ComplianceResult, ComplianceStatus, process_lobster_scan
from .detector import LobsterDetector, DetectionResult
from .grading import GradeResult, evaluate_lobster_grade
from .measurement import MeasurementEngine, ScaleCalibration
from .pipeline import MultiFramePipeline, PipelineResult, FrameScanResult
from .preprocessor import ImagePreprocessor, PreprocessConfig
from .visualizer import ResultVisualizer

__version__ = "2.0.0"
__all__ = [
    # Core detection & measurement
    "LobsterDetector",
    "DetectionResult",
    "MeasurementEngine",
    "ScaleCalibration",
    # Compliance & grading
    "ComplianceResult",
    "ComplianceStatus",
    "GradeResult",
    "evaluate_lobster_grade",
    "process_lobster_scan",
    # Multi-frame pipeline
    "MultiFramePipeline",
    "PipelineResult",
    "FrameScanResult",
    # Preprocessing
    "ImagePreprocessor",
    "PreprocessConfig",
    # Visualisation
    "ResultVisualizer",
]
