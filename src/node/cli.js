// Command-line interface. Node-only.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, join, relative, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze, VERSION, ARCHETYPES } from '../index.js';
import { renderTerminal, renderQuiet } from '../render/terminal.js';
import { renderMarkdown } from '../render/markdown.js';
import { renderHtml } from '../render/html.js';
import { renderStory, renderWide, renderDeck } from '../render/card.js';
import { badgeUrl, badgeMarkdown, badgeEndpoint } from '../render/badge.js';
import { readText, expandInputs, loadConfig, parseClock } from './files.js';
import { detectProvider, describeTarget, commentary, buildPrompt } from './llm.js';
import { serve } from './serve.js';

export const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SAMPLE_DIR = join(PKG_ROOT, 'examples', 'sample-year');

export const HELP = `pm-wrapped ${VERSION}: your year in product, as eight story cards.

Usage
  pm-wrapped <files or folder...> [options]   Wrap a year from Jira/Linear CSV, .ics and Slack JSON
  pm-wrapped demo [options]                   Keyless demo on the bundled sample year
  pm-wrapped web [--port 8789]                Serve the web app on 127.0.0.1
  pm-wrapped archetypes [--format json]       Print the archetype rules

Inputs (detected from content, any order)
  Jira CSV export, Linear CSV export, calendar .ics, Slack channel JSON (+ users.json).
  A folder reads its .csv/.ics/.json files and uses pmwrapped.json inside it as config.

Options
      --me <name or email>     who you are (repeatable; default: the most frequent ticket reporter)
  -y, --year <YYYY>            year to wrap (default: the year with the most activity)
      --tz <zone>              time zone, e.g. Europe/London (default: the calendar's)
  -c, --config <file>          JSON config (default: ./.pmwrappedrc.json if present)
      --role <name=role>       a collaborator's role (repeatable), e.g. --role "Tomas Reyes=Engineer"
      --day <09:00-17:00>      working window used for meeting share and focus time
      --min-focus <minutes>    shortest gap that counts as focus time (default 90)
  -f, --format <fmt>           text (default) | json | md | html
  -o, --out <file>             write the report to a file instead of stdout
      --cards <dir>            write the eight cards (SVG) and the summary card to a folder
      --size <story|wide|both> card format for --cards: 1080x1350, 1200x630 or both (default story)
      --card <file.svg>        write the 1200x630 summary card
      --badge                  print a shields.io badge URL and Markdown snippet
      --badge-json <file>      write shields.io endpoint JSON
      --redact                 replace collaborator names with roles and hide your name
      --redact-names <a,b>     extra names to scrub from ticket titles (with --redact)
      --max-meetings <pct>     exit 1 if meeting share is above pct (e.g. 40)
      --llm [provider]         add a short year-end note: anthropic | openai | ollama
                               (sends card values and captions only; never changes a number)
      --llm-model <name>       model for the provider (required for openai and ollama)
      --no-color               disable colours (NO_COLOR is also respected)
  -q, --quiet                  print one summary line
  -h, --help                   show this help
  -v, --version                show version

Exit codes: 0 ok, 1 over --max-meetings, 2 usage or input error
Docs: https://github.com/yashkkapilesh/pm-wrapped`;

const VALUE_FLAGS = new Map([
  ['-y', 'year'], ['--year', 'year'], ['--tz', 'tz'], ['-c', 'config'], ['--config', 'config'], ['--day', 'day'],
  ['--min-focus', 'minFocus'], ['-f', 'format'], ['--format', 'format'], ['-o', 'out'], ['--out', 'out'],
  ['--cards', 'cards'], ['--size', 'size'], ['--card', 'card'], ['--badge-json', 'badgeJson'], ['--redact-names', 'redactNames'],
  ['--max-meetings', 'maxMeetings'], ['--llm-model', 'llmModel'], ['--port', 'port'],
]);
const LIST_FLAGS = new Map([['--me', 'me'], ['--role', 'role']]);
const BOOL_FLAGS = new Map([
  ['--badge', 'badge'], ['--redact', 'redact'], ['--no-color', 'noColor'], ['-q', 'quiet'], ['--quiet', 'quiet'],
  ['-h', 'help'], ['--help', 'help'], ['-v', 'version'], ['--version', 'version'],
]);

