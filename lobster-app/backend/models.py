"""
Domain models for the Halifax Lobster Marketplace.
"""
from __future__ import annotations

import uuid
from datetime import datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------

class UserRole(str, Enum):
    FISHERMAN = "fisherman"
    BUYER = "buyer"


class LobsterGrade(str, Enum):
    CANNER = "canner"        # smallest / lowest value
    MARKET = "market"        # standard
    SELECT = "select"        # premium
    JUMBO = "jumbo"          # largest / highest value


class OrderStatus(str, Enum):
    PENDING = "pending"                  # order created, awaiting escrow
    ESCROW_HELD = "escrow_held"          # buyer funded escrow (Stripe PaymentIntent)
    ADJUSTMENTS_SUBMITTED = "adjustments_submitted"  # buyer submitted dead-loss / bonus
    COMPLETED = "completed"             # funds released to fisherman
    CANCELLED = "cancelled"
    DISPUTED = "disputed"


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

class UserCreate(BaseModel):
    name: str
    email: str
    password: str
    role: UserRole
    harbor: Optional[str] = "Halifax, NS"


class UserLogin(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: str
    name: str
    email: str
    role: UserRole
    harbor: str
    created_at: datetime


# ---------------------------------------------------------------------------
# Order creation
# ---------------------------------------------------------------------------

class OrderCreate(BaseModel):
    buyer_id: str
    grade: LobsterGrade = LobsterGrade.MARKET
    weight_lbs: float = Field(gt=0, description="Total lobster weight in pounds")
    price_per_lb: float = Field(gt=0, description="Agreed price per pound (CAD)")
    notes: Optional[str] = None


# ---------------------------------------------------------------------------
# Dead-loss adjustment  (Culls / Dead Loss)
# ---------------------------------------------------------------------------

class DeadLossAdjustment(BaseModel):
    """Buyer submits this after receiving the shipment."""
    dead_weight_lbs: float = Field(ge=0, description="Weight of dead/cull lobsters (lbs)")
    photo_urls: List[str] = Field(default_factory=list, description="S3 / storage URLs for dead-lobster photos")
    notes: Optional[str] = None


# ---------------------------------------------------------------------------
# Quality bonus  (Grades)
# ---------------------------------------------------------------------------

class QualityBonus(BaseModel):
    """Buyer voluntarily adds a per-lb bonus for outstanding quality."""
    bonus_per_lb: float = Field(ge=0, description="Extra payment per pound (CAD)")
    notes: Optional[str] = None


# ---------------------------------------------------------------------------
# Order full representation
# ---------------------------------------------------------------------------

class OrderOut(BaseModel):
    id: str
    fisherman_id: str
    buyer_id: str
    grade: LobsterGrade
    weight_lbs: float
    price_per_lb: float

    # dead-loss adjustment
    dead_weight_lbs: float = 0.0
    dead_loss_photo_urls: List[str] = Field(default_factory=list)
    dead_loss_notes: Optional[str] = None

    # quality bonus
    bonus_per_lb: float = 0.0
    bonus_notes: Optional[str] = None

    # computed financials
    billable_weight_lbs: float = 0.0   # weight_lbs - dead_weight_lbs
    base_amount: float = 0.0            # billable_weight * price_per_lb
    bonus_amount: float = 0.0           # billable_weight * bonus_per_lb
    total_amount: float = 0.0           # base_amount + bonus_amount

    # Stripe escrow
    stripe_payment_intent_id: Optional[str] = None
    stripe_transfer_id: Optional[str] = None

    status: OrderStatus = OrderStatus.PENDING
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stripe helpers
# ---------------------------------------------------------------------------

class CreatePaymentIntentRequest(BaseModel):
    order_id: str


class CreatePaymentIntentResponse(BaseModel):
    client_secret: str
    payment_intent_id: str
    amount_cents: int
    currency: str = "cad"


class ReleaseEscrowRequest(BaseModel):
    order_id: str


class ReleaseEscrowResponse(BaseModel):
    transfer_id: str
    amount_transferred_cents: int
    message: str
