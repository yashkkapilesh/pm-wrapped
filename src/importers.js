// Importers: Jira CSV, Linear CSV, calendar ICS and Slack export JSON, normalised into
// tickets, calendars and messages. Browser-safe. Every input is untrusted and size-capped.
import { parseTable } from './csv.js';
import { parseIcs } from './ics.js';
import { parseDate, parseSlackTs } from './dates.js';

/** Largest input accepted per file, in characters. */
export const MAX_INPUT_CHARS = 20_000_000;
/** Slack messages read per file. */
export const MAX_MESSAGES = 200_000;
/** Characters kept from a ticket description or message (enough for word counts). */
const MAX_TEXT = 4000;

/**
 * @typedef {{source: string, key: string, title: string, description: string, type: string, status: string,
 *   created: number, resolved: number|null, completed: boolean, reporter: string, assignee: string, labels: string[]}} Ticket
 * @typedef {{source: string, ts: number, user: string, text: string, channel: string, thread: string, mentions: string[]}} Message
 * @typedef {{kind: 'jira'|'linear'|'ics'|'slack'|'slack-users'|'unknown', name: string}} Detected
 * @typedef {{kind: 'jira'|'linear', name: string, tickets: Ticket[], warnings: string[]}} TicketSource
 * @typedef {{kind: 'ics', name: string, calendar: import('./ics.js').Calendar, warnings: string[]}} CalendarSource
 * @typedef {{kind: 'slack', name: string, messages: Message[], warnings: string[]}} SlackSource
 * @typedef {{kind: 'slack-users', name: string, users: Record<string, string>, warnings: string[]}} SlackUsersSource
 * @typedef {TicketSource|CalendarSource|SlackSource|SlackUsersSource} Source
 */

/**
 * Guess what a file is from its content (the name is only a tiebreaker).
 * @param {string} name
 * @param {string} text
 * @returns {Detected['kind']}
 */
export function detectKind(name, text) {
  const head = String(text ?? '').slice(0, 4096).replace(/^﻿/, '').trimStart();
  if (/^BEGIN:VCALENDAR/i.test(head)) return 'ics';
  if (head.startsWith('[') || head.startsWith('{')) {
    if (/"ts"\s*:/.test(head) || /"messages"\s*:/.test(head)) return 'slack';
    if (/"real_name"|"profile"\s*:/.test(head) && /"id"\s*:/.test(head)) return 'slack-users';
    if (/users\.json$/i.test(name)) return 'slack-users';
    return head.startsWith('[') ? 'slack' : 'unknown';
  }
  const first = head.split(/\r?\n/, 1)[0].toLowerCase();
  if (/(^|,)"?issue key"?(,|$)/.test(first) || (first.includes('summary') && first.includes('issue type'))) return 'jira';
  if (/(^|,)"?id"?(,|$)/.test(first) && /(^|,)"?title"?(,|$)/.test(first)) return 'linear';
  if (/\.ics$/i.test(name)) return 'ics';
  return 'unknown';
}

/** @param {string} s */
const clip = (s) => (s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s);

/**
 * Jira CSV export ("Export > Export CSV (all fields)").
 * @param {string} text
 * @param {string} name
 * @param {string} zone zone for dates without an offset
 * @returns {TicketSource}
 */
export function importJira(text, name, zone) {
  const { records } = parseTable(text);
  /** @type {Ticket[]} */
  const tickets = [];
  let undated = 0;
  for (const r of records) {
    const created = parseDate(r.get('Created'), zone);
    if (created === null) {
      undated++;
      continue;
    }
    const resolved = parseDate(r.get('Resolved'), zone);
    const status = r.get('Status');
    const resolution = r.get('Resolution');
    tickets.push({
      source: 'jira',
      key: r.get('Issue key') || r.get('Key') || `JIRA-${tickets.length + 1}`,
      title: r.get('Summary'),
      description: clip(r.get('Description')),
      type: r.get('Issue Type') || 'Task',
      status,
      created,
      resolved,
      completed: resolved !== null && !/won'?t|duplicate|cancel/i.test(resolution),
      reporter: r.get('Reporter') || r.get('Creator'),
      assignee: r.get('Assignee'),
      labels: r.all('Labels'),
    });
  }
  const warnings = undated ? [`${name}: skipped ${undated} row(s) without a readable Created date.`] : [];
  return { kind: 'jira', name, tickets, warnings };
}

