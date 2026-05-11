"""
Unit tests for Halifax Lobster Logistics module.
Run with:  python -m pytest test_halifax_logistics.py -v
"""

import time
import pytest

from halifax_logistics import (
    # Scenario A
    DockCoordinator,
    DockEvent,
    DockStatus,
    Truck,
    UnloadingBlockedError,
    # Scenario B
    GPSMonitor,
    _haversine_m,
    GPS_STALE_SECONDS,
    GPS_MOVEMENT_THRESHOLD_M,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _silent_notify(recipient: str, message: str) -> None:
    """Capture notifications without printing during tests."""
    pass


def _recording_notify(log: list):
    def _notify(recipient: str, message: str) -> None:
        log.append({"recipient": recipient, "message": message})
    return _notify


# ---------------------------------------------------------------------------
# Scenario A tests
# ---------------------------------------------------------------------------

class TestDockCoordinator:
    def _coordinator(self, log=None):
        notify = _recording_notify(log) if log is not None else _silent_notify
        return DockCoordinator(notify=notify)

    def test_register_arrival_sets_vessel_docked(self):
        coord = self._coordinator()
        event = coord.register_arrival("VESSEL-001", 500.0, "buyer@example.com", "fisher@example.com")
        assert event.status == DockStatus.VESSEL_DOCKED

    def test_register_arrival_places_hold(self):
        coord = self._coordinator()
        event = coord.register_arrival("VESSEL-001", 500.0, "buyer@example.com", "fisher@example.com")
        assert event.is_on_hold
        assert event.hold_reason is not None

    def test_register_arrival_sends_two_notifications(self):
        log = []
        coord = self._coordinator(log)
        coord.register_arrival("VESSEL-001", 500.0, "buyer@example.com", "fisher@example.com")
        assert len(log) == 2
        recipients = {n["recipient"] for n in log}
        assert "fisher@example.com" in recipients
        assert "buyer@example.com" in recipients

    def test_fisherman_notification_says_hold(self):
        log = []
        coord = self._coordinator(log)
        coord.register_arrival("VESSEL-001", 500.0, "buyer@example.com", "fisher@example.com")
        fisher_msgs = [n["message"] for n in log if n["recipient"] == "fisher@example.com"]
        assert any("HOLD" in m or "wet-well" in m.lower() or "wet_well" in m.lower() or "wet" in m.lower()
                   for m in fisher_msgs)

    def test_attempt_unload_before_truck_raises(self):
        coord = self._coordinator()
        coord.register_arrival("VESSEL-002", 300.0, "b@b.com", "f@f.com")
        with pytest.raises(UnloadingBlockedError):
            coord.attempt_unload("VESSEL-002")

    def test_truck_arrival_lifts_hold_and_allows_unload(self):
        coord = self._coordinator()
        coord.register_arrival("VESSEL-003", 400.0, "b@b.com", "f@f.com")
        truck = Truck(truck_id="TRUCK-A1", buyer_id="BUYER-1")
        coord.confirm_truck_arrival("VESSEL-003", truck, "f@f.com")
        event = coord.attempt_unload("VESSEL-003")
        assert event.status == DockStatus.UNLOADING

    def test_full_lifecycle(self):
        coord = self._coordinator()
        event = coord.register_arrival("VESSEL-X", 600.0, "b@b.com", "f@f.com")
        assert event.status == DockStatus.VESSEL_DOCKED
        truck = Truck(truck_id="T-99", buyer_id="BUYER-X")
        coord.confirm_truck_arrival("VESSEL-X", truck, "f@f.com")
        assert event.status == DockStatus.TRUCK_MATCHED
        coord.attempt_unload("VESSEL-X")
        assert event.status == DockStatus.UNLOADING
        event.complete_transfer()
        assert event.status == DockStatus.TRANSFER_COMPLETE

    def test_unknown_vessel_raises(self):
        coord = self._coordinator()
        with pytest.raises(KeyError):
            coord.attempt_unload("GHOST-VESSEL")

    def test_hold_message_reaches_buyer(self):
        log = []
        coord = self._coordinator(log)
        coord.register_arrival("VESSEL-B", 250.0, "owner@fish.com", "captain@boat.com")
        buyer_msgs = [n["message"] for n in log if n["recipient"] == "owner@fish.com"]
        assert len(buyer_msgs) >= 1
        assert any("dock" in m.lower() or "truck" in m.lower() for m in buyer_msgs)


# ---------------------------------------------------------------------------
# Scenario B tests
# ---------------------------------------------------------------------------

class TestHaversine:
    def test_same_point_is_zero(self):
        assert _haversine_m(44.65, -63.57, 44.65, -63.57) == pytest.approx(0.0)

    def test_known_distance(self):
        # Halifax waterfront to ~1 km north — roughly 0.009 degrees latitude
        d = _haversine_m(44.6500, -63.5700, 44.6590, -63.5700)
        assert 900 < d < 1100  # ~1 km

    def test_symmetry(self):
        d1 = _haversine_m(44.65, -63.57, 44.68, -63.55)
        d2 = _haversine_m(44.68, -63.55, 44.65, -63.57)
        assert d1 == pytest.approx(d2)


class TestGPSMonitor:
    BASE_LAT = 44.6500
    BASE_LON = -63.5700

    def _monitor(self, log=None, stale_seconds=GPS_STALE_SECONDS,
                 threshold_m=GPS_MOVEMENT_THRESHOLD_M):
        notify = _recording_notify(log) if log is not None else _silent_notify
        return GPSMonitor(notify=notify, stale_seconds=stale_seconds,
                          movement_threshold_m=threshold_m)

    def test_start_delivery_stores_initial_ping(self):
        mon = self._monitor()
        route = mon.start_delivery("D-001", "F1", "B1", "buyer@b.com",
                                   self.BASE_LAT, self.BASE_LON)
        assert len(route.ping_history) == 1
        assert route.last_ping.latitude == self.BASE_LAT

    def test_no_alert_when_window_not_full(self):
        """If not enough time has passed, no alert should fire."""
        mon = self._monitor(stale_seconds=900)  # 15 min
        mon.start_delivery("D-002", "F1", "B1", "b@b.com",
                           self.BASE_LAT, self.BASE_LON)
        # Check immediately — window not satisfied
        fired = mon.check_staleness("D-002", now=time.time() + 60)
        assert fired is False

    def test_alert_fires_when_stationary_full_window(self):
        """Simulate vehicle parked for 16 minutes — alert must fire."""
        stale = 900  # 15 min in seconds
        mon = self._monitor(stale_seconds=stale, threshold_m=50)
        start_ts = 0.0
        mon.start_delivery("D-003", "F1", "B1", "buyer@b.com",
                           self.BASE_LAT, self.BASE_LON)

        # Backfill pings at same location over 16 minutes
        route = mon.get_route("D-003")
        for i in range(16):
            route.add_ping(self.BASE_LAT, self.BASE_LON, ts=start_ts + i * 60)

        now = start_ts + 16 * 60
        fired = mon.check_staleness("D-003", now=now)
        assert fired is True

    def test_no_alert_when_vehicle_moves(self):
        """Vehicle that moves should NOT trigger a delay alert."""
        stale = 900
        mon = self._monitor(stale_seconds=stale, threshold_m=50)
        start_ts = 0.0
        mon.start_delivery("D-004", "F1", "B1", "buyer@b.com",
                           self.BASE_LAT, self.BASE_LON)
        route = mon.get_route("D-004")

        # Pings march north by ~111 m per minute — clearly moving
        for i in range(17):
            lat_offset = i * 0.001  # ~111 m per 0.001 degree
            route.add_ping(self.BASE_LAT + lat_offset, self.BASE_LON,
                           ts=start_ts + i * 60)

        now = start_ts + 17 * 60
        fired = mon.check_staleness("D-004", now=now)
        assert fired is False

    def test_alert_fires_only_once_per_stall(self):
        """Repeated checks while vehicle is still stalled must NOT spam buyer."""
        stale = 900
        log = []
        mon = self._monitor(log=log, stale_seconds=stale, threshold_m=50)
        start_ts = 0.0
        mon.start_delivery("D-005", "F1", "B1", "buyer@b.com",
                           self.BASE_LAT, self.BASE_LON)
        route = mon.get_route("D-005")
        for i in range(20):
            route.add_ping(self.BASE_LAT, self.BASE_LON, ts=start_ts + i * 60)

        for minute in range(16, 25):
            mon.check_staleness("D-005", now=start_ts + minute * 60)

        assert len(log) == 1  # only one notification despite 9 checks

    def test_alert_resets_after_vehicle_moves(self):
        """After moving again, a second stall later in the trip fires a new alert."""
        stale = 900
        log = []
        mon = self._monitor(log=log, stale_seconds=stale, threshold_m=50)
        start_ts = 0.0
        mon.start_delivery("D-006", "F1", "B1", "buyer@b.com",
                           self.BASE_LAT, self.BASE_LON)
        route = mon.get_route("D-006")

        # Phase 1: vehicle stalls for 16 minutes
        for i in range(16):
            route.add_ping(self.BASE_LAT, self.BASE_LON, ts=start_ts + i * 60)
        mon.check_staleness("D-006", now=start_ts + 16 * 60)
        assert len(log) == 1

        # Phase 2: vehicle moves for 16 minutes (reset the alert)
        for i in range(16, 32):
            lat_offset = (i - 15) * 0.001
            route.add_ping(self.BASE_LAT + lat_offset, self.BASE_LON,
                           ts=start_ts + i * 60)
        mon.check_staleness("D-006", now=start_ts + 32 * 60)
        assert len(log) == 1  # no new alert while moving

        # Phase 3: vehicle stalls again
        last_lat = route.last_ping.latitude
        for i in range(32, 49):
            route.add_ping(last_lat, self.BASE_LON, ts=start_ts + i * 60)
        mon.check_staleness("D-006", now=start_ts + 49 * 60)
        assert len(log) == 2  # second stall fires second alert

    def test_completed_delivery_skips_check(self):
        stale = 900
        mon = self._monitor(stale_seconds=stale, threshold_m=50)
        mon.start_delivery("D-007", "F1", "B1", "b@b.com",
                           self.BASE_LAT, self.BASE_LON)
        route = mon.get_route("D-007")
        for i in range(20):
            route.add_ping(self.BASE_LAT, self.BASE_LON, ts=float(i * 60))
        mon.complete_delivery("D-007")
        fired = mon.check_staleness("D-007", now=20 * 60.0)
        assert fired is False

    def test_notification_contains_gps_coords(self):
        stale = 900
        log = []
        mon = self._monitor(log=log, stale_seconds=stale, threshold_m=50)
        mon.start_delivery("D-008", "F-CAPTAIN", "B-BUYER", "logistics@buyer.com",
                           self.BASE_LAT, self.BASE_LON)
        route = mon.get_route("D-008")
        for i in range(17):
            route.add_ping(self.BASE_LAT, self.BASE_LON, ts=float(i * 60))
        mon.check_staleness("D-008", now=17 * 60.0)
        assert len(log) == 1
        msg = log[0]["message"]
        assert str(self.BASE_LAT)[:5] in msg or "44.65" in msg
        assert "logistics@buyer.com" == log[0]["recipient"]

    def test_check_all_routes(self):
        stale = 900
        log = []
        mon = self._monitor(log=log, stale_seconds=stale, threshold_m=50)
        for did in ("DA", "DB"):
            mon.start_delivery(did, "F1", "B1", "b@b.com",
                               self.BASE_LAT, self.BASE_LON)
            route = mon.get_route(did)
            for i in range(17):
                route.add_ping(self.BASE_LAT, self.BASE_LON, ts=float(i * 60))

        fired = mon.check_all_routes(now=17 * 60.0)
        assert set(fired) == {"DA", "DB"}
