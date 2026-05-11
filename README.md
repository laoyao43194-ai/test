# Trade Matcher — Fish Market Auction Platform

A full-stack fishing marketplace with live auctions, intelligent trade matching, digital QR receipts, delivery confirmation, and a dual-sided rating system.

## Features

| Feature | Description |
|---------|------------|
| **Live Auctions** | Fishermen list catches with weight, species, start price & timer |
| **Real-time Bidding** | Buyers place competitive bids; minimum increment enforced |
| **Trade Matcher** | When the timer expires, the highest bidder wins automatically |
| **QR Digital Receipts** | Two unique QR codes (fisherman + buyer) generated per matched trade |
| **Delivery Confirmation** | Buyer scans fisherman's QR on arrival; logs actual weight + final total |
| **Rating System** | Both parties rate *Quality Accuracy* and *Payment Speed* (1–5 stars) |

## Quick Start

```bash
cd trade_matcher
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Open **http://localhost:8000** in your browser.

## API Docs

Interactive Swagger UI available at **http://localhost:8000/docs**

## Key Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/users` | Register a user (fisherman / buyer) |
| `POST` | `/api/auctions` | Create a new auction |
| `POST` | `/api/auctions/{id}/bids` | Place a bid |
| `POST` | `/api/trades/match` | Run the trade matcher |
| `GET`  | `/api/trades/{id}/qr/fisherman` | Download fisherman QR receipt |
| `GET`  | `/api/trades/{id}/qr/buyer` | Download buyer QR receipt |
| `POST` | `/api/trades/deliver` | Confirm delivery via QR token + actual weight |
| `POST` | `/api/trades/{id}/rate` | Submit post-trade rating |

## Trade Flow

```
Fisherman lists catch → Buyers bid → Timer expires
   → Trade Matcher picks winner
   → QR receipts generated (fisherman + buyer)
   → Boat arrives: buyer scans fisherman QR + enters actual weight
   → Delivery confirmed, final price calculated
   → Both parties rate each other (Quality Accuracy + Payment Speed)
```

## Tech Stack

- **Backend**: FastAPI + SQLAlchemy (SQLite)
- **QR Codes**: `qrcode` + Pillow (styled PNG receipts)
- **Frontend**: Vanilla JS SPA, no build step required
