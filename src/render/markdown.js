// Markdown summary: the finding, the eight cards as a table and the archetype rules.
import { escMd } from './escape.js';

/**
 * @param {import('../wrap.js').Wrapped} w
 */
export function renderMarkdown(w) {
  const out = [`# PM Wrapped ${w.year}: ${escMd(w.headline)}`, '', escMd(w.summary), '', '| # | Card | Value | Detail |', '| ---: | --- | --- | --- |'];
  for (const c of w.cards) {
    const v = c.empty ? 'no data' : `**${escMd(c.hero)}**${c.kind === 'number' ? ` ${escMd(c.unit)}` : ''}`;
    out.push(`| ${c.n} | ${escMd(c.label)} | ${v} | ${escMd(c.caption)} |`);
  }
  out.push('', '## Archetype rules', '', '| Archetype | Your year | Score |', '| --- | --- | ---: |');
  for (const a of w.archetype.ranked) out.push(`| ${escMd(a.name)} | ${a.score === null ? 'no data' : escMd(a.evidence)} | ${a.score === null ? '' : `${Math.round(a.score * 100)}%`} |`);
  if (w.collaborators.length) {
    out.push('', '## Collaborators', '', '| Person | Role | Meetings | Tickets | Slack |', '| --- | --- | ---: | ---: | ---: |');
    for (const p of w.collaborators.slice(0, 8)) out.push(`| ${escMd(p.name)} | ${escMd(p.role)} | ${p.meetings} | ${p.tickets} | ${p.messages} |`);
  }
  out.push('', `Generated locally by [pm-wrapped](https://github.com/yashkkapilesh/pm-wrapped) ${w.version}. Sources: ${w.sources.map((s) => `${escMd(s.name)} (${s.count})`).join(', ')}.`);
  return out.join('\n');
}
