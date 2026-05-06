"""Unit tests for lobster_measurement.visualizer"""
import numpy as np
import pytest

from lobster_measurement.visualizer import draw_measurement, VisConfig


def make_frame(h: int = 480, w: int = 640) -> np.ndarray:
    return np.ones((h, w, 3), dtype=np.uint8) * 100


class TestDrawMeasurement:
    def test_returns_same_shape(self):
        frame = make_frame()
        out = draw_measurement(
            frame=frame,
            eye_socket=(100, 240),
            carapace_end=(500, 240),
            pixel_distance=400.0,
        )
        assert out.shape == frame.shape
        assert out.dtype == frame.dtype

    def test_does_not_mutate_input(self):
        frame = make_frame()
        original = frame.copy()
        draw_measurement(
            frame=frame,
            eye_socket=(100, 240),
            carapace_end=(500, 240),
            pixel_distance=400.0,
        )
        np.testing.assert_array_equal(frame, original)

    def test_with_mask(self):
        frame = make_frame()
        mask = np.zeros((480, 640), dtype=np.uint8)
        mask[200:280, 100:500] = 255
        out = draw_measurement(
            frame=frame,
            eye_socket=(100, 240),
            carapace_end=(500, 240),
            pixel_distance=400.0,
            mask=mask,
        )
        assert out.shape == frame.shape

    def test_with_real_length(self):
        frame = make_frame()
        out = draw_measurement(
            frame=frame,
            eye_socket=(100, 240),
            carapace_end=(500, 240),
            pixel_distance=400.0,
            real_length_mm=98.5,
        )
        assert out.shape == frame.shape

    def test_with_confidence_badge(self):
        frame = make_frame()
        out = draw_measurement(
            frame=frame,
            eye_socket=(100, 240),
            carapace_end=(500, 240),
            pixel_distance=400.0,
            confidence=0.87,
            cfg=VisConfig(show_confidence=True),
        )
        assert out.shape == frame.shape

    def test_without_confidence_badge(self):
        frame = make_frame()
        out = draw_measurement(
            frame=frame,
            eye_socket=(100, 240),
            carapace_end=(500, 240),
            pixel_distance=400.0,
            confidence=0.87,
            cfg=VisConfig(show_confidence=False),
        )
        assert out.shape == frame.shape

    def test_landmarks_near_edge(self):
        """Landmarks at frame boundary must not raise index errors."""
        frame = make_frame(480, 640)
        out = draw_measurement(
            frame=frame,
            eye_socket=(0, 0),
            carapace_end=(639, 479),
            pixel_distance=800.0,
        )
        assert out.shape == frame.shape
