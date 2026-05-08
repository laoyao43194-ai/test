from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from typing import List, Optional
from datetime import datetime, timezone

from ..database import get_db
from ..models import Order, OrderStatus, User, EscrowAccount, EscrowStatus
from ..schemas import OrderCreate, OrderOut, OrderStatusUpdate

router = APIRouter(prefix="/orders", tags=["Orders"])

DEPOSIT_RATE = 0.10   # 10% of total value


@router.post("/", response_model=OrderOut, status_code=201)
def create_order(payload: OrderCreate, db: Session = Depends(get_db)):
    buyer = db.query(User).filter(User.id == payload.buyer_id).first()
    if not buyer:
        raise HTTPException(status_code=404, detail="Buyer not found")
    if buyer.role != "buyer":
        raise HTTPException(status_code=400, detail="Only buyers can post orders")

    total_value = payload.quantity_lbs * payload.target_price_per_lb
    deposit = round(total_value * DEPOSIT_RATE, 2)

    if buyer.balance < deposit:
        raise HTTPException(
            status_code=402,
            detail=f"Insufficient balance. Need ${deposit:.2f} deposit, have ${buyer.balance:.2f}"
        )

    # Deduct deposit from buyer's balance
    buyer.balance -= deposit

    order = Order(
        buyer_id=payload.buyer_id,
        species=payload.species,
        quantity_lbs=payload.quantity_lbs,
        grade=payload.grade,
        target_price_per_lb=payload.target_price_per_lb,
        deposit_amount=deposit,
        notes=payload.notes,
    )
    db.add(order)
    db.flush()  # Get order.id

    # Create locked escrow immediately
    escrow = EscrowAccount(
        order_id=order.id,
        buyer_id=buyer.id,
        deposit_amount=deposit,
        status=EscrowStatus.LOCKED,
    )
    db.add(escrow)
    db.commit()
    db.refresh(order)
    return _load_order(db, order.id)


@router.get("/", response_model=List[OrderOut])
def list_orders(
    status: Optional[str] = None,
    species: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(Order).options(
        joinedload(Order.buyer),
        joinedload(Order.fisherman),
    )
    if status:
        q = q.filter(Order.status == status)
    if species:
        q = q.filter(Order.species.ilike(f"%{species}%"))
    return q.order_by(Order.created_at.desc()).all()


@router.get("/{order_id}", response_model=OrderOut)
def get_order(order_id: int, db: Session = Depends(get_db)):
    order = _load_order(db, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


@router.patch("/{order_id}/status", response_model=OrderOut)
def update_order_status(
    order_id: int,
    payload: OrderStatusUpdate,
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    _validate_transition(order.status, payload.status)

    prev_status = order.status   # Capture before overwrite

    order.status = payload.status
    if payload.gps_lat is not None:
        order.gps_lat = payload.gps_lat
    if payload.gps_lng is not None:
        order.gps_lng = payload.gps_lng
    if payload.dock_quality_score is not None:
        order.dock_quality_score = payload.dock_quality_score

    if payload.status == OrderStatus.COMPLETED:
        order.completed_at = datetime.now(timezone.utc)
        _settle_escrow(db, order)

    if payload.status == OrderStatus.CANCELLED:
        _handle_cancellation(db, order, prev_status)

    db.commit()
    return _load_order(db, order_id)


def _validate_transition(current: OrderStatus, next_status: OrderStatus):
    allowed = {
        OrderStatus.OPEN: {OrderStatus.COMMITTED_IN_TRANSIT, OrderStatus.CANCELLED},
        OrderStatus.COMMITTED_IN_TRANSIT: {OrderStatus.DOCKED, OrderStatus.CANCELLED, OrderStatus.DISPUTED},
        OrderStatus.DOCKED: {OrderStatus.COMPLETED, OrderStatus.DISPUTED},
        OrderStatus.COMPLETED: set(),
        OrderStatus.CANCELLED: set(),
        OrderStatus.DISPUTED: {OrderStatus.COMPLETED, OrderStatus.CANCELLED},
    }
    if next_status not in allowed.get(current, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot transition from {current} to {next_status}"
        )


def _settle_escrow(db: Session, order: Order):
    escrow = db.query(EscrowAccount).filter(EscrowAccount.order_id == order.id).first()
    if not escrow or escrow.status != EscrowStatus.LOCKED:
        return
    escrow.status = EscrowStatus.RELEASED
    escrow.settled_at = datetime.now(timezone.utc)
    # Release deposit to fisherman
    if order.fisherman_id:
        fisherman = db.query(User).filter(User.id == order.fisherman_id).first()
        if fisherman:
            fisherman.balance += escrow.deposit_amount


def _handle_cancellation(db: Session, order: Order, prev_status: OrderStatus = None):
    escrow = db.query(EscrowAccount).filter(EscrowAccount.order_id == order.id).first()
    if not escrow or escrow.status != EscrowStatus.LOCKED:
        return

    # Apply penalty only when cancelling after fisherman already committed (was at sea)
    committed = prev_status in (
        OrderStatus.COMMITTED_IN_TRANSIT,
        OrderStatus.DOCKED,
        OrderStatus.DISPUTED,
    )
    if order.fisherman_id and committed:
        penalty = round(escrow.deposit_amount * escrow.penalty_rate, 2)
        refund = escrow.deposit_amount - penalty
        buyer = db.query(User).filter(User.id == order.buyer_id).first()
        if buyer:
            buyer.balance += refund
        # Penalty amount goes to fisherman as compensation
        fisherman = db.query(User).filter(User.id == order.fisherman_id).first()
        if fisherman:
            fisherman.balance += penalty
        escrow.status = EscrowStatus.PENALISED
    else:
        # Full refund if no fisherman had committed
        buyer = db.query(User).filter(User.id == order.buyer_id).first()
        if buyer:
            buyer.balance += escrow.deposit_amount
        escrow.status = EscrowStatus.REFUNDED

    escrow.settled_at = datetime.now(timezone.utc)


def _load_order(db: Session, order_id: int) -> Optional[Order]:
    return db.query(Order).options(
        joinedload(Order.buyer),
        joinedload(Order.fisherman),
    ).filter(Order.id == order_id).first()
