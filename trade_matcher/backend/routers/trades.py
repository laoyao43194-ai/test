"""
Trade router — matching, QR receipts, delivery confirmation, ratings.
"""
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Trade, TradeStatus
from ..schemas import TradeOut, DeliveryConfirm, RatingCreate, RatingOut
from ..services import trade_matcher, rating_service
from ..services.qr_service import get_qr_path, regenerate_qr_with_names

router = APIRouter(prefix="/trades", tags=["Trades"])


# ─── Trade Matching ────────────────────────────────────────────────────────────

@router.post("/match", summary="Run trade matcher for all expired auctions")
def run_matcher(db: Session = Depends(get_db)):
    """
    Scans active auctions that have passed their end time, picks the highest
    bidder, creates Trade records, and generates QR receipts for both parties.
    """
    matched = trade_matcher.match_expired_auctions(db)

    # Enrich QR codes with user names now that we have DB access
    for m in matched:
        t: Trade | None = db.query(Trade).filter(Trade.id == m["trade_id"]).first()
        if t:
            _refresh_qr(db, t)

    return {"matched_count": len(matched), "trades": matched}


def _refresh_qr(db: Session, trade: Trade) -> None:
    """Re-generate QR PNGs with real user names embedded."""
    fisherman_name = trade.fisherman.full_name if trade.fisherman else ""
    buyer_name = trade.buyer.full_name if trade.buyer else ""
    species = trade.auction.fish_species if trade.auction else "Fish"

    regenerate_qr_with_names(
        token=trade.fisherman_qr_token,
        trade_id=trade.id,
        role="fisherman",
        fish_species=species,
        weight_kg=trade.estimated_weight_kg,
        price_per_kg=trade.price_per_kg,
        total=trade.estimated_total,
        counterpart_name=buyer_name,
    )
    regenerate_qr_with_names(
        token=trade.buyer_qr_token,
        trade_id=trade.id,
        role="buyer",
        fish_species=species,
        weight_kg=trade.estimated_weight_kg,
        price_per_kg=trade.price_per_kg,
        total=trade.estimated_total,
        counterpart_name=fisherman_name,
    )


# ─── Listing / retrieval ───────────────────────────────────────────────────────

@router.get("/", response_model=list[TradeOut])
def list_trades(status: str | None = None, db: Session = Depends(get_db)):
    q = db.query(Trade)
    if status:
        q = q.filter(Trade.status == status)
    return q.order_by(Trade.matched_at.desc()).all()


@router.get("/{trade_id}", response_model=TradeOut)
def get_trade(trade_id: int, db: Session = Depends(get_db)):
    trade = db.query(Trade).filter(Trade.id == trade_id).first()
    if not trade:
        raise HTTPException(404, "Trade not found")
    return trade


# ─── QR Code Receipts ─────────────────────────────────────────────────────────

@router.get("/{trade_id}/qr/fisherman", summary="Download fisherman QR receipt")
def fisherman_qr(trade_id: int, db: Session = Depends(get_db)):
    trade = _get_trade_or_404(trade_id, db)
    path = get_qr_path(trade.fisherman_qr_token)
    if not path.exists():
        _refresh_qr(db, trade)
    return FileResponse(str(path), media_type="image/png",
                        filename=f"receipt_fisherman_{trade_id}.png")


@router.get("/{trade_id}/qr/buyer", summary="Download buyer QR receipt")
def buyer_qr(trade_id: int, db: Session = Depends(get_db)):
    trade = _get_trade_or_404(trade_id, db)
    path = get_qr_path(trade.buyer_qr_token)
    if not path.exists():
        _refresh_qr(db, trade)
    return FileResponse(str(path), media_type="image/png",
                        filename=f"receipt_buyer_{trade_id}.png")


@router.get("/qr/{token}", summary="Lookup trade by QR token (JSON)")
def lookup_by_token(token: str, db: Session = Depends(get_db)):
    """Used by the buyer's scanner to validate the fisherman's QR."""
    trade = (
        db.query(Trade)
        .filter(
            (Trade.fisherman_qr_token == token) | (Trade.buyer_qr_token == token)
        )
        .first()
    )
    if not trade:
        raise HTTPException(404, "Invalid QR token")
    return {
        "trade_id": trade.id,
        "status": trade.status,
        "fish_species": trade.auction.fish_species if trade.auction else "",
        "estimated_weight_kg": trade.estimated_weight_kg,
        "price_per_kg": trade.price_per_kg,
        "estimated_total": trade.estimated_total,
        "fisherman": trade.fisherman.full_name if trade.fisherman else "",
        "buyer": trade.buyer.full_name if trade.buyer else "",
    }


# ─── Delivery Confirmation ─────────────────────────────────────────────────────

@router.post("/deliver", response_model=TradeOut,
             summary="Buyer scans fisherman QR to confirm delivery")
def confirm_delivery(payload: DeliveryConfirm, db: Session = Depends(get_db)):
    try:
        trade = trade_matcher.confirm_delivery(
            db=db,
            qr_token=payload.qr_token,
            actual_weight_kg=payload.actual_weight_kg,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return trade


# ─── Ratings ──────────────────────────────────────────────────────────────────

@router.post("/{trade_id}/rate", response_model=RatingOut, status_code=201,
             summary="Submit a post-trade rating")
def rate_trade(
    trade_id: int,
    payload: RatingCreate,
    db: Session = Depends(get_db),
):
    if payload.trade_id != trade_id:
        raise HTTPException(400, "trade_id mismatch")
    try:
        rating = rating_service.submit_rating(
            db=db,
            trade_id=payload.trade_id,
            rater_id=payload.rater_id,
            ratee_id=payload.ratee_id,
            quality_accuracy=payload.quality_accuracy,
            payment_speed=payload.payment_speed,
            comment=payload.comment,
        )
    except (ValueError, PermissionError) as exc:
        raise HTTPException(400, str(exc)) from exc
    return rating


@router.get("/{trade_id}/ratings", response_model=list[RatingOut])
def trade_ratings(trade_id: int, db: Session = Depends(get_db)):
    _get_trade_or_404(trade_id, db)
    return rating_service.get_trade_ratings(db, trade_id)


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _get_trade_or_404(trade_id: int, db: Session) -> Trade:
    trade = db.query(Trade).filter(Trade.id == trade_id).first()
    if not trade:
        raise HTTPException(404, "Trade not found")
    return trade
