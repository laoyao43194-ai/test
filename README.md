# 🎣 渔获物流平台 — Fishing Logistics Platform

A full-stack real-time logistics system for the fishing marketplace, implementing three feature groups:

---

## Features

### 第一组 — 预计送达时间 (ETA) & 在途状态

**Delivery Timer with Landing Status Toggle**

- Once a bid is accepted, the fisherman starts a delivery and the system calculates **ETA** based on:
  - Boat's current GPS coordinates
  - Buyer's warehouse location (Haversine formula + speed profile by status)
- **Landing Status** toggle with three states:
  - ⛵ `在途` (Heading to Port) — boat at sea, ~18 km/h
  - ⚓ `靠岸中` (Docking) — slow harbour approach, ~5 km/h
  - 📦 `卸货中` (Unloading) — stationary, ETA = 0
- Buyer dashboard auto-updates via **Socket.IO** with ETA and preparation hints (暂养池, 人手)

---

### 第二组 — 实时物流追踪地图

**Live Tracking Map (Leaflet + Socket.IO)**

- Real-time GPS coordinates are shared **only** with the winning buyer
- Interactive **Leaflet map** showing:
  - ⛵ Fisherman's current position (live marker)
  - 🏭 Buyer's warehouse (destination marker)
  - Dashed teal line = estimated remaining route
  - Blue path = historical track
- **Distance remaining** (km) and **ETA** stats panel
- **5-Minute Alert** — when ETA ≤ 5 minutes, buyer receives a `five_minute_alert` socket event with a push notification banner to prepare holding tanks and labour

---

### 第三组 — 数字化交接单 (Digital Handover)

**QR Code-based delivery confirmation**

- Fisherman's phone displays a **QR Code** containing `{ delivery_id, bid_id }`
- Buyer scans (or pastes) the QR payload and enters:
  - **Final Verified Weight** (kg) — actual measured weight
  - **Water Temperature at Arrival** (°C) — cold-chain quality check
- On confirmation:
  - Transaction status → `completed`
  - Settlement amount calculated automatically (`final_weight × price_per_kg`)
  - Record archived in the database for traceability

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js + Express |
| Real-time | Socket.IO |
| Database | SQLite (better-sqlite3) |
| QR Code | `qrcode` npm package |
| Frontend | React 18 + Vite |
| Styling | Tailwind CSS |
| Maps | Leaflet.js |

---

## Quick Start

```bash
# 1. Install all dependencies
npm run install:all

# 2. Build the frontend
npm run build

# 3. Start the server (serves both API + frontend)
npm start

# Open http://localhost:3001
```

### Development mode (hot reload)

```bash
# Terminal 1 — Backend
npm run dev:backend

# Terminal 2 — Frontend (with Vite proxy to :3001)
npm run dev:frontend
# Open http://localhost:3000
```

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/users` | List all demo users |
| GET | `/api/bids` | List bids |
| GET | `/api/deliveries` | List deliveries (`?buyer_id=` / `?fisherman_id=`) |
| POST | `/api/deliveries` | Create delivery from accepted bid |
| GET | `/api/deliveries/:id` | Get delivery detail |
| PATCH | `/api/deliveries/:id/status` | Update landing status |
| PATCH | `/api/deliveries/:id/location` | Push GPS update |
| GET | `/api/deliveries/:id/qr` | Get QR code (data URL) |
| GET | `/api/deliveries/:id/location-history` | Get path history |
| POST | `/api/deliveries/:id/handover` | Complete digital handover |

### Socket.IO Events

**Client → Server:**
- `join_delivery` `{ delivery_id, user_id, role }`
- `update_location` `{ delivery_id, lat, lng }`
- `update_landing_status` `{ delivery_id, landing_status }`
- `complete_handover` `{ delivery_id, final_weight, water_temp, qr_payload }`

**Server → Client:**
- `location_update` — live GPS + ETA update
- `status_update` — landing status changed
- `five_minute_alert` — buyer alert when ETA ≤ 5 min
- `handover_completed` — transaction finalized

---

## Demo Users (pre-seeded)

| ID | Name | Role |
|----|------|------|
| `fisherman-001` | 张渔夫 (Zhang) | Fisherman |
| `fisherman-002` | 李船长 (Li) | Fisherman |
| `buyer-001` | 王买家 (Wang Seafood Co.) | Buyer |
| `buyer-002` | 赵买家 (Zhao Aquatic) | Buyer |

Use the **user switcher** dropdown in the top nav to switch perspectives between fisherman and buyer.
