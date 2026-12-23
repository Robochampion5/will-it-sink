import json
import re
import unittest

from build_roads import OUT as ROADS
from fetch_osm import (
    PARKING_OUT, District, index_ways, locate, match_road, metres_from_flood_road,
    name_key, named_road_grid, near_road, parking_places,
)

M = 1 / 111_000  # about one metre, in degrees


def way(name, points, **tags):
    tags = {"highway": "primary", "name": name, **{k.replace("_", ":"): v for k, v in tags.items()}}
    return {"id": 1, "tags": tags, "geometry": [{"lat": lat, "lon": lon} for lat, lon in points]}


def district(south, west, north, east):
    """A square district, given as two separate boundary lines like OpenStreetMap does."""
    half = lambda *points: {"role": "outer", "geometry": [{"lat": a, "lon": b} for a, b in points]}
    return District({"members": [
        half((south, west), (south, east), (north, east)),
        half((north, east), (north, west), (south, west)),
    ]})


HOME = district(13.70, 100.50, 13.74, 100.54)
NEXT_DOOR = district(13.74, 100.50, 13.78, 100.54)


def road(**fields):
    base = {"roadTh": "ทดสอบ", "roadEn": None, "districtSlug": "home", "floodDays": 3, "searchNames": [],
            "lat": 13.72, "lon": 100.52, "precision": "district"}
    return {**base, **fields}


def parking(number, lat=13.72, lon=100.52, **tags):
    return {"type": "way", "id": number, "center": {"lat": lat, "lon": lon}, "tags": {"amenity": "parking", **tags}}


class Names(unittest.TestCase):
    def test_same_name_written_differently(self):
        for a, b in [
            ("แจ้งวัฒนะ", "ถนนแจ้งวัฒนะ"),
            ("แจ้งวัฒนะ", "ถ.แจ้งวัฒนะ"),
            ("เเจ้งวัฒนะ", "ถนนแจ้งวัฒนะ"),  # two "เ" typed instead of one "แ"
            ("พระราม 4", "ถนนพระรามที่ 4"),
            ("เฉลิมพระเกียรติ ร.๙", "ถนนเฉลิมพระเกียรติ ร.9"),
        ]:
            self.assertEqual(name_key(a), name_key(b))

    def test_similar_names_stay_different(self):
        for a, b in [
            ("สุขุมวิท", "ถนนสุขุมวิท 71"),
            ("สุขุมวิท 101", "ถนนสุขุมวิท 101/1"),
            ("ประดิพัทธิ", "ถนนประดิพัทธ์"),
            ("พระราม 1", "ถนนพระรามที่ 2"),
        ]:
            self.assertNotEqual(name_key(a)[1], name_key(b)[1])

    def test_a_soi_is_not_a_road(self):
        self.assertEqual(name_key("ซอยสวนพลู"), ("soi", "สวนพลู"))
        self.assertEqual(name_key("ถนนสวนพลู"), ("road", "สวนพลู"))


