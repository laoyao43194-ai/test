from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
import os

from .database import engine, SessionLocal
from . import models
from .routers import users, orders, bids, reputation

models.Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="HafaFish Marketplace API",
    description="Escrow & Commitment + Reputation Leaderboard for海上渔业交易平台",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(users.router)
app.include_router(orders.router)
app.include_router(bids.router)
app.include_router(reputation.router)

# Serve frontend static files
FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend")
app.mount("/static", StaticFiles(directory=os.path.join(FRONTEND_DIR, "static")), name="static")


@app.get("/", include_in_schema=False)
def serve_index():
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))


@app.get("/{page}.html", include_in_schema=False)
def serve_page(page: str):
    path = os.path.join(FRONTEND_DIR, f"{page}.html")
    if os.path.exists(path):
        return FileResponse(path)
    return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))


@app.on_event("startup")
def seed_demo_data():
    """Seed demo users and sample orders so the UI has data on first run."""
    db = SessionLocal()
    try:
        if db.query(models.User).count() > 0:
            return  # Already seeded

        from .routers.reputation import recompute_reputation

        # ── Demo users ──────────────────────────────────────────────────────
        users_data = [
            dict(username="buyer_ali",      display_name="Ali Hassan",      role="buyer",     avatar_emoji="🧑‍💼", balance=50000),
            dict(username="buyer_fatima",   display_name="Fatima Al-Rashid",role="buyer",     avatar_emoji="👩‍💼", balance=35000),
            dict(username="fisher_omar",    display_name="Omar Al-Saeed",   role="fisherman", avatar_emoji="🎣", balance=8000),
            dict(username="fisher_khalid",  display_name="Khalid Mubarak",  role="fisherman", avatar_emoji="⚓", balance=12000),
            dict(username="fisher_yusuf",   display_name="Yusuf Ibrahim",   role="fisherman", avatar_emoji="🐠", balance=5000),
            dict(username="buyer_rashid",   display_name="Rashid Nasser",   role="buyer",     avatar_emoji="🏪", balance=20000),
        ]
        user_objs = []
        for ud in users_data:
            u = models.User(**ud)
            db.add(u)
            db.flush()
            rep = models.ReputationRecord(user_id=u.id)
            db.add(rep)
            user_objs.append(u)
        db.commit()

        # ── Demo orders ─────────────────────────────────────────────────────
        from datetime import datetime, timezone

        ali, fatima, omar, khalid, yusuf, rashid = user_objs

        # Order 1 – COMPLETED (omar delivered to ali)
        o1 = models.Order(
            buyer_id=ali.id, fisherman_id=omar.id,
            species="Tiger Prawn", quantity_lbs=500, grade="A",
            target_price_per_lb=4.50, deposit_amount=225.0,
            status=models.OrderStatus.COMPLETED,
            ai_quality_score=92.0, dock_quality_score=89.5,
            accepted_at=datetime.now(timezone.utc),
            completed_at=datetime.now(timezone.utc),
        )
        db.add(o1)
        db.flush()
        e1 = models.EscrowAccount(
            order_id=o1.id, buyer_id=ali.id, fisherman_id=omar.id,
            deposit_amount=225.0, status=models.EscrowStatus.RELEASED,
        )
        db.add(e1)

        # Order 2 – COMMITTED_IN_TRANSIT (khalid accepted fatima's bid)
        deposit2 = round(300 * 6.00 * 0.10, 2)
        fatima.balance -= deposit2
        o2 = models.Order(
            buyer_id=fatima.id, fisherman_id=khalid.id,
            species="Grouper", quantity_lbs=300, grade="A",
            target_price_per_lb=6.00, deposit_amount=deposit2,
            status=models.OrderStatus.COMMITTED_IN_TRANSIT,
            gps_lat=25.361, gps_lng=56.374,
            accepted_at=datetime.now(timezone.utc),
        )
        db.add(o2)
        db.flush()
        e2 = models.EscrowAccount(
            order_id=o2.id, buyer_id=fatima.id, fisherman_id=khalid.id,
            deposit_amount=deposit2, status=models.EscrowStatus.LOCKED,
        )
        db.add(e2)

        # Order 3 – OPEN (rashid posted, awaiting bids)
        deposit3 = round(200 * 3.80 * 0.10, 2)
        rashid.balance -= deposit3
        o3 = models.Order(
            buyer_id=rashid.id,
            species="Yellowfin Tuna", quantity_lbs=200, grade="A",
            target_price_per_lb=3.80, deposit_amount=deposit3,
            status=models.OrderStatus.OPEN,
            notes="Must be caught within 24h, sashimi grade preferred",
        )
        db.add(o3)
        db.flush()
        e3 = models.EscrowAccount(
            order_id=o3.id, buyer_id=rashid.id,
            deposit_amount=deposit3, status=models.EscrowStatus.LOCKED,
        )
        db.add(e3)

        # Bids on order 3
        b1 = models.Bid(order_id=o3.id, fisherman_id=yusuf.id, offered_price_per_lb=3.70,
                        estimated_arrival_hours=6.0, message="Fresh catch, leaving port now!")
        b2 = models.Bid(order_id=o3.id, fisherman_id=omar.id, offered_price_per_lb=3.75,
                        estimated_arrival_hours=8.5, message="Grade A guaranteed, have AI scanner onboard")
        db.add_all([b1, b2])

        # Order 4 – CANCELLED with penalty (buyer cancelled after fisherman committed)
        deposit4 = round(100 * 5.00 * 0.10, 2)
        o4 = models.Order(
            buyer_id=ali.id, fisherman_id=khalid.id,
            species="Red Snapper", quantity_lbs=100, grade="B",
            target_price_per_lb=5.00, deposit_amount=deposit4,
            status=models.OrderStatus.CANCELLED,
            accepted_at=datetime.now(timezone.utc),
        )
        db.add(o4)
        db.flush()
        e4 = models.EscrowAccount(
            order_id=o4.id, buyer_id=ali.id, fisherman_id=khalid.id,
            deposit_amount=deposit4, status=models.EscrowStatus.PENALISED,
        )
        db.add(e4)

        # Reviews for completed order 1
        r1 = models.Review(order_id=o1.id, reviewer_id=ali.id, reviewee_id=omar.id,
                           rating=5, comment="Perfect catch, on time, specs matched exactly!")
        r2 = models.Review(order_id=o1.id, reviewer_id=omar.id, reviewee_id=ali.id,
                           rating=5, comment="Fast payment, clear specs, great buyer!")
        db.add_all([r1, r2])
        db.commit()

        # Recompute all reputations
        for u in user_objs:
            recompute_reputation(db, u.id)

    finally:
        db.close()
