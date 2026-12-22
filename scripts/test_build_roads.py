import json
import unittest

from build_roads import DISTRICTS, OUT, build, read_csv, top_hotspots


class BuildRoads(unittest.TestCase):
    """The numbers must hold for a fresh build and for the finished file on disk."""

    def check(self, roads):
        self.assertEqual(len(roads), 185)
        self.assertEqual(sum(r["floodDays"] for r in roads), 1369)
        self.assertEqual(sum(r["floodDays"] >= 3 for r in roads), 105)
        self.assertEqual(len({r["id"] for r in roads}), 185)
        self.assertTrue(all(r["worstCm"] >= r["medianCm"] > 0 for r in roads))
        self.assertTrue(all(13.4 < r["lat"] < 14.1 and 100.3 < r["lon"] < 101.0 for r in roads))
        for r in roads:
            depths = [f["depthCm"] for f in r["floods"]]
            dates = [f["date"] for f in r["floods"]]
            self.assertEqual(len(dates), r["floodDays"])
            self.assertEqual(dates, sorted(set(dates)))
            self.assertEqual((max(depths), dates[-1]), (r["worstCm"], r["lastFlood"]))
            self.assertLessEqual(len(r["hotspots"]), 5)
        days = [r["floodDays"] for r in roads]
        self.assertEqual(days, sorted(days, reverse=True))

        lak_si = next(r for r in roads if r["id"] == "bangkok-lak-si|แจ้งวัฒนะ")
        self.assertEqual(lak_si["floodDays"], 41)
        self.assertEqual(sum(f["depthCm"] >= 13.4 for f in lak_si["floods"]), 30)
        self.assertEqual((lak_si["roadEn"], lak_si["districtEn"]), ("Chaeng Watthana", "Lak Si"))
        self.assertEqual(lak_si["districtTh"], "หลักสี่")
        official = {d["slug"]: d["name_th"] for d in read_csv(DISTRICTS)}
        self.assertTrue(all(r["districtTh"] == official[r["districtSlug"]] for r in roads))

    def test_fresh_build(self):
        roads = build()
        self.check(roads)
        self.assertEqual({r["precision"] for r in roads}, {"district"})
        # A road missing from the source's English list has no English name. None is made up.
        self.assertIsNone(next(r for r in roads if r["id"] == "bangkok-sathorn|สวนพลู")["roadEn"])

    def test_file_on_disk(self):
        roads = json.loads(OUT.read_text(encoding="utf-8"))
        self.check(roads)
        # Later steps may only change where a road is and its English name.
        later = ("lat", "lon", "precision", "roadEn")
        strip = lambda rs: [{k: v for k, v in r.items() if k not in later} for r in rs]
        self.assertEqual(strip(roads), strip(build()))

    def test_few_records_plan_for_the_deepest_flood_on_that_road_anywhere(self):
        roads = {r["id"]: r for r in build()}
        don_mueang = roads["bangkok-don-mueang|วิภาวดีรังสิต"]
        self.assertEqual((don_mueang["floodDays"], don_mueang["worstCm"], don_mueang["planWorstCm"]), (4, 10, 30))
        for r in roads.values():
            same_name = [other["worstCm"] for other in roads.values() if other["roadTh"] == r["roadTh"]]
            self.assertEqual(r["planWorstCm"], r["worstCm"] if r["floodDays"] >= 5 else max(same_name))

    def test_two_spellings_of_one_road_are_merged(self):
        roads = {r["id"]: r for r in build()}
        for slug, old, new in [
            ("bangkok-chatuchak", "เสนานิคม 1 ซอย 1", "เสนานิคม"),
            ("bangkok-pathum-wan", "ราชดำริห์", "ราชดำริ"),
            ("bangkok-sathorn", "สาธรใต้", "สาทรใต้"),
            ("bangkok-phaya-thai", "ประดิพัทธิ", "ประดิพัทธ์"),
            ("bangkok-sathorn", "เซนต์หลุยส์", "เซนหลุยส์"),
            ("bangkok-lak-si", "เเจ้งวัฒนะ", "แจ้งวัฒนะ"),
            ("bangkok-watthana", "อโศกมนตรี", "สุขุมวิท 21(อโศก)"),
            ("bangkok-huai-khwang", "เพชรบุรีตัดใหม่", "เพชรบุรี"),
            ("bangkok-ratchathewi", "เพชรบุรีตัดใหม่", "เพชรบุรี"),
            ("bangkok-bang-na", "สุขุมวิท 103", "อุดมสุข"),
        ]:
            self.assertNotIn(f"{slug}|{old}", roads)
            self.assertIn(f"{slug}|{new}", roads)
        merged = roads["bangkok-chatuchak|เสนานิคม"]
        self.assertEqual((merged["floodDays"], merged["worstCm"]), (10, 40))
        # Same words in another district: not on the list, so not merged.
        self.assertIn("bangkok-lat-phrao|เสนานิคม 1 ซอย 1", roads)

    def test_old_names_still_find_the_road(self):
        roads = {r["id"]: r for r in build()}
        for road, old_names in [
            ("bangkok-watthana|สุขุมวิท 21(อโศก)", ["Asok Montri", "อโศกมนตรี"]),
            ("bangkok-huai-khwang|เพชรบุรี", ["New Phetchaburi", "เพชรบุรีตัดใหม่"]),
            ("bangkok-prawet|อุดมสุข", ["Udom Suk", "สุขุมวิท 103"]),
            ("bangkok-lak-si|แจ้งวัฒนะ", ["เเจ้งวัฒนะ"]),
            ("bangkok-chatuchak|เสนานิคม", ["เสนานิคม 1 ซอย 1"]),
            ("bangkok-watthana|สุขุมวิท", []),
        ]:
            self.assertEqual(roads[road]["searchNames"], old_names)

    def test_hotspots_order_by_days_then_depth_then_name(self):
        rows = [("d1", "ข", 10), ("d1", "ข", 20), ("d2", "ก", 30), ("d3", "ค", 5), ("d4", "ค", 5), ("d5", "ก2", 30)]
        self.assertEqual(
            [(h["nameTh"], h["floodDays"], h["worstCm"]) for h in top_hotspots(rows)],
            [("ค", 2, 5), ("ก", 1, 30), ("ก2", 1, 30), ("ข", 1, 20)],
        )


if __name__ == "__main__":
    unittest.main()
