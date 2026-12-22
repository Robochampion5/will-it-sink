"""Every report here is made up. None comes from Traffy Fondue."""
import csv
import gzip
import io
import json
import random
import tempfile
import unittest
from collections import Counter
from contextlib import redirect_stdout
from pathlib import Path

import train_places as t

SPOT = (13.75, 100.5)


def north(metres, spot=SPOT):
    return spot[0] + metres / 100 * t.LAT_STEP, spot[1]


def centre(square):
    row, column = divmod(square, t.COLUMNS)
    return t.LAT0 + (row + 0.5) * t.LAT_STEP, t.LON0 + (column + 0.5) * t.LON_STEP


HOME = centre(t.square_at(*SPOT))


class DepthWords(unittest.TestCase):
    def test_words(self):
        for text, depth in (("ความสูงระดับข้อเท้า", 1), ("น้ำท่วมถึงตาตุ่ม", 1), ("สูงประมาณหน้าแข้ง", 2), ("ท่วมครึ่งแข้ง", 2),
                            ("30 ซม. (หัวเข่า)", 3), ("น้ำเลยเข่าแล้ว", 3), ("ระดับสูงกว่าเอว", 4), ("น้ำท่วม", 0), ("", 0)):
            self.assertEqual(t.depth_word(text), depth, text)

    def test_deepest_word_wins(self):
        self.assertEqual(t.depth_word("หน้าบ้านท่วมถึงข้อเท้า กลางซอยท่วมถึงเข่า"), 3)

    def test_not_reached_does_not_count(self):
        for text in ("ท่วมไม่ถึงเข่า", "น้ำสูงเกือบถึงหัวเข่า", "ระดับน้ำต่ำกว่าเข่า", "สูงเกือบระดับเอว", "น้ำท่วมใต้เข่า"):
            self.assertEqual(t.depth_word(text), 0, text)
        self.assertEqual(t.depth_word("ท่วมถึงหน้าแข้งแต่ไม่ถึงเข่า"), 2)
        self.assertEqual(t.depth_word("น้ำไม่ลด ความสูงระดับหน้าแข้ง"), 2)  # the "not" belongs to another word

    def test_other_meanings_do_not_count(self):
        for text in ("ล้มสูงมากหัวเข่าแตก", "น้ำท่วม แข้งเขตแล้ว", "ท่วมเอวัง", "รองเท้าหาย"):
            self.assertEqual(t.depth_word(text), 0, text)


class Grid(unittest.TestCase):
    def test_squares_are_100_metres(self):
        self.assertAlmostEqual(t.LAT_STEP * 110_637, 100, 0)  # metres in a degree at 13.75 N
        self.assertAlmostEqual(t.LON_STEP * 108_149, 100, 0)

    def test_centre_goes_back_to_its_square(self):
        for square in (0, t.COLUMNS - 1, t.COLUMNS, t.square_at(*SPOT), t.ROWS * t.COLUMNS - 1):
            self.assertEqual(t.square_at(*centre(square)), square)

    def test_around_is_a_circle_and_stays_in_the_grid(self):
        square = 200 * t.COLUMNS + 300
        self.assertEqual({s for s, _ in t.around(30050, 20050, 100)},
                         {square, square - 1, square + 1, square - t.COLUMNS, square + t.COLUMNS})
        self.assertEqual({s for s, _ in t.around(50, 50, 100)}, {0, 1, t.COLUMNS})


