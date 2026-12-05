// pm-wrapped web app. Imports the exact same engine and renderers as the CLI.
// Security: no network calls, no storage, no HTML-string injection; user text only via textContent.
import { analyze, detectKind } from '../src/index.js';
import { renderStory, renderWide, renderHtml } from '../src/render/index.js';
import { EXAMPLE } from './examples.js';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 40;
const KIND_LABEL = { jira: 'Jira CSV', linear: 'Linear CSV', ics: 'Calendar', slack: 'Slack channel', 'slack-users': 'Slack users', config: 'Settings' };
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const img = /** @type {HTMLImageElement} */ ($('card'));
const viewport = $('viewport');
const meInput = /** @type {HTMLInputElement} */ ($('me'));
const yearSel = /** @type {HTMLSelectElement} */ ($('year'));
const redactBox = /** @type {HTMLInputElement} */ ($('redact'));

/**
 * @typedef {{name: string, text: string, kind: string}} LoadedFile
 */
const state = {
  /** @type {LoadedFile[]} */
  files: [],
  /** @type {Record<string, any>} */
  config: {},
  example: true,
  index: 0,
  /** @type {'story'|'wide'} */
  size: 'story',
  /** @type {number|undefined} */
  year: undefined,
  /** @type {ReturnType<typeof analyze>|null} */
  wrapped: null,
};

/**
 * Create an element with text children only.
 * @param {string} tag
 * @param {Record<string, string>} [attrs]
 * @param {...(Node|string|null|undefined|false)} children
 */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

/** @param {string} msg */
function toast(msg) {
  $('toast').textContent = msg;
}

/** @param {string|null} msg */
function showError(msg) {
  const e = $('error');
  e.hidden = !msg;
  e.textContent = msg ?? '';
}

/** Blob URLs currently shown, revoked on the next render. */
let urls = /** @type {string[]} */ ([]);
/** @param {string} svg */
function svgUrl(svg) {
  const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  urls.push(u);
  return u;
}

/**
 * Trigger a download.
 * @param {Blob} blob
 * @param {string} name
 */
