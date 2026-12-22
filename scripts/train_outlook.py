"""Train a small model: the chance that at least one main road in Bangkok floods on a day.

It uses only forecast rain (that day and the day before) and the time of year.
Fixed before looking at any result:
  - Learn from 2022 to 2024. Pick the settings with the lowest log loss on 2025. No refit after that.
  - Alert level: the lowest chance at which at least half of the 2025 days at or above it
    had a flood, with at least 10 such days.
  - The app's rain table, not this model, gives the percentage on screen. On 2025 the table was
    slightly more accurate. The model can only add alerts, and only if it wins the final test.
  - 2026 is locked. Only --final-test reads its floods, and only once.
Final test: alert when the forecast is 20 mm or more, or the model reaches its alert level.
The model wins only if it catches more flood days than the same number of rainiest days.
Needs only the Python standard library.

Run: python3 scripts/train_outlook.py
Writes: public/data/outlook-model.json
Then once: python3 scripts/train_outlook.py --final-test
Writes: data/outlook-final-test.json
"""
import csv
import json
import math
import re
import sys
from datetime import date, timedelta

from backtest_depth import ROOT, SOURCE as FLOODS
from build_roads import read_csv
from fetch_forecast_rain import HOURS, OUT as RAIN

ODDS = ROOT / "data/raw/bangkok-flood-odds-by-forecast-rain.csv"
MODEL = ROOT / "public/data/outlook-model.json"
RESULT = ROOT / "data/outlook-final-test.json"
TRAIN_YEARS, TUNE_YEAR, TEST_YEAR = (2022, 2023, 2024), 2025, 2026
HEAVY_MM = 20
MIN_ALERT_DAYS = 10

MEANING = {
    "rain": "ln(1 + the day's forecast rain in mm). Rain is the sum of the 24 hourly values, rounded to 0.1",
    "seasonSin": "sin(2 * pi * days since 1 January / 365.25)",
    "seasonCos": "cos(2 * pi * days since 1 January / 365.25)",
    "before": "ln(1 + forecast rain of the day before in mm), summed the same way",
    "peak": "ln(1 + the highest hourly value of the day in mm)",
    "late": "share of the day's rain in the hourly values 13:00 to 23:00, 0 if there is no rain",
    "wetHours": "number of hourly values of 0.1 mm or more",
}
SEASON = ["seasonSin", "seasonCos"]
FEATURE_SETS = (["rain"], ["rain", *SEASON], ["rain", *SEASON, "before"], ["rain", *SEASON, "peak"], list(MEANING))
PENALTIES = (1, 10, 30)
TREES = ((2, 30), (2, 60), (3, 30), (3, 60))  # (questions in a row, fewest days in a leaf)


# --- Days ---

def read_rain(path):
    return {row["date"]: [float(row[h]) if row[h] else None for h in HOURS] for row in read_csv(path)}


def read_floods(path):
    """Return (dates with a single-day record, every date inside a multi-day report, last date recorded)."""
    flooded, multi = set(), set()
    for row in read_csv(path):
        day, end = row["date"], row["date_end_if_multi_day_report"]
        if not end:
            flooded.add(day)
        while end and day <= end:
            multi.add(day)
            day = next_day(day)
    return flooded, multi, max(flooded | multi)


def next_day(day, step=1):
    return (date.fromisoformat(day) + timedelta(step)).isoformat()


def usable_dates(rain, multi, last, years):
    """Days with a full forecast for the day and the day before, and a known answer."""
    def full(day):
        return None not in rain.get(day, [None])
    return [d for d in sorted(rain) if int(d[:4]) in years and d <= last and d not in multi
            and full(d) and full(next_day(d, -1))]


def day_mm(hours):
    return round(sum(hours), 1)


def features(day, hours, hours_before):
    """hours are Open-Meteo's values stamped 00:00 to 23:00, Bangkok time."""
    mm = day_mm(hours)
    turn = 2 * math.pi * (date.fromisoformat(day).timetuple().tm_yday - 1) / 365.25
    return {
        "rain": math.log1p(mm),
        "seasonSin": math.sin(turn),
        "seasonCos": math.cos(turn),
        "before": math.log1p(day_mm(hours_before)),
        "peak": math.log1p(max(hours)),
        "late": sum(hours[13:]) / sum(hours) if mm else 0,
        "wetHours": sum(h >= 0.1 for h in hours),
    }


