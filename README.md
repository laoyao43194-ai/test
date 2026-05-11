# Fisher's Market — Daily Demand Board

A lightweight fisherman dashboard that fetches the day's latest buyer demand when the homepage loads.

## Features

- **Homepage auto-fetch** — on load, pulls today's buyer demand snapshot from `/api/daily-demand`
- **KPI strip** — best price/lb, total demand (lbs), active buyer count, urgent order alert
- **Buyer demand table** — sorted by price, with spec, price, and status (Urgent / Active / Closed)
- **Best fishing spot panel** — animated ocean map with coordinates and yield level
- **Price comparison bars** — relative bar chart across all buyers
- **Graceful offline fallback** — if the server is unreachable the UI shows cached demo data and an error banner
- **Refresh button** — re-fetches on demand without a page reload

## Quick Start

```bash
# Install Python dependencies
pip install -r backend/requirements.txt

# Start the API + frontend server
python3 -m uvicorn backend.main:app --reload --port 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/daily-demand?date=YYYY-MM-DD` | Today's buyer demand snapshot (defaults to today; falls back to most recent date) |
| `GET` | `/api/demand-history` | All available daily demand records, newest first |
| `GET` | `/health` | Health check |

### Example response — `/api/daily-demand`

```json
{
  "date": "2026-05-06",
  "total_demand_lbs": 15000,
  "market_highlights": [
    {"buyer": "Buyer_A", "spec": "Large (2lb+)", "price": 14.5, "status": "Urgent"},
    {"buyer": "Buyer_B", "spec": "Hard Shell",   "price": 12.0, "status": "Active"}
  ],
  "global_high_price": 14.5,
  "my_historical_best_spot": {"lat": 44.64, "lng": -63.57, "yield_level": "High"}
}
```

## Project Structure

```
backend/
  main.py            # FastAPI app — data models, mock DB, API routes, static file serving
  requirements.txt   # Python dependencies

frontend/
  index.html         # Fisherman homepage — fetches demand on load, renders dashboard
```
