"""
Lobster Vision: anti-environment-interference measurement module.

Designed for on-deck fishing conditions: wet surfaces, reflections,
moving subjects, extreme lighting (pre-dawn or full sun).
"""

from .measurement import robust_measurement, detect_and_calculate
from .lighting import LightingCompensator, LightLevel
from .shell_analysis import analyze_shell_texture, ShellType
from .anchor import DynamicAnchorDetector

__all__ = [
    "robust_measurement",
    "detect_and_calculate",
    "LightingCompensator",
    "LightLevel",
    "analyze_shell_texture",
    "ShellType",
    "DynamicAnchorDetector",
]
