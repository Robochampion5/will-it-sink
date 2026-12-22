import unittest

from backtest_depth import backtest, deepest_by_road_name, load_flood_days, plan_worst


class PlanWorst(unittest.TestCase):
    ROADS = {
        "a|x": [("2024-01-01", 10.0), ("2024-01-03", 10.0)],
        "b|x": [("2024-01-02", 30.0), ("2024-01-03", 50.0)],
        "b|y": [("2024-01-01", 90.0)],
    }

    def test_few_records_use_the_same_road_elsewhere_but_no_other_road(self):
        self.assertEqual(plan_worst("a|x", 10, 2, deepest_by_road_name(self.ROADS)), 50)
        self.assertEqual(plan_worst("a|x", 10, 4, deepest_by_road_name(self.ROADS)), 50)

    def test_5_records_use_only_their_own(self):
        self.assertEqual(plan_worst("a|x", 10, 5, deepest_by_road_name(self.ROADS)), 10)

    def test_never_uses_the_same_day_or_later(self):
        floods = deepest_by_road_name(self.ROADS)
        self.assertEqual(plan_worst("a|x", 10, 1, floods, before="2024-01-03"), 30)
        self.assertEqual(plan_worst("a|x", 10, 1, floods, before="2024-01-02"), 10)

    def test_real_floods(self):
        result = backtest(load_flood_days())
        self.assertEqual((result["roads"], result["flood_days"]), (185, 1369))
        self.assertEqual((result["3_or_more"]["cases"], result["3_or_more"]["deeper_than_guess"]["10"]), (950, 5))
        self.assertEqual((result["1_or_2"]["cases"], result["1_or_2"]["deeper_than_guess"]["15"]), (234, 1))


if __name__ == "__main__":
    unittest.main()
