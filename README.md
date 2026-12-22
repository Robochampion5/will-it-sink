# Will It Sink?

Tells you if your parked car can survive the next flood on your street.

Pick your road, how you park and your car. You get one answer: **Safe**, **At risk** or **Remove now**, with higher
parking nearby. If water is already there, it tells you to stay away. First city: Bangkok.

*Built for ForgeHacks December 2026. Work in progress.*

## How it decides

1. Find the height where water reaches your car: the underside on a street, or the garage entrance for a basement.
2. Find the worst flood on record for that road and add a safety margin. With few records, use the worst flood on that road in any district.
3. If the water could get higher than your car, it's at risk. If heavy rain or an official warning is also in place, move it now.

Plain, tested code makes this decision. AI never does. See [how it works](docs/HOW-IT-WORKS.md).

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

## How to run it

You need Node.js 20.19+, 22.13+ or 24+, and Python 3 for the data scripts. No API keys.

```bash
npm install
npm run dev      # open http://localhost:3000
npm run check    # types, lint, tests and build
python3 -m unittest discover scripts   # data script tests
```

## Limits

- Main roads in Bangkok only. Depths are mostly rounded to 5 cm.
- A record means the road flooded somewhere, not at every point on it.
- Most car heights come from car websites, not makers. See [car details](docs/CARS.md).
- We don't know if car parks have free spaces.
- 17 of the 185 roads couldn't be matched on the map, and part of Ratchadaphisek is missing. An open car park near one may look further from a flood road than it is.
- Some English road names are our own spelling, because the map has none or uses a name people rarely say. They're listed in `scripts/road_names.py`.
- Some car park names are our own translations. If a car park has no clear name, we don't make one up.
- It can't say when a flood will start. We tested that and it didn't work.

## Data and credits

- 1,369 flood days on 185 road sections: [ThaiFloodRisk.com](https://doi.org/10.5281/zenodo.23260465) (2026), from the Bangkok Metropolitan Administration, CC BY 4.0
- Maps: © OpenStreetMap contributors, ODbL
- Forecast: Open-Meteo
- Font: Bai Jamjuree, SIL Open Font License

## Built with AI agents

See [how AI agents helped](docs/AI-AGENTS.md).
