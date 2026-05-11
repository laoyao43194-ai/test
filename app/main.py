"""
Fishing Market Platform — Backend Entry Point

Start with:
    uvicorn app.main:app --reload

Interactive docs:
    http://localhost:8000/docs
    http://localhost:8000/redoc
"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.bounty import router as bounty_router
from app.data.store import seed_defaults

app = FastAPI(
    title="Fishing Market Platform",
    description=(
        "Real-time market data API for fishermen.\n\n"
        "The **Bounty Board** endpoint (`/api/bounty-board`) is the primary data feed "
        "for the fisherman's home screen: it surfaces today's buyer demand, live prices, "
        "and the fisherman's personal best historical fishing spot."
    ),
    version="0.1.0",
    contact={"name": "Platform Team"},
    license_info={"name": "MIT"},
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(bounty_router)

# Serve static frontend files
app.mount("/static", StaticFiles(directory="frontend"), name="static")


@app.on_event("startup")
def on_startup() -> None:
    seed_defaults()


@app.get("/", include_in_schema=False)
def root() -> FileResponse:
    return FileResponse("frontend/index.html")


@app.get("/health", tags=["System"])
def health() -> dict:
    return {"status": "ok"}
