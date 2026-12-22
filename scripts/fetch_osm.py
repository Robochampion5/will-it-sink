"""Put the flood roads and the city's car parks on the map with OpenStreetMap.

Run after build_roads.py. Replies are saved in data/cache/, so a rerun needs no
internet and gives the same files. Delete data/cache/osm-*.json to fetch again.
This script rebuilds the flood records itself, so it never depends on what is
in roads.json already:
  1. python3 scripts/build_roads.py
  2. python3 scripts/fetch_osm.py
  3. python3 scripts/build_road_lines.py

A road is matched only by its exact Thai name (after tidying spaces, digits and
prefixes such as "ถนน"), inside Bangkok, in or within 2 km of its own district. A road
that isn't found stays at its district's centre with precision "district".
Needs only the Python standard library.
Writes: public/data/roads.json, public/data/parking.json
"""
import json
import math
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict, namedtuple

from backtest_depth import ROOT
from build_roads import DISTRICTS, OUT as ROADS_OUT, build, read_csv, write_json
from car_park_names import NOT_PUBLIC_PARKING, english_car_park
from road_names import english_road

PARKING_OUT = ROOT / "public/data/parking.json"
CACHE = ROOT / "data/cache"
# A public Overpass server for Asia, no key needed. The main one, overpass-api.de, was too busy.
OVERPASS = "https://ovp.dresel.systems/api-as/interpreter"
SOUTH, WEST, NORTH, EAST = 13.46, 100.30, 13.98, 100.96
TILES = 3
PAUSE_S = 10

EDGE_M = 50        # a road along the border still counts as in the district
NEAR_M = 2000      # furthest a road may be from its own district
PIECE_M = 100      # long road segments are cut into pieces this long
GAP_M = 100        # pieces of one name closer than this are the same road
FLOOD_ROAD_M = 1000
BESIDE_M = 150     # a car park this close to a road can be described as near it
NOT_FOR_CARS = {"footway", "steps", "path", "cycleway", "bridleway", "pedestrian", "corridor",
                "platform", "elevator", "construction", "proposed", "abandoned", "razed"}
MAIN_NAMES = ("name", "name:th")
OTHER_NAMES = ("official_name", "alt_name", "alt_name:th", "old_name")

Match = namedtuple("Match", "lat lon name_en pieces in_district kind")


def overpass(name, query):
    """Return the reply for a query, from data/cache/ if we already have it."""
    path = CACHE / f"osm-{name}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))["elements"]
    body = urllib.parse.urlencode({"data": f"[out:json][timeout:180];{query}"}).encode()
    request = urllib.request.Request(OVERPASS, body, {"User-Agent": "osm-data-script/1.0"})
    for attempt in range(10):
        time.sleep(min(PAUSE_S * 2 ** attempt, 300))
        try:
            with urllib.request.urlopen(request, timeout=240) as reply:
                raw = reply.read()
        except urllib.error.HTTPError as error:
            if error.code not in (429, 502, 503, 504):
                raise
            print(f"  {name}: {error}, trying again", flush=True)
            continue
        except OSError as error:
            print(f"  {name}: {error}, trying again", flush=True)
            continue
        try:
            data = json.loads(raw)
        except ValueError:  # an error page sent with status 200
            print(f"  {name}: reply was not JSON, trying again", flush=True)
            continue
        if "remark" in data:  # Overpass reports a timeout here, with only part of the data
            print(f"  {name}: {data['remark']}, trying again", flush=True)
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
        print(f"  {name}: {len(data['elements'])} items fetched", flush=True)
        return data["elements"]
    raise SystemExit(f"Overpass gave no complete reply for {name}. Try again later.")


def fetch_all():
    box = f"({SOUTH},{WEST},{NORTH},{EAST})"
    districts = overpass("districts", f'rel["boundary"="administrative"]["admin_level"="6"]{box};out geom;')
    parking = overpass("parking", f'nwr["amenity"="parking"]{box};out tags center;')
    ways = {}
    lat_step, lon_step = (NORTH - SOUTH) / TILES, (EAST - WEST) / TILES
    for i in range(TILES):
        for j in range(TILES):
            tile = (SOUTH + i * lat_step, WEST + j * lon_step, SOUTH + (i + 1) * lat_step, WEST + (j + 1) * lon_step)
            tile = ",".join(f"{x:.4f}" for x in tile)
            for way in overpass(f"roads-{i}-{j}", f'way["highway"]["name"]({tile});out tags geom;'):
                ways[way["id"]] = way
    return districts, list(ways.values()), parking


