// The index of the front page (index.html): every tool and every statistic, written into the page itself so that
// it is there at once, without a script and before any data. And the subjects and the numbers of the page about
// the site (about.html).
//
//     node scripts/front_index.mjs            write them from PAGES, GROUPS and STATISTICS of js/stats/index.js
//     node scripts/front_index.mjs --check    only say whether the pages are up to date (exit 1 when one is not)
//
// Run it after adding, renaming or regrouping a statistic or a tool; a test holds the pages against this script.
// In a page the script owns what stands between <!-- generated:NAME --> and <!-- /generated:NAME -->, and the
// number inside every <span data-count="NAME">.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS, STATISTICS, PAGES, groupId } from '../js/stats/index.js';

/** The pages this script writes into, each with the parts it has. */
export const WRITTEN = [['index.html', ['tools', 'statistics']], ['about.html', ['subjects']]];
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
  const subjects = ['<ul class="jump">',
    ...GROUPS.map((group) => `  <li><a href="stats.html#${groupId(group)}">${esc(group)}</a> `
      + `<span class="group-count">${STATISTICS.filter((statistic) => statistic.group === group).length}</span></li>`),
    '</ul>'];
  return { tools, statistics, subjects };
}

/** The numbers of the page: { name: number }. */
export const counts = () => ({ tools: PAGES.length, statistics: STATISTICS.length, groups: GROUPS.length });

/**
 * The text of a page with its parts and the numbers written in: `names` are the parts it has (those of index.html
 * unless said otherwise). A part the page does not have is an error.
 */
export function withIndex(html, names = WRITTEN[0][1]) {
  let text = html;
  const all = parts();
  for (const name of names) {
    const lines = all[name];
    const pattern = new RegExp(`^([ \\t]*)<!-- generated:${name} -->\\n[\\s\\S]*?^[ \\t]*<!-- /generated:${name} -->$`, 'm');
    if (!pattern.test(text)) throw new Error(`the page has no part "generated:${name}"`);
    text = text.replace(pattern, (whole, indent) => [`${indent}<!-- generated:${name} -->`, ...lines.map((line) => indent + line), `${indent}<!-- /generated:${name} -->`].join('\n'));
  }
  for (const [name, value] of Object.entries(counts())) {
    text = text.replace(new RegExp(`(<span data-count="${name}">)[^<]*(</span>)`, 'g'), (whole, open, close) => `${open}${value}${close}`);
  }
  return text;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [name, names] of WRITTEN) {
    const path = fileURLToPath(new URL(`../${name}`, import.meta.url));
    const before = readFileSync(path, 'utf8');
    const after = withIndex(before, names);
    if (after === before) console.log(`${name} is up to date.`);
    else if (check) console.log(`${name} is out of date: run "node scripts/front_index.mjs".`);
    else {
      writeFileSync(path, after);
      console.log(`${name}: written for ${PAGES.length} tools and ${STATISTICS.length} statistics.`);
    }
    if (after !== before) stale++;
  }
  if (check && stale) process.exit(1);
}
