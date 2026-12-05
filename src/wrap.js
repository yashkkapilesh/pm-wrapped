// The year-in-review engine: from imported sources to eight story cards. Browser-safe,
// deterministic (never reads the clock), pure.
import { importFile } from './importers.js';
import { occurrences } from './recur.js';
import { dayNumber, fromDayNumber, weekday, utcToWall, wallToUtc, resolveZone, DOW_LONG, MONTHS } from './time.js';
import { topWords } from './words.js';
import { pickArchetype } from './archetypes.js';
import { makeRedactor } from './redact.js';

export const VERSION = '0.1.0';

/** Event titles that are time you blocked for yourself, not meetings. */
export const FOCUS_RE = /\b(focus|deep work|heads[- ]?down|no meetings?|maker time|do not book|writing time|lunch|commute)\b/i;
/** Event titles that mark a day off. */
export const OFF_RE = /\b(ooo|out of (the )?office|vacation|holiday|annual leave|pto|sick|day off|parental leave)\b/i;

/**
 * @typedef {import('./importers.js').Source} Source
 * @typedef {import('./importers.js').Ticket} Ticket
 * @typedef {{day: number, startMin: number, endMin: number, title: string, others: string[], headcount: number}} Meeting
 * @typedef {{name: string, role: string, label: string, score: number, meetings: number, tickets: number, messages: number}} Collaborator
 * @typedef {{
 *   id: string, short: string, n: number, label: string, hero: string, unit: string, kind: 'number'|'word',
 *   caption: string, empty: boolean, data: Record<string, any>
 * }} Card
 * @typedef {{
 *   me?: string[], year?: number, tz?: string, people?: Record<string, string>, displayName?: string,
 *   dayStart?: number, dayEnd?: number, minFocus?: number, redact?: boolean, redactNames?: string[]
 * }} WrapOptions
 */

/** @param {string} s */
const norm = (s) => String(s ?? '').trim().toLowerCase();
/** @param {number} n */
export const fmtNum = (n) => Math.round(n).toLocaleString('en-US');
/** @param {number} v @param {number} [d] */
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/**
 * "Tomas Reyes" from "tomas.reyes@x.com".
 * @param {string} email
 */
