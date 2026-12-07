// End-to-end check of the website's ranking and statistics code.
//
//   python scripts/build_data.py --selftest 150 --fixtures fixtures.json
//   node tests/check_engine.mjs fixtures.json [data directory]
//
// The fixtures file holds rankings and record holders that were computed by
// brute force from the complete WCA export, for random events, regions and
// dates. This script rebuilds the same answers the way the site does
// (js/engine.js and js/stats.js on the pruned files in data/) and compares
// them. It also opens every data file once to make sure it is well-formed and
// agrees with the index in data/meta.json.
//
// A reference ranking row is
//   [rank, WCA id, value, competition id, country id, record marker, solves]
// (marker '' when the result carries none; solves only for the rows of an
// average ranking, null otherwise) and all seven fields are compared: the
// marker and the solves tell whether the site shows the right ROUND of a
// competition. A fixtures file without any reference ranking is an error.

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_SCHEMA, prepareFile, rankingAt, buildTimeline, timelineIndexAt } from '../js/engine.js';
import {
  recordProgression, reignsOf, daysAtNumberOne, daysInTopN, countryBreakdown, regionKeysOfCountry, recordsAt,
} from '../js/stats.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixturesPath = process.argv[2];
const dataDir = resolve(process.argv[3] || join(here, '..', 'data'));
if (!fixturesPath) {
  console.error('usage: node tests/check_engine.mjs <fixtures.json> [data directory]');
  process.exit(2);
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const fixtures = readJson(fixturesPath);
const meta = readJson(join(dataDir, 'meta.json'));
const topN = fixtures.topN;
const eventsById = new Map(meta.events.map((event) => [event.id, event]));
const cache = new Map();
const load = (event, name) => {
  const id = `${event}/${name}`;
  if (!cache.has(id)) cache.set(id, prepareFile(readJson(join(dataDir, event, `${name}.json`))));
  return cache.get(id);
};

let failures = 0;
const fail = (message, details = []) => {
  failures++;
  console.error(`MISMATCH ${message}`);
  for (const line of details) console.error(`  ${line}`);
};
const sameSet = (a, b) => a.size === b.size && Array.from(a).every((value) => b.has(value));
const SEP = '\u0001';
const ROW_FIELDS = 7;

// "0 of 0 reproduced" would look like a success although nothing was checked.
const rankingSamples = Array.isArray(fixtures.rankings) ? fixtures.rankings : [];
if (rankingSamples.length === 0) {
  fail('the fixtures file contains no reference rankings (build it with: build_data.py --selftest N --fixtures FILE)');
}

// ───────────── the index and every file it lists ─────────────

if (meta.schema !== SUPPORTED_SCHEMA) fail(`meta.json has schema ${meta.schema}, the site expects ${SUPPORTED_SCHEMA}`);
if (meta.topN !== topN) fail(`meta.json says top ${meta.topN}, the fixtures were made for top ${topN}`);
let filesChecked = 0;
for (const event of meta.events) {
  const names = Object.keys(event.regions || {});
  if (!names.includes('world')) fail(`${event.id}: the index lists no world ranking`);
  for (const name of names) {
    let file;
    try {
      file = load(event.id, name);
    } catch (error) {
      fail(`${event.id}/${name}.json cannot be used: ${error.message}`);
      continue;
    }
    filesChecked++;
    const [singles, averages] = event.regions[name];
    const got = [file.single ? file.single.n : 0, file.average ? file.average.n : 0];
    if (file.id !== event.id || file.region !== name) fail(`${event.id}/${name}.json says it is ${file.id}/${file.region}`);
    if (got[0] !== singles || got[1] !== averages) fail(`${event.id}/${name}.json has ${got} rows, the index says ${[singles, averages]}`);
    for (const kind of ['single', 'average']) {
      const table = file[kind];
      if (!table) continue;
      for (let i = 0; i < table.n; i++) {
        if (!(table.v[i] > 0) || !file.persons[table.p[i]] || file.countries[table.k[i]] === undefined
          || file.markers[table.m[i]] === undefined || (table.a && !Array.isArray(table.a[i]))) {
          fail(`${event.id}/${name}.json: row ${i} of ${kind} is broken`);
          break;
        }
      }
    }
    cache.delete(`${event.id}/${name}`);        // keep memory flat; the samples below reload what they need
  }
  if (event.records) {
    try {
      const file = load(event.id, 'records');
      filesChecked++;
      if (file.region !== 'records') fail(`${event.id}/records.json says it is ${file.region}`);
      cache.delete(`${event.id}/records`);
    } catch (error) {
      fail(`${event.id}/records.json cannot be used: ${error.message}`);
    }
  }
}
if (existsSync(join(dataDir, 'manifest.json'))) {
  const listed = readJson(join(dataDir, 'manifest.json')).files.length;
  if (listed !== filesChecked + 2) fail(`manifest.json lists ${listed} files, the index accounts for ${filesChecked + 2}`);
}

// ───────────── rankings ─────────────

const regionsOfCountryCache = new Map();
const regionsOf = (file) => {
  if (!regionsOfCountryCache.has(file)) regionsOfCountryCache.set(file, file.countries.map((id) => regionKeysOfCountry(meta, id)));
  return regionsOfCountryCache.get(file);
};

for (const sample of rankingSamples) {
  const label = `${sample.event} ${sample.type} ${sample.region} on ${sample.date}`;
  if (!Array.isArray(sample.rows) || sample.rows.some((row) => !Array.isArray(row) || row.length !== ROW_FIELDS)) {
    fail(`${label}: every reference row needs ${ROW_FIELDS} fields (rank, WCA id, value, competition, country, marker, solves); `
      + 'rebuild the fixtures with the current scripts/build_data.py');
    continue;
  }
  const event = load(sample.event, sample.region);
  const table = event[sample.type];
  const ranking = rankingAt(table, event.persons.length, sample.day, topN);
  // Rows are compared as JSON text, so a list of solves and null (no list) can never look alike.
  const mine = ranking.map(({ rank, row }) => JSON.stringify([
    rank,
    event.persons[table.p[row]][0],
    table.v[row],
    event.comps[table.c[row]][0],
    event.countries[table.k[row]],
    event.markers[table.m[row]],
    table.a ? table.a[row] : null,
  ]));
  const want = sample.rows.map((row) => JSON.stringify(row)).sort();
  const got = mine.slice().sort();
  if (want.length !== got.length || want.some((value, i) => value !== got[i])) {
    const show = (list) => list.slice(0, 3).join('  ');
    fail(`${label}: expected ${want.length} rows, got ${got.length}`, [
      `missing: ${show(want.filter((value) => !got.includes(value)))}`,
      `extra:   ${show(got.filter((value) => !want.includes(value)))}`,
    ]);
    continue;
  }

  // The list must come out ordered by rank, and ranks must follow competition ranking (1, 2, 2, 4).
  for (let i = 0; i < ranking.length; i++) {
    const value = table.v[ranking[i].row];
    const expectedRank = i > 0 && table.v[ranking[i - 1].row] === value ? ranking[i - 1].rank : i + 1;
    if (ranking[i].rank !== expectedRank) {
      fail(`${label}: place ${i + 1} carries rank ${ranking[i].rank}, expected ${expectedRank}`);
      break;
    }
  }

  // Everybody of a regional ranking must belong to that region.
  if (sample.region !== 'world') {
    const stray = ranking.find(({ row }) => !regionsOf(event)[table.k[row]].includes(sample.region));
    if (stray) fail(`${label}: ${event.persons[table.p[stray.row]][0]} does not belong to ${sample.region}`);
  }

  // The timeline must agree with the ranking about both ends of the list.
  if (table) {
    const timeline = buildTimeline(table, topN);
    const index = timelineIndexAt(timeline, sample.day);
    if (ranking.length === 0) {
      if (index !== -1) fail(`${label}: the timeline starts before the ranking does`);
    } else {
      // Ties at the last place can push the list past N, so compare against place min(N, people).
      const filled = timeline.size[index];
      const lastValue = table.v[ranking[Math.min(filled, ranking.length) - 1].row];
      if (timeline.best[index] !== table.v[ranking[0].row] || timeline.cutoff[index] !== lastValue) {
        fail(`${label}: the timeline disagrees with the ranking`);
      }
    }
  }

  // The statistics must tell the same story as the ranking.
  const leaders = new Set(ranking.filter((entry) => entry.rank === 1).map((entry) => table.p[entry.row]));
  const progression = recordProgression(table, sample.day);
  const record = progression.length ? progression[progression.length - 1].value : null;
  if (record !== (ranking.length ? table.v[ranking[0].row] : null)) fail(`${label}: the record history ends at ${record}`);
  for (let i = 1; i < progression.length; i++) {
    const step = progression[i];
    const before = progression[i - 1];
    if (step.day <= before.day || step.value > before.value || step.tie !== (step.value === before.value)) {
      fail(`${label}: the record history is out of order at step ${i}`);
      break;
    }
  }
  const running = new Set(reignsOf(table, sample.day).filter((reign) => reign.end === null).map((reign) => reign.person));
  if (!sameSet(running, leaders)) fail(`${label}: ${running.size} reign(s) are running, but ${leaders.size} people are number one`);
  const board = daysAtNumberOne(table, sample.day);
  if (!sameSet(new Set(board.filter((entry) => entry.current).map((entry) => entry.person)), leaders)) {
    fail(`${label}: the days-at-number-one list marks the wrong people as current`);
  }
  if (board.some((entry) => entry.days < 0 || entry.longest > entry.days || entry.days > sample.day - progression[0].day)) {
    fail(`${label}: impossible day counts in the days-at-number-one list`);
  }
  // Days in the top N: the people marked as being in the list are the people of the ranking, each with the
  // result the ranking shows, and no figure may be impossible.
  const tenure = daysInTopN(table, sample.day, topN);
  const listed = new Map(ranking.map((entry) => [table.p[entry.row], entry]));
  const inList = tenure.filter((entry) => entry.current);
  if (inList.length !== listed.size || inList.some((entry) => listed.get(entry.person)?.row !== entry.row)) {
    fail(`${label}: the days-in-the-top-${topN} list marks ${inList.length} people as being in it, the ranking holds ${listed.size}`);
  } else if (tenure.some((entry) => entry.days < 0 || entry.longest > entry.days || entry.stays < 1 || entry.bestRank < 1
      || entry.first > sample.day || entry.days > sample.day - table.d[0]
      || (entry.current && entry.bestRank > listed.get(entry.person).rank))) {
    fail(`${label}: impossible figures in the days-in-the-top-${topN} list`);
  }
  // Whoever is number one is in the list, so nobody can have more days at the top than in the list.
  const daysInList = new Map(tenure.map((entry) => [entry.person, entry.days]));
  if (board.some((entry) => !(daysInList.get(entry.person) >= entry.days))) {
    fail(`${label}: somebody has more days at number one than in the top ${topN}`);
  }
  const places = countryBreakdown(table, ranking).reduce((sum, item) => sum + item.count, 0);
  if (places !== ranking.length) fail(`${label}: the country breakdown adds up to ${places} of ${ranking.length} places`);

  // records.json must name the same record and the same holders for this region.
  if (eventsById.get(sample.event)?.records) {
    const file = load(sample.event, 'records');
    const recordsTable = file[sample.type];
    const standing = recordsAt(recordsTable, regionsOf(file), sample.day).get(sample.region);
    const holders = new Set((standing ? standing.rows : []).map((row) => file.persons[recordsTable.p[row]][0]));
    const expected = new Set(Array.from(leaders, (person) => event.persons[person][0]));
    if ((standing ? standing.value : null) !== record || !sameSet(holders, expected)) {
      fail(`${label}: records.json names ${Array.from(holders)} (${standing ? standing.value : 'nothing'}) as record holders`);
    }
  }
}

// ───────────── record holders of every region ─────────────

for (const sample of fixtures.records || []) {
  const label = `records of ${sample.event} ${sample.type} on ${sample.date}`;
  const file = load(sample.event, 'records');
  const table = file[sample.type];
  const standing = recordsAt(table, regionsOf(file), sample.day);
  const want = Object.keys(sample.best).sort();
  const got = Array.from(standing.keys()).sort();
  if (want.join(SEP) !== got.join(SEP)) {
    fail(`${label}: expected ${want.length} regions, got ${got.length}`, [
      `missing: ${want.filter((key) => !standing.has(key)).slice(0, 8)}`,
      `extra:   ${got.filter((key) => !(key in sample.best)).slice(0, 8)}`,
    ]);
    continue;
  }
  for (const key of want) {
    const [value, holders] = sample.best[key];
    const record = standing.get(key);
    const mine = record.rows.map((row) => file.persons[table.p[row]][0]).sort();
    if (record.value !== value || mine.join(SEP) !== holders.slice().sort().join(SEP)) {
      fail(`${label}: ${key} should be ${value} by ${holders}, got ${record.value} by ${mine}`);
    }
    if (record.rows.some((row) => table.v[row] !== record.value || table.d[row] < record.since) || record.since > sample.day) {
      fail(`${label}: ${key} has inconsistent rows`);
    }
  }
}

const records = (fixtures.records || []).length;
const seed = fixtures.seed === undefined ? '' : ` (self-test seed ${fixtures.seed})`;
console.log(`${filesChecked} data files are well-formed and match the index`);
console.log(`${rankingSamples.length} reference rankings${seed} and ${records} sets of record holders checked against js/engine.js and js/stats.js: `
  + (failures ? `${failures} problem(s)` : 'all reproduced'));
process.exit(failures ? 1 : 0);
