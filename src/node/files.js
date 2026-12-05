// File helpers for the CLI: size-capped reads, directory expansion and config loading. Node-only.
import { readFileSync, statSync, existsSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';

/** Refuse files larger than this (bytes). */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Config file names: looked up in the working directory, or inside an input folder. */
export const CONFIG_NAMES = ['.pmwrappedrc.json', 'pmwrapped.json'];
/** Extensions read from an input folder. */
const EXTS = /\.(csv|ics|json)$/i;

/**
 * Read a UTF-8 text file with a size cap.
 * @param {string} path
 */
export function readText(path) {
  const st = statSync(path);
  if (!st.isFile()) throw new Error(`${path} is not a file`);
  if (st.size > MAX_FILE_BYTES) throw new Error(`${path} is ${st.size} bytes; the limit is ${MAX_FILE_BYTES}`);
  return readFileSync(path, 'utf8');
}

/**
 * Expand inputs: files stay, folders become their .csv/.ics/.json files (not recursive).
 * A config file found inside a folder is returned separately.
 * @param {string[]} inputs
 * @returns {{files: string[], config: string|undefined}}
 */
export function expandInputs(inputs) {
  /** @type {string[]} */
  const files = [];
  let config;
  for (const p of inputs) {
    if (!existsSync(p)) throw new Error(`${p} does not exist`);
    if (statSync(p).isDirectory()) {
      for (const name of readdirSync(p).sort()) {
        const full = join(p, name);
        if (CONFIG_NAMES.includes(name)) config = config ?? full;
        else if (EXTS.test(name) && statSync(full).isFile()) files.push(full);
      }
    } else if (CONFIG_NAMES.includes(basename(p))) config = p;
    else files.push(p);
  }
  return { files, config };
}

/**
 * Parse "09:00" or 9 into minutes after midnight.
 * @param {unknown} v
 * @param {string} where
 */
export function parseClock(v, where) {
  if (typeof v === 'number' && v >= 0 && v <= 24) return Math.round(v * 60);
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(v ?? '').trim());
  if (!m || +m[1] > 24 || (m[2] && +m[2] > 59)) throw new Error(`${where}: expected a time like "09:00"`);
  return +m[1] * 60 + (m[2] ? +m[2] : 0);
}

/**
 * Validate a parsed config object. Unknown keys are ignored; a known key with the wrong type is an error.
 * @param {unknown} raw
 * @param {string} [where]
 */
export function validateConfig(raw, where = 'config') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where} must be a JSON object`);
  const r = /** @type {Record<string, unknown>} */ (raw);
  /** @type {Record<string, any>} */
  const cfg = {};
  const bad = (/** @type {string} */ key, /** @type {string} */ want) => new Error(`${where}: "${key}" must be ${want}`);
  if (r.me !== undefined) {
    const list = typeof r.me === 'string' ? [r.me] : r.me;
    if (!Array.isArray(list) || !list.every((x) => typeof x === 'string')) throw bad('me', 'a name, an email or a list of them');
    cfg.me = list;
  }
  if (r.people !== undefined) {
    if (!r.people || typeof r.people !== 'object' || Array.isArray(r.people)) throw bad('people', 'an object of name or email: role');
    cfg.people = {};
    for (const [k, v] of Object.entries(/** @type {object} */ (r.people))) {
      if (typeof v !== 'string') throw bad(`people.${k}`, 'a role name');
      cfg.people[k] = v.slice(0, 40);
    }
  }
  if (r.year !== undefined) {
    if (!Number.isInteger(r.year) || /** @type {number} */ (r.year) < 1990 || /** @type {number} */ (r.year) > 2100) throw bad('year', 'a year like 2026');
    cfg.year = r.year;
  }
  for (const k of ['tz', 'displayName']) {
    if (r[k] === undefined) continue;
    if (typeof r[k] !== 'string') throw bad(k, 'a string');
    cfg[k] = r[k];
  }
  for (const k of ['dayStart', 'dayEnd']) if (r[k] !== undefined) cfg[k] = parseClock(r[k], `${where}: ${k}`);
  if (r.minFocus !== undefined) {
    if (typeof r.minFocus !== 'number' || r.minFocus < 15 || r.minFocus > 480) throw bad('minFocus', 'minutes from 15 to 480');
    cfg.minFocus = r.minFocus;
  }
  if (r.redactNames !== undefined) {
    if (!Array.isArray(r.redactNames) || !r.redactNames.every((x) => typeof x === 'string')) throw bad('redactNames', 'a list of strings');
    cfg.redactNames = r.redactNames;
  }
  return cfg;
}

/**
 * Load a JSON config: explicit path, else ./.pmwrappedrc.json if present, else {}.
 * @param {string|undefined} path
 */
export function loadConfig(path) {
  const p = path ?? CONFIG_NAMES.find((n) => existsSync(n));
  if (!p) return {};
  let raw;
  try {
    raw = JSON.parse(readText(p));
  } catch (e) {
    throw new Error(`Could not read config ${p}: ${/** @type {Error} */ (e).message}`);
  }
  return validateConfig(raw, `Config ${p}`);
}