class Inputs(unittest.TestCase):
    CUTOFF = "2024-05-01"

    def make(self, floods, others, roads=()):
        return t.make_places(floods, Counter(others), list(roads), self.CUTOFF)

    def test_counts_by_distance_and_age(self):
        floods = [("2024-04-30", *HOME, 1), ("2023-05-01", *north(150, HOME), 3), ("2023-04-30", *north(400, HOME), 4)]
        places = self.make(floods, {("2024-04-30", *HOME): 5})
        i = places["squares"].index(t.square_at(*HOME))
        self.assertEqual([places["past"][r][i] for r in t.RADII], [1, 2, 3, 3])
        self.assertEqual([places["recent"][r][i] for r in t.RADII], [1, 2, 2, 2])
        self.assertEqual(places["columns"]["deepest200"][i], 3)
        self.assertAlmostEqual(places["columns"]["others100"][i], 1.791759, 5)

    def test_deepest_word_is_not_just_the_last_one(self):
        places = self.make([("2024-01-01", *HOME, 3), ("2024-02-01", *HOME, 1)], {})
        self.assertEqual(places["columns"]["deepest200"], [3])

    def test_share_of_flood_reports_is_pulled_to_the_average(self):
        far = north(3000, HOME)
        places = self.make([("2024-01-01", *HOME, 0)] * 4 + [("2022-01-01", *HOME, 0)],  # the old one doesn't count
                           {("2024-01-01", *HOME): 16, ("2024-01-01", *far): 20, ("2022-01-01", *far): 9})
        self.assertEqual([round(v, 6) for v in places["columns"]["share500"]],  # on average 4 of 40 are floods
                         [round((4 + 20 * 0.1) / 40, 6), round((0 + 20 * 0.1) / 40, 6)])

    def test_nothing_from_the_cutoff_on_changes_an_input_or_adds_a_place(self):
        floods = [("2024-04-30", *HOME, 1), ("2022-07-01", *north(700, HOME), 0)]
        others = {("2024-04-01", *HOME): 2, ("2023-01-01", *north(300, HOME)): 60}
        line = [t.to_metres(*north(400, HOME))]
        now = self.make(floods, others, [(["2023-06-01"], line)])
        later = self.make(
            floods + [("2024-05-01", *HOME, 4)] * 150 + [("2025-01-01", *north(100, HOME), 4)],
            # 150 later floods or 200 other later reports on one point must not turn it into an office pin either
            {**others, ("2024-05-01", *HOME): 200, ("2024-05-01", *north(300, HOME)): 200, ("2024-06-01", *north(900, HOME)): 9},
            [(["2023-06-01", "2024-05-01"], line), (["2024-05-01"], [t.to_metres(*HOME)])])
        self.assertEqual(now, later)
        self.assertAlmostEqual(now["columns"]["road"][now["squares"].index(t.square_at(*HOME))], 0.4, 2)

    def test_a_point_with_very_many_reports_is_left_out(self):
        places = self.make([("2024-01-01", *HOME, 1)], {("2024-01-01", *HOME): 99, ("2024-01-01", *north(1000, HOME)): 1})
        self.assertEqual(places["squares"], [t.square_at(*north(1000, HOME))])
        self.assertEqual(places["past"][1000], [0])

    def test_answer_is_the_season_only_and_can_leave_days_out(self):
        places = self.make([], {("2024-01-01", *HOME): 1})

        def answer(day, spot=HOME, *leave_out):
            return t.answers(places, [(day, *spot, 0)], 2024, *leave_out)
        self.assertEqual([answer(d) for d in ("2024-04-30", "2024-05-01", "2024-10-31", "2024-11-01", "2025-06-01")],
                         [[0], [1], [1], [0], [0]])
        self.assertEqual(answer("2024-06-01", north(99, HOME)), [1])
        self.assertEqual(answer("2024-06-01", north(101, HOME)), [0])
        self.assertEqual(answer("2024-10-12", HOME, ("2024-09-20", "2024-10-12")), [0])
        self.assertEqual(answer("2024-10-13", HOME, ("2024-09-20", "2024-10-12")), [1])


    def test_the_big_flood_starts_on_20_september_and_ends_on_12_october(self):
        places = self.make([], {("2024-01-01", *HOME): 1})
        days = ("2026-09-19", "2026-09-20", "2026-10-12", "2026-10-13")
        self.assertEqual([t.answers(places, [(d, *HOME, 0)], 2026, t.BIG_FLOOD) for d in days], [[1], [0], [0], [1]])


class Verdict(unittest.TestCase):
    WET = [0, 0, 1, 1]
    RIGHT, HALF, WRONG = [1, 2, 3, 4], [1, 3, 2, 4], [4, 3, 2, 1]  # AUC 1, 0.75 and 0

    def verdict(self, model, count200, count500):
        # The 12-month counts are perfect on purpose: using them by mistake would change every result.
        places = {"squares": [0, 1, 2, 3], "past": {200: count200, 500: count500}, "recent": {200: self.RIGHT, 500: self.RIGHT}}
        return t.compare(places, self.WET, model)

    def test_the_model_must_beat_both_counts(self):
        self.assertTrue(self.verdict(self.RIGHT, self.HALF, self.WRONG)["modelWins"])
        self.assertFalse(self.verdict(self.HALF, self.RIGHT, self.WRONG)["modelWins"])
        self.assertFalse(self.verdict(self.HALF, self.WRONG, self.RIGHT)["modelWins"])
        self.assertFalse(self.verdict(self.HALF, self.HALF, self.WRONG)["modelWins"])  # equal is not a win

    def test_counts_are_all_past_reports(self):
        result = self.verdict(self.RIGHT, self.HALF, self.WRONG)
        self.assertEqual((result["aucModel"], result["aucCount200"], result["aucCount500"]), (1, 0.75, 0))


