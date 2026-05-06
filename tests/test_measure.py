"""
Unit tests for the top-level measure_lobster() function.

These tests use a stubbed LobsterDetector so the pipeline is exercised
end-to-end without requiring a real lobster image or a YOLO model.
"""
from unittest.mock import MagicMock, patch

import numpy as np
import pytest

from lobster_measurement import measure_lobster, Calibration, MeasurementResult
from lobster_measurement.detector import DetectionResult


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def make_frame(h: int = 480, w: int = 640) -> np.ndarray:
    frame = np.ones((h, w, 3), dtype=np.uint8) * 128
    return frame


def make_detection(eye=(100, 240), carapace=(500, 240)) -> DetectionResult:
    mask = np.zeros((480, 640), dtype=np.uint8)
    return DetectionResult(
        eye_socket=eye,
        carapace_end=carapace,
        mask=mask,
        bbox=(80, 200, 520, 280),
        confidence=0.88,
        body_axis_angle_deg=0.0,
    )


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------

class TestMeasureLobster:
    def test_returns_none_when_no_detection(self):
        mock_det = MagicMock()
        mock_det.detect.return_value = None
        result = measure_lobster(make_frame(), detector=mock_det)
        assert result is None

    def test_pixel_distance_computed_correctly(self):
        mock_det = MagicMock()
        # eye at (100, 240), carapace at (500, 240)  → distance = 400 px
        mock_det.detect.return_value = make_detection((100, 240), (500, 240))
        result = measure_lobster(make_frame(), detector=mock_det)
        assert result is not None
        assert result.pixel_distance == pytest.approx(400.0)

    def test_real_length_mm_when_calibration_provided(self):
        mock_det = MagicMock()
        mock_det.detect.return_value = make_detection((100, 240), (500, 240))
        cal = Calibration(pixels_per_mm=4.0)
        result = measure_lobster(make_frame(), calibration=cal, detector=mock_det)
        assert result is not None
        assert result.real_length_mm == pytest.approx(100.0)  # 400 px / 4.0 ppm

    def test_real_length_none_without_calibration(self):
        mock_det = MagicMock()
        mock_det.detect.return_value = make_detection()
        result = measure_lobster(make_frame(), detector=mock_det)
        assert result is not None
        assert result.real_length_mm is None

    def test_legal_size_true_when_above_threshold(self):
        mock_det = MagicMock()
        mock_det.detect.return_value = make_detection((0, 240), (400, 240))
        # 400 px / 4 ppm = 100 mm >= 83 mm → legal
        cal = Calibration(pixels_per_mm=4.0)
        result = measure_lobster(make_frame(), calibration=cal, min_legal_mm=83.0,
                                  detector=mock_det)
        assert result.is_legal_size is True

    def test_legal_size_false_when_below_threshold(self):
        mock_det = MagicMock()
        mock_det.detect.return_value = make_detection((0, 240), (200, 240))
        # 200 px / 4 ppm = 50 mm < 83 mm → undersized
        cal = Calibration(pixels_per_mm=4.0)
        result = measure_lobster(make_frame(), calibration=cal, min_legal_mm=83.0,
                                  detector=mock_det)
        assert result.is_legal_size is False

    def test_legal_size_none_when_no_calibration(self):
        mock_det = MagicMock()
        mock_det.detect.return_value = make_detection()
        result = measure_lobster(make_frame(), detector=mock_det)
        assert result.is_legal_size is None

    def test_annotated_frame_same_shape_as_input(self):
        mock_det = MagicMock()
        mock_det.detect.return_value = make_detection()
        frame = make_frame(480, 640)
        result = measure_lobster(frame, detector=mock_det)
        assert result is not None
        assert result.annotated_frame.shape == frame.shape

    def test_raises_on_invalid_frame(self):
        with pytest.raises(ValueError):
            measure_lobster(None)
        with pytest.raises(ValueError):
            measure_lobster(np.zeros((100, 100), dtype=np.uint8))  # 2-D

    def test_str_representation(self):
        mock_det = MagicMock()
        mock_det.detect.return_value = make_detection((0, 0), (332, 0))
        cal = Calibration(pixels_per_mm=4.0)
        result = measure_lobster(make_frame(), calibration=cal, min_legal_mm=83.0,
                                  detector=mock_det)
        s = str(result)
        assert "mm" in s
        assert "conf=" in s


class TestMeasurementResultStr:
    def test_uncalibrated_str(self):
        mask = np.zeros((10, 10), dtype=np.uint8)
        r = MeasurementResult(
            eye_socket=(0, 0),
            carapace_end=(100, 0),
            pixel_distance=100.0,
            real_length_mm=None,
            confidence=0.75,
            annotated_frame=np.zeros((10, 10, 3), dtype=np.uint8),
            mask=mask,
            body_axis_angle_deg=0.0,
        )
        assert "px" in str(r)
        assert "conf=75%" in str(r)

    def test_calibrated_legal_str(self):
        mask = np.zeros((10, 10), dtype=np.uint8)
        r = MeasurementResult(
            eye_socket=(0, 0),
            carapace_end=(400, 0),
            pixel_distance=400.0,
            real_length_mm=100.0,
            confidence=0.90,
            annotated_frame=np.zeros((10, 10, 3), dtype=np.uint8),
            mask=mask,
            body_axis_angle_deg=0.0,
            is_legal_size=True,
        )
        s = str(r)
        assert "100.0 mm" in s
        assert "LEGAL" in s
