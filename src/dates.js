// Date parsing for tracker exports (Jira, Linear) and Slack timestamps.
// Deterministic: never reads the clock. Wall-clock dates without an offset are read in `zone`.
import { wallToUtc } from './time.js';

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/**
 * @param {number} y
 * @param {number} m
 * @param {number} d
 * @param {number} h
 * @param {number} mi
 * @param {string} zone
 */
function wall(y, m, d, h, mi, zone) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && h >= 0 && h < 24 && mi >= 0 && mi < 60)) return null;
  return wallToUtc({ y, m, d, h, mi, s: 0 }, zone);
}

/**
 * Hour from a clock and optional AM/PM marker.
 * @param {string} h
 * @param {string|undefined} ampm
 */
function hour(h, ampm) {
  let v = Number(h);
  if (ampm) {
    const pm = ampm.toUpperCase() === 'PM';
    if (v === 12) v = pm ? 12 : 0;
    else if (pm) v += 12;
  }
  return v;
}

/**
 * Parse a date string from an export into a UTC instant (ms), or null.
 * Accepts ISO 8601 (with or without offset), "2026-03-12 10:15", Jira's "12/Mar/26 10:15 AM",
 * US "03/12/2026 10:15" and JavaScript Date strings ("Thu Mar 12 2026 10:15:00 GMT+0000").
 * @param {string} value
 * @param {string} [zone] IANA zone or UTC for values without an offset
 * @returns {number|null}
 */
export function parseDate(value, zone = 'UTC') {
  const s = String(value ?? '').trim();
  if (!s || s.length > 80) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (m) {
    if (m[7]) {
      const t = Date.parse(s.replace(' ', 'T'));
      return Number.isFinite(t) ? t : null;
    }
    return wall(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, zone);
  }
  m = /^(\d{1,2})\/([A-Za-z]{3})\/(\d{2}|\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?)?$/i.exec(s);
  if (m) {
    const mon = /** @type {Record<string, number>} */ (MON)[m[2].toLowerCase()];
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return mon ? wall(y, mon, +m[1], m[4] ? hour(m[4], m[6]) : 0, m[5] ? +m[5] : 0, zone) : null;
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?)?$/i.exec(s);
  if (m) return wall(+m[3], +m[1], +m[2], m[4] ? hour(m[4], m[6]) : 0, m[5] ? +m[5] : 0, zone);
  if (/^[A-Za-z]{3},? [A-Za-z]{3} \d{1,2},? \d{4}/.test(s) || /^\d{1,2} [A-Za-z]{3,9} \d{4}/.test(s)) {
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

/**
 * Slack "ts" ("1767225600.000200") to ms.
 * @param {unknown} ts
 * @returns {number|null}
 */
export function parseSlackTs(ts) {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : null;
}
