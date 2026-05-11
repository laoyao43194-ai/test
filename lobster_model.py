#!/usr/bin/env python3
"""
Lobster Landings - Market Confidence Index Model
================================================
Reads lobster_landings.csv, trains a logistic regression model to predict
the probability of a May price spike, and outputs model_output.json for
the dashboard. Can also be run standalone to print a report.
"""

import csv
import json
import math
import statistics
from pathlib import Path

CSV_PATH = Path(__file__).parent / "lobster_landings.csv"
OUTPUT_PATH = Path(__file__).parent / "model_output.json"


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def load_csv(path: Path) -> list[dict]:
    rows = []
    with open(path, newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            rows.append({
                "year": int(row["year"]),
                "month": row["month"],
                "month_num": int(row["month_num"]),
                "volume_lbs": float(row["volume_lbs"]),
                "price_per_lb": float(row["price_per_lb"]),
                "total_value": float(row["total_value"]),
                "price_spike": int(row["price_spike"]),
            })
    return rows


# ---------------------------------------------------------------------------
# Feature engineering
# ---------------------------------------------------------------------------

def build_features(rows: list[dict]) -> tuple[list[dict], list[dict]]:
    """
    For each May row, build a feature vector using prior-year signals.
    Features:
      - apr_price_z:      April price z-score vs historical April mean
      - q1_vol_z:         Jan-Mar total volume z-score
      - prev_may_spike:   was last May a spike? (momentum)
      - price_yoy_change: May price YoY % change (lagged: prev year)
      - year_scaled:      year scaled 0-1 (long-term trend proxy)
    """
    by_year: dict[int, dict] = {}
    for r in rows:
        y = r["year"]
        if y not in by_year:
            by_year[y] = {}
        by_year[y][r["month"]] = r

    years = sorted(by_year.keys())

    # Compute historical means/stds for z-score normalisation
    apr_prices = [by_year[y]["Apr"]["price_per_lb"] for y in years if "Apr" in by_year[y]]
    apr_mean = statistics.mean(apr_prices)
    apr_std = statistics.stdev(apr_prices)

    q1_vols = []
    for y in years:
        q1 = sum(by_year[y].get(m, {}).get("volume_lbs", 0) for m in ["Jan", "Feb", "Mar"])
        q1_vols.append(q1)
    q1_mean = statistics.mean(q1_vols)
    q1_std = statistics.stdev(q1_vols)

    feature_rows = []
    target_rows = []

    for i, y in enumerate(years):
        if "May" not in by_year[y]:
            continue
        may_row = by_year[y]["May"]

        apr_price = by_year[y].get("Apr", {}).get("price_per_lb", apr_mean)
        apr_z = (apr_price - apr_mean) / apr_std if apr_std else 0.0

        q1_vol = sum(by_year[y].get(m, {}).get("volume_lbs", 0) for m in ["Jan", "Feb", "Mar"])
        q1_z = (q1_vol - q1_mean) / q1_std if q1_std else 0.0

        prev_spike = 0
        if i > 0:
            prev_y = years[i - 1]
            prev_spike = by_year[prev_y].get("May", {}).get("price_spike", 0)

        price_yoy = 0.0
        if i > 0:
            prev_y = years[i - 1]
            prev_price = by_year[prev_y].get("May", {}).get("price_per_lb", None)
            if prev_price and prev_price > 0:
                price_yoy = (may_row["price_per_lb"] - prev_price) / prev_price

        year_scaled = (y - years[0]) / max(years[-1] - years[0], 1)

        feature_rows.append({
            "year": y,
            "apr_price_z": round(apr_z, 4),
            "q1_vol_z": round(q1_z, 4),
            "prev_may_spike": prev_spike,
            "price_yoy_change": round(price_yoy, 4),
            "year_scaled": round(year_scaled, 4),
            # Raw data for display
            "price_per_lb": may_row["price_per_lb"],
            "volume_lbs": may_row["volume_lbs"],
        })
        target_rows.append(may_row["price_spike"])

    return feature_rows, target_rows


# ---------------------------------------------------------------------------
# Simple logistic regression (no external deps)
# ---------------------------------------------------------------------------

def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-max(-500, min(500, x))))


