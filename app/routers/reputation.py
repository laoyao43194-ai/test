from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from typing import List

from ..database import get_db
from ..models import (
    User, Order, OrderStatus, Review, ReputationRecord, ReputationTier
)
from ..schemas import ReviewCreate, ReviewOut, ReputationOut, LeaderboardEntry

router = APIRouter(prefix="/reputation", tags=["Reputation"])

# Score thresholds for tier assignment
TIER_RED_STAR = 85.0
TIER_NORMAL = 60.0
TIER_WARNING = 40.0


def recompute_reputation(db: Session, user_id: int) -> ReputationRecord:
    """
    Recomputes all reputation metrics for a user and persists the result.

    Formula:
        total_score = completion_rate × 0.50
                    + quality_accuracy × 0.30
                    + review_score × 0.20
    """
    rep = db.query(ReputationRecord).filter(ReputationRecord.user_id == user_id).first()
    if not rep:
        rep = ReputationRecord(user_id=user_id)
        db.add(rep)

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return rep

    # Gather orders involving this user (as buyer or fisherman)
    if user.role == "fisherman":
        orders = db.query(Order).filter(Order.fisherman_id == user_id).all()
    else:
        orders = db.query(Order).filter(Order.buyer_id == user_id).all()

    terminal = [OrderStatus.COMPLETED, OrderStatus.CANCELLED, OrderStatus.DISPUTED]
    finished = [o for o in orders if o.status in terminal]
    completed = [o for o in finished if o.status == OrderStatus.COMPLETED]
    cancelled = [o for o in finished if o.status == OrderStatus.CANCELLED]
    disputed = [o for o in finished if o.status == OrderStatus.DISPUTED]

    rep.total_orders = len(orders)
    rep.completed_orders = len(completed)
    rep.cancelled_orders = len(cancelled)
    rep.disputed_orders = len(disputed)

    # ── Completion Rate (50%) ───────────────────────────────────────────────
    if finished:
        rep.completion_rate = round(len(completed) / len(finished) * 100, 2)
    else:
        rep.completion_rate = 100.0

    # ── Quality Accuracy (30%) – fisherman only ─────────────────────────────
    if user.role == "fisherman":
        scored = [
            o for o in completed
            if o.ai_quality_score is not None and o.dock_quality_score is not None
        ]
        if scored:
            diffs = [abs(o.ai_quality_score - o.dock_quality_score) for o in scored]
            avg_diff = sum(diffs) / len(diffs)
            rep.quality_accuracy = round(max(0.0, 100.0 - avg_diff), 2)
        else:
            rep.quality_accuracy = 100.0
    else:
        # For buyers, quality_accuracy tracks "no disputed orders" ratio
        if finished:
            rep.quality_accuracy = round((1 - len(disputed) / len(finished)) * 100, 2)
        else:
            rep.quality_accuracy = 100.0

    # ── Review Score (20%) ──────────────────────────────────────────────────
    reviews = db.query(Review).filter(Review.reviewee_id == user_id).all()
    if reviews:
        avg_rating = sum(r.rating for r in reviews) / len(reviews)
        rep.review_score = round((avg_rating / 5.0) * 100, 2)
    else:
        rep.review_score = 100.0

    # ── Penalty adjustment ──────────────────────────────────────────────────
    # Each escrow penalty reduces completion_rate by 5 points
    from ..models import EscrowAccount, EscrowStatus
    penalties = db.query(EscrowAccount).filter(
        EscrowAccount.buyer_id == user_id,
        EscrowAccount.status == EscrowStatus.PENALISED,
    ).count()
    rep.escrow_penalties = penalties
    if penalties:
        rep.completion_rate = max(0.0, rep.completion_rate - penalties * 5)

    # ── Composite score ─────────────────────────────────────────────────────
    rep.total_score = round(
        rep.completion_rate * 0.50
        + rep.quality_accuracy * 0.30
        + rep.review_score * 0.20,
        2,
    )

    # ── Tier assignment ─────────────────────────────────────────────────────
    if rep.total_score >= TIER_RED_STAR:
        rep.tier = ReputationTier.RED_STAR
    elif rep.total_score >= TIER_NORMAL:
        rep.tier = ReputationTier.NORMAL
    elif rep.total_score >= TIER_WARNING:
        rep.tier = ReputationTier.WARNING
    else:
        rep.tier = ReputationTier.BLACKLISTED

    db.commit()
    db.refresh(rep)
    return rep


@router.post("/reviews", response_model=ReviewOut, status_code=201)
def post_review(payload: ReviewCreate, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status != OrderStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Can only review completed orders")

    # Verify reviewer was party to the order
    if payload.reviewer_id not in (order.buyer_id, order.fisherman_id):
        raise HTTPException(status_code=403, detail="Reviewer was not party to this order")
    if payload.reviewee_id not in (order.buyer_id, order.fisherman_id):
        raise HTTPException(status_code=403, detail="Reviewee was not party to this order")
    if payload.reviewer_id == payload.reviewee_id:
        raise HTTPException(status_code=400, detail="Cannot review yourself")

    # One review per reviewer per order
    exists = db.query(Review).filter(
        Review.order_id == payload.order_id,
        Review.reviewer_id == payload.reviewer_id,
    ).first()
    if exists:
        raise HTTPException(status_code=409, detail="You already reviewed this order")

    review = Review(**payload.model_dump())
    db.add(review)
    db.commit()
    db.refresh(review)

    # Trigger reputation recompute for reviewee
    recompute_reputation(db, payload.reviewee_id)

    return db.query(Review).options(
        joinedload(Review.reviewer)
    ).filter(Review.id == review.id).first()


@router.get("/user/{user_id}", response_model=ReputationOut)
def get_user_reputation(user_id: int, db: Session = Depends(get_db)):
    rep = recompute_reputation(db, user_id)
    return rep


@router.get("/leaderboard/red", response_model=List[LeaderboardEntry])
def red_leaderboard(limit: int = 20, db: Session = Depends(get_db)):
    """Red list – top performers (诚信之星)."""
    return _leaderboard(db, tiers=[ReputationTier.RED_STAR], limit=limit, descending=True)


@router.get("/leaderboard/black", response_model=List[LeaderboardEntry])
def black_leaderboard(limit: int = 20, db: Session = Depends(get_db)):
    """Black list – users to avoid (避雷针)."""
    return _leaderboard(db, tiers=[ReputationTier.BLACKLISTED, ReputationTier.WARNING], limit=limit, descending=False)


@router.get("/leaderboard/all", response_model=List[LeaderboardEntry])
def full_leaderboard(limit: int = 50, db: Session = Depends(get_db)):
    """Full ranking sorted by score descending."""
    return _leaderboard(db, tiers=list(ReputationTier), limit=limit, descending=True)


def _leaderboard(
    db: Session,
    tiers: list,
    limit: int,
    descending: bool,
) -> List[LeaderboardEntry]:
    q = (
        db.query(ReputationRecord)
        .join(User, User.id == ReputationRecord.user_id)
        .options(joinedload(ReputationRecord.user))
        .filter(ReputationRecord.tier.in_(tiers))
    )
    if descending:
        q = q.order_by(ReputationRecord.total_score.desc())
    else:
        q = q.order_by(ReputationRecord.total_score.asc())

    records = q.limit(limit).all()
    return [
        LeaderboardEntry(rank=i + 1, user=r.user, reputation=r)
        for i, r in enumerate(records)
    ]
