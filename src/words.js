// Most-used word: tokenise ticket text and messages, drop stopwords, fold simple plurals.
// Browser-safe and deterministic (ties break alphabetically).

/** Common English words and tracker filler that would otherwise always win. */
export const STOPWORDS = new Set(`
a about above after again against all also am an and any are aren't as at be because been before being below
between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few
for from further get gets getting got had hadn't has hasn't have haven't having he her here hers herself him himself
his how i i'd i'll i'm i've if in into is isn't it it's its itself just let's like me more most much must my myself
need needs no nor not now of off on once one only or other ought our ours ourselves out over own per please same
she should shouldn't so some such than thank thanks that that's the their theirs them themselves then there there's
these they they're this those through to too under until up us very via was wasn't we we'll we're we've were weren't
what what's when where which while who whom why will with won't would wouldn't yes yet you you'd you'll you're you've
your yours yourself yourselves etc ok okay hey hi hello yeah sure also still really maybe might lot lots today
tomorrow yesterday week weeks day days time thing things way new make makes made making use used using add added adding
update updated updates updating fix fixed fixes fixing issue issues ticket tickets task tasks story stories bug bugs
todo done see seen look looks looking want wants go going goes come comes take takes know think sounds good great
able ensure currently able each every two three first last next back right left work working works can't let
`.trim().split(/\s+/));

/**
 * Words of one text, lowercased, without links, mentions, ticket keys, code and numbers.
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  const s = String(text ?? '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<[^>]{0,200}>/g, ' ')
    .replace(/`[^`]{0,400}`/g, ' ')
    .replace(/\b[a-z]{2,10}-\d+\b/g, ' ')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ' ');
  const out = [];
  for (const m of s.matchAll(/[a-z][a-z'’-]*[a-z]/g)) {
    const w = m[0].replace(/’/g, "'").replace(/'s$/, '');
    if (w.length < 3 || w.length > 24 || STOPWORDS.has(w)) continue;
    out.push(w);
  }
  return out;
}

/**
 * Count words across texts and return the top entries.
 * @param {string[]} texts
 * @param {{exclude?: Set<string>, top?: number}} [o]
 * @returns {{word: string, count: number}[]}
 */
export function topWords(texts, o = {}) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const t of texts) for (const w of tokenize(t)) if (!o.exclude?.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  // Fold plurals into the singular when both appear ("exports" into "export").
  for (const [w, n] of [...counts]) {
    if (!w.endsWith('s') || w.endsWith('ss')) continue;
    const single = w.slice(0, -1);
    if (counts.has(single)) {
      counts.set(single, /** @type {number} */ (counts.get(single)) + n);
      counts.delete(w);
    }
  }
  return [...counts]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, o.top ?? 5);
}
