"""Test the depth rule on real Bangkok floods.

For each road, walk through its flood days in date order. Before each one, guess
"worst depth so far + margin" using only earlier floods, then check if the real
flood was deeper. Needs only the Python standard library.

Run: python3 scripts/backtest_depth.py
Writes: public/data/backtest.json
"""
import csv
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "data/raw/bangkok-street-flooding-episodes-2021-2026.csv"
OUT = ROOT / "public/data/backtest.json"
MARGINS = (0, 5, 10, 15)


def load_flood_days(path=SOURCE):
    """Return {road id: [(date, deepest cm that day), ...]} in date order."""
    deepest = defaultdict(dict)
    with open(path, encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            if not row["road_normalized_th"] or not row["depth_cm"]:
                continue
            road = f"{row['district_slug']}|{row['road_normalized_th']}"
            depth = float(row["depth_cm"])
            day = deepest[road]
            day[row["date"]] = max(day.get(row["date"], 0), depth)
    return {road: sorted(days.items()) for road, days in deepest.items()}


def backtest(roads):
    groups = {"3_or_more": [], "1_or_2": []}
    no_record = 0
    for days in roads.values():
        worst = 0.0
        for i, (_, depth) in enumerate(days):
            if i == 0:
                no_record += 1
            else:
                groups["3_or_more" if i >= 3 else "1_or_2"].append(depth - worst)
            worst = max(worst, depth)
    result = {
        "roads": len(roads),
        "flood_days": sum(len(d) for d in roads.values()),
        "first_ever_flood_on_record": no_record,
    }
    for name, gaps in groups.items():
        result[name] = {
            "cases": len(gaps),
            "deeper_than_guess": {str(m): sum(g > m for g in gaps) for m in MARGINS},
        }
    return result


if __name__ == "__main__":
    result = backtest(load_flood_days())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))