def logistic_regression_train(
    X: list[list[float]],
    y: list[int],
    lr: float = 0.05,
    epochs: int = 2000,
    reg: float = 0.01,
) -> list[float]:
    n = len(X)
    k = len(X[0])
    weights = [0.0] * (k + 1)  # last element = bias

    for _ in range(epochs):
        grads = [0.0] * (k + 1)
        for i in range(n):
            pred = sigmoid(sum(weights[j] * X[i][j] for j in range(k)) + weights[k])
            err = pred - y[i]
            for j in range(k):
                grads[j] += err * X[i][j]
            grads[k] += err
        for j in range(k + 1):
            reg_term = reg * weights[j] if j < k else 0.0
            weights[j] -= lr * (grads[j] / n + reg_term)

    return weights


def predict_proba(weights: list[float], features: list[float]) -> float:
    k = len(features)
    z = sum(weights[j] * features[j] for j in range(k)) + weights[k]
    return sigmoid(z)


# ---------------------------------------------------------------------------
# Model evaluation helpers
# ---------------------------------------------------------------------------

def cross_val_accuracy(
    X: list[list[float]], y: list[int], folds: int = 5
) -> tuple[float, float]:
    n = len(X)
    fold_size = n // folds
    accs = []
    for fold in range(folds):
        val_start = fold * fold_size
        val_end = val_start + fold_size if fold < folds - 1 else n
        X_val = X[val_start:val_end]
        y_val = y[val_start:val_end]
        X_train = X[:val_start] + X[val_end:]
        y_train = y[:val_start] + y[val_end:]
        if not X_train:
            continue
        w = logistic_regression_train(X_train, y_train)
        preds = [1 if predict_proba(w, x) >= 0.5 else 0 for x in X_val]
        acc = sum(p == t for p, t in zip(preds, y_val)) / len(y_val)
        accs.append(acc)
    return statistics.mean(accs), statistics.stdev(accs) if len(accs) > 1 else 0.0


# ---------------------------------------------------------------------------
# Main: build model output JSON
# ---------------------------------------------------------------------------

