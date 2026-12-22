"""Train a small model: will a place in Bangkok get a public flood report within 100 m next rainy season?

It predicts reports, not floods: people don't report every flood.
A place is a 100 m square where people had reported ANY problem before 1 May of that year.
The answer is yes if someone reported a flood within 100 m of the square's centre from 1 May to 31 October.
Every input uses only reports, and only road floods, from before that 1 May.
Fixed before looking at any result:
  - Fit on 2023 and 2024. Choose between the recipes below by AUC on 2025, nothing else.
  - Then fit the chosen recipe again on 2023, 2024 and 2025. That saved model is the one tested.
  - 2026 is locked. Only --final-test reads its rainy season, and only once.
  - The model wins only if its AUC on the whole 2026 season beats BOTH simple rules: counting all past
    flood reports within 200 m, and within 500 m. Same places.
  - If it loses, the app's levels come from the better of the two counts on 2025, turned into a chance.
Known before building this: a quick check on 2026 gave about 0.60 for a simple model and 0.59 for
counting within 500 m, so 2026 was not fully unseen.

RAW is the folder with the monthly files from fetch_traffy.py, outside this repo. They hold personal
data: this script keeps only date, position, flood or not, and a depth word, and prints only totals.
Needs only the Python standard library (3.12 or newer).

Run: python3 scripts/train_places.py RAW                     writes data/place-model.json
Once: python3 scripts/train_places.py RAW --final-test       writes data/place-final-test.json
After the test: python3 scripts/train_places.py RAW --export writes public/data/flood-reports.json
Try the export on data before May 2025: python3 scripts/train_places.py RAW --dry-run OUT.json
  It writes one file with the model's levels and OUT.json.count with the count's.

flood-reports.json
  from, to: first and last day of the reports used
  lat0, lon0, latStep, lonStep: row = floor((lat - lat0) / latStep), column = floor((lon - lon0) / lonStep)
  firstYear: the year of the lowest bit in "years". There are 6 bits, so 2021 to 2026
  filled: one text per row. Character k holds columns 6k to 6k+5, lowest bit first: 1 if that square has data.
          A row or column past the end is empty.
  squares: one text per row, the filled squares in column order. Each has 1 character, or 4 if it has flood reports:
          1. level + 4 * depth + 20 if it has flood reports. Level 0 lower, 1 average, 2 higher, 3 none.
             Lower and higher are against the average square where people had already reported something.
             None: nobody reported anything in the square itself, only a flood within 100 m of its centre.
             The model was never tested on such squares, so they have facts but no level
             Depth 0 not said, 1 ankle, 2 shin, 3 knee, 4 waist or deeper
          2. years with a flood report, one bit per year
          3. and 4. number of flood reports within 100 m of the square's centre: 64 * third + fourth
  To find a square, count the filled ones before it in its row and step over them: 4 characters if the first
  one stands for 20 or more, else 1.
  Characters stand for 0 to 63, in the order A-Z a-z 0-9 - _
"""
import csv
import gzip
import json
import math
import random
import re
import sys
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

from backtest_depth import ROOT
from fetch_traffy import outside_repo
from train_outlook import solve, write

MODEL = ROOT / "data/place-model.json"
RESULT = ROOT / "data/place-final-test.json"
EXPORT = ROOT / "public/data/flood-reports.json"
ROADS = ROOT / "public/data/roads.json"
ROAD_LINES = ROOT / "public/data/road-lines.json"

TRAIN_YEARS, TUNE_YEAR, TEST_YEAR = (2023, 2024), 2025, 2026
BIG_FLOOD = ("2026-09-20", "2026-10-12")

FLOOD_TAG = "น้ำท่วม"
PROVINCES = {"กรุงเทพมหานคร", "Bangkok"}
LAT0, LON0, LAT_STEP, LON_STEP = 13.45, 100.3, 0.0009038, 0.0009246  # 100 m each way at Bangkok's latitude
ROWS, COLUMNS = 608, 735  # up to 14.0 N and 100.98 E
RADII = (100, 200, 500, 1000)
OFFICE_PIN = 100  # this many reports on exactly the same point: an office or a default pin, not a real place
ROAD_FAR = 1000
BLOCK = 20  # squares: areas of 2 km are drawn together, because neighbours share reports
DRAWS = 400

