import json
import unittest

from build_roads import OUT, build, top_hotspots


class BuildRoads(unittest.TestCase):
    """The numbers must hold for a fresh build and for the finished file on disk."""

    def check(self, roads):
        self.assertEqual(len(roads), 195)
        self.assertEqual(sum(r["floodDays"] for r in roads), 1372)
        self.assertEqual(sum(r["floodDays"] >= 3 for r in roads), 105)
        self.assertEqual(len({r["id"] for r in roads}), 195)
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
        self.assertEqual(lak_si["floodDays"], 40)
        self.assertEqual(sum(f["depthCm"] >= 13.4 for f in lak_si["floods"]), 29)
        self.assertEqual((lak_si["roadEn"], lak_si["districtEn"]), ("Chaeng Watthana", "Lak Si"))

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

    def test_hotspots_order_by_days_then_depth_then_name(self):
        rows = [("d1", "ข", 10), ("d1", "ข", 20), ("d2", "ก", 30), ("d3", "ค", 5), ("d4", "ค", 5), ("d5", "ก2", 30)]
        self.assertEqual(
            [(h["nameTh"], h["floodDays"], h["worstCm"]) for h in top_hotspots(rows)],
            [("ค", 2, 5), ("ก", 1, 30), ("ก2", 1, 30), ("ข", 1, 20)],
        )


if __name__ == "__main__":
    unittest.main()
