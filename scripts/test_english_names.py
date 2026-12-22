import json
import re
import unittest

from build_roads import OUT as ROADS
from car_park_names import NOT_PUBLIC_PARKING, english_car_park
from fetch_osm import PARKING_OUT
from road_names import english_road

THAI = re.compile(r"[\u0e00-\u0e7f]")


class RoadNames(unittest.TestCase):
    def test_one_style(self):
        for given, shown in [
            ("Ram Inthra Road", "Ram Inthra"),
            ("Ratchadamnoen Klang Avenue", "Ratchadamnoen Klang"),
            ("Soi Sukhumvit 101/1", "Sukhumvit 101/1"),
            ("Rama I Road", "Rama 1"),
            ("Rama III Road", "Rama 3"),
            ("Rama IX Road", "Rama 9"),
            ("Rama 4", "Rama 4"),
            ("Chaloem Phrakiat Rama 9", "Chaloem Phrakiat Rama 9"),
            ("Soi Ari 1", "Soi Ari 1"),
        ]:
            self.assertEqual(english_road("ไม่มีในรายการ", given), shown)

    def test_our_own_names_win(self):
        self.assertEqual(english_road("เอกมัย", "Soi Sukhumvit 63"), "Ekkamai")
        self.assertEqual(english_road("บางนา-ตราด", "Debaratna Road"), "Bang Na-Trat")

    def test_merged_roads(self):
        self.assertEqual(english_road("สุขุมวิท 21(อโศก)", "Asok Montri Road"), "Sukhumvit 21 (Asok)")
        self.assertEqual(english_road("เพชรบุรี", "Phetchaburi"), "Phetchaburi")
        self.assertEqual(english_road("อุดมสุข", "Udom Suk Road"), "Sukhumvit 103 (Udom Suk)")

    def test_no_name_is_made_up(self):
        self.assertIsNone(english_road("ไม่มีในรายการ", None))
        self.assertIsNone(english_road("ไม่มีในรายการ", "ถนนไทย"))

    def test_every_road_has_an_english_name_and_none_repeat_in_a_district(self):
        roads = json.loads(ROADS.read_text(encoding="utf-8"))
        for r in roads:
            self.assertTrue(r["roadEn"], r["id"])
            self.assertIsNone(THAI.search(r["roadEn"]), r["id"])
            self.assertIsNone(re.search(r" (Road|Avenue)$|^Soi Sukhumvit|Rama [IVX]", r["roadEn"]), r["id"])
        self.assertEqual(len({(r["districtSlug"], r["roadEn"]) for r in roads}), len(roads))
        self.assertEqual(len({(r["roadTh"], r["roadEn"]) for r in roads}), len({r["roadTh"] for r in roads}))


class CarParkNames(unittest.TestCase):
    def test_openstreetmap_english_name(self):
        self.assertEqual(english_car_park({"name": "ที่จอดรถสถานีศูนย์ฯศิริกิติ์", "name:en": "Sirikit Centre Sta. Parking"}),
                         "Sirikit Centre Sta. Parking")
        self.assertEqual(english_car_park({"name": "Asiatique Car Park"}), "Asiatique Car Park")
        self.assertEqual(english_car_park({"name": "123 Parking"}), "123 Parking")

    def test_clear_place_is_translated(self):
        self.assertEqual(english_car_park({"name": "อาคารจอดรถเมเจอร์เอกมัย", "name:en": "Major Ekkamai Car-park"}),
                         "Major Ekkamai car park")
        self.assertEqual(english_car_park({"name": "ลานจอดรถโรงพยาบาลศิครินทร์"}), "Sikarin Hospital car park")

    def test_names_that_say_nothing_are_left_empty(self):
        for name in ("Car Park", "carpark", "Parking Bldg.", "Parking", "Parking A", "Building P", "Building 2", "A2", "FL-B",
                     "Parking Lot 7", "Parking Building S2", "Park and Ride 1", "VIP Parking", "Red Parking 1",
                     "Car park after C Building"):
            self.assertIsNone(english_car_park({"name": name}), name)
            self.assertIsNone(english_car_park({"name": "ลานจอดรถ", "name:en": name}), name)
        for tags in ({}, {"name": "อาคารจอดรถ 3"}, {"name": "ที่จอดรถที่ไม่รู้จัก"}, {"operator": "Navy"}):
            self.assertIsNone(english_car_park(tags))

    def test_places_that_are_not_public_car_parks_stay_out(self):
        self.assertEqual(len(NOT_PUBLIC_PARKING), 8)
        self.assertTrue(all(NOT_PUBLIC_PARKING.values()))
        places = {p["id"] for p in json.loads(PARKING_OUT.read_text(encoding="utf-8"))}
        self.assertEqual(places & set(NOT_PUBLIC_PARKING), set())

    def test_finished_file_has_no_thai_in_english_fields(self):
        places = json.loads(PARKING_OUT.read_text(encoding="utf-8"))
        for p in places:
            self.assertIsNone(THAI.search((p["nameEn"] or "") + (p["nearRoadEn"] or "")), p["id"])
            self.assertNotIn("", (p["nameEn"], p["nearRoadEn"]))


if __name__ == "__main__":
    unittest.main()