def build_model_output() -> dict:
    rows = load_csv(CSV_PATH)
    features, targets = build_features(rows)

    feature_names = ["apr_price_z", "q1_vol_z", "prev_may_spike", "price_yoy_change", "year_scaled"]
    X = [[f[fn] for fn in feature_names] for f in features]
    y = targets

    # Train on all data for final model
    weights = logistic_regression_train(X, y, lr=0.05, epochs=3000, reg=0.01)

    # CV accuracy
    cv_acc, cv_std = cross_val_accuracy(X, y)

    # Per-year predictions
    yearly = []
    for feat, target in zip(features, y):
        x = [feat[fn] for fn in feature_names]
        prob = predict_proba(weights, x)
        yearly.append({
            "year": feat["year"],
            "spike_probability": round(prob, 4),
            "actual_spike": target,
            "price_per_lb": round(feat["price_per_lb"], 2),
            "volume_lbs": round(feat["volume_lbs"], 0),
            "apr_price_z": feat["apr_price_z"],
            "q1_vol_z": feat["q1_vol_z"],
        })

    # All monthly data for time-series charts
    monthly_all = []
    for r in rows:
        monthly_all.append({
            "year": r["year"],
            "month": r["month"],
            "month_num": r["month_num"],
            "price_per_lb": round(r["price_per_lb"], 2),
            "volume_lbs": round(r["volume_lbs"], 0),
            "price_spike": r["price_spike"],
        })

    # May-specific summary stats
    may_rows = [r for r in rows if r["month"] == "May"]
    may_prices = [r["price_per_lb"] for r in may_rows]
    spike_count = sum(r["price_spike"] for r in may_rows)
    spike_rate = spike_count / len(may_rows)

    # Compute "current" confidence for 2025 forecast
    # Use 2024 April price signal + 2024 Q1 volume signal
    by_year: dict[int, dict] = {}
    for r in rows:
        if r["year"] not in by_year:
            by_year[r["year"]] = {}
        by_year[r["year"]][r["month"]] = r

    apr_prices_hist = [by_year[y]["Apr"]["price_per_lb"] for y in sorted(by_year) if "Apr" in by_year[y]]
    apr_mean = statistics.mean(apr_prices_hist)
    apr_std = statistics.stdev(apr_prices_hist)

    q1_vols_hist = []
    for y in sorted(by_year):
        q1 = sum(by_year[y].get(m, {}).get("volume_lbs", 0) for m in ["Jan", "Feb", "Mar"])
        q1_vols_hist.append(q1)
    q1_mean = statistics.mean(q1_vols_hist)
    q1_std = statistics.stdev(q1_vols_hist)

    # 2024 signals (last full year)
    apr24 = by_year[2024]["Apr"]["price_per_lb"] if 2024 in by_year and "Apr" in by_year[2024] else apr_mean
    q1_24 = sum(by_year[2024].get(m, {}).get("volume_lbs", 0) for m in ["Jan", "Feb", "Mar"]) if 2024 in by_year else q1_mean
    prev_spike_24 = by_year[2024].get("May", {}).get("price_spike", 0) if 2024 in by_year else 0

    forecast_features = [
        (apr24 - apr_mean) / apr_std if apr_std else 0.0,
        (q1_24 - q1_mean) / q1_std if q1_std else 0.0,
        prev_spike_24,
        0.05,  # modest YoY growth assumption
        1.0,   # latest year
    ]
    forecast_prob = predict_proba(weights, forecast_features)

    # Feature importance (magnitude of weights as proxy)
    importance = {fn: round(abs(weights[i]), 4) for i, fn in enumerate(feature_names)}
    total_imp = sum(importance.values()) or 1
    importance_pct = {k: round(v / total_imp * 100, 1) for k, v in importance.items()}

    # Price percentile thresholds for "spike" definition
    threshold_20pct = sorted(may_prices)[int(len(may_prices) * 0.80)]

    return {
        "meta": {
            "data_years": f"{min(r['year'] for r in rows)}-{max(r['year'] for r in rows)}",
            "total_records": len(rows),
            "model": "Logistic Regression",
            "cv_accuracy": round(cv_acc, 4),
            "cv_std": round(cv_std, 4),
            "feature_names": feature_names,
        },
        "market_confidence_index": {
            "forecast_year": 2025,
            "spike_probability": round(forecast_prob, 4),
            "confidence_score": round(forecast_prob * 100, 1),
            "historical_spike_rate": round(spike_rate, 4),
            "historical_spike_pct": round(spike_rate * 100, 1),
            "spike_threshold_price": round(threshold_20pct, 2),
            "interpretation": _interpret(forecast_prob, spike_rate),
        },
        "feature_importance": importance_pct,
        "yearly_may_data": yearly,
        "monthly_all": monthly_all,
        "summary_stats": {
            "may_avg_price": round(statistics.mean(may_prices), 2),
            "may_min_price": round(min(may_prices), 2),
            "may_max_price": round(max(may_prices), 2),
            "may_price_stdev": round(statistics.stdev(may_prices), 2),
            "spike_years": spike_count,
            "total_may_years": len(may_rows),
        },
    }


def _interpret(prob: float, base_rate: float) -> str:
    lift = prob / base_rate if base_rate > 0 else 1
    if prob >= 0.75:
        return "HIGH RISK — Model signals strong likelihood of a May price spike. Secure supply contracts early."
    elif prob >= 0.50:
        return "ELEVATED — Above-average spike probability. Monitor weekly price indicators closely."
    elif prob >= 0.30:
        return f"MODERATE — Spike probability near historical base rate ({base_rate*100:.0f}%). Standard vigilance advised."
    else:
        return "LOW — Model signals below-average spike risk. Favourable buying conditions expected."


if __name__ == "__main__":
    output = build_model_output()
    with open(OUTPUT_PATH, "w") as f:
        json.dump(output, f, indent=2)
    mci = output["market_confidence_index"]
    meta = output["meta"]
    print("=" * 60)
    print("  LOBSTER MARKET CONFIDENCE INDEX — May 2025 Forecast")
    print("=" * 60)
    print(f"  Spike Probability : {mci['spike_probability']*100:.1f}%")
    print(f"  Confidence Score  : {mci['confidence_score']}/100")
    print(f"  Historical Rate   : {mci['historical_spike_pct']}%")
    print(f"  Model CV Accuracy : {meta['cv_accuracy']*100:.1f}% ± {meta['cv_std']*100:.1f}%")
    print(f"  Interpretation    : {mci['interpretation']}")
    print("=" * 60)
    print(f"  Output saved to {OUTPUT_PATH}")
