"""
Rating Service
==============
Handles creation and aggregation of post-trade ratings.
Both parties rate each other on:
  • Quality Accuracy  (1-5 stars)
  • Payment Speed     (1-5 stars)
"""
import logging
from sqlalchemy.orm import Session
from sqlalchemy import func

from ..models import Rating, Trade, TradeStatus, User

logger = logging.getLogger(__name__)


def submit_rating(
    db: Session,
    trade_id: int,
    rater_id: int,
    ratee_id: int,
    quality_accuracy: int,
    payment_speed: int,
    comment: str | None = None,
) -> Rating:
    """Create a rating, enforcing business rules."""
    trade: Trade | None = db.query(Trade).filter(Trade.id == trade_id).first()
    if not trade:
        raise ValueError(f"Trade {trade_id} not found.")

    if trade.status != TradeStatus.delivered:
        raise ValueError(
            "Ratings can only be submitted after delivery is confirmed."
        )

    # Ensure rater is a party to this trade
    if rater_id not in (trade.fisherman_id, trade.buyer_id):
        raise PermissionError("Only trade participants can rate each other.")

    # ratee must be the other party
    expected_ratee = (
        trade.buyer_id if rater_id == trade.fisherman_id else trade.fisherman_id
    )
    if ratee_id != expected_ratee:
        raise ValueError("You can only rate your trade counterpart.")

    # Prevent duplicate ratings for the same trade-side
    existing = (
        db.query(Rating)
        .filter(Rating.trade_id == trade_id, Rating.rater_id == rater_id)
        .first()
    )
    if existing:
        raise ValueError("You have already submitted a rating for this trade.")

    rating = Rating(
        trade_id=trade_id,
        rater_id=rater_id,
        ratee_id=ratee_id,
        quality_accuracy=quality_accuracy,
        payment_speed=payment_speed,
        comment=comment,
    )
    db.add(rating)
    db.flush()

    # Update ratee's aggregate scores
    _update_user_ratings(db, ratee_id)

    db.commit()
    db.refresh(rating)
    logger.info(
        "Rating submitted: trade=%d  rater=%d → ratee=%d  "
        "quality=%d  payment=%d",
        trade_id, rater_id, ratee_id, quality_accuracy, payment_speed,
    )
    return rating


def _update_user_ratings(db: Session, user_id: int) -> None:
    """Recompute and persist the user's average rating scores."""
    result = (
        db.query(
            func.avg(Rating.quality_accuracy).label("avg_quality"),
            func.avg(Rating.payment_speed).label("avg_payment"),
            func.count(Rating.id).label("total"),
        )
        .filter(Rating.ratee_id == user_id)
        .first()
    )
    user: User | None = db.query(User).filter(User.id == user_id).first()
    if user and result:
        user.avg_quality_rating = round(result.avg_quality or 0.0, 2)
        user.avg_payment_rating = round(result.avg_payment or 0.0, 2)
        user.total_ratings = result.total or 0


def get_user_ratings(db: Session, user_id: int) -> list[Rating]:
    """Return all ratings received by a user, newest first."""
    return (
        db.query(Rating)
        .filter(Rating.ratee_id == user_id)
        .order_by(Rating.rated_at.desc())
        .all()
    )


def get_trade_ratings(db: Session, trade_id: int) -> list[Rating]:
    return (
        db.query(Rating)
        .filter(Rating.trade_id == trade_id)
        .order_by(Rating.rated_at.asc())
        .all()
    )
