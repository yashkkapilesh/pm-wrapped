// README badge: a shields.io static badge URL and endpoint JSON.

/** @param {string} s */
const part = (s) => encodeURIComponent(String(s).replace(/-/g, '--').replace(/_/g, '__'));

/**
 * @param {import('../wrap.js').Wrapped} w
 */
export function badgeUrl(w) {
  return `https://img.shields.io/badge/${part(`PM Wrapped ${w.year}`)}-${part(w.archetype.name)}-5B2EFF`;
}

/**
 * @param {import('../wrap.js').Wrapped} w
 */
export function badgeMarkdown(w) {
  return `[![PM Wrapped ${w.year}: ${w.archetype.name}](${badgeUrl(w)})](https://github.com/yashkkapilesh/pm-wrapped)`;
}

/**
 * shields.io endpoint JSON.
 * @param {import('../wrap.js').Wrapped} w
 */
export function badgeEndpoint(w) {
  return { schemaVersion: 1, label: `PM Wrapped ${w.year}`, message: w.archetype.name, color: '5B2EFF' };
}
