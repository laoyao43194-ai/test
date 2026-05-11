# 🐟 Delivery Timer — Fish Market Feature

A real-time delivery tracking system for a fisherman-buyer marketplace. Once a bid is accepted, the fisherman's boat GPS is used to calculate the **Estimated Time of Arrival (ETA)** at the buyer's warehouse, with live WebSocket push updates to the buyer's dashboard.

---

## Features

### Fisherman Dashboard
- **Accept bids** and create deliveries with boat GPS coordinates
- **Landing Status toggle** with bilingual labels:
  - 🌊 **Heading to Port** (在途)
  - ⚓ **Docking** (靠岸中)
  - 📦 **Unloading** (卸货中)
- **Live GPS update** — recalculates ETA and pushes to buyer instantly
- **Delivery progress tracker** — visual step indicator
- Summary stats: active deliveries, next ETA, total bid value

### Buyer Dashboard
- **Real-time ETA countdown** (live ticker, urgent warning < 30 min)
- **Smart alerts**: docking notification, arrival confirmation, urgent ETA alerts
- **Preparation checklist** per delivery: holding tanks, ice, labor crew, scales, documents
- Full cargo manifest and distance display
- Auto-updates whenever fisherman changes GPS or status

### Backend API
- `GET  /api/deliveries` — list all active deliveries
- `GET  /api/deliveries/:id` — get single delivery
- `POST /api/deliveries` — accept bid and create delivery (auto-calculates ETA)
- `PATCH /api/deliveries/:id/gps` — update boat GPS → recalculate ETA → broadcast
- `PATCH /api/deliveries/:id/status` — update landing status → broadcast
- `GET  /api/landing-status-options` — get status enum with bilingual labels
- **WebSocket** `ws://localhost:3001` — real-time push to all connected clients

---

## ETA Calculation

```
ETA = Current Time + (Haversine Distance / Boat Speed)
```

- **Haversine formula** for GPS-to-warehouse distance
- Default boat speed: **12 knots** (~22.2 km/h)
- Recalculated every time the fisherman updates their GPS position

---

## Quick Start

### Prerequisites
- Node.js 18+

### Backend
```bash
cd delivery-timer/backend
npm install
npm start
# API: http://localhost:3001
# WebSocket: ws://localhost:3001
```

### Frontend
```bash
cd delivery-timer/frontend
npm install
npm start
# Open: http://localhost:3000
```

Or just open `delivery-timer/frontend/index.html` directly in a browser (with backend running).

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Browser (Single Page App)                  │
│                                                                    │
│  ┌─────────────────────┐        ┌──────────────────────────────┐  │
│  │  Fisherman Dashboard │        │      Buyer Dashboard         │  │
│  │  - Accept bid        │        │  - Live ETA countdown        │  │
│  │  - Update GPS        │        │  - Status alerts             │  │
│  │  - Set landing status│        │  - Preparation checklist     │  │
│  └──────────┬──────────┘        └──────────────┬───────────────┘  │
│             │  REST + WebSocket                 │ WebSocket push    │
└─────────────┼─────────────────────────────────-┼──────────────────┘
              │                                   │
┌─────────────▼───────────────────────────────────▼──────────────────┐
│                    Node.js / Express + ws                            │
│                                                                      │
│  REST API                    WebSocket Server                        │
│  POST /deliveries  →  ETA    broadcast() on every update            │
│  PATCH /gps        →  ETA    snapshot on connect                    │
│  PATCH /status     →  push                                          │
│                                                                      │
│  In-memory store (deliveries{})  ←  Haversine + speed calc          │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Demo Data

Two sample deliveries are seeded at startup:
1. **Captain Zhang Wei** → Blue Ocean Warehouse (Yellow Croaker + Hairtail, ¥28,500)
2. **Captain Liu Hai** → Sunrise Warehouse (Grouper + Shrimp, ¥19,200)

---

## Project Structure

```
delivery-timer/
├── backend/
│   ├── server.js          # Express + WebSocket server
│   └── package.json
├── frontend/
│   ├── index.html         # Single-page app (HTML + CSS + JS)
│   └── package.json
└── README.md
```
