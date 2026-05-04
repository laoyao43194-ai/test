"""
In-memory database for development / demo.
Replace with PostgreSQL (SQLAlchemy/asyncpg) for production.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import uuid
from datetime import datetime
from typing import Dict, Optional


def _hash_password(password: str) -> str:
    """Simple SHA-256 PBKDF2 – adequate for demo; use bcrypt in production."""
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 260_000)
    return salt.hex() + ":" + dk.hex()


def _verify_password(plain: str, stored: str) -> bool:
    salt_hex, dk_hex = stored.split(":", 1)
    salt = bytes.fromhex(salt_hex)
    dk = bytes.fromhex(dk_hex)
    check = hashlib.pbkdf2_hmac("sha256", plain.encode(), salt, 260_000)
    return hmac.compare_digest(check, dk)


class DB:
    def __init__(self):
        self.users: Dict[str, dict] = {}
        self.orders: Dict[str, dict] = {}
        # index: email -> user_id
        self._email_index: Dict[str, str] = {}
        self._seed_demo_users()

    # ------------------------------------------------------------------
    # Users
    # ------------------------------------------------------------------

    def _seed_demo_users(self):
        """Pre-load demo accounts so the app works out-of-the-box."""
        fisherman = {
            "id": "user-fisher-001",
            "name": "James MacLean",
            "email": "fisher@demo.com",
            "hashed_password": _hash_password("demo1234"),
            "role": "fisherman",
            "harbor": "Halifax, NS",
            "stripe_account_id": None,
            "created_at": datetime.utcnow(),
        }
        buyer = {
            "id": "user-buyer-001",
            "name": "Sophie Chen",
            "email": "buyer@demo.com",
            "hashed_password": _hash_password("demo1234"),
            "role": "buyer",
            "harbor": "Halifax, NS",
            "stripe_account_id": None,
            "created_at": datetime.utcnow(),
        }
        for u in [fisherman, buyer]:
            self.users[u["id"]] = u
            self._email_index[u["email"]] = u["id"]

    def create_user(self, name: str, email: str, password: str, role: str, harbor: str) -> dict:
        if email in self._email_index:
            raise ValueError("Email already registered")
        user = {
            "id": str(uuid.uuid4()),
            "name": name,
            "email": email,
            "hashed_password": _hash_password(password),
            "role": role,
            "harbor": harbor,
            "stripe_account_id": None,
            "created_at": datetime.utcnow(),
        }
        self.users[user["id"]] = user
        self._email_index[email] = user["id"]
        return user

    def get_user_by_email(self, email: str) -> Optional[dict]:
        uid = self._email_index.get(email)
        return self.users.get(uid) if uid else None

    def get_user(self, user_id: str) -> Optional[dict]:
        return self.users.get(user_id)

    def verify_password(self, plain: str, hashed: str) -> bool:
        return _verify_password(plain, hashed)

    # ------------------------------------------------------------------
    # Orders
    # ------------------------------------------------------------------

    def create_order(
        self,
        fisherman_id: str,
        buyer_id: str,
        grade: str,
        weight_lbs: float,
        price_per_lb: float,
        notes: Optional[str] = None,
    ) -> dict:
        now = datetime.utcnow()
        order = {
            "id": str(uuid.uuid4()),
            "fisherman_id": fisherman_id,
            "buyer_id": buyer_id,
            "grade": grade,
            "weight_lbs": weight_lbs,
            "price_per_lb": price_per_lb,
            # dead-loss fields
            "dead_weight_lbs": 0.0,
            "dead_loss_photo_urls": [],
            "dead_loss_notes": None,
            # quality bonus fields
            "bonus_per_lb": 0.0,
            "bonus_notes": None,
            # computed
            "billable_weight_lbs": weight_lbs,
            "base_amount": round(weight_lbs * price_per_lb, 2),
            "bonus_amount": 0.0,
            "total_amount": round(weight_lbs * price_per_lb, 2),
            # stripe
            "stripe_payment_intent_id": None,
            "stripe_transfer_id": None,
            # meta
            "status": "pending",
            "notes": notes,
            "created_at": now,
            "updated_at": now,
        }
        self.orders[order["id"]] = order
        return order

    def get_order(self, order_id: str) -> Optional[dict]:
        return self.orders.get(order_id)

    def update_order(self, order_id: str, **kwargs) -> Optional[dict]:
        order = self.orders.get(order_id)
        if not order:
            return None
        order.update(kwargs)
        order["updated_at"] = datetime.utcnow()
        # recompute financials
        bw = order["weight_lbs"] - order["dead_weight_lbs"]
        order["billable_weight_lbs"] = round(max(bw, 0), 3)
        order["base_amount"] = round(order["billable_weight_lbs"] * order["price_per_lb"], 2)
        order["bonus_amount"] = round(order["billable_weight_lbs"] * order["bonus_per_lb"], 2)
        order["total_amount"] = round(order["base_amount"] + order["bonus_amount"], 2)
        return order

    def list_orders_for_user(self, user_id: str, role: str) -> list:
        field = "fisherman_id" if role == "fisherman" else "buyer_id"
        return [o for o in self.orders.values() if o[field] == user_id]


db = DB()