function download(blob, name) {
  const u = URL.createObjectURL(blob);
  const a = el('a', { href: u, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
  toast(`Saved ${name}.`);
}

/** The SVG of the current card in the chosen size. */
function currentSvg() {
  const w = state.wrapped;
  if (!w) return '';
  const c = w.cards[state.index];
  return state.size === 'wide' ? renderWide(w, c) : renderStory(w, c);
}

/** File name stem for downloads. */
function stem() {
  const w = state.wrapped;
  const c = w?.cards[state.index];
  return `pm-wrapped-${w?.year ?? ''}-${c ? `${String(c.n).padStart(2, '0')}-${c.id}` : 'card'}${state.size === 'wide' ? '-wide' : ''}`;
}

/** Rasterise the current card to PNG (2x for the wide card) via canvas; no network. */
function downloadPng() {
  const svg = currentSvg();
  if (!svg) return;
  const [w, h, scale] = state.size === 'wide' ? [1200, 630, 2] : [1080, 1350, 1];
  const image = new Image();
  const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  image.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(u);
    canvas.toBlob((b) => (b ? download(b, `${stem()}.png`) : toast('Could not make the PNG; download the SVG instead.')), 'image/png');
  };
  image.onerror = () => toast('Could not make the PNG; download the SVG instead.');
  image.src = u;
}

/** Show the current card and update the counter, thumbnails and buttons. */
function showCard(direction = 0) {
  const w = state.wrapped;
  if (!w) return;
  const c = w.cards[state.index];
  const old = img.src;
  img.src = svgUrl(currentSvg());
  if (old && urls.includes(old)) {
    URL.revokeObjectURL(old);
    urls = urls.filter((u) => u !== old);
  }
  img.alt = `${c.label}: ${c.empty ? 'no data' : c.hero}${c.kind === 'number' && !c.empty ? ` ${c.unit}` : ''}. ${c.caption}`;
  img.width = state.size === 'wide' ? 1200 : 1080;
  img.height = state.size === 'wide' ? 630 : 1350;
  viewport.classList.toggle('wide', state.size === 'wide');
  if (direction) {
    img.classList.add('drag');
    img.style.transform = `translateX(${direction * 6}%)`;
    img.style.opacity = '0.4';
    requestAnimationFrame(() => {
      img.classList.remove('drag');
      img.style.transform = '';
      img.style.opacity = '';
    });
  }
  $('count').textContent = `Card ${c.n} of ${w.cards.length}: ${c.label}`;
  /** @type {HTMLButtonElement} */ ($('prev')).disabled = state.index === 0;
  /** @type {HTMLButtonElement} */ ($('next')).disabled = state.index === w.cards.length - 1;
  for (const [i, b] of [...$('thumbs').querySelectorAll('button')].entries()) b.setAttribute('aria-current', String(i === state.index));
}

/** @param {number} i */
function go(i) {
  const w = state.wrapped;
  if (!w) return;
  const next = Math.max(0, Math.min(w.cards.length - 1, i));
  if (next === state.index) return;
  const dir = next > state.index ? 1 : -1;
  state.index = next;
  showCard(dir);
}

/** Run the engine and refresh everything. */
function recompute() {
  const me = meInput.value.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  const files = state.files.filter((f) => f.kind !== 'config');
  if (!files.length) {
    showError('Add at least one export: a Jira or Linear CSV, a calendar .ics or a Slack channel JSON.');
    return;
  }
  let w;
  try {
    w = analyze(files.map((f) => ({ name: f.name, text: f.text })), {
      me: me.length ? me : state.config.me,
      people: state.config.people,
      tz: state.config.tz,
      year: state.year,
      redact: redactBox.checked,
      redactNames: state.config.redactNames,
    });
  } catch (e) {
    showError(`Could not read these files: ${/** @type {Error} */ (e).message}`);
    return;
  }
  showError(w.warnings.length && !state.example ? w.warnings.slice(0, 3).join(' ') : null);
  state.wrapped = w;
  for (const u of urls) URL.revokeObjectURL(u);
  urls = [];
  $('meta').textContent = state.example
    ? 'Example year. Riley Park is a fictional PM; load your own exports below.'
    : `${w.year}${w.me.name ? `, ${w.me.name}` : ''}${w.me.inferred ? ' (guessed; set "You are" below)' : ''}. Times in ${w.zone}.`;
  $('headline').textContent = w.headline;
  $('lede').textContent = w.summary;
  if (!meInput.value && w.me.inferred) meInput.placeholder = `Guessed: ${w.me.matched[0] ?? ''}`;
  yearSel.replaceChildren(...(w.years.length ? w.years : [w.year]).map((y) => el('option', { value: String(y), ...(y === w.year ? { selected: '' } : {}) }, String(y))));
  const thumbs = w.cards.map((c, i) => {
    const b = el('button', { type: 'button', 'aria-label': `Card ${c.n}: ${c.label}` }, el('img', { src: svgUrl(renderStory(w, c)), alt: '', width: '108', height: '135', loading: 'lazy' }));
    b.addEventListener('click', () => go(i));
    return el('li', {}, b);
  });
  $('thumbs').replaceChildren(...thumbs);
  state.index = Math.min(state.index, w.cards.length - 1);
  img.removeAttribute('src');
  showCard();
  renderSources();
}

/** The list of loaded files with a remove button each. */
function renderSources() {
  const w = state.wrapped;
  const counts = new Map((w?.sources ?? []).map((s) => [s.name, s.count]));
  const items = state.files.map((f, i) => {
    const n = counts.get(f.name);
    const kind = /** @type {Record<string, string>} */ (KIND_LABEL)[f.kind] ?? f.kind;
    const rm = el('button', { class: 'btn ghost', type: 'button', 'aria-label': `Remove ${f.name}` }, 'Remove');
    rm.addEventListener('click', () => {
      state.files.splice(i, 1);
      if (!state.files.some((x) => x.kind !== 'config')) loadExample();
      else recompute();
    });
    return el('li', {}, el('span', { class: 'name' }, f.name), el('span', { class: 'kind' }, n === undefined ? kind : `${kind}, ${n.toLocaleString('en-US')} rows`), state.example ? null : rm);
  });
  $('sources').replaceChildren(...items);
  $('reset').hidden = state.example;
}

/** Load the bundled sample year. */
function loadExample() {
  state.example = true;
  state.files = EXAMPLE.files.map((f) => ({ ...f, kind: detectKind(f.name, f.text) }));
  state.config = EXAMPLE.config;
  state.year = undefined;
  state.index = 0;
  meInput.value = '';
  meInput.placeholder = 'Name or email as in your exports';
  showError(null);
  recompute();
}

/**
 * Read dropped or chosen files.
 * @param {FileList|File[]} list
 */
async function addFiles(list) {
  const picked = [...list].slice(0, MAX_FILES);
  /** @type {LoadedFile[]} */
  const loaded = [];
  const problems = [];
  for (const f of picked) {
    if (f.size > MAX_FILE_BYTES) {
      problems.push(`${f.name} is larger than 20 MB.`);
      continue;
    }
    const text = await f.text();
    if (/^pmwrapped\.json$|^\.pmwrappedrc\.json$/i.test(f.name) || (/\.json$/i.test(f.name) && /^\s*\{\s*"(me|people)"/.test(text))) {
      try {
        const cfg = JSON.parse(text);
        state.config = { me: typeof cfg.me === 'string' ? [cfg.me] : cfg.me, people: cfg.people, tz: cfg.tz, redactNames: cfg.redactNames };
        loaded.push({ name: f.name, text: '', kind: 'config' });
      } catch {
        problems.push(`${f.name} is not valid JSON.`);
      }
      continue;
    }
    const kind = detectKind(f.name, text);
    if (kind === 'unknown') problems.push(`${f.name} is not a Jira or Linear CSV, a calendar .ics or a Slack export JSON.`);
    else loaded.push({ name: f.name, text, kind });
  }
  if (!loaded.length) {
    showError(problems.join(' ') || 'No files were added.');
    return;
  }
  if (state.example) {
    state.example = false;
    state.files = [];
    state.config = {};
    state.year = undefined;
    state.index = 0;
  }
  for (const f of loaded) {
    state.files = state.files.filter((x) => x.name !== f.name);
    state.files.push(f);
  }
  recompute();
  if (problems.length) showError(problems.join(' '));
  toast(`Added ${loaded.length} file${loaded.length === 1 ? '' : 's'}.`);
}

// Swipe and tap on the card.
let startX = 0;
let startY = 0;
let dragging = false;
viewport.addEventListener('pointerdown', (e) => {
  dragging = true;
  startX = e.clientX;
  startY = e.clientY;
  img.classList.add('drag');
  viewport.setPointerCapture(e.pointerId);
});
viewport.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - startX;
  if (Math.abs(dx) > Math.abs(e.clientY - startY)) img.style.transform = `translateX(${dx * 0.6}px)`;
});
const end = (/** @type {PointerEvent} */ e) => {
  if (!dragging) return;
  dragging = false;
  img.classList.remove('drag');
  img.style.transform = '';
  const dx = e.clientX - startX;
  const dy = e.clientY - startY;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) go(state.index + (dx < 0 ? 1 : -1));
  else if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && e.type === 'pointerup') {
    const r = viewport.getBoundingClientRect();
    go(state.index + (e.clientX - r.left < r.width * 0.35 ? -1 : 1));
  }
};
viewport.addEventListener('pointerup', end);
viewport.addEventListener('pointercancel', end);

