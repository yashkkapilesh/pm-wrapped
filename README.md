# pm-wrapped

Your year in product as eight story cards, for PMs, POs, BAs and TPMs. Drop in Jira or Linear CSV exports, a calendar `.ics` and Slack JSON; get tickets written, word of the year, busiest meeting day, meeting share, focus hours, longest-running ticket, collaborators and your PM archetype. Runs in your browser or terminal. Nothing is uploaded.

[![CI](https://github.com/yashkkapilesh/pm-wrapped/actions/workflows/ci.yml/badge.svg)](https://github.com/yashkkapilesh/pm-wrapped/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-111111.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-5B2EFF.svg)](CONTRIBUTING.md)

![The eight cards from the bundled sample year](docs/cards.png)

![The web app: swipe on a phone, arrow keys on a desktop, PNG and SVG export](docs/web-app.png)

## What's New

**v0.1.0 (2026-12-05).** First release: Jira, Linear, ICS and Slack importers, eight cards in story (1080x1350) and wide (1200x630) sizes, a summary card, the web app, an HTML summary page, eight archetype rules and a seeded sample year.

## Quickstart

```bash
npx pm-wrapped demo                                   # keyless demo on the bundled sample year
npx pm-wrapped jira.csv calendar.ics --me "Your Name" --cards cards/
npx pm-wrapped exports/ -f html -o wrapped.html       # a folder works too
npx pm-wrapped web                                    # the web app on 127.0.0.1:8789
```

From source (Node 20+, no dependencies):

```bash
git clone https://github.com/yashkkapilesh/pm-wrapped && cd pm-wrapped
node bin/pm-wrapped.js demo
node bin/pm-wrapped.js web
```

Where to get the exports: Jira (filter, Export, CSV all fields), Linear (Settings, Import / export, Export CSV), Google Calendar (Settings, Import and export, Export) or Outlook (Save calendar), Slack (workspace export; use the channel JSON files and `users.json`).

## Sample output

Real output of `npx pm-wrapped demo` (Riley Park is a fictional PM):

```text
pm-wrapped 0.1.0  2026  Riley Park  times in Europe/London

You wrote 315 tickets and spent 38% of 2026 in meetings
Riley Park's 2026 in product, in eight cards. Archetype: The Closer. Word of
the year: export.

1  Tickets written         315                tickets
   About 7 a working week. March was the busiest month, with 45.
2  Your most-used word     export
   You wrote it 1,064 times in tickets and messages. Runner-up: invoice.
3  Busiest meeting day     Tuesday
   Tuesdays averaged 4.7 hours of meetings. Fridays averaged 1.7.
4  Time in meetings        38%                of working hours
   726 hours across 1,313 meetings. That is 18 working weeks.
5  Focus hours             707                hours
   Stretches of 90+ minutes with no meetings. Your longest: 6.8 hours on
   Friday 2 Oct.
6  Longest-running ticket  233                days
   FERN-115, "Bulk export for invoice history", was open from 14 Jan to 4
   Sep.
7  Regular collaborators   30                 people
   Most of all: Tomas (engineer) and Aiko (designer).
8  Your PM archetype       The Closer
   Tickets you opened got finished, and quickly.
```

Every committed output is in [`examples/output/`](examples/output/): the [cards](examples/output/cards/), the [summary card](examples/output/summary.svg), the [HTML page](examples/output/wrapped.html) (and a [redacted one](examples/output/wrapped-redacted.html)), [Markdown](examples/output/wrapped.md) and [JSON](examples/output/wrapped.json).

![HTML summary page](docs/report.png)

## Why not a generic year-in-review template?

Templates ask you to type numbers you do not have. Tracker dashboards show the team, not you, and nothing in them is shareable. pm-wrapped reads the exports you already have, computes every figure with plain rules, and gives you cards you can post, with names hidden if you want. No account, no upload, no API key.

## How it works

| Card | Computed from | Rule |
| --- | --- | --- |
| Tickets written | Jira Reporter, Linear Creator | Tickets you created in the year; by month |
| Most-used word | Your ticket titles and descriptions, your Slack messages | Stopwords, links, ticket keys, emails and everyone's names removed; plurals folded |
| Busiest meeting day | Calendar | Weekday with the most meeting hours (overlaps merged) |
| Time in meetings | Calendar | Meeting time inside the working window (default 09:00 to 17:00) on working days, divided by working hours |
| Focus hours | Calendar | Gaps of 90+ minutes with no meeting inside the working window |
| Longest-running ticket | Jira, Linear | Created to resolved (or to the end of your data) for tickets you wrote or own |
| Regular collaborators | Calendar, trackers, Slack | Shared meetings of 10 or fewer, tickets passed between you, threads and mentions; 5+ interactions counts as regular |
| PM archetype | All of the above | Eight rules below; highest score wins |

Meetings need at least one other person. Focus blocks ("Focus time", "Deep work", "Lunch"), declined events, cancelled events and anything on an out-of-office day are not meetings. Working days are weekdays between your first and last activity, minus out-of-office days and runs of three or more silent weekdays.

### Archetypes

| Archetype | Scores you on | Card line |
| --- | --- | --- |
| The Diplomat | Share of working hours in meetings, against 45% | You held the room together. Most of the roadmap was negotiated out loud. |
| The Scribe | Tickets written per working week, against 8 | If it was not written down, it did not happen. You wrote it down. |
| The Deep Worker | Share of working hours in focus blocks of 90+ minutes, against 50% | You guarded long stretches of quiet time and spent them well. |
| The Closer | Completion rate of your tickets, against 85%, slowed by a median cycle over 14 days | Tickets you opened got finished, and quickly. |
| The Firefighter | Share of your tickets that are bugs, against 40% | When something broke, it came to you first. |
| The Connector | Regular collaborators, against 40 | You worked across more teams than most people know exist. |
| The Gardener | Share of your tickets open longer than 90 days, against 25% | You planted long bets and kept watering them. |
| The Broadcaster | Slack messages per working day, against 25 | Your updates kept everyone in the loop, every single day. |

Each score is your figure divided by the benchmark (100% = a strong match). The highest wins; ties go to the earlier row.

Add your own in `src/archetypes.js` (see [CONTRIBUTING](CONTRIBUTING.md)).

## Web app

`npx pm-wrapped web` (or serve `web/` and `src/` from any static host). It opens on the sample year. Drop your exports on it; files are read with the File API and never leave the tab. Swipe or tap the card edges on a phone, use the arrow keys, Home and End on a desktop. Each card downloads as PNG (canvas, no network) or SVG in story or wide size, and "Summary page" downloads the HTML page. "Hide names" redacts collaborators.

## Agent skill

Claude Code: copy `skill/pm-wrapped/` to `~/.claude/skills/`. Codex, Cursor and Gemini CLI: point them at the same `skill/pm-wrapped/SKILL.md`. The skill runs the CLI for the numbers, then writes commentary on top.

## Privacy

- No network calls by default. The CLI and the web app work offline.
- `--redact` (or "Hide names") replaces collaborator names with roles ("Engineer A"), hides your name and scrubs names, emails and links from ticket titles.
- `--llm` is opt-in. It sends the card values, captions (not the ticket title) and archetype scores, with names scrubbed, to the provider you choose, and prints the size and destination first. It adds a short note and never changes a number.

## Configuration

A `.pmwrappedrc.json` in the working directory, or `pmwrapped.json` inside an input folder:

```json
{
  "me": ["Riley Park", "riley@fernhill.example"],
  "tz": "Europe/London",
  "dayStart": "09:00",
  "dayEnd": "17:00",
  "minFocus": 90,
  "people": { "Tomas Reyes": "Engineer", "Aiko Tanaka": "Designer" }
}
```

Flags override the file: `--me`, `--year`, `--tz`, `--role "Name=Role"`, `--day 08:30-16:30`, `--min-focus 60`, `--format text|json|md|html`, `--cards dir --size story|wide|both`, `--card summary.svg`, `--badge`, `--badge-json`, `--max-meetings 40` (exit 1 above the limit). LLM providers: `ANTHROPIC_API_KEY` (override the default model with `ANTHROPIC_MODEL`), `OPENAI_API_KEY` + `OPENAI_BASE_URL` + `OPENAI_MODEL`, or `OLLAMA_HOST` + `OLLAMA_MODEL`.

Badge for your profile README: `pm-wrapped demo --badge` prints

```markdown
[![PM Wrapped 2026: The Closer](https://img.shields.io/badge/PM%20Wrapped%202026-The%20Closer-5B2EFF)](https://github.com/yashkkapilesh/pm-wrapped)
```

## Roadmap

- GitHub, Asana and Notion exports as importers.
- Optional live adapters (Linear and Jira APIs) behind flags, tested with recorded fixtures.
- Team mode: one deck for a whole product team, without individual rankings.
- A ninth card for docs written (Confluence and Notion exports).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): `npm test`, `npm run lint`, how to add an archetype or an importer, and `docs/demo.tape` for recording a terminal demo with vhs.

## Part of the PM tools family

Free, local-first, deterministic tools for product people:

- [momtest-lint](https://github.com/yashkkapilesh/momtest-lint): grades the interviewer, not the interview: a deterministic Interviewer Score for customer-interview transcripts
- [contradiction-miner](https://github.com/yashkkapilesh/contradiction-miner): research synthesis that surfaces disagreement instead of averaging it away
- [pulse](https://github.com/yashkkapilesh/pulse): what the internet said about your product in the last 30 days, as a weekly digest
- [churn-autopsy](https://github.com/yashkkapilesh/churn-autopsy): a cause-of-death certificate and coroner's report for every customer you lost
- [interview-copilot](https://github.com/yashkkapilesh/interview-copilot): a quiet Chrome side-panel co-pilot for live interviews, with a coverage heatmap
- [prdroast](https://github.com/yashkkapilesh/prdroast): roast my PRD: a deterministic 12-dimension critic with a shareable score card
- [reqlint](https://github.com/yashkkapilesh/reqlint): ESLint for requirements: 25 EARS/INCOSE rules, SARIF, GitHub Action and VS Code extension
- [spec-bridge](https://github.com/yashkkapilesh/spec-bridge): compiles a PRD into GitHub Spec Kit / OpenSpec specs with EARS criteria and a gap report
- [receipts](https://github.com/yashkkapilesh/receipts): an evidence-graded PRD: every claim tagged and linked to its source
- [edge-oracle](https://github.com/yashkkapilesh/edge-oracle): the unhappy-path generator: a ranked edge-case matrix and Gherkin from a user story
- [spec-drift](https://github.com/yashkkapilesh/spec-drift): did we build what we specified? spec fidelity for every pull request
- [trace-graph](https://github.com/yashkkapilesh/trace-graph): why does this feature exist? quote-to-release traceability over a local graph
- [rice-calibrate](https://github.com/yashkkapilesh/rice-calibrate): a forecasting score for PMs: how well your RICE estimates matched reality
- [hippo-detector](https://github.com/yashkkapilesh/hippo-detector): roadmap provenance: which items came from evidence and which from the loudest voice
- [premortem](https://github.com/yashkkapilesh/premortem): a red-team panel of five personas for every bet, with a kill memo
- [roadmap-timemachine](https://github.com/yashkkapilesh/roadmap-timemachine): churn analytics for roadmaps: slips, thrash and zombie items over time
- [statusd](https://github.com/yashkkapilesh/statusd): cross-tool status diffs, written once for execs, engineering and sales
- [decision-ledger](https://github.com/yashkkapilesh/decision-ledger): product decision records detected from Slack and kept in a ledger
- [meeting-receipt](https://github.com/yashkkapilesh/meeting-receipt): the cost and outcome of every meeting, from a calendar export
- [alignment-radar](https://github.com/yashkkapilesh/alignment-radar): a misalignment heatmap: do we actually agree on the strategy?
- [exec-lens](https://github.com/yashkkapilesh/exec-lens): any doc rewritten as an exec brief, a sales FAQ and a risk view
- [ab-sanity](https://github.com/yashkkapilesh/ab-sanity): would your A/B test survive a stats reviewer?
- [track-audit](https://github.com/yashkkapilesh/track-audit): tracking plan versus code: missing, unplanned and renamed events
- [metric-tree](https://github.com/yashkkapilesh/metric-tree): north-star decomposition with every leaf checked against real events
- [launch-gate](https://github.com/yashkkapilesh/launch-gate): launch readiness checks in CI, with a go/no-go board
- [post-launch-review](https://github.com/yashkkapilesh/post-launch-review): an open post-launch evaluation: targets hit or missed, keep, iterate or kill
- [screen2process](https://github.com/yashkkapilesh/screen2process): as-is processes and BPMN from screen recordings and click logs
- [uat-runner](https://github.com/yashkkapilesh/uat-runner): from acceptance criteria to a recorded UAT run and an evidence pack
- [rules-archaeologist](https://github.com/yashkkapilesh/rules-archaeologist): business rules dug out of legacy code, with file:line traceability
- [change-impact](https://github.com/yashkkapilesh/change-impact): BRD diff and blast radius across stories, tests and APIs
- [pm-wrapped](https://github.com/yashkkapilesh/pm-wrapped): **this repo**
- [pm-bench](https://github.com/yashkkapilesh/pm-bench): an open benchmark of LLMs on PM work
- [product-sense-daily](https://github.com/yashkkapilesh/product-sense-daily): a daily product-sense puzzle
- [pm-interview-gym](https://github.com/yashkkapilesh/pm-interview-gym): mock PM interviews with rubric scoring
- [product-md](https://github.com/yashkkapilesh/product-md): product.md and a Product Context MCP server: the anchor standard

If pm-wrapped made you smile in December, a star helps other PMs find it.

## License

MIT. Fonts: Schibsted Grotesk and JetBrains Mono, SIL Open Font License 1.1 (`src/assets/fonts/OFL-*.txt`).
