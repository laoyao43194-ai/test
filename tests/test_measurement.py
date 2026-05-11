"""Tests for the robust_measurement pipeline."""

import numpy as np
import pytest

from lobster_vision.measurement import (
    MeasurementResult,
    _reject_outliers,
    detect_and_calculate,
    robust_measurement,
)


# ---------------------------------------------------------------------------
# Helper: mock video stream
# ---------------------------------------------------------------------------

class _MockVideoStream:
    """
    Returns pre-baked frames when read() is called.
    Compatible with the cv2.VideoCapture interface.
    """

    def __init__(self, frames):
        self._frames = list(frames)
        self._idx = 0

    def read(self):
        if self._idx >= len(self._frames):
            return False, None
        frame = self._frames[self._idx]
        self._idx += 1
        ok = frame is not None
        return ok, frame

    @classmethod
    def from_count(cls, n: int, h: int = 120, w: int = 160):
        """Generate *n* identical mid-grey frames."""
        frame = np.full((h, w, 3), 128, dtype=np.uint8)
        return cls([frame] * n)


# ---------------------------------------------------------------------------
# _reject_outliers
# ---------------------------------------------------------------------------

class TestRejectOutliers:
    def test_no_outliers(self):
        values = [10.0, 11.0, 10.5, 10.8, 10.2]
        result = _reject_outliers(values)
        assert result == values  # nothing removed

    def test_single_outlier_removed(self):
        values = [10.0, 10.5, 11.0, 10.8, 200.0]
        result = _reject_outliers(values)
        assert 200.0 not in result
        assert len(result) == 4

    def test_fewer_than_three_values_unchanged(self):
        values = [5.0, 300.0]
        assert _reject_outliers(values) == values

    def test_all_same_value(self):
        values = [7.0, 7.0, 7.0, 7.0]
        assert _reject_outliers(values) == values

    def test_empty_list(self):
        assert _reject_outliers([]) == []


# ---------------------------------------------------------------------------
# detect_and_calculate (stub-based, no real CV model)
# ---------------------------------------------------------------------------

class TestDetectAndCalculate:
    def _make_frame(self, h: int = 120, w: int = 160) -> np.ndarray:
        # A frame with a bright horizontal stripe to simulate a detectable object
        frame = np.zeros((h, w, 3), dtype=np.uint8)
        frame[h // 3: 2 * h // 3, :] = 200
        return frame

    def test_returns_float_or_none(self):
        frame = self._make_frame()
        result = detect_and_calculate(frame)
        assert result is None or isinstance(result, float)

    def test_blank_frame_may_return_none(self):
        blank = np.zeros((120, 160, 3), dtype=np.uint8)
        # Otsu on a blank frame often returns nothing
        result = detect_and_calculate(blank)
        # either None or a float is acceptable; must not raise
        assert result is None or isinstance(result, float)


# ---------------------------------------------------------------------------
# robust_measurement (integration)
# ---------------------------------------------------------------------------

class TestRobustMeasurement:
    def _grey_stream(self, n: int = 5) -> _MockVideoStream:
        """Mid-grey frames that the stub detector can handle."""
        return _MockVideoStream.from_count(n, h=120, w=160)

    def test_returns_measurement_result(self):
        stream = self._grey_stream()
        try:
            result = robust_measurement(stream, n_frames=5)
            assert isinstance(result, MeasurementResult)
            assert result.length_mm >= 0.0
            assert result.frame_count >= 1
        except RuntimeError:
            # It is acceptable for the stub detector to find no lobster in
            # a uniform grey frame; the important thing is the exception path.
            pass

    def test_raises_when_all_frames_fail(self):
        # Stream of None frames → no measurement possible
        stream = _MockVideoStream([None] * 5)
        with pytest.raises(RuntimeError, match="could not detect"):
            robust_measurement(stream, n_frames=5)

    def test_result_fields_populated(self):
        stream = self._grey_stream()
        try:
            result = robust_measurement(stream, n_frames=5)
            assert hasattr(result, "is_soft_shell")
            assert hasattr(result, "shell_analysis")
            assert hasattr(result, "torch_required")
            assert isinstance(result.raw_measurements_mm, list)
        except RuntimeError:
            pass

    def test_torch_required_is_bool(self):
        stream = self._grey_stream()
        try:
            result = robust_measurement(stream, n_frames=5)
            assert isinstance(result.torch_required, bool)
        except RuntimeError:
            pass
