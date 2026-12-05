import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyze, parseCsv, parseTable, parseDate, detectKind, importJira, importLinear, importSlack, importSlackUsers,
  topWords, tokenize, pickArchetype, ARCHETYPES, unionLength, freeGaps,
} from '../src/index.js';
import { FILES, CONFIG, MINI_ICS, MINI_JIRA } from './helpers.js';

const sample = () => analyze(FILES, { me: CONFIG.me, people: CONFIG.people });

test('csv: quotes, escaped quotes, newlines and CRLF', () => {
  const rows = parseCsv('a,b\r\n"x, y","he said ""hi"""\n"multi\nline",z\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'he said "hi"'], ['multi\nline', 'z']]);
});

test('csv: repeated headers collect with all()', () => {
  const { records } = parseTable('Labels,Labels,Name\nx,y,n\n');
  assert.deepEqual(records[0].all('labels'), ['x', 'y']);
  assert.equal(records[0].get('NAME'), 'n');
});

test('csv: BOM and blank lines are ignored', () => {
  assert.deepEqual(parseCsv('﻿a\n\n\nb\n'), [['a'], ['b']]);
});

test('dates: ISO with offset, wall time in zone, Jira and US formats', () => {
  assert.equal(parseDate('2026-03-12T10:15:00.000Z'), Date.UTC(2026, 2, 12, 10, 15));
  assert.equal(parseDate('2026-07-01 09:00', 'Europe/London'), Date.UTC(2026, 6, 1, 8, 0));
  assert.equal(parseDate('12/Mar/26 2:05 PM'), Date.UTC(2026, 2, 12, 14, 5));
  assert.equal(parseDate('12/Mar/26 12:30 AM'), Date.UTC(2026, 2, 12, 0, 30));
  assert.equal(parseDate('03/12/2026'), Date.UTC(2026, 2, 12));
});

test('dates: garbage and impossible dates give null', () => {
  for (const v of ['', 'soon', '2026-13-01', '40/Foo/26', 'x'.repeat(200)]) assert.equal(parseDate(v), null, v);
});

test('detectKind: content decides', () => {
  assert.equal(detectKind('x.txt', 'BEGIN:VCALENDAR\r\n'), 'ics');
  assert.equal(detectKind('a.csv', MINI_JIRA), 'jira');
  assert.equal(detectKind('a.csv', 'ID,Team,Title,Created\n'), 'linear');
  assert.equal(detectKind('c.json', '[{"type":"message","ts":"1.0"}]'), 'slack');
  assert.equal(detectKind('users.json', '[{"id":"U1","real_name":"A"}]'), 'slack-users');
  assert.equal(detectKind('notes.md', '# hello'), 'unknown');
});

test('jira importer: fields, resolution and labels', () => {
  const s = importJira(MINI_JIRA, 'j.csv', 'UTC');
  assert.equal(s.tickets.length, 3);
  const [a, b, c] = s.tickets;
  assert.equal(a.key, 'ABC-1');
  assert.equal(a.reporter, 'Me Person');
  assert.deepEqual(a.labels, ['export']);
  assert.equal(a.description, 'Export, "quoted", text');
  assert.equal(b.type, 'Bug');
  assert.equal(c.resolved, null);
  assert.equal(c.completed, false);
});

test('jira importer: rows without a date are skipped with a warning', () => {
  const s = importJira('Summary,Issue key,Created\nA,X-1,never\nB,X-2,2026-01-01\n', 'j.csv', 'UTC');
  assert.equal(s.tickets.length, 1);
  assert.match(s.warnings[0], /skipped 1 row/);
});

test('linear importer: completed vs canceled and bug label', () => {
  const csv = 'ID,Title,Creator,Assignee,Labels,Created,Completed,Canceled\nG-1,One,Me,Ana,"Bug, UI",2026-01-01T10:00:00Z,2026-01-05T10:00:00Z,\nG-2,Two,Me,Ana,,2026-01-01T10:00:00Z,,2026-01-03T10:00:00Z\n';
  const s = importLinear(csv, 'l.csv', 'UTC');
  assert.equal(s.tickets[0].type, 'Bug');
  assert.equal(s.tickets[0].completed, true);
  assert.equal(s.tickets[1].completed, false);
  assert.ok(s.tickets[1].resolved);
});

test('slack importer: messages, threads, mentions; users map ids', () => {
  const s = importSlack(JSON.stringify([{ type: 'message', user: 'U1', text: 'hi <@U2>', ts: '1767600000.1' }, { subtype: 'channel_join', ts: '1767600001.0' }]), 'eng.json');
  assert.equal(s.messages.length, 1);
  assert.equal(s.messages[0].channel, 'eng');
  assert.deepEqual(s.messages[0].mentions, ['U2']);
  const u = importSlackUsers('[{"id":"U2","real_name":"Ana Lopez"}]', 'users.json');
  assert.equal(u.users.U2, 'Ana Lopez');
  assert.throws(() => importSlack('{"nope":1}', 'x.json'), /array of Slack messages/);
});

test('words: stopwords, links, keys and emails are dropped; plurals fold', () => {
  assert.deepEqual(tokenize('Fix the ABC-12 export https://x.y/z for a@b.co please'), ['export']);
  const top = topWords(['exports export export', 'roadmap'], { top: 2 });
  assert.deepEqual(top[0], { word: 'export', count: 3 });
});

test('words: excluded names never win', () => {
  const top = topWords(['tomas tomas tomas pricing'], { exclude: new Set(['tomas']) });
  assert.equal(top[0].word, 'pricing');
});

test('intervals: union merges overlaps; gaps respect the minimum', () => {
  assert.equal(unionLength([[0, 60], [30, 90], [120, 150]]), 120);
  assert.deepEqual(freeGaps([[600, 660], [900, 960]], 540, 1020, 90), [[660, 900]]);
  assert.deepEqual(freeGaps([], 540, 1020, 90), [[540, 1020]]);
});

test('archetype: highest score wins, ties go to the earlier rule, null is skipped', () => {
  const base = { meetingPct: null, ticketsPerWeek: null, focusShare: null, completionRate: null, medianCycleDays: null, bugShare: null, collaborators: null, oldOpenShare: null, messagesPerDay: null };
  assert.equal(pickArchetype({ ...base, meetingPct: 0.6 }).winner.id, 'diplomat');
  assert.equal(pickArchetype({ ...base, meetingPct: 0.45, ticketsPerWeek: 8 }).winner.id, 'diplomat');
  assert.equal(pickArchetype({ ...base, meetingPct: 0.1, bugShare: 0.5 }).winner.id, 'firefighter');
  assert.equal(pickArchetype(base).winner.name, 'The Generalist');
});

test('archetype: every rule has an id, name, rule text and line', () => {
  assert.ok(ARCHETYPES.length >= 8);
  for (const a of ARCHETYPES) assert.ok(a.id && a.name.startsWith('The ') && a.rule && a.line, a.id);
  assert.equal(new Set(ARCHETYPES.map((a) => a.id)).size, ARCHETYPES.length);
});

test('mini year: meetings merge, focus blocks and declined events are not meetings', () => {
  const w = analyze([{ name: 'c.ics', text: MINI_ICS }, { name: 'j.csv', text: MINI_JIRA }], { me: ['Me Person', 'me@x.example'] });
  assert.equal(w.year, 2026);
  assert.equal(w.totals.meetings, 2);
  assert.equal(w.totals.declined, 1);
  assert.equal(w.totals.focusBlocks, 1);
  assert.equal(w.totals.meetingHours, 2);
  assert.equal(w.totals.offDays, 1);
  assert.equal(w.cards[0].hero, '2');
  assert.equal(w.cards[2].hero, 'Tuesday');
});

test('mini year: word, longest ticket and collaborators', () => {
  const w = analyze([{ name: 'c.ics', text: MINI_ICS }, { name: 'j.csv', text: MINI_JIRA }], { me: ['Me Person'] });
  assert.equal(w.cards[1].hero, 'export');
  assert.equal(w.cards[5].data.key, 'ABC-2');
  const names = w.collaborators.map((c) => c.name);
  assert.ok(names.includes('Ana Lopez') && names.includes('Bo Chen'));
  assert.ok(!names.includes('Me Person'));
});

test('me is inferred from the most frequent reporter when not given', () => {
  const w = analyze([{ name: 'j.csv', text: MINI_JIRA }]);
  assert.equal(w.me.inferred, true);
  assert.equal(w.me.name, 'Me Person');
});

test('missing sources give empty cards with plain-words captions', () => {
  const w = analyze([{ name: 'j.csv', text: MINI_JIRA }], { me: ['Me Person'] });
  const meet = w.cards.find((c) => c.id === 'meetings');
  assert.equal(meet?.empty, true);
  assert.match(meet?.caption ?? '', /calendar export/);
  assert.equal(w.metrics.meetingPct, null);
});

test('unknown files become warnings, not crashes', () => {
  const w = analyze([{ name: 'notes.md', text: '# hi' }, { name: 'j.csv', text: MINI_JIRA }]);
  assert.match(w.warnings.join(' '), /notes\.md/);
});

test('sample year: eight cards in order with real values', () => {
  const w = sample();
  assert.deepEqual(w.cards.map((c) => c.id), ['tickets', 'word', 'day', 'meetings', 'focus', 'longest', 'people', 'archetype']);
  assert.equal(w.year, 2026);
  assert.equal(w.zone, 'Europe/London');
  assert.equal(w.cards[1].hero, 'export');
  assert.equal(w.cards[2].hero, 'Tuesday');
  assert.equal(w.cards[5].data.key, 'FERN-115');
  assert.ok(w.totals.tickets > 250 && w.totals.tickets < 400);
  assert.ok(w.metrics.meetingPct > 0.25 && w.metrics.meetingPct < 0.5);
});

test('sample year: deterministic', () => {
  assert.equal(JSON.stringify(sample()), JSON.stringify(sample()));
});

test('sample year: roles come from config, top collaborator is a core teammate', () => {
  const w = sample();
  assert.equal(w.collaborators[0].role, 'Engineer');
  assert.ok(w.cards[6].data.top.length === 5);
});

test('redact: collaborator names become role labels and your name is hidden', () => {
  const w = analyze(FILES, { me: CONFIG.me, people: CONFIG.people, redact: true });
  assert.equal(w.me.name, '');
  const json = JSON.stringify(w.cards);
  assert.ok(!json.includes('Tomas Reyes'));
  assert.ok(!json.includes('Riley'));
  assert.match(w.cards[6].data.top[0].label, /^Engineer A$/);
});

test('year option picks a year with no data and yields empty cards', () => {
  const w = analyze([{ name: 'j.csv', text: MINI_JIRA }], { me: ['Me Person'], year: 2020 });
  assert.equal(w.year, 2020);
  assert.equal(w.totals.tickets, 0);
});
