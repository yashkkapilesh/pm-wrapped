import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, parseArgs, buildOptions, archetypesTable } from '../src/node/cli.js';
import { validateConfig, expandInputs } from '../src/node/files.js';
import { createWebServer } from '../src/node/serve.js';
import { buildPrompt, checkEndpoint, detectProvider, commentary } from '../src/node/llm.js';
import { analyze } from '../src/index.js';
import { ROOT, SAMPLE, FILES, CONFIG, MINI_JIRA } from './helpers.js';

/** Run the CLI and capture output. */
async function run(args, env = {}) {
  const out = [];
  const err = [];
  const code = await main(args, { stdout: (s) => out.push(s), stderr: (s) => err.push(s), env, isTTY: false });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

test('cli: help, version, no args', async () => {
  assert.equal((await run(['--help'])).code, 0);
  assert.equal((await run(['-v'])).out, '0.1.0');
  assert.equal((await run([])).code, 2);
});

test('cli: demo prints the finding and the eight cards', async () => {
  const r = await run(['demo']);
  assert.equal(r.code, 0);
  assert.match(r.out, /You wrote \d+ tickets/);
  assert.match(r.out, /8 {2}Your PM archetype/);
});

test('cli: json, md and html formats', async () => {
  const j = JSON.parse((await run(['demo', '-f', 'json'])).out);
  assert.equal(j.cards.length, 8);
  assert.match((await run(['demo', '-f', 'md'])).out, /^# PM Wrapped 2026/);
  assert.match((await run(['demo', '-f', 'html'])).out, /^<!DOCTYPE html>/);
});

test('cli: --cards writes story and wide cards plus the summary', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pmw-'));
  const r = await run(['demo', '--cards', dir, '--size', 'both', '-q']);
  assert.equal(r.code, 0);
  assert.equal(readdirSync(dir).length, 17);
  assert.match(readFileSync(join(dir, '01-tickets.svg'), 'utf8'), /width="1080"/);
});

test('cli: --max-meetings gates, bad values are usage errors', async () => {
  assert.equal((await run(['demo', '-q', '--max-meetings', '10'])).code, 1);
  assert.equal((await run(['demo', '-q', '--max-meetings', '90'])).code, 0);
  assert.equal((await run(['demo', '--format', 'pdf'])).code, 2);
  assert.equal((await run(['demo', '--bogus'])).code, 2);
  assert.equal((await run(['nope.csv'])).code, 2);
});

test('cli: files and flags on real inputs, --me and --role', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pmw-'));
  const f = join(dir, 'j.csv');
  writeFileSync(f, MINI_JIRA);
  const r = await run([f, '--me', 'Me Person', '--role', 'Ana Lopez=Designer', '-f', 'json']);
  const j = JSON.parse(r.out);
  assert.equal(j.totals.tickets, 2);
  assert.equal(j.collaborators.find((c) => c.name === 'Ana Lopez').role, 'Designer');
});

test('cli: --badge and --redact', async () => {
  const r = await run(['demo', '-q', '--badge', '--redact']);
  assert.match(r.err, /img\.shields\.io/);
  assert.ok(!r.out.includes('Riley'));
});

test('args: inline values, repeatable lists and --llm provider', () => {
  const { opts, pos } = parseArgs(['a.csv', '--me=Ana', '--me', 'b@x', '--llm', 'ollama', '--day', '08:30-16:30']);
  assert.deepEqual(pos, ['a.csv']);
  assert.deepEqual(opts.me, ['Ana', 'b@x']);
  assert.equal(opts.llm, 'ollama');
  const o = buildOptions(opts, {});
  assert.equal(o.dayStart, 510);
  assert.equal(o.dayEnd, 990);
});

test('config: validation catches wrong types', () => {
  assert.deepEqual(validateConfig({ me: 'Ana', dayStart: '08:00' }), { me: ['Ana'], dayStart: 480 });
  assert.throws(() => validateConfig({ people: { a: 1 } }), /people\.a/);
  assert.throws(() => validateConfig({ year: 'last' }), /year/);
  assert.throws(() => validateConfig([]), /JSON object/);
});

test('folders expand to their exports and pick up pmwrapped.json', () => {
  const { files, config } = expandInputs([SAMPLE]);
  assert.equal(files.length, 5);
  assert.ok(config?.endsWith('pmwrapped.json'));
});

test('archetypes table lists every rule', () => {
  assert.match(archetypesTable('md'), /The Diplomat/);
  assert.equal(JSON.parse(archetypesTable('json')).length, 8);
});

test('llm: prompt has no names or titles; endpoints must be https; provider detection', async () => {
  const w = analyze(FILES, { me: CONFIG.me, people: CONFIG.people });
  const p = buildPrompt(w);
  for (const n of ['Riley', 'Tomas', 'Aiko', 'Bulk export for invoice history']) assert.ok(!p.includes(n), n);
  assert.throws(() => checkEndpoint('http://example.com/v1'), /non-HTTPS/);
  assert.ok(checkEndpoint('http://localhost:11434'));
  assert.equal(detectProvider({ OPENAI_API_KEY: 'k' }, true), 'openai');
  assert.equal(detectProvider({}, true), null);
  const fake = async (url, init) => ({ ok: true, json: async () => ({ content: [{ type: 'text', text: `note for ${JSON.parse(init.body).model}` }] }) });
  assert.match(await commentary(w, { provider: 'anthropic', env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl: /** @type {any} */ (fake) }), /^note for /);
  await assert.rejects(commentary(w, { provider: 'openai', env: { OPENAI_API_KEY: 'k' }, fetchImpl: /** @type {any} */ (fake) }), /OPENAI_MODEL/);
});

test('server: serves the app, blocks traversal including encoded ..%2f', async () => {
  const server = createWebServer(ROOT);
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const get = (p) => fetch(`http://127.0.0.1:${port}${p}`).then((r) => r.status);
  try {
    assert.equal(await get('/web/index.html'), 200);
    assert.equal(await get('/src/index.js'), 200);
    for (const bad of ['/package.json', '/web/../package.json', '/src/..%2fpackage.json', '/src/%2e%2e%2fpackage.json', '/web/..%2f..%2fetc/passwd', '/src/%00x.js']) {
      assert.equal(await get(bad), 404, bad);
    }
    const res = await fetch(`http://127.0.0.1:${port}/web/index.html`, { method: 'POST' });
    assert.equal(res.status, 405);
  } finally {
    server.close();
  }
});