INPUTS = {
    **{f"recent{r}": f"ln(1 + flood reports within {r} m in the last 12 months)" for r in RADII},
    **{f"past{r}": f"ln(1 + all past flood reports within {r} m / the average for all places)" for r in RADII},
    "others100": "ln(1 + other reports in the last 12 months, in squares with a centre within 100 m)",
    "others500": "ln(1 + other reports in the last 12 months, in squares with a centre within 500 m)",
    "share500": "flood reports / all reports within 500 m in the last 12 months, pulled to the average by 20 reports",
    "deepest200": "deepest word in a flood report within 200 m in the last 12 months: 0 none, 1 ankle to 4 waist",
    "road": "distance to the nearest main road with a flood record in the last 12 months, in km, 1 at most",
}
RECENT, PAST = [f"recent{r}" for r in RADII], [f"past{r}" for r in RADII]
OTHERS = ["others100", "others500"]
RECIPES = {
    "logistic: recent floods": ("logistic", RECENT),
    "logistic: recent floods, other reports": ("logistic", RECENT + OTHERS),
    "logistic: recent and past floods, other reports": ("logistic", RECENT + PAST + OTHERS),
    "logistic: all inputs": ("logistic", list(INPUTS)),
    "40 trees, 2 questions, all inputs": ("trees", list(INPUTS), 2, 40),
    "40 trees, 3 questions, all inputs": ("trees", list(INPUTS), 3, 40),
}
PENALTY = 10
RATE, MIN_LEAF, BINS = 0.2, 500, 32


# --- Reading reports ---

LEAD = re.compile("ระดับ|ถึง|สูง|ประมาณ|เลย|มิด|เกิน|กว่า|ครึ่ง|เหนือ|ท่วม|ลึก|แค่|เท่า|ราว|[(]")
NOT_REACHED = re.compile(r"(?:ไม่ถึง|เกือบ\S{0,6}|ต่ำกว่า|น้อยกว่า|ใต้|ใกล้\S{0,6})\s*(?:ระดับ|ครึ่ง|กลาง)?\s*$")
HURT = "(?!แตก|เจ็บ|หัก|แพลง|พลิก|เคล็ด|อักเสบ|ถลอก|บวม)"
DEPTH_WORDS = (  # deepest first
    (4, re.compile("เอว(?![\u0e30-\u0e3a\u0e47-\u0e4e])" + HURT)),  # not a part of a longer word
    (3, re.compile("(?:หัว)?เข่า" + HURT)),
    (2, re.compile("(?:หน้า|(?<=ครึ่ง)|(?<=ถึง)|(?<=ระดับ)|(?<=กลาง))แข้ง" + HURT)),  # alone, แข้ง is a common typo of แจ้ง
    (1, re.compile("(?:ข้อเท้า|ตาตุ่ม)" + HURT)),
)


def depth_word(text):
    """1 ankle, 2 shin, 3 knee, 4 waist, 0 if the text doesn't say. "Almost to the knee" doesn't count as knee."""
    for depth, word in DEPTH_WORDS:
        for match in word.finditer(text):
            before = text[max(0, match.start() - 18):match.start()]
            if LEAD.search(before) and not NOT_REACHED.search(before):
                return depth
    return 0


def to_metres(lat, lon):
    return (lon - LON0) / LON_STEP * 100, (lat - LAT0) / LAT_STEP * 100


def square_at(lat, lon):
    return math.floor((lat - LAT0) / LAT_STEP) * COLUMNS + math.floor((lon - LON0) / LON_STEP)


def in_grid(lat, lon):
    return LAT0 <= lat < LAT0 + ROWS * LAT_STEP and LON0 <= lon < LON0 + COLUMNS * LON_STEP


