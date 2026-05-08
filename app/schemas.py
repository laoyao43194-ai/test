from pydantic import BaseModel, Field, field_validator
from typing import Optional, List
from datetime import datetime
from .models import UserRole, OrderStatus, BidStatus, EscrowStatus, ReputationTier


# ── Users ────────────────────────────────────────────────────────────────────

class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=80)
    display_name: str = Field(..., min_length=2, max_length=120)
    role: UserRole
    avatar_emoji: Optional[str] = "🐟"


class UserOut(BaseModel):
    id: int
    username: str
    display_name: str
    role: UserRole
    avatar_emoji: str
    balance: float
    created_at: datetime

    model_config = {"from_attributes": True}


class UserWithReputation(UserOut):
    reputation: Optional["ReputationOut"] = None


# ── Orders ───────────────────────────────────────────────────────────────────

class OrderCreate(BaseModel):
    buyer_id: int
    species: str = Field(..., min_length=2, max_length=100)
    quantity_lbs: float = Field(..., gt=0)
    grade: str = Field(default="A", pattern="^[ABC]$")
    target_price_per_lb: float = Field(..., gt=0)
    notes: Optional[str] = None

    @field_validator("quantity_lbs", "target_price_per_lb")
    @classmethod
    def positive_value(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Must be positive")
        return round(v, 4)


class OrderOut(BaseModel):
    id: int
    buyer_id: int
    fisherman_id: Optional[int]
    species: str
    quantity_lbs: float
    grade: str
    target_price_per_lb: float
    deposit_amount: float
    status: OrderStatus
    notes: Optional[str]
    gps_lat: Optional[float]
    gps_lng: Optional[float]
    ai_quality_score: Optional[float]
    dock_quality_score: Optional[float]
    created_at: datetime
    accepted_at: Optional[datetime]
    completed_at: Optional[datetime]
    buyer: Optional[UserOut] = None
    fisherman: Optional[UserOut] = None

    model_config = {"from_attributes": True}


class OrderStatusUpdate(BaseModel):
    status: OrderStatus
    gps_lat: Optional[float] = None
    gps_lng: Optional[float] = None
    dock_quality_score: Optional[float] = None


# ── Bids ─────────────────────────────────────────────────────────────────────

class BidCreate(BaseModel):
    order_id: int
    fisherman_id: int
    offered_price_per_lb: float = Field(..., gt=0)
    estimated_arrival_hours: Optional[float] = Field(None, gt=0, le=72)
    message: Optional[str] = None


class BidOut(BaseModel):
    id: int
    order_id: int
    fisherman_id: int
    offered_price_per_lb: float
    estimated_arrival_hours: Optional[float]
    message: Optional[str]
    status: BidStatus
    created_at: datetime
    fisherman: Optional[UserOut] = None

    model_config = {"from_attributes": True}


class BidAccept(BaseModel):
    bid_id: int


# ── Escrow ───────────────────────────────────────────────────────────────────

class EscrowOut(BaseModel):
    id: int
    order_id: int
    buyer_id: int
    fisherman_id: Optional[int]
    deposit_amount: float
    penalty_rate: float
    status: EscrowStatus
    locked_at: datetime
    settled_at: Optional[datetime]

    model_config = {"from_attributes": True}


# ── Reviews ───────────────────────────────────────────────────────────────────

class ReviewCreate(BaseModel):
    order_id: int
    reviewer_id: int
    reviewee_id: int
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = None


class ReviewOut(BaseModel):
    id: int
    order_id: int
    reviewer_id: int
    reviewee_id: int
    rating: int
    comment: Optional[str]
    created_at: datetime
    reviewer: Optional[UserOut] = None

    model_config = {"from_attributes": True}


# ── Reputation ────────────────────────────────────────────────────────────────

class ReputationOut(BaseModel):
    user_id: int
    total_orders: int
    completed_orders: int
    cancelled_orders: int
    disputed_orders: int
    escrow_penalties: int
    completion_rate: float
    quality_accuracy: float
    review_score: float
    total_score: float
    tier: ReputationTier
    last_updated: datetime

    model_config = {"from_attributes": True}


class LeaderboardEntry(BaseModel):
    rank: int
    user: UserOut
    reputation: ReputationOut


UserWithReputation.model_rebuild()
