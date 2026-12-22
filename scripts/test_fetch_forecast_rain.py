import unittest

from fetch_forecast_rain import to_rows


class ToRows(unittest.TestCase):
    def test_missing_hours_stay_empty_and_never_become_zero(self):
        times = [f"2022-01-01T{hour:02}:00" for hour in range(23)]  # 23:00 isn't in the reply
        reply = {
            "hourly": {"time": times, "precipitation": [0.5, None] + [0.0] * 21},
            "daily": {"time": ["2022-01-01"], "precipitation_sum": [0.5]},
        }
        self.assertEqual(to_rows(reply), [["2022-01-01", 0.5, 0.5, None] + [0.0] * 21 + [None]])


if __name__ == "__main__":
    unittest.main()
