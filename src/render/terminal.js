// Terminal output: one bold finding, then the eight cards as aligned rows. Fits 80 columns,
// respects NO_COLOR (the caller decides), strips control characters from data.

/**
 * @typedef {import('../wrap.js').Wrapped} Wrapped
 */

/** Remove control characters so data cannot inject escape sequences. */
// eslint-disable-next-line no-control-regex
const clean = (/** @type {string} */ s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');

/**
 * Wrap text to a width with an indent.
 * @param {string} text
 * @param {number} width
 * @param {string} indent
 */
export function wrapText(text, width, indent) {
  const out = [];
  let line = '';
  for (const word of clean(text).split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      out.push(indent + line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(indent + line);
  return out.join('\n');
}

/**
 * Render for a terminal.
 * @param {Wrapped} w
 * @param {{color?: boolean}} [o]
 */
export function renderTerminal(w, o = {}) {
  const c = o.color;
  const bold = (/** @type {string} */ s) => (c ? `\x1b[1m${s}\x1b[22m` : s);
  const dim = (/** @type {string} */ s) => (c ? `\x1b[2m${s}\x1b[22m` : s);
  const violet = (/** @type {string} */ s) => (c ? `\x1b[1;38;2;140;110;255m${s}\x1b[0m` : s);
  const yellow = (/** @type {string} */ s) => (c ? `\x1b[33m${s}\x1b[39m` : s);
  const lines = [];
  lines.push(dim(`pm-wrapped ${w.version}  ${w.year}${w.me.name ? `  ${clean(w.me.name)}` : ''}  times in ${w.zone}`));
  lines.push('');
  lines.push(wrapText(w.headline, 78, '').split('\n').map(bold).join('\n'));
  lines.push(wrapText(w.summary, 78, ''));
  lines.push('');
  for (const card of w.cards) {
    const n = `${card.n}`;
    const label = card.label.padEnd(24).slice(0, 24);
    const hero = clean(card.empty ? 'no data' : card.hero).slice(0, 18).padEnd(18);
    const unit = card.empty || card.kind === 'word' ? '' : card.unit;
    lines.push(`${dim(n)}  ${label}${card.empty ? dim(hero) : violet(hero)} ${dim(clean(unit))}`.trimEnd());
    lines.push(wrapText(card.caption, 74, '   ').split('\n').map(dim).join('\n'));
  }
  if (w.warnings.length) {
    lines.push('');
    for (const x of w.warnings.slice(0, 5)) lines.push(yellow(wrapText(`warning: ${x}`, 78, '').trimStart()));
  }
  lines.push('');
  lines.push(dim(wrapText(`Sources: ${w.sources.map((s) => `${clean(s.name)} (${s.count})`).join(', ')}`, 78, '')));
  return lines.join('\n');
}

/**
 * One-line summary for --quiet.
 * @param {Wrapped} w
 */
export function renderQuiet(w) {
  return clean(`${w.year}: ${w.headline}. ${w.archetype.name}.`);
}
