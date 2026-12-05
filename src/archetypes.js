// PM archetypes: deterministic rules over the year's metrics. Each rule scores 0 or more
// (1.0 = a strong match); the highest score wins, ties go to the earlier rule.
// To add one, append an entry with a test in test/engine.test.js.

/**
 * @typedef {{
 *   meetingPct: number|null, ticketsPerWeek: number|null, focusShare: number|null, completionRate: number|null,
 *   medianCycleDays: number|null, bugShare: number|null, collaborators: number|null, oldOpenShare: number|null,
 *   messagesPerDay: number|null
 * }} Metrics
 * @typedef {{id: string, name: string, line: string, rule: string, score: (m: Metrics) => number|null, evidence: (m: Metrics) => string}} Archetype
 */

const pct = (/** @type {number|null} */ v) => `${Math.round((v ?? 0) * 100)}%`;
const one = (/** @type {number|null} */ v) => (v ?? 0).toFixed(1).replace(/\.0$/, '');

/** @type {Archetype[]} */
export const ARCHETYPES = [
  {
    id: 'diplomat',
    name: 'The Diplomat',
    line: 'You held the room together. Most of the roadmap was negotiated out loud.',
    rule: 'Share of working hours in meetings, against 45%',
    score: (m) => (m.meetingPct === null ? null : m.meetingPct / 0.45),
    evidence: (m) => `${pct(m.meetingPct)} of working hours in meetings`,
  },
  {
    id: 'scribe',
    name: 'The Scribe',
    line: 'If it was not written down, it did not happen. You wrote it down.',
    rule: 'Tickets written per working week, against 8',
    score: (m) => (m.ticketsPerWeek === null ? null : m.ticketsPerWeek / 8),
    evidence: (m) => `${one(m.ticketsPerWeek)} tickets written a week`,
  },
  {
    id: 'deep-worker',
    name: 'The Deep Worker',
    line: 'You guarded long stretches of quiet time and spent them well.',
    rule: 'Share of working hours in focus blocks of 90+ minutes, against 50%',
    score: (m) => (m.focusShare === null ? null : m.focusShare / 0.5),
    evidence: (m) => `${pct(m.focusShare)} of working hours in long focus blocks`,
  },
  {
    id: 'closer',
    name: 'The Closer',
    line: 'Tickets you opened got finished, and quickly.',
    rule: 'Completion rate of your tickets, against 85%, slowed by a median cycle over 14 days',
    score: (m) => (m.completionRate === null ? null : (m.completionRate / 0.85) * Math.min(1, 14 / Math.max(1, m.medianCycleDays ?? 14))),
    evidence: (m) => `${pct(m.completionRate)} of your tickets done, median ${one(m.medianCycleDays)} days`,
  },
  {
    id: 'firefighter',
    name: 'The Firefighter',
    line: 'When something broke, it came to you first.',
    rule: 'Share of your tickets that are bugs, against 40%',
    score: (m) => (m.bugShare === null ? null : m.bugShare / 0.4),
    evidence: (m) => `${pct(m.bugShare)} of your tickets were bugs`,
  },
  {
    id: 'connector',
    name: 'The Connector',
    line: 'You worked across more teams than most people know exist.',
    rule: 'Regular collaborators, against 40',
    score: (m) => (m.collaborators === null ? null : m.collaborators / 40),
    evidence: (m) => `${m.collaborators ?? 0} regular collaborators`,
  },
  {
    id: 'gardener',
    name: 'The Gardener',
    line: 'You planted long bets and kept watering them.',
    rule: 'Share of your tickets open longer than 90 days, against 25%',
    score: (m) => (m.oldOpenShare === null ? null : m.oldOpenShare / 0.25),
    evidence: (m) => `${pct(m.oldOpenShare)} of your tickets ran past 90 days`,
  },
  {
    id: 'broadcaster',
    name: 'The Broadcaster',
    line: 'Your updates kept everyone in the loop, every single day.',
    rule: 'Slack messages per working day, against 25',
    score: (m) => (m.messagesPerDay === null ? null : m.messagesPerDay / 25),
    evidence: (m) => `${one(m.messagesPerDay)} messages a working day`,
  },
];

/**
 * Score every archetype and pick the winner.
 * @param {Metrics} m
 * @returns {{winner: Archetype & {score: number}, ranked: {id: string, name: string, score: number|null, evidence: string, rule: string}[]}}
 */
export function pickArchetype(m) {
  const ranked = ARCHETYPES.map((a, i) => {
    const s = a.score(m);
    return { id: a.id, name: a.name, score: s === null || !Number.isFinite(s) ? null : Math.round(Math.min(s, 2) * 1000) / 1000, evidence: a.evidence(m), rule: a.rule, i };
  });
  const sorted = [...ranked].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.i - b.i);
  const top = sorted[0];
  const a = /** @type {Archetype} */ (ARCHETYPES.find((x) => x.id === top.id));
  const fallback = top.score === null;
  return {
    winner: { ...a, score: top.score ?? 0, ...(fallback ? { name: 'The Generalist', line: 'Not enough data to pick a side, which is very on brand.' } : {}) },
    ranked: sorted.map(({ i, ...rest }) => rest),
  };
}
