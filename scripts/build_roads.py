"""Build one flood record per road and district from the raw flood list.

Every road starts at its district's centre (precision "district").
fetch_osm.py then moves the roads it can find on OpenStreetMap onto the road.

Run in this order. The second step calls build() itself and works offline once
data/cache/ is filled, so running it again always restores the map locations:
  1. python3 scripts/build_roads.py
  2. python3 scripts/fetch_osm.py
Running only step 1 resets every road to its district's centre.
Needs only the Python standard library.
Writes: public/data/roads.json
"""
import csv
import json
from collections import defaultdict
from statistics import median

from backtest_depth import ROOT, SOURCE, deepest_by_road_name, load_flood_days, plan_worst, road_id
from road_names import english_road, search_names

DISTRICTS = ROOT / "data/raw/thailand-flood-risk-zones.csv"
ENGLISH_NAMES = ROOT / "data/raw/bangkok-flooded-roads-2021-2026.csv"
OUT = ROOT / "public/data/roads.json"


def read_csv(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def number(value):
    """Write 15 instead of 15.0, and keep 7.5 as it is."""
    return int(value) if value == int(value) else value


def top_hotspots(rows, limit=5):
    """Return the places that flooded on most days. rows: (date, place, cm)."""
    places = defaultdict(lambda: (set(), []))
    for date, name, depth in rows:
        places[name][0].add(date)
        places[name][1].append(depth)
    spots = [
        {"nameTh": name, "floodDays": len(dates), "worstCm": number(max(depths))}
        for name, (dates, depths) in places.items()
    ]
    return sorted(spots, key=lambda s: (-s["floodDays"], -s["worstCm"], s["nameTh"]))[:limit]


def build():
    districts = {d["slug"]: d for d in read_csv(DISTRICTS)}
    english = {r["road_th"]: r["road_en"] for r in read_csv(ENGLISH_NAMES)}
    places = defaultdict(list)
    for row in read_csv(SOURCE):
        if row["location_th"] and row["depth_cm"]:
            places[road_id(row)].append((row["date"], row["location_th"], float(row["depth_cm"])))

    roads = []
    flood_days = load_flood_days()
    floods_by_name = deepest_by_road_name(flood_days)
    for key, days in flood_days.items():
        slug, name = key.split("|", 1)
        district = districts[slug]
        depths = [depth for _, depth in days]
        roads.append({
            "id": key,
            "roadTh": name,
            "roadEn": english_road(name, english.get(name)),
            "searchNames": search_names(slug, name),
            "districtSlug": slug,
            "districtEn": district["name_en"],
            "districtTh": district["name_th"],
            "floodDays": len(days),
            "worstCm": number(max(depths)),
            "planWorstCm": number(plan_worst(key, max(depths), len(days), floods_by_name)),
            "medianCm": number(median(depths)),
            "lastFlood": days[-1][0],
            "floods": [{"date": date, "depthCm": number(depth)} for date, depth in days],
            "lat": float(district["lat"]),
            "lon": float(district["lon"]),
            "precision": "district",
            "hotspots": top_hotspots(places[key]),
        })
    return sorted(roads, key=lambda r: (-r["floodDays"], r["id"]))


def write_json(path, records):
    """One record per line: small file, readable diffs."""
    lines = (json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in records)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")


if __name__ == "__main__":
    roads = build()
    write_json(OUT, roads)
    print(f"{len(roads)} roads, all at their district's centre. Now run: python3 scripts/fetch_osm.py")
