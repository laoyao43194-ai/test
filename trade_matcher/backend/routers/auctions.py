from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Auction, AuctionStatus, Bid, User
from ..schemas import AuctionCreate, AuctionOut, BidCreate, BidOut

router = APIRouter(prefix="/auctions", tags=["Auctions"])


@router.post("/", response_model=AuctionOut, status_code=201)
def create_auction(payload: AuctionCreate, db: Session = Depends(get_db)):
    fisherman = db.query(User).filter(User.id == payload.fisherman_id).first()
    if not fisherman:
        raise HTTPException(404, "Fisherman not found")
    if fisherman.role != "fisherman":
        raise HTTPException(400, "Only fishermen can create auctions")
    ends_at_naive = payload.ends_at.replace(tzinfo=None) if payload.ends_at.tzinfo else payload.ends_at
    if ends_at_naive <= datetime.utcnow():
        raise HTTPException(400, "ends_at must be in the future")

    auction = Auction(**payload.model_dump())
    db.add(auction)
    db.commit()
    db.refresh(auction)
    return auction


@router.get("/", response_model=list[AuctionOut])
def list_auctions(
    status: str | None = None,
    db: Session = Depends(get_db),
):
    q = db.query(Auction)
    if status:
        q = q.filter(Auction.status == status)
    return q.order_by(Auction.ends_at.asc()).all()


@router.get("/{auction_id}", response_model=AuctionOut)
def get_auction(auction_id: int, db: Session = Depends(get_db)):
    auction = db.query(Auction).filter(Auction.id == auction_id).first()
    if not auction:
        raise HTTPException(404, "Auction not found")
    return auction


@router.post("/{auction_id}/bids", response_model=BidOut, status_code=201)
def place_bid(
    auction_id: int,
    payload: BidCreate,
    db: Session = Depends(get_db),
):
    auction = db.query(Auction).filter(Auction.id == auction_id).first()
    if not auction:
        raise HTTPException(404, "Auction not found")
    if auction.status != AuctionStatus.active:
        raise HTTPException(400, "Auction is not active")
    ends_at_naive = auction.ends_at.replace(tzinfo=None) if auction.ends_at.tzinfo else auction.ends_at
    if datetime.utcnow() >= ends_at_naive:
        raise HTTPException(400, "Auction has expired")

    buyer = db.query(User).filter(User.id == payload.buyer_id).first()
    if not buyer:
        raise HTTPException(404, "Buyer not found")
    if buyer.role != "buyer":
        raise HTTPException(400, "Only buyers can place bids")
    if buyer.id == auction.fisherman_id:
        raise HTTPException(400, "Fisherman cannot bid on their own auction")

    # Enforce minimum bid
    highest = (
        db.query(Bid)
        .filter(Bid.auction_id == auction_id)
        .order_by(Bid.amount.desc())
        .first()
    )
    floor = highest.amount + auction.min_increment if highest else auction.starting_price
    if payload.amount < floor:
        raise HTTPException(
            400,
            f"Bid must be at least ${floor:.2f}/kg "
            f"(current highest: ${highest.amount:.2f if highest else auction.starting_price:.2f})",
        )

    bid = Bid(
        auction_id=auction_id,
        buyer_id=payload.buyer_id,
        amount=payload.amount,
        total_estimated=round(payload.amount * auction.estimated_weight_kg, 2),
    )
    db.add(bid)
    db.commit()
    db.refresh(bid)
    return bid


@router.get("/{auction_id}/bids", response_model=list[BidOut])
def list_bids(auction_id: int, db: Session = Depends(get_db)):
    auction = db.query(Auction).filter(Auction.id == auction_id).first()
    if not auction:
        raise HTTPException(404, "Auction not found")
    return (
        db.query(Bid)
        .filter(Bid.auction_id == auction_id)
        .order_by(Bid.amount.desc())
        .all()
    )
