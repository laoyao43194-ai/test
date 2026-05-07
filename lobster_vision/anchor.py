"""
Dynamic anchor detection for moving lobsters on a wet deck.

Problem: A single-frame keypoint can land on a struggling appendage,
giving a wildly wrong tip position. We track anchor candidates across
a short window and keep the most spatially-stable one.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import List, Optional, Tuple

import numpy as np

Point = Tuple[float, float]


@dataclass
class AnchorCandidate:
    point: Point
    confidence: float


class DynamicAnchorDetector:
    """
    Accumulates anchor candidates over a rolling window and returns
    the consensus tip positions (head and tail) used for length measurement.

    Parameters
    ----------
    window_size:
        How many frames to keep in the rolling buffer.
    stability_radius:
        Candidates within this many pixels of the current median are
        considered "stable" and contribute to the final estimate.
    """

    def __init__(self, window_size: int = 5, stability_radius: float = 15.0) -> None:
        self.window_size = window_size
        self.stability_radius = stability_radius
        self._head_buffer: deque[AnchorCandidate] = deque(maxlen=window_size)
        self._tail_buffer: deque[AnchorCandidate] = deque(maxlen=window_size)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def update(
        self,
        head: AnchorCandidate,
        tail: AnchorCandidate,
    ) -> None:
        """Push new candidates from the latest frame into the buffers."""
        self._head_buffer.append(head)
        self._tail_buffer.append(tail)

    def get_stable_anchors(self) -> Optional[Tuple[Point, Point]]:
        """
        Return the median-stabilised (head, tail) anchor pair, or None
        when the buffer does not yet have enough data.
        """
        if len(self._head_buffer) < 2:
            return None
        head = self._median_anchor(list(self._head_buffer))
        tail = self._median_anchor(list(self._tail_buffer))
        if head is None or tail is None:
            return None
        return head, tail

    def reset(self) -> None:
        self._head_buffer.clear()
        self._tail_buffer.clear()

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _median_anchor(self, candidates: List[AnchorCandidate]) -> Optional[Point]:
        """
        Compute the weighted-median position, discarding outliers that
        deviate more than *stability_radius* pixels from the geometric
        median.
        """
        if not candidates:
            return None

        pts = np.array([c.point for c in candidates], dtype=np.float64)
        weights = np.array([c.confidence for c in candidates], dtype=np.float64)

        # Geometric (spatial) median as initial estimate
        median_pt = _geometric_median(pts, weights)

        # Discard points that are too far from the median (e.g. flailing leg tip)
        dists = np.linalg.norm(pts - median_pt, axis=1)
        mask = dists <= self.stability_radius
        if mask.sum() == 0:
            # All points are outliers → fall back to simple mean
            return (float(pts[:, 0].mean()), float(pts[:, 1].mean()))

        stable_pts = pts[mask]
        stable_weights = weights[mask]
        wx = float(np.average(stable_pts[:, 0], weights=stable_weights))
        wy = float(np.average(stable_pts[:, 1], weights=stable_weights))
        return (wx, wy)


# ---------------------------------------------------------------------------
# Geometric median (Weiszfeld's algorithm)
# ---------------------------------------------------------------------------

def _geometric_median(
    pts: "np.ndarray",
    weights: "np.ndarray",
    eps: float = 1e-5,
    max_iter: int = 200,
) -> "np.ndarray":
    """
    Approximate the weighted geometric median via Weiszfeld iterations.
    More robust to outliers than the arithmetic mean.
    """
    # Start from the weighted centroid
    estimate = np.average(pts, weights=weights, axis=0)
    for _ in range(max_iter):
        dists = np.linalg.norm(pts - estimate, axis=1)
        # Avoid division by zero for degenerate cases
        dists = np.where(dists < 1e-10, 1e-10, dists)
        w = weights / dists
        new_estimate = np.average(pts, weights=w, axis=0)
        if np.linalg.norm(new_estimate - estimate) < eps:
            break
        estimate = new_estimate
    return estimate
