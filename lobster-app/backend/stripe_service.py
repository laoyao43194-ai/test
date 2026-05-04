"""
Stripe Escrow service.

Flow:
  1. Buyer calls POST /orders/{id}/escrow/create
     → creates a Stripe PaymentIntent for the full order amount.
     → frontend confirms payment with Stripe.js (card / wallet).
  2. Buyer optionally submits dead-loss adjustment & quality bonus.
     Order amounts are recalculated.
  3. Fisherman (or platform) calls POST /orders/{id}/escrow/release
     → captures any uncaptured funds (or does a Stripe Transfer to the
       fisherman's connected account).

For development / CI without real Stripe credentials the service falls
back to a "mock" mode that returns plausible fake data.
"""
from __future__ import annotations

import os
from typing import Optional

import stripe

STRIPE_SECRET_KEY: Optional[str] = os.getenv("STRIPE_SECRET_KEY")
STRIPE_WEBHOOK_SECRET: Optional[str] = os.getenv("STRIPE_WEBHOOK_SECRET")
MOCK_MODE = not STRIPE_SECRET_KEY

if not MOCK_MODE:
    stripe.api_key = STRIPE_SECRET_KEY


def _dollars_to_cents(amount_cad: float) -> int:
    """Convert CAD dollar amount to cents (Stripe works in smallest unit)."""
    return max(int(round(amount_cad * 100)), 50)  # min 50 cents


# ---------------------------------------------------------------------------
# PaymentIntent (escrow hold)
# ---------------------------------------------------------------------------

def create_payment_intent(
    order_id: str,
    amount_cad: float,
    buyer_email: Optional[str] = None,
    fisherman_stripe_account: Optional[str] = None,
) -> dict:
    """
    Create a Stripe PaymentIntent in manual-capture mode.
    The funds are authorised but NOT captured yet — this is the escrow hold.
    Returns {"client_secret": ..., "payment_intent_id": ..., "amount_cents": ...}
    """
    amount_cents = _dollars_to_cents(amount_cad)

    if MOCK_MODE:
        return {
            "client_secret": f"pi_mock_{order_id}_secret_mock",
            "payment_intent_id": f"pi_mock_{order_id}",
            "amount_cents": amount_cents,
            "currency": "cad",
            "mock": True,
        }

    intent_params: dict = {
        "amount": amount_cents,
        "currency": "cad",
        "capture_method": "manual",          # authorise only — funds held
        "metadata": {"order_id": order_id},
        "description": f"Halifax Lobster – Order {order_id}",
    }
    if buyer_email:
        intent_params["receipt_email"] = buyer_email

    # If fisherman has a connected Stripe account, use on_behalf_of
    if fisherman_stripe_account:
        intent_params["on_behalf_of"] = fisherman_stripe_account
        intent_params["transfer_data"] = {"destination": fisherman_stripe_account}

    intent = stripe.PaymentIntent.create(**intent_params)
    return {
        "client_secret": intent.client_secret,
        "payment_intent_id": intent.id,
        "amount_cents": intent.amount,
        "currency": intent.currency,
        "mock": False,
    }


# ---------------------------------------------------------------------------
# Update (modify) a PaymentIntent amount before capture
# ---------------------------------------------------------------------------

def update_payment_intent_amount(payment_intent_id: str, new_amount_cad: float) -> dict:
    """
    Adjust the authorised amount (e.g. after dead-loss deduction or quality bonus).
    Must be called BEFORE capture.
    """
    amount_cents = _dollars_to_cents(new_amount_cad)

    if MOCK_MODE or payment_intent_id.startswith("pi_mock_"):
        return {"payment_intent_id": payment_intent_id, "amount_cents": amount_cents, "mock": True}

    intent = stripe.PaymentIntent.modify(payment_intent_id, amount=amount_cents)
    return {"payment_intent_id": intent.id, "amount_cents": intent.amount, "mock": False}


# ---------------------------------------------------------------------------
# Capture (release escrow to fisherman)
# ---------------------------------------------------------------------------

def capture_payment_intent(payment_intent_id: str, amount_cad: float) -> dict:
    """
    Capture the authorised PaymentIntent, releasing funds.
    If the fisherman has a connected account the transfer happens automatically
    via transfer_data set during creation.
    """
    amount_cents = _dollars_to_cents(amount_cad)

    if MOCK_MODE or payment_intent_id.startswith("pi_mock_"):
        mock_transfer_id = f"tr_mock_{payment_intent_id}"
        return {
            "transfer_id": mock_transfer_id,
            "amount_cents": amount_cents,
            "mock": True,
        }

    intent = stripe.PaymentIntent.capture(
        payment_intent_id,
        amount_to_capture=amount_cents,
    )
    transfer_id = getattr(intent, "latest_charge", None) or intent.id
    return {
        "transfer_id": str(transfer_id),
        "amount_cents": intent.amount_received,
        "mock": False,
    }


# ---------------------------------------------------------------------------
# Webhook signature verification
# ---------------------------------------------------------------------------

def verify_webhook(payload: bytes, sig_header: str) -> stripe.Event:
    if MOCK_MODE:
        raise RuntimeError("Webhook verification unavailable in mock mode")
    return stripe.Webhook.construct_event(payload, sig_header, STRIPE_WEBHOOK_SECRET)
