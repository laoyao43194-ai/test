"""
Trade Matcher Service
=====================
Checks all active auctions whose end-time has passed, selects the highest
bidder as the winner, creates a Trade record, and generates QR receipt tokens.
"""
from datetime import datetime
import uuid
import logging

from sqlalchemy.orm import Session

from ..models import Auction, AuctionStatus, Bid, Trade, TradeStatus
from .qr_service import generate_receipt_qr

logger = logging.getLogger(__name__)


def _make_token() -> str:
    return uuid.uuid4().hex


def match_expired_auctions(db: Session) -> list[dict]:
    """
    Called periodically (or on demand). Finds all active auctions that have
    expired, picks the highest bidder, creates the Trade and QR receipts.
    Returns a list of summary dicts for the newly matched trades.
    """
    now = datetime.utcnow()
    expired: list[Auction] = (
        db.query(Auction)
        .filter(Auction.status == AuctionStatus.active, Auction.ends_at <= now)
        .all()
    )

    matched = []
    for auction in expired:
        result = _match_single_auction(db, auction)
        if result:
            matched.append(result)

    return matched


def _match_single_auction(db: Session, auction: Auction) -> dict | None:
    """Match one expired auction. Returns summary or None if no bids."""
    highest_bid: Bid | None = (
        db.query(Bid)
        .filter(Bid.auction_id == auction.id)
        .order_by(Bid.amount.desc())
        .first()
    )

    if highest_bid is None:
        # No bids → cancel
        auction.status = AuctionStatus.cancelled
        db.commit()
        logger.info("Auction %d expired with no bids — cancelled.", auction.id)
        return None

    # Mark winner
    highest_bid.is_winning = True
    auction.status = AuctionStatus.closed
    auction.winner_id = highest_bid.buyer_id
    auction.winning_bid_id = highest_bid.id

    # Build tokens
    fisherman_token = _make_token()
    buyer_token = _make_token()

    estimated_total = round(highest_bid.amount * auction.estimated_weight_kg, 2)

    trade = Trade(
        auction_id=auction.id,
        fisherman_id=auction.fisherman_id,
        buyer_id=highest_bid.buyer_id,
        bid_id=highest_bid.id,
        price_per_kg=highest_bid.amount,
        estimated_weight_kg=auction.estimated_weight_kg,
        estimated_total=estimated_total,
        status=TradeStatus.pending,
        fisherman_qr_token=fisherman_token,
        buyer_qr_token=buyer_token,
    )
    db.add(trade)
    db.flush()   # get trade.id

    # Persist QR images to disk
    generate_receipt_qr(
        token=fisherman_token,
        trade_id=trade.id,
        role="fisherman",
        fish_species=auction.fish_species,
        weight_kg=auction.estimated_weight_kg,
        price_per_kg=highest_bid.amount,
        total=estimated_total,
        counterpart_name="",    # filled in by the endpoint with real names
    )
    generate_receipt_qr(
        token=buyer_token,
        trade_id=trade.id,
        role="buyer",
        fish_species=auction.fish_species,
        weight_kg=auction.estimated_weight_kg,
        price_per_kg=highest_bid.amount,
        total=estimated_total,
        counterpart_name="",
    )

    db.commit()
    db.refresh(trade)

    logger.info(
        "Auction %d matched → Trade %d  buyer=%d  price=%.2f/kg  est_total=%.2f",
        auction.id, trade.id, highest_bid.buyer_id,
        highest_bid.amount, estimated_total,
    )

    return {
        "trade_id": trade.id,
        "auction_id": auction.id,
        "winner_buyer_id": highest_bid.buyer_id,
        "fisherman_id": auction.fisherman_id,
        "price_per_kg": highest_bid.amount,
        "estimated_total": estimated_total,
        "fisherman_qr_token": fisherman_token,
        "buyer_qr_token": buyer_token,
    }


def confirm_delivery(
    db: Session,
    qr_token: str,
    actual_weight_kg: float,
) -> Trade:
    """
    Called when the buyer scans the fisherman's QR code on arrival.
    Updates the trade with actual weight and marks it delivered.
    """
    trade: Trade | None = (
        db.query(Trade)
        .filter(Trade.fisherman_qr_token == qr_token)
        .first()
    )
    if trade is None:
        raise ValueError(f"No trade found for QR token '{qr_token}'")
    if trade.status != TradeStatus.pending:
        raise ValueError(
            f"Trade {trade.id} is already in status '{trade.status}' — "
            "cannot confirm delivery again."
        )

    trade.actual_weight_kg = actual_weight_kg
    trade.final_total = round(trade.price_per_kg * actual_weight_kg, 2)
    trade.status = TradeStatus.delivered
    trade.delivered_at = datetime.utcnow()

    # Also close the auction
    if trade.auction and trade.auction.status != AuctionStatus.delivered:
        trade.auction.status = AuctionStatus.delivered

    db.commit()
    db.refresh(trade)
    logger.info(
        "Trade %d delivery confirmed. Actual weight=%.2f kg, final total=%.2f",
        trade.id, actual_weight_kg, trade.final_total,
    )
    return trade