class Scores(unittest.TestCase):
    def test_auc_with_ties(self):
        self.assertEqual(t.auc([1, 1, 1, 1], [1, 0, 1, 0]), 0.5)
        self.assertEqual(t.auc([3, 2, 1], [1, 1, 0]), 1)
        self.assertEqual(t.auc([0, 0, 1, 2], [0, 1, 0, 1]), 0.625)  # wins 2 of 4 pairs, ties 1, loses 1
        rng = random.Random(1)
        scores, wet = [rng.randrange(5) for _ in range(60)], [rng.randrange(2) for _ in range(60)]
        pairs = [(a > b) + (a == b) / 2 for a, x in zip(scores, wet) if x for b, y in zip(scores, wet) if not y]
        self.assertAlmostEqual(t.auc(scores, wet), sum(pairs) / len(pairs))

    def test_drawing_an_area_twice_is_the_same_as_having_it_twice(self):
        scores, wet, blocks = [1, 2, 2, 3], [0, 1, 0, 1], [0, 0, 1, 1]
        self.assertEqual(t.group_auc(t.groups_of(scores, wet, blocks), {0: 2, 1: 1}),
                         t.auc(scores + scores[:2], wet + wet[:2]))

    def test_levels(self):
        self.assertEqual(t.levels([0.125, 0.13, 0.37, 0.375, 0.25]), [0, 1, 1, 2, 1])


class Models(unittest.TestCase):
    def test_logistic_finds_the_known_answer(self):
        # Half the places at 0 and three quarters at 1 flood. Enough places to make the penalty tiny.
        columns = {"recent100": [0.0] * 20000 + [1.0] * 20000}
        model = t.fit_logistic(columns, [0, 1] * 10000 + [1, 1, 1, 0] * 5000, ["recent100"])
        low, high = t.chances(model, {"recent100": [0.0, 1.0]})
        self.assertAlmostEqual(low, 0.5, 2)
        self.assertAlmostEqual(high, 0.75, 2)

    def test_trees_learn_a_rule_that_needs_two_inputs(self):
        rows = [(float(a), float(b)) for a in (0, 1) for b in (0, 1) for _ in range(100)]
        columns = {"recent100": [a for a, _ in rows], "road": [b for _, b in rows]}
        wet = [int(a == b == 1) for a, b in rows]
        model = json.loads(json.dumps(t.fit_trees(columns, wet, list(columns), 2, 40, min_leaf=20)))
        dry, one, both = t.chances(model, {"recent100": [0.0, 1.0, 1.0], "road": [0.0, 0.0, 1.0]})
        self.assertLess(max(dry, one), 0.1)
        self.assertGreater(both, 0.8)


