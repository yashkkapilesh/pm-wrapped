import { enhanceHtml } from './presentation.js';
// Self-contained HTML summary: the finding on a violet band, the deck of eight cards as the
// picture, then the tables behind every card. No scripts, no external resources, strict CSP,
// embedded fonts. All user-derived text is escaped.
import { esc } from './escape.js';
import { renderStory } from './card.js';
import { TOOL, REPO, FAMILY, fontFaceCss, SANS, MONO } from './theme.js';
import { MONTHS, DOW_LONG } from '../time.js';

export const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

export const STYLE = `
:root{--bg:#fff;--ink:#111;--ink2:#555;--rule:#e4e4e4;--band:#5b2eff;--band-ink:#f2edff;--band-rule:rgba(242,237,255,.35);--bar:#5b2eff;color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#121212;--ink:#f2f2f2;--ink2:#a8a8a8;--rule:#2e2e2e;--band:#4a22e0;--bar:#9d85ff;color-scheme:dark}}
:root[data-theme=dark]{--bg:#121212;--ink:#f2f2f2;--ink2:#a8a8a8;--rule:#2e2e2e;--band:#4a22e0;--bar:#9d85ff;color-scheme:dark}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 ${SANS};font-kerning:normal}
.wrap{width:min(1120px,calc(100% - 2 * max(5vw,16px)));margin-inline:auto}
.wrap>*,.grid>*{min-width:0}
code,.mono{font-family:${MONO};font-size:13px}
.band{background:var(--band);color:var(--band-ink)}
.band .wrap{padding:24px 0 40px}
.top{display:flex;justify-content:space-between;align-items:baseline;gap:8px 24px;flex-wrap:wrap}
.mark{font-weight:900;font-size:24px;letter-spacing:-.02em}
.meta{margin:0;font-size:13px}
h1{font-size:clamp(34px,4.6vw,52px);font-weight:800;line-height:1.05;letter-spacing:-.02em;margin:40px 0 16px;max-width:18ch;text-wrap:balance}
.lede{margin:0;max-width:70ch}
.figures{display:flex;flex-wrap:wrap;gap:24px 0;margin:40px 0 0;padding:0}
.fig{margin:0;padding:0 28px;border-left:1px solid var(--band-rule);display:flex;flex-direction:column-reverse}
.fig:first-child{padding-left:0;border-left:0}
.fig dd{margin:0;font-size:44px;font-weight:900;line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums;white-space:nowrap}
.fig dt{font-size:13px;margin-top:8px}
.deck{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin:40px 0 0}
.deck svg{display:block;width:100%;height:auto}
main{padding:48px 0 16px}
h2{font-size:24px;font-weight:700;line-height:1.2;letter-spacing:-.01em;margin:0 0 16px}
section{margin:0 0 56px}
.intro{color:var(--ink2);margin:-8px 0 20px;max-width:70ch}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:56px;align-items:start}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse}
th{font-size:13px;font-weight:700;text-align:left;color:var(--ink2);padding:8px 12px 8px 0;border-bottom:1px solid var(--ink);white-space:nowrap}
td{padding:10px 12px 10px 0;border-bottom:1px solid var(--rule);vertical-align:top}
.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
td.k{font-family:${MONO};font-size:13px;white-space:nowrap;padding-top:12px}
tr.win td{font-weight:700}
.bar{display:block;height:6px;background:var(--bar);margin-top:6px;min-width:2px}
.sub{display:block;font-size:13px;color:var(--ink2)}
.method{max-width:70ch;color:var(--ink2)}
.method li{margin:4px 0}
.warn{color:var(--ink2);font-size:13px}
footer{border-top:1px solid var(--rule);margin-top:24px}
.lockup{display:flex;flex-wrap:wrap;gap:4px 16px;padding:20px 0 8px;font-size:13px;color:var(--ink2)}
.lockup b{color:var(--ink);font-weight:700}
.priv{font-size:13px;color:var(--ink2);margin:0;padding:0 0 32px;max-width:90ch}
@media (max-width:900px){.deck{grid-template-columns:repeat(2,minmax(0,1fr))}.grid{grid-template-columns:minmax(0,1fr);gap:0}}
@media (max-width:560px){.fig{padding:0 16px}.fig dd{font-size:32px}.fig:nth-child(4){padding-left:0;border-left:0}.deck{gap:10px}}
@media print{.band{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

/**
 * @typedef {import('../wrap.js').Wrapped} Wrapped
 */

/** @param {number} n */
const num = (n) => Math.round(n).toLocaleString('en-US');

/**
 * A bar cell scaled to a maximum.
 * @param {number} v
 * @param {number} max
 */
function bar(v, max) {
  return `<span class="bar" style="width:${max ? Math.max(1, Math.round((v / max) * 100)) : 0}%"></span>`;
}

/**
 * Render the HTML summary.
 * @param {Wrapped} w
 * @param {{note?: string}} [o]
 */
function raw_renderHtml(w, o = {}) {
  const c = Object.fromEntries(w.cards.map((x) => [x.id, x]));
  const figs = [
    ['Tickets written', c.tickets.empty ? 'none' : c.tickets.hero],
    ['Of working hours in meetings', c.meetings.empty ? 'none' : c.meetings.hero],
    ['Focus hours', c.focus.empty ? 'none' : c.focus.hero],
    ['Days, longest ticket', c.longest.empty ? 'none' : c.longest.hero],
    ['Regular collaborators', c.people.empty ? 'none' : c.people.hero],
  ];
  const deck = w.cards.map((x) => renderStory(w, x, { embedFont: false }).replace(/<svg /, '<svg class="card" ')).join('\n');
  const months = /** @type {number[]} */ (c.tickets.data.months);
  const monthly = /** @type {(number|null)[]} */ (c.meetings.data.monthly);
  const maxM = Math.max(1, ...months);
  const monthRows = MONTHS.map((m, i) => `<tr><td>${m}</td><td class="n">${num(months[i])}${bar(months[i], maxM)}</td><td class="n">${monthly[i] === null ? '' : `${Math.round(/** @type {number} */ (monthly[i]) * 100)}%`}</td></tr>`).join('');
  const avg = /** @type {number[]} */ (c.day.data.avgByDay);
  const hours = /** @type {number[]} */ (c.day.data.hoursByDay);
  const maxD = Math.max(1, ...avg);
  const dayRows = DOW_LONG.map((d, i) => (i > 4 && !hours[i] ? '' : `<tr${i === c.day.data.busiest && !c.day.empty ? ' class="win"' : ''}><td>${d}</td><td class="n">${num(hours[i])}</td><td class="n">${avg[i].toFixed(1)}${bar(avg[i], maxD)}</td></tr>`)).join('');
  const people = w.collaborators.map((p) => `<tr><td>${esc(p.name)}<span class="sub">${esc(p.role)}</span></td><td class="n">${num(p.meetings)}</td><td class="n">${num(p.tickets)}</td><td class="n">${num(p.messages)}</td></tr>`).join('');
  const words = /** @type {{word: string, count: number}[]} */ (c.word.data.words);
  const maxW = Math.max(1, ...words.map((x) => x.count));
  const wordRows = words.map((x, i) => `<tr${i === 0 ? ' class="win"' : ''}><td>${esc(x.word)}</td><td class="n">${num(x.count)}${bar(x.count, maxW)}</td></tr>`).join('');
  const L = c.longest.data;
  const longRows = c.longest.empty ? '' : [{ key: L.key, title: L.title, days: Number(String(c.longest.hero).replace(/,/g, '')), open: L.open }, ...L.runnersUp]
    .map((t, i) => `<tr${i === 0 ? ' class="win"' : ''}><td class="k">${esc(t.key)}</td><td>${esc(t.title)}</td><td class="n">${num(t.days)}</td><td>${t.open ? 'Open' : 'Closed'}</td></tr>`).join('');
  const arch = w.archetype.ranked.map((a, i) => `<tr${i === 0 ? ' class="win"' : ''}><td>${esc(a.name)}<span class="sub">${esc(a.rule)}</span></td><td>${a.score === null ? 'No data' : esc(a.evidence)}</td><td class="n">${a.score === null ? '' : `${Math.round(a.score * 100)}%`}</td></tr>`).join('');
  const sources = w.sources.map((s) => `<tr><td class="k">${esc(s.name)}</td><td>${esc({ jira: 'Jira CSV', linear: 'Linear CSV', ics: 'Calendar (.ics)', slack: 'Slack channel', 'slack-users': 'Slack users' }[s.kind] ?? s.kind)}</td><td class="n">${num(s.count)}</td></tr>`).join('');
  const t = w.totals;
  const who = w.me.name ? esc(w.me.name) : 'You';
  const meta = `${w.year}. ${who}${w.me.inferred ? ' (guessed from the data)' : ''}. Times in ${esc(w.zone)}.${o.note ? ` ${esc(o.note)}` : ''}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="no-referrer">
