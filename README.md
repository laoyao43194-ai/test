# HafaFish 渔业实时交易平台

A full-stack fishing marketplace implementing **Escrow & Commitment** and a **Reputation Leaderboard (Red/Black List)** system for the Hafa fishing community.

---

## Features

### 1. 竞价抢单与保证金机制 (Escrow & Commitment)

- Buyers post purchase demands on the homepage with an automatic **10% deposit** locked into escrow.
- Fishermen at sea browse open orders and submit competitive bids (price per lb + estimated arrival time).
- When a buyer accepts a bid, the system atomically:
  - Marks the order `COMMITTED_IN_TRANSIT`
  - Locks the escrow account to the matched fisherman
  - Rejects all other pending bids
- **Dual protection**:
  - Fisherman: deposit is secured before the boat docks — no risk of buyer backing out.
  - Buyer: Grade-A goods are reserved exclusively for them, nobody else can intercept.
- Cancellation after commitment triggers a **50% deposit penalty** compensating the other party.
- On shore verification (`DOCKED → COMPLETED`), the escrow deposit is released to the fisherman.

**Order State Machine:**
```
OPEN → COMMITTED_IN_TRANSIT → DOCKED → COMPLETED
                           ↘ DISPUTED → COMPLETED / CANCELLED
                    ↘ CANCELLED (with or without penalty)
```

### 2. 诚信交易红黑榜 (Reputation Leaderboard)

**Scoring Algorithm (0–100 total score):**

| Component | Weight | Description |
|-----------|--------|-------------|
| 履约率 Completion Rate | **50%** | Completed / all terminal orders. Each escrow penalty deducts 5 points. |
| 规格准确度 Quality Accuracy | **30%** | For fishermen: `100 - abs(AI_scan_score - dock_score)`. For buyers: non-dispute rate. |
| 评价分 Review Score | **20%** | Average star rating (1–5) converted to 0–100. |

**Tier thresholds:**

| Tier | Score | Meaning |
|------|-------|---------|
| 🌟 RED_STAR | ≥ 85 | 诚信之星 — Trusted partner, preferred by the platform |
| ✅ NORMAL | ≥ 60 | Standard |
| ⚠️ WARNING | ≥ 40 | Watch list |
| ⚫ BLACKLISTED | < 40 | 避雷针 — High-risk; other users may demand double deposit |

---

## Project Structure

```
workspace/
├── app/
│   ├── main.py            # FastAPI app + demo seed data
│   ├── database.py        # SQLite + SQLAlchemy setup
│   ├── models.py          # ORM models (User, Order, Bid, EscrowAccount, Review, ReputationRecord)
│   ├── schemas.py         # Pydantic request/response schemas
│   └── routers/
│       ├── users.py       # User CRUD
│       ├── orders.py      # Order lifecycle + escrow settlement
│       ├── bids.py        # Bid placement + acceptance (triggers escrow lock)
│       └── reputation.py  # Score computation + leaderboard endpoints
├── frontend/
│   ├── index.html         # Order marketplace (homepage)
│   ├── reputation.html    # Red/Black leaderboard
│   └── static/
│       ├── css/style.css
│       └── js/api.js
├── requirements.txt
└── README.md
```

---

## Quick Start

```bash
# Install dependencies
pip install -r requirements.txt

# Start the server (seeds demo data on first run)
python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# Open in browser
open http://localhost:8000
```

## API Docs

Interactive Swagger UI: `http://localhost:8000/docs`

### Key Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/orders/` | Post a demand (deducts 10% deposit from buyer balance) |
| `POST` | `/bids/` | Fisherman places a bid |
| `POST` | `/bids/accept` | Buyer accepts bid → escrow locks → `COMMITTED_IN_TRANSIT` |
| `PATCH` | `/orders/{id}/status` | Update order status (DOCKED, COMPLETED, CANCELLED) |
| `POST` | `/reputation/reviews` | Post a mutual review after completion |
| `GET` | `/reputation/leaderboard/red` | 🌟 Top performers (Red List) |
| `GET` | `/reputation/leaderboard/black` | ⚫ Risky users (Black List) |
| `GET` | `/reputation/leaderboard/all` | Full ranking |
| `GET` | `/reputation/user/{id}` | Individual score card |

---

## Demo Accounts

| Name | Role | Notes |
|------|------|-------|
| Ali Hassan | Buyer | Has one completed order + one cancellation penalty |
| Fatima Al-Rashid | Buyer | Order in transit with Khalid |
| Rashid Nasser | Buyer | Open order awaiting bids |
| Omar Al-Saeed | Fisherman | Completed one Tiger Prawn delivery (⭐ 5 stars) |
| Khalid Mubarak | Fisherman | In transit with Grouper order |
| Yusuf Ibrahim | Fisherman | Just completed first Yellowfin order |
