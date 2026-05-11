"""
Smoke tests for the Halifax Lobster Marketplace API.
Run with: python test_api.py
"""
import json
import sys

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)

FISHERMAN_EMAIL = "fisher@demo.com"
BUYER_EMAIL = "buyer@demo.com"
PASSWORD = "demo1234"


def login(email: str) -> tuple[str, dict]:
    r = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, f"Login failed: {r.text}"
    data = r.json()
    return data["access_token"], data["user"]


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_login():
    token, user = login(FISHERMAN_EMAIL)
    assert token
    assert user["role"] == "fisherman"
    print("  ✓ Fisherman login")

    token_b, user_b = login(BUYER_EMAIL)
    assert user_b["role"] == "buyer"
    print("  ✓ Buyer login")


def test_create_order():
    fisher_token, fisher = login(FISHERMAN_EMAIL)
    buyer_token, buyer = login(BUYER_EMAIL)

    r = client.post(
        "/orders",
        json={
            "buyer_id": buyer["id"],
            "grade": "market",
            "weight_lbs": 100.0,
            "price_per_lb": 8.50,
            "notes": "Test order",
        },
        headers=auth_headers(fisher_token),
    )
    assert r.status_code == 200, r.text
    order = r.json()
    assert order["total_amount"] == 850.0
    assert order["status"] == "pending"
    print("  ✓ Create order")
    return order["id"], buyer_token, fisher_token


def test_dead_loss_adjustment():
    order_id, buyer_token, _ = test_create_order()

    r = client.post(
        f"/orders/{order_id}/dead-loss",
        data={"dead_weight_lbs": "5.0", "notes": "3 dead on arrival"},
        headers=auth_headers(buyer_token),
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["dead_weight_lbs"] == 5.0
    assert data["billable_weight_lbs"] == 95.0
    assert data["deducted_amount"] == 42.5   # 5 * 8.50
    assert data["new_total"] == 807.5         # 95 * 8.50
    print("  ✓ Dead-loss adjustment (weight & amount deducted correctly)")
    return order_id, buyer_token, data


def test_quality_bonus():
    order_id, buyer_token, _ = test_dead_loss_adjustment()

    r = client.post(
        f"/orders/{order_id}/quality-bonus",
        json={"bonus_per_lb": 0.50, "notes": "Exceptional jumbo size"},
        headers=auth_headers(buyer_token),
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["bonus_per_lb"] == 0.50
    # 95 lbs * 0.50 = 47.50
    assert data["bonus_amount"] == 47.5
    # 807.50 + 47.50 = 855.00
    assert data["new_total"] == 855.0
    print("  ✓ Quality bonus (per-lb bonus calculated correctly)")
    return order_id, buyer_token


def test_escrow_create():
    order_id, buyer_token = test_quality_bonus()

    # First we need a fresh order in 'pending' state
    fisher_token, fisher = login(FISHERMAN_EMAIL)
    buyer_token2, buyer = login(BUYER_EMAIL)
    r = client.post(
        "/orders",
        json={"buyer_id": buyer["id"], "grade": "select", "weight_lbs": 50.0, "price_per_lb": 10.0},
        headers=auth_headers(fisher_token),
    )
    order2_id = r.json()["id"]

    r = client.post(
        f"/orders/{order2_id}/escrow/create",
        headers=auth_headers(buyer_token2),
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert "client_secret" in data
    assert data["mock_mode"] is True
    assert data["amount_cents"] == 50000   # 500 CAD * 100 cents
    print("  ✓ Escrow create (PaymentIntent mock, amount_cents correct)")
    return order2_id, fisher_token, buyer_token2


def test_escrow_release():
    order_id, fisher_token, buyer_token = test_escrow_create()

    r = client.post(
        f"/orders/{order_id}/escrow/release",
        headers=auth_headers(fisher_token),
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["order"]["status"] == "completed"
    assert "transfer_id" in data
    print("  ✓ Escrow release (order marked completed, transfer_id present)")


def test_buyer_cannot_release_escrow():
    fisher_token, fisher = login(FISHERMAN_EMAIL)
    buyer_token, buyer = login(BUYER_EMAIL)
    r = client.post(
        "/orders",
        json={"buyer_id": buyer["id"], "grade": "canner", "weight_lbs": 20.0, "price_per_lb": 5.0},
        headers=auth_headers(fisher_token),
    )
    order_id = r.json()["id"]
    # Fund escrow
    client.post(f"/orders/{order_id}/escrow/create", headers=auth_headers(buyer_token))
    # Buyer tries to release – should fail
    r = client.post(f"/orders/{order_id}/escrow/release", headers=auth_headers(buyer_token))
    assert r.status_code == 403, f"Expected 403, got {r.status_code}"
    print("  ✓ Buyer cannot release escrow (403 enforced)")


def test_dead_loss_cannot_exceed_weight():
    fisher_token, fisher = login(FISHERMAN_EMAIL)
    buyer_token, buyer = login(BUYER_EMAIL)
    r = client.post(
        "/orders",
        json={"buyer_id": buyer["id"], "grade": "market", "weight_lbs": 10.0, "price_per_lb": 8.0},
        headers=auth_headers(fisher_token),
    )
    order_id = r.json()["id"]
    r = client.post(
        f"/orders/{order_id}/dead-loss",
        data={"dead_weight_lbs": "999"},
        headers=auth_headers(buyer_token),
    )
    assert r.status_code == 400
    print("  ✓ Dead loss > total weight rejected (400)")


if __name__ == "__main__":
    print("\nRunning Halifax Lobster Marketplace API smoke tests…\n")
    tests = [
        ("Auth / Login", test_login),
        ("Create Order", test_create_order),
        ("Dead-Loss Adjustment", test_dead_loss_adjustment),
        ("Quality Bonus", test_quality_bonus),
        ("Escrow Create", test_escrow_create),
        ("Escrow Release", test_escrow_release),
        ("Buyer cannot release escrow", test_buyer_cannot_release_escrow),
        ("Dead loss > weight rejected", test_dead_loss_cannot_exceed_weight),
    ]

    passed = 0
    failed = 0
    for name, fn in tests:
        try:
            print(f"[{name}]")
            fn()
            passed += 1
        except Exception as e:
            print(f"  ✗ FAILED: {e}")
            failed += 1

    print(f"\n{'='*40}")
    print(f"Results: {passed} passed, {failed} failed")
    if failed:
        sys.exit(1)
