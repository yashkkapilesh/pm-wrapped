// The deck: eight story cards (1080x1350 portrait or 1200x630 wide), each one giant numeral or
// word on a flat duotone field with a small chart of the real data, plus a 1200x630 summary card
// showing the whole deck. Self-contained SVG: embedded font, no external resources, no scripts.
// Every string is escaped and measured so nothing overflows.
import { esc } from './escape.js';
import { MONTHS } from '../time.js';
import {
  TOOL, REPO, FAMILY, INK, PAPER, VIOLET, DUOTONES, SANS, MONO,
  textWidth, ellipsize, fitText, balance, fontFaceCss, trackedWidth, fitLine,
} from './theme.js';

/**
 * @typedef {import('../wrap.js').Wrapped} Wrapped
 * @typedef {import('../wrap.js').Card} Card
 * @typedef {{x: number, y: number, w: number, h: number, fs: number, ink: string}} Box
 * @typedef {{embedFont?: boolean}} SvgOptions
 */

export const SIZES = { story: { w: 1080, h: 1350 }, wide: { w: 1200, h: 630 } };
const TRACK = -0.045; // numeral tracking, em
const WORD_TRACK = -0.025; // word tracking, em
const f1 = (/** @type {number} */ n) => (Math.round(n * 10) / 10).toString();

/**
 * Root element with the font (embedded or inherited) and an accessible label.
 * @param {number} w
 * @param {number} h
 * @param {string} label
 * @param {SvgOptions} o
 */
function open(w, h, label, o) {
  const style = o.embedFont === false ? '' : `<style>${fontFaceCss({ mono: true })}</style>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" font-family="${esc(SANS)}">
<title>${esc(label)}</title>${style}`;
}

/**
 * Footer lockup, identical across the family; shrinks to fit the width.
 * @param {number} x
 * @param {number} y baseline
 * @param {number} maxW
 * @param {number} size
 * @param {string} ink
 */
export function lockup(x, y, maxW, size, ink) {
  let s = size;
  const total = (/** @type {number} */ z) => textWidth(TOOL, z, 700) + textWidth(FAMILY, z, 400) + textWidth(REPO, z, 400) + z * 1.6;
  while (s > 13 && total(s) > maxW) s -= 1;
  const gap = s * 0.8;
  const a = textWidth(TOOL, s, 700);
  const b = textWidth(FAMILY, s, 400);
  return `<text x="${x}" y="${y}" font-size="${s}" fill="${ink}"><tspan font-weight="700">${TOOL}</tspan><tspan x="${f1(x + a + gap)}">${FAMILY}</tspan><tspan x="${f1(x + a + b + gap * 2)}">${REPO}</tspan></text>`;
}

/**
 * Story progress: one segment per card, filled up to this one.
 * @param {number} n 1-8
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {string} ink
 */
function progress(n, x, y, w, h, ink) {
  const gap = h * 1.25;
  const seg = (w - gap * 7) / 8;
  let out = '';
  for (let i = 0; i < 8; i++) out += `<rect x="${f1(x + i * (seg + gap))}" y="${y}" width="${f1(seg)}" height="${h}" rx="${h / 2}" fill="${ink}"${i < n ? '' : ' fill-opacity="0.28"'}/>`;
  return out;
}

/**
 * Text that is shown when a card has no data.
 * @param {Card} c
 */
function heroText(c) {
  return c.empty ? 'No data' : c.hero;
}

/**
 * The giant numeral or word, fitted to the width.
 * @param {Card} c
 * @param {number} x
 * @param {number} cy vertical centre of the hero slot
 * @param {number} w
 * @param {number} maxSize
 * @param {string} ink
 * @returns {{svg: string, bottom: number}}
 */
