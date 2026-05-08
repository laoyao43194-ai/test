from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from typing import List
from datetime import datetime, timezone

from ..database import get_db
from ..models import Bid, BidStatus, Order, OrderStatus, User, EscrowAccount
from ..schemas import BidCreate, BidOut, BidAccept

router = APIRouter(prefix="/bids", tags=["Bids"])


@router.post("/", response_model=BidOut, status_code=201)
def place_bid(payload: BidCreate, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status != OrderStatus.OPEN:
        raise HTTPException(status_code=400, detail="Order is no longer open for bids")

    fisherman = db.query(User).filter(User.id == payload.fisherman_id).first()
    if not fisherman:
        raise HTTPException(status_code=404, detail="Fisherman not found")
    if fisherman.role != "fisherman":
        raise HTTPException(status_code=400, detail="Only fishermen can place bids")

    # Prevent duplicate active bids from same fisherman
    existing = db.query(Bid).filter(
        Bid.order_id == payload.order_id,
        Bid.fisherman_id == payload.fisherman_id,
        Bid.status == BidStatus.PENDING,
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="You already have an active bid on this order")

    bid = Bid(**payload.model_dump())
    db.add(bid)
    db.commit()
    db.refresh(bid)
    return _load_bid(db, bid.id)


@router.get("/order/{order_id}", response_model=List[BidOut])
def list_bids_for_order(order_id: int, db: Session = Depends(get_db)):
    return db.query(Bid).options(joinedload(Bid.fisherman)).filter(
        Bid.order_id == order_id
    ).order_by(Bid.created_at.asc()).all()


@router.post("/accept", response_model=BidOut)
def accept_bid(payload: BidAccept, db: Session = Depends(get_db)):
    """
    Buyer accepts a fisherman's bid.
    Triggers escrow lock and transitions order to COMMITTED_IN_TRANSIT.
    """
    bid = _load_bid(db, payload.bid_id)
    if not bid:
        raise HTTPException(status_code=404, detail="Bid not found")
    if bid.status != BidStatus.PENDING:
        raise HTTPException(status_code=400, detail="Bid is no longer pending")

    order = db.query(Order).filter(Order.id == bid.order_id).first()
    if order.status != OrderStatus.OPEN:
        raise HTTPException(status_code=400, detail="Order is no longer open")

    # Accept this bid, reject all others for this order
    db.query(Bid).filter(
        Bid.order_id == bid.order_id,
        Bid.id != bid.id,
    ).update({"status": BidStatus.REJECTED})

    bid.status = BidStatus.ACCEPTED

    # Lock order to fisherman
    order.fisherman_id = bid.fisherman_id
    order.status = OrderStatus.COMMITTED_IN_TRANSIT
    order.accepted_at = datetime.now(timezone.utc)

    # Assign fisherman to escrow
    escrow = db.query(EscrowAccount).filter(EscrowAccount.order_id == order.id).first()
    if escrow:
        escrow.fisherman_id = bid.fisherman_id

    db.commit()
    return _load_bid(db, bid.id)


@router.delete("/{bid_id}", response_model=BidOut)
def withdraw_bid(bid_id: int, db: Session = Depends(get_db)):
    bid = _load_bid(db, bid_id)
    if not bid:
        raise HTTPException(status_code=404, detail="Bid not found")
    if bid.status != BidStatus.PENDING:
        raise HTTPException(status_code=400, detail="Can only withdraw pending bids")
    bid.status = BidStatus.WITHDRAWN
    db.commit()
    return _load_bid(db, bid_id)


def _load_bid(db: Session, bid_id: int):
    return db.query(Bid).options(joinedload(Bid.fisherman)).filter(Bid.id == bid_id).first()
