import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/index.js';
import { renderStory, renderWide, renderDeck, renderHtml, renderMarkdown, renderTerminal, badgeUrl, badgeEndpoint, lockup } from '../src/render/index.js';
import { esc, escMd, truncate } from '../src/render/escape.js';
import { textWidth, ellipsize, fitText, fitLine, trackedWidth, DUOTONES } from '../src/render/theme.js';
import { FILES, CONFIG, MINI_JIRA } from './helpers.js';

const w = analyze(FILES, { me: CONFIG.me, people: CONFIG.people });
const EVIL = '<script>alert(1)</script> & "x"';
const evilJira = `Summary,Issue key,Issue Type,Reporter,Assignee,Created,Resolved,Description\n"${EVIL.replace(/"/g, '""')}",X-1,Story,Me,"${EVIL.replace(/"/g, '""')}",2026-01-05,2026-09-01,"${EVIL.replace(/"/g, '""')} ${'longword'.repeat(20)}"\n`;
const evil = analyze([{ name: 'e.csv', text: evilJira }], { me: ['Me'] });

test('escape: html, markdown, control characters, truncate', () => {
  assert.equal(esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(esc('a\u0001b'), 'ab');
  assert.equal(escMd('a|b*<i>'), 'a\\|b\\*&lt;i&gt;');
  assert.equal(truncate('abcdef', 4), 'abc…');
});

test('text: measuring, ellipsis and fitting stay inside the width', () => {
  assert.ok(textWidth('WWW', 100, 900) > textWidth('iii', 100, 900));
  const e = ellipsize('A very long collaborator name indeed', 200, 24, 700);
  assert.ok(e.endsWith('…') && textWidth(e, 24, 700) <= 200);
  const f = fitText('You wrote 315 tickets and spent 38% of 2026 in meetings', { maxWidth: 440, maxSize: 54, minSize: 34, maxLines: 4 });
  for (const l of f.lines) assert.ok(textWidth(l, f.size, 800) <= 440);
  const size = fitLine('Wednesday', 920, 500, 900, -0.025);
  assert.ok(trackedWidth('Wednesday', size, 900, -0.025) <= 920);
});

test('duotones: every card has a field and an ink', () => {
  for (const c of w.cards) assert.ok(DUOTONES[c.id]?.field && DUOTONES[c.id]?.ink, c.id);
});

test('story card: full-size root, full-bleed field, lockup, embedded font', () => {
  for (const c of w.cards) {
    const svg = renderStory(w, c);
    assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="1080" height="1350" viewBox="0 0 1080 1350"/);
    assert.ok(svg.includes(`<rect width="1080" height="1350" fill="${DUOTONES[c.id].field}"/>`));
    assert.ok(svg.includes('github.com/yashkkapilesh/pm-wrapped'));
    assert.ok(svg.includes('@font-face'));
    assert.ok(!/<script|href=|xlink/i.test(svg));
  }
});

test('wide card and summary card are 1200x630', () => {
  assert.match(renderWide(w, w.cards[3]), /width="1200" height="630" viewBox="0 0 1200 630"/);
  const deck = renderDeck(w);
  assert.match(deck, /width="1200" height="630"/);
  for (const c of w.cards) assert.ok(deck.includes(DUOTONES[c.id].field));
});

test('cards without the font embed (for the HTML page) are much smaller', () => {
  assert.ok(renderStory(w, w.cards[0], { embedFont: false }).length < 20_000);
});

test('svg escapes hostile ticket text and keeps it bounded', () => {
  for (const c of evil.cards) {
    const svg = renderStory(evil, c) + renderWide(evil, c);
    assert.ok(!svg.includes('<script>'), c.id);
  }
  assert.ok(renderDeck(evil).length > 0);
});

test('captions are measured: no caption line exceeds the story width', () => {
  for (const c of [...w.cards, ...evil.cards]) {
    const svg = renderStory(w, c, { embedFont: false });
    for (const m of svg.matchAll(/font-size="(\d+)" font-weight="700" fill="[^"]+">([^<]+)<\/text>/g)) {
      const text = m[2].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      assert.ok(textWidth(text, Number(m[1]), 700) <= 921, `${c.id}: ${text}`);
    }
  }
});

test('lockup shrinks to fit narrow widths', () => {
  const small = lockup(0, 10, 300, 24, '#000');
  assert.match(small, /font-size="(1[3-9])"/);
});

test('html: CSP, no scripts, all eight cards inline, escaped data', () => {
  const html = renderHtml(evil);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"/);
  assert.ok(!/<script/i.test(html.replace(/&lt;script&gt;/g, '')));
  assert.equal((html.match(/<svg /g) ?? []).length, 8);
  assert.ok(html.includes('&lt;script&gt;'));
});

test('html: sample has the finding as title and the family footer', () => {
  const html = renderHtml(w);
  assert.ok(html.includes(`<h1>${w.headline}</h1>`));
  assert.ok(html.includes('Part of the PM tools family'));
  assert.ok(html.includes('prefers-color-scheme:dark'));
});

test('markdown escapes table syntax and HTML', () => {
  const md = renderMarkdown(evil);
  assert.ok(!md.includes('<script>'));
  assert.ok(md.includes('| 8 | Your PM archetype |'));
});

test('terminal: fits 80 columns, no colour codes when off, strips control chars', () => {
  const t = renderTerminal(w, { color: false });
  for (const line of t.split('\n')) assert.ok(line.length <= 80, line);
  assert.ok(!t.includes('\x1b['));
  assert.ok(renderTerminal(w, { color: true }).includes('\x1b['));
  const bad = analyze([{ name: 'j.csv', text: MINI_JIRA.replace('Export button', 'Export \x1b[31mbutton') }], { me: ['Me Person'] });
  assert.ok(!renderTerminal(bad, { color: false }).includes('\x1b'));
});

test('badge: shields URL and endpoint JSON', () => {
  assert.equal(badgeUrl(w), `https://img.shields.io/badge/PM%20Wrapped%202026-${encodeURIComponent(w.archetype.name)}-5B2EFF`);
  assert.deepEqual(badgeEndpoint(w), { schemaVersion: 1, label: 'PM Wrapped 2026', message: w.archetype.name, color: '5B2EFF' });
});
