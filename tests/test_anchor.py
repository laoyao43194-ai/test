"""Tests for DynamicAnchorDetector (temporal anchor stabilisation)."""

import pytest

from lobster_vision.anchor import AnchorCandidate, DynamicAnchorDetector, _geometric_median
import numpy as np


class TestGeometricMedian:
    def test_single_point(self):
        pts = np.array([[3.0, 4.0]])
        w = np.array([1.0])
        result = _geometric_median(pts, w)
        np.testing.assert_allclose(result, [3.0, 4.0], atol=0.1)

    def test_symmetric_two_points(self):
        pts = np.array([[0.0, 0.0], [10.0, 0.0]])
        w = np.array([1.0, 1.0])
        result = _geometric_median(pts, w)
        # Median should be at the midpoint for equal weights
        assert 4.0 <= result[0] <= 6.0

    def test_outlier_pulled_less_than_mean(self):
        pts = np.array([[0.0, 0.0], [1.0, 0.0], [2.0, 0.0], [100.0, 0.0]])
        w = np.ones(4)
        gm = _geometric_median(pts, w)
        mean_x = pts[:, 0].mean()
        # Geometric median should be closer to the cluster than the arithmetic mean
        assert abs(gm[0] - 1.0) < abs(mean_x - 1.0)


class TestDynamicAnchorDetector:
    def _make_candidate(self, x: float, y: float, conf: float = 0.9):
        return AnchorCandidate(point=(x, y), confidence=conf)

    def test_returns_none_with_single_frame(self):
        det = DynamicAnchorDetector()
        det.update(self._make_candidate(10, 10), self._make_candidate(200, 10))
        assert det.get_stable_anchors() is None

    def test_returns_anchors_after_two_frames(self):
        det = DynamicAnchorDetector()
        det.update(self._make_candidate(10, 10), self._make_candidate(200, 10))
        det.update(self._make_candidate(11, 10), self._make_candidate(201, 10))
        result = det.get_stable_anchors()
        assert result is not None
        head, tail = result
        # Should be near the average of the two frames
        assert abs(head[0] - 10.5) < 2.0
        assert abs(tail[0] - 200.5) < 2.0

    def test_outlier_rejected(self):
        det = DynamicAnchorDetector(window_size=5, stability_radius=15.0)
        # 4 stable frames
        for _ in range(4):
            det.update(self._make_candidate(100, 50), self._make_candidate(300, 50))
        # 1 wildly wrong frame (flailing leg)
        det.update(self._make_candidate(500, 500), self._make_candidate(600, 500))

        result = det.get_stable_anchors()
        assert result is not None
        head, tail = result
        # Should stay near (100, 50) not drifted toward (500, 500)
        assert abs(head[0] - 100) < 30
        assert abs(head[1] - 50) < 30

    def test_reset_clears_buffer(self):
        det = DynamicAnchorDetector()
        det.update(self._make_candidate(10, 10), self._make_candidate(200, 10))
        det.update(self._make_candidate(10, 10), self._make_candidate(200, 10))
        det.reset()
        assert det.get_stable_anchors() is None

    def test_rolling_window_respected(self):
        det = DynamicAnchorDetector(window_size=3)
        for i in range(10):
            det.update(
                self._make_candidate(float(i), 0.0),
                self._make_candidate(float(i) + 100, 0.0),
            )
        # Only the last 3 frames should be in the buffer
        assert len(det._head_buffer) == 3