export class UsageError extends Error {}

/**
 * Parse argv into positionals and options.
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  /** @type {Record<string, any>} */
  const opts = { me: [], role: [] };
  /** @type {string[]} */
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    let inline;
    if (a.startsWith('--') && a.includes('=')) {
      inline = a.slice(a.indexOf('=') + 1);
      a = a.slice(0, a.indexOf('='));
    }
    if (a === '--') {
      pos.push(...argv.slice(i + 1));
      break;
    }
    if (VALUE_FLAGS.has(a) || LIST_FLAGS.has(a)) {
      const v = inline ?? argv[++i];
      if (v === undefined) throw new UsageError(`${a} needs a value`);
      if (LIST_FLAGS.has(a)) opts[/** @type {string} */ (LIST_FLAGS.get(a))].push(v);
      else opts[/** @type {string} */ (VALUE_FLAGS.get(a))] = v;
    } else if (BOOL_FLAGS.has(a)) {
      opts[/** @type {string} */ (BOOL_FLAGS.get(a))] = true;
    } else if (a === '--llm') {
      const next = inline ?? argv[i + 1];
      if (next !== undefined && ['anthropic', 'openai', 'ollama'].includes(next)) {
        opts.llm = next;
        if (inline === undefined) i++;
      } else opts.llm = true;
    } else if (a.startsWith('-') && a !== '-') {
      throw new UsageError(`Unknown option ${a}. See pm-wrapped --help.`);
    } else pos.push(a);
  }
  return { opts, pos };
}

/**
 * @typedef {{stdout: (s: string) => void, stderr: (s: string) => void, env: Record<string, string|undefined>, isTTY: boolean}} IO
 */

/**
 * @param {Record<string, any>} opts
 * @param {IO} io
 */
function useColor(opts, io) {
  if (opts.noColor || 'NO_COLOR' in io.env) return false;
  if (io.env.FORCE_COLOR && io.env.FORCE_COLOR !== '0') return true;
  return io.isTTY && !opts.out;
}

/**
 * Merge config file and flags into wrap options.
 * @param {Record<string, any>} opts
 * @param {Record<string, any>} cfg
 */
export function buildOptions(opts, cfg) {
  /** @type {Record<string, string>} */
  const people = { ...(cfg.people ?? {}) };
  for (const item of opts.role) {
    const eq = item.lastIndexOf('=');
    if (eq < 1) throw new UsageError(`--role expects name=role (got ${item})`);
    people[item.slice(0, eq).trim()] = item.slice(eq + 1).trim();
  }
  let year = cfg.year;
  if (opts.year !== undefined) {
    year = Number(opts.year);
    if (!Number.isInteger(year) || year < 1990 || year > 2100) throw new UsageError('--year must be a year like 2026');
  }
  let { dayStart, dayEnd } = cfg;
  if (opts.day !== undefined) {
    const m = /^\s*([\d:]+)\s*-\s*([\d:]+)\s*$/.exec(opts.day);
    if (!m) throw new UsageError('--day expects a range like 09:00-17:00');
    try {
      dayStart = parseClock(m[1], '--day');
      dayEnd = parseClock(m[2], '--day');
    } catch (e) {
      throw new UsageError(/** @type {Error} */ (e).message);
    }
  }
  if (dayStart !== undefined && dayEnd !== undefined && dayEnd - dayStart < 60) throw new UsageError('The working window must be at least an hour long.');
  let minFocus = cfg.minFocus;
  if (opts.minFocus !== undefined) {
    minFocus = Number(opts.minFocus);
    if (!Number.isFinite(minFocus) || minFocus < 15 || minFocus > 480) throw new UsageError('--min-focus must be 15 to 480 minutes');
  }
  return {
    me: opts.me.length ? opts.me : cfg.me,
    year, tz: opts.tz ?? cfg.tz, people, dayStart, dayEnd, minFocus, displayName: cfg.displayName,
    redact: Boolean(opts.redact),
    redactNames: [...(cfg.redactNames ?? []), ...(opts.redactNames ? String(opts.redactNames).split(',').map((s) => s.trim()).filter(Boolean) : [])],
  };
}

