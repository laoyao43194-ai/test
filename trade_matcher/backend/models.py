"""
SQLAlchemy models for the Trade Matcher fishing marketplace.
"""
from datetime import datetime
from sqlalchemy import (
    Column, Integer, String, Float, DateTime, Boolean,
    ForeignKey, Enum, Text, CheckConstraint
)
from sqlalchemy.orm import relationship, declarative_base
import enum

Base = declarative_base()


class AuctionStatus(str, enum.Enum):
    active = "active"
    closed = "closed"       # time expired, winner selected
    delivered = "delivered" # buyer confirmed delivery
    cancelled = "cancelled"


class TradeStatus(str, enum.Enum):
    pending = "pending"     # awaiting delivery
    delivered = "delivered"
    disputed = "disputed"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(100), unique=True, nullable=False, index=True)
    full_name = Column(String(200))
    role = Column(Enum("fisherman", "buyer", name="user_role"), nullable=False)
    email = Column(String(200), unique=True, nullable=False)
    phone = Column(String(50))
    created_at = Column(DateTime, default=datetime.utcnow)
    is_active = Column(Boolean, default=True)

    # Reputation aggregates (denormalised for quick reads)
    avg_quality_rating = Column(Float, default=0.0)
    avg_payment_rating = Column(Float, default=0.0)
    total_ratings = Column(Integer, default=0)

    auctions = relationship("Auction", back_populates="fisherman",
                            foreign_keys="Auction.fisherman_id")
    bids = relationship("Bid", back_populates="buyer")
    ratings_given = relationship("Rating", back_populates="rater",
                                 foreign_keys="Rating.rater_id")
    ratings_received = relationship("Rating", back_populates="ratee",
                                    foreign_keys="Rating.ratee_id")


class Auction(Base):
    __tablename__ = "auctions"

    id = Column(Integer, primary_key=True, index=True)
    fisherman_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    # Catch details
    fish_species = Column(String(200), nullable=False)
    estimated_weight_kg = Column(Float, nullable=False)
    description = Column(Text)
    location = Column(String(300))
    catch_date = Column(DateTime, default=datetime.utcnow)

    # Auction configuration
    starting_price = Column(Float, nullable=False)          # per kg
    min_increment = Column(Float, default=0.50)
    ends_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    # State
    status = Column(Enum(AuctionStatus), default=AuctionStatus.active)
    winner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    winning_bid_id = Column(Integer, ForeignKey("bids.id"), nullable=True)

    fisherman = relationship("User", back_populates="auctions",
                             foreign_keys=[fisherman_id])
    winner = relationship("User", foreign_keys=[winner_id])
    bids = relationship("Bid", back_populates="auction",
                        foreign_keys="Bid.auction_id",
                        order_by="Bid.amount.desc()")
    winning_bid = relationship("Bid", foreign_keys=[winning_bid_id],
                               post_update=True)
    trade = relationship("Trade", back_populates="auction", uselist=False)


class Bid(Base):
    __tablename__ = "bids"

    id = Column(Integer, primary_key=True, index=True)
    auction_id = Column(Integer, ForeignKey("auctions.id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    amount = Column(Float, nullable=False)   # per kg
    total_estimated = Column(Float, nullable=False)   # amount * est. weight
    placed_at = Column(DateTime, default=datetime.utcnow)
    is_winning = Column(Boolean, default=False)

    auction = relationship("Auction", back_populates="bids",
                           foreign_keys=[auction_id])
    buyer = relationship("User", back_populates="bids")


class Trade(Base):
    """Created when an auction is matched (closed with a winner)."""
    __tablename__ = "trades"

    id = Column(Integer, primary_key=True, index=True)
    auction_id = Column(Integer, ForeignKey("auctions.id"), unique=True,
                        nullable=False)
    fisherman_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    buyer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    bid_id = Column(Integer, ForeignKey("bids.id"), nullable=False)

    # Price agreed
    price_per_kg = Column(Float, nullable=False)
    estimated_weight_kg = Column(Float, nullable=False)
    estimated_total = Column(Float, nullable=False)

    # Filled on delivery confirmation
    actual_weight_kg = Column(Float, nullable=True)
    final_total = Column(Float, nullable=True)

    status = Column(Enum(TradeStatus), default=TradeStatus.pending)
    matched_at = Column(DateTime, default=datetime.utcnow)
    delivered_at = Column(DateTime, nullable=True)

    # QR receipt tokens (UUID strings stored as text)
    fisherman_qr_token = Column(String(64), unique=True, nullable=False)
    buyer_qr_token = Column(String(64), unique=True, nullable=False)

    auction = relationship("Auction", back_populates="trade")
    fisherman = relationship("User", foreign_keys=[fisherman_id])
    buyer = relationship("User", foreign_keys=[buyer_id])
    bid = relationship("Bid", foreign_keys=[bid_id])
    ratings = relationship("Rating", back_populates="trade")


class Rating(Base):
    """Post-trade ratings: Quality Accuracy + Payment Speed."""
    __tablename__ = "ratings"

    id = Column(Integer, primary_key=True, index=True)
    trade_id = Column(Integer, ForeignKey("trades.id"), nullable=False)
    rater_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    ratee_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    # 1-5 stars
    quality_accuracy = Column(Integer, nullable=False)
    payment_speed = Column(Integer, nullable=False)
    comment = Column(Text, nullable=True)
    rated_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        CheckConstraint("quality_accuracy BETWEEN 1 AND 5",
                        name="quality_check"),
        CheckConstraint("payment_speed BETWEEN 1 AND 5",
                        name="payment_check"),
    )

    trade = relationship("Trade", back_populates="ratings")
    rater = relationship("User", back_populates="ratings_given",
                         foreign_keys=[rater_id])
    ratee = relationship("User", back_populates="ratings_received",
                         foreign_keys=[ratee_id])
