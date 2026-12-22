"""Save past rain FORECASTS for Bangkok, hour by hour.

Source: Open-Meteo's historical forecast archive, the first hours of each model run joined
together. It is not measured rain. The app asks the same place from Open-Meteo's live forecast.
Replies are saved in data/cache/. Hours the archive doesn't have stay empty, never 0.
Needs only the Python standard library.

Run: python3 scripts/fetch_forecast_rain.py
Writes: data/raw/bangkok-forecast-rain.csv, one row per day. h13 is the rain from 12:00 to 13:00,
because Open-Meteo gives each hour the rain of the hour before it.
"""
import csv
import json
import time
import urllib.parse
import urllib.request

from backtest_depth import ROOT

OUT = ROOT / "data/raw/bangkok-forecast-rain.csv"
CACHE = ROOT / "data/cache"
API = "https://historical-forecast-api.open-meteo.com/v1/forecast"
FIRST, LAST = "2022-01-01", "2026-10-02"  # the archive's start, and the last flood record
HOURS = [f"h{hour:02}" for hour in range(24)]


def fetch_year(year):
    path = CACHE / f"forecast-rain-{year}.json"
    if not path.exists():
        query = urllib.parse.urlencode({
            "latitude": 13.75, "longitude": 100.5, "timezone": "Asia/Bangkok",
            "hourly": "precipitation", "daily": "precipitation_sum",
            "start_date": max(FIRST, f"{year}-01-01"), "end_date": min(LAST, f"{year}-12-31"),
        })
        request = urllib.request.Request(f"{API}?{query}", headers={"User-Agent": "rain-data-script/1.0"})
        with urllib.request.urlopen(request, timeout=60) as reply:
            data = json.loads(reply.read())
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data), encoding="utf-8")
        time.sleep(2)
    return json.loads(path.read_text(encoding="utf-8"))


def to_rows(reply):
    """Return one row per day: date, the archive's own daily sum, then 24 hours. No value stays None."""
    hours = dict(zip(reply["hourly"]["time"], reply["hourly"]["precipitation"]))
    return [
        [day, total] + [hours.get(f"{day}T{hour:02}:00") for hour in range(24)]
        for day, total in zip(reply["daily"]["time"], reply["daily"]["precipitation_sum"])
    ]


if __name__ == "__main__":
    rows = [row for year in range(int(FIRST[:4]), int(LAST[:4]) + 1) for row in to_rows(fetch_year(year))]
    with open(OUT, "w", encoding="utf-8", newline="") as f:
        csv.writer(f, lineterminator="\n").writerows([["date", "daily_sum_mm", *HOURS], *rows])
    print(f"{len(rows)} days, {sum(None in row for row in rows)} with missing hours")