class Export(unittest.TestCase):
    MODEL = {"type": "logistic", "intercept": -3, "inputs": [{"name": "past100", "mean": 0, "scale": 1, "weight": 2}]}

    def test_only_allowed_fields_and_the_right_totals(self):
        far = north(5000, HOME)
        # The deepest report isn't the last one.
        floods = [("2021-12-05", *HOME, 1)] + [("2024-06-01", *HOME, 3)] * 70 + [("2024-07-01", *HOME, 1), ("2025-05-01", *HOME, 4)]
        others = Counter({("2025-04-29", *HOME): 1, ("2025-04-30", *far): 1, ("2025-05-01", *north(9000, HOME)): 1})
        data = json.loads(json.dumps(t.make_export(floods, others, [], self.MODEL, "2025-05-01")))
        self.assertEqual(set(data), {"lat0", "lon0", "latStep", "lonStep", "firstYear", "from", "to", "filled", "squares"})
        self.assertEqual((data["from"], data["to"]), ("2021-12-05", "2025-04-30"))
        self.assertRegex("".join(data["filled"] + data["squares"]), r"\A[\w-]*\Z")
        row, column = divmod(t.square_at(*HOME), t.COLUMNS)
        facts = 3, [2021, 2024], 72
        found = t.read_squares(data)
        self.assertEqual(found.pop((row, column)), (2, *facts))
        self.assertEqual(found.pop(divmod(t.square_at(*far), t.COLUMNS)), (0, 0, [], 0))
        # Squares next door where nobody reported anything: the same facts, but never a level.
        self.assertLessEqual(len(found), 4)
        self.assertGreater(len(found), 0)
        for (r, c), square in found.items():
            self.assertEqual(abs(r - row) + abs(c - column), 1)
            self.assertEqual(square, (t.LEVEL_NONE, *facts))

    def test_a_square_without_its_own_reports_does_not_move_the_average(self):
        far = north(5000, HOME)
        others = Counter({("2025-04-01", *HOME): 1, ("2025-04-01", *far): 1})
        # 60 m above the centre: in the square above, and within 100 m of both centres.
        near = north(60, HOME)
        with_level = {k for k, v in t.read_squares(t.make_export(
            [("2024-06-01", *near, 0)], others, [], self.MODEL, "2025-05-01")).items() if v[0] != t.LEVEL_NONE}
        self.assertEqual(with_level, {divmod(t.square_at(*spot), t.COLUMNS) for spot in (HOME, near, far)})

    def test_years_that_do_not_fit_stop_the_export(self):
        for day, fits in (("2026-12-31", True), ("2027-01-01", False)):
            others = Counter({(day, *HOME): 1})
            if fits:
                self.assertEqual(t.make_export([], others, [], self.MODEL, "2027-02-01")["to"], day)
            else:
                with self.assertRaisesRegex(SystemExit, "2021 to 2026"):
                    t.make_export([], others, [], self.MODEL, "2027-02-01")


