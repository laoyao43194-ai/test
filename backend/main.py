"""
Fisherman Marketplace API
Serves daily buyer demand data to the fisherman homepage.
"""
from __future__ import annotations

import json
from datetime import date, datetime
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

# ---------------------------------------------------------------------------
# Data models
# ---------------------------------------------------------------------------

class MarketHighlight(BaseModel):
    buyer: str
    spec: str
    price: float
    status: str          # "Urgent" | "Active" | "Closed"


class HistoricalSpot(BaseModel):
    lat: float
    lng: float
    yield_level: str     # "High" | "Medium" | "Low"


class DailyDemand(BaseModel):
    date: str
    total_demand_lbs: int
    market_highlights: List[MarketHighlight]
    global_high_price: float
    my_historical_best_spot: HistoricalSpot


# ---------------------------------------------------------------------------
# Mock demand database  (keyed by ISO date string)
# ---------------------------------------------------------------------------

DEMAND_DB: dict[str, dict] = {
    "2026-05-06": {
        "date": "2026-05-06",
        "total_demand_lbs": 15000,
        "market_highlights": [
            {"buyer": "Buyer_A", "spec": "Large (2lb+)", "price": 14.5, "status": "Urgent"},
            {"buyer": "Buyer_B", "spec": "Hard Shell",   "price": 12.0, "status": "Active"},
            {"buyer": "Buyer_C", "spec": "Soft Shell",   "price": 10.5, "status": "Active"},
            {"buyer": "Buyer_D", "spec": "Cull (1lb-)",  "price":  7.0, "status": "Active"},
        ],
        "global_high_price": 14.5,
        "my_historical_best_spot": {"lat": 44.64, "lng": -63.57, "yield_level": "High"},
    },
    "2026-05-05": {
        "date": "2026-05-05",
        "total_demand_lbs": 12800,
        "market_highlights": [
            {"buyer": "Buyer_A", "spec": "Large (2lb+)", "price": 13.8, "status": "Active"},
            {"buyer": "Buyer_B", "spec": "Hard Shell",   "price": 11.5, "status": "Active"},
        ],
        "global_high_price": 13.8,
        "my_historical_best_spot": {"lat": 44.61, "lng": -63.52, "yield_level": "Medium"},
    },
}


# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------

app = FastAPI(
    title="Fisherman Marketplace API",
    description="Daily buyer demand feed for the fisherman homepage",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# API routes
# ---------------------------------------------------------------------------

@app.get("/api/daily-demand", response_model=DailyDemand, tags=["Demand"])
def get_daily_demand(
    date_str: Optional[str] = Query(
        default=None,
        alias="date",
        description="ISO date (YYYY-MM-DD). Defaults to today.",
        example="2026-05-06",
    )
) -> DailyDemand:
    """Return the latest buyer demand snapshot for the requested date.

    If no *date* query param is supplied the current UTC date is used.
    Falls back to the most recent available date when no data exists for
    the requested date, so the homepage always has something to show.
    """
    target = date_str or str(date.today())

    if target in DEMAND_DB:
        return DEMAND_DB[target]

    # Fallback: latest available date
    if DEMAND_DB:
        latest_key = max(DEMAND_DB.keys())
        return DEMAND_DB[latest_key]

    raise HTTPException(status_code=404, detail="No demand data available.")


@app.get("/api/demand-history", response_model=List[DailyDemand], tags=["Demand"])
def get_demand_history() -> List[DailyDemand]:
    """Return all available daily demand records, newest first."""
    records = sorted(DEMAND_DB.values(), key=lambda r: r["date"], reverse=True)
    return records


@app.get("/health", tags=["System"])
def health() -> dict:
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat() + "Z"}


# ---------------------------------------------------------------------------
# Serve frontend static files
# ---------------------------------------------------------------------------

FRONTEND_DIR = Path(__file__).parent.parent / "frontend"

if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")

    @app.get("/", include_in_schema=False)
    def index():
        return FileResponse(str(FRONTEND_DIR / "index.html"))
