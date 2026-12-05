// RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF/LF, embedded newlines.
// Browser-safe, linear time, size-capped.

/** Parse at most this many characters (about 20 MB). */
export const MAX_CSV_CHARS = 20_000_000;
/** Ignore rows beyond this count. */
export const MAX_ROWS = 100_000;

/**
 * Parse CSV text into rows of string cells.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsv(text) {
  const s = String(text ?? '').slice(0, MAX_CSV_CHARS).replace(/^﻿/, '');
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  const endRow = () => {
    row.push(cell);
    cell = '';
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };
  while (i < s.length) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      cell += ch;
      i++;
      continue;
    }
    if (ch === '"' && cell === '') {
      quoted = true;
      i++;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
      i++;
    } else if (ch === '\r' || ch === '\n') {
      endRow();
      if (rows.length >= MAX_ROWS + 1) return rows;
      i += ch === '\r' && s[i + 1] === '\n' ? 2 : 1;
    } else {
      cell += ch;
      i++;
    }
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}

/**
 * Parse CSV into header names and records. Repeated headers (Jira's "Labels", "Labels")
 * are collected into arrays under `multi`.
 * @param {string} text
 * @returns {{headers: string[], records: {get: (name: string) => string, all: (name: string) => string[]}[]}}
 */
export function parseTable(text) {
  const rows = parseCsv(text);
  if (!rows.length) return { headers: [], records: [] };
  const headers = rows[0].map((h) => h.trim());
  /** @type {Map<string, number[]>} */
  const idx = new Map();
  headers.forEach((h, i) => {
    const k = h.toLowerCase();
    idx.set(k, [...(idx.get(k) ?? []), i]);
  });
  const records = rows.slice(1).map((r) => ({
    get: (/** @type {string} */ name) => {
      const at = idx.get(name.toLowerCase());
      return at ? (r[at[0]] ?? '').trim() : '';
    },
    all: (/** @type {string} */ name) => (idx.get(name.toLowerCase()) ?? []).map((i) => (r[i] ?? '').trim()).filter(Boolean),
  }));
  return { headers, records };
}