def make_days(rain, flooded, dates):
    return [{"date": d, "rainMm": day_mm(rain[d]), "features": features(d, rain[d], rain[next_day(d, -1)]),
             "flooded": d in flooded} for d in dates]


# --- Models ---

def chance(model, values):
    if model["type"] == "tree":
        node = model["tree"]
        while "chance" not in node:
            node = node["yes" if values[node["feature"]] < node["below"] else "no"]
        return node["chance"]
    z = model["intercept"] + sum(f["weight"] * (values[f["name"]] - f["mean"]) / f["scale"] for f in model["features"])
    return 1 / (1 + math.exp(-z))


def solve(a, b):
    """Solve a * x = b by elimination."""
    rows = [row + [value] for row, value in zip(a, b)]
    n = len(rows)
    for i in range(n):
        top = max(range(i, n), key=lambda r: abs(rows[r][i]))
        rows[i], rows[top] = rows[top], rows[i]
        for r in range(n):
            if r != i:
                k = rows[r][i] / rows[i][i]
                rows[r] = [x - k * y for x, y in zip(rows[r], rows[i])]
    return [rows[i][n] / rows[i][i] for i in range(n)]


def fit_logistic(days, names, penalty):
    """Logistic regression by Newton's method. The penalty keeps weights small, not the intercept."""
    columns = [[d["features"][name] for d in days] for name in names]
    means = [sum(c) / len(c) for c in columns]
    scales = [math.sqrt(sum((v - m) ** 2 for v in c) / len(c)) for c, m in zip(columns, means)]
    xs = [[1.0] + [(v - m) / s for v, m, s in zip(row, means, scales)] for row in zip(*columns)]
    size = len(names) + 1
    w = [0.0] * size
    for _ in range(25):
        slope = [penalty * w[i] * (i > 0) for i in range(size)]
        curve = [[penalty * (i == j > 0) for j in range(size)] for i in range(size)]
        for x, d in zip(xs, days):
            p = 1 / (1 + math.exp(-sum(a * b for a, b in zip(w, x))))
            for i in range(size):
                slope[i] += (p - d["flooded"]) * x[i]
                for j in range(size):
                    curve[i][j] += p * (1 - p) * x[i] * x[j]
        step = solve(curve, slope)
        w = [a - b for a, b in zip(w, step)]
        if max(map(abs, step)) < 1e-9:
            break
    return {"type": "logistic", "intercept": round(w[0], 6), "features": [
        {"name": n, "meaning": MEANING[n], "mean": round(m, 6), "scale": round(s, 6), "weight": round(k, 6)}
        for n, m, s, k in zip(names, means, scales, w[1:])]}


def spread(floods, n):
    """Gini impurity times the number of days: 0 when all days are alike."""
    return 2 * floods * (n - floods) / n


def fit_tree(days, names, depth, min_days):
    def grow(part, left):
        floods, n = sum(d["flooded"] for d in part), len(part)
        best = (spread(floods, n), None, None)
        for name in names if left else ():
            ordered = sorted((d["features"][name], d["flooded"]) for d in part)
            seen = 0
            for i in range(1, n):
                seen += ordered[i - 1][1]
                low, high = ordered[i - 1][0], ordered[i][0]
                if min_days <= i <= n - min_days and low < high:
                    mixed = spread(seen, i) + spread(floods - seen, n - i)
                    if mixed < best[0] - 1e-9:
                        best = (mixed, name, (low + high) / 2)
        _, name, below = best
        if name is None:
            return {"days": n, "chance": round((floods + 1) / (n + 2), 6)}
        return {"feature": name, "below": below,
                "yes": grow([d for d in part if d["features"][name] < below], left - 1),
                "no": grow([d for d in part if d["features"][name] >= below], left - 1)}
    return {"type": "tree", "features": [{"name": n, "meaning": MEANING[n]} for n in names], "tree": grow(days, depth)}


