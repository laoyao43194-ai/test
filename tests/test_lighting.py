"""Tests for lighting compensation module."""

import numpy as np
import pytest

from lobster_vision.lighting import (
    LightLevel,
    LightingCompensator,
    measure_luminance,
    _DARK_THRESHOLD,
    _BRIGHT_THRESHOLD,
)


def _solid_bgr(b: int, g: int, r: int, h: int = 64, w: int = 64) -> np.ndarray:
    """Create a solid-colour BGR image."""
    return np.full((h, w, 3), [b, g, r], dtype=np.uint8)


def _grayscale(val: int, h: int = 64, w: int = 64) -> np.ndarray:
    return np.full((h, w), val, dtype=np.uint8)


class TestMeasureLuminance:
    def test_black_frame(self):
        assert measure_luminance(_solid_bgr(0, 0, 0)) == pytest.approx(0.0)

    def test_white_frame(self):
        luma = measure_luminance(_solid_bgr(255, 255, 255))
        assert luma == pytest.approx(255.0, abs=1)

    def test_grayscale_input(self):
        val = 128
        assert measure_luminance(_grayscale(val)) == pytest.approx(float(val))

    def test_bt601_weighting(self):
        # Pure green should be brighter than pure red (BT.601 weights)
        green = measure_luminance(_solid_bgr(0, 255, 0))
        red = measure_luminance(_solid_bgr(0, 0, 255))
        assert green > red


class TestLightingCompensator:
    def _make_compensator(self):
        return LightingCompensator(
            dark_threshold=_DARK_THRESHOLD,
            bright_threshold=_BRIGHT_THRESHOLD,
        )

    def test_dark_frame_requests_torch(self):
        comp = self._make_compensator()
        dark_frame = _solid_bgr(20, 20, 20)
        status = comp.process(dark_frame)
        assert status.level == LightLevel.DARK
        assert status.torch_required is True
        assert status.frame_enhanced is not None
        assert status.frame_enhanced.shape == dark_frame.shape

    def test_normal_frame_no_torch(self):
        comp = self._make_compensator()
        # luma ≈ 128 (mid grey)
        normal_frame = _solid_bgr(128, 128, 128)
        status = comp.process(normal_frame)
        assert status.level == LightLevel.NORMAL
        assert status.torch_required is False

    def test_bright_frame_no_torch(self):
        comp = self._make_compensator()
        bright_frame = _solid_bgr(250, 250, 250)
        status = comp.process(bright_frame)
        assert status.level == LightLevel.BRIGHT
        assert status.torch_required is False

    def test_enhanced_frame_shape_preserved(self):
        comp = self._make_compensator()
        frame = _solid_bgr(15, 15, 15, h=120, w=160)
        status = comp.process(frame)
        assert status.frame_enhanced.shape == frame.shape

    def test_luminance_stored_in_status(self):
        comp = self._make_compensator()
        frame = _solid_bgr(50, 100, 150)
        status = comp.process(frame)
        assert status.mean_luminance == pytest.approx(
            measure_luminance(frame), rel=0.01
        )
