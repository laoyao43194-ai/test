"""
DFO (Fisheries and Oceans Canada) - Nova Scotia Lobster Price Trend Analysis
Data Source: https://open.canada.ca/data/en/dataset/6e16f703-9c57-46c9-9194-6573398c17e6
CSV: 1990-2024 Commercial Seafisheries Landings EN
"""

import pandas as pd
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker
import numpy as np

# ── Load and filter data ────────────────────────────────────────────────────
df = pd.read_csv("dfo_landings_1990_2024.csv")

# Normalise column names
df.columns = [c.strip() for c in df.columns]

# Cast Year to int
df["Year"] = pd.to_numeric(df["Year"], errors="coerce")

# Remove thousands-separator commas from numeric columns then cast
for col in ["Quantity (kgs)", "Value (CAD)"]:
    df[col] = (
        df[col]
        .astype(str)
        .str.replace(",", "", regex=False)
        .replace("x", pd.NA)
        .astype(float)
    )

# Filter: Nova Scotia lobster, 2020-2024
ns_lobster = df[
    (df["Province"] == "Nova Scotia") &
    (df["Species"] == "Lobster") &
    (df["Year"].between(2020, 2024))
].copy()

# Derived columns
ns_lobster["Price (CAD/kg)"] = ns_lobster["Value (CAD)"] / ns_lobster["Quantity (kgs)"]
ns_lobster["Price (CAD/lb)"] = ns_lobster["Price (CAD/kg)"] / 2.20462
ns_lobster["Quantity (MT)"]  = ns_lobster["Quantity (kgs)"] / 1_000
ns_lobster["Value (M CAD)"]  = ns_lobster["Value (CAD)"] / 1_000_000

ns_lobster = ns_lobster.sort_values("Year").reset_index(drop=True)

print("Nova Scotia Lobster Landings — 2020 to 2024")
print("=" * 58)
print(ns_lobster[["Year", "Quantity (MT)", "Value (M CAD)", "Price (CAD/kg)", "Price (CAD/lb)"]].to_string(index=False))

# ── Plot ────────────────────────────────────────────────────────────────────
fig, axes = plt.subplots(1, 3, figsize=(16, 6))
fig.patch.set_facecolor("#0d1b2a")

YEARS = ns_lobster["Year"].astype(int).tolist()
BAR_COLOR = "#1e90ff"
LINE_COLOR = "#ffd700"
ACCENT     = "#ff6b35"
TEXT_COLOR = "#e8eaf0"

plt.rcParams["font.family"] = "DejaVu Sans"

def style_ax(ax, title):
    ax.set_facecolor("#12243a")
    ax.set_title(title, color=TEXT_COLOR, fontsize=12, fontweight="bold", pad=10)
    ax.tick_params(colors=TEXT_COLOR, labelsize=9)
    ax.spines[:].set_color("#2a3f5f")
    ax.xaxis.label.set_color(TEXT_COLOR)
    ax.yaxis.label.set_color(TEXT_COLOR)
    ax.set_xticks(YEARS)
    ax.set_xticklabels(YEARS, rotation=0)
    ax.grid(axis="y", color="#2a3f5f", linewidth=0.6, linestyle="--")

# ── Panel 1: Average price per kg ──────────────────────────────────────────
ax1 = axes[0]
bars = ax1.bar(YEARS, ns_lobster["Price (CAD/kg)"], color=BAR_COLOR, width=0.5, zorder=3)
ax1.plot(YEARS, ns_lobster["Price (CAD/kg)"], color=LINE_COLOR, marker="o", linewidth=2, zorder=4)
for bar, val in zip(bars, ns_lobster["Price (CAD/kg)"]):
    ax1.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.3,
             f"${val:.2f}", ha="center", va="bottom", color=TEXT_COLOR, fontsize=8.5, fontweight="bold")
