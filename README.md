# 渔获交易平台 — Fishing Market Platform

A real-time market data platform for fishermen. The **Bounty Board** (赏金看板) is the core home-screen feature: it surfaces today's buyer demand, live prices, and the fisherman's personal best historical fishing spot — all in one API call.

---

## Project Structure

```
.
├── app/
│   ├── main.py              # FastAPI application entry point
│   ├── api/
│   │   └── bounty.py        # Bounty Board REST routes
│   ├── models/
│   │   └── bounty.py        # Pydantic data models / schemas
│   └── data/
│       └── store.py         # In-memory store + seed data
├── frontend/
│   └── index.html           # Bounty Board dashboard (vanilla HTML/JS)
├── requirements.txt
└── README.md
```

---

## Quick Start

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload
```

- Dashboard:    http://localhost:8000/
- API docs:     http://localhost:8000/docs
- ReDoc:        http://localhost:8000/redoc

---

## Bounty Board API

### `GET /api/bounty-board`
Returns today's bounty board. Called by the fisherman's home screen on app open.

**Response schema:**
```json
{
  "date": "2026-05-06",
  "total_demand_lbs": 11300,
  "market_highlights": [
    {
      "buyer": "Buyer_D",
      "spec": "Jumbo (3lb+)",
      "price": 18.0,
      "status": "Urgent",
      "quantity_lbs": 800,
      "notes": "Export grade — perfect claws only"
    },
    {
      "buyer": "Buyer_A",
      "spec": "Large (2lb+)",
      "price": 14.5,
      "status": "Urgent",
      "quantity_lbs": 3000,
      "notes": "Needs live delivery before 14:00"
    },
    {
      "buyer": "Buyer_B",
      "spec": "Hard Shell",
      "price": 12.0,
      "status": "Active",
      "quantity_lbs": 5000,
      "notes": null
    },
    {
      "buyer": "Buyer_C",
      "spec": "Medium (1-2lb)",
      "price": 11.0,
      "status": "Active",
      "quantity_lbs": 2500,
      "notes": "Accepts chilled"
    }
  ],
  "global_high_price": 18.0,
  "my_historical_best_spot": {
    "lat": 44.64,
    "lng": -63.57,
    "yield": "High",
    "last_visited": "2026-05-03"
  }
}
```

### `GET /api/bounty-board/{date}`
Fetch a board for any specific date (ISO 8601, e.g. `2026-05-06`).

### `POST /api/bounty-board`
Create or replace a bounty board entry. `global_high_price` is derived automatically from `market_highlights`.

**Request body:**
```json
{
  "date": "2026-05-06",
  "total_demand_lbs": 15000,
  "market_highlights": [
    {"buyer": "Buyer_A", "spec": "Large (2lb+)", "price": 14.5, "status": "Urgent"},
    {"buyer": "Buyer_B", "spec": "Hard Shell", "price": 12.0, "status": "Active"}
  ],
  "my_historical_best_spot": {"lat": 44.64, "lng": -63.57, "yield": "High"}
}
```

---

## Data Models

| Field | Type | Description |
|---|---|---|
| `date` | `date` | Calendar date this snapshot applies to |
| `total_demand_lbs` | `float` | Aggregate demand across all active buyers (lbs) |
| `market_highlights` | `list[MarketHighlight]` | Buyer orders sorted by price descending |
| `global_high_price` | `float` | Highest offered price per lb today |
| `my_historical_best_spot` | `HistoricalSpot \| null` | Fisherman's personal GPS best spot |

### `MarketHighlight`
| Field | Type | Description |
|---|---|---|
| `buyer` | `str` | Buyer identifier |
| `spec` | `str` | Product specification |
| `price` | `float` | Offered price per lb (USD) |
| `status` | `DemandStatus` | `Urgent` / `Active` / `Filled` / `Closed` |
| `quantity_lbs` | `float \| null` | Remaining demand quantity |
| `notes` | `str \| null` | Special requirements |

### `HistoricalSpot`
| Field | Type | Description |
|---|---|---|
| `lat` | `float` | Latitude |
| `lng` | `float` | Longitude |
| `yield` | `str` | Yield rating: `High` / `Medium` / `Low` |
| `last_visited` | `date \| null` | When this spot was last productive |

---

## Replacing the In-Memory Store

`app/data/store.py` exposes three functions: `get_board`, `upsert_board`, and `seed_defaults`. Swap these implementations for a database layer (PostgreSQL + SQLAlchemy, MongoDB, Redis, etc.) without touching the API routes or models.
