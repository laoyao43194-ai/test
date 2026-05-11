"""
Nova Scotia Fishery Profit Margin Calculator
=============================================
Mock price dataset based on Nova Scotia early spring 2026 market trends,
combined with a profit margin calculator for fishing operations.

Key data sources / anchors:
  - Lobster (LFA 33/34): opened ~$16/lb on Apr 9 2026, dropped to $12 by Apr 13,
    bottomed near $9.00–$9.25 by late April as more LFAs opened.
  - Snow crab: ~$6.00/lb through Apr 18, then $5.75/lb with weekly Urner Barry
    adjustments.
  - Haddock (retail/dock spread): CAD $3.61–$6.02/lb retail; dock prices
    estimated at ~40–50 % of retail in line with historical spreads.
  - Halibut: estimated from Atlantic groundfish dock-price norms (~$4–$6/lb).
  - Mackerel / herring: bait / low-value species, ~$0.30–$0.60/lb dock.
  - Fuel cost: $1.80/L (as specified — sits between NS pump prices of
    $1.79 in Dec 2025 and $2.23 in Mar 2026).
"""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Dict, List, Optional


# ---------------------------------------------------------------------------
# Mock price dataset
# ---------------------------------------------------------------------------

@dataclass
class DailyPriceRecord:
    """Dock/wharf price (CAD per pound) for one species on one date."""
    date: date
    species: str
    price_per_lb_cad: float          # wharf / dock price
    notes: str = ""


def generate_ns_spring_2026_prices() -> List[DailyPriceRecord]:
    """
    Return a mock daily price dataset covering April 1 – May 4, 2026 for
    five key Nova Scotia species, reflecting observed early-spring 2026 trends.

    Price trajectories:
      Lobster   – starts high (~$15.50), falls steadily as more LFAs open
      Snow Crab – $6.00 flat until Apr 18, drops to $5.75, then weekly drift
      Haddock   – moderate; supply crunch pushes price up slightly after Apr 1
                  quota cut (-57 %)
      Halibut   – relatively stable; modest seasonal lift in spring
      Mackerel  – bait-season low, gradual late-spring recovery
    """
    records: List[DailyPriceRecord] = []

    start = date(2026, 4, 1)
    end   = date(2026, 5, 4)
    day_count = (end - start).days + 1

    for i in range(day_count):
        d = start + timedelta(days=i)
        t = i / (day_count - 1)   # 0.0 → 1.0 across the season

        # -- Lobster --------------------------------------------------------
        # Apr 1: ~$15.50  |  Apr 9 opening: ~$16.00  |  Apr 13: ~$12.00
        # Late Apr: ~$9.00–$9.25  |  Early May: ~$8.75
        if d < date(2026, 4, 9):
            lobster_price = 15.50 + (d - start).days * 0.083   # slight pre-season lift
        elif d <= date(2026, 4, 13):
            # sharp opening-week drop from $16 to $12 over 4 days
            frac = (d - date(2026, 4, 9)).days / 4
            lobster_price = 16.00 - frac * 4.00
        else:
            # continued decay from $12 toward $8.75 over the remaining ~3 weeks
            frac = min((d - date(2026, 4, 13)).days / 21, 1.0)
            lobster_price = 12.00 - frac * 3.25
        lobster_price = round(lobster_price, 2)

        lobster_notes = ""
        if d == date(2026, 4, 9):
            lobster_notes = "LFA 33/34 spring season opens; tight inventory, strong demand"
        elif d == date(2026, 4, 13):
            lobster_notes = "Shore price drops to ~$12 as landings increase"
        elif d >= date(2026, 4, 28):
            lobster_notes = "Broad LFA opening; supply surge drives price near floor"

        records.append(DailyPriceRecord(d, "Lobster", lobster_price, lobster_notes))

        # -- Snow Crab ------------------------------------------------------
        # $6.00 through Apr 18 per FFAW/ASP agreement; $5.75 from Apr 19,
        # then mild weekly drift reflecting Urner Barry softening.
        if d <= date(2026, 4, 18):
            crab_price = 6.00
            crab_notes = "FFAW/ASP agreed rate Phase 1"
        elif d <= date(2026, 4, 25):
            crab_price = 5.75
            crab_notes = "Phase 2 rate from Apr 19"
        else:
            # slight further softening: ~0.05/lb per week
            weeks_past = (d - date(2026, 4, 25)).days / 7
            crab_price = round(5.75 - weeks_past * 0.05, 2)
            crab_notes = "Weekly Urner Barry adjustment applied"
        records.append(DailyPriceRecord(d, "Snow Crab", crab_price, crab_notes))

        # -- Haddock --------------------------------------------------------
        # Quota cut 57 % effective Apr 1 → scarcity bump; dock price
        # estimated at ~45 % of CAD retail.  Retail ranged $3.61–$6.02/lb.
        # Dock: base ~$1.90, rising to ~$2.40 by late April as scarcity bites.
        haddock_price = round(1.90 + t * 0.50, 2)
        haddock_notes = "Quota -57% from Apr 1 supports dock price" if d < date(2026, 4, 15) else ""
        records.append(DailyPriceRecord(d, "Haddock", haddock_price, haddock_notes))

        # -- Halibut --------------------------------------------------------
        # Atlantic halibut dock: ~$4.50–$5.80/lb; spring season lift.
        halibut_price = round(4.50 + t * 1.30, 2)
        halibut_notes = "Spring migration improves catch rates" if d >= date(2026, 4, 15) else ""
        records.append(DailyPriceRecord(d, "Halibut", halibut_price, halibut_notes))

        # -- Mackerel -------------------------------------------------------
        # Early spring: still low bait-season pricing.  Modest recovery
        # as recreational / export demand picks up in May.
        mackerel_price = round(0.32 + t * 0.24, 2)
        records.append(DailyPriceRecord(d, "Mackerel", mackerel_price, ""))

    return records