/**
 * Linear CSV export ("Settings > Import / export > Export CSV").
 * @param {string} text
 * @param {string} name
 * @param {string} zone
 * @returns {TicketSource}
 */
export function importLinear(text, name, zone) {
  const { records } = parseTable(text);
  /** @type {Ticket[]} */
  const tickets = [];
  let undated = 0;
  for (const r of records) {
    const created = parseDate(r.get('Created'), zone);
    if (created === null) {
      undated++;
      continue;
    }
    const completed = parseDate(r.get('Completed'), zone);
    const canceled = parseDate(r.get('Canceled'), zone);
    const labels = r.get('Labels').split(',').map((s) => s.trim()).filter(Boolean);
    tickets.push({
      source: 'linear',
      key: r.get('ID') || `LIN-${tickets.length + 1}`,
      title: r.get('Title'),
      description: clip(r.get('Description')),
      type: labels.some((l) => /^bug$/i.test(l)) ? 'Bug' : 'Issue',
      status: r.get('Status'),
      created,
      resolved: completed ?? canceled,
      completed: completed !== null,
      reporter: r.get('Creator'),
      assignee: r.get('Assignee'),
      labels,
    });
  }
  const warnings = undated ? [`${name}: skipped ${undated} row(s) without a readable Created date.`] : [];
  return { kind: 'linear', name, tickets, warnings };
}

/**
 * Slack export JSON: one channel file (an array of messages, as in a workspace export),
 * or an object with a "messages" array and an optional "channel" name.
 * @param {string} text
 * @param {string} name
 * @returns {SlackSource}
 */
export function importSlack(text, name) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : null;
  if (!list) throw new Error(`${name}: expected an array of Slack messages`);
  const channel = String((!Array.isArray(data) && data?.channel) || name.replace(/^.*[\\/]/, '').replace(/\.json$/i, '')).slice(0, 80);
  /** @type {Message[]} */
  const messages = [];
  for (const m of list.slice(0, MAX_MESSAGES)) {
    if (!m || typeof m !== 'object') continue;
    if (m.subtype && m.subtype !== 'thread_broadcast') continue;
    const ts = parseSlackTs(m.ts);
    if (ts === null) continue;
    const text = clip(String(m.text ?? ''));
    const user = String(m.user_profile?.real_name || m.user_name || m.user_profile?.display_name || m.user || '').slice(0, 120);
    const mentions = [...text.matchAll(/<@([A-Z0-9]+)(?:\|([^>]+))?>/g)].map((x) => x[2] || x[1]);
    messages.push({ source: 'slack', ts, user, text, channel, thread: String(m.thread_ts ?? m.ts), mentions });
  }
  return { kind: 'slack', name, messages, warnings: [] };
}

/**
 * Slack users.json: maps user ids to real names so mentions and authors resolve.
 * @param {string} text
 * @param {string} name
 * @returns {SlackUsersSource}
 */
export function importSlackUsers(text, name) {
  const data = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error(`${name}: expected an array of Slack users`);
  /** @type {Record<string, string>} */
  const users = {};
  for (const u of data.slice(0, 50_000)) {
    if (!u || typeof u !== 'object' || typeof u.id !== 'string') continue;
    users[u.id] = String(u.real_name || u.profile?.real_name || u.name || u.id).slice(0, 120);
  }
  return { kind: 'slack-users', name, users, warnings: [] };
}

/**
 * Load one file of any supported kind.
 * @param {{name: string, text: string}} file
 * @param {{zone?: string}} [o]
 * @returns {Source}
 */
export function importFile(file, o = {}) {
  const zone = o.zone ?? 'UTC';
  const text = String(file.text ?? '');
  if (text.length > MAX_INPUT_CHARS) throw new Error(`${file.name} is larger than ${MAX_INPUT_CHARS} characters`);
  const kind = detectKind(file.name, text);
  switch (kind) {
    case 'jira': return importJira(text, file.name, zone);
    case 'linear': return importLinear(text, file.name, zone);
    case 'ics': {
      const calendar = parseIcs(text);
      return { kind: 'ics', name: file.name, calendar, warnings: calendar.warnings.map((w) => `${file.name}: ${w}`) };
    }
    case 'slack': return importSlack(text, file.name);
    case 'slack-users': return importSlackUsers(text, file.name);
    default:
      throw new Error(`${file.name}: not a Jira CSV, Linear CSV, calendar (.ics) or Slack export JSON`);
  }
}
