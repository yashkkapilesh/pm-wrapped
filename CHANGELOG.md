# Changelog

## Unreleased

- Improve report navigation, keyboard focus, mobile controls, and print behavior while retaining the tool-specific visual system.

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-05

### Added
- Importers for Jira CSV, Linear CSV, calendar `.ics` (recurrence, exceptions, time zones) and Slack channel JSON with `users.json`, detected from content.
- Eight deterministic cards: tickets written, most-used word, busiest meeting day, share of working hours in meetings, focus hours, longest-running ticket, regular collaborators by role, and a PM archetype picked by eight published rules.
- Story cards (1080x1350) and wide cards (1200x630) as self-contained SVG, plus a 1200x630 summary card of the whole deck.
- Static web app: swipe and tap on phones, arrow keys on desktop, PNG and SVG export per card, local file loading, name redaction.
- HTML summary page, Markdown, JSON and terminal output; shields.io badge; `--max-meetings` gate.
- `--redact` replaces collaborator names with roles and hides your name.
- Optional `--llm` year-end note (Anthropic, OpenAI-compatible, Ollama) that never changes a number.
- Bundled, seeded sample year (a fictional PM) and its generated outputs.

[0.1.0]: https://github.com/yashkkapilesh/pm-wrapped/releases/tag/v0.1.0