class WholeRun(unittest.TestCase):
    """Made-up reports for 2022 to 2026 in monthly files with the real column names."""

    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.folder = Path(folder.name)
        cls.raw = cls.folder / "raw"
        cls.raw.mkdir()
        rng = random.Random(1)
        cls.spots = [(13.7 + rng.random() / 20, 100.5 + rng.random() / 20) for _ in range(150)]
        for year in range(2022, 2027):
            for month in range(4, 12):
                rows = []
                for i, (lat, lon) in enumerate(cls.spots):
                    flood = rng.random() < (0.2 if i < 40 else 0.01)
                    rows.append([f"{year}-{month:02}-{rng.randint(1, 28):02} 10:00:00", lat, lon, flood])
                cls.save(f"{year}-{month:02}", rows)

    @classmethod
    def save(cls, month, rows):
        with gzip.open(cls.raw / f"bangkok_{month}.csv.gz", "wt", encoding="utf-8", newline="") as f:
            out = csv.writer(f)
            out.writerow(["ticket_id", "type", "comment", "coords", "address", "province", "timestamp", "problemtype_tag"])
            for time, lat, lon, flood in rows:
                out.writerow(["SECRET-ID", t.FLOOD_TAG if flood else "ถนน", "SECRET 0800000000 ท่วมถึงเข่า", f"{lon},{lat}",
                              "SECRET ROAD", "กรุงเทพมหานคร", time, ""])

    def run_script(self, *command):
        paths = [self.folder / name for name in ("model.json", "result.json", "export.json")]
        with redirect_stdout(io.StringIO()) as out:
            t.main([str(self.raw), *command], *paths, roads=[])
        return out.getvalue(), paths

    def test_the_locks_in_order(self):
        printed, (model, result, export) = self.run_script()
        first = model.read_text()
        self.assertNotIn("SECRET", printed + first)
        self.assertFalse(result.exists())
        with self.assertRaises(SystemExit):
            self.run_script("--export")  # not before the final test

        # Other 2026 reports, and even a broken 2026 file, change nothing in training: it's never opened.
        july = self.raw / "bangkok_2026-07.csv.gz"
        kept = july.read_bytes()
        july.write_bytes(b"not a gzip file")
        self.assertEqual(self.run_script()[0], printed)
        self.assertEqual(model.read_text(), first)
        july.write_bytes(kept)

        for month in range(5, 11):  # no test on half a season
            path = self.raw / f"bangkok_2026-{month:02}.csv.gz"
            path.rename(self.folder / "away")
            with self.assertRaisesRegex(SystemExit, path.name):
                self.run_script("--final-test")
            (self.folder / "away").rename(path)
        self.assertFalse(result.exists())

        self.run_script("--final-test")
        self.check_model(json.loads(first))
        self.check_final_test(json.loads(first), json.loads(result.read_text()))
        for command in (["--final-test"], []):  # once, and no new model after it
            with self.assertRaises(SystemExit):
                self.run_script(*command)
        self.assertEqual(model.read_text(), first)

        self.check_export(json.loads(first), result, export)

    def check_model(self, saved):
        """Work everything out again: choose on 2025 with 2023 and 2024 only, then fit on all three years."""
        reports = t.read_reports(self.raw, "2025-11-01")
        *learn, tune = years = [t.make_year(*reports, [], year) for year in (2023, 2024, 2025)]
        again = {name: t.auc(t.chances(t.fit(recipe, learn), tune["columns"]), tune["flooded"])
                 for name, recipe in t.RECIPES.items()}
        self.assertEqual(saved["tuning"]["aucByRecipe"], {name: round(a, 4) for name, a in again.items()})
        self.assertEqual(saved["recipe"], max(again, key=again.get))
        self.assertNotIn(saved["recipe"], (list(again)[0], list(again)[-1]))  # else this test proves little
        recipe = t.RECIPES[saved["recipe"]]
        self.assertEqual(saved["model"], t.fit(recipe, years))
        self.assertNotEqual(saved["model"], t.fit(recipe, learn))
        counts = {r: t.auc(tune["past"][r], tune["flooded"]) for r in (200, 500)}
        self.assertNotEqual(counts[200], counts[500])
        better = max(counts, key=counts.get)
        self.assertEqual(saved["ifModelLoses"], {"count": better, "model": t.fit(("logistic", [f"past{better}"]), years)})

    def check_final_test(self, saved, result):
        floods, others = t.read_reports(self.raw, "2026-11-01")
        places = t.make_places(floods, others, [], "2026-05-01")
        for part, left_out in (("wholeSeason", None), ("withoutBigFlood", ("2026-09-20", "2026-10-12"))):
            wet = t.answers(places, floods, 2026, left_out)
            own, other = (t.auc(t.chances(m, places["columns"]), wet) for m in (saved["model"], saved["ifModelLoses"]["model"]))
            self.assertEqual(result[part]["aucModel"], round(own, 4))
            self.assertNotEqual(round(own, 4), round(other, 4))
            self.assertEqual(result[part]["flooded"], sum(wet))
            for r in (200, 500):
                self.assertEqual(result[part][f"aucCount{r}"], round(t.auc(places["past"][r], wet), 4))
        self.assertGreater(result["wholeSeason"]["flooded"], result["withoutBigFlood"]["flooded"])

    def check_export(self, saved, result, export):
        reports = t.read_reports(self.raw)
        texts = {}
        for wins, model in ((True, saved["model"]), (False, saved["ifModelLoses"]["model"])):
            result.write_text(json.dumps({"wholeSeason": {"modelWins": wins}}))
            self.run_script("--export")
            texts[wins] = export.read_text()
            self.assertEqual(json.loads(texts[wins]), t.make_export(*reports, [], model, "2026-12-01"))
            self.assertNotRegex(texts[wins], "SECRET|0800000000|[\u0e00-\u0e7f]")
            self.assertRegex(json.loads(texts[wins])["to"], "2026-11-..")
        self.assertNotEqual(texts[True], texts[False])

    def test_unknown_commands_do_nothing(self):
        for command in (["--final"], ["--dry-run"], ["--final-test", "x"]):
            with self.assertRaises(SystemExit):
                self.run_script(*command)

    def test_the_same_report_sent_twice_in_a_day_counts_once_and_other_provinces_are_out(self):
        path = self.folder / "bangkok_2024-06.csv.gz"
        rows = [["2024-06-01 10:00:00", *HOME, True], ["2024-06-01 10:05:00", *HOME, True],
                ["2024-06-02 10:00:00", *HOME, True], ["2024-06-03 10:00:00", 15.0, 100.5, True]]
        raw, WholeRun.raw = self.raw, self.folder
        try:
            self.save("2024-06", rows)
        finally:
            WholeRun.raw = raw
        floods, others = t.read_month(path)
        self.assertEqual([(day, depth) for day, _, _, depth in floods], [("2024-06-01", 3), ("2024-06-02", 3)])
        self.assertFalse(others)
        self.assertEqual(len(t.read_month(path, "2024-06-02")[0]), 1)


if __name__ == "__main__":
    unittest.main()
