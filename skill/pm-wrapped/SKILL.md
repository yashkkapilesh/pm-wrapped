---
name: pm-wrapped
description: Build a PM's year in review as eight story cards from Jira or Linear CSV exports, a calendar .ics and Slack JSON. Use when the user asks for "my year in product", "PM wrapped", "year in review", "how much time did I spend in meetings this year", "my most-used word", "my PM archetype", or wants shareable year-end cards from tracker and calendar exports.
---

# pm-wrapped

Turns exports into eight deterministic cards (tickets written, most-used word, busiest meeting day, meeting share, focus hours, longest-running ticket, regular collaborators, PM archetype) plus SVG/HTML artifacts. The numbers come from code; your job is to run it and then add commentary.

## Steps

1. Find the user's exports (Jira CSV, Linear CSV, `.ics`, Slack channel JSON and `users.json`). Ask which name or email is theirs if it is not obvious.
2. Run the CLI (deterministic, offline):
   ```bash
   npx pm-wrapped <files or folder> --me "Their Name" -f json -o wrapped.json
   npx pm-wrapped <files or folder> --me "Their Name" --cards cards/ -f html -o wrapped.html
   ```
   Add `--redact` if the cards will be shared publicly, `--year 2026` to pick a year, `--tz Europe/London` if times look shifted.
3. Read `wrapped.json` and write 4 to 6 sentences of commentary: what the year looked like, the most surprising card, one habit worth keeping and one to try next year (for example protecting a focus block on the busiest meeting day). Quote the figures exactly; never recompute or contradict them.
4. Point the user to `cards/` (eight 1080x1350 SVG cards and `summary.svg`) and `wrapped.html`. For PNGs, suggest `npx pm-wrapped web` and the Download PNG button.

## Rules

- Talk about work patterns, never judge the person or name colleagues negatively.
- Do not send export contents anywhere. `--llm` is optional and only sends card values and captions.

## If the CLI is not installed

Use `node bin/pm-wrapped.js` from a clone of https://github.com/yashkkapilesh/pm-wrapped (Node 20+, no dependencies). If Node is unavailable, compute only what you can verify from the files (ticket counts by month, meeting hours by weekday) and say clearly that the archetype and cards need the tool.