# --- Scores. pairs: [(chance, flooded), ...] ---

def pairs_of(model, days):
    return [(chance(model, d["features"]), d["flooded"]) for d in days]


def log_loss(pairs):
    return -sum(math.log(p if flooded else 1 - p) for p, flooded in pairs) / len(pairs)


def brier(pairs):
    return sum((p - flooded) ** 2 for p, flooded in pairs) / len(pairs)


def losses(pairs):
    return {"logLoss": round(log_loss(pairs), 4), "brier": round(brier(pairs), 4)}


def pick_alert_level(pairs):
    for level in sorted({math.floor(p * 10_000) / 10_000 for p, _ in pairs}):
        floods = [flooded for p, flooded in pairs if p >= level]
        if len(floods) >= MIN_ALERT_DAYS and sum(floods) * 2 >= len(floods):
            return level
    return None


def calibration(pairs):
    bands = []
    for low, high in ((0, 0.1), (0.1, 0.25), (0.25, 0.5), (0.5, 1.01)):
        part = [pair for pair in pairs if low <= pair[0] < high]
        bands.append({"from": low, "to": min(high, 1), "days": len(part), "floodDays": sum(f for _, f in part),
                      "predicted": round(sum(p for p, _ in part) / len(part), 3) if part else None,
                      "actual": round(sum(f for _, f in part) / len(part), 3) if part else None})
    return bands


def rainiest(days, n):
    """The n rainiest days. When days tie at the cutoff, flood days go first, which helps this side."""
    return sorted(days, key=lambda d: (-d["rainMm"], not d["flooded"]))[:n]


def compare(days, model):
    level = model["alertLevel"]

    def count(alerts):
        caught = sum(d["flooded"] for d in alerts)
        return {"alertDays": len(alerts), "caught": caught, "missed": sum(d["flooded"] for d in days) - caught,
                "falseAlarms": len(alerts) - caught}
    heavy = [d for d in days if d["rainMm"] >= HEAVY_MM]
    alerts = [d for d in days if d["rainMm"] >= HEAVY_MM or (level is not None and chance(model, d["features"]) >= level)]
    result = {"model": count(alerts), "rainCutoff": count(rainiest(days, len(alerts))), "rain20mm": count(heavy)}
    return {**result, "modelWins": result["model"]["caught"] > result["rainCutoff"]["caught"]}


# --- The rain table the app has without a model ---

def bands():
    return [(float(r["forecast_rain_min_mm"]), float(r["forecast_rain_max_mm"] or "inf"), int(r["days"]),
             int(r["days_with_flooded_roads"])) for r in read_csv(ODDS)]


def table_pairs(days):
    return [(next(f / n for low, high, n, f in bands() if low <= d["rainMm"] < high), d["flooded"]) for d in days]


def own_table_pairs(days, learn):
    """The same bands filled from the training years only. The published table already contains the test year."""
    shares = [(low, high, [d["flooded"] for d in learn if low <= d["rainMm"] < high]) for low, high, _, _ in bands()]
    # One made-up flood and one made-up dry day per band, as in the tree, so no chance is exactly 0 or 1.
    return [(next((sum(f) + 1) / (len(f) + 2) for low, high, f in shares if low <= d["rainMm"] < high), d["flooded"])
            for d in days]


def by_band(days):
    """Our days and floods per rain band, next to the published table."""
    rows = []
    for low, high, n, floods in bands():
        part = [d["flooded"] for d in days if low <= d["rainMm"] < high]
        rows.append({"fromMm": low, "days": len(part), "floodDays": sum(part), "tableDays": n, "tableFloodDays": floods})
    return rows


# --- Runs ---

def scores(days, model, learn):
    pairs = pairs_of(model, days)
    return {"days": len(days), "floodDays": sum(d["flooded"] for d in days), **compare(days, model),
            "scoreModel": losses(pairs), "scorePublishedTableWhichIncludesThisYear": losses(table_pairs(days)),
            "scoreRainTableFromTrainYears": losses(own_table_pairs(days, learn)), "calibration": calibration(pairs)}


