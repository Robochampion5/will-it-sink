import csv
import io
import json
import math
import random
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import date, timedelta
from pathlib import Path

import train_outlook as t
from fetch_forecast_rain import HOURS

DRY = [0.0] * 24


def tree(split=1.0):
    """A made-up model that says 80% when ln(1 + rain) is at least `split`."""
    return {"type": "tree", "alertLevel": 0.5,
            "tree": {"feature": "rain", "below": split, "yes": {"chance": 0.1}, "no": {"chance": 0.8}}}


def day(rain_mm, flooded, name="2026-06-01"):
    return {"date": name, "rainMm": rain_mm, "features": {"rain": math.log1p(rain_mm)}, "flooded": flooded}


class Features(unittest.TestCase):
    def test_values(self):
        today = [0.0] * 24
        today[5], today[13], today[20] = 1.0, 2.0, 1.0
        f = t.features("2024-01-01", today, [0.5] * 24)
        self.assertAlmostEqual(f["rain"], math.log(5))
        self.assertAlmostEqual(f["peak"], math.log(3))
        self.assertAlmostEqual(f["late"], 0.75)
        self.assertEqual(f["wetHours"], 3)
        self.assertAlmostEqual(f["before"], math.log(13))
        self.assertAlmostEqual(f["seasonCos"], 1)
        self.assertEqual(t.features("2024-01-01", DRY, DRY)["late"], 0)

    def test_later_days_change_nothing(self):
        rain = {f"2024-06-0{i}": [float(i)] * 24 for i in range(1, 7)}
        later = {d: hours if d <= "2024-06-03" else [99.0] * 24 for d, hours in rain.items()}
        dates = ["2024-06-02", "2024-06-03"]
        self.assertEqual(t.make_days(rain, set(), dates), t.make_days(later, set(), dates))

    def test_measured_rain_in_the_flood_file_is_never_read(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "floods.csv"
            head = "date,date_end_if_multi_day_report,rain_mm\n"
            path.write_text(head + "2024-06-01,,57\n")
            one = t.read_floods(path)
            path.write_text(head + "2024-06-01,,0\n")
            self.assertEqual(one, t.read_floods(path))
            self.assertEqual(one, ({"2024-06-01"}, set(), "2024-06-01"))


class UsableDays(unittest.TestCase):
    RAIN = {f"2024-06-{i:02}": DRY for i in range(1, 11)}

    def test_first_day_has_no_day_before_and_days_after_the_last_record_are_unknown(self):
        self.assertEqual(t.usable_dates(self.RAIN, set(), "2024-06-04", [2024]), ["2024-06-02", "2024-06-03", "2024-06-04"])

    def test_missing_hours_remove_the_day_and_the_day_that_needs_it(self):
        rain = {**self.RAIN, "2024-06-03": [None] + [0.0] * 23}
        self.assertEqual(t.usable_dates(rain, set(), "2024-06-05", [2024]), ["2024-06-02", "2024-06-05"])

    def test_every_day_of_a_multi_day_report_is_out_even_with_a_single_day_flood(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "floods.csv"
            path.write_text("date,date_end_if_multi_day_report\n2024-06-03,2024-06-05\n2024-06-04,\n2024-06-06,\n")
            flooded, multi, last = t.read_floods(path)
        self.assertEqual(multi, {"2024-06-03", "2024-06-04", "2024-06-05"})
        self.assertEqual(t.usable_dates(self.RAIN, multi, last, [2024]), ["2024-06-02", "2024-06-06"])

    def test_only_the_asked_years(self):
        self.assertEqual(t.usable_dates(self.RAIN, set(), "2024-06-10", [2025]), [])


class Models(unittest.TestCase):
    def test_logistic_finds_the_known_answer(self):
        # Half the days at x=0 and three quarters at x=1 flood: chances must match with almost no penalty.
        days = [{"features": {"rain": x}, "flooded": f} for x, f in
                [(0, 0), (0, 1), (0, 0), (0, 1), (1, 1), (1, 1), (1, 1), (1, 0)]]
        model = t.fit_logistic(days, ["rain"], 1e-9)
        self.assertAlmostEqual(t.chance(model, {"rain": 0}), 0.5, 4)
        self.assertAlmostEqual(t.chance(model, {"rain": 1}), 0.75, 4)

    def test_tree_splits_where_floods_start(self):
        days = [{"features": {"rain": x}, "flooded": x >= 6} for x in range(12)]
        model = t.fit_tree(days, ["rain"], depth=1, min_days=3)
        self.assertEqual(model["tree"]["below"], 5.5)
        self.assertEqual(t.chance(model, {"rain": 0}), 0.125)  # (0 + 1) / (6 + 2)
        self.assertEqual(t.chance(model, {"rain": 9}), 0.875)

    def test_alert_level_is_the_lowest_with_half_flooded_and_ten_days(self):
        self.assertEqual(t.pick_alert_level([(0.9, True)] * 5 + [(0.6, False)] * 5 + [(0.3, False)] * 5), 0.6)
        self.assertIsNone(t.pick_alert_level([(0.9, True)] * 9))
        self.assertIsNone(t.pick_alert_level([(0.9, False)] * 20))


class Gate(unittest.TestCase):
    def test_a_tie_at_the_cutoff_helps_the_baseline(self):
        days = [day(5, False, "a"), day(5, True, "b"), day(1, False, "c")]
        self.assertEqual([d["date"] for d in t.rainiest(days, 1)], ["b"])

    def test_same_number_of_alert_days_and_strictly_more_floods_to_win(self):
        days = [day(30, True), day(10, True), day(0, True), day(0, False)]
        result = t.compare(days, tree())
        self.assertEqual(result["model"], {"alertDays": 2, "caught": 2, "missed": 1, "falseAlarms": 0})
        self.assertEqual(result["model"], result["rainCutoff"])
        self.assertFalse(result["modelWins"])  # equal is not a win

    def test_model_wins_when_it_catches_more(self):
        dry_flood = {**day(0, True), "features": {"rain": 9}}
        result = t.compare([dry_flood, day(1, False)], tree())
        self.assertTrue(result["modelWins"])

    def test_heavy_rain_always_alerts(self):
        result = t.compare([day(20, True), day(19.9, False)], tree(99))
        self.assertEqual(result["model"]["alertDays"], 1)

    def test_no_alert_level_means_only_the_20_mm_rule(self):
        self.assertEqual(t.compare([day(19, True), day(25, True)], {**tree(), "alertLevel": None})["model"]["alertDays"], 1)


class WholeRun(unittest.TestCase):
    """Made-up rain and floods for 2022 to 2026, never the real ones."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.paths = {name: Path(folder.name) / name for name in ("rain", "floods", "model", "result")}
        self.write()

    def write(self, change_2026=False):
        rng = random.Random(1)
        rain, floods = [], []
        for i in range((date(2026, 3, 31) - date(2022, 1, 1)).days + 1):
            name = (date(2022, 1, 1) + timedelta(i)).isoformat()
            mm = round(rng.choice([0, 0, 1, 3, 8, 30]) * rng.random(), 1)
            flooded = rng.random() < mm / 20
            if change_2026 and name >= "2026":
                mm, flooded = 50.0, not flooded
            rain.append([name, mm] + [0.0] * 15 + [mm] + [0.0] * 8)
            if flooded or name == "2026-03-31":
                floods.append([name, ""])
        for path, head, rows in ((self.paths["rain"], ["date", "daily_sum_mm", *HOURS], rain),
                                 (self.paths["floods"], ["date", "date_end_if_multi_day_report"], floods)):
            with open(path, "w", newline="") as f:
                csv.writer(f).writerows([head, *rows])

    def run_script(self, *flags):
        with redirect_stdout(io.StringIO()) as out:
            t.main(flags, self.paths["rain"], self.paths["floods"], self.paths["model"], self.paths["result"])
        return out.getvalue()

    def test_2026_never_changes_the_model_or_what_is_printed(self):
        printed, model = self.run_script(), self.paths["model"].read_text()
        self.write(change_2026=True)
        self.assertEqual(self.run_script(), printed)
        self.assertEqual(self.paths["model"].read_text(), model)
        self.assertFalse(self.paths["result"].exists())

    def test_saved_examples_can_be_worked_out_again(self):
        self.run_script()
        model = json.loads(self.paths["model"].read_text())
        self.assertEqual(len(model["examples"]), 5)
        for e in model["examples"]:
            self.assertLess(e["date"], "2026")
            again = t.chance(model, t.features(e["date"], e["hourlyMm"], e["hourlyMmDayBefore"]))
            self.assertAlmostEqual(again, e["chance"], 4)

    def test_final_test_needs_its_flag_and_runs_once(self):
        self.run_script()
        self.run_script("--final-test")
        result = json.loads(self.paths["result"].read_text())
        self.assertEqual(result["days"], 90)
        self.assertEqual(result["model"]["alertDays"], result["rainCutoff"]["alertDays"])
        self.assertEqual(sum(band["days"] for band in result["calibration"]), 90)
        with self.assertRaises(SystemExit):
            self.run_script("--final-test")


if __name__ == "__main__":
    unittest.main()
