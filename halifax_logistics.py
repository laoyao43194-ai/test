"""
Halifax Lobster Logistics — Dock & Delivery Coordinator
========================================================
Implements two real-world scenarios for live-lobster transport
from Nova Scotia fishing vessels to buyer facilities.

Scenario A  Ship-to-dock, buyer truck pickup
    Prevents lobsters from being offloaded onto the wharf while
    the buyer's truck is absent.  Live lobsters held in the
    vessel's wet-well / seawater tank survive far longer than on
    a hot dock.

Scenario B  Fisherman self-delivers to buyer warehouse
    Monitors GPS pings from the delivery vehicle.  If the
    vehicle has not moved for 15 minutes the buyer receives an
    automatic delay alert.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from enum import Enum, auto
from typing import Callable, List, Optional, Tuple


# ---------------------------------------------------------------------------
# Shared notification interface
# ---------------------------------------------------------------------------

NotifyFn = Callable[[str, str], None]


def _default_notify(recipient: str, message: str) -> None:
    """Print-based notifier used when no custom sender is wired in."""
    print(f"[NOTIFY → {recipient}] {message}")


# ---------------------------------------------------------------------------
# Scenario A  — Ship-dock unloading with truck-matching gate
# ---------------------------------------------------------------------------

class DockStatus(Enum):
    """Lifecycle states for a vessel arriving at the Halifax wharf."""
    VESSEL_EN_ROUTE = auto()       # ship still at sea
    VESSEL_DOCKED = auto()         # ship tied up, waiting for truck
    TRUCK_MATCHED = auto()         # buyer's truck confirmed at dock
    UNLOADING = auto()             # lobsters being transferred to truck
    TRANSFER_COMPLETE = auto()     # truck loaded, vessel clear


@dataclass
class Truck:
    truck_id: str
    buyer_id: str
    arrived_at_dock: bool = False


@dataclass
class DockEvent:
    """Represents a single ship-docks event and the trucks assigned to it."""
    vessel_id: str
    expected_catch_kg: float
    status: DockStatus = DockStatus.VESSEL_EN_ROUTE
    assigned_truck: Optional[Truck] = None
    hold_reason: Optional[str] = None
    timestamps: dict = field(default_factory=dict)

    # ------------------------------------------------------------------
    # State-transition helpers
    # ------------------------------------------------------------------

    def vessel_arrives(self) -> None:
        """Called when the vessel moors at the Halifax dock."""
        self.status = DockStatus.VESSEL_DOCKED
        self.timestamps["vessel_docked"] = time.time()

    def truck_arrives(self, truck: Truck) -> None:
        """Called when the buyer's truck checks in at the dock gate."""
        truck.arrived_at_dock = True
        self.assigned_truck = truck
        self.status = DockStatus.TRUCK_MATCHED
        self.timestamps["truck_matched"] = time.time()
        self.hold_reason = None

    def begin_unloading(self) -> None:
        """Initiate the lobster transfer.  Raises if truck not yet matched."""
        if self.status != DockStatus.TRUCK_MATCHED:
            raise UnloadingBlockedError(
                f"Vessel {self.vessel_id}: cannot begin unloading — "
                f"current status is '{self.status.name}'.  "
                "Wait for truck confirmation before offloading."
            )
        self.status = DockStatus.UNLOADING
        self.timestamps["unloading_started"] = time.time()

    def complete_transfer(self) -> None:
        if self.status != DockStatus.UNLOADING:
            raise ValueError("Transfer can only be completed while UNLOADING.")
        self.status = DockStatus.TRANSFER_COMPLETE
        self.timestamps["transfer_complete"] = time.time()

    def set_hold(self, reason: str) -> None:
        """Mark that offloading is deliberately held (lobsters stay on ship)."""
        self.hold_reason = reason

    def clear_hold(self) -> None:
        self.hold_reason = None

    @property
    def is_on_hold(self) -> bool:
        return self.hold_reason is not None


class UnloadingBlockedError(RuntimeError):
    """Raised when a fisherman tries to offload without a matched truck."""


# ---------------------------------------------------------------------------

