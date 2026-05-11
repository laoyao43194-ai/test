"""Unit tests for lobster_measurement.calibration"""
import json
import tempfile
from pathlib import Path

import pytest

from lobster_measurement.calibration import Calibration


# ---------------------------------------------------------------------------
# from_reference
# ---------------------------------------------------------------------------

class TestFromReference:
    def test_basic_conversion(self):
        cal = Calibration.from_reference(ref_px_width=100.0, ref_real_mm=50.0)
        assert cal.pixels_per_mm == pytest.approx(2.0)

    def test_to_mm_roundtrip(self):
        cal = Calibration.from_reference(ref_px_width=200.0, ref_real_mm=85.6)
        px = 450.0
        mm = cal.to_mm(px)
        assert cal.to_pixels(mm) == pytest.approx(px, rel=1e-6)

    def test_negative_dimensions_raise(self):
        with pytest.raises(ValueError):
            Calibration.from_reference(ref_px_width=-1, ref_real_mm=50)
        with pytest.raises(ValueError):
            Calibration.from_reference(ref_px_width=100, ref_real_mm=0)

    def test_credit_card_calibration(self):
        # Credit card long edge: 85.60 mm
        cal = Calibration.from_reference(ref_px_width=312.0, ref_real_mm=85.6)
        assert cal.pixels_per_mm == pytest.approx(312 / 85.6, rel=1e-5)


# ---------------------------------------------------------------------------
# from_two_points
# ---------------------------------------------------------------------------

class TestFromTwoPoints:
    def test_horizontal_span(self):
        cal = Calibration.from_two_points(
            pt1=(0, 0), pt2=(100, 0), real_mm=50.0
        )
        assert cal.pixels_per_mm == pytest.approx(2.0)

    def test_diagonal_span(self):
        import math
        cal = Calibration.from_two_points(
            pt1=(0, 0), pt2=(30, 40), real_mm=50.0  # diagonal = 50 px
        )
        assert cal.pixels_per_mm == pytest.approx(1.0)


# ---------------------------------------------------------------------------
# from_config (YAML)
# ---------------------------------------------------------------------------

class TestFromConfig:
    def test_yaml_roundtrip(self, tmp_path):
        cal = Calibration(pixels_per_mm=4.72, method="test", confidence=0.9)
        yaml_file = tmp_path / "cal.yaml"
        cal.save(yaml_file)
        cal2 = Calibration.from_config(yaml_file)
        assert cal2.pixels_per_mm == pytest.approx(4.72)
        assert cal2.method == "test"
        assert cal2.confidence == pytest.approx(0.9)

    def test_missing_file_raises(self):
        with pytest.raises(FileNotFoundError):
            Calibration.from_config("/nonexistent/path/cal.yaml")


# ---------------------------------------------------------------------------
# update (EMA)
# ---------------------------------------------------------------------------

class TestUpdate:
    def test_ema_moves_toward_new_value(self):
        cal = Calibration(pixels_per_mm=4.0)
        cal.update(ref_px_width=600.0, ref_real_mm=100.0, weight=0.5)
        # new ppm = 6.0; EMA with w=0.5: 0.5*4 + 0.5*6 = 5.0
        assert cal.pixels_per_mm == pytest.approx(5.0)

    def test_history_is_recorded(self):
        cal = Calibration(pixels_per_mm=4.0)
        cal.update(ref_px_width=400.0, ref_real_mm=100.0, weight=0.1)
        assert len(cal._history) == 1
        assert cal._history[0] == pytest.approx(4.0)
