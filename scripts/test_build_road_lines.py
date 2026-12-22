import json
import math
import unittest

from build_road_lines import MAX_BYTES, OUT, TOLERANCE_M, chain, draw, simplify
from build_roads import OUT as ROADS
from fetch_osm import (
    CACHE, EAST, NORTH, SOUTH, TILES, WEST, cut, distance_to_segment, index_ways, match_road, name_key, to_xy,
)
from test_fetch_osm import HOME, NEXT_DOOR, way

ROAD_CACHE = [CACHE / f"osm-roads-{i}-{j}.json" for i in range(TILES) for j in range(TILES)]


def metres_off(line, pieces):
    """How far a drawn line ever gets from the real road, checked about every 10 m."""
    worst = 0
    points = [to_xy(*point) for point in line]
    for a, b in zip(points, points[1:]):
        steps = math.ceil(math.dist(a, b) / 10)
        for i in range(steps + 1):
            p = tuple(a[k] + (b[k] - a[k]) * i / max(steps, 1) for k in (0, 1))
            worst = max(worst, min(distance_to_segment(p, *piece) for piece in pieces))
    return worst


class Lines(unittest.TestCase):
    def drawn(self, *ways, home=HOME):
        city = (HOME, NEXT_DOOR)
        return draw(match_road("ทดสอบ", home, index_ways(ways), city), home, city)

    def test_touching_ways_become_one_line(self):
        self.assertEqual(self.drawn(
            way("ถนนทดสอบ", [(13.71, 100.51), (13.71, 100.52)]),
            way("ถนนทดสอบ", [(13.71, 100.53), (13.71, 100.52)]),  # drawn the other way round
        ), [[(13.71, 100.51), (13.71, 100.53)]])

    def test_a_gap_stays_a_gap(self):
        lines = self.drawn(
            way("ถนนทดสอบ", [(13.71, 100.51), (13.71, 100.52)]),
            way("ถนนทดสอบ", [(13.71, 100.5205), (13.71, 100.53)]),  # 54 m further on
        )
        self.assertEqual(lines, [[(13.71, 100.51), (13.71, 100.52)], [(13.71, 100.5205), (13.71, 100.53)]])

    def test_a_long_road_is_drawn_once_per_district(self):
        long_road = way("ถนนทดสอบ", [(13.71, 100.52), (13.77, 100.52)])
        for home, south, north in ((HOME, 13.71, 13.74), (NEXT_DOOR, 13.74, 13.77)):
            [line] = self.drawn(long_road, home=home)
            self.assertAlmostEqual(line[0][0], south, delta=0.001)
            self.assertAlmostEqual(line[-1][0], north, delta=0.001)

    def test_a_road_just_outside_its_district_is_drawn(self):
        self.assertEqual(self.drawn(way("ถนนทดสอบ", [(13.75, 100.51), (13.75, 100.52)])),
                         [[(13.75, 100.51), (13.75, 100.52)]])

    def test_a_fork_keeps_every_arm(self):
        lines = chain([((0, 0), (1, 0)), ((1, 0), (2, 0)), ((1, 0), (1, 1))])
        self.assertEqual(sum(len(line) - 1 for line in lines), 3)

    def test_a_closed_ring_is_kept(self):
        ring = [(0, 0), (0, 1), (1, 1), (1, 0), (0, 0)]
        [line] = chain(list(zip(ring, ring[1:])))
        self.assertEqual((len(line), line[0]), (5, line[-1]))

    def test_simplify_drops_only_small_wiggles(self):
        points = [(0, 0), (50, TOLERANCE_M - 1), (100, 0), (150, TOLERANCE_M * 3), (200, 0)]
        self.assertEqual(simplify(points), [points[0], *points[2:]])


class FinishedFile(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lines = json.loads(OUT.read_text(encoding="utf-8"))
        cls.roads = {r["id"]: r for r in json.loads(ROADS.read_text(encoding="utf-8"))}

    def test_exactly_the_matched_roads_have_a_line(self):
        self.assertEqual(set(self.lines), {i for i, r in self.roads.items() if r["precision"] == "road"})
        self.assertEqual(list(self.lines), sorted(self.lines))

    def test_lines_have_two_points_or_more_inside_bangkok(self):
        for road_id, lines in self.lines.items():
            self.assertTrue(lines, road_id)
            for line in lines:
                self.assertGreaterEqual(len(line), 2, road_id)
                for lat, lon in line:
                    self.assertTrue(SOUTH <= lat <= NORTH and WEST <= lon <= EAST, road_id)
                    self.assertEqual((lat, lon), (round(lat, 5), round(lon, 5)))

    def test_small_enough(self):
        self.assertLessEqual(OUT.stat().st_size, MAX_BYTES)

    def test_every_pin_is_on_its_line(self):
        for road_id, lines in self.lines.items():
            pin = to_xy(self.roads[road_id]["lat"], self.roads[road_id]["lon"])
            metres = min(distance_to_segment(pin, to_xy(*a), to_xy(*b)) for line in lines for a, b in zip(line, line[1:]))
            self.assertLessEqual(metres, 60, road_id)

    @unittest.skipUnless(all(p.exists() for p in ROAD_CACHE), "needs the saved map replies")
    def test_no_line_leaves_the_real_road(self):
        """A joined gap or a guess would run where the map has no road of that name."""
        sample = sorted(self.lines)[::15]
        names = {i: {name_key(n)[1] for n in (self.roads[i]["roadTh"], *self.roads[i]["searchNames"])} for i in sample}
        ways = {w["id"]: w for p in ROAD_CACHE for w in json.loads(p.read_text(encoding="utf-8"))["elements"]}
        pieces = {i: set() for i in sample}
        for (_, _, tidy), named in index_ways(ways.values()).items():
            for i in sample:
                if tidy in names[i]:
                    pieces[i].update(piece for w in named for piece in cut(w["geometry"]))
        for i in sample:
            for line in self.lines[i]:
                self.assertLessEqual(metres_off(line, pieces[i]), TOLERANCE_M + 1, i)


if __name__ == "__main__":
    unittest.main()
