// The index of the front page (index.html): every tool and every statistic, written into the page itself so that
// it is there at once, without a script and before any data.
//
//     node scripts/front_index.mjs            write it from PAGES, GROUPS and STATISTICS of js/stats/index.js
//     node scripts/front_index.mjs --check    only say whether index.html is up to date (exit 1 when it is not)
//
// Run it after adding, renaming or regrouping a statistic or a tool; a test holds the page against this script.
// In index.html the script owns what stands between <!-- generated:NAME --> and <!-- /generated:NAME -->, and
// the number inside every <span data-count="NAME">.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS, STATISTICS, PAGES, groupId } from '../js/stats/index.js';

const PAGE = fileURLToPath(new URL('../index.html', import.meta.url));
const esc = (text) => String(text).replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);

/** The parts of the page this script writes: { name of the part: its lines }. */
export function parts() {
  const tools = ['<ul class="stat-list tool-list">',
    ...PAGES.map((page) => `  <li><a href="${esc(page.page)}">${esc(page.title)}</a> <span class="quiet">${esc(page.about)}</span></li>`),
    '</ul>'];
  const statistics = ['<div class="index-cols">'];
  for (const group of GROUPS) {
    const listed = STATISTICS.filter((statistic) => statistic.group === group);
    statistics.push(`  <section class="index-group" aria-labelledby="index-${groupId(group)}">`,
      `    <h3 class="group-head" id="index-${groupId(group)}"><a href="stats.html#${groupId(group)}">${esc(group)}</a> <span class="group-count">${listed.length}</span></h3>`,
      '    <ul class="index-list">',
      ...listed.map((statistic) => `      <li><a href="stats.html?id=${encodeURIComponent(statistic.id)}">${esc(statistic.title)}</a></li>`),
      '    </ul>',
      '  </section>');
  }
  statistics.push('</div>');
  return { tools, statistics };
}

/** The numbers of the page: { name: number }. */
export const counts = () => ({ tools: PAGES.length, statistics: STATISTICS.length, groups: GROUPS.length });

/** The text of index.html with the parts and the numbers written in. A part the page does not have is an error. */
export function withIndex(html) {
  let text = html;
  for (const [name, lines] of Object.entries(parts())) {
    const pattern = new RegExp(`^([ \\t]*)<!-- generated:${name} -->\\n[\\s\\S]*?^[ \\t]*<!-- /generated:${name} -->$`, 'm');
    if (!pattern.test(text)) throw new Error(`index.html has no part "generated:${name}"`);
    text = text.replace(pattern, (whole, indent) => [`${indent}<!-- generated:${name} -->`, ...lines.map((line) => indent + line), `${indent}<!-- /generated:${name} -->`].join('\n'));
  }
  for (const [name, value] of Object.entries(counts())) {
    text = text.replace(new RegExp(`(<span data-count="${name}">)[^<]*(</span>)`, 'g'), (whole, open, close) => `${open}${value}${close}`);
  }
  return text;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const before = readFileSync(PAGE, 'utf8');
  const after = withIndex(before);
  if (process.argv.includes('--check')) {
    console.log(after === before ? 'index.html is up to date.' : 'index.html is out of date: run "node scripts/front_index.mjs".');
    process.exit(after === before ? 0 : 1);
  }
  if (after !== before) writeFileSync(PAGE, after);
  console.log(after === before ? 'index.html was up to date already.' : `index.html: wrote ${PAGES.length} tools and ${STATISTICS.length} statistics.`);
}