def read_month(path, before=None):
    """Return (floods, others). floods: [(day, lat, lon, depth)]. others: {(day, lat, lon): reports}.

    The same text at the same point on the same day counts once.
    """
    csv.field_size_limit(10**9)
    floods, others, seen = [], Counter(), set()
    with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            day = row["timestamp"][:10]
            if before and day >= before or row["province"].strip() not in PROVINCES:
                continue
            try:
                lon, lat = map(float, row["coords"].split(","))
            except ValueError:
                continue
            flood = FLOOD_TAG in row["type"] or FLOOD_TAG in (row["problemtype_tag"] or "")
            key = day, lat, lon, flood, row["comment"]
            if not in_grid(lat, lon) or key in seen:
                continue
            seen.add(key)
            if flood:
                floods.append((day, lat, lon, depth_word(row["comment"])))
            else:
                others[day, lat, lon] += 1
    return floods, others


def read_reports(raw, before=None):
    """Read reports made before `before`, the first day of a month. Later months aren't even opened."""
    paths = [p for p in sorted(outside_repo(raw).glob("bangkok_*.csv.gz")) if not before or p.name[8:15] < before[:7]]
    if not paths:
        raise SystemExit(f"No monthly files in {raw}")
    floods, others = [], Counter()
    with Pool() as pool:
        for some_floods, some_others in pool.starmap(read_month, [(p, before) for p in paths], chunksize=1):
            floods += some_floods
            others.update(some_others)
    return floods, others


def read_road_floods(roads_path=ROADS, lines_path=ROAD_LINES):
    """Return [(flood days, points along the road at most 50 m apart)], in metres. Roads without a line are left out."""
    lines = json.loads(lines_path.read_text(encoding="utf-8"))
    roads = []
    for road in json.loads(roads_path.read_text(encoding="utf-8")):
        points = set()
        for line in lines.get(road["id"], []):
            line = [to_metres(*point) for point in line]
            for (x1, y1), (x2, y2) in zip(line, line[1:]):
                steps = math.ceil(math.dist((x1, y1), (x2, y2)) / 50) or 1
                points.update((round(x1 + (x2 - x1) * i / steps), round(y1 + (y2 - y1) * i / steps))
                              for i in range(steps + 1))
        if points:
            roads.append(([flood["date"] for flood in road["floods"]], sorted(points)))
    return roads


# --- Places and inputs ---

def around(x, y, radius):
    """Every square with its centre within `radius` of the point, and the distance squared."""
    limit = radius * radius
    for row in range(max(0, math.ceil((y - radius) / 100 - 0.5)), min(ROWS - 1, math.floor((y + radius) / 100 - 0.5)) + 1):
        dy = (row * 100 + 50 - y) ** 2
        for column in range(max(0, math.ceil((x - radius) / 100 - 0.5)),
                            min(COLUMNS - 1, math.floor((x + radius) / 100 - 0.5)) + 1):
            d = dy + (column * 100 + 50 - x) ** 2
            if d <= limit:
                yield row * COLUMNS + column, d


def office_pins(floods, others, before):
    reports = Counter()
    for (day, lat, lon), n in others.items():
        if day < before:
            reports[lat, lon] += n
    reports.update((lat, lon) for day, lat, lon, _ in floods if day < before)
    return {point for point, n in reports.items() if n >= OFFICE_PIN}