function nameFromEmail(email) {
  return email.split('@')[0].split(/[._-]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join(' ');
}

/**
 * Most common value.
 * @param {string[]} list
 */
function mode(list) {
  /** @type {Map<string, number>} */
  const c = new Map();
  for (const v of list) if (v) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? '';
}

/**
 * Median of numbers.
 * @param {number[]} xs
 */
function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Merge [start, end) intervals and return total length.
 * @param {[number, number][]} iv
 */
export function unionLength(iv) {
  const s = iv.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0;
  let cs = -Infinity;
  let ce = -Infinity;
  for (const [a, b] of s) {
    if (a > ce) {
      if (ce > cs) total += ce - cs;
      cs = a;
      ce = b;
    } else ce = Math.max(ce, b);
  }
  if (ce > cs) total += ce - cs;
  return total;
}

/**
 * Free gaps of at least `min` minutes inside [from, to], given busy intervals.
 * @param {[number, number][]} busy
 * @param {number} from
 * @param {number} to
 * @param {number} min
 * @returns {[number, number][]}
 */
export function freeGaps(busy, from, to, min) {
  const s = busy.map(([a, b]) => /** @type {[number, number]} */ ([Math.max(a, from), Math.min(b, to)])).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  /** @type {[number, number][]} */
  const out = [];
  let t = from;
  for (const [a, b] of s) {
    if (a - t >= min) out.push([t, a]);
    t = Math.max(t, b);
  }
  if (to - t >= min) out.push([t, to]);
  return out;
}

/**
 * Import files (calendars first, so their zone applies to tracker dates) and wrap the year.
 * @param {{name: string, text: string}[]} files
 * @param {WrapOptions} [opts]
 */
export function analyze(files, opts = {}) {
  /** @type {Source[]} */
  const sources = [];
  const warnings = [];
  const isIcs = (/** @type {{text: string}} */ f) => /^﻿?\s*BEGIN:VCALENDAR/i.test(String(f.text).slice(0, 200));
  let zone = resolveZone(opts.tz);
  for (const f of files.filter(isIcs)) {
    const s = importFile(f, { zone: zone ?? 'UTC' });
    sources.push(s);
    if (!zone && s.kind === 'ics') zone = resolveZone(s.calendar.tz);
  }
  for (const f of files.filter((x) => !isIcs(x))) {
    try {
      sources.push(importFile(f, { zone: zone ?? 'UTC' }));
    } catch (e) {
      warnings.push(/** @type {Error} */ (e).message);
    }
  }
  const w = wrapSources(sources, { ...opts, tz: zone ?? 'UTC' });
  w.warnings.unshift(...warnings);
  return w;
}

/**
 * Wrap a year from imported sources.
 * @param {Source[]} sources
 * @param {WrapOptions} [opts]
 */
export function wrapSources(sources, opts = {}) {
  const zone = resolveZone(opts.tz) ?? 'UTC';
  const dayStart = opts.dayStart ?? 9 * 60;
  const dayEnd = opts.dayEnd ?? 17 * 60;
  const minFocus = opts.minFocus ?? 90;
  const winLen = Math.max(60, dayEnd - dayStart);
  /** @type {string[]} */
  const warnings = sources.flatMap((s) => s.warnings);
  const tickets = sources.flatMap((s) => (s.kind === 'jira' || s.kind === 'linear' ? s.tickets : []));
  const calendars = sources.flatMap((s) => (s.kind === 'ics' ? [s.calendar] : []));
  /** @type {Record<string, string>} */
  const slackUsers = Object.assign({}, ...sources.map((s) => (s.kind === 'slack-users' ? s.users : {})));
  const messages = sources.flatMap((s) => (s.kind === 'slack' ? s.messages : [])).map((m) => ({
    ...m,
    user: slackUsers[m.user] ?? m.user,
    mentions: m.mentions.map((x) => slackUsers[x] ?? x),
  }));

  // People: unify calendar emails with the display names trackers and Slack use.
  /** @type {Map<string, string>} */
  const emailName = new Map();
  for (const c of calendars) {
    for (const ev of c.events) {
      for (const p of [...ev.attendees, ...(ev.organizer ? [ev.organizer] : [])]) {
        if (p.email && p.name && !emailName.has(norm(p.email))) emailName.set(norm(p.email), p.name);
      }
    }
  }
  /** @type {Map<string, string>} */
  const people = new Map(Object.entries(opts.people ?? {}).map(([k, v]) => [norm(k), String(v)]));
  for (const [email, name] of emailName) if (people.has(email) && !people.has(norm(name))) people.set(norm(name), /** @type {string} */ (people.get(email)));
  /** Canonical display name for a person string (name or email). */
  const canon = (/** @type {string} */ s) => {
    const t = String(s ?? '').trim();
    if (!t) return '';
    if (t.includes('@')) return emailName.get(norm(t)) ?? nameFromEmail(t);
    return t;
  };

  // Who is "me": given, else the most frequent ticket reporter, calendar organizer or Slack author.
  let meList = (opts.me ?? []).map((s) => s.trim()).filter(Boolean);
  let meInferred = false;
  if (!meList.length) {
    const guess = mode(tickets.map((t) => canon(t.reporter)))
      || mode(calendars.flatMap((c) => c.events.map((e) => (e.organizer ? canon(e.organizer.email || e.organizer.name) : ''))))
      || mode(messages.map((m) => m.user));
    if (guess) {
      meList = [guess];
      meInferred = true;
    }
  }
  const meKeys = new Set(meList.flatMap((s) => [norm(s), norm(canon(s))]));
  const isMe = (/** @type {string} */ s) => Boolean(s) && (meKeys.has(norm(s)) || meKeys.has(norm(canon(s))));
  const meName = opts.displayName || meList.map(canon).find((s) => s && !s.includes('@')) || '';

  // Which year: the one with the most activity (ties go to the later year).
  const toWall = (/** @type {number} */ ms) => utcToWall(ms, zone);
  /** @type {Map<number, number>} */
  const perYear = new Map();
  const bump = (/** @type {number} */ ms) => {
    const y = toWall(ms).y;
    perYear.set(y, (perYear.get(y) ?? 0) + 1);
  };
  tickets.forEach((t) => bump(t.created));
  messages.forEach((m) => bump(m.ts));
  for (const c of calendars) for (const e of c.events) if (e.start) perYear.set(e.start.y, (perYear.get(e.start.y) ?? 0) + (e.rrule ? 20 : 1));
  const year = opts.year ?? ([...perYear].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 2026);
  const ys = wallToUtc({ y: year, m: 1, d: 1, h: 0, mi: 0, s: 0 }, zone);
  const ye = wallToUtc({ y: year + 1, m: 1, d: 1, h: 0, mi: 0, s: 0 }, zone);
  const firstDay = dayNumber(year, 1, 1);
  const lastDay = dayNumber(year, 12, 31);
  const dayOf = (/** @type {number} */ ms) => {
    const w = toWall(ms);
    return dayNumber(w.y, w.m, w.d);
  };
  const inYear = (/** @type {number} */ ms) => ms >= ys && ms < ye;

  // Calendar: meetings, focus blocks and days off.
  /** @type {Meeting[]} */
  const meetings = [];
  /** @type {Set<number>} */
  const offDays = new Set();
  let focusBlocks = 0;
  let declined = 0;
  for (const c of calendars) {
    const timed = c.events.filter((e) => e.start && e.start.kind === 'datetime' && e.status !== 'CANCELLED');
    for (const e of c.events) {
      if (!e.start || e.start.kind !== 'date' || !OFF_RE.test(e.summary)) continue;
      const a = dayNumber(e.start.y, e.start.m, e.start.d);
      const b = e.end ? dayNumber(e.end.y, e.end.m, e.end.d) : a + 1;
      for (let d = a; d < Math.max(b, a + 1) && d - a < 60; d++) offDays.add(d);
    }
    for (const o of occurrences(timed, { fromMs: ys, toMs: ye, zone })) {
      const ev = o.event;
      const len = (o.endMs - o.startMs) / 60_000;
      if (len <= 0 || len > 12 * 60) continue;
      const day = dayOf(o.startMs);
      if (OFF_RE.test(ev.summary)) {
        if (len >= 240) offDays.add(day);
        continue;
      }
      if (FOCUS_RE.test(ev.summary)) {
        focusBlocks++;
        continue;
      }
      const all = [...ev.attendees, ...(ev.organizer ? [ev.organizer] : [])];
      if (all.some((p) => p.partstat === 'DECLINED' && isMe(p.email || p.name))) {
        declined++;
        continue;
      }
      /** @type {Set<string>} */
      const others = new Set();
      for (const p of all) {
        const n = canon(p.email || p.name);
        if (n && !isMe(n) && !isMe(p.email) && p.cutype !== 'ROOM' && p.cutype !== 'RESOURCE') others.add(n);
      }
      if (!others.size) continue;
      const w = toWall(o.startMs);
      const startMin = w.h * 60 + w.mi;
      meetings.push({ day, startMin, endMin: Math.min(1440, startMin + len), title: ev.summary, others: [...others].sort(), headcount: others.size + 1 });
    }
  }

  // Tickets and messages that are yours, this year.
  const ticketsYear = tickets.filter((t) => inYear(t.created));
  const mineAll = tickets.filter((t) => isMe(t.reporter));
  const ticketScope = mineAll.length ? 'mine' : 'all';
  const mine = ticketScope === 'mine' ? mineAll.filter((t) => inYear(t.created)) : ticketsYear;
  const myMessages = messages.filter((m) => isMe(m.user) && inYear(m.ts));

  // Working days: weekdays between first and last activity, minus days off and long silent runs.
  /** @type {Set<number>} */
  const active = new Set();
  meetings.forEach((m) => active.add(m.day));
  mine.forEach((t) => active.add(dayOf(t.created)));
  tickets.filter((t) => t.resolved !== null && inYear(t.resolved) && (isMe(t.reporter) || isMe(t.assignee))).forEach((t) => active.add(dayOf(/** @type {number} */ (t.resolved))));
  myMessages.forEach((m) => active.add(dayOf(m.ts)));
  const act = [...active].filter((d) => d >= firstDay && d <= lastDay).sort((a, b) => a - b);
  const spanA = act[0] ?? firstDay;
  const spanB = act[act.length - 1] ?? lastDay;
  /** @type {number[]} */
  const weekdays = [];
  for (let d = spanA; d <= spanB; d++) if (weekday(d) < 5 && !offDays.has(d)) weekdays.push(d);
  /** @type {Set<number>} */
  const silent = new Set();
  for (let i = 0; i < weekdays.length;) {
    let j = i;
    while (j < weekdays.length && !active.has(weekdays[j])) j++;
    if (j - i >= 3) for (let k = i; k < j; k++) silent.add(weekdays[k]);
    i = j === i ? i + 1 : j;
  }
  const workdays = weekdays.filter((d) => !silent.has(d));
  const workSet = new Set(workdays);
  const workHours = (workdays.length * winLen) / 60;
  const workWeeks = workdays.length / 5;

  // Meetings per day, clipped and unclipped.
  /** @type {Map<number, [number, number][]>} */
  const byDay = new Map();
  for (const m of meetings) byDay.set(m.day, [...(byDay.get(m.day) ?? []), [m.startMin, m.endMin]]);
  let meetingMin = 0;
  let meetingWorkMin = 0;
  const dowMin = [0, 0, 0, 0, 0, 0, 0];
  const dowDays = [0, 0, 0, 0, 0, 0, 0];
  const monthMeet = Array(12).fill(0);
  const monthWork = Array(12).fill(0);
  for (const [d, iv] of byDay) {
    const total = unionLength(iv);
    meetingMin += total;
    dowMin[weekday(d)] += total;
    if (workSet.has(d)) meetingWorkMin += unionLength(iv.map(([a, b]) => [Math.max(a, dayStart), Math.min(b, dayEnd)]));
  }
  for (const d of workdays) {
    dowDays[weekday(d)]++;
    const mo = fromDayNumber(d).m - 1;
    monthWork[mo] += winLen;
    monthMeet[mo] += unionLength((byDay.get(d) ?? []).map(([a, b]) => [Math.max(a, dayStart), Math.min(b, dayEnd)]));
  }
  const hasCalendar = calendars.length > 0 && meetings.length > 0;
  const meetingPct = hasCalendar && workHours ? meetingWorkMin / 60 / workHours : null;

  // Focus: gaps of minFocus+ minutes inside the working window on working days.
  let focusMin = 0;
  let longest = { min: 0, day: 0, from: 0 };
  const weeks = Array(53).fill(0);
  if (hasCalendar) {
    for (const d of workdays) {
      for (const [a, b] of freeGaps(byDay.get(d) ?? [], dayStart, dayEnd, minFocus)) {
        focusMin += b - a;
        weeks[Math.min(52, Math.floor((d - firstDay) / 7))] += (b - a) / 60;
        if (b - a > longest.min) longest = { min: b - a, day: d, from: a };
      }
    }
  }
  const focusHours = focusMin / 60;
  const focusShare = hasCalendar && workHours ? focusHours / workHours : null;

  // Tickets written.
  const months = Array(12).fill(0);
  for (const t of mine) months[toWall(t.created).m - 1]++;
  const busiestMonth = months.indexOf(Math.max(...months));
  const bugs = mine.filter((t) => /bug|defect|incident/i.test(t.type)).length;
  const done = mine.filter((t) => t.completed && t.resolved !== null);
  const cycle = done.map((t) => (/** @type {number} */ (t.resolved) - t.created) / 86_400_000);
  const dataEnd = Math.min(ye, Math.max(ys, ...tickets.map((t) => Math.max(t.created, t.resolved ?? 0)), ...messages.map((m) => m.ts), ...meetings.map((m) => wallToUtc({ ...fromDayNumber(m.day), h: 0, mi: 0, s: 0 }, zone) + m.endMin * 60_000)));

  // Longest-running ticket you wrote or owned that was open during the year.
  const owned = tickets.filter((t) => (ticketScope === 'all' || isMe(t.reporter) || isMe(t.assignee)) && t.created < ye && (t.resolved ?? Infinity) >= ys);
  const lifetimes = owned
    .map((t) => ({ t, days: Math.max(0, Math.round(((t.resolved ?? dataEnd) - t.created) / 86_400_000)), open: t.resolved === null }))
    .sort((a, b) => b.days - a.days || a.t.key.localeCompare(b.t.key));
  const old = mine.filter((t) => ((t.resolved ?? dataEnd) - t.created) / 86_400_000 > 90).length;

  // Collaborators: shared small meetings, tickets passed between you, Slack threads and mentions.
  /** @type {Map<string, {meetings: number, tickets: number, messages: number}>} */
  const collab = new Map();
  const hit = (/** @type {string} */ who, /** @type {'meetings'|'tickets'|'messages'} */ k, n = 1) => {
    const name = canon(who);
    if (!name || isMe(name) || isMe(who)) return;
    const c = collab.get(name) ?? { meetings: 0, tickets: 0, messages: 0 };
    c[k] += n;
    collab.set(name, c);
  };
  for (const m of meetings) if (m.headcount <= 10) m.others.forEach((o) => hit(o, 'meetings'));
  for (const t of ticketsYear) {
    if (isMe(t.reporter) && t.assignee) hit(t.assignee, 'tickets');
    else if (isMe(t.assignee) && t.reporter) hit(t.reporter, 'tickets');
  }
  /** @type {Map<string, Set<string>>} */
  const threads = new Map();
  for (const m of messages) {
    if (!inYear(m.ts)) continue;
    const k = `${m.channel}\u0000${m.thread}`;
    threads.set(k, (threads.get(k) ?? new Set()).add(m.user));
    if (isMe(m.user)) m.mentions.forEach((x) => hit(x, 'messages'));
    else if (m.mentions.some(isMe)) hit(m.user, 'messages');
  }
  for (const users of threads.values()) {
    if (users.size > 1 && [...users].some(isMe)) users.forEach((u) => hit(u, 'messages', 0.5));
  }
  const roleOf = (/** @type {string} */ name) => people.get(norm(name)) ?? 'Teammate';
  const ranked = [...collab]
    .map(([name, c]) => ({ name, role: roleOf(name), score: round(c.meetings + c.tickets + c.messages), meetings: c.meetings, tickets: c.tickets, messages: Math.round(c.messages) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const regulars = ranked.filter((c) => c.score >= 5);
  /** @type {Map<string, number>} */
  const roleSeen = new Map();
  /** @type {Collaborator[]} */
  const top = ranked.slice(0, 5).map((c) => {
    const n = (roleSeen.get(c.role) ?? 0) + 1;
    roleSeen.set(c.role, n);
    const label = opts.redact ? `${c.role} ${String.fromCharCode(64 + n)}` : c.name;
    return { ...c, name: label, label };
  });
  /** @type {Map<string, number>} */
  const roleTotals = new Map();
  for (const c of regulars) roleTotals.set(c.role, (roleTotals.get(c.role) ?? 0) + 1);

  // Redaction for text that can carry names.
  const knownNames = [...new Set([...collab.keys(), ...emailName.values(), meName, ...meList, ...(opts.redactNames ?? [])])].filter(Boolean);
  const red = opts.redact ? makeRedactor(knownNames) : (/** @type {string} */ s) => s;

  // Most-used word, never a person's name.
  const nameTokens = new Set(knownNames.flatMap((n) => norm(n).split(/[^a-z]+/)).filter((x) => x.length >= 3));
  const words = topWords([...mine.map((t) => `${t.title}\n${t.description}`), ...myMessages.map((m) => m.text)], { exclude: nameTokens, top: 5 });

  // Archetype.
  const metrics = {
    meetingPct: meetingPct === null ? null : round(meetingPct, 3),
    ticketsPerWeek: tickets.length && workWeeks ? round(mine.length / workWeeks, 2) : null,
    focusShare: focusShare === null ? null : round(focusShare, 3),
    completionRate: mine.length ? round(done.length / mine.length, 3) : null,
    medianCycleDays: cycle.length ? round(/** @type {number} */ (median(cycle)), 1) : null,
    bugShare: mine.length ? round(bugs / mine.length, 3) : null,
    collaborators: collab.size ? regulars.length : null,
    oldOpenShare: mine.length ? round(old / mine.length, 3) : null,
    messagesPerDay: messages.length && workdays.length ? round(myMessages.length / workdays.length, 2) : null,
  };
  const arch = pickArchetype(metrics);

  const dayText = (/** @type {number} */ d) => {
    const x = fromDayNumber(d);
    return `${x.d} ${MONTHS[x.m - 1]}`;
  };
  const busiestDow = dowMin.indexOf(Math.max(...dowMin));
  const weekdayAvg = dowMin.map((m, i) => (dowDays[i] ? m / 60 / dowDays[i] : 0));
  const quietDow = [0, 1, 2, 3, 4].reduce((a, b) => (weekdayAvg[b] < weekdayAvg[a] ? b : a), 0);
  const L = lifetimes[0];

  /** @type {Card[]} */
  const cards = [
    {
      id: 'tickets', short: 'Tickets', n: 1, label: 'Tickets written', kind: 'number', unit: mine.length === 1 ? 'ticket' : 'tickets',
      hero: fmtNum(mine.length), empty: !tickets.length,
      caption: !tickets.length ? 'Add a Jira or Linear export to count the tickets you wrote.'
        : !mine.length ? 'None in this year that match you. Check --me or the year.'
        : `${workWeeks ? `About ${fmtNum(mine.length / workWeeks)} a working week. ` : ''}${monthName(busiestMonth)} was the busiest month, with ${months[busiestMonth]}.`,
      data: { months, busiestMonth, bugs, done: done.length, scope: ticketScope },
    },
    {
      id: 'word', short: 'Word', n: 2, label: 'Your most-used word', kind: 'word', unit: '',
      hero: words[0]?.word ?? 'none', empty: !words.length,
      caption: words.length ? `You wrote it ${fmtNum(words[0].count)} times in tickets and messages.${words.length > 1 ? ` Runner-up: ${words[1].word}.` : ''}` : 'Add tickets or Slack messages to find your word of the year.',
      data: { words },
    },
    {
      id: 'day', short: 'Busiest day', n: 3, label: 'Busiest meeting day', kind: 'word', unit: '',
      hero: hasCalendar ? DOW_LONG[busiestDow] : 'none', empty: !hasCalendar,
      caption: hasCalendar ? `${DOW_LONG[busiestDow]}s averaged ${round(weekdayAvg[busiestDow])} hours of meetings. ${DOW_LONG[quietDow]}s averaged ${round(weekdayAvg[quietDow])}.` : 'Add a calendar export (.ics) to find your busiest day.',
      data: { hoursByDay: dowMin.map((m) => round(m / 60)), avgByDay: weekdayAvg.map((v) => round(v, 2)), busiest: busiestDow },
    },
    {
      id: 'meetings', short: 'Meetings', n: 4, label: 'Time in meetings', kind: 'number', unit: 'of working hours',
      hero: meetingPct === null ? '0%' : `${Math.round(meetingPct * 100)}%`, empty: meetingPct === null,
      caption: meetingPct === null ? 'Add a calendar export (.ics) to measure meeting time.'
        : `${fmtNum(meetingMin / 60)} hours across ${fmtNum(meetings.length)} meetings. That is ${fmtNum(meetingMin / 60 / (winLen / 60) / 5)} working weeks.`,
      data: { pct: meetingPct ?? 0, hours: round(meetingMin / 60), count: meetings.length, monthly: monthMeet.map((m, i) => (monthWork[i] ? round(m / monthWork[i], 3) : null)) },
    },
    {
      id: 'focus', short: 'Focus', n: 5, label: 'Focus hours', kind: 'number', unit: 'hours',
      hero: fmtNum(focusHours), empty: !hasCalendar,
      caption: !hasCalendar ? 'Add a calendar export (.ics) to find your focus time.'
        : longest.min ? `Stretches of ${minFocus}+ minutes with no meetings. Your longest: ${round(longest.min / 60)} hours on ${DOW_LONG[weekday(longest.day)]} ${dayText(longest.day)}.` : `No stretch of ${minFocus} minutes without a meeting. None.`,
      data: { weeks: weeks.map((h) => round(h)), longestMin: longest.min, longestDay: longest.day ? dayText(longest.day) : '', share: focusShare ?? 0, minFocus },
    },
    {
      id: 'longest', short: 'Longest ticket', n: 6, label: 'Longest-running ticket', kind: 'number', unit: L?.days === 1 ? 'day' : 'days',
      hero: L ? fmtNum(L.days) : '0', empty: !L,
      caption: L ? `${L.t.key}, "${red(L.t.title)}", ${L.open ? `has been open since ${dayText(dayOf(L.t.created))}${dayOf(L.t.created) < firstDay ? ` ${toWall(L.t.created).y}` : ''}.` : `was open from ${dayText(dayOf(L.t.created))}${dayOf(L.t.created) < firstDay ? ` ${toWall(L.t.created).y}` : ''} to ${dayText(dayOf(/** @type {number} */ (L.t.resolved)))}.`}` : 'Add a Jira or Linear export to find your longest-running ticket.',
      data: {
        key: L?.t.key ?? '', title: L ? red(L.t.title) : '', open: L?.open ?? false,
        startDay: L ? Math.max(firstDay, dayOf(L.t.created)) - firstDay : 0,
        endDay: L ? Math.min(lastDay, dayOf(L.t.resolved ?? dataEnd)) - firstDay : 0,
        before: L ? dayOf(L.t.created) < firstDay : false,
        runnersUp: lifetimes.slice(1, 4).map((x) => ({ key: x.t.key, title: red(x.t.title), days: x.days, open: x.open })),
        medianCycleDays: metrics.medianCycleDays,
      },
    },
    {
      id: 'people', short: 'Collaborators', n: 7, label: 'Regular collaborators', kind: 'number', unit: regulars.length === 1 ? 'person' : 'people',
      hero: fmtNum(regulars.length), empty: !collab.size,
      caption: top.length ? `Most of all: ${top.slice(0, 2).map((c) => (opts.redact ? c.label : `${c.label.split(' ')[0]} (${c.role.toLowerCase()})`)).join(' and ')}.` : 'Add a calendar, tracker or Slack export to see who you worked with.',
      data: { top, roles: [...roleTotals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([role, count]) => ({ role, count })) },
    },
    {
      id: 'archetype', short: 'Archetype', n: 8, label: 'Your PM archetype', kind: 'word', unit: '',
      hero: arch.winner.name, empty: false,
      caption: arch.winner.line,
      data: { id: arch.winner.id, ranked: arch.ranked },
    },
  ];

  const name = opts.redact ? '' : meName;
  const headline = buildHeadline(cards, year);
  return {
    tool: 'pm-wrapped',
    version: VERSION,
    year,
    years: [...perYear.keys()].filter((y) => y >= 1990 && y <= 2100).sort((a, b) => b - a),
    zone,
    me: { name, inferred: meInferred, matched: opts.redact ? [] : meList },
    redacted: Boolean(opts.redact),
    headline,
    summary: summaryLine(cards, year, name),
    sources: sources.map((s) => ({
      kind: s.kind, name: s.name,
      count: s.kind === 'ics' ? s.calendar.events.length : s.kind === 'slack' ? s.messages.length : s.kind === 'slack-users' ? Object.keys(s.users).length : s.tickets.length,
    })),
    totals: {
      tickets: mine.length, ticketsAll: ticketsYear.length, ticketScope, meetings: meetings.length, meetingHours: round(meetingMin / 60),
      focusHours: round(focusHours), focusBlocks, declined, workdays: workdays.length, offDays: [...offDays].filter((d) => d >= firstDay && d <= lastDay).length,
      messages: myMessages.length, collaborators: regulars.length,
    },
    settings: { dayStart, dayEnd, minFocus },
    metrics,
    archetype: { id: arch.winner.id, name: arch.winner.name, line: arch.winner.line, ranked: arch.ranked },
    collaborators: opts.redact ? top : ranked.slice(0, 12),
    cards,
    warnings,
  };
}

/** @param {number} i */
function monthName(i) {
  return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][i];
}

/**
 * The finding used as a title.
 * @param {Card[]} cards
 * @param {number} year
 */
function buildHeadline(cards, year) {
  const [t, , , m] = cards;
  const arch = cards[7].hero;
  if (!t.empty && !m.empty) return `You wrote ${t.hero} tickets and spent ${m.hero} of ${year} in meetings`;
  if (!t.empty) return `You wrote ${t.hero} tickets in ${year}`;
  if (!m.empty) return `You spent ${m.hero} of ${year} in meetings`;
  return `${year} in product: ${arch}`;
}

/**
 * One sentence of context under the headline.
 * @param {Card[]} cards
 * @param {number} year
 * @param {string} name
 */
function summaryLine(cards, year, name) {
  const who = name ? `${name}'s ${year}` : `Your ${year}`;
  const parts = [`${who} in product, in eight cards.`];
  const a = cards[7];
  parts.push(`Archetype: ${a.hero}.`);
  if (!cards[1].empty) parts.push(`Word of the year: ${cards[1].hero}.`);
  return parts.join(' ');
}

/** @typedef {ReturnType<typeof wrapSources>} Wrapped */
