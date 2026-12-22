"""Draw the flood roads as lines, from the map replies saved by fetch_osm.py.

Run after fetch_osm.py. It uses the same match, so a line is the road the pin is on.
Each record gets only the part in its own district (or, for a road that lies just
outside, the part within 2 km), so a long road is not drawn again for every district.
A road that isn't on the map gets no line, and gaps are left open.
Needs only the Python standard library.
Writes: public/data/road-lines.json, {road id: [[[lat, lon], ...], ...]}
"""
import json
from collections import defaultdict

from backtest_depth import ROOT
from build_roads import build
from fetch_osm import (
    EDGE_M, NEAR_M, bangkok_districts, distance_to_segment, fetch_all, find_road, index_ways, middle, to_latlon, to_xy,
)

OUT = ROOT / "public/data/road-lines.json"
TOLERANCE_M = 3  # a drawn line may be this far from the real one
MAX_BYTES = 299_000


def chain(pieces):
    """Join pieces that share an end point into long lines. A line stops at a fork, an end or a gap."""
    ends = defaultdict(set)
    for a, b in pieces:
        if a != b:
            ends[a].add(b)
            ends[b].add(a)
    stops = {p for p, others in ends.items() if len(others) != 2}
    lines = []
    # Forks and dead ends first. What is left after them is closed rings.
    for start in sorted(ends, key=lambda p: (p not in stops, p)):
        while ends[start]:
            line = [start]
            while ends[line[-1]] and (len(line) == 1 or line[-1] not in stops):
                here = line[-1]
                there = min(ends[here])
                ends[here].remove(there)
                ends[there].remove(here)
                line.append(there)
            lines.append(line)
    return lines


def simplify(points):
    """Drop points that are within TOLERANCE_M of the line without them (Douglas-Peucker)."""
    metres, i = max(((distance_to_segment(p, points[0], points[-1]), i) for i, p in enumerate(points[1:-1], 1)), default=(0, 0))
    if metres <= TOLERANCE_M:
        return [points[0], points[-1]]
    return simplify(points[:i + 1])[:-1] + simplify(points[i:])


def draw(match, district, city):
    """The lines for one matched road, in or near its own district."""
    if match.in_district:
        kept = [p for p in match.pieces if district.distance(middle(p)) <= EDGE_M]
    else:
        kept = [p for p in match.pieces if district.distance(middle(p)) <= NEAR_M and any(d.contains(middle(p)) for d in city)]
    lines = [simplify([to_xy(*point) for point in line]) for line in chain([(to_latlon(*a), to_latlon(*b)) for a, b in kept])]
    # A ring smaller than the tolerance shrinks to one point, so there is nothing to draw.
    return sorted([to_latlon(*point) for point in line] for line in lines if line[0] != line[-1] or len(line) > 2)


def main():
    relations, ways, _ = fetch_all()
    districts = bangkok_districts(relations)
    index = index_ways(ways)
    drawn = {}
    for road in build():
        match = find_road(road, districts, index)
        if match:
            drawn[road["id"]] = draw(match, districts[road["districtSlug"]], districts.values())
    text = json.dumps(drawn, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n"
    size = len(text.encode("utf-8"))
    if size > MAX_BYTES:
        raise SystemExit(f"{size} bytes is over the {MAX_BYTES} limit. Nothing written.")
    OUT.write_text(text, encoding="utf-8")
    print(f"{len(drawn)} roads, {sum(map(len, drawn.values()))} lines, {size} bytes")


if __name__ == "__main__":
    main()