/**
 * Write output to a file or stdout.
 * @param {string} content
 * @param {string|undefined} out
 * @param {IO} io
 */
function emit(content, out, io) {
  if (out) {
    writeFileSync(out, content.endsWith('\n') ? content : `${content}\n`);
    io.stderr(`pm-wrapped: wrote ${out}`);
  } else io.stdout(content);
}

/**
 * The archetype rules as Markdown or JSON.
 * @param {string} format
 */
export function archetypesTable(format) {
  if (format === 'json') return JSON.stringify(ARCHETYPES.map((a) => ({ id: a.id, name: a.name, rule: a.rule, line: a.line })), null, 2);
  const out = ['| Archetype | Scores you on | Card line |', '| --- | --- | --- |'];
  for (const a of ARCHETYPES) out.push(`| ${a.name} | ${a.rule} | ${a.line} |`);
  out.push('', 'Each score is your figure divided by the benchmark (100% = a strong match). The highest wins; ties go to the earlier row.');
  return out.join('\n');
}

/**
 * Write the deck to a folder.
 * @param {import('../wrap.js').Wrapped} r
 * @param {string} dir
 * @param {string} size
 */
export function writeCards(r, dir, size) {
  mkdirSync(dir, { recursive: true });
  const written = [];
  for (const c of r.cards) {
    const base = `${String(c.n).padStart(2, '0')}-${c.id}`;
    if (size !== 'wide') {
      writeFileSync(join(dir, `${base}.svg`), renderStory(r, c));
      written.push(`${base}.svg`);
    }
    if (size !== 'story') {
      writeFileSync(join(dir, `${base}-wide.svg`), renderWide(r, c));
      written.push(`${base}-wide.svg`);
    }
  }
  writeFileSync(join(dir, 'summary.svg'), renderDeck(r));
  written.push('summary.svg');
  return written;
}

/**
 * Run the CLI.
 * @param {string[]} argv
 * @param {IO} io
 * @returns {Promise<number>} exit code
 */