function hero(c, x, cy, w, maxSize, ink) {
  const text = heroText(c);
  if (c.id === 'archetype' && /^The\s+/.test(text)) {
    const rest = text.replace(/^The\s+/, '');
    const big = fitLine(rest, w, maxSize * 0.56, 900, WORD_TRACK);
    const small = Math.round(Math.max(28, big * 0.36));
    const capB = big * 0.72;
    const total = small * 0.72 + small * 0.5 + capB;
    const top = cy - total / 2;
    const y1 = top + small * 0.72;
    const y2 = y1 + small * 0.5 + capB;
    return {
      svg: `<text x="${x}" y="${f1(y1)}" font-size="${small}" font-weight="800" fill="${ink}" letter-spacing="-0.02em">The</text>
<text x="${x - big * 0.04}" y="${f1(y2)}" font-size="${big}" font-weight="900" fill="${ink}" letter-spacing="${WORD_TRACK}em">${esc(rest)}</text>`,
      bottom: y2,
    };
  }
  const isWord = c.kind === 'word' || c.empty;
  const tr = isWord ? WORD_TRACK : TRACK;
  const size = fitLine(text, w, isWord ? maxSize * 0.6 : maxSize, 900, tr);
  const cap = size * (isWord && /[gjpqy]/.test(text) ? 0.62 : 0.72);
  const y = cy + cap / 2;
  return {
    svg: `<text x="${f1(x - size * 0.03)}" y="${f1(y)}" font-size="${size}" font-weight="900" fill="${ink}" letter-spacing="${tr}em">${esc(text)}</text>`,
    bottom: y + (isWord && /[gjpqy]/.test(text) ? size * 0.2 : 0),
  };
}

/**
 * Wrapped caption lines.
 * @param {string} text
 * @param {number} x
 * @param {number} y top
 * @param {number} w
 * @param {number} maxSize
 * @param {number} minSize
 * @param {number} lines
 * @param {string} ink
 * @returns {{svg: string, bottom: number}}
 */
function caption(text, x, y, w, maxSize, minSize, lines, ink) {
  const fit = balance(text, fitText(text, { maxWidth: w, maxSize, minSize, maxLines: lines, weight: 700 }), w, 700);
  const lh = Math.round(fit.size * 1.2);
  const svg = fit.lines.map((l, i) => `<text x="${x}" y="${f1(y + fit.size * 0.78 + i * lh)}" font-size="${fit.size}" font-weight="700" fill="${ink}">${esc(l)}</text>`).join('\n');
  return { svg, bottom: y + fit.size * 0.78 + (fit.lines.length - 1) * lh };
}

/** One-letter month initials. */
const INITIALS = MONTHS.map((m) => m[0]);

/**
 * Vertical bars with labels under them; the highlighted bar is solid, the rest tinted.
 * @param {Box} b
 * @param {number[]} values
 * @param {string[]} labels shown under bars (empty strings skipped)
 * @param {number} hi highlighted index
 * @param {string} [hiLabel] value printed above the highlighted bar
 */
function bars(b, values, labels, hi, hiLabel) {
  const n = values.length;
  const labelH = b.fs * 1.5;
  const topPad = hiLabel ? b.fs * 1.5 : 0;
  const plotH = b.h - labelH - topPad;
  const gap = Math.max(3, Math.min(14, (b.w / n) * 0.22));
  const bw = (b.w - gap * (n - 1)) / n;
  const max = Math.max(1e-9, ...values);
  let out = '';
  values.forEach((v, i) => {
    const h = Math.max(v > 0 ? 3 : 1.5, (v / max) * plotH);
    const x = b.x + i * (bw + gap);
    const y = b.y + topPad + plotH - h;
    out += `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(bw)}" height="${f1(h)}" fill="${b.ink}"${i === hi ? '' : ' fill-opacity="0.42"'}/>`;
    if (labels[i]) out += `<text x="${f1(x + bw / 2)}" y="${f1(b.y + b.h - b.fs * 0.2)}" font-size="${b.fs}" text-anchor="middle" fill="${b.ink}"${i === hi ? ' font-weight="700"' : ''}>${esc(labels[i])}</text>`;
    if (i === hi && hiLabel) {
      const anchor = i < n * 0.15 ? 'start' : i > n * 0.85 ? 'end' : 'middle';
      const ax = anchor === 'start' ? x : anchor === 'end' ? x + bw : x + bw / 2;
      out += `<text x="${f1(ax)}" y="${f1(y - b.fs * 0.45)}" font-size="${b.fs}" font-weight="700" text-anchor="${anchor}" fill="${b.ink}">${esc(hiLabel)}</text>`;
    }
  });
  return out;
}