class Matching(unittest.TestCase):
    def match(self, *ways, city=(HOME, NEXT_DOOR)):
        return match_road("ทดสอบ", HOME, index_ways(ways), city)

    def test_inside_district_matches(self):
        self.assertTrue(self.match(way("ถนนทดสอบ", [(13.71, 100.51), (13.73, 100.51)])))

    def test_only_within_2_km_of_district(self):
        near, far = 13.74 + 1900 * M, 13.74 + 2100 * M
        self.assertTrue(self.match(way("ถนนทดสอบ", [(near, 100.51), (near, 100.52)])))
        self.assertIsNone(self.match(way("ถนนทดสอบ", [(far, 100.51), (far, 100.52)])))

    def test_near_the_district_but_outside_the_city_never_matches(self):
        # Real case: a "ถนนประชาราษฎร์" in Nonthaburi, 1.6 km from Bang Sue.
        line = way("ถนนทดสอบ", [(13.75, 100.51), (13.75, 100.52)])
        self.assertTrue(self.match(line))
        self.assertIsNone(self.match(line, city=[HOME]))

    def test_soi_matches_only_inside_its_district(self):
        self.assertTrue(self.match(way("ซอยทดสอบ", [(13.71, 100.51), (13.72, 100.51)])))
        self.assertIsNone(self.match(way("ซอยทดสอบ", [(13.75, 100.51), (13.75, 100.52)])))

    def test_paths_and_unbuilt_roads_never_match(self):
        for kind in ("footway", "steps", "cycleway", "construction", "proposed"):
            line = way("ถนนทดสอบ", [(13.71, 100.51), (13.73, 100.51)])
            line["tags"]["highway"] = kind
            self.assertIsNone(self.match(line))

    def test_road_is_chosen_before_soi_of_the_same_name(self):
        found = self.match(
            way("ซอยทดสอบ", [(13.71, 100.51), (13.72, 100.51)]),
            way("ถนนทดสอบ", [(13.71, 100.53), (13.72, 100.53)]),
        )
        self.assertAlmostEqual(found.lon, 100.53)

    def test_other_name_is_used_only_when_no_road_has_it_as_main_name(self):
        # Real case: "ถนนสายไหม" lists "ถนนสุขาภิบาล 5" as another name, but that road exists too.
        renamed = way("ถนนใหม่", [(13.71, 100.51), (13.72, 100.51)], old_name="ถนนทดสอบ")
        renamed["tags"]["old_name"] = renamed["tags"].pop("old:name")
        self.assertAlmostEqual(self.match(renamed).lon, 100.51)
        both = self.match(renamed, way("ถนนทดสอบ", [(13.71, 100.53), (13.72, 100.53)]))
        self.assertAlmostEqual(both.lon, 100.53)
        self.assertEqual(len({x for piece in both.pieces for x, _ in piece}), 1)

    def test_long_road_on_the_border_beats_a_stray_street_inside(self):
        # Real case: a 379 m street called "ถนนพหลโยธิน" inside Sai Mai, far from the real one.
        border = 100.54 + 30 * M
        found = self.match(
            way("ถนนทดสอบ", [(13.72, 100.51), (13.72, 100.5135)]),
            way("ถนนทดสอบ", [(13.72 - 290 * M, border), (13.72, border)]),
            # An 80 m gap in the drawing. Each half alone is shorter than the stray street.
            way("ถนนทดสอบ", [(13.72 + 80 * M, border), (13.72 + 370 * M, border)]),
        )
        self.assertAlmostEqual(found.lon, border, delta=2 * M)

    def test_point_is_on_the_road_inside_the_district(self):
        # An L-shaped road: the middle of its box is far off the road.
        # It also runs far out of the district to the east.
        found = self.match(way("ถนนทดสอบ", [(13.735, 100.505), (13.705, 100.505), (13.705, 100.70)]))
        on_road = abs(found.lon - 100.505) < 2 * M or abs(found.lat - 13.705) < 2 * M
        self.assertTrue(on_road)
        self.assertTrue(13.70 <= found.lat <= 13.74 and 100.50 <= found.lon <= 100.54)

    def test_a_merged_road_is_found_under_its_old_name(self):
        ways = index_ways([way("ถนนชื่อเก่า", [(13.71, 100.51), (13.73, 100.51)], name_en="Old Name Road")])
        roads = [road(searchNames=["Old Name", "ชื่อเก่า"]), road()]
        locate(roads, {"home": HOME}, ways)
        self.assertEqual([r["precision"] for r in roads], ["road", "district"])

    def test_pracha_rat_1_and_2_are_on_the_map_as_sai_1_and_2(self):
        roads = {r["roadEn"]: r for r in json.loads(ROADS.read_text(encoding="utf-8")) if r["districtSlug"] == "bangkok-bang-sue"}
        for number in "12":
            found = roads[f"Pracha Rat {number}"]
            self.assertEqual(found["precision"], "road")
            self.assertEqual(found["searchNames"], [f"Pracha Rat Sai {number}", f"ประชาราษฎร์สาย {number}"])
        self.assertEqual((roads["Pracha Rat"]["precision"], roads["Pracha Rat"]["searchNames"]), ("district", []))

    def test_car_parks_beside_pracha_rat_2_are_measured_from_it(self):
        places = {p["id"]: p for p in json.loads(PARKING_OUT.read_text(encoding="utf-8"))}
        for number in ("481501999", "481502000", "481502001", "481502002"):
            self.assertLess(places[f"way/{number}"]["metresFromFloodRoad"] or 9999, 100)

    def test_same_name_in_two_districts_gets_two_points(self):
        ways = index_ways([way("ถนนทดสอบ", [(13.72, 100.50), (13.72, 100.60)])])
        other = district(13.70, 100.56, 13.74, 100.60)
        west = match_road("ทดสอบ", HOME, ways, [HOME, other])
        east = match_road("ทดสอบ", other, ways, [HOME, other])
        self.assertLess(west.lon, 100.54)
        self.assertGreater(east.lon, 100.56)

    def test_locate_fills_english_only_when_missing(self):
        ways = index_ways([way("ถนนทดสอบ", [(13.71, 100.51), (13.73, 100.51)], name_en="Test Road")])
        roads = [road(), road(roadEn="Kept"), road(roadTh="ไม่มี")]
        locate(roads, {"home": HOME}, ways)
        self.assertEqual([r["roadEn"] for r in roads], ["Test", "Kept", None])
        self.assertEqual([r["precision"] for r in roads], ["road", "road", "district"])
        self.assertEqual((roads[2]["lat"], roads[2]["lon"]), (13.72, 100.52))


