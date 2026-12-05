# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |
| < 0.1 | No |

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: **Security > Report a vulnerability** on https://github.com/yashkkapilesh/pm-wrapped (private vulnerability reporting). Do not open a public issue, and do not attach real exports.

We aim to acknowledge reports within **3 business days**, give an initial assessment within **7 days**, and ship a fix for confirmed high-severity issues within **30 days**. We credit reporters in the release notes unless they prefer otherwise.

## Scope

In scope: the CLI, the CSV, ICS and Slack importers, recurrence expansion, all renderers (SVG cards, HTML, Markdown, terminal), the web app in `web/`, the local server (`pm-wrapped web`) and the optional LLM client.

Out of scope: vulnerabilities in Jira, Linear, Slack, calendar providers or LLM providers, and issues that need an attacker to already control your machine.

## Threat model (local-first)

Tracker, calendar and chat exports are personal and company data. The tool is built so that data stays on your machine.

- **Input is untrusted.** Files are capped at 20 MB, CSVs at 100,000 rows, Slack files at 200,000 messages, calendars at 20,000 events and 3,000 occurrences per recurring event. Parsing is linear; nothing is executed. No `eval`, no dynamic code, no shell.
- **Output is escaped.** Every export-derived string is escaped in SVG and HTML, measured and ellipsized to fit. The HTML page ships with `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:` and no scripts. Terminal output strips control characters. Markdown escapes HTML and table syntax.
- **Web app.** Static files only, strict CSP (`default-src 'self'; script-src 'self'`), no network requests, no third-party code, no storage, DOM built with `textContent` only. Files are read with the File API and never leave the tab. `pm-wrapped web` binds to 127.0.0.1, serves only `web/` and `src/`, and rejects path traversal, including URL-encoded `..%2f`, by checking the resolved path.
- **Network.** None by default. `--llm` is opt-in, prints how much is sent and where before sending, sends only card values, captions (no ticket titles) and archetype scores with names scrubbed, requires HTTPS for remote providers (plain HTTP only for localhost) and times out after 60 seconds. API keys come from environment variables only and are never written to disk or logs.
- **Sharing.** `--redact` (and "Hide names" in the web app) replaces collaborator names with roles, hides your name and scrubs names, emails and links from ticket titles before anything is rendered.