/**
 * Ranked rows: label left, value right, a bar under the label proportional to the value.
 * @param {Box} b
 * @param {{label: string, sub?: string, value: number, text: string}[]} rows
 * @param {number} [max]
 */
function rows(b, rows, max) {
  if (!rows.length) return '';
  const rh = b.h / rows.length;
  const top = Math.max(1e-9, max ?? Math.max(...rows.map((r) => r.value)));
  let out = '';
  rows.forEach((r, i) => {
    const y = b.y + i * rh;
    const base = y + b.fs * 0.95;
    const valW = textWidth(r.text, b.fs, 700);
    const labelW = b.w - valW - b.fs;
    const label = ellipsize(r.label, labelW * (r.sub ? 0.6 : 1), b.fs, 700);
    const lw = textWidth(label, b.fs, 700);
    out += `<text x="${b.x}" y="${f1(base)}" font-size="${b.fs}" font-weight="700" fill="${b.ink}">${esc(label)}`;
    if (r.sub) {
      const sub = ellipsize(r.sub, labelW - lw - b.fs * 0.5, b.fs, 400);
      if (sub) out += `<tspan font-weight="400" dx="${f1(b.fs * 0.5)}">${esc(sub)}</tspan>`;
    }
    out += `</text><text x="${b.x + b.w}" y="${f1(base)}" font-size="${b.fs}" font-weight="700" text-anchor="end" fill="${b.ink}">${esc(r.text)}</text>`;
    const barY = base + b.fs * 0.38;
    const barH = Math.max(3, Math.min(8, rh - b.fs * 1.5));
    out += `<rect x="${b.x}" y="${f1(barY)}" width="${b.w}" height="${f1(barH)}" fill="${b.ink}" fill-opacity="0.2"/>`;
    out += `<rect x="${b.x}" y="${f1(barY)}" width="${f1(Math.max(2, (Math.min(r.value, top) / top) * b.w))}" height="${f1(barH)}" fill="${b.ink}"${i === 0 ? '' : ' fill-opacity="0.6"'}/>`;
  });
  return out;
}

/**
 * The small chart for each card, drawn from real data inside a box.
 * @param {Card} c
 * @param {Box} b
 */
