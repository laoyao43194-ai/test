# 🦞 Halifax Lobster Marketplace

A peer-to-peer lobster trading platform for Halifax harbour fishermen and buyers,
built with **FastAPI** (backend) + **vanilla JS SPA** (frontend).

## Payment Features

### 1. Dead-Loss Adjustment (Culls / Dead Loss)
Buyers can upload photos of dead/cull lobsters received in a shipment and enter
the dead weight. The system automatically:
- Deducts the dead weight from the billable weight
- Recalculates the order total
- Stores the evidence photos for dispute resolution
- Updates the Stripe PaymentIntent amount before capture

**Endpoint:** `POST /orders/{id}/dead-loss`  
Accepts multipart form: `dead_weight_lbs`, `notes`, and one or more `photos` files.

### 2. Quality Bonus (Grades)
Buyers can voluntarily add a per-pound bonus on top of the agreed price to reward
exceptional catch quality. The bonus can be:
- Entered as a dollar amount per lb (e.g. $0.50/lb)
- Applied before or after dead-loss adjustment
- Updated multiple times (latest value wins)

**Endpoint:** `POST /orders/{id}/quality-bonus`  
Body: `{ "bonus_per_lb": 0.50, "notes": "Exceptional size and colour" }`

### 3. Stripe Escrow (Trust Backbone)
Fishermen can see funds before releasing their catch:

```
[Buyer pays → Stripe holds funds]
        ↓
[Buyer submits dead-loss / quality bonus → amounts adjusted]
        ↓
[Fisherman confirms delivery → Stripe captures & transfers]
```

- Uses Stripe PaymentIntent in **manual-capture mode** for the escrow hold
- Connected Accounts (`on_behalf_of` + `transfer_data`) route funds directly to
  the fisherman's Stripe account on capture
- Falls back to **mock mode** when `STRIPE_SECRET_KEY` is not set (full demo)

**Endpoints:**
- `POST /orders/{id}/escrow/create` – creates PaymentIntent, returns `client_secret`
- `POST /orders/{id}/escrow/release` – captures funds, releases to fisherman
- `POST /webhooks/stripe` – Stripe webhook handler

---

## Quick Start

```bash
cd lobster-app/backend
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Open http://localhost:8000

### Demo accounts (pre-seeded)

| Role       | Email             | Password  |
|------------|-------------------|-----------|
| Fisherman  | fisher@demo.com   | demo1234  |
| Buyer      | buyer@demo.com    | demo1234  |

### Environment variables

| Variable              | Description                                          |
|-----------------------|------------------------------------------------------|
| `STRIPE_SECRET_KEY`   | Stripe secret key (`sk_live_…` or `sk_test_…`)       |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret from Stripe dashboard        |
| `JWT_SECRET`          | JWT signing secret (default: dev placeholder)        |

---

## API Reference

Visit http://localhost:8000/docs for the interactive Swagger UI.

### Full Order Lifecycle

```
POST /auth/login              → get JWT token
POST /orders                  → fisherman creates order
POST /orders/{id}/escrow/create   → buyer funds escrow (Stripe PaymentIntent)
POST /orders/{id}/dead-loss       → buyer uploads dead-lobster photos + weight
POST /orders/{id}/quality-bonus   → buyer adds per-lb bonus
POST /orders/{id}/escrow/release  → fisherman releases funds on delivery
```

---

## Production Deployment Notes

1. **Replace in-memory DB** with PostgreSQL (e.g. via `asyncpg` + `SQLAlchemy 2.0`)
2. **Connect Stripe accounts** via `/connect/stripe` OAuth flow so transfers land in
   each fisherman's bank account automatically
3. **Set `STRIPE_SECRET_KEY`** and `STRIPE_WEBHOOK_SECRET` in environment
4. **File uploads** should go to S3/R2 instead of local filesystem (`UPLOAD_DIR`)
5. **JWT_SECRET** must be a long random string in production

---

## Project Structure

```
lobster-app/
├── backend/
│   ├── main.py           # FastAPI app, all API routes
│   ├── models.py         # Pydantic domain models
│   ├── database.py       # In-memory DB (replace with PostgreSQL)
│   ├── auth.py           # JWT helpers
│   ├── stripe_service.py # Stripe escrow logic
│   └── requirements.txt
└── frontend/
    ├── index.html        # Single-page app shell
    ├── style.css         # Dark theme design system
    └── app.js            # SPA logic (auth, orders, modals)
```
