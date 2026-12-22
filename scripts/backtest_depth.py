"""Test the depth rule on real Bangkok floods.

For each road, walk through its flood days in date order. Before each one, guess
"worst depth so far + margin" using only floods from earlier days, then check if
the real flood was deeper. With fewer than 5 flood days so far, the worst depth
also counts the same road in every other district.
Needs only the Python standard library.

Run: python3 scripts/backtest_depth.py
Writes: public/data/backtest.json
"""
import csv
import json
from collections import defaultdict
from pathlib import Path

from road_names import fix_road

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "data/raw/bangkok-street-flooding-episodes-2021-2026.csv"
OUT = ROOT / "public/data/backtest.json"
MARGINS = (0, 5, 10, 15)
FEW_FLOOD_DAYS = 5  # with fewer than this, look at the same road in other districts too


def road_id(row):
    slug = row["district_slug"]
    return f"{slug}|{fix_road(slug, row['road_normalized_th'])}"


def load_flood_days(path=SOURCE):
    """Return {road id: [(date, deepest cm that day), ...]} in date order."""
    deepest = defaultdict(dict)
    with open(path, encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            if not row["road_normalized_th"] or not row["depth_cm"]:
                continue
            road = road_id(row)
            depth = float(row["depth_cm"])
            day = deepest[road]
            day[row["date"]] = max(day.get(row["date"], 0), depth)
    return {road: sorted(days.items()) for road, days in deepest.items()}


def deepest_by_road_name(roads):
    """Return {road name: [(date, cm), ...]} across all districts."""
    floods = defaultdict(list)
    for road, days in roads.items():
        floods[road.split("|", 1)[1]] += days
    return floods


def plan_worst(road, worst, flood_days, floods_by_name, before="9999"):
    """Return the worst depth to plan for, using only floods from days before `before`."""
    if flood_days >= FEW_FLOOD_DAYS:
        return worst
    name = road.split("|", 1)[1]
    return max([worst] + [depth for date, depth in floods_by_name[name] if date < before])


def backtest(roads):
    floods_by_name = deepest_by_road_name(roads)
    groups = {"3_or_more": [], "1_or_2": []}
    no_record = 0
    for road, days in roads.items():
        worst = 0.0
        for i, (date, depth) in enumerate(days):
            if i == 0:
                no_record += 1
            else:
                guess = plan_worst(road, worst, i, floods_by_name, before=date)
                groups["3_or_more" if i >= 3 else "1_or_2"].append(depth - guess)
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