ax1.yaxis.set_major_formatter(mticker.FormatStrFormatter("$%.0f"))
ax1.set_ylabel("CAD per kg", color=TEXT_COLOR, fontsize=9)
style_ax(ax1, "Average Landed Price (CAD/kg)")

# ── Panel 2: Average price per lb ─────────────────────────────────────────
ax2 = axes[1]
bars2 = ax2.bar(YEARS, ns_lobster["Price (CAD/lb)"], color="#20c997", width=0.5, zorder=3)
ax2.plot(YEARS, ns_lobster["Price (CAD/lb)"], color=LINE_COLOR, marker="o", linewidth=2, zorder=4)
for bar, val in zip(bars2, ns_lobster["Price (CAD/lb)"]):
    ax2.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.1,
             f"${val:.2f}", ha="center", va="bottom", color=TEXT_COLOR, fontsize=8.5, fontweight="bold")
ax2.yaxis.set_major_formatter(mticker.FormatStrFormatter("$%.1f"))
ax2.set_ylabel("CAD per lb", color=TEXT_COLOR, fontsize=9)
style_ax(ax2, "Average Landed Price (CAD/lb)")

# ── Panel 3: Total landed value & quantity ─────────────────────────────────
ax3 = axes[2]
ax3_twin = ax3.twinx()
bars3 = ax3.bar(YEARS, ns_lobster["Value (M CAD)"], color=ACCENT, width=0.5, alpha=0.85, zorder=3, label="Landed Value (M CAD)")
ax3_twin.plot(YEARS, ns_lobster["Quantity (MT)"], color=LINE_COLOR, marker="s",
              linewidth=2, zorder=4, label="Quantity (MT)")
for bar, val in zip(bars3, ns_lobster["Value (M CAD)"]):
    ax3.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 5,
             f"${val:.0f}M", ha="center", va="bottom", color=TEXT_COLOR, fontsize=8, fontweight="bold")
for x, y in zip(YEARS, ns_lobster["Quantity (MT)"]):
    ax3_twin.text(x, y + 250, f"{y:,.0f}", ha="center", va="bottom", color=LINE_COLOR, fontsize=7.5)
ax3.set_ylabel("Value (Millions CAD)", color=ACCENT, fontsize=9)
ax3_twin.set_ylabel("Quantity (Metric Tonnes)", color=LINE_COLOR, fontsize=9)
ax3_twin.tick_params(colors=LINE_COLOR, labelsize=9)
ax3_twin.spines[:].set_color("#2a3f5f")
ax3_twin.yaxis.label.set_color(LINE_COLOR)
# Combine legends
lines1, labels1 = ax3.get_legend_handles_labels()
lines2, labels2 = ax3_twin.get_legend_handles_labels()
ax3.legend(lines1 + lines2, labels1 + labels2, loc="upper left",
           fontsize=8, facecolor="#12243a", edgecolor="#2a3f5f", labelcolor=TEXT_COLOR)
style_ax(ax3, "Landed Value & Quantity")
ax3_twin.set_xticks(YEARS)
ax3_twin.set_xticklabels(YEARS, rotation=0)

# ── Main title & footnote ──────────────────────────────────────────────────
fig.suptitle(
    "Nova Scotia Lobster Landings — Price Trends 2020–2024",
    color=TEXT_COLOR, fontsize=15, fontweight="bold", y=1.01
)
fig.text(
    0.5, -0.02,
    "Source: Fisheries and Oceans Canada (DFO) — Commercial Seafisheries Landings 1990–2024\n"
    "open.canada.ca/data/en/dataset/6e16f703-9c57-46c9-9194-6573398c17e6  |  "
    "Prices are average landed prices paid to fishers. Data may be preliminary.",
    ha="center", color="#8899aa", fontsize=8, style="italic"
)

plt.tight_layout()
plt.savefig("nova_scotia_lobster_price_trends_2020_2024.png",
            dpi=180, bbox_inches="tight", facecolor=fig.get_facecolor())
print("\nChart saved: nova_scotia_lobster_price_trends_2020_2024.png")