def prices_by_species(
    records: List[DailyPriceRecord],
) -> Dict[str, List[DailyPriceRecord]]:
    """Group a list of DailyPriceRecord objects by species name."""
    result: Dict[str, List[DailyPriceRecord]] = {}
    for r in records:
        result.setdefault(r.species, []).append(r)
    return result


def price_on_date(
    records: List[DailyPriceRecord],
    species: str,
    target_date: date,
) -> Optional[float]:
    """Look up the dock price for a given species on a specific date."""
    for r in records:
        if r.species == species and r.date == target_date:
            return r.price_per_lb_cad
    return None


def dataset_to_csv(records: List[DailyPriceRecord]) -> str:
    """Serialize the dataset to a CSV string."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["date", "species", "price_per_lb_cad", "notes"])
    for r in records:
        writer.writerow([r.date.isoformat(), r.species, r.price_per_lb_cad, r.notes])
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Fishing operation model
# ---------------------------------------------------------------------------

# Typical NS inshore / mid-shore vessel parameters (illustrative defaults)
VESSEL_DEFAULTS = {
    "inshore_lobster":  {"fuel_litres_per_hour": 18,  "crew": 2, "trip_hours": 10, "daily_trips": 1},
    "midshore_crab":    {"fuel_litres_per_hour": 35,  "crew": 4, "trip_hours": 16, "daily_trips": 1},
    "dragger_groundfish": {"fuel_litres_per_hour": 60, "crew": 5, "trip_hours": 20, "daily_trips": 1},
}

CREW_DAILY_WAGE_CAD = 280.0   # approximate average for Atlantic inshore crew
BAIT_COST_PER_TRIP_CAD = 120.0
MISC_FIXED_COST_PER_TRIP_CAD = 75.0   # ice, supplies, dockage


@dataclass
class TripResult:
    """Detailed financial breakdown for a single fishing trip."""
    date: date
    species: str
    vessel_type: str

    # catch
    catch_lbs: float
    price_per_lb_cad: float
    gross_revenue_cad: float

    # costs
    fuel_cost_cad: float
    crew_cost_cad: float
    bait_cost_cad: float
    misc_fixed_cost_cad: float
    total_cost_cad: float

    # margins
    net_profit_cad: float
    profit_margin_pct: float          # net profit / gross revenue × 100
    break_even_price_per_lb: float    # total cost / catch_lbs

    notes: str = ""


def calculate_trip_profit(
    trip_date: date,
    species: str,
    catch_lbs: float,
    price_records: List[DailyPriceRecord],
    vessel_type: str = "inshore_lobster",
    fuel_cost_per_litre: float = 1.80,
    crew_override: Optional[int] = None,
    trip_hours_override: Optional[float] = None,
    bait_cost_override: Optional[float] = None,
    misc_fixed_override: Optional[float] = None,
) -> TripResult:
    """
    Calculate the profit margin for a single fishing trip.

    Parameters
    ----------
    trip_date : date
        Calendar date of the trip (used to look up the dock price).
    species : str
        Species landed (e.g. "Lobster", "Snow Crab", "Haddock").
    catch_lbs : float
        Total landed weight in pounds.
    price_records : list[DailyPriceRecord]
        The mock price dataset returned by ``generate_ns_spring_2026_prices()``.
    vessel_type : str
        One of ``"inshore_lobster"``, ``"midshore_crab"``,
        ``"dragger_groundfish"`` (sets default fuel/crew parameters).
    fuel_cost_per_litre : float
        Fuel price in CAD per litre.  Defaults to $1.80/L as specified.
    crew_override : int, optional
        Override the default crew size for ``vessel_type``.
    trip_hours_override : float, optional
        Override the default trip duration in hours.
    bait_cost_override : float, optional
        Override the default bait cost per trip (CAD).
    misc_fixed_override : float, optional
        Override the default miscellaneous fixed cost per trip (CAD).

    Returns
    -------
    TripResult
        Full financial breakdown including profit margin and break-even price.

    Raises
    ------
    ValueError
        If no price record exists for the requested species / date combination.
    """
    # --- look up dock price ------------------------------------------------
    dock_price = price_on_date(price_records, species, trip_date)
    if dock_price is None:
        raise ValueError(
            f"No price record found for species='{species}' on {trip_date}. "
            f"Available date range: April 1 – May 4, 2026."
        )

    # --- vessel parameters -------------------------------------------------
    params = VESSEL_DEFAULTS.get(vessel_type)
    if params is None:
        raise ValueError(
            f"Unknown vessel_type '{vessel_type}'. "
            f"Choose from: {list(VESSEL_DEFAULTS.keys())}"
        )

    crew       = crew_override       if crew_override       is not None else params["crew"]
    hours      = trip_hours_override if trip_hours_override is not None else params["trip_hours"]
    bait_cost  = bait_cost_override  if bait_cost_override  is not None else BAIT_COST_PER_TRIP_CAD
    misc_cost  = misc_fixed_override if misc_fixed_override is not None else MISC_FIXED_COST_PER_TRIP_CAD

    # --- revenue -----------------------------------------------------------
    gross_revenue = round(catch_lbs * dock_price, 2)

    # --- costs -------------------------------------------------------------
    fuel_litres   = params["fuel_litres_per_hour"] * hours
    fuel_cost     = round(fuel_litres * fuel_cost_per_litre, 2)
    crew_cost     = round(crew * CREW_DAILY_WAGE_CAD, 2)
    total_cost    = round(fuel_cost + crew_cost + bait_cost + misc_cost, 2)

    # --- margins -----------------------------------------------------------
    net_profit    = round(gross_revenue - total_cost, 2)
    margin_pct    = round((net_profit / gross_revenue) * 100, 2) if gross_revenue > 0 else 0.0
    break_even    = round(total_cost / catch_lbs, 4) if catch_lbs > 0 else float("inf")

    return TripResult(
        date=trip_date,
        species=species,
        vessel_type=vessel_type,
        catch_lbs=catch_lbs,
        price_per_lb_cad=dock_price,
        gross_revenue_cad=gross_revenue,
        fuel_cost_cad=fuel_cost,
        crew_cost_cad=crew_cost,
        bait_cost_cad=bait_cost,
        misc_fixed_cost_cad=misc_cost,
        total_cost_cad=total_cost,
        net_profit_cad=net_profit,
        profit_margin_pct=margin_pct,
        break_even_price_per_lb=break_even,
    )


def calculate_season_profit(
    species: str,
    catch_lbs_per_trip: float,
    price_records: List[DailyPriceRecord],
    vessel_type: str = "inshore_lobster",
    fishing_days_per_week: int = 5,
    fuel_cost_per_litre: float = 1.80,
) -> List[TripResult]:
    """
    Simulate an entire season's worth of trips and return one TripResult per
    fishing day.

    Only dates that have a price record for the requested species are included.
    Fishing days are evenly spaced within each week (Mon–Fri by default via
    weekday filtering when ``fishing_days_per_week`` <= 5, otherwise every day).
    """
    by_species = prices_by_species(price_records)
    if species not in by_species:
        raise ValueError(f"Species '{species}' not found in price records.")

    eligible_records = by_species[species]

    results: List[TripResult] = []
    week_counter: Dict[int, int] = {}   # ISO week → trips taken

    for rec in eligible_records:
        iso_week = rec.date.isocalendar()[1]
        trips_this_week = week_counter.get(iso_week, 0)

        if trips_this_week >= fishing_days_per_week:
            continue
        # skip weekends when fishing_days_per_week <= 5
        if fishing_days_per_week <= 5 and rec.date.weekday() >= 5:
            continue

        result = calculate_trip_profit(
            trip_date=rec.date,
            species=species,
            catch_lbs=catch_lbs_per_trip,
            price_records=price_records,
            vessel_type=vessel_type,
            fuel_cost_per_litre=fuel_cost_per_litre,
        )
        results.append(result)
        week_counter[iso_week] = trips_this_week + 1

    return results


def season_summary(trips: List[TripResult]) -> Dict[str, float]:
    """Aggregate a list of TripResult objects into a season-level summary."""
    if not trips:
        return {}

    total_revenue  = sum(t.gross_revenue_cad for t in trips)
    total_cost     = sum(t.total_cost_cad    for t in trips)
    total_fuel     = sum(t.fuel_cost_cad     for t in trips)
    total_crew     = sum(t.crew_cost_cad     for t in trips)
    total_catch    = sum(t.catch_lbs         for t in trips)
    net            = total_revenue - total_cost
    avg_margin     = round((net / total_revenue * 100) if total_revenue else 0, 2)
    best           = max(trips, key=lambda t: t.profit_margin_pct)
    worst          = min(trips, key=lambda t: t.profit_margin_pct)

    return {
        "num_trips":            len(trips),
        "total_catch_lbs":      round(total_catch, 1),
        "total_revenue_cad":    round(total_revenue, 2),
        "total_fuel_cost_cad":  round(total_fuel, 2),
        "total_crew_cost_cad":  round(total_crew, 2),
        "total_cost_cad":       round(total_cost, 2),
        "net_profit_cad":       round(net, 2),
        "avg_profit_margin_pct": avg_margin,
        "best_margin_pct":      best.profit_margin_pct,
        "best_margin_date":     best.date.isoformat(),
        "worst_margin_pct":     worst.profit_margin_pct,
        "worst_margin_date":    worst.date.isoformat(),
    }


# ---------------------------------------------------------------------------
# Demonstration
# ---------------------------------------------------------------------------

def _print_trip(t: TripResult) -> None:
    print(f"  {t.date}  |  {t.species:<11}  |  "
          f"catch={t.catch_lbs:>6,.0f} lb  |  "
          f"dock=${t.price_per_lb_cad:.2f}/lb  |  "
          f"revenue=${t.gross_revenue_cad:>8,.2f}  |  "
          f"cost=${t.total_cost_cad:>7,.2f}  |  "
          f"net=${t.net_profit_cad:>8,.2f}  |  "
          f"margin={t.profit_margin_pct:>6.1f}%  |  "
          f"break-even=${t.break_even_price_per_lb:.2f}/lb")


if __name__ == "__main__":
    print("=" * 110)
    print("  Nova Scotia Early Spring 2026 — Fishery Profit Margin Calculator")
    print(f"  Fuel cost: $1.80/L  |  Crew wage: ${CREW_DAILY_WAGE_CAD:.0f}/person/day")
    print("=" * 110)

    dataset = generate_ns_spring_2026_prices()

    # -----------------------------------------------------------------------
    # 1. Single-trip examples
    # -----------------------------------------------------------------------
    print("\n[ Single-trip examples ]\n")
    examples = [
        # (date,          species,      lbs,   vessel_type)
        (date(2026, 4,  9), "Lobster",    800,  "inshore_lobster"),
        (date(2026, 4, 13), "Lobster",    800,  "inshore_lobster"),
        (date(2026, 4, 28), "Lobster",    800,  "inshore_lobster"),
        (date(2026, 4, 15), "Snow Crab", 2500,  "midshore_crab"),
        (date(2026, 4, 20), "Snow Crab", 2500,  "midshore_crab"),
        (date(2026, 4, 10), "Haddock",   1200,  "dragger_groundfish"),
        (date(2026, 4, 30), "Haddock",   1200,  "dragger_groundfish"),
        (date(2026, 4, 20), "Halibut",    400,  "inshore_lobster"),
    ]

    header = (f"  {'Date':<12} {'Species':<12} {'Catch':>8} {'Dock$':>8} "
              f"{'Revenue':>10} {'Cost':>9} {'Net':>10} {'Margin':>8} {'Break-even':>12}")
    print(header)
    print("  " + "-" * 100)

    for trip_date, species, lbs, vtype in examples:
        t = calculate_trip_profit(trip_date, species, lbs, dataset, vessel_type=vtype)
        _print_trip(t)

    # -----------------------------------------------------------------------
    # 2. Full lobster season simulation (Apr 1 – May 4, 5 days/week)
    # -----------------------------------------------------------------------
    print("\n\n[ Lobster season simulation — 800 lb/trip, inshore boat, 5 days/week ]\n")
    lobster_season = calculate_season_profit(
        species="Lobster",
        catch_lbs_per_trip=800,
        price_records=dataset,
        vessel_type="inshore_lobster",
        fishing_days_per_week=5,
        fuel_cost_per_litre=1.80,
    )
    print(header)
    print("  " + "-" * 100)
    for t in lobster_season:
        _print_trip(t)

    summary = season_summary(lobster_season)
    print(f"""
  Season summary
  ──────────────────────────────────────────────────
  Trips             : {summary['num_trips']}
  Total catch       : {summary['total_catch_lbs']:>10,.0f} lb
  Total revenue     : ${summary['total_revenue_cad']:>10,.2f} CAD
  Total fuel cost   : ${summary['total_fuel_cost_cad']:>10,.2f} CAD
  Total crew cost   : ${summary['total_crew_cost_cad']:>10,.2f} CAD
  Total cost        : ${summary['total_cost_cad']:>10,.2f} CAD
  Net profit        : ${summary['net_profit_cad']:>10,.2f} CAD
  Avg margin        : {summary['avg_profit_margin_pct']:>9.1f} %
  Best day          : {summary['best_margin_pct']:.1f}% on {summary['best_margin_date']}
  Worst day         : {summary['worst_margin_pct']:.1f}% on {summary['worst_margin_date']}
  ──────────────────────────────────────────────────
