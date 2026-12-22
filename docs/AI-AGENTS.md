# How AI agents helped build this

We built this with Claude Code. A main session planned the work, checked it and made the commits. Five smaller agents
each had one job.

| Agent | Model | Job |
|---|---|---|
| data-engineer | Opus | Flood data, road locations, model training |
| core-builder | Opus | Decision rules, forecast and parking |
| ui-builder | Sonnet | Screens and components |
| test-writer | Sonnet | Tests, written before the code |
| reviewer | Opus | Checked each task. It could not edit files |

## Log

| Date | Agent | Job | What happened |
|---|---|---|---|
| 22 Dec | reviewer | Checked the project setup | Found that the README gave a Node.js version too old to run the tests. Fixed |
