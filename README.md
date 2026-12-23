# Will It Sink?

**Try it: [will-it-sink.vercel.app](https://will-it-sink.vercel.app)** (English and Thai, nothing to install, no account)

**See the AI at work:** [a small street with no flood records](https://will-it-sink.vercel.app/#road=other&spot=street&car=honda-city-th&pin=13.72159,100.59356).
Our model finds that flood reports are more likely there than in most places, so the answer is At risk instead of "Not enough data".

Bangkok floods often, and a parked car can't move itself. Tell the app where you park and what you drive. It checks past floods on
your road against the height of your car and gives one clear answer: **Safe**, **At risk**, **Remove now** or **Stay away**.

A forecast covers the whole city. This checks one car in one spot. The AI can only make the answer more careful, never call a spot Safe.

![A Honda City parked on Sukhumvit: At risk, with the worst flood drawn to scale against the car](docs/images/at-risk.png)

**Who it helps:** anyone who parks on a street or in a basement in Bangkok. On 169 of the 185 road sections with flood records, the worst flood was
high enough to reach the underside of a Honda City. The same roads flood again and again: of the 20 sections with the most flood days
before 2024, 19 have flooded again since.

*Built for ForgeHacks December 2026, AI for Social Good.*

## What you get

- **One answer and the reason**, with your kind of car in the worst flood on record there, heights drawn to scale
- **Three safer car parks** on a map, with directions
- **Small streets too, not only main roads:** tap the map, and our own model compares your spot with other places in Bangkok where people report problems
- **Every past flood** on that road, and how many reached your car's height
- **Rain for 7 days.** Only today and tomorrow count towards the answer
- **A link to share.** It holds your road, spot and car. Your pin is added only if you say so, and nothing is sent to us

If water is already there, the map, car parks and directions all disappear. No car is worth going back for.

<p>
<img src="docs/images/stay-away-phone.png" alt="The phone screen when water is already there: Stay away, do not go to your car" width="260">
<img src="docs/images/thai-phone.png" alt="The same app in Thai" width="260">
</p>

## How it works

```mermaid
flowchart LR
  you["Your road, spot and car"] --> rules
  records["1,369 flood days on 185 roads"] --> rules
  rain["Rain forecast and official warnings"] --> rules
  reports["Public flood reports"] --> model["Our trained model"]
  model -->|"can only make it more careful"| rules
  rules{{"Plain, tested rules"}} --> answer["One answer"]
  water["Water already there"] ==>|"always wins"| stay["Stay away"]
```

1. Find the height where water reaches your car: the underside on a street, or the garage entrance for a basement.
2. Take the worst flood on record for that road and add a safety margin.
3. If the water could get higher than your car, it's at risk. With heavy rain or an official warning too, move it now.
4. No records for your road? Our model checks public flood reports near your spot. A high level makes the answer more careful.

The rules decide, not the AI. A mistake by the model can never turn an answer into Safe. See [all the rules](docs/HOW-IT-WORKS.md).

## The AI inside: two models we trained

We trained two small models on public data and ran the final test of each **once** on 2026, against simple rules. For the flood reports model
we had seen a quick check on some 2026 data before. The [full report](docs/MODEL-REPORT.md) explains it.

<img src="docs/images/reports-model.png" alt="The panel for a small street: chance of a flood report higher than usual, with the number of reports nearby and the deepest level people reported" width="420">

**1. Flood reports: it won, so it's in the app.** Our records cover 185 main roads, but people park on small streets too. This
model learned from about 1.1 million public reports to Traffy Fondue, Bangkok's reporting app. It ranks places by how likely a flood
report is within 100 m in the next rainy season.

| AUC on 2026 (0.5 is a coin toss, 1 is perfect) | Whole season | Without the very large flood in September and October |
|---|---|---|
| **Our model** | **0.689** | **0.722** |
| Counting past flood reports within 200 m | 0.681 | 0.693 |
| Counting past flood reports within 500 m | 0.665 | 0.669 |

The win is small. In 2026, 54% of the places it called "Higher than usual" got a flood report, against 17% of the "Lower than usual"
ones. Its exact percentages were far too low, so the app shows only the level. **People don't report every flood**, so this
model can only make an answer more careful. It can never lead to Safe, and it never changes the answer for a road that has flood records.

**2. Rain: it only tied, so it's not in the app.** It tried to spot flood days from the rain forecast. With 50 alert days in 2026, it
caught 21 of 46 flood days. So did a plain rain cutoff. The app uses [a table of past days](docs/HOW-IT-WORKS.md#how-much-the-forecast-helps) instead.

See the [full report](docs/MODEL-REPORT.md), with everything we tried.

**We also tested Google's Gemini for two helpers, and neither is live.** One read flood warnings: 8 of 11 real ones right, below our goal of 90%.
The other filled in the form from your own words: 17 of 18 right, but then a reviewer found a sentence that led to a wrong Safe, so we removed it.
See [what went wrong](docs/MODEL-REPORT.md#googles-gemini-two-helpers-we-tested-neither-is-live).

**We tested our main rule on New York floods too.** It missed both of our pass marks, so the app covers only Bangkok. See [the New York test](docs/MODEL-REPORT.md#new-york-we-tested-our-rule-there-and-it-isnt-live).

## Is the main rule right?

We replayed past floods in date order, guessing each one using only the floods before it.

| Past flood days on that road | Margin | Cases tested | Real flood was deeper than our guess |
|---|---|---|---|
| 3 or more | 10 cm | 950 | 5 |
| 1 or 2 | 15 cm | 234 | 1 |

If a road has fewer than 5 flood days, we have little to go on. So we plan for the deepest flood on any road with
that name, in any district. We added this rule after looking at the results: one road had only four shallow floods
in one district, but deeper ones next door. So this table is not a fresh test of that rule.

The other 185 flood days were the first on record for their road, so there was nothing to guess from.

Run it yourself: `python3 scripts/backtest_depth.py`

## How to run it

You need Node.js 20.19+, 22.13+ or 24+, and Python 3.12 or newer for the data scripts. You don't need an API key. Everything on the live site works without one.

```bash
npm install
npm run dev      # open http://localhost:3000
npm run check    # types, lint, tests and build
npx playwright install chromium && npm run test:e2e   # tests in a real browser, laptop and phone size
python3 -m unittest discover scripts   # data script tests
```

Optional: with a free `GEMINI_API_KEY` in `.env.local`, your own copy shows one more box, which reads a flood warning you paste. It is not on the live site: in its final test it read only 8 of 11 real warnings right, and our goal was 90%. Gemini never picks the answer: our own code checks every reply, and only your "Yes" ticks the warning box.

## Limits

- **On a street, every car in our list comes out "At risk" on all 185 roads.** Even the tallest one (23.5 cm) sits lower than the depth we plan
  for. "Safe" is for upper floors, and for basements with a high enough entrance. On a road with only 1 or 2 flood days, that means higher
  than the deepest flood on any road in our records plus 15 cm, which is 65 cm today. What changes between cars is how many past floods reached them:
  on Chaeng Watthana in Lak Si, 30 of 41 flood days for a Honda City, but 1 of 41 for a Ford Ranger XLT 4x4.
- Flood depths for main roads in Bangkok only, mostly rounded to 5 cm. Smaller streets have only public reports, and people don't report every flood.
- A record means the road flooded somewhere, not at every point on it.
- Most car heights don't come from the makers. See [car details](docs/CARS.md).
- We don't know if car parks have free spaces.
- We can't check garage entrances of 1 metre or higher, or cars that sit more than 30 cm off the road.
- 15 of the 185 roads couldn't be matched on the map, and part of Ratchadaphisek is missing. So the app may suggest an open car park close to one of them.
- The Thai was written with AI and hasn't been checked by a native speaker yet.
- It can't say when a flood will start. We trained a model to spot flood days from the forecast, and it did no better than a plain rain cutoff.

## Data and credits

- 1,369 flood days on 185 road sections: [ThaiFloodRisk.com](https://doi.org/10.5281/zenodo.23260465) (2026), from the Bangkok Metropolitan Administration, CC BY 4.0
- Flood reports: [Traffy Fondue](https://bangkok.traffy.in.th), by NECTEC and the Bangkok Metropolitan Administration. We publish only totals for 100 m squares
- Roads, road lines and car parks: © OpenStreetMap contributors, ODbL
- Map background: [OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://openmaptiles.org), data from OpenStreetMap. We leave out its labels and add our own, in English or Thai
- Live and past forecasts: [Open-Meteo](https://open-meteo.com), CC BY 4.0
- Font: Bai Jamjuree, SIL Open Font License

## Built with AI agents

See [how AI agents helped](docs/AI-AGENTS.md).

## Licence

Our code is under the [MIT licence](LICENSE). The data isn't ours: each source keeps its own licence, listed under [Data and credits](#data-and-credits) and in [data credits](data/raw/CREDITS.md). Traffy Fondue asks for credit, and we found no named licence for it.
