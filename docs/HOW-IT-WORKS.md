# How it works

## The five answers

| Answer | Meaning |
|---|---|
| Safe | Your spot stays dry in floods like those on record |
| At risk | A flood like those on record could reach your car |
| Remove now | At risk, with heavy rain or an official warning, and the ground is still dry |
| Stay away | Water is already there. Don't go to the car |
| Not enough data | We have no flood record for this road, or the car's height is missing or impossible |

## The rules

Checked in this order. The first match wins.

1. Water is already there: **Stay away**
2. Parked on an upper floor: **Safe**
3. Your car's height is missing, below 0, or 100 cm or more: **Not enough data**. A number that big was most likely typed in
   millimetres, such as 163 instead of 16.3. If you type your own car's height, anything above 30 cm is refused too: that is
   more likely the door than the underside
4. No flood record for the road:
   - Our model says "Higher than usual" for the spot: **Remove now** if heavy rain or a warning is in place, otherwise **At risk**
   - Any other level, or none: **At risk** if heavy rain or a warning is in place, otherwise **Not enough data**
5. Your car is higher than the plan-for depth:
   - 3 or more flood days on record: **Safe**
   - 1 or 2 flood days, in a basement: **Safe** only if the garage entrance is also higher than the deepest flood on any road in our
     records plus 15 cm. That is 50 + 15 = 65 cm today, so 66 cm is Safe and 65 cm isn't. Otherwise **At risk**
   - 1 or 2 flood days, on a street: **At risk**
6. Anything else: **Remove now** if heavy rain or a warning is in place, otherwise **At risk**

**Your car's height** is its ground clearance on a street, or the height of the garage entrance for a basement.

**Plan-for depth** is the worst flood on record plus a margin: 10 cm with 3 or more flood days on record, 15 cm with 1 or 2.

**Few records:** if a road has fewer than 5 flood days, the worst flood is the deepest one on any road with the same name,
in any district. The screen then says: "We have few records here, so we're being extra careful." The app still shows the
real worst flood for that district.

The README shows how we tested these margins. The 65 cm rule for basements isn't part of that test: we chose it after seeing the records.

**Heavy rain** means 20 mm or more in the forecast for today or tomorrow. If the forecast can't load, the app says so and asks
what your own weather app says.

**Roads that aren't listed:** you tap the map where you're parked. Our own model compares that spot with other places in Bangkok
where people report problems, and says "Lower than usual", "About average" or "Higher than usual". The app also shows how many flood
reports there were within about 100 m, in which years, and the deepest level people wrote, such as "up to the knee". The level
can only make the answer more careful. "Lower than usual" never means Safe, because people don't report every flood. On listed roads the
reports are extra information and the answer stays the same. See [how we tested the model](MODEL-REPORT.md).

**How often it floods:** the rain panel also says how often a main road somewhere in Bangkok flooded on days with a forecast like this.
It's for the whole city, not your street, and it never changes the answer. The line is hidden when there is no forecast, when water is
already there, or when you tick an official warning. We trained another model for this, but it
[didn't beat a plain rain cutoff](MODEL-REPORT.md), so the app uses a table of past days.

## Why we don't say when to leave

We don't have data that shows how fast water rises on a Bangkok street, so we can't give a countdown we could stand behind.
The app looks at how your spot has flooded before.

## How much the forecast helps

| Rain forecast | Days with a flooded main road |
|---|---|
| Under 5 mm | 56 of 1,130 (5%) |
| 5 to under 20 mm | 141 of 518 (27%) |
| 20 mm or more | 46 of 85 (54%) |

Only 46 of 243 flood days had 20 mm or more in the forecast. That's why "At risk" shows on dry days too.

## Safer parking

The app suggests multi-storey car parks first, then the nearest. It leaves out underground and private ones, and
open car parks within 100 m of any road in our flood records, even one that flooded only once. 15 of the 185 roads and part of
Ratchadaphisek aren't on our map, so it can't check those. Many car parks have no useful name on the map, so they show as "Multi-storey car park" or "Open car park"
with a nearby road. Car parks within 200 m of each other count as one place, so only the first is shown. If two
places would still have the same name, the app adds how far away each one is. It never suggests moving the car once water has arrived.

## Names

- Some streets are recorded under two names. We joined them first, so our counts differ a little from the source.
- Some English road names are our own spelling, because the map has none or uses a name people rarely say.
- Both lists are in `scripts/road_names.py`.
- Some car park names are our own translations. If a car park has no clear name, we don't make one up.