class Parking(unittest.TestCase):
    def test_unusable_places_are_dropped(self):
        for tags in (
            {"layer": "-1"}, {"level": "-1"}, {"building": "construction"}, {"access": "permit"},
            {"parking": "street_side"}, {"parking": "lane"}, {"name": "B1"}, {"name": "B2"}, {"name": "B4"},
        ):
            with self.subTest(tags):
                self.assertEqual(parking_places([parking(1, **tags)], [HOME], {}, {}), [])

    def test_normal_names_and_levels_are_kept(self):
        for tags in ({"layer": "1"}, {"level": "0-11"}, {"building": "yes"}, {"name": "อาคาร B1"}, {"name": "Big C"}):
            with self.subTest(tags):
                self.assertEqual(len(parking_places([parking(1, **tags)], [HOME], {}, {})), 1)

    def test_places_on_our_list_are_dropped(self):
        ambulance = {**parking(7836462085), "type": "node", "lat": 13.72, "lon": 100.52}
        self.assertEqual(parking_places([ambulance], [HOME], {}, {}), [])

    def test_underground_and_private_are_dropped(self):
        kept = parking_places([
            parking(1, parking="underground"), parking(2, access="private"), parking(3, access="no"), parking(6, level="-1"),
            parking(4), parking(5, parking="surface", access="customers"),
        ], [HOME], {}, {})
        self.assertEqual([p["id"] for p in kept], ["way/4", "way/5"])

    def test_multistorey_and_name(self):
        kept = parking_places([parking(1, parking="multi-storey", name="อาคารจอดรถ"), parking(2)], [HOME], {}, {})
        self.assertEqual([(p["multistorey"], p["name"]) for p in kept], [(True, "อาคารจอดรถ"), (False, None)])

    def test_outside_the_city_is_dropped(self):
        self.assertEqual(parking_places([parking(1, lat=13.80)], [HOME], {}, {}), [])


class FloodRoadDistance(unittest.TestCase):
    def pieces(self, **fields):
        ways = index_ways([way("ถนนทดสอบ", [(13.72, 100.505), (13.72, 100.535)])])
        return locate([road(**fields)], {"home": HOME}, ways)

    def test_uses_the_line_not_the_middle_point(self):
        # 100 m from the west end, about 1.6 km from the middle.
        metres = metres_from_flood_road(13.72 + 100 * M, 100.506, self.pieces())
        self.assertAlmostEqual(metres, 100, delta=3)

    def test_null_over_1000_m(self):
        self.assertIsNone(metres_from_flood_road(13.72 + 1010 * M, 100.52, self.pieces()))
        self.assertAlmostEqual(metres_from_flood_road(13.72 + 990 * M, 100.52, self.pieces()), 990, delta=5)

    def test_follows_the_road_into_the_next_district(self):
        ways = index_ways([
            way("ถนนทดสอบ", [(13.72, 100.50), (13.72, 100.56)]),
            way("ถนนทดสอบ", [(13.72, 100.56), (13.72, 100.60)]),
            way("ถนนทดสอบ", [(13.80, 100.50), (13.80, 100.60)]),  # another road, same name
        ])
        grid = locate([road()], {"home": HOME}, ways)
        self.assertAlmostEqual(metres_from_flood_road(13.72 + 13 * M, 100.59, grid), 13, delta=1)
        self.assertIsNone(metres_from_flood_road(13.80, 100.52, grid))

    def test_a_road_that_flooded_only_once_counts(self):
        for days in (1, 2):
            self.assertEqual(metres_from_flood_road(13.72, 100.52, self.pieces(floodDays=days)), 0)


