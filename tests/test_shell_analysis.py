"""Tests for soft-shell / hard-shell carapace classification."""

import numpy as np
import pytest

from lobster_vision.shell_analysis import (
    ShellType,
    analyze_shell_texture,
    SOFT_SHELL_SAT_THRESHOLD,
    _bhattacharyya_distance,
    _to_hsv,
)


def _make_bgr_frame(h: int = 120, w: int = 160, *, b: int, g: int, r: int) -> np.ndarray:
    return np.full((h, w, 3), [b, g, r], dtype=np.uint8)


class TestBhattacharyyaDistance:
    def test_identical_histograms(self):
        h = np.array([0.25, 0.25, 0.25, 0.25])
        assert _bhattacharyya_distance(h, h) == pytest.approx(0.0, abs=1e-6)

    def test_disjoint_histograms(self):
        h1 = np.array([1.0, 0.0, 0.0, 0.0])
        h2 = np.array([0.0, 0.0, 0.0, 1.0])
        dist = _bhattacharyya_distance(h1, h2)
        assert dist > 5.0  # should be very large (near -ln(ε))

    def test_symmetry(self):
        rng = np.random.default_rng(42)
        h1 = rng.dirichlet(np.ones(8))
        h2 = rng.dirichlet(np.ones(8))
        assert _bhattacharyya_distance(h1, h2) == pytest.approx(
            _bhattacharyya_distance(h2, h1), rel=1e-5
        )


class TestAnalyzeShellTexture:
    def test_desaturated_frame_is_soft(self):
        # Very pale (low saturation) BGR frame → soft shell
        pale_frame = _make_bgr_frame(b=200, g=210, r=205)
        result = analyze_shell_texture(pale_frame)
        assert result.shell_type == ShellType.SOFT
        assert result.confidence > 0.0

    def test_saturated_dark_frame_is_hard(self):
        # Rich dark blue-green as a typical hard-shell carapace
        dark_green = _make_bgr_frame(b=60, g=100, r=20)
        result = analyze_shell_texture(dark_green)
        assert result.shell_type == ShellType.HARD

    def test_none_frame_returns_unknown(self):
        result = analyze_shell_texture(None)  # type: ignore[arg-type]
        assert result.shell_type == ShellType.UNKNOWN
        assert result.confidence == 0.0

    def test_empty_array_returns_unknown(self):
        result = analyze_shell_texture(np.array([]))
        assert result.shell_type == ShellType.UNKNOWN

    def test_bbox_crops_correctly(self):
        frame = np.zeros((200, 200, 3), dtype=np.uint8)
        # Place a bright (unsaturated) patch in the bbox
        frame[50:100, 50:100] = [220, 220, 220]
        result = analyze_shell_texture(frame, carapace_bbox=(50, 50, 50, 50))
        assert result.shell_type == ShellType.SOFT

    def test_median_saturation_in_result(self):
        frame = _make_bgr_frame(b=200, g=210, r=205)
        result = analyze_shell_texture(frame)
        assert result.median_saturation >= 0.0
        assert result.median_saturation <= 255.0

    def test_bhattacharyya_in_result(self):
        frame = _make_bgr_frame(b=60, g=100, r=20)
        result = analyze_shell_texture(frame)
        assert result.bhattacharyya_distance >= 0.0
