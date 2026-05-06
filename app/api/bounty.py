"""
Bounty Board API routes.

GET  /api/bounty-board          — fetch today's board (fisherman home screen)
GET  /api/bounty-board/{date}   — fetch a specific date's board
POST /api/bounty-board          — create / replace a board entry (buyer / admin)
"""

import datetime

from fastapi import APIRouter, HTTPException, status

from app.data.store import get_board, upsert_board
from app.models.bounty import BountyBoard, BountyBoardCreateRequest

router = APIRouter(prefix="/api/bounty-board", tags=["Bounty Board"])


@router.get("", response_model=BountyBoard, summary="Get today's bounty board")
def get_today() -> BountyBoard:
    """
    Returns the live bounty board for today.

    Called by the fisherman's home screen on app open.  The response includes
    total market demand, per-buyer highlights sorted by price, the global best
    price, and the fisherman's historical best fishing spot.
    """
    today = datetime.date.today()
    board = get_board(today)
    if board is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No bounty board found for {today.isoformat()}",
        )
    return board


@router.get(
    "/{target_date}",
    response_model=BountyBoard,
    summary="Get bounty board for a specific date",
)
def get_by_date(target_date: datetime.date) -> BountyBoard:
    board = get_board(target_date)
    if board is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No bounty board found for {target_date.isoformat()}",
        )
    return board


@router.post(
    "",
    response_model=BountyBoard,
    status_code=status.HTTP_201_CREATED,
    summary="Create or replace a bounty board (buyer / admin)",
)
def create_board(payload: BountyBoardCreateRequest) -> BountyBoard:
    """
    Buyers or admins POST their demand orders here.

    The API derives `global_high_price` automatically from `market_highlights`
    so the caller does not have to compute it.
    """
    if not payload.market_highlights:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="market_highlights must contain at least one entry",
        )

    highlights_sorted = sorted(
        payload.market_highlights, key=lambda h: h.price, reverse=True
    )
    global_high = max(h.price for h in highlights_sorted)

    board = BountyBoard(
        date=payload.board_date,
        total_demand_lbs=payload.total_demand_lbs,
        market_highlights=highlights_sorted,
        global_high_price=global_high,
        my_historical_best_spot=payload.my_historical_best_spot,
    )
    return upsert_board(board)
