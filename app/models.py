from sqlalchemy import (
    Column, Integer, String, Float, Enum, ForeignKey,
    DateTime, Text, Boolean
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum
from .database import Base


class UserRole(str, enum.Enum):
    buyer = "buyer"
    fisherman = "fisherman"


class OrderStatus(str, enum.Enum):
    OPEN = "OPEN"                           # Buyer posted, awaiting bids
    COMMITTED_IN_TRANSIT = "COMMITTED_IN_TRANSIT"  # Fisherman accepted, at sea
    DOCKED = "DOCKED"                       # Fisherman arrived at port
    COMPLETED = "COMPLETED"                 # Goods verified, payment settled
    CANCELLED = "CANCELLED"                 # Cancelled (penalty may apply)
    DISPUTED = "DISPUTED"                   # Goods don't match, under review


class EscrowStatus(str, enum.Enum):
    LOCKED = "LOCKED"         # Deposit held by platform
    RELEASED = "RELEASED"     # Transferred to fisherman
    REFUNDED = "REFUNDED"     # Returned to buyer
    PENALISED = "PENALISED"   # Partial deduction applied


class BidStatus(str, enum.Enum):
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    WITHDRAWN = "WITHDRAWN"


class ReputationTier(str, enum.Enum):
    RED_STAR = "RED_STAR"       # Top performer – 红榜诚信之星
    NORMAL = "NORMAL"           # Standard
    WARNING = "WARNING"         # Watch list
    BLACKLISTED = "BLACKLISTED" # 黑榜 – avoid


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(80), unique=True, index=True, nullable=False)
    display_name = Column(String(120), nullable=False)
    role = Column(Enum(UserRole), nullable=False)
    avatar_emoji = Column(String(8), default="🐟")
    balance = Column(Float, default=10000.0)   # Virtual currency for demo
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    orders_as_buyer = relationship("Order", back_populates="buyer", foreign_keys="Order.buyer_id")
    bids = relationship("Bid", back_populates="fisherman")
    reputation = relationship("ReputationRecord", back_populates="user", uselist=False)
    reviews_given = relationship("Review", back_populates="reviewer", foreign_keys="Review.reviewer_id")
    reviews_received = relationship("Review", back_populates="reviewee", foreign_keys="Review.reviewee_id")


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    buyer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    fisherman_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    species = Column(String(100), nullable=False)       # e.g. "Tiger Prawn", "Grouper"
    quantity_lbs = Column(Float, nullable=False)        # Pounds requested
    grade = Column(String(10), default="A")             # A / B / C grade
    target_price_per_lb = Column(Float, nullable=False) # Buyer's target price
    deposit_amount = Column(Float, nullable=False)      # 10% of total value

    status = Column(Enum(OrderStatus), default=OrderStatus.OPEN)
    notes = Column(Text, nullable=True)
    gps_lat = Column(Float, nullable=True)              # Fisherman's last GPS fix
    gps_lng = Column(Float, nullable=True)
    ai_quality_score = Column(Float, nullable=True)     # AI scan result 0-100
    dock_quality_score = Column(Float, nullable=True)   # Shore verification 0-100

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    accepted_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    buyer = relationship("User", back_populates="orders_as_buyer", foreign_keys=[buyer_id])
    fisherman = relationship("User", foreign_keys=[fisherman_id])
    bids = relationship("Bid", back_populates="order")
    escrow = relationship("EscrowAccount", back_populates="order", uselist=False)
    reviews = relationship("Review", back_populates="order")


class Bid(Base):
    __tablename__ = "bids"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    fisherman_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    offered_price_per_lb = Column(Float, nullable=False)
    estimated_arrival_hours = Column(Float, nullable=True)  # Hours until docking
    message = Column(Text, nullable=True)
    status = Column(Enum(BidStatus), default=BidStatus.PENDING)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    order = relationship("Order", back_populates="bids")
    fisherman = relationship("User", back_populates="bids")


class EscrowAccount(Base):
    __tablename__ = "escrow_accounts"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False, unique=True)
    buyer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    fisherman_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    deposit_amount = Column(Float, nullable=False)
    penalty_rate = Column(Float, default=0.5)   # 50% of deposit forfeited on cancellation
    status = Column(Enum(EscrowStatus), default=EscrowStatus.LOCKED)

    locked_at = Column(DateTime(timezone=True), server_default=func.now())
    settled_at = Column(DateTime(timezone=True), nullable=True)

    order = relationship("Order", back_populates="escrow")


class Review(Base):
    __tablename__ = "reviews"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    reviewer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    reviewee_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    rating = Column(Integer, nullable=False)        # 1-5 stars
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    order = relationship("Order", back_populates="reviews")
    reviewer = relationship("User", back_populates="reviews_given", foreign_keys=[reviewer_id])
    reviewee = relationship("User", back_populates="reviews_received", foreign_keys=[reviewee_id])


class ReputationRecord(Base):
    """
    Stores computed reputation metrics for each user.
    Score = completion_rate*0.5 + quality_accuracy*0.3 + review_score*0.2
    Tier thresholds: RED_STAR ≥ 85, NORMAL ≥ 60, WARNING ≥ 40, BLACKLISTED < 40
    """
    __tablename__ = "reputation_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, unique=True)

    total_orders = Column(Integer, default=0)
    completed_orders = Column(Integer, default=0)
    cancelled_orders = Column(Integer, default=0)
    disputed_orders = Column(Integer, default=0)
    escrow_penalties = Column(Integer, default=0)   # Times deposit was forfeited

    # Component scores 0-100
    completion_rate = Column(Float, default=100.0)    # Weight: 50%
    quality_accuracy = Column(Float, default=100.0)  # Weight: 30%
    review_score = Column(Float, default=100.0)       # Weight: 20%

    # Composite score and tier
    total_score = Column(Float, default=100.0)
    tier = Column(Enum(ReputationTier), default=ReputationTier.NORMAL)

    last_updated = Column(DateTime(timezone=True), onupdate=func.now(), server_default=func.now())

    user = relationship("User", back_populates="reputation")
