# How AI agents helped build this

We built this with Claude Code. A main session planned the work, checked it and made the commits. Five smaller agents
each had one job.

| Agent | Model | Job |
|---|---|---|
| data-engineer | Opus | Flood data, road locations, model training |
| core-builder | Opus | Decision rules, forecast and parking |
| ui-builder | Sonnet | Screens and components |
| test-writer | Sonnet | Tests, written before the code |
| reviewer | Opus | Checked each task. It had no editing tools and was told not to change files |

## Log

The counts of answers compared come from the agents' own runs. Those one-off scripts aren't in this repo.

| Date | Agent | Job | What happened |
|---|---|---|---|
| 22 Dec | reviewer | Checked the project setup | Found that the README gave a Node.js version too old to run the tests. Fixed |
| 22 Dec | data-engineer | Opened the source page for all 27 Thai cars | Corrected 11 ground clearances, moved foreign figures to Thai pages and added 4 cars |
| 22 Dec | reviewer | Opened every car source link again | All the numbers matched. Found three entries that could make a car look higher than it is. Fixed |
| 22 Dec | data-engineer | Built the flood records, then found roads and car parks on OpenStreetMap | 195 roads, 169 of them placed on the map, and 1,640 car parks |
| 22 Dec | reviewer | Recalculated the flood records and map distances | The flood records matched. Found one road pinned about 3.5 km from where it really is, and about 95 open car parks shown as further from a flood road than they are. Fixed |
| 22 Dec | core-builder | Wrote the code that loads and checks the data files | Bad data stops the app instead of being skipped |
| 22 Dec | reviewer | Fed bad records to the loader | A height ten times too big got through. The loader now checks ranges |
| 22 Dec | reviewer | Recalculated the new depth test and checked every English name | The numbers matched and no future floods leaked in. Found two car parks labelled with a road when they are on a side street. Fixed |
| 22 Dec | reviewer | Recalculated everything after more roads were joined and 8 car parks removed | The numbers matched. Found one rule with no test. Added |
| 22 Dec | test-writer | Wrote the decision rule tests before the code existed | Covered all 17 example cases and thousands of combinations of the safety rules |
| 22 Dec | core-builder | Wrote the decision rules | Passed every test without changing one. Bad flood records count as no record |
| 22 Dec | reviewer | Wrote the rules again separately and compared 13.5 million answers | No differences. Found that a car height typed in millimetres (163, not 16.3) came out as Safe. Fixed |
| 22 Dec | test-writer | Wrote the forecast tests before the code existed | Covered timeouts, errors, broken replies and old numbers |
| 22 Dec | core-builder | Wrote the forecast and outlook code | Passed every test. Noticed that a saved forecast could miss a day just after midnight. Fixed |
| 22 Dec | reviewer | Sent the forecast code slow, old and broken replies | A failed forecast never turned into low rain. Found that a reply for the wrong dates was accepted as today's. Fixed |
| 22 Dec | test-writer | Wrote the safer parking tests before the code existed | Covered every ranking rule, and checked them from all 185 roads |
| 22 Dec | core-builder | Wrote the safer parking code | Passed every test. Pointed out that flood roads missing from the map can't be measured against |
| 22 Dec | reviewer | Ranked all 1,632 car parks again with separate code, from 5,185 places | No differences. Found one flood road that the map lists under a slightly different name. Fixed later that day |
| 22 Dec | reviewer | Checked the rules, forecast and parking together, with over a million combinations | No wrong Safe, and no Remove now with water present. Found three forecast checks with no test. Added |
| 22 Dec | reviewer | Checked the map fix and the rule that stops one place being suggested twice, with separate code | No differences on 185 roads and 5,000 random points. Found a missing test for the shown names. Added |
| 22 Dec | data-engineer | Cut the lines of our flood roads out of the saved map data | 170 roads in a 117 KB file. The other 15 have no line, because we don't draw guesses |
| 22 Dec | test-writer | Wrote tests for the 7-day forecast, the height box and every sentence on the result card before the code existed | Pointed out that picking the example by hand would wrongly show the "Example" label. Fixed |
| 22 Dec | core-builder | Wrote the 7-day forecast and the words for every result | Passed every test. The answer still uses only today and tomorrow |
| 22 Dec | reviewer | Read every kind of sentence from 547,584 combinations | No wrong Safe. Found that "The worst flood on Sukhumvit was 30 cm" was only true for one district, and that a door-sill height typed as the car's height could come out as Safe. Both fixed |
| 22 Dec | test-writer | Wrote the screen tests, and browser tests at laptop and phone size | Covered keyboard use, long road names and a failed forecast |
| 22 Dec | ui-builder | Built the top bar, the result card, the drawing, the map, the parking list, the flood history and the rain panel | Moved the map buttons on phones only to suit a test. Put back, and the test was changed instead |
| 22 Dec | reviewer | Tried to break the finished screen | Found that "Stay away" vanished if you changed the kind of spot before choosing a car. Also found that only 3 of 16 deliberate mistakes failed a test. Fixed, and now all 16 do |
| 22 Dec | reviewer | Tried to break the map | Found errors when the map closed during a zoom, and that a tap zoomed the map back out. Both fixed |
| 22 Dec | reviewer | Checked everything together, with 2.2 million combinations and random clicks in a browser | "Stay away" always held. Found that a garage height typed for one road stayed for the next, and could say Safe for a garage nobody measured. Fixed |
| 22 Dec | reviewer | Checked the map on all 185 roads at six screen widths, with about 2,200 taps, zooms and drags | The pin and all three numbers could always be seen. Found that no test would notice if the line from a moved number to its car park was missing. Added |
| 23 Dec | data-engineer | Trained a small flood model on past rain forecasts, with the 2026 results locked away | Said openly that it barely beat a plain rain cutoff on 2025. Its first run printed counts that hinted at 2026 totals, after the model was already chosen. Removed |
| 23 Dec | reviewer | Checked the data and retrained the model with separate code, before the 2026 test was run | Same model, no leaks. Had the switch that allowed a second test removed, and warned that the archive holds fresher forecasts than a driver sees |
| 23 Dec | test-writer | Wrote tests for the citywide flood line before it existed | They also check the rain table in the app against the original data file |
| 23 Dec | core-builder | Connected the rain table, because our model only tied with plain rain | No answer in the app changed |
| 23 Dec | ui-builder | Added one line to the rain panel | The laptop layout stayed the same height |
| 23 Dec | reviewer | Worked out the 2026 test again with separate code, and compared 635,800 answers before and after | Same result, and no answer changed. Found a sentence about "floods on record" showing on a road with no records. Fixed |
| 23 Dec | data-engineer | Downloaded 1.56 million public reports, cleaned them and trained a model on those up to October 2025, with 2026 locked | Found points used as default pins and left them out. Also found and fixed its own small leak: a clean-up rule could see one month too far |
| 23 Dec | reviewer | Rebuilt the 2025 results with separate code before the 2026 test was run | No leak and no personal data. But 13 of 18 deliberate mistakes passed the tests, and 3,046 squares with a flood next door were missing from the app's data. Both fixed |
| 23 Dec | test-writer | Wrote tests for the new level before the code existed | One test looks for phone numbers, emails and report ids in every public file |
| 23 Dec | core-builder | Connected the level to the rules and read the data file in the browser | All 98,057 squares read the same in the app as in Python |
| 23 Dec | reviewer | Compared 3.3 million answers before and after | Only the intended answers changed. Found a sentence that wasn't true outside Bangkok, a wrong claim in the report, and a level that wasn't read out. All fixed |
| 23 Dec | ui-builder | Built the panel for unlisted roads | It is read out by screen readers after a tap, and disappears when water is there |
| 23 Dec | test-writer, core-builder, ui-builder | Built the Share link and "Forget my car", tests first | A link only opens if the app would write exactly the same link again |
| 23 Dec | reviewer | Attacked the links with junk, code and 100,000 repeated values | None got through. Found that the wrong car could stay remembered, and that no test would notice a link unticking a warning. Both fixed |
| 23 Dec | data-engineer | Added the official Thai names of districts and roads to the data | Nothing else in the two files changed |
| 23 Dec | test-writer | Wrote tests that fail if a sentence is missing in Thai, a number differs, or English is left on the Thai screen | Two of its guesses about Thai text were wrong and were corrected |
| 23 Dec | core-builder | Moved every sentence into one file and wrote the Thai | The English stayed the same in more than 50,000 comparisons |
| 23 Dec | reviewer | Translated the Thai back without seeing the English, then compared | No order had become weaker. One Safe sentence claimed more than the English. Fixed, with about ten others that read badly |
| 23 Dec | ui-builder | Built the language switch and put both languages on every screen | Also found that the map background was read out in English |
| 23 Dec | reviewer | Attacked the finished Thai screens in two browsers | No answer changed with the language. But swapping the Thai labels for "basement" and "upper floor" passed every unit test. Now each of those sentences is checked word for word |
| 23 Dec | reviewer | Tried to break the finished app: 11.7 million answers in both languages against its own rules, and 420 random click runs in two browsers | No wrong answer. Found that an old forecast arriving late around midnight could replace a new one, that a page left open overnight showed yesterday's rain for up to 8 seconds, and that high contrast mode hid the chosen spot. All fixed |
| 23 Dec | reviewer | Checked every number in the public documents, then scored the project as a strict judge | No wrong number in the main tables. But nothing told readers that every car in our list is At risk on every listed street, and a claim about New York sensors had no data here. The first is now in the README, the second is gone |
| 23 Dec | reviewer | Attacked the warning reader and "Or describe it" with replies Gemini could give, before any real Gemini was used | Found 12 problems. The worst: "a basement in Bang Na" was filled in as Bang Na-Trat road, and could then say Safe. Also, the district and year of a pasted warning were not compared with its text. All fixed, with tests |
| 23 Dec | reviewer | Tried to fool "Or describe it" with 24 new messages to the real Gemini, after it had passed its final test | Found a wrong Safe: "you go down 60 cm from the road" was read as an entrance 60 cm high. We removed the whole feature |
| 23 Dec | reviewer | Checked that removing "Or describe it" broke nothing | Compared about 4.6 million answers before and after. None changed |
| 23 Dec | reviewer | Worked out our New York test again with separate code, before opening ours | Same numbers, and both pass marks missed. Pointed out that tidal corners made the result look better than it is on other streets. That is now in the report |
| 23 Dec | reviewer | Wrote a new rule for high garage entrances again on its own, compared about 15 million answers before and after, and measured every open car park against the flood roads | No wrong Safe: only the intended answers changed. Found that no test would notice if the city's deepest flood were typed in by hand instead of read from the data. Fixed |
