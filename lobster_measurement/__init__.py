"""
Lobster AI Measurement Package
================================
Replaces physical calipers by using computer vision to locate two anatomical
landmarks on a lobster and computing the carapace length:

    Eye Socket (眼窝)  ──────────────────────→  Carapace End (头胸甲边缘)

Public API
----------
    from lobster_measurement import measure_lobster, Calibration

    result = measure_lobster(frame)
    print(result.real_length_mm)
"""

from .measure import measure_lobster, MeasurementResult
from .calibration import Calibration

__all__ = ["measure_lobster", "MeasurementResult", "Calibration"]
__version__ = "0.1.0"
