"""Pydantic schemas for request/response validation."""
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, field_validator, EmailStr


# ──────────────────────────── Users ────────────────────────────

class UserCreate(BaseModel):
    username: str
    full_name: str
    role: str   # "fisherman" | "buyer"
    email: EmailStr
    phone: Optional[str] = None

    @field_validator("role")
    @classmethod
    def role_must_be_valid(cls, v: str) -> str:
        if v not in ("fisherman", "buyer"):
            raise ValueError("role must be 'fisherman' or 'buyer'")
        return v


class UserOut(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    email: str
    phone: Optional[str]
    avg_quality_rating: float
    avg_payment_rating: float
    total_ratings: int
    created_at: datetime

    model_config = {"from_attributes": True}


# ──────────────────────────── Auctions ────────────────────────────

class AuctionCreate(BaseModel):
    fisherman_id: int
    fish_species: str
    estimated_weight_kg: float
    description: Optional[str] = None
    location: Optional[str] = None
    starting_price: float           # per kg
    min_increment: float = 0.50
    ends_at: datetime               # ISO-8601

    @field_validator("ends_at", mode="before")
    @classmethod
    def strip_tz(cls, v):
        if hasattr(v, "tzinfo") and v.tzinfo is not None:
            from datetime import timezone as _tz
            return v.astimezone(_tz.utc).replace(tzinfo=None)
        return v

    @field_validator("estimated_weight_kg", "starting_price")
    @classmethod
    def must_be_positive(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("must be positive")
        return v


class BidOut(BaseModel):
    id: int
    buyer_id: int
    amount: float
    total_estimated: float
    placed_at: datetime
    is_winning: bool

    model_config = {"from_attributes": True}


class AuctionOut(BaseModel):
    id: int
    fisherman_id: int
    fish_species: str
    estimated_weight_kg: float
    description: Optional[str]
    location: Optional[str]
    starting_price: float
    min_increment: float
    ends_at: datetime
    status: str
    winner_id: Optional[int]
    created_at: datetime
    bids: List[BidOut] = []

    model_config = {"from_attributes": True}


# ──────────────────────────── Bids ────────────────────────────

class BidCreate(BaseModel):
    auction_id: int
    buyer_id: int
    amount: float   # per kg

    @field_validator("amount")
    @classmethod
    def must_be_positive(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("bid amount must be positive")
        return v


# ──────────────────────────── Trades ────────────────────────────

class TradeOut(BaseModel):
    id: int
    auction_id: int
    fisherman_id: int
    buyer_id: int
    price_per_kg: float
    estimated_weight_kg: float
    estimated_total: float
    actual_weight_kg: Optional[float]
    final_total: Optional[float]
    status: str
    matched_at: datetime
    delivered_at: Optional[datetime]
    fisherman_qr_token: str
    buyer_qr_token: str

    model_config = {"from_attributes": True}


# ──────────────────────────── Delivery ────────────────────────────

class DeliveryConfirm(BaseModel):
    qr_token: str           # fisherman's QR token scanned by buyer
    actual_weight_kg: float

    @field_validator("actual_weight_kg")
    @classmethod
    def must_be_positive(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("weight must be positive")
        return v


# ──────────────────────────── Ratings ────────────────────────────

class RatingCreate(BaseModel):
    trade_id: int
    rater_id: int
    ratee_id: int
    quality_accuracy: int   # 1-5
    payment_speed: int      # 1-5
    comment: Optional[str] = None

    @field_validator("quality_accuracy", "payment_speed")
    @classmethod
    def stars_in_range(cls, v: int) -> int:
        if not 1 <= v <= 5:
            raise ValueError("rating must be between 1 and 5")
        return v


class RatingOut(BaseModel):
    id: int
    trade_id: int
    rater_id: int
    ratee_id: int
    quality_accuracy: int
    payment_speed: int
    comment: Optional[str]
    rated_at: datetime

    model_config = {"from_attributes": True}
