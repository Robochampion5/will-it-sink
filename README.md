# Will It Sink?

**Try it: [will-it-sink.vercel.app](https://will-it-sink.vercel.app)**

Checks your parking spot in Bangkok against past floods and tells you if your car is at risk.

Pick your road, how you park and your car. You get one answer: **Safe**, **At risk** or **Remove now**, with higher
parking nearby. If water is already there, it tells you to stay away. First city: Bangkok.

![A Honda City parked on Sukhumvit: At risk, with the worst flood drawn to scale against the car](docs/images/at-risk.png)

*Built for ForgeHacks December 2026.*

## What you get

- One clear answer, with the reason in a sentence
- A drawing of your kind of car in the worst flood on record there, with heights to scale
- Three safer car parks on a map, with directions
- Every past flood on that road, and how many reached your car's height
- Road not listed? Tap the map: our own model compares your spot with other places, using public flood reports
- Rain for the next 7 days. Only today and tomorrow count towards the answer
- English and Thai, with a switch at the top
- A Share button. The link holds only your road, spot and car, so whoever opens it gets a fresh answer. Your pin is added only if you say so
- How often a main road somewhere in Bangkok flooded on days with a forecast like that

If water is already around the car, the map, car parks and directions all disappear. No car is worth going back for.

<img src="docs/images/stay-away-phone.png" alt="The phone screen when water is already there: Stay away, do not go to your car" width="300">

## How it decides

1. Find the height where water reaches your car: the underside on a street, or the garage entrance for a basement.
2. Find the worst flood on record for that road and add a safety margin. With few records, use the worst flood on that road in any district.
3. If the water could get higher than your car, it's at risk. If heavy rain or an official warning is also in place, move it now.
4. If your road has no records, our model checks public flood reports near your spot. A high level makes the answer more careful.

Plain, tested code makes this decision. AI can only make it more careful, never Safe. See [how it works](docs/HOW-IT-WORKS.md).

## Does it work?

We replayed past floods in date order, guessing each one using only the floods before it.

| Past flood days on that road | Margin | Cases tested | Real flood was deeper than our guess |
|---|---|---|---|
| 3 or more | 10 cm | 950 | 5 |
| 1 or 2 | 15 cm | 234 | 1 |

If a road has fewer than 5 flood days, we have little to go on. So we plan for the deepest flood on any road with
that name, in any district. We added this rule after looking at the results: one road had only four shallow floods
in one district, but deeper ones next door. So this table is not a fresh test of that rule.

Run it yourself: `python3 scripts/backtest_depth.py`

Some streets are recorded under two names. We joined them first, so our counts differ a little from the source.
The list is in `scripts/road_names.py`.

## How much the forecast helps

| Rain forecast | Days with a flooded main road |
|---|---|
| Under 5 mm | 56 of 1,130 (5%) |
| 5 to under 20 mm | 141 of 518 (27%) |
| 20 mm or more | 46 of 85 (54%) |

Only 46 of 243 flood days had 20 mm or more in the forecast. That's why "At risk" shows on dry days too.

## The AI inside: two models we trained

We trained two small models on public data and tested each one **once** on 2026, against a simple rule.

**1. Flood reports: it won, so it's in the app.** Our records cover 185 main roads, but most people park on smaller streets. This
model learned from about 1.1 million public reports to Traffy Fondue, Bangkok's reporting app. It ranks places by how likely a flood
report is within 100 m in the next rainy season.

| AUC on 2026 (0.5 is a coin toss, 1 is perfect) | Whole season | Without the very large flood in September and October |
|---|---|---|
| **Our model** | **0.689** | **0.722** |
| Counting past flood reports within 200 m | 0.681 | 0.693 |
| Counting past flood reports within 500 m | 0.665 | 0.669 |

The win is small. In 2026, 54% of the places it called "Higher than usual" got a flood report, against 17% of the "Lower than usual"
ones. Its exact percentages were far too low, so the app shows only the level. **People don't report every flood**, so this
model can only make an answer more careful. It can never lead to Safe.

**2. Rain: it only tied, so it's not in the app.** It tried to spot flood days from the rain forecast. With 50 alert days in 2026, it
caught 21 of 46 flood days. So did a plain rain cutoff. The app shows the table above instead.

See the [full report](docs/MODEL-REPORT.md), with everything we tried.

## How to run it

You need Node.js 20.19+, 22.13+ or 24+, and Python 3 for the data scripts. No API keys.

```bash
npm install
npm run dev      # open http://localhost:3000
npm run check    # types, lint, tests and build
npx playwright install chromium && npm run test:e2e   # tests in a real browser, laptop and phone size
python3 -m unittest discover scripts   # data script tests
```

## Limits

- Flood depths for main roads in Bangkok only, mostly rounded to 5 cm. Smaller streets have only public reports, and people don't report every flood.
- A record means the road flooded somewhere, not at every point on it.
- Most car heights come from car websites, not makers. See [car details](docs/CARS.md).
- We don't know if car parks have free spaces.
- We can't check garage entrances of 1 metre or higher, or cars that sit more than 30 cm off the road.
- 15 of the 185 roads couldn't be matched on the map, and part of Ratchadaphisek is missing. An open car park near one may look further from a flood road than it is.
- Some English road names are our own spelling, because the map has none or uses a name people rarely say. They're listed in `scripts/road_names.py`.
- Some car park names are our own translations. If a car park has no clear name, we don't make one up.
- The Thai was written with AI and hasn't been checked by a native speaker yet.
- It can't say when a flood will start. We tested that and it didn't work.

## Data and credits

- 1,369 flood days on 185 road sections: [ThaiFloodRisk.com](https://doi.org/10.5281/zenodo.23260465) (2026), from the Bangkok Metropolitan Administration, CC BY 4.0
- Flood reports: [Traffy Fondue](https://bangkok.traffy.in.th), by NECTEC and the Bangkok Metropolitan Administration. We publish only totals for 100 m squares
- Roads, road lines and car parks: © OpenStreetMap contributors, ODbL
- Map background: [OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://openmaptiles.org), data from OpenStreetMap. We leave out its labels and add our own, in English or Thai
- Live and past forecasts: [Open-Meteo](https://open-meteo.com), CC BY 4.0
- Font: Bai Jamjuree, SIL Open Font License

## Built with AI agents

See [how AI agents helped](docs/AI-AGENTS.md).
