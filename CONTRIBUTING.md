# Contributing to pm-wrapped

Thanks for helping. Archetype rules, importers for more export formats, stopwords, card ideas, bug reports and docs are all welcome.

## Dev setup

```bash
git clone https://github.com/yashkkapilesh/pm-wrapped
cd pm-wrapped
node --version          # >= 20; there are no dependencies to install
npm test                # node --test
npm run lint            # syntax + project rules (browser safety, no eval, no trailing whitespace)
node bin/pm-wrapped.js demo
node bin/pm-wrapped.js web   # web app at http://127.0.0.1:8789/web/
```

After any change that affects numbers or output, regenerate the committed examples and review the diff:

```bash
node scripts/make-sample.js      # only if you changed the sample generator
node scripts/build-examples.js
git diff examples/ web/examples.js
```

CI fails if `examples/` or `web/examples.js` is out of date.

## Project layout

```
bin/pm-wrapped.js       CLI entry
src/csv.js              RFC 4180 CSV parser (browser-safe)
src/dates.js            date formats used by Jira, Linear and Slack
src/importers.js        Jira, Linear, ICS and Slack importers and content detection
src/ics.js, recur.js    calendar parsing and recurrence expansion
src/words.js            tokenizer, stopwords, most-used word
src/archetypes.js       the archetype rules
src/wrap.js             the engine: sources -> eight cards
src/render/*            SVG cards, HTML page, Markdown, terminal, badge, theme and text fitting
src/node/*              Node-only: CLI, config, LLM client, local web server
web/                    static web app (imports src/ directly)
scripts/                sample generator, example builder, font embedding, lint
skill/pm-wrapped/       Agent Skill
```

Everything under `src/` except `src/node/` must stay browser-safe: no `node:` imports, no network, no HTML-string DOM sinks. The lint script enforces this.

## How to add an archetype

Append an object to `ARCHETYPES` in `src/archetypes.js`:

```js
{
  id: 'shipper',
  name: 'The Shipper',
  line: 'Small, often, every week.',
  rule: 'Tickets completed per working week, against 6',
  score: (m) => (m.completionRate === null || m.ticketsPerWeek === null ? null : (m.completionRate * m.ticketsPerWeek) / 6),
  evidence: (m) => `${(m.completionRate * m.ticketsPerWeek).toFixed(1)} tickets done a week`,
}
```

A score of 1.0 is a strong match; return `null` when the data is missing. Add a test in `test/engine.test.js` that shows when it wins and when it does not. New metrics go in the `metrics` object in `src/wrap.js`.

## How to add an importer

Add a detector branch to `detectKind` and an `importX(text, name, zone)` function in `src/importers.js` that returns tickets (`Ticket`) or messages (`Message`). Add an invented fixture and tests. Never add network calls to the engine; live API adapters belong behind a flag in `src/node/`.

## Recording the demo

`docs/demo.tape` is a [vhs](https://github.com/charmbracelet/vhs) script: `vhs docs/demo.tape` writes `docs/demo.gif`.

## Ground rules

- Deterministic: the same files give the same cards. No clock reads, no randomness in the engine.
- Example data is invented (`.example` domains, no real names).
- Describe work patterns, never judge people.