export function chart(c, b) {
  const d = c.data;
  if (c.empty) return '';
  switch (c.id) {
    case 'tickets':
      return bars(b, d.months, INITIALS, d.busiestMonth, `${d.months[d.busiestMonth]} in ${MONTHS[d.busiestMonth]}`);
    case 'word':
      return rows(b, d.words.slice(1, 5).map((/** @type {{word: string, count: number}} */ x) => ({ label: x.word, value: x.count, text: x.count.toLocaleString('en-US') })), d.words[0]?.count);
    case 'day': {
      const vals = d.avgByDay.slice(0, d.avgByDay[5] || d.avgByDay[6] ? 7 : 5);
      const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      return bars(b, vals, names.slice(0, vals.length), d.busiest, `${f1(vals[d.busiest])} h a day`);
    }
    case 'meetings': {
      const filled = Math.round(d.pct * 100);
      const cols = 25;
      const gap = Math.max(3, b.w / cols * 0.16);
      const cell = (b.w - gap * (cols - 1)) / cols;
      const legendH = b.fs * 1.6;
      const gridH = cell * 4 + gap * 3;
      const y0 = b.y + Math.max(0, b.h - legendH - gridH);
      let out = '';
      for (let i = 0; i < 100; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        out += `<rect x="${f1(b.x + col * (cell + gap))}" y="${f1(y0 + row * (cell + gap))}" width="${f1(cell)}" height="${f1(cell)}" fill="${b.ink}"${i < filled ? '' : ' fill-opacity="0.22"'}/>`;
      }
      const ly = y0 + gridH + b.fs * 1.35;
      const meet = `Meetings, ${filled}`;
      out += `<text x="${b.x}" y="${f1(ly)}" font-size="${b.fs}" font-weight="700" fill="${b.ink}">${esc(meet)}</text>`;
      out += `<text x="${b.x + b.w}" y="${f1(ly)}" font-size="${b.fs}" text-anchor="end" fill="${b.ink}">Everything else, ${100 - filled}</text>`;
      return out;
    }
    case 'focus': {
      const weeks = /** @type {number[]} */ (d.weeks);
      const labels = weeks.map((_, i) => {
        const m = Math.floor((i * 7) / 30.44);
        const prev = Math.floor(((i - 1) * 7) / 30.44);
        return i === 0 || m !== prev ? (INITIALS[m] ?? '') : '';
      });
      const hi = weeks.indexOf(Math.max(...weeks));
      return bars(b, weeks, labels, hi, `${f1(weeks[hi])} h, best week`);
    }
    case 'longest': {
      const axisY = b.y + b.h - b.fs * 1.6;
      const barH = Math.min(44, b.h * 0.26);
      const barY = axisY - barH - b.fs * 0.6;
      const xOf = (/** @type {number} */ day) => b.x + (Math.max(0, Math.min(364, day)) / 364) * b.w;
      const x1 = xOf(d.startDay);
      const x2 = Math.max(x1 + 4, xOf(d.endDay));
      let out = `<rect x="${f1(b.x)}" y="${f1(barY)}" width="${b.w}" height="${f1(barH)}" fill="${b.ink}" fill-opacity="0.16"/>`;
      out += `<rect x="${f1(x1)}" y="${f1(barY)}" width="${f1(x2 - x1)}" height="${f1(barH)}" fill="${b.ink}"/>`;
      for (let m = 0; m < 12; m++) {
        const x = b.x + (m / 12) * b.w;
        out += `<line x1="${f1(x)}" y1="${f1(axisY - b.fs * 0.35)}" x2="${f1(x)}" y2="${f1(axisY)}" stroke="${b.ink}" stroke-width="1.5"/>`;
        out += `<text x="${f1(x + b.w / 24)}" y="${f1(axisY + b.fs * 1.15)}" font-size="${b.fs}" text-anchor="middle" fill="${b.ink}">${INITIALS[m]}</text>`;
      }
      out += `<line x1="${b.x}" y1="${f1(axisY)}" x2="${b.x + b.w}" y2="${f1(axisY)}" stroke="${b.ink}" stroke-width="1.5"/>`;
      const keyW = trackedWidth(d.key, b.fs * 1.1, 700, 0) * 1.1;
      const tag = `${d.key}`;
      const note = d.open ? 'still open' : d.before ? 'opened last year' : '';
      const tx = Math.min(x1, b.x + b.w - keyW);
      out += `<text x="${f1(tx)}" y="${f1(barY - b.fs * 0.6)}" font-size="${f1(b.fs * 1.1)}" font-weight="700" font-family="${esc(MONO)}" fill="${b.ink}">${esc(tag)}</text>`;
      if (note) out += `<text x="${f1(x2)}" y="${f1(barY - b.fs * 0.6)}" font-size="${b.fs}" text-anchor="end" fill="${b.ink}">${esc(note)}</text>`;
      return out;
    }
    case 'people':
      return rows(b, d.top.map((/** @type {import('../wrap.js').Collaborator} */ p) => ({
        label: p.label, sub: p.label.startsWith(p.role) ? '' : p.role, value: p.score,
        text: p.meetings ? `${p.meetings.toLocaleString('en-US')} meetings` : `${p.tickets + p.messages} handoffs`,
      })), undefined);
    case 'archetype':
      return rows(b, d.ranked.filter((/** @type {{score: number|null}} */ r) => r.score !== null).slice(0, 4).map((/** @type {{name: string, score: number}} */ r) => ({ label: r.name, value: Math.min(1, r.score), text: `${Math.round(Math.min(1, r.score) * 100)}%` })), 1);
    default:
      return '';
  }
}