class DockCoordinator:
    """
    Manages ship arrivals and enforces the truck-matching gate.

    When a vessel docks but no truck has checked in yet the coordinator
    automatically:
      1. Places the event on hold so the fisherman keeps lobsters in the
         wet-well.
      2. Sends an alert to the fisherman crew.
      3. Sends a reminder to the buyer.
    Once the truck confirms arrival the hold is lifted and unloading may
    begin.
    """

    def __init__(self, notify: NotifyFn = _default_notify) -> None:
        self._notify = notify
        self._events: dict[str, DockEvent] = {}

    def register_arrival(
        self,
        vessel_id: str,
        expected_catch_kg: float,
        buyer_contact: str,
        fisherman_contact: str,
    ) -> DockEvent:
        """
        Record that a vessel has moored.  If no truck is already waiting
        a hold is issued immediately.
        """
        event = DockEvent(
            vessel_id=vessel_id,
            expected_catch_kg=expected_catch_kg,
        )
        event.vessel_arrives()
        self._events[vessel_id] = event

        # No truck matched yet — hold offloading
        event.set_hold("Buyer's truck has not yet arrived at the dock.")
        self._notify(
            fisherman_contact,
            f"[HOLD] Vessel {vessel_id} docked but buyer truck is NOT yet "
            f"on-site.  Keep lobsters in the wet-well / seawater tank. "
            f"Do NOT begin offloading until truck-match is confirmed."
        )
        self._notify(
            buyer_contact,
            f"[ACTION NEEDED] Vessel {vessel_id} is at the dock with "
            f"{expected_catch_kg} kg of live lobster.  Your truck has not "
            f"checked in.  Please confirm ETA immediately."
        )
        return event

    def confirm_truck_arrival(
        self,
        vessel_id: str,
        truck: Truck,
        fisherman_contact: str,
    ) -> DockEvent:
        """
        Called by the dock gate when the buyer's truck checks in.
        Lifts the hold and authorises unloading.
        """
        event = self._get_event(vessel_id)
        event.truck_arrives(truck)
        event.clear_hold()
        self._notify(
            fisherman_contact,
            f"[GO] Truck {truck.truck_id} (buyer {truck.buyer_id}) is at "
            f"the dock.  You may begin offloading vessel {vessel_id} now."
        )
        return event

    def attempt_unload(self, vessel_id: str) -> DockEvent:
        """
        Attempt to start unloading.  Returns the updated event on success;
        re-issues the hold warning if the truck is still absent.
        """
        event = self._get_event(vessel_id)
        if event.is_on_hold:
            raise UnloadingBlockedError(
                f"Vessel {vessel_id} is still on HOLD: {event.hold_reason}"
            )
        event.begin_unloading()
        return event

    def get_event(self, vessel_id: str) -> Optional[DockEvent]:
        return self._events.get(vessel_id)

    def _get_event(self, vessel_id: str) -> DockEvent:
        event = self._events.get(vessel_id)
        if event is None:
            raise KeyError(f"No dock event registered for vessel '{vessel_id}'.")
        return event


# ---------------------------------------------------------------------------
# Scenario B  — Self-delivery GPS staleness monitor
# ---------------------------------------------------------------------------

GPS_STALE_SECONDS = 15 * 60          # 15 minutes without movement
GPS_MOVEMENT_THRESHOLD_M = 50.0      # metres — below this counts as "not moved"


@dataclass
class GPSPing:
    """A single location sample from the delivery vehicle's tracker."""
    latitude: float
    longitude: float
    timestamp: float = field(default_factory=time.time)


