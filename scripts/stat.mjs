// Cubing Time Machine – a statistic on the command line, worked out from the data on disk exactly as the page
// (stats.html) works it out in the browser.
//
//   node scripts/stat.mjs --list                              the statistics there are
//   node scripts/stat.mjs most-competitions                   one of them, on the newest day
//   node scripts/stat.mjs medal-collection region=US date=2015-06-30 event=333 limit=250
//   node scripts/stat.mjs --all                               every statistic once, as a check: one line each
// Further: --data <folder> (default: data), --rows <how many rows to print> (default: 25), and
// --family <name> to read the statistics of js/stats/<name>.js alone (while the others are being written).

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Hub } from '../js/stats/data.js';
import { optionsOf, runStatistic, cellText } from '../js/stats/run.js';
import { isoToDay, dayToISO } from '../js/core/dates.js';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(name);
  return at < 0 ? fallback : args.splice(at, 2)[1];
};
const folder = flag('--data', 'data');
const shown = Number(flag('--rows', 25));
const family = flag('--family', '');
const STATISTICS = family ? (await import(`../js/stats/${family}.js`)).default : (await import('../js/stats/index.js')).STATISTICS;
const findStatistic = (id) => STATISTICS.find((statistic) => statistic.id === id) || null;

export async function openHub(data) {
  const json = async (name) => JSON.parse(await readFile(path.join(data, name), 'utf8'));
  const [meta, index, competitions] = await Promise.all([json('meta.json'), json('stats/index.json'), json('competitions/index.json')]);
  const fetchBytes = async (name) => {
    const file = await readFile(path.join(data, 'stats', `${name}.bin`));
    return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  };
  return new Hub({ meta, index, competitions, fetchBytes });
}

function given(pairs) {
  const options = new Map(pairs.map((pair) => pair.split('=')));
  if (options.has('date')) options.set('day', String(isoToDay(options.get('date'))));
  return options;
}

async function show(hub, statistic, pairs) {
  const o = optionsOf(statistic, given(pairs), hub);
  let clock = performance.now();
  await runStatistic(hub, statistic, o);                  // the first run fetches the files
  const loaded = performance.now() - clock;
  clock = performance.now();
  const { d, rows, tied, columns } = await runStatistic(hub, statistic, o);
  const took = performance.now() - clock;
  const { day, limit, ...choices } = o;
  console.log(`${statistic.title} – ${dayToISO(day)} ${JSON.stringify(choices)}: ${rows.length} rows${tied ? ` (${tied} more share the last place)` : ''},`
    + ` files ${Math.round(loaded - took)} ms, worked out in ${Math.round(took)} ms`);
  const lines = [['#', ...columns.map((column) => column.label)],
    ...rows.slice(0, shown).map((row) => [String(row.rank ?? ''), ...columns.map((column) => cellText(d, column, row, o))])];
  const widths = lines[0].map((_cell, at) => Math.min(60, Math.max(...lines.map((line) => line[at].length))));
  for (const line of lines) console.log(`  ${line.map((cell, at) => cell.slice(0, 60).padEnd(widths[at])).join('  ')}`.trimEnd());
}

if (args.includes('--list')) {
  for (const statistic of STATISTICS) console.log(`${statistic.id.padEnd(40)} ${statistic.group.padEnd(28)} ${statistic.title}`);
} else if (args.includes('--all')) {
  const hub = await openHub(folder);
  let failed = 0;
  for (const statistic of STATISTICS) {
    const clock = performance.now();
    try {
      const { rows } = await runStatistic(hub, statistic, optionsOf(statistic, new Map(), hub));
      console.log(`${statistic.id.padEnd(40)} ${String(rows.length).padStart(5)} rows  ${String(Math.round(performance.now() - clock)).padStart(6)} ms`);
    } catch (error) {
      failed++;
      console.log(`${statistic.id.padEnd(40)} FAILED: ${error.stack}`);
    }
  }
  if (failed) process.exit(1);
} else if (args.length) {
  const statistic = findStatistic(args[0]);
  if (!statistic) {
    console.error(`There is no statistic "${args[0]}" (node scripts/stat.mjs --list names them)`);
    process.exit(2);
  }
  await show(await openHub(folder), statistic, args.slice(1));
} else {
  console.log('node scripts/stat.mjs --list | --all | <id> [region=… event=… kind=… date=YYYY-MM-DD limit=…] [--data folder] [--rows n]');
}