def make_places(floods, others, roads, cutoff):
    """Every place known on the day `cutoff` (the first of a month), with inputs from before that day only."""
    year_ago = f"{int(cutoff[:4]) - 1}{cutoff[4:]}"
    pins = office_pins(floods, others, cutoff)
    floods = [f for f in floods if f[0] < cutoff and f[1:3] not in pins]
    recent_others, squares = Counter(), {square_at(lat, lon) for _, lat, lon, _ in floods}
    for (day, lat, lon), n in others.items():
        if day < cutoff and (lat, lon) not in pins:
            square = square_at(lat, lon)
            squares.add(square)
            if day >= year_ago:
                recent_others[square] += n
    squares = sorted(squares)
    index = {square: i for i, square in enumerate(squares)}
    size = len(squares)

    past, recent = {r: [0] * size for r in RADII}, {r: [0] * size for r in RADII}
    deepest = [0] * size
    for day, lat, lon, depth in floods:
        is_recent = day >= year_ago
        for square, d in around(*to_metres(lat, lon), RADII[-1]):
            i = index.get(square)
            if i is None:
                continue
            for r in RADII:
                if d <= r * r:
                    past[r][i] += 1
                    recent[r][i] += is_recent
            if is_recent and d <= 200 * 200 and depth > deepest[i]:
                deepest[i] = depth

    near = {100: [0] * size, 500: [0] * size}
    for square, n in recent_others.items():
        row, column = divmod(square, COLUMNS)
        for other, d in around(column * 100 + 50, row * 100 + 50, 500):
            i = index.get(other)
            if i is not None:
                near[500][i] += n
                if d <= 100 * 100:
                    near[100][i] += n

    road = [ROAD_FAR * ROAD_FAR] * size
    points = {p for days, line in roads if any(year_ago <= day < cutoff for day in days) for p in line}
    for x, y in points:
        for square, d in around(x, y, ROAD_FAR):
            i = index.get(square)
            if i is not None and d < road[i]:
                road[i] = d

    usual = sum(recent[500]) / max(1, sum(recent[500]) + sum(near[500]))
    columns = {f"recent{r}": [math.log1p(n) for n in recent[r]] for r in RADII}
    for r in RADII:
        mean = sum(past[r]) / size or 1
        columns[f"past{r}"] = [math.log1p(n / mean) for n in past[r]]
    columns["others100"] = [math.log1p(n) for n in near[100]]
    columns["others500"] = [math.log1p(n) for n in near[500]]
    columns["share500"] = [(f + 20 * usual) / (f + n + 20) for f, n in zip(recent[500], near[500])]
    columns["deepest200"] = [float(d) for d in deepest]
    columns["road"] = [math.sqrt(d) / 1000 for d in road]
    return {"squares": squares, "columns": columns, "past": past, "recent": recent, "pins": pins}


def answers(places, floods, year, leave_out=None):
    """1 for each place with a flood report within 100 m in that year's rainy season."""
    first, last = f"{year}-05-01", f"{year}-10-31"
    hit = set()
    for day, lat, lon, _ in floods:
        if first <= day <= last and (lat, lon) not in places["pins"] \
                and not (leave_out and leave_out[0] <= day <= leave_out[1]):
            hit.update(square for square, _ in around(*to_metres(lat, lon), 100))
    return [int(square in hit) for square in places["squares"]]


def make_year(floods, others, roads, year):
    places = make_places(floods, others, roads, f"{year}-05-01")
    return {**places, "year": year, "flooded": answers(places, floods, year)}


# --- Models ---

def sigmoid(z):
    return 1 / (1 + math.exp(-z))


def chances(model, columns):
    size = len(next(iter(columns.values())))
    z = [model["intercept"]] * size
    if model["type"] == "logistic":
        for f in model["inputs"]:
            z = [a + f["weight"] * (v - f["mean"]) / f["scale"] for a, v in zip(z, columns[f["name"]])]
        return [sigmoid(v) for v in z]
    for tree in model["trees"]:
        parts = [(tree, range(size))]
        while parts:
            node, rows = parts.pop()
            if "add" in node:
                for i in rows:
                    z[i] += node["add"]
            else:
                column, below = columns[node["input"]], node["below"]
                parts.append((node["yes"], [i for i in rows if column[i] < below]))
                parts.append((node["no"], [i for i in rows if column[i] >= below]))
    return [sigmoid(v) for v in z]


def describe(names):
    return [{"name": n, "meaning": INPUTS[n]} for n in names]