<title>${esc(`PM Wrapped ${w.year}: ${w.headline}`)}</title>
<style>${fontFaceCss({ mono: true })}${STYLE}</style>
</head>
<body>
<header class="band">
<div class="wrap">
<div class="top"><span class="mark">pm-wrapped</span><p class="meta">${meta}</p></div>
<h1>${esc(w.headline)}</h1>
<p class="lede">${esc(w.summary)}</p>
<dl class="figures">${figs.map(([k, v]) => `<div class="fig"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
</div>
</header>
<main class="wrap">
<section aria-label="The eight cards">
<h2>The deck</h2>
<p class="intro">Eight cards, one number or word each. Export any of them as PNG or SVG from the web app, or with <code>pm-wrapped --cards dir/</code>.</p>
<div class="deck">${deck}</div>
</section>
<div class="grid">
<section><h2>Month by month</h2><div class="scroll"><table><thead><tr><th>Month</th><th class="n">Tickets written</th><th class="n">Meeting share</th></tr></thead><tbody>${monthRows}</tbody></table></div></section>
<section><h2>Meetings by weekday</h2><div class="scroll"><table><thead><tr><th>Day</th><th class="n">Hours in the year</th><th class="n">Hours a day</th></tr></thead><tbody>${dayRows}</tbody></table></div></section>
</div>
<div class="grid">
<section><h2>Who you worked with</h2><p class="intro">Shared meetings of ten people or fewer, tickets passed between you, Slack threads and mentions.</p><div class="scroll"><table><thead><tr><th>Person</th><th class="n">Meetings</th><th class="n">Tickets</th><th class="n">Slack</th></tr></thead><tbody>${people || '<tr><td colspan="4">No collaborators found.</td></tr>'}</tbody></table></div></section>
<section><h2>Words you used most</h2><p class="intro">Ticket titles, descriptions and your Slack messages, without common words or anyone's name.</p><div class="scroll"><table><thead><tr><th>Word</th><th class="n">Times</th></tr></thead><tbody>${wordRows || '<tr><td colspan="2">No text found.</td></tr>'}</tbody></table></div></section>
</div>
<section><h2>Longest-running tickets</h2><div class="scroll"><table><thead><tr><th>Ticket</th><th>Title</th><th class="n">Days</th><th>Status</th></tr></thead><tbody>${longRows || '<tr><td colspan="4">No tickets found.</td></tr>'}</tbody></table></div></section>
<section><h2>How the archetype was picked</h2><p class="intro">Each rule scores your year against a fixed benchmark; 100% is a strong match. The highest score wins.</p><div class="scroll"><table><thead><tr><th>Archetype and rule</th><th>Your year</th><th class="n">Score</th></tr></thead><tbody>${arch}</tbody></table></div></section>
<div class="grid">
<section><h2>Sources</h2><div class="scroll"><table><thead><tr><th>File</th><th>Kind</th><th class="n">Rows</th></tr></thead><tbody>${sources}</tbody></table></div>${w.warnings.length ? `<ul class="warn">${w.warnings.slice(0, 8).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>
<section><h2>How it is measured</h2><ul class="method">
<li>Working days are weekdays between your first and last activity, minus all-day out-of-office events and runs of three or more silent weekdays: ${num(t.workdays)} this year.</li>
<li>Meeting share is meeting time inside ${clock(w.settings.dayStart)} to ${clock(w.settings.dayEnd)} on working days, overlaps merged. Events need at least one other person; focus blocks, lunch and declined events do not count.</li>
<li>Focus hours are gaps of ${w.settings.minFocus} minutes or more with no meeting inside the working window.</li>
<li>Tickets written are tickets you reported in Jira or created in Linear this year${t.ticketScope === 'all' ? ' (no ticket matched you, so every ticket counts)' : ''}.</li>
</ul></section>
</div>
</main>
<footer class="wrap">
<div class="lockup"><b>${TOOL}</b><span>${FAMILY}</span><span>${REPO}</span></div>
<p class="priv">Generated locally from your exports. Nothing was uploaded; the same files always give the same cards.${w.redacted ? ' Names are redacted.' : ''}</p>
</footer>
</body>
</html>
`;
}

/** @param {number} m minutes after midnight */
function clock(m) {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function renderHtml(...args) { return enhanceHtml(raw_renderHtml(...args)); }