document.addEventListener('keydown', (e) => {
  const t = /** @type {HTMLElement} */ (e.target);
  if (t.closest('input, select, textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
  const map = { ArrowRight: state.index + 1, ArrowLeft: state.index - 1, Home: 0, End: 7 };
  if (e.key in map) {
    e.preventDefault();
    go(/** @type {Record<string, number>} */ (map)[e.key]);
  }
});

$('prev').addEventListener('click', () => go(state.index - 1));
$('next').addEventListener('click', () => go(state.index + 1));
$('png').addEventListener('click', downloadPng);
$('svg').addEventListener('click', () => download(new Blob([currentSvg()], { type: 'image/svg+xml' }), `${stem()}.svg`));
$('report').addEventListener('click', () => {
  if (state.wrapped) download(new Blob([renderHtml(state.wrapped, { note: state.example ? 'Sample year: Riley Park is a fictional PM.' : undefined })], { type: 'text/html' }), `pm-wrapped-${state.wrapped.year}.html`);
});
for (const r of document.querySelectorAll('input[name=size]')) {
  r.addEventListener('change', (e) => {
    state.size = /** @type {HTMLInputElement} */ (e.target).value === 'wide' ? 'wide' : 'story';
    showCard();
  });
}
$('files').addEventListener('change', (e) => {
  const input = /** @type {HTMLInputElement} */ (e.target);
  if (input.files?.length) addFiles(input.files);
  input.value = '';
});
const drop = $('drop');
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => {
  e.preventDefault();
  drop.classList.add('over');
});
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  const dt = /** @type {DragEvent} */ (e).dataTransfer;
  if (dt?.files.length) addFiles(dt.files);
});
let meTimer = 0;
meInput.addEventListener('input', () => {
  clearTimeout(meTimer);
  meTimer = window.setTimeout(recompute, 350);
});
yearSel.addEventListener('change', () => {
  state.year = Number(yearSel.value);
  recompute();
});
redactBox.addEventListener('change', recompute);
$('reset').addEventListener('click', loadExample);
const themeBtn = $('theme');
themeBtn.addEventListener('click', () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  themeBtn.textContent = dark ? 'Dark' : 'Light';
  themeBtn.setAttribute('aria-pressed', String(!dark));
});
if (matchMedia('(prefers-color-scheme: dark)').matches) themeBtn.textContent = 'Light';

loadExample();