def fit_logistic(columns, flooded, names):
    """Newton's method. The penalty keeps weights small, not the intercept."""
    size = len(flooded)
    means = [sum(columns[n]) / size for n in names]
    scales = [math.sqrt(sum((v - m) ** 2 for v in columns[n]) / size) or 1.0 for n, m in zip(names, means)]
    xs = [[1.0] * size] + [[(v - m) / s for v in columns[n]] for n, m, s in zip(names, means, scales)]
    w = [0.0] * len(xs)
    for _ in range(25):
        z = [0.0] * size
        for k, x in zip(w, xs):
            z = [a + k * v for a, v in zip(z, x)]
        p = [sigmoid(v) for v in z]
        error, spread = [a - b for a, b in zip(p, flooded)], [a * (1 - a) for a in p]
        slope = [math.sumprod(error, x) + PENALTY * w[i] * (i > 0) for i, x in enumerate(xs)]
        weighted = [[a * v for a, v in zip(spread, x)] for x in xs]
        curve = [[math.sumprod(a, b) + PENALTY * (i == j > 0) for j, b in enumerate(xs)] for i, a in enumerate(weighted)]
        step = solve(curve, slope)
        w = [a - b for a, b in zip(w, step)]
        if max(map(abs, step)) < 1e-7:
            break
    return {"type": "logistic", "intercept": round(w[0], 6), "inputs": [
        {**about, "mean": round(m, 6), "scale": round(s, 6), "weight": round(k, 6)}
        for about, m, s, k in zip(describe(names), means, scales, w[1:])]}


