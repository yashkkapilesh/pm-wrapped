#!/usr/bin/env node
// Generates the bundled sample year in examples/sample-year/: a fictional PM (Riley Park at
// Fernhill, a freight-invoicing company) with a Jira export, a Linear export, a calendar and
// a Slack channel. Seeded, so the output is identical on every run. Every name is invented.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'examples', 'sample-year');
const YEAR = 2026;

/** Seeded PRNG (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng(2026);
const pick = (arr) => arr[Math.floor(R() * arr.length)];
const chance = (p) => R() < p;
const int = (a, b) => a + Math.floor(R() * (b - a + 1));

const ME = { name: 'Riley Park', email: 'riley@fernhill.example', role: 'Product manager' };
const TEAM = [
  ['Tomas Reyes', 'Engineer'], ['Priya Nair', 'Engineer'], ['Sam Okafor', 'Engineer'], ['Lena Fischer', 'Engineer'],
  ['Zoe Adams', 'Engineer'], ['Dev Patel', 'Engineer'], ['Aiko Tanaka', 'Designer'], ['Chloe Martin', 'Designer'],
  ['Jonah Weiss', 'Engineering manager'], ['Ruth Mbeki', 'Researcher'], ['Ben Carter', 'Data analyst'],
  ['Elena Rossi', 'Director of product'], ['Omar Haddad', 'Sales'], ['Nina Kowalski', 'Support'],
  ['Felix Grant', 'Marketing'], ['Marta Silva', 'Customer success'], ['Leo Brandt', 'Product manager'],
  ['Maya Chen', 'Product manager'], ['Hugo Laurent', 'Finance'], ['Ines Duarte', 'Legal'], ['Kai Nakamura', 'Security'],
  ['Grace Obi', 'Engineer'], ['Arun Mehta', 'Engineer'], ['Sofia Lind', 'Designer'],
].map(([name, role]) => ({ name, role, email: `${name.split(' ')[0].toLowerCase()}@fernhill.example` }));
const P = Object.fromEntries(TEAM.map((p) => [p.name.split(' ')[0], p]));
const ENG = ['Tomas', 'Priya', 'Sam', 'Lena', 'Zoe', 'Dev', 'Grace', 'Arun'].map((n) => P[n]);

// Calendar days.
const day0 = Date.UTC(YEAR, 0, 1) / 86_400_000;
const daysIn = 365;
const date = (n) => new Date((day0 + n) * 86_400_000);
const dow = (n) => (date(n).getUTCDay() + 6) % 7; // Mon = 0
const ymd = (n) => date(n).toISOString().slice(0, 10).replace(/-/g, '');
const OFF = new Set();
const offRanges = [[ymdToN('20260101'), ymdToN('20260102')], [ymdToN('20260403'), ymdToN('20260406')], [ymdToN('20260525'), ymdToN('20260525')],
  [ymdToN('20260810'), ymdToN('20260821')], [ymdToN('20261019'), ymdToN('20261020')], [ymdToN('20261224'), ymdToN('20261231')]];
function ymdToN(s) {
  return Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)) / 86_400_000 - day0;
}
for (const [a, b] of offRanges) for (let n = a; n <= b; n++) OFF.add(n);
const workday = (n) => dow(n) < 5 && !OFF.has(n);

// Vocabulary: the work this team did, so the word counts tell a story.
const THEMES = [
  { w: 9, obj: ['bulk export', 'CSV export', 'export queue', 'scheduled export', 'export to accounting', 'export permissions'] },
  { w: 6, obj: ['invoice matching', 'invoice PDF', 'invoice disputes', 'credit notes'] },
  { w: 5, obj: ['carrier onboarding', 'carrier portal', 'carrier rate cards'] },
  { w: 4, obj: ['reconciliation report', 'reconciliation rules'] },
  { w: 3, obj: ['dashboard filters', 'dashboard loading', 'saved views'] },
  { w: 3, obj: ['SSO setup', 'role permissions', 'audit log'] },
  { w: 2, obj: ['webhook retries', 'webhook signing'] },
  { w: 2, obj: ['pricing page', 'usage-based pricing'] },
];
const totalW = THEMES.reduce((a, t) => a + t.w, 0);
function theme() {
  let x = R() * totalW;
  for (const t of THEMES) if ((x -= t.w) < 0) return pick(t.obj);
  return THEMES[0].obj[0];
}
const VERBS = ['Spec', 'Ship', 'Design', 'Validate', 'Improve', 'Simplify', 'Measure', 'Prototype', 'Draft', 'Scope', 'Unblock', 'Polish'];
const BUGS = ['fails for large files', 'shows wrong totals', 'times out', 'drops rows', 'breaks on Safari', 'sends duplicates', 'ignores time zone'];
const DESC = [
  'Customers keep asking for this in calls. Scope the smallest version that solves the export pain.',
  'Acceptance criteria: works for 10k rows, clear progress, a retry when it fails.',
  'From the Q{q} research: finance teams reconcile by hand every month. We can remove that step.',
  'Align with design on the empty state and the error copy before build.',
  'Measure adoption with the export events dashboard; success is 30% of active accounts in 60 days.',
  'Support sees this weekly. Linking the three latest tickets for context.',
  'Pairs with the carrier onboarding work; check the rate card format with the carrier team.',
  'Keep it boring: reuse the existing queue and the invoice PDF renderer.',
];

// Tickets.
const jira = [];
const linear = [];
let jiraN = 100;
let linN = 1;
const at = (n, h, m) => (day0 + n) * 86_400_000 + (h * 60 + m) * 60_000; // treat as UTC-ish wall time
function jiraDate(ms) {
  const d = new Date(ms);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  let h = d.getUTCHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(d.getUTCDate()).padStart(2, '0')}/${mon}/${String(d.getUTCFullYear()).slice(2)} ${h}:${String(d.getUTCMinutes()).padStart(2, '0')} ${ampm}`;
}
const monthBoost = [1.0, 1.1, 1.6, 1.2, 1.1, 1.0, 1.0, 0.5, 1.3, 1.1, 1.0, 0.6];
function makeTicket(n, mine, sys) {
  const isBug = chance(0.22);
  const obj = theme();
  const title = isBug ? `${obj[0].toUpperCase()}${obj.slice(1)} ${pick(BUGS)}` : `${pick(VERBS)} ${obj}`;
  const created = at(n, int(9, 17), int(0, 59));
  let cycle = Math.round(Math.exp(1.6 + R() * 1.6));
  if (chance(0.06)) cycle = int(95, 160);
  const open = n > 300 ? chance(0.5) : false;
  let resolved = open ? null : created + cycle * 86_400_000 + int(1, 7) * 3_600_000;
  if (resolved && resolved >= Date.UTC(YEAR, 11, 31, 17)) resolved = null;
  const reporter = mine ? ME : pick(TEAM);
  const assignee = mine ? (isBug ? pick(ENG) : chance(0.85) ? pick(ENG) : pick([P.Aiko, P.Chloe, P.Ben])) : chance(0.3) ? ME : pick(ENG);
  return { title, isBug, created, resolved, reporter, assignee, desc: pick(DESC).replace('{q}', String(Math.floor(new Date(created).getUTCMonth() / 3) + 1)), wontDo: !open && chance(0.06), sys };
}
for (let n = 0; n < daysIn; n++) {
  if (!workday(n)) continue;
  const m = date(n).getUTCMonth();
  const linearEra = m >= 6;
  const rate = 1.25 * monthBoost[m];
  let k = Math.floor(rate) + (chance(rate % 1) ? 1 : 0);
  for (let i = 0; i < k; i++) {
    const sys = linearEra && chance(0.45) ? 'linear' : 'jira';
    (sys === 'jira' ? jira : linear).push(makeTicket(n, true, sys));
  }
  if (chance(0.7)) {
    const sys = linearEra && chance(0.45) ? 'linear' : 'jira';
    (sys === 'jira' ? jira : linear).push(makeTicket(n, false, sys));
  }
}
// The long one.
jira.push({ title: 'Bulk export for invoice history', isBug: false, created: at(ymdToN('20260114'), 10, 12), resolved: at(ymdToN('20260904'), 15, 40), reporter: ME, assignee: P.Tomas, desc: 'Finance teams want every invoice since 2021 in one file. Needs the export queue, chunking and a progress email. Customers keep asking for this in calls.', wontDo: false, sys: 'jira' });
jira.push({ title: 'Carrier rate cards in one place', isBug: false, created: at(ymdToN('20260302'), 11, 5), resolved: at(ymdToN('20260721'), 16, 20), reporter: ME, assignee: P.Priya, desc: 'Pairs with the carrier onboarding work.', wontDo: false, sys: 'jira' });
jira.sort((a, b) => a.created - b.created);
linear.sort((a, b) => a.created - b.created);

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
const jiraRows = [['Summary', 'Issue key', 'Issue id', 'Issue Type', 'Status', 'Priority', 'Resolution', 'Assignee', 'Reporter', 'Created', 'Updated', 'Resolved', 'Labels', 'Labels', 'Description']];
for (const t of jira) {
  const key = `FERN-${jiraN++}`;
  t.key = key;
  const label = t.title.toLowerCase().includes('export') ? 'export' : t.title.toLowerCase().includes('carrier') ? 'carriers' : '';
  jiraRows.push([t.title, key, String(10000 + jiraN), t.isBug ? 'Bug' : pick(['Story', 'Story', 'Task']), t.resolved ? 'Done' : pick(['To Do', 'In Progress', 'In Review']), pick(['Medium', 'Medium', 'High', 'Low']), t.resolved ? (t.wontDo ? "Won't Do" : 'Done') : '', t.assignee.name, t.reporter.name, jiraDate(t.created), jiraDate(t.resolved ?? t.created + 86_400_000), t.resolved ? jiraDate(t.resolved) : '', label, t.isBug ? 'customer-reported' : '', t.desc]);
}
const linRows = [['ID', 'Team', 'Title', 'Description', 'Status', 'Estimate', 'Priority', 'Project', 'Creator', 'Assignee', 'Labels', 'Cycle Number', 'Created', 'Updated', 'Started', 'Completed', 'Canceled']];
for (const t of linear) {
  const key = `GRO-${linN++}`;
  const iso = (ms) => (ms ? new Date(ms).toISOString() : '');
  linRows.push([key, 'Growth', t.title, t.desc, t.resolved ? (t.wontDo ? 'Canceled' : 'Done') : pick(['Backlog', 'Todo', 'In Progress']), String(pick([1, 2, 3, 5])), pick(['Medium', 'High', 'Low']), t.title.includes('xport') ? 'Exports v2' : 'Growth H2', t.reporter.name, t.assignee.name, t.isBug ? 'Bug' : 'Feature', String(int(1, 12)), iso(t.created), iso(t.resolved ?? t.created), iso(t.created + 86_400_000), t.resolved && !t.wontDo ? iso(t.resolved) : '', t.resolved && t.wontDo ? iso(t.resolved) : '']);
}

// Calendar.
const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//pm-wrapped//sample year//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Riley Park', 'X-WR-TIMEZONE:Europe/London',
  'BEGIN:VTIMEZONE', 'TZID:Europe/London', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0000', 'TZOFFSETTO:+0100', 'TZNAME:BST', 'DTSTART:19700329T010000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0000', 'TZNAME:GMT', 'DTSTART:19701025T020000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
let uid = 1;
const hm = (h, m) => `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
const att = (p) => `ATTENDEE;CN=${p.name};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED:mailto:${p.email}`;
const exdates = (h, m) => [...OFF].sort((a, b) => a - b).map((n) => `${ymd(n)}T${hm(h, m)}`).join(',');
function event({ title, n, h, m, len, people, rrule, allDay, endN }) {
  ics.push('BEGIN:VEVENT', `UID:sample-${uid++}@pm-wrapped.example`, `DTSTAMP:${YEAR}0101T000000Z`, `SUMMARY:${title}`);
  if (allDay) {
    ics.push(`DTSTART;VALUE=DATE:${ymd(n)}`, `DTEND;VALUE=DATE:${ymd((endN ?? n) + 1)}`, 'TRANSP:TRANSPARENT');
  } else {
    const end = h * 60 + m + len;
    ics.push(`DTSTART;TZID=Europe/London:${ymd(n)}T${hm(h, m)}`, `DTEND;TZID=Europe/London:${ymd(n)}T${hm(Math.floor(end / 60), end % 60)}`);
    if (rrule) ics.push(`RRULE:${rrule}`, `EXDATE;TZID=Europe/London:${exdates(h, m)}`);
    if (people?.length) ics.push(`ORGANIZER;CN=${ME.name}:mailto:${ME.email}`, att(ME), ...people.map(att));
  }
  ics.push('END:VEVENT');
}
const first = (d) => { let n = 0; while (dow(n) !== d) n++; return n; };
const core = [P.Tomas, P.Priya, P.Sam, P.Lena, P.Aiko, P.Jonah];
event({ title: 'Standup', n: first(0), h: 9, m: 30, len: 15, people: core, rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' });
event({ title: 'Sprint planning', n: first(1) + 7, h: 10, m: 0, len: 90, people: [...core, P.Zoe, P.Dev], rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU' });
event({ title: 'Backlog refinement', n: first(1), h: 14, m: 0, len: 60, people: [P.Tomas, P.Priya, P.Aiko, P.Jonah], rrule: 'FREQ=WEEKLY;BYDAY=TU' });
event({ title: 'Sales and CS sync', n: first(1), h: 16, m: 0, len: 30, people: [P.Omar, P.Marta, P.Nina], rrule: 'FREQ=WEEKLY;BYDAY=TU' });
event({ title: 'Design review', n: first(3), h: 11, m: 0, len: 60, people: [P.Aiko, P.Chloe, P.Tomas, P.Sofia], rrule: 'FREQ=WEEKLY;BYDAY=TH' });
event({ title: 'Riley / Elena 1:1', n: first(0), h: 16, m: 0, len: 30, people: [P.Elena], rrule: 'FREQ=WEEKLY;BYDAY=MO' });
event({ title: 'Riley / Jonah 1:1', n: first(2), h: 15, m: 0, len: 30, people: [P.Jonah], rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=WE' });
event({ title: 'Product team weekly', n: first(2), h: 10, m: 0, len: 60, people: [P.Elena, P.Leo, P.Maya], rrule: 'FREQ=WEEKLY;BYDAY=WE' });
event({ title: 'Metrics review', n: first(4), h: 14, m: 0, len: 45, people: [P.Ben, P.Elena, P.Felix], rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=FR' });
event({ title: 'Focus time: writing', n: first(4), h: 9, m: 45, len: 135, people: [], rrule: 'FREQ=WEEKLY;BYDAY=FR' });
const CUSTOMERS = ['Northwind Haulage', 'Bluefin Logistics', 'Kestrel Freight', 'Harbor & Rail', 'Pinecrest Shipping', 'Atlas Couriers'];
const ADHOC = ['Export edge cases', 'Invoice matching deep dive', 'Carrier onboarding walkthrough', 'Pricing working session', 'Roadmap prep', 'Launch go/no-go', 'Support escalation', 'Data model review', 'Hiring loop debrief', 'Q planning', 'Security review: SSO', 'Copy review'];
const SLOTS = [[11, 30], [12, 0], [13, 0], [13, 30], [14, 30], [15, 0], [15, 30], [16, 30], [11, 0], [10, 30]];
for (let n = 0; n < daysIn; n++) {
  if (!workday(n)) continue;
  const d = dow(n);
  const k = [3, 4, 2, 2, 1][d] + (chance(0.5) ? 1 : 0);
  for (let i = 0; i < k; i++) {
    const [h, m] = pick(SLOTS);
    const team = [...TEAM].sort(() => R() - 0.5).slice(0, int(1, 4));
    event({ title: pick(ADHOC), n, h, m, len: pick([30, 30, 45, 60]), people: team });
  }
  if (chance(0.32)) {
    const c = pick(CUSTOMERS);
    event({ title: `Customer call: ${c}`, n, h: pick([11, 14, 15]), m: 0, len: 45, people: [P.Ruth, P.Marta, { name: `${c} ops lead`, email: `ops@${c.toLowerCase().replace(/[^a-z]+/g, '')}.example` }] });
  }
}
for (const [a, b] of offRanges) event({ title: a === b ? 'Out of office' : 'Vacation', n: a, endN: b, allDay: true });
for (const n of [ymdToN('20260317'), ymdToN('20260616'), ymdToN('20260915')]) event({ title: 'Quarterly planning offsite', n, h: 9, m: 30, len: 420, people: [P.Elena, P.Leo, P.Maya, P.Jonah, P.Tomas, P.Hugo] });
ics.push('END:VCALENDAR');

// Slack: #product-fernhill, with threads.
const users = [{ id: 'U0RILEY', real_name: ME.name }, ...TEAM.map((p, i) => ({ id: `U${String(i + 1).padStart(2, '0')}${p.name.split(' ')[0].toUpperCase()}`, real_name: p.name }))];
const uidOf = (p) => users.find((u) => u.real_name === p.name).id;
const LINES = [
  'Export queue is green again, thanks {who}',
  'Quick one: can we cut scope on the bulk export to 10k rows for v1?',
  'Shipped: scheduled export is live for all accounts',
  'Customer call write-up is in the doc. Theme again: export to accounting.',
  'Invoice matching numbers look good, 12% fewer disputes this week',
  'Can someone take a look at the carrier portal copy?',
  'Draft spec for credit notes is up for comments',
  'Heads up: pricing page changes go out Thursday',
  'Who owns reconciliation rules now? {who}?',
  'Metrics review moved to 3pm',
  'Thanks all, great launch. Export usage is up 40%.',
  'Bug triage: two export failures, one invoice PDF issue',
  'Writing the release notes for exports v2 now',
];
const REPLIES = ['On it', 'Agree, let us cut it', 'Looks good to me', 'Can we talk at standup?', 'Done', 'I will check the export logs', 'Added to refinement'];
const slack = [];
for (let n = 0; n < daysIn; n++) {
  if (!workday(n)) continue;
  const k = int(4, 11);
  for (let i = 0; i < k; i++) {
    const ts = (day0 + n) * 86_400 + int(9 * 3600, 18 * 3600) + i;
    const who = pick(TEAM);
    let text = pick(LINES).replace('{who}', `<@${uidOf(who)}>`);
    slack.push({ type: 'message', user: 'U0RILEY', text, ts: `${ts}.000100`, user_profile: { real_name: ME.name } });
    if (chance(0.45)) {
      const r = pick(TEAM);
      slack.push({ type: 'message', user: uidOf(r), text: pick(REPLIES), ts: `${ts + int(60, 3000)}.000200`, thread_ts: `${ts}.000100`, user_profile: { real_name: r.name } });
    }
  }
  const o = pick(TEAM);
  slack.push({ type: 'message', user: uidOf(o), text: `<@U0RILEY> ${pick(['can you check this?', 'customer asking about exports again', 'do we have a date for credit notes?', 'thoughts on the carrier rate cards?'])}`, ts: `${(day0 + n) * 86_400 + int(9 * 3600, 18 * 3600)}.000300`, user_profile: { real_name: o.name } });
}
slack.sort((a, b) => Number(a.ts) - Number(b.ts));

const config = {
  me: [ME.name, ME.email],
  tz: 'Europe/London',
  people: Object.fromEntries(TEAM.map((p) => [p.name, p.role])),
};

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'jira.csv'), csv(jiraRows));
writeFileSync(join(out, 'linear.csv'), csv(linRows));
writeFileSync(join(out, 'calendar.ics'), ics.join('\r\n') + '\r\n');
writeFileSync(join(out, 'slack-product.json'), JSON.stringify(slack).replace(/},{/g, '},\n{') + '\n');
writeFileSync(join(out, 'slack-users.json'), JSON.stringify(users, null, 1) + '\n');
writeFileSync(join(out, 'pmwrapped.json'), JSON.stringify(config, null, 2) + '\n');
process.stdout.write(`sample year: ${jira.length} Jira, ${linear.length} Linear tickets, ${uid - 1} events, ${slack.length} messages\n`);