class NearRoad(unittest.TestCase):
    def test_closest_road_with_an_english_name_within_150_m(self):
        grid = named_road_grid([
            way("ถนนไกล", [(13.72, 100.50), (13.72, 100.54)], name_en="Far Road"),
            way("ถนนใกล้", [(13.721, 100.50), (13.721, 100.54)], name_en="Near Road"),
            {**way("ทางด่วน", [(13.7212, 100.50), (13.7212, 100.54)], name_en="Expressway"),
             "tags": {"highway": "motorway", "name": "ทางด่วน", "name:en": "Expressway"}},
            way("ซอยไม่มีชื่ออังกฤษ", [(13.7215, 100.50), (13.7215, 100.54)]),
        ], [])
        self.assertEqual(near_road(13.721 + 20 * M, 100.52, grid)[0], "Near")
        self.assertEqual(near_road(13.721 + 140 * M, 100.52, grid)[0], "Near")
        self.assertEqual(near_road(13.721 + 160 * M, 100.52, grid), (None, None))

    def test_our_road_name_is_used_but_not_for_a_soi_or_service_road(self):
        ours = [road(roadTh="ทดสอบ", roadEn="Our Name")]
        line = [(13.72, 100.50), (13.72, 100.54)]
        shown = lambda w: near_road(13.72, 100.52, named_road_grid([w], ours))[0]
        self.assertEqual(shown(way("ถนนทดสอบ", line, name_en="Test Road")), "Our Name")
        self.assertEqual(shown(way("ซอยทดสอบ", line, name_en="Soi Test")), "Soi Test")
        ours[0]["searchNames"] = ["ชื่อเก่า"]  # a joined road, still under its old name on the map
        self.assertEqual(shown(way("ถนนชื่อเก่า", line, name_en="Old Name Road")), "Our Name")
        service = way("ถนนทดสอบ", line, name_en="Test Road")
        service["tags"]["highway"] = "service"
        self.assertIsNone(shown(service))

    def test_thai_name_is_the_same_roads_name_exactly_as_on_the_map(self):
        line = [(13.72, 100.50), (13.72, 100.54)]
        shown = lambda *ways: near_road(13.72, 100.52, named_road_grid(ways, []))
        self.assertEqual(shown(way("ซอย  ทดสอบ ๒", line, name_en="Soi Test 2")), ("Soi Test 2", "ซอย  ทดสอบ ๒"))
        self.assertEqual(shown(way("ถนนหนึ่ง", line, name_en="One", name_th="ถนนสอง")), ("One", "ถนนหนึ่ง"))
        self.assertEqual(shown(way("Test", line, name_en="Test", name_th="ทดสอบ")), ("Test", "ทดสอบ"))
        self.assertEqual(shown(way("Test", line, name_en="Test")), ("Test", None))
        # A closer road without an English name is skipped for both names.
        further = way("ถนนไกล", [(13.7205, 100.50), (13.7205, 100.54)], name_en="Further")
        self.assertEqual(shown(way("ถนนใกล้", line), further), ("Further", "ถนนไกล"))


class FinishedFiles(unittest.TestCase):
    def test_shared_names_have_their_own_points(self):
        roads = [r for r in json.loads(ROADS.read_text(encoding="utf-8")) if r["precision"] == "road"]
        self.assertTrue(roads)
        self.assertEqual(len({(r["roadTh"], r["lat"], r["lon"]) for r in roads}), len(roads))

    def test_parking_file(self):
        places = json.loads(PARKING_OUT.read_text(encoding="utf-8"))
        self.assertTrue(places)
        self.assertEqual(len({p["id"] for p in places}), len(places))
        for p in places:
            self.assertEqual(set(p), {"id", "name", "nameEn", "nearRoadEn", "nearRoadTh", "lat", "lon", "multistorey", "metresFromFloodRoad"})
            self.assertTrue(p["nearRoadTh"] is None or (p["nearRoadEn"] and re.search("[ก-๙]", p["nearRoadTh"])), p["id"])
            self.assertTrue(13.4 < p["lat"] < 14.1 and 100.3 < p["lon"] < 101.0)
            self.assertTrue(p["metresFromFloodRoad"] is None or 0 <= p["metresFromFloodRoad"] <= 1000)


if __name__ == "__main__":
    unittest.main()