def write(path, data):
    text = json.dumps(data, indent=2)
    text = re.sub(r"\[[^\[\]{}]*\]", lambda m: " ".join(m[0].split()), text)  # number lists on one line
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text + "\n", encoding="utf-8")


def train(rain, flooded, multi, last):
    """Uses days up to the end of 2025 only: the caller has already removed 2026."""
    learn = make_days(rain, flooded, usable_dates(rain, multi, last, TRAIN_YEARS))
    tune = make_days(rain, flooded, usable_dates(rain, multi, last, [TUNE_YEAR]))
    tried = [(f"logistic, penalty {p}, {' '.join(names)}", fit_logistic(learn, names, p))
             for names in FEATURE_SETS for p in PENALTIES]
    tried += [(f"tree, depth {depth}, at least {n} days", fit_tree(learn, list(MEANING), depth, n)) for depth, n in TREES]
    ranked = [(log_loss(pairs_of(model, tune)), label, model) for label, model in tried]
    print(f"Learned from {len(learn)} days, {sum(d['flooded'] for d in learn)} with a flood. Log loss on {TUNE_YEAR}:")
    for loss, label, _ in ranked:
        print(f"  {loss:.4f}  {label}")
    _, label, model = min(ranked, key=lambda item: item[0])  # the first, simplest one if equal
    level = pick_alert_level(pairs_of(model, tune))
    everything = sorted(((chance(model, d["features"]), d["date"]) for d in learn + tune))
    picks = [everything[round(share * (len(everything) - 1))] for share in (0, 0.5, 0.8, 0.95, 1)]
    model = {
        "version": 1, "predicts": "Chance that at least one main road in Bangkok floods that day",
        "input": "Open-Meteo hourly precipitation in mm, 13.75 N 100.5 E, Asia/Bangkok, hours 00:00 to 23:00",
        "trainYears": list(TRAIN_YEARS), "tuneYear": TUNE_YEAR, "settings": label, "alertLevel": level, **model,
        "examples": [{"date": d, "chance": round(p, 6), "hourlyMm": rain[d], "hourlyMmDayBefore": rain[next_day(d, -1)]}
                     for p, d in picks],
    }
    print(f"Chosen: {label}. Alert level: {level}")
    print(f"{TUNE_YEAR}, the year used for choosing, so this looks better than it is:")
    print(json.dumps(scores(tune, model, learn), indent=2))
    print("2022 to 2025 share of days with a flood, next to the published table's share:")
    for row in by_band(learn + tune):  # shares only: table counts minus ours would hint at the locked year
        print(f"  from {row['fromMm']:g} mm: {row['floodDays'] / row['days']:.3f}"
              f", table {row['tableFloodDays'] / row['tableDays']:.3f}")
    return model


def final_test(rain, flooded, multi, last, model):
    test = make_days(rain, flooded, usable_dates(rain, multi, last, [TEST_YEAR]))
    learn = make_days(rain, flooded, usable_dates(rain, multi, last, TRAIN_YEARS))
    everything = make_days(rain, flooded, usable_dates(rain, multi, last, range(TRAIN_YEARS[0], TEST_YEAR + 1)))
    return {"testYear": TEST_YEAR, "firstDay": test[0]["date"], "lastDay": test[-1]["date"], **scores(test, model, learn),
            "allYearsByForecastRain": by_band(everything)}


def main(flags, rain_path=RAIN, floods_path=FLOODS, model_path=MODEL, result_path=RESULT):
    rain, (flooded, multi, last) = read_rain(rain_path), read_floods(floods_path)
    if "--final-test" in flags:
        if result_path.exists():
            raise SystemExit(f"The final test was already run. See {result_path}")
        result = final_test(rain, flooded, multi, last, json.loads(model_path.read_text(encoding="utf-8")))
        write(result_path, result)
        print(result_path.read_text(encoding="utf-8"))
        return
    locked = f"{TEST_YEAR}-01-01"
    rain = {d: hours for d, hours in rain.items() if d < locked}
    flooded, multi = {d for d in flooded if d < locked}, {d for d in multi if d < locked}
    write(model_path, train(rain, flooded, multi, last))


if __name__ == "__main__":
    main(sys.argv[1:])