@dataclass
class DeliveryRoute:
    """Tracks one fisherman's self-delivery trip to the buyer's warehouse."""
    delivery_id: str
    fisherman_id: str
    buyer_id: str
    buyer_contact: str
    ping_history: List[GPSPing] = field(default_factory=list)
    delay_alerted: bool = False
    completed: bool = False

    def add_ping(self, lat: float, lon: float, ts: Optional[float] = None) -> GPSPing:
        ping = GPSPing(latitude=lat, longitude=lon,
                       timestamp=ts if ts is not None else time.time())
        self.ping_history.append(ping)
        return ping

    @property
    def last_ping(self) -> Optional[GPSPing]:
        return self.ping_history[-1] if self.ping_history else None

    @property
    def last_known_position(self) -> Optional[Tuple[float, float]]:
        p = self.last_ping
        return (p.latitude, p.longitude) if p else None


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return the great-circle distance in metres between two GPS coordinates."""
    import math
    R = 6_371_000.0  # Earth radius in metres
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


class GPSMonitor:
    """
    Watches GPS pings for active delivery routes.

    For each route, `check_staleness()` examines whether the vehicle has
    moved within the last GPS_STALE_SECONDS window.  If not, a
    "possible delay" alert is sent to the buyer — once per stall episode.
    """

    def __init__(self, notify: NotifyFn = _default_notify,
                 stale_seconds: float = GPS_STALE_SECONDS,
                 movement_threshold_m: float = GPS_MOVEMENT_THRESHOLD_M) -> None:
        self._notify = notify
        self.stale_seconds = stale_seconds
        self.movement_threshold_m = movement_threshold_m
        self._routes: dict[str, DeliveryRoute] = {}

    # ------------------------------------------------------------------
    # Route management
    # ------------------------------------------------------------------

    def start_delivery(
        self,
        delivery_id: str,
        fisherman_id: str,
        buyer_id: str,
        buyer_contact: str,
        initial_lat: float,
        initial_lon: float,
    ) -> DeliveryRoute:
        route = DeliveryRoute(
            delivery_id=delivery_id,
            fisherman_id=fisherman_id,
            buyer_id=buyer_id,
            buyer_contact=buyer_contact,
        )
        route.add_ping(initial_lat, initial_lon)
        self._routes[delivery_id] = route
        return route

    def record_ping(
        self, delivery_id: str, lat: float, lon: float, ts: Optional[float] = None
    ) -> GPSPing:
        route = self._get_route(delivery_id)
        return route.add_ping(lat, lon, ts)

    def complete_delivery(self, delivery_id: str) -> DeliveryRoute:
        route = self._get_route(delivery_id)
        route.completed = True
        route.delay_alerted = False  # reset for any future trips
        return route

    # ------------------------------------------------------------------
    # Staleness check — call this on a regular timer (e.g. every minute)
    # ------------------------------------------------------------------

    def check_staleness(self, delivery_id: str, now: Optional[float] = None) -> bool:
        """
        Returns True if a delay alert was newly fired for this delivery.

        Logic:
          • Consider only pings at or before `now` (future-timestamped pings
            are ignored, e.g. an initial ping recorded with the system clock
            while tests use a synthetic timeline).
          • Gate: at least one such ping must be older than
            `now - stale_seconds` — otherwise not enough history to judge.
          • Collect all pings in the window [now - stale_seconds, now].
          • If the furthest-apart pair within that window exceeds
            `movement_threshold_m` — vehicle is moving, no alert.
          • If all pings are within `movement_threshold_m` — fire the alert
            once per stall episode; reset when movement resumes.
        """
        route = self._get_route(delivery_id)
        if route.completed:
            return False

        if now is None:
            now = time.time()

        pings = route.ping_history
        if not pings:
            return False

        window_start = now - self.stale_seconds

        # Gate: we need at least one non-future ping old enough to anchor the window.
        has_old_ping = any(
            p.timestamp <= window_start for p in pings if p.timestamp <= now
        )
        if not has_old_ping:
            return False

        # Collect pings strictly within the staleness window (non-future only).
        window_pings = [p for p in pings if window_start <= p.timestamp <= now]
        if not window_pings:
            return False

        # Compare furthest-apart pings in the window for max displacement.
        max_displacement = 0.0
        for i in range(len(window_pings)):
            for j in range(i + 1, len(window_pings)):
                d = _haversine_m(
                    window_pings[i].latitude, window_pings[i].longitude,
                    window_pings[j].latitude, window_pings[j].longitude,
                )
                if d > max_displacement:
                    max_displacement = d

        vehicle_is_stalled = max_displacement < self.movement_threshold_m

        if vehicle_is_stalled and not route.delay_alerted:
            route.delay_alerted = True
            last = route.last_ping
            stall_minutes = int(self.stale_seconds / 60)
            self._notify(
                route.buyer_contact,
                f"[POSSIBLE DELAY] Delivery {delivery_id} from fisherman "
                f"{route.fisherman_id} has not moved in the last "
                f"{stall_minutes} minutes "
                f"(last GPS: {last.latitude:.5f}, {last.longitude:.5f}).  "
                f"There may be traffic or an incident on the route.  "
                f"Please allow extra time or contact the driver directly."
            )
            return True

        # Vehicle moved again — reset so a future stall can fire a new alert.
        if not vehicle_is_stalled and route.delay_alerted:
            route.delay_alerted = False

        return False

    def check_all_routes(self, now: Optional[float] = None) -> List[str]:
        """Run staleness check across all active deliveries. Returns IDs that fired."""
        fired = []
        for delivery_id, route in self._routes.items():
            if not route.completed:
                if self.check_staleness(delivery_id, now=now):
                    fired.append(delivery_id)
        return fired

    def get_route(self, delivery_id: str) -> Optional[DeliveryRoute]:
        return self._routes.get(delivery_id)

    def _get_route(self, delivery_id: str) -> DeliveryRoute:
        route = self._routes.get(delivery_id)
        if route is None:
            raise KeyError(f"No delivery route registered for id '{delivery_id}'.")
        return route
