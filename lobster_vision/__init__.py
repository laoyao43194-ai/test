"""
Lobster Vision - AI-powered lobster measurement and compliance scanning module.

Replaces physical calipers for lobster size measurement and automates
compliance checks for egg-bearing females (抱卵) and V-notched tails.

Measurement standard: eye socket (眼窝) to carapace end (甲壳末端), mm.
"""

from .compliance import ComplianceResult, ComplianceStatus, process_lobster_scan
from .detector import LobsterDetector, DetectionResult
from .measurement import MeasurementEngine, ScaleCalibration
from .visualizer import ResultVisualizer

__version__ = "1.0.0"
__all__ = [
    "ComplianceResult",
    "ComplianceStatus",
    "process_lobster_scan",
    "LobsterDetector",
    "DetectionResult",
    "MeasurementEngine",
    "ScaleCalibration",
    "ResultVisualizer",
]