def fit_trees(columns, flooded, names, depth, count, min_leaf=MIN_LEAF):
    """Boosting: each small tree corrects the ones before it."""
    size = len(flooded)
    cuts, binned = {}, {}
    for name in names:
        ordered = sorted(columns[name])
        edges = sorted({ordered[size * k // BINS] for k in range(1, BINS)} - {ordered[0]})
        cuts[name] = edges
        lookup = {v: sum(v >= e for e in edges) for v in set(columns[name])}
        binned[name] = [lookup[v] for v in columns[name]]
    start = math.log(sum(flooded) / (size - sum(flooded)))
    z, trees = [start] * size, []

    def grow(rows, left):
        g, h = sum(error[i] for i in rows), sum(spread[i] for i in rows)
        best = (g * g / (h + PENALTY) + 1e-6, None, None)
        for name in names if left else ():
            bins, groups = binned[name], len(cuts[name]) + 1
            gs, hs, ns = [0.0] * groups, [0.0] * groups, [0] * groups
            for i in rows:
                b = bins[i]
                gs[b] += error[i]
                hs[b] += spread[i]
                ns[b] += 1
            low_g = low_h = low_n = 0
            for b, edge in enumerate(cuts[name]):
                low_g, low_h, low_n = low_g + gs[b], low_h + hs[b], low_n + ns[b]
                if min_leaf <= low_n <= len(rows) - min_leaf:
                    gain = low_g ** 2 / (low_h + PENALTY) + (g - low_g) ** 2 / (h - low_h + PENALTY)
                    if gain > best[0]:
                        best = (gain, name, edge)
        _, name, below = best
        if name is None:
            add = round(-RATE * g / (h + PENALTY), 6)
            for i in rows:
                z[i] += add
            return {"add": add}
        column = columns[name]
        return {"input": name, "below": below, "yes": grow([i for i in rows if column[i] < below], left - 1),
                "no": grow([i for i in rows if column[i] >= below], left - 1)}

    for _ in range(count):
        p = [sigmoid(v) for v in z]
        error, spread = [a - b for a, b in zip(p, flooded)], [a * (1 - a) for a in p]
        trees.append(grow(range(size), depth))
    return {"type": "trees", "intercept": start, "inputs": describe(names), "trees": trees}


def fit(recipe, years):
    kind, names, *settings = recipe
    columns = {name: [v for y in years for v in y["columns"][name]] for name in names}
    flooded = [f for y in years for f in y["flooded"]]
    return (fit_logistic if kind == "logistic" else fit_trees)(columns, flooded, names, *settings)


# --- Scores ---

def groups_of(scores, flooded, blocks):
    """[(block, flooded), ...] for each different score, from low to high."""
    groups, last = [], None
    for score, f, b in sorted(zip(scores, flooded, blocks)):
        if score != last:
            groups.append([])
            last = score
        groups[-1].append((b, f))
    return groups


def group_auc(groups, weight=None):
    """The chance that a flooded place scores above a dry one. Equal scores count half."""
    wins = dry_below = wet = 0
    for group in groups:
        yes = no = 0
        for block, flooded in group:
            w = weight[block] if weight else 1
            if flooded:
                yes += w
            else:
                no += w
        wins += yes * (dry_below + no / 2)
        dry_below += no
        wet += yes
    return wins / (wet * dry_below) if wet and dry_below else None


def auc(scores, flooded):
    return group_auc(groups_of(scores, flooded, [0] * len(scores)))


def draw_gaps(model, rules, blocks, seed, draws):
    rng, gaps = random.Random(seed), []
    for _ in range(draws):
        weight = Counter(rng.choices(range(blocks), k=blocks))
        top = group_auc(model, weight)
        gaps.append([top - group_auc(rule, weight) for rule in rules])
    return gaps


def compare(places, flooded, predicted):
    """AUC of the model and of both counts, with the range of the gap when areas of 2 km are drawn again."""
    names = [(square // COLUMNS // BLOCK, square % COLUMNS // BLOCK) for square in places["squares"]]
    number = {name: i for i, name in enumerate(sorted(set(names)))}
    blocks = [number[name] for name in names]
    rules = {f"count{r}": places["past"][r] for r in (200, 500)}
    model, *counts = [groups_of(s, flooded, blocks) for s in (predicted, *rules.values())]
    with Pool(8) as pool:
        jobs = [(model, counts, len(number), seed, DRAWS // 8) for seed in range(8)]
        gaps = [gap for part in pool.starmap(draw_gaps, jobs) for gap in part]
    result = {"places": len(flooded), "flooded": sum(flooded), "aucModel": group_auc(model)}
    for i, (name, groups) in enumerate(zip(rules, counts)):
        ordered = sorted(gap[i] for gap in gaps)
        result["auc" + name.capitalize()] = group_auc(groups)
        result["gapTo" + name.capitalize()] = {
            "gap": round(result["aucModel"] - group_auc(groups), 4),
            "range95": [round(ordered[round(q * (len(ordered) - 1))], 4) for q in (0.025, 0.975)],
            "drawsWon": round(sum(gap > 0 for gap in ordered) / len(ordered), 3)}
    result["modelWins"] = result["aucModel"] > max(result["aucCount200"], result["aucCount500"])
    return {k: round(v, 4) if isinstance(v, float) else v for k, v in result.items()}


def calibration(predicted, flooded):
    """Ten groups of equal size, from the lowest chance to the highest."""
    pairs = sorted(zip(predicted, flooded))
    parts = [pairs[len(pairs) * k // 10:len(pairs) * (k + 1) // 10] for k in range(10)]
    return [{"places": len(part), "predicted": round(sum(p for p, _ in part) / len(part), 3),
             "actual": round(sum(f for _, f in part) / len(part), 3)} for part in parts]


def levels(predicted):
    """Against the average place, so only places where people had already reported something.

    0 lower: half the average chance or less. 2 higher: 1.5 times or more. 1 the rest."""
    mean = sum(predicted) / len(predicted)
    return [0 if p <= 0.5 * mean else 2 if p >= 1.5 * mean else 1 for p in predicted]


def level_check(predicted, flooded):
    """How often places of each level really had a flood report."""
    rows = {}
    for level, name in enumerate(("lower", "average", "higher")):
        part = [f for f, l in zip(flooded, levels(predicted)) if l == level]
        rows[name] = {"places": len(part), "actual": round(sum(part) / len(part), 3) if part else None}
    return rows


# --- Runs ---

def try_recipe(name, recipe, learn, tune):
    predicted = chances(fit(recipe, learn), tune["columns"])
    return name, auc(predicted, tune["flooded"]), predicted


def train(floods, others, roads):
    with Pool() as pool:
        years = pool.starmap(make_year, [(floods, others, roads, y) for y in (*TRAIN_YEARS, TUNE_YEAR)])
        *learn, tune = years
        tried = pool.starmap(try_recipe, [(name, recipe, learn, tune) for name, recipe in RECIPES.items()], chunksize=1)
    name, _, predicted = max(tried, key=lambda t: t[1])  # the first, simplest one if equal
    flooded = tune["flooded"]
    counts = {f"{kind}, {r} m": auc(tune[key][r], flooded)
              for kind, key in (("all past reports", "past"), ("last 12 months", "recent")) for r in (200, 500)}
    fallback = max((200, 500), key=lambda r: counts[f"all past reports, {r} m"])
    return {
        "version": 1, "predicts": "Chance of a public flood report, not of a flood, within 100 m from 1 May to 31 October",
        "place": "A 100 m square with a report of any kind before 1 May of that year",
        "recipe": name, "fittedOn": [*TRAIN_YEARS, TUNE_YEAR],
        "years": [{"year": y["year"], "places": len(y["squares"]), "flooded": sum(y["flooded"]),
                   "share": round(sum(y["flooded"]) / len(y["squares"]), 4)} for y in years],
        "tuning": {
            "note": f"Fitted on {TRAIN_YEARS[0]} and {TRAIN_YEARS[1]}, scored on {TUNE_YEAR}, the year used for choosing. "
                    "So the chosen model looks a little better than it is",
            "aucByRecipe": {n: round(a, 4) for n, a, _ in tried},
            "aucByCount": {n: round(a, 4) for n, a in counts.items()},
            "chosen": compare(tune, flooded, predicted),
            "calibration": calibration(predicted, flooded), "levels": level_check(predicted, flooded)},
        "model": fit(RECIPES[name], years),
        "ifModelLoses": {"count": fallback, "model": fit(("logistic", [f"past{fallback}"]), years)},
    }


def final_test(floods, others, roads, saved):
    test = make_year(floods, others, roads, TEST_YEAR)
    predicted = chances(saved["model"], test["columns"])
    without = answers(test, floods, TEST_YEAR, BIG_FLOOD)
    return {
        "testYear": TEST_YEAR, "season": ["2026-05-01", "2026-10-31"], "recipe": saved["recipe"],
        "knownBefore": "A quick check on 2026 gave about 0.60 for a simple model and 0.59 for counting within 500 m",
        "wholeSeason": compare(test, test["flooded"], predicted),
        "calibration": calibration(predicted, test["flooded"]), "levels": level_check(predicted, test["flooded"]),
        "withoutBigFlood": {"leftOut": list(BIG_FLOOD), **compare(test, without, predicted)},
        "calibrationWithoutBigFlood": calibration(predicted, without),
    }


LEVEL_NONE = 3
CODE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def make_export(floods, others, roads, model, cutoff, first_year=2021):
    """Totals per square only. See the top of this file for the format."""
    days = [day for day, *_ in [*others, *floods] if day < cutoff]
    if int(max(days)[:4]) > first_year + 5:
        raise SystemExit(f"The export has room for {first_year} to {first_year + 5}. Give it more years, here and in the app")
    places = make_places(floods, others, roads, cutoff)
    known = [f for f in floods if f[0] < cutoff and f[1:3] not in places["pins"]]
    counts, years, deepest = Counter(), defaultdict(int), defaultdict(int)
    for day, lat, lon, depth in known:
        for square, _ in around(*to_metres(lat, lon), 100):
            counts[square] += 1
            years[square] |= 1 << int(day[:4]) - first_year
            deepest[square] = max(deepest[square], depth)
    filled, texts = [[0] * (COLUMNS // 6 + 1) for _ in range(ROWS)], [""] * ROWS
    level_of = dict(zip(places["squares"], levels(chances(model, places["columns"]))))
    for square in sorted(level_of.keys() | counts.keys()):
        row, column = divmod(square, COLUMNS)
        filled[row][column // 6] |= 1 << column % 6
        count = min(counts[square], 64 * 64 - 1)
        first = level_of.get(square, LEVEL_NONE) + 4 * deepest[square] + 20 * (count > 0)
        texts[row] += "".join(CODE[v] for v in ((first, years[square], count // 64, count % 64) if count else (first,)))
    return {"lat0": LAT0, "lon0": LON0, "latStep": LAT_STEP, "lonStep": LON_STEP, "firstYear": first_year,
            "from": min(days), "to": max(days),
            "filled": ["".join(CODE[v] for v in row).rstrip("A") for row in filled], "squares": texts}


def read_squares(data):
    """The way back: {(row, column): (level, depth, years, count)}."""
    found = {}
    for row, (filled, text) in enumerate(zip(data["filled"], data["squares"])):
        at = 0
        for column in range(6 * len(filled)):
            if CODE.index(filled[column // 6]) >> column % 6 & 1:
                first = CODE.index(text[at])
                bits, high, low = (CODE.index(c) for c in text[at + 1:at + 4]) if first >= 20 else (0, 0, 0)
                years = [data["firstYear"] + k for k in range(6) if bits >> k & 1]
                found[row, column] = first % 4, first // 4 % 5, years, 64 * high + low
                at += 4 if first >= 20 else 1
    return found


def write_export(path, data):
    path.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    squares = read_squares(data).values()
    shares = Counter(level for level, *_ in squares)
    rated = len(squares) - shares[LEVEL_NONE]
    print(f"{path.stat().st_size:,} bytes, {len(squares):,} squares, {sum(s[3] > 0 for s in squares):,} with flood reports,",
          f"{shares[LEVEL_NONE]:,} without a level. Of the rest, lower, average, higher:",
          ", ".join(f"{shares[level] / rated:.1%}" for level in range(3)))


def main(args, model_path=MODEL, result_path=RESULT, export_path=EXPORT, roads=None):
    if not args or args[1:2] not in ([], ["--final-test"], ["--export"], ["--dry-run"]) \
            or len(args) != (3 if "--dry-run" in args else min(len(args), 2)):
        raise SystemExit(__doc__)
    raw, command = args[0], (args[1:2] or [None])[0]
    roads = read_road_floods() if roads is None else roads
    if command == "--final-test":
        if result_path.exists():
            raise SystemExit(f"The final test was already run. See {result_path}")
        season = [f"bangkok_{TEST_YEAR}-{month:02}.csv.gz" for month in range(5, 11)]
        missing = [name for name in season if not (Path(raw).expanduser() / name).exists()]
        if missing:
            raise SystemExit(f"The season isn't complete. Missing: {', '.join(missing)}")
        saved = json.loads(model_path.read_text(encoding="utf-8"))
        write(result_path, final_test(*read_reports(raw, f"{TEST_YEAR}-11-01"), roads, saved))
        print(result_path.read_text(encoding="utf-8"))
    elif command == "--export":
        if not result_path.exists():
            raise SystemExit("Run the final test first. It decides whether the model or the simple count is used")
        saved = json.loads(model_path.read_text(encoding="utf-8"))
        wins = json.loads(result_path.read_text(encoding="utf-8"))["wholeSeason"]["modelWins"]
        model = saved["model"] if wins else saved["ifModelLoses"]["model"]
        floods, others = read_reports(raw)
        year, month = map(int, max(day for day, *_ in [*others, *floods])[:7].split("-"))
        after = f"{year + month // 12}-{month % 12 + 1:02}-01"
        write_export(export_path, make_export(floods, others, roads, model, after))
    elif command == "--dry-run":
        cutoff = f"{TUNE_YEAR}-05-01"
        saved = json.loads(model_path.read_text(encoding="utf-8"))
        reports = read_reports(raw, cutoff)
        for model, path in ((saved["model"], args[2]), (saved["ifModelLoses"]["model"], args[2] + ".count")):
            write_export(Path(path), make_export(*reports, roads, model, cutoff))
    else:
        if result_path.exists():
            raise SystemExit("The final test was already run, so the model can't change any more")
        model = train(*read_reports(raw, f"{TUNE_YEAR}-11-01"), roads)
        write(model_path, model)
        print(json.dumps({k: model[k] for k in ("recipe", "years", "tuning")}, indent=2))


if __name__ == "__main__":
    main(sys.argv[1:])
