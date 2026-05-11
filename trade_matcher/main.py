"""
Trade Matcher — Fishing Marketplace
=====================================
FastAPI application entry point.

Features:
  • Live auctions with real-time bidding
  • Automatic Trade Matching when auction time expires (highest bidder wins)
  • Digital QR receipts generated for fisherman and buyer
  • Delivery confirmation (buyer scans fisherman's QR on boat arrival)
  • Post-trade rating system (Quality Accuracy + Payment Speed)
"""
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.database import init_db
from backend.routers import auctions, trades, users

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    logging.getLogger(__name__).info("Database initialised.")
    yield


app = FastAPI(
    title="Trade Matcher — Fishing Marketplace",
    description=(
        "End-to-end auction and trade platform for fresh fish. "
        "Supports live bidding, trade matching, QR receipts, delivery "
        "confirmation, and a dual-sided rating system."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── API routers ────────────────────────────────────────────────────────────────
app.include_router(users.router, prefix="/api")
app.include_router(auctions.router, prefix="/api")
app.include_router(trades.router, prefix="/api")

# ── Static frontend ────────────────────────────────────────────────────────────
FRONTEND_DIR = Path(__file__).parent / "frontend"
QR_DIR = Path(__file__).parent / "qr_codes"
QR_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/qr", StaticFiles(directory=str(QR_DIR)), name="qr_codes")
app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