export async function main(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (e) {
    io.stderr(`pm-wrapped: ${/** @type {Error} */ (e).message}`);
    return 2;
  }
  const { opts, pos } = parsed;
  if (opts.version) {
    io.stdout(VERSION);
    return 0;
  }
  if (opts.help || !pos.length) {
    io.stdout(HELP);
    return opts.help ? 0 : 2;
  }
  try {
    const format = opts.format ?? 'text';
    if (!['text', 'json', 'md', 'markdown', 'html'].includes(format)) throw new UsageError(`--format must be text, json, md or html (got ${format})`);
    const fmt = format === 'markdown' ? 'md' : format;
    const size = opts.size ?? 'story';
    if (!['story', 'wide', 'both'].includes(size)) throw new UsageError('--size must be story, wide or both');
    const color = useColor(opts, io);
    const cmd = pos[0];

    if (cmd === 'archetypes') {
      emit(archetypesTable(fmt), opts.out, io);
      return 0;
    }
    if (cmd === 'web') {
      const port = opts.port !== undefined ? Number(opts.port) : 8789;
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new UsageError('--port must be 0-65535');
      const { url } = await serve(PKG_ROOT, port);
      io.stderr(`pm-wrapped web app: ${url}  (local only, no network calls; Ctrl+C to stop)`);
      await new Promise(() => {});
      return 0;
    }

    const inputs = cmd === 'demo' ? [SAMPLE_DIR] : pos;
    const { files, config } = expandInputs(inputs);
    if (!files.length) throw new UsageError('No input files. Pass a Jira or Linear CSV, a calendar .ics or a Slack export JSON.');
    const cfg = loadConfig(opts.config ?? config);
    const o = buildOptions(opts, cfg);
    const shown = (/** @type {string} */ f) => (cmd === 'demo' ? relative(PKG_ROOT, f) : basename(f));
    const r = analyze(files.map((f) => ({ name: shown(f), text: readText(f) })), o);
    const note = cmd === 'demo' ? 'Sample year: Riley Park is a fictional PM.' : undefined;

    /** @type {string|undefined} */
    let llmNote;
    if (opts.llm) {
      const provider = detectProvider(io.env, opts.llm);
      if (!provider) {
        io.stderr('pm-wrapped: --llm needs ANTHROPIC_API_KEY, OPENAI_API_KEY (+ OPENAI_BASE_URL) or OLLAMA_HOST. Skipping the note.');
      } else {
        const target = describeTarget(provider, io.env, opts.llmModel);
        io.stderr(`pm-wrapped: sending ${buildPrompt(r).length} characters (card values, captions and archetype scores; no names, ticket titles or messages) to ${provider} at ${target.host} (model ${target.model}). No number is affected.`);
        try {
          llmNote = await commentary(r, { provider, model: opts.llmModel, env: io.env });
        } catch (e) {
          io.stderr(`pm-wrapped: LLM note failed: ${/** @type {Error} */ (e).message}`);
        }
      }
    }

    if (opts.quiet) io.stdout(renderQuiet(r));
    else if (fmt === 'json') emit(JSON.stringify(llmNote ? { ...r, note: llmNote } : r, null, 2), opts.out, io);
    else if (fmt === 'md') emit(`${renderMarkdown(r)}${llmNote ? `\n\n> ${llmNote.replace(/\n+/g, ' ')}` : ''}`, opts.out, io);
    else if (fmt === 'html') emit(renderHtml(r, { note }), opts.out, io);
    else emit(`${renderTerminal(r, { color })}${llmNote ? `\n\n${llmNote}` : ''}`, opts.out, io);
    if (cmd === 'demo' && !opts.quiet && fmt === 'text') io.stdout('\nTry it on your own year:  npx pm-wrapped jira.csv calendar.ics --me "Your Name" --cards cards/');

    if (opts.cards) {
      const list = writeCards(r, opts.cards, size);
      io.stderr(`pm-wrapped: wrote ${list.length} cards to ${opts.cards}`);
    }
    if (opts.card) {
      writeFileSync(opts.card, renderDeck(r));
      io.stderr(`pm-wrapped: wrote summary card ${opts.card}`);
    }
    if (opts.badge) io.stderr(`  URL:      ${badgeUrl(r)}\n  Markdown: ${badgeMarkdown(r)}`);
    if (opts.badgeJson) {
      writeFileSync(opts.badgeJson, `${JSON.stringify(badgeEndpoint(r), null, 2)}\n`);
      io.stderr(`pm-wrapped: wrote badge endpoint JSON ${opts.badgeJson}`);
    }
    if (opts.maxMeetings !== undefined) {
      const limit = Number(opts.maxMeetings);
      if (!Number.isFinite(limit) || limit < 0 || limit > 100) throw new UsageError('--max-meetings must be a percentage from 0 to 100');
      if (r.metrics.meetingPct !== null && r.metrics.meetingPct * 100 > limit) {
        io.stderr(`pm-wrapped: ${Math.round(r.metrics.meetingPct * 100)}% of working hours went to meetings; the limit is ${limit}%.`);
        return 1;
      }
    }
    return 0;
  } catch (e) {
    const err = /** @type {NodeJS.ErrnoException} */ (e);
    if (err instanceof UsageError) io.stderr(`pm-wrapped: ${err.message}`);
    else if (err.code === 'ENOENT') io.stderr(`pm-wrapped: file not found: ${err.path ?? ''}`);
    else io.stderr(`pm-wrapped: ${err.message}`);
    return 2;
  }
}
