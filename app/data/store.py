"""
In-memory data store for demo / development purposes.

A real deployment would swap this out for a database layer (Postgres + SQLAlchemy,
MongoDB, etc.).  The store is intentionally thin so the swap is low-friction.
"""

import datetime
from typing import Dict, Optional

from app.models.bounty import (
    BountyBoard,
    DemandStatus,
    HistoricalSpot,
    MarketHighlight,
)

# keyed by ISO date string, e.g. "2026-05-06"
_boards: Dict[str, BountyBoard] = {}


def _make_seed_board(target_date: datetime.date) -> BountyBoard:
    """Generate a realistic-looking seed board for any date."""
    highlights = [
        MarketHighlight(
            buyer="Buyer_A",
            spec="Large (2lb+)",
            price=14.5,
            status=DemandStatus.urgent,
            quantity_lbs=3000,
            notes="Needs live delivery before 14:00",
        ),
        MarketHighlight(
            buyer="Buyer_B",
            spec="Hard Shell",
            price=12.0,
            status=DemandStatus.active,
            quantity_lbs=5000,
        ),
        MarketHighlight(
            buyer="Buyer_C",
            spec="Medium (1-2lb)",
            price=11.0,
            status=DemandStatus.active,
            quantity_lbs=2500,
            notes="Accepts chilled",
        ),
        MarketHighlight(
            buyer="Buyer_D",
            spec="Jumbo (3lb+)",
            price=18.0,
            status=DemandStatus.urgent,
            quantity_lbs=800,
            notes="Export grade — perfect claws only",
        ),
    ]
    highlights_sorted = sorted(highlights, key=lambda h: h.price, reverse=True)

    return BountyBoard(
        date=target_date,
        total_demand_lbs=sum(h.quantity_lbs or 0 for h in highlights_sorted),
        market_highlights=highlights_sorted,
        global_high_price=max(h.price for h in highlights_sorted),
        my_historical_best_spot=HistoricalSpot(
            lat=44.64,
            lng=-63.57,
            **{"yield": "High"},
            last_visited=target_date - datetime.timedelta(days=3),
        ),
    )


def seed_defaults() -> None:
    """Pre-populate the store with today's board so the API has data on first run."""
    today = datetime.date.today()
    key = today.isoformat()
    if key not in _boards:
        _boards[key] = _make_seed_board(today)


def get_board(target_date: datetime.date) -> Optional[BountyBoard]:
    return _boards.get(target_date.isoformat())


def upsert_board(board: BountyBoard) -> BountyBoard:
    """Insert or replace the board for the given date. Returns the stored board."""
    key = board.board_date.isoformat()
    _boards[key] = board
    return board