/**
 * The top line: "PM Wrapped 2026" and the name (or "Your year in product").
 * @param {Wrapped} w
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} size
 * @param {string} ink
 */
function topLine(w, x, y, width, size, ink) {
  const left = `PM Wrapped ${w.year}`;
  const lw = textWidth(left, size, 800);
  const right = ellipsize(w.me.name || 'Your year in product', width - lw - size * 2, size, 400);
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="800" fill="${ink}">${esc(left)}</text>
<text x="${x + width}" y="${y}" font-size="${size}" text-anchor="end" fill="${ink}">${esc(right)}</text>`;
}

/**
 * The secondary line under a numeral ("tickets", "of working hours").
 * @param {Card} c
 */
function unitText(c) {
  if (c.empty || c.kind === 'word') return '';
  return c.unit;
}

/**
 * One story card, 1080x1350.
 * @param {Wrapped} w
 * @param {Card} c
 * @param {SvgOptions} [o]
 */
export function renderStory(w, c, o = {}) {
  const { w: W, h: H } = SIZES.story;
  const M = 80;
  const CW = W - M * 2;
  const t = DUOTONES[c.id];
  const ink = t.ink;
  const label = `${c.label}: ${heroText(c)}${unitText(c) ? ` ${unitText(c)}` : ''}. ${c.caption}`;
  const lab = ellipsize(c.label, CW, 52, 800);
  const h = hero(c, M, 500, CW, 500, ink);
  const unit = unitText(c);
  const unitSvg = unit ? `<text x="${M}" y="${f1(h.bottom + 88)}" font-size="48" font-weight="700" fill="${ink}">${esc(ellipsize(unit, CW, 48, 700))}</text>` : '';
  const capTop = Math.max(h.bottom + (unit ? 136 : 80), 830);
  const cap = caption(c.caption, M, capTop, CW, 46, 32, 3, ink);
  const box = { x: M, y: 1016, w: CW, h: 196, fs: 24, ink };
  return `${open(W, H, label, o)}
<rect width="${W}" height="${H}" fill="${t.field}"/>
${progress(c.n, M, 56, CW, 8, ink)}
${topLine(w, M, 124, CW, 28, ink)}
<text x="${M}" y="236" font-size="52" font-weight="800" letter-spacing="-0.015em" fill="${ink}">${esc(lab)}</text>
${h.svg}
${unitSvg}
${cap.svg}
${chart(c, box)}
${lockup(M, H - 64, CW, 24, ink)}
</svg>
`;
}

/**
 * One wide card, 1200x630: numeral left, caption and chart right.
 * @param {Wrapped} w
 * @param {Card} c
 * @param {SvgOptions} [o]
 */
export function renderWide(w, c, o = {}) {
  const { w: W, h: H } = SIZES.wide;
  const M = 64;
  const t = DUOTONES[c.id];
  const ink = t.ink;
  const leftW = 540;
  const rx = M + leftW + 48;
  const rw = W - M - rx;
  const label = `${c.label}: ${heroText(c)}${unitText(c) ? ` ${unitText(c)}` : ''}. ${c.caption}`;
  const lab = ellipsize(c.label, leftW, 40, 800);
  const h = hero(c, M, 322, leftW, 260, ink);
  const unit = unitText(c);
  const unitSvg = unit ? `<text x="${M}" y="${f1(h.bottom + 52)}" font-size="34" font-weight="700" fill="${ink}">${esc(ellipsize(unit, leftW, 34, 700))}</text>` : '';
  const cap = caption(c.caption, rx, 128, rw, 38, 24, 4, ink);
  const box = { x: rx, y: 330, w: rw, h: 184, fs: 20, ink };
  return `${open(W, H, label, o)}
<rect width="${W}" height="${H}" fill="${t.field}"/>
${progress(c.n, M, 40, W - M * 2, 6, ink)}
<text x="${M}" y="96" font-size="22" font-weight="800" fill="${ink}">${esc(`PM Wrapped ${w.year}`)}</text>
<text x="${M}" y="146" font-size="40" font-weight="800" letter-spacing="-0.015em" fill="${ink}">${esc(lab)}</text>
${h.svg}
${unitSvg}
${cap.svg}
${chart(c, box)}
${lockup(M, H - 40, W - M * 2, 20, ink)}
</svg>
`;
}

/**
 * Render a card in a format.
 * @param {Wrapped} w
 * @param {Card} c
 * @param {'story'|'wide'} format
 * @param {SvgOptions} [o]
 */
export function renderCard(w, c, format = 'story', o = {}) {
  return format === 'wide' ? renderWide(w, c, o) : renderStory(w, c, o);
}

/**
 * A miniature of one card for the summary deck.
 * @param {Card} c
 * @param {number} x
 * @param {number} y
 * @param {number} cw
 * @param {number} ch
 */
function mini(c, x, y, cw, ch) {
  const t = DUOTONES[c.id];
  const pad = 12;
  const iw = cw - pad * 2;
  const lab = ellipsize(c.short, iw, 15, 700);
  let text = heroText(c);
  if (c.id === 'archetype') text = text.replace(/^The\s+/, '');
  const size = fitLine(text, iw, c.kind === 'word' ? 40 : 68, 900, c.kind === 'word' ? WORD_TRACK : TRACK);
  const unit = c.empty || c.kind === 'word' ? '' : ellipsize(c.id === 'meetings' ? 'in meetings' : c.unit, iw, 15, 400);
  return `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" fill="${t.field}"/>
<text x="${x + pad}" y="${y + pad + 13}" font-size="15" font-weight="700" fill="${t.ink}">${esc(lab)}</text>
<text x="${f1(x + pad - size * 0.03)}" y="${f1(y + ch - pad - (unit ? 22 : 4))}" font-size="${size}" font-weight="900" letter-spacing="${TRACK}em" fill="${t.ink}">${esc(text)}</text>
${unit ? `<text x="${x + pad}" y="${y + ch - pad}" font-size="15" fill="${t.ink}">${esc(unit)}</text>` : ''}`;
}

/**
 * The 1200x630 summary card: the finding on a violet field, the deck of eight on paper.
 * @param {Wrapped} w
 * @param {SvgOptions} [o]
 */
export function renderDeck(w, o = {}) {
  const W = 1200;
  const H = 630;
  const M = 64;
  const split = 560;
  const band = 84;
  const lw = split - M * 2 + 8;
  const ink = '#F2EDFF';
  const head = caption(w.headline, M, 118, lw, 54, 34, 4, ink);
  const sub = caption(`${w.archetype.name}. Word of the year: ${w.cards[1].empty ? 'none' : w.cards[1].hero}.`, M, head.bottom + 34, lw, 24, 18, 2, ink);
  const cw = 138;
  const ch = 172;
  const gap = 14;
  const gx = split + (W - split - (cw * 4 + gap * 3)) / 2;
  const gy = (H - band - (ch * 2 + gap)) / 2;
  const minis = w.cards.map((c, i) => mini(c, gx + (i % 4) * (cw + gap), gy + Math.floor(i / 4) * (ch + gap), cw, ch)).join('\n');
  const label = `PM Wrapped ${w.year}. ${w.headline}. ${w.summary}`;
  return `${open(W, H, label, o)}
<rect width="${W}" height="${H}" fill="${PAPER}"/>
<rect width="${split}" height="${H - band}" fill="${VIOLET}"/>
<text x="${M}" y="84" font-size="26" font-weight="800" fill="${ink}">${esc(`PM Wrapped ${w.year}`)}</text>
${head.svg}
${sub.svg}
${minis}
<line x1="0" y1="${H - band}" x2="${W}" y2="${H - band}" stroke="${INK}" stroke-opacity="0.12"/>
${lockup(M, H - 34, W - M * 2, 20, INK)}
</svg>
`;
}
