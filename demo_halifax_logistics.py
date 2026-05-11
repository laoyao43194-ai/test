"""
Interactive demo for the Halifax Lobster Logistics module.
Run:  python demo_halifax_logistics.py
"""

import time
from halifax_logistics import (
    DockCoordinator, Truck,
    GPSMonitor,
)

SEP = "=" * 65

def notify(recipient: str, message: str) -> None:
    print(f"\n  📨  → {recipient}")
    print(f"       {message}")


def demo_scenario_a() -> None:
    print(SEP)
    print("SCENARIO A  —  Ship-to-dock, buyer truck pickup")
    print(SEP)

    coord = DockCoordinator(notify=notify)

    print("\n[1] Vessel 'NOVA STAR' moors at Halifax Pier 9 ...")
    event = coord.register_arrival(
        vessel_id="NOVA-STAR",
        expected_catch_kg=750.0,
        buyer_contact="SeafreshBuying@buyer.ca",
        fisherman_contact="CaptainMacDonald@novaStar.ca",
    )
    print(f"    Status: {event.status.name}  |  On hold: {event.is_on_hold}")

    print("\n[2] Fisherman tries to start offloading immediately ...")
    try:
        coord.attempt_unload("NOVA-STAR")
    except Exception as exc:
        print(f"    ⛔  Blocked: {exc}")

    print("\n[3] Buyer's truck arrives at the dock gate ...")
    truck = Truck(truck_id="NS-FRIDGE-04", buyer_id="SEAFRESH-001")
    coord.confirm_truck_arrival("NOVA-STAR", truck, "CaptainMacDonald@novaStar.ca")
    print(f"    Status: {event.status.name}  |  On hold: {event.is_on_hold}")

    print("\n[4] Fisherman begins unloading — lobsters transferred to refrigerated truck ...")
    coord.attempt_unload("NOVA-STAR")
    print(f"    Status: {event.status.name}")

    event.complete_transfer()
    print(f"\n[5] Transfer complete.")
    print(f"    Status: {event.status.name}")
    print(f"    Timestamps: {event.timestamps}")


def demo_scenario_b() -> None:
    print(f"\n{SEP}")
    print("SCENARIO B  —  Fisherman self-delivers to buyer warehouse")
    print(SEP)

    # Use a shortened stale window (30 seconds) so the demo completes quickly.
    mon = GPSMonitor(notify=notify, stale_seconds=30, movement_threshold_m=50)

    HALIFAX_WATERFRONT = (44.6488, -63.5752)
    BUYER_WAREHOUSE    = (44.6610, -63.5900)

    print("\n[1] Fisherman departs Halifax waterfront with 200 kg of live lobster ...")
    start_ts = time.time()
    route = mon.start_delivery(
        delivery_id="DLV-2026-001",
        fisherman_id="CaptainMacDonald",
        buyer_id="SEAFRESH-001",
        buyer_contact="logistics@seafresh.ca",
        initial_lat=HALIFAX_WATERFRONT[0],
        initial_lon=HALIFAX_WATERFRONT[1],
    )
    print(f"    Route {route.delivery_id} started.")

    print("\n[2] Vehicle moving normally — 5 GPS pings over 5 seconds ...")
    for i in range(1, 6):
        lat = HALIFAX_WATERFRONT[0] + i * 0.002
        lon = HALIFAX_WATERFRONT[1] - i * 0.001
        mon.record_ping("DLV-2026-001", lat, lon, ts=start_ts + i * 6)

    print("    Checking for stall — should be clear (vehicle is moving):")
    fired = mon.check_staleness("DLV-2026-001", now=start_ts + 36)
    print(f"    Alert fired: {fired}")

    print("\n[3] Vehicle stops (traffic on Bayers Road) — 8 identical pings over 40 s ...")
    stall_lat, stall_lon = route.last_ping.latitude, route.last_ping.longitude
    stall_start = start_ts + 36
    for i in range(8):
        route.add_ping(stall_lat, stall_lon, ts=stall_start + i * 5)

    print("    Checking for stall — window is now full:")
    fired = mon.check_staleness("DLV-2026-001", now=stall_start + 40)
    print(f"    Alert fired: {fired}")

    print("\n[4] Vehicle moving again — checking again, alert should NOT repeat ...")
    for i in range(1, 6):
        route.add_ping(stall_lat + i * 0.002, stall_lon - i * 0.001,
                       ts=stall_start + 40 + i * 6)
    fired = mon.check_staleness("DLV-2026-001", now=stall_start + 70)
    print(f"    Alert fired: {fired}")

    print("\n[5] Delivery completed at buyer warehouse ...")
    mon.complete_delivery("DLV-2026-001")
    print("    Route marked complete — GPS monitor deactivated for this delivery.")


if __name__ == "__main__":
    demo_scenario_a()
    demo_scenario_b()
    print(f"\n{SEP}")
    print("Demo complete.")
    print(SEP)
