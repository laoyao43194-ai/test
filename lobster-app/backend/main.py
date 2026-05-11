"""
Halifax Lobster Marketplace – FastAPI backend.

Key payment features implemented:
  1. Dead-Loss Adjustment  (POST /orders/{id}/dead-loss)
  2. Quality Bonus         (POST /orders/{id}/quality-bonus)
  3. Stripe Escrow         (POST /orders/{id}/escrow/create & /release)
"""
from __future__ import annotations

import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import List, Optional

import aiofiles
from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    HTTPException,
    Request,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from auth import create_access_token, get_current_user_id
from database import db
from models import (
    CreatePaymentIntentRequest,
    CreatePaymentIntentResponse,
    DeadLossAdjustment,
    OrderCreate,
    OrderOut,
    OrderStatus,
    QualityBonus,
    ReleaseEscrowRequest,
    ReleaseEscrowResponse,
    UserCreate,
    UserLogin,
    UserOut,
)
from stripe_service import (
    capture_payment_intent,
    create_payment_intent,
    update_payment_intent_amount,
)

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------

UPLOAD_DIR = Path(__file__).parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

app = FastAPI(
    title="Halifax Lobster Marketplace",
    description="Peer-to-peer lobster trading with escrow payments, dead-loss adjustments, and quality bonuses.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded photos
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

# Serve the frontend SPA from ../frontend
FRONTEND_DIR = Path(__file__).parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


# ---------------------------------------------------------------------------
# Helper: user -> UserOut dict
# ---------------------------------------------------------------------------

def _user_out(u: dict) -> dict:
    return {
        "id": u["id"],
        "name": u["name"],
        "email": u["email"],
        "role": u["role"],
        "harbor": u["harbor"],
        "created_at": u["created_at"].isoformat(),
    }


def _order_out(o: dict) -> dict:
    result = dict(o)
    result["created_at"] = o["created_at"].isoformat()
    result["updated_at"] = o["updated_at"].isoformat()
    return result


# ---------------------------------------------------------------------------
# Root – serve frontend
# ---------------------------------------------------------------------------

@app.get("/", response_class=HTMLResponse, include_in_schema=False)
async def root():
    index = FRONTEND_DIR / "index.html"
    if index.exists():
        return HTMLResponse(content=index.read_text())
    return HTMLResponse("<h1>Halifax Lobster Marketplace API</h1><p>Visit <a href='/docs'>/docs</a></p>")


# ---------------------------------------------------------------------------
# Auth endpoints
# ---------------------------------------------------------------------------

@app.post("/auth/register", tags=["Auth"])
async def register(payload: UserCreate):
    try:
        user = db.create_user(
            name=payload.name,
            email=payload.email,
            password=payload.password,
            role=payload.role.value,
            harbor=payload.harbor or "Halifax, NS",
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    token = create_access_token({"sub": user["id"], "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "user": _user_out(user)}


@app.post("/auth/login", tags=["Auth"])
async def login(payload: UserLogin):
    user = db.get_user_by_email(payload.email)
    if not user or not db.verify_password(payload.password, user["hashed_password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = create_access_token({"sub": user["id"], "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "user": _user_out(user)}


@app.get("/auth/me", tags=["Auth"])
async def me(current_user_id: str = Depends(get_current_user_id)):
    user = db.get_user(current_user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return _user_out(user)


# ---------------------------------------------------------------------------
# Orders
# ---------------------------------------------------------------------------

@app.post("/orders", tags=["Orders"])
async def create_order(
    payload: OrderCreate,
    current_user_id: str = Depends(get_current_user_id),
):
    """Fisherman creates an order (offer) for a buyer."""
    user = db.get_user(current_user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user["role"] != "fisherman":
        raise HTTPException(status_code=403, detail="Only fishermen can create orders")

    buyer = db.get_user(payload.buyer_id)
    if not buyer:
        raise HTTPException(status_code=404, detail="Buyer not found")

    order = db.create_order(
        fisherman_id=current_user_id,
        buyer_id=payload.buyer_id,
        grade=payload.grade.value,
        weight_lbs=payload.weight_lbs,
        price_per_lb=payload.price_per_lb,
        notes=payload.notes,
    )
    return _order_out(order)


@app.get("/orders", tags=["Orders"])
async def list_orders(current_user_id: str = Depends(get_current_user_id)):
    user = db.get_user(current_user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    orders = db.list_orders_for_user(current_user_id, user["role"])
    return [_order_out(o) for o in orders]


@app.get("/orders/{order_id}", tags=["Orders"])
async def get_order(order_id: str, current_user_id: str = Depends(get_current_user_id)):
    order = db.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if current_user_id not in (order["fisherman_id"], order["buyer_id"]):
        raise HTTPException(status_code=403, detail="Access denied")
    return _order_out(order)


# ---------------------------------------------------------------------------
# Feature 1: Dead-Loss Adjustment
# ---------------------------------------------------------------------------

@app.post("/orders/{order_id}/dead-loss", tags=["Adjustments"])
async def submit_dead_loss(
    order_id: str,
    dead_weight_lbs: float = Form(..., ge=0, description="Weight of dead lobsters (lbs)"),
    notes: Optional[str] = Form(None),
    photos: List[UploadFile] = File(default=[]),
    current_user_id: str = Depends(get_current_user_id),
):
    """
    Buyer submits dead-loss adjustment before final payment.
    Accepts multipart form with optional dead-lobster photos.
    The order's billable weight and total amount are recalculated.
    """
    order = db.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if current_user_id != order["buyer_id"]:
        raise HTTPException(status_code=403, detail="Only the buyer can submit dead-loss adjustments")

    if order["status"] not in ("pending", "escrow_held"):
        raise HTTPException(
            status_code=400,
            detail=f"Dead-loss adjustments can only be made on pending/escrow-held orders (current: {order['status']})",
        )

    if dead_weight_lbs > order["weight_lbs"]:
        raise HTTPException(status_code=400, detail="Dead weight cannot exceed total order weight")

    # Save uploaded photos
    photo_urls: List[str] = []
    for photo in photos:
        if photo.filename:
            ext = Path(photo.filename).suffix or ".jpg"
            filename = f"{order_id}_{uuid.uuid4().hex}{ext}"
            filepath = UPLOAD_DIR / filename
            async with aiofiles.open(filepath, "wb") as f:
                content = await photo.read()
                await f.write(content)
            photo_urls.append(f"/uploads/{filename}")

    order = db.update_order(
        order_id,
        dead_weight_lbs=dead_weight_lbs,
        dead_loss_photo_urls=photo_urls,
        dead_loss_notes=notes,
        status="adjustments_submitted",
    )

    # If there's an active PaymentIntent, update its amount
    if order["stripe_payment_intent_id"] and not order["stripe_payment_intent_id"].startswith("pi_mock_"):
        try:
            update_payment_intent_amount(order["stripe_payment_intent_id"], order["total_amount"])
        except Exception:
            pass  # non-fatal; amount will be corrected at capture time

    return {
        "message": "Dead-loss adjustment submitted",
        "dead_weight_lbs": dead_weight_lbs,
        "billable_weight_lbs": order["billable_weight_lbs"],
        "deducted_amount": round(dead_weight_lbs * order["price_per_lb"], 2),
        "new_total": order["total_amount"],
        "photo_urls": photo_urls,
        "order": _order_out(order),
    }


# ---------------------------------------------------------------------------
# Feature 2: Quality Bonus
# ---------------------------------------------------------------------------

@app.post("/orders/{order_id}/quality-bonus", tags=["Adjustments"])
async def submit_quality_bonus(
    order_id: str,
    payload: QualityBonus,
    current_user_id: str = Depends(get_current_user_id),
):
    """
    Buyer voluntarily adds a per-pound quality bonus for exceptional lobsters.
    Can be called multiple times (latest value wins).
    """
    order = db.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if current_user_id != order["buyer_id"]:
        raise HTTPException(status_code=403, detail="Only the buyer can add a quality bonus")

    if order["status"] not in ("pending", "escrow_held", "adjustments_submitted"):
        raise HTTPException(status_code=400, detail="Cannot add bonus to a completed/cancelled order")

    order = db.update_order(
        order_id,
        bonus_per_lb=payload.bonus_per_lb,
        bonus_notes=payload.notes,
        status=order["status"],
    )

    return {
        "message": "Quality bonus applied",
        "bonus_per_lb": payload.bonus_per_lb,
        "bonus_amount": order["bonus_amount"],
        "new_total": order["total_amount"],
        "order": _order_out(order),
    }


# ---------------------------------------------------------------------------
# Feature 3: Stripe Escrow
# ---------------------------------------------------------------------------

@app.post("/orders/{order_id}/escrow/create", tags=["Escrow"])
async def create_escrow(
    order_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    """
    Buyer initiates escrow: creates a Stripe PaymentIntent (manual-capture).
    Returns a client_secret the frontend uses with Stripe.js to collect payment.
    Funds are HELD but not released to the fisherman yet.
    """
    order = db.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if current_user_id != order["buyer_id"]:
        raise HTTPException(status_code=403, detail="Only the buyer can fund escrow")

    if order["status"] != "pending":
        raise HTTPException(status_code=400, detail=f"Order is already in status: {order['status']}")

    buyer = db.get_user(order["buyer_id"])
    fisherman = db.get_user(order["fisherman_id"])

    result = create_payment_intent(
        order_id=order_id,
        amount_cad=order["total_amount"],
        buyer_email=buyer["email"] if buyer else None,
        fisherman_stripe_account=fisherman.get("stripe_account_id") if fisherman else None,
    )

    db.update_order(
        order_id,
        stripe_payment_intent_id=result["payment_intent_id"],
        status="escrow_held",
    )

    return {
        "client_secret": result["client_secret"],
        "payment_intent_id": result["payment_intent_id"],
        "amount_cents": result["amount_cents"],
        "currency": "cad",
        "mock_mode": result.get("mock", True),
        "instructions": (
            "Use this client_secret with Stripe.js (stripe.confirmCardPayment) to "
            "authorise the payment. Funds will be held in escrow until the fisherman "
            "confirms delivery."
        ),
    }


@app.post("/orders/{order_id}/escrow/release", tags=["Escrow"])
async def release_escrow(
    order_id: str,
    current_user_id: str = Depends(get_current_user_id),
):
    """
    Fisherman triggers escrow release after confirming delivery.
    Captures the Stripe PaymentIntent at the final (adjusted) amount and
    transfers funds to the fisherman's connected account.
    """
    order = db.get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if current_user_id != order["fisherman_id"]:
        raise HTTPException(status_code=403, detail="Only the fisherman can release escrow")

    if order["status"] not in ("escrow_held", "adjustments_submitted"):
        raise HTTPException(
            status_code=400,
            detail=f"Escrow can only be released from escrow_held/adjustments_submitted (current: {order['status']})",
        )

    if not order["stripe_payment_intent_id"]:
        raise HTTPException(status_code=400, detail="No PaymentIntent found for this order")

    result = capture_payment_intent(
        payment_intent_id=order["stripe_payment_intent_id"],
        amount_cad=order["total_amount"],
    )

    db.update_order(
        order_id,
        stripe_transfer_id=result["transfer_id"],
        status="completed",
    )

    return {
        "message": "Escrow released – funds transferred to fisherman",
        "transfer_id": result["transfer_id"],
        "amount_transferred_cents": result["amount_cents"],
        "amount_transferred_cad": round(result["amount_cents"] / 100, 2),
        "mock_mode": result.get("mock", True),
        "order": _order_out(db.get_order(order_id)),
    }


# ---------------------------------------------------------------------------
# Stripe webhook (for async payment confirmations)
# ---------------------------------------------------------------------------

@app.post("/webhooks/stripe", tags=["Webhooks"], include_in_schema=False)
async def stripe_webhook(request: Request):
    payload = await request.body()
    sig_header = request.headers.get("stripe-signature", "")

    from stripe_service import MOCK_MODE, verify_webhook

    if MOCK_MODE:
        return JSONResponse({"status": "mock_mode"})

    try:
        event = verify_webhook(payload, sig_header)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

    if event["type"] == "payment_intent.amount_capturable_updated":
        pi_id = event["data"]["object"]["id"]
        for order in db.orders.values():
            if order.get("stripe_payment_intent_id") == pi_id:
                db.update_order(order["id"], status="escrow_held")

    return JSONResponse({"status": "ok"})


# ---------------------------------------------------------------------------
# Users list (for fisherman to pick a buyer when creating order)
# ---------------------------------------------------------------------------

@app.get("/users/buyers", tags=["Users"])
async def list_buyers(current_user_id: str = Depends(get_current_user_id)):
    buyers = [u for u in db.users.values() if u["role"] == "buyer"]
    return [_user_out(u) for u in buyers]


@app.get("/users/fishermen", tags=["Users"])
async def list_fishermen(current_user_id: str = Depends(get_current_user_id)):
    fishermen = [u for u in db.users.values() if u["role"] == "fisherman"]
    return [_user_out(u) for u in fishermen]