# --- Flat map in metres. Good to well under 1% across one city. ---

M_PER_LAT = 110_600
M_PER_LON = 111_320 * math.cos(math.radians(13.75))


def to_xy(lat, lon):
    return lon * M_PER_LON, lat * M_PER_LAT


def to_latlon(x, y):
    return round(y / M_PER_LAT, 5), round(x / M_PER_LON, 5)


def distance_to_segment(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    length2 = dx * dx + dy * dy
    t = 0 if length2 == 0 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def middle(piece):
    (ax, ay), (bx, by) = piece
    return (ax + bx) / 2, (ay + by) / 2


def cut(geometry):
    """Cut a line into straight pieces of at most PIECE_M."""
    points = [to_xy(g["lat"], g["lon"]) for g in geometry]
    pieces = []
    for a, b in zip(points, points[1:]):
        n = max(1, math.ceil(math.dist(a, b) / PIECE_M))
        stops = [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]
        pieces += zip(stops, stops[1:])
    return pieces


def gap(one, other):
    """Metres between two pieces. Crossing pieces count by their nearest end, which is close enough here."""
    return min([distance_to_segment(p, *other) for p in one] + [distance_to_segment(p, *one) for p in other])


def connected(items):
    """Group (distance, piece, English name) items into roads with no gap over GAP_M."""
    size = GAP_M + PIECE_M  # joined pieces have middles at most this far apart
    waiting = defaultdict(list)
    for item in items:
        x, y = middle(item[1])
        waiting[int(x // size), int(y // size)].append(item)
    roads = []
    for start in list(waiting):
        while waiting[start]:
            road = [waiting[start].pop()]
            for item in road:  # grows while we walk it
                x, y = middle(item[1])
                for i in (-1, 0, 1):
                    for j in (-1, 0, 1):
                        key = int(x // size) + i, int(y // size) + j
                        if waiting.get(key):
                            joined = [gap(item[1], other[1]) <= GAP_M for other in waiting[key]]
                            road += [o for o, yes in zip(waiting[key], joined) if yes]
                            waiting[key] = [o for o, yes in zip(waiting[key], joined) if not yes]
            roads.append(road)
    return roads


class District:
    def __init__(self, relation):
        self.edges = []
        for member in relation["members"]:
            if member.get("role") in ("outer", "inner"):
                line = [to_xy(g["lat"], g["lon"]) for g in member["geometry"]]
                self.edges += zip(line, line[1:])
        xs, ys = zip(*(p for edge in self.edges for p in edge))
        self.box = min(xs), min(ys), max(xs), max(ys)

    def contains(self, p):
        x, y = p
        inside = False
        for (ax, ay), (bx, by) in self.edges:
            if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay):
                inside = not inside
        return inside

    def distance(self, p):
        """Metres from the district, 0 inside it, infinity if clearly over NEAR_M."""
        x, y = p
        west, south, east, north = self.box
        if not (west - NEAR_M <= x <= east + NEAR_M and south - NEAR_M <= y <= north + NEAR_M):
            return math.inf
        return 0 if self.contains(p) else min(distance_to_segment(p, a, b) for a, b in self.edges)


# --- Roads ---

def name_key(name):
    """Return (kind, tidy name). Only spelling is tidied, so similar names stay different."""
    name = re.sub(r"[\s\u200b-\u200d\ufeff]", "", name)
    name = name.replace("เเ", "แ").replace("ํา", "ำ")
    name = re.sub(r"\d", lambda digit: str(int(digit[0])), name)  # Thai digits to 0-9
    name = re.sub(r"พระรามที่(?=\d)", "พระราม", name)
    prefix = re.match(r"ถนน|ถ\.|ซอย|ซ\.", name)
    kind = "soi" if prefix and prefix[0].startswith("ซ") else "road"
    return kind, name[prefix.end():] if prefix else name


def index_ways(ways):
    """Return {(name tags, kind, tidy name): [way, ...]} for ways that cars can use."""
    index = defaultdict(list)
    for way in ways:
        tags = way["tags"]
        if tags["highway"] in NOT_FOR_CARS:
            continue
        for group in (MAIN_NAMES, OTHER_NAMES):
            names = ";".join(tags[tag] for tag in group if tag in tags).split(";")
            for kind, tidy in {name_key(name) for name in names}:
                index[group, kind, tidy].append(way)
    return index


def match_road(name, district, index, city):
    """Find a road by exact name in or near its district. Returns None if it isn't there.

    Main names win over old and alternative names, and roads win over sois.
    Outside the district only a road's main name counts, and only inside the city:
    the flood list covers Bangkok, and the next province reuses some road names.
    """
    tidy = name_key(name)[1]

    def lines(group, kind):
        return connected([
            (district.distance(middle(piece)), piece, way["tags"].get("name:en"))
            for way in index.get((group, kind, tidy), []) for piece in cut(way["geometry"])
        ])

    for group in (MAIN_NAMES, OTHER_NAMES):
        for kind in ("road", "soi"):
            match = summarise(lines(group, kind), lambda item: item[0] <= EDGE_M, True, kind)
            if match:
                return match
    return summarise(
        lines(MAIN_NAMES, "road"),
        lambda item: item[0] <= NEAR_M and any(d.contains(middle(item[1])) for d in city), False, "road",
    )


def length(items):
    return sum(math.dist(*piece) for _, piece, _ in items)


def summarise(lines, is_local, in_district, kind):
    """Pin the longest local line. Its pieces, for distances, run on past the district."""
    local = [(part, line) for line in lines if (part := [item for item in line if is_local(item)])]
    if not local:
        return None
    near = max((part for part, _ in local), key=length)
    lengths = [math.dist(*piece) for _, piece, _ in near]
    total = sum(lengths) or 1
    centre = tuple(sum(middle(piece)[i] * m for (_, piece, _), m in zip(near, lengths)) / total for i in (0, 1))
    # The middle of a real piece of the road, so the point can't fall beside a bend.
    closest = min(near, key=lambda item: (item[0], math.dist(middle(item[1]), centre), item[1]))
    english = Counter()
    for (_, _, name_en), m in zip(near, lengths):
        if name_en:
            english[name_en] += m
    name_en = min(english, key=lambda n: (-english[n], n)) if english else None
    pieces = [piece for _, line in local for _, piece, _ in line]
    return Match(*to_latlon(*middle(closest[1])), name_en, pieces, in_district, kind)


def find_road(road, districts, index):
    """Match one flood record. A joined road may be on the map under one of its old names."""
    names = [road["roadTh"], *road["searchNames"]]
    matches = (match_road(name, districts[road["districtSlug"]], index, districts.values()) for name in names)
    return next(filter(None, matches), None)


def locate(roads, districts, index):
    """Move matched roads onto the map. Returns the pieces of roads with 3+ flood days."""
    grid = defaultdict(set)  # a set: one road can have a record in several districts
    for road in roads:
        match = find_road(road, districts, index)
        if not match:
            continue
        road.update(lat=match.lat, lon=match.lon, precision="road", roadEn=road["roadEn"] or english_road(road["roadTh"], match.name_en))
        if not match.in_district or match.kind == "soi":
            print(f"  check: {road['id']} ({match.kind}, in district: {match.in_district})")
        if road["floodDays"] >= 3:
            for piece in match.pieces:
                grid[cell(middle(piece))].add(piece)
    return grid


# --- Car parks ---

def cell(p):
    size = FLOOD_ROAD_M + PIECE_M
    return int(p[0] // size), int(p[1] // size)


def metres_from_flood_road(lat, lon, grid):
    p = to_xy(lat, lon)
    cx, cy = cell(p)
    near = (piece for i in (-1, 0, 1) for j in (-1, 0, 1) for piece in grid.get((cx + i, cy + j), ()))
    metres = min((distance_to_segment(p, a, b) for a, b in near), default=math.inf)
    return round(metres) if metres <= FLOOD_ROAD_M else None


def usable(tags):
    """False for places that are below ground, closed to the public, unfinished or just a kerb."""
    return not (
        tags.get("parking") in ("underground", "street_side", "lane")
        or tags.get("access") in ("private", "no", "permit")
        or tags.get("building") == "construction"
        or tags.get("level", "").startswith("-")
        or tags.get("layer", "").startswith("-")
        or re.fullmatch(r"B\s?\d+", tags.get("name", ""))  # a basement level such as "B2"
    )


def thai_name(tags):
    """Return the Thai name on the map exactly as it is there, or None."""
    return next((tags[tag] for tag in MAIN_NAMES if re.search(r"[\u0e00-\u0e7f]", tags.get(tag, ""))), None)


def named_road_grid(ways, roads):
    """Pieces of every road with an English name, to describe where a car park is."""
    ours = {name_key(name): r["roadEn"] for r in roads for name in (r["roadTh"], *r["searchNames"])}
    grid = defaultdict(list)
    for way in ways:
        tags = way["tags"]
        if tags["highway"] in NOT_FOR_CARS or tags["highway"] in ("service", "motorway", "motorway_link"):
            continue
        name = ours.get(name_key(tags["name"])) or english_road(tags["name"], tags.get("name:en"))
        if name:
            for piece in cut(way["geometry"]):
                x, y = middle(piece)
                grid[int(x // (BESIDE_M + PIECE_M)), int(y // (BESIDE_M + PIECE_M))].append((piece, name, thai_name(tags) or ""))
    return grid


def near_road(lat, lon, named_roads):
    """Return the (English, Thai) names of the closest named road within BESIDE_M. None for a name it lacks."""
    p = to_xy(lat, lon)
    cx, cy = (int(v // (BESIDE_M + PIECE_M)) for v in p)
    near = [(distance_to_segment(p, *piece), name, name_th) for i in (-1, 0, 1) for j in (-1, 0, 1)
            for piece, name, name_th in named_roads.get((cx + i, cy + j), ())]
    metres, name, name_th = min(near, default=(math.inf, None, None))
    return (name, name_th or None) if metres <= BESIDE_M else (None, None)


def parking_places(elements, districts, grid, named_roads):
    places = []
    for item in elements:
        tags = item["tags"]
        if not usable(tags) or f"{item['type']}/{item['id']}" in NOT_PUBLIC_PARKING:
            continue
        spot = item.get("center", item)
        if not any(d.contains(to_xy(spot["lat"], spot["lon"])) for d in districts):
            continue
        near_en, near_th = near_road(spot["lat"], spot["lon"], named_roads)
        places.append({
            "id": f"{item['type']}/{item['id']}",
            "name": tags.get("name"),
            "nameEn": english_car_park(tags),
            "nearRoadEn": near_en,
            "nearRoadTh": near_th,
            "lat": round(spot["lat"], 5),
            "lon": round(spot["lon"], 5),
            "multistorey": tags.get("parking") == "multi-storey",
            "metresFromFloodRoad": metres_from_flood_road(spot["lat"], spot["lon"], grid),
        })
    return sorted(places, key=lambda p: p["id"])


def bangkok_districts(relations):
    by_name = {name_key(r["tags"]["name"])[1]: r for r in relations if "name" in r["tags"]}
    return {
        d["slug"]: District(by_name["เขต" + d["name_th"]])
        for d in read_csv(DISTRICTS) if d["region"] == "bangkok"
    }


def main():
    relations, ways, parking = fetch_all()
    districts = bangkok_districts(relations)
    roads = build()
    grid = locate(roads, districts, index_ways(ways))
    places = parking_places(parking, districts.values(), grid, named_road_grid(ways, roads))
    write_json(ROADS_OUT, roads)
    write_json(PARKING_OUT, places)

    missing = [r["id"] for r in roads if r["precision"] == "district"]
    print(f"Roads matched: {len(roads) - len(missing)} of {len(roads)}. Not found:", *missing, sep="\n  ")
    print(f"Roads with no English name: {sum(r['roadEn'] is None for r in roads)}")
    print(f"Car parks: {len(places)}, multi-storey: {sum(p['multistorey'] for p in places)}")


if __name__ == "__main__":
    main()
