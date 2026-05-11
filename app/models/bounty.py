import datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field


class DemandStatus(str, Enum):
    urgent = "Urgent"
    active = "Active"
    filled = "Filled"
    closed = "Closed"


class MarketHighlight(BaseModel):
    buyer: str = Field(..., description="Buyer identifier / company name")
    spec: str = Field(..., description="Product specification (e.g. 'Large (2lb+)', 'Hard Shell')")
    price: float = Field(..., gt=0, description="Offered price per lb in USD")
    status: DemandStatus = Field(..., description="Current status of this demand order")
    quantity_lbs: Optional[float] = Field(
        None, ge=0, description="Remaining quantity needed in lbs; None = open-ended"
    )
    notes: Optional[str] = Field(None, description="Buyer notes or special requirements")


class HistoricalSpot(BaseModel):
    lat: float = Field(..., ge=-90, le=90, description="Latitude of fishing spot")
    lng: float = Field(..., ge=-180, le=180, description="Longitude of fishing spot")
    yield_level: str = Field(..., alias="yield", description="Yield rating: High / Medium / Low")
    last_visited: Optional[datetime.date] = Field(None, description="Date this spot was last productive")

    model_config = {"populate_by_name": True}


class BountyBoard(BaseModel):
    """
    Daily bounty board snapshot delivered to a fisherman on the home screen.

    Combines real-time buyer demand with the fisherman's personal catch history
    so they can decide where to fish and which specs to target before heading out.
    """

    board_date: datetime.date = Field(..., alias="date", description="Calendar date this snapshot applies to")
    total_demand_lbs: float = Field(
        ..., ge=0, description="Aggregate demand across all active buyers for the day (lbs)"
    )
    market_highlights: List[MarketHighlight] = Field(
        default_factory=list,
        description="Top buyer orders sorted by price descending",
    )
    global_high_price: float = Field(
        ..., gt=0, description="Highest offered price per lb across all active orders today"
    )
    my_historical_best_spot: Optional[HistoricalSpot] = Field(
        None,
        description="Fisherman's personal best-performing GPS spot based on prior catches",
    )

    model_config = {"populate_by_name": True}


class BountyBoardCreateRequest(BaseModel):
    """Payload for creating / seeding a new daily bounty board entry (admin / buyer use)."""

    board_date: datetime.date = Field(..., alias="date")
    total_demand_lbs: float = Field(..., ge=0)
    market_highlights: List[MarketHighlight] = Field(default_factory=list)
    my_historical_best_spot: Optional[HistoricalSpot] = None

    model_config = {"populate_by_name": True}