""")

    # -----------------------------------------------------------------------
    # 3. Snow crab season simulation
    # -----------------------------------------------------------------------
    print("[ Snow Crab season simulation — 2,500 lb/trip, midshore boat, 5 days/week ]\n")
    crab_season = calculate_season_profit(
        species="Snow Crab",
        catch_lbs_per_trip=2500,
        price_records=dataset,
        vessel_type="midshore_crab",
        fishing_days_per_week=5,
        fuel_cost_per_litre=1.80,
    )
    print(header)
    print("  " + "-" * 100)
    for t in crab_season:
        _print_trip(t)

    crab_summary = season_summary(crab_season)
    print(f"""
  Season summary
  ──────────────────────────────────────────────────
  Trips             : {crab_summary['num_trips']}
  Total catch       : {crab_summary['total_catch_lbs']:>10,.0f} lb
  Total revenue     : ${crab_summary['total_revenue_cad']:>10,.2f} CAD
  Total fuel cost   : ${crab_summary['total_fuel_cost_cad']:>10,.2f} CAD
  Total crew cost   : ${crab_summary['total_crew_cost_cad']:>10,.2f} CAD
  Total cost        : ${crab_summary['total_cost_cad']:>10,.2f} CAD
  Net profit        : ${crab_summary['net_profit_cad']:>10,.2f} CAD
  Avg margin        : {crab_summary['avg_profit_margin_pct']:>9.1f} %
  Best day          : {crab_summary['best_margin_pct']:.1f}% on {crab_summary['best_margin_date']}
  Worst day         : {crab_summary['worst_margin_pct']:.1f}% on {crab_summary['worst_margin_date']}
  ──────────────────────────────────────────────────
""")
