// End-to-end check of the website's ranking, statistics and psych sheet code.
//
//   python scripts/build_data.py --selftest 150 --fixtures fixtures.json
//   node tests/check_engine.mjs fixtures.json [data directory]
//
// The fixtures file holds rankings and record holders that were computed by
// brute force from the complete WCA export, for random events, regions and
// dates. This script rebuilds the same answers the way the site does
// (js/core/engine.js and js/core/stats.js on the pruned files in data/) and compares
// them. It also opens every ranking and record file once to make sure it is
// well-formed and agrees with the index in data/meta.json.
//
// The everyone files (everybody's personal bests, which "Rank a result" reads)
// are checked through what is made from them: the fixtures hold places and
// days of being overtaken that were counted by brute force ("places",
// "crossings"), and js/core/lookup.js has to find the same in the files.
//
// Where the data holds lists that are longer than the standard top N, the fixtures
// also hold reference rankings of other sizes ("deepRankings", each with the size
// it was made for as "top"). They are rebuilt from the file the site would open
// for that size: the deeper file of a region where it has one, else the standard one.
// The competition files get the same treatment: the list of competitions and
// every file it names are read the way the site reads them (js/core/psych.js) and
// have to agree with each other, with data/meta.json and with
// data/manifest.json, and the psych sheets of the fixtures file - put
// together by brute force from the results table - have to come out of them
// row by row. Data without competition files (built with --no-competitions,
// or by a build that did not know them yet) is checked without that part,
// and a line of the output says so.
//
// The competitor profiles (persons/) are read the way the page reads them (js/core/person.js): every
// file has to be well-formed, everybody has to be in the list of each word of their name, and
// the reference profiles of the fixtures file ("profiles") have to come out of the files.
// What everybody did round by round stands next to the profiles (persons/<…>.history.json) and is read with
// js/core/history.js: for everybody the competitions of those rounds have to be the competitions that their
// profile counts, and the reference lists of the fixtures file ("histories") have to come out of the files.
// Where the build read the attempts, the solves of those rounds stand next to them (persons/<…>.solves.bin):
// one file per file of rounds with one row per round, read the same way and set on the rounds. The best single
// of a round has to be one of its attempts (but for a head-to-head final, which may have had more of them than
// the five of the file), and the reference lists have the attempts of every round as well.
//
// The rows the statistics of stats.html are worked out from (stats/) are read with js/core/columns.js: every
// file has to unpack, every event has to have its files, and the rows have to add up to what meta.json says.
// (scripts/stat.mjs --all then works every statistic out from them.)
//
// So the data has everybody's attempts twice: by event among those rows, and by person in the files of the
// solves. A profile shows somebody's averages of many solves from the second (js/core/rolling.js) and ranks
// them among everybody's from the first (js/stats/averages.js), so the two have to agree. For the people of
// the reference lists of rounds and the 50 who were at the most competitions, the line of their attempts in
// every event but Multi-Blind has to be the same from both, attempt by attempt, and in 3x3x3 and Fewest Moves
// their best averages of 12, 50 and 100 as well. Whoever has the same round of an event twice at a competition
// is left out: the statistics have the two rows by place and the list of rounds has them as the export does.
//
// A reference ranking row is
//   [rank, WCA id, value, competition id, country id, record marker, solves]
// (marker '' when the result carries none; solves only for the rows of an
// average ranking, null otherwise) and all seven fields are compared: the
// marker and the solves tell whether the site shows the right ROUND of a
// competition. A fixtures file without any reference ranking is an error.
//
// A reference sheet is { competition, event, start, rows }, a row
//   [WCA id, best single before the competition, its world rank then,
//    best average, its world rank, place finished]
// with 0 for what is not there, in ascending order of the WCA ids.

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_SCHEMA, prepareFile, rankingAt, buildTimeline, timelineOf, timelineIndexAt } from '../js/core/engine.js';
import {
  recordProgression, reignsOf, daysAtNumberOne, daysInTopN, countryBreakdown, regionKeysOfCountry, recordsAt,
} from '../js/core/stats.js';
import { largestTop, listFile } from '../js/core/lists.js';
import { prepareIndex, prepareCompetition, sheetOf } from '../js/core/psych.js';
import { prepareEveryone, membersOf, placeOf, crossingDays } from '../js/core/lookup.js';
import { prepareBucket, prepareFind, bucketOf, nameWords, wordKey, profileAt, competitionsBy, countryAt } from '../js/core/person.js';
import { bestsOf, prepareFast } from '../js/core/statlib.js';
import { prepareHistory, roundsOf, careerOf, prepareSolves, withSolves, careerFrom } from '../js/core/history.js';
import { readColumns } from '../js/core/columns.js';
import { DNF, ROLLING_SIZES, scaleOf, lineOf, rollingOf } from '../js/core/rolling.js';
import { Hub } from '../js/stats/data.js';
import { attemptLines } from '../js/stats/lib.js';
import { ranksOf } from '../js/stats/averages.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixturesPath = process.argv[2];
const dataDir = resolve(process.argv[3] || join(here, '..', 'data'));
if (!fixturesPath) {
  console.error('usage: node tests/check_engine.mjs <fixtures.json> [data directory]');
  process.exit(2);
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
/** A file as the ArrayBuffer that the site reads a file of columns from. */
const readBytes = (path) => {
  const file = readFileSync(path);
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
};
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
// The same goes for the longer lists, where the data has them.
const longest = largestTop(meta);
const deepSamples = Array.isArray(fixtures.deepRankings) ? fixtures.deepRankings : [];
if (longest > meta.topN && deepSamples.length === 0) {
  fail(`the data holds lists of up to ${longest} places, but the fixtures file contains no reference rankings for them; `
    + 'rebuild the fixtures with the current scripts/build_data.py');
}

// ───────────── the index and every file it lists ─────────────

if (meta.schema !== SUPPORTED_SCHEMA) fail(`meta.json has schema ${meta.schema}, the site expects ${SUPPORTED_SCHEMA}`);
if (meta.topN !== topN) fail(`meta.json says top ${meta.topN}, the fixtures were made for top ${topN}`);
if (deepSamples.length > 0 && fixtures.maxTopN !== longest) {
  fail(`meta.json says the longest list has ${longest} places, the fixtures were made for ${fixtures.maxTopN}`);
}
let filesChecked = 0;
/** One file of a region: it has to say what it is, hold as many rows as the index says and have no broken row. */
const checkRegionFile = (event, name, region, [singles, averages]) => {
  let file;
  try {
    file = load(event.id, name);
  } catch (error) {
    fail(`${event.id}/${name}.json cannot be used: ${error.message}`);
    return;
  }
  filesChecked++;
  const got = [file.single ? file.single.n : 0, file.average ? file.average.n : 0];
  if (file.id !== event.id || file.region !== region) fail(`${event.id}/${name}.json says it is ${file.id}/${file.region}`);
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
  cache.delete(`${event.id}/${name}`);          // keep memory flat; the samples below reload what they need
};
for (const event of meta.events) {
  const names = Object.keys(event.regions || {});
  if (!names.includes('world')) fail(`${event.id}: the index lists no world ranking`);
  for (const name of names) checkRegionFile(event, name, name, event.regions[name]);
  // The deeper file of a region is a longer cut of the same history: it belongs to a region that has a
  // standard file, and holds at least the rows of that one.
  for (const [name, rows] of Object.entries(event.deep || {})) {
    const standard = event.regions?.[name];
    if (!standard) fail(`${event.id}: the index lists a deeper file for ${name}, but no standard one`);
    else if (rows[0] < standard[0] || rows[1] < standard[1]) fail(`${event.id}/${name}.deep.json holds fewer rows (${rows}) than ${name}.json (${standard})`);
    checkRegionFile(event, `${name}.deep`, name, rows);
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
// The index also announces the everyone files (everybody's personal bests, for ranking a typed result).
// They are counted here and opened further down, where the reference places are looked up in them;
// the manifest lists them too.
let filesAnnounced = 0;
for (const event of meta.events) filesAnnounced += Object.keys(event.everyone || {}).length;
// ... and, under "competitions", the competition files: one per competition and the list of them.
const announced = meta.competitions;
const withCompetitions = announced !== undefined;
if (withCompetitions) filesAnnounced += (Number.isInteger(announced?.count) ? announced.count : 0) + 1;
// ... and, under "persons", the files of the competitor profiles and the lists a name is looked up in.
if (meta.persons) filesAnnounced += meta.persons.files + meta.persons.lists + (meta.persons.identities || 0) + (meta.persons.fast || 0);
// ... and, under "history", the files of what everybody did round by round, and those of the solves of these rounds.
if (meta.history) filesAnnounced += meta.history.files + (meta.history.solves ? meta.history.solves.files : 0);
// ... and, under "stats", the files of the rows the statistics are worked out from.
if (meta.stats) filesAnnounced += meta.stats.files;
const manifest = existsSync(join(dataDir, 'manifest.json')) ? readJson(join(dataDir, 'manifest.json')) : null;
if (manifest) {
  const listed = manifest.files.length;
  const expected = filesChecked + filesAnnounced + 2;
  if (listed !== expected) fail(`manifest.json lists ${listed} files, the index accounts for ${expected}`);
}

// ───────────── the rows of the statistics ─────────────

let statsChecked = 0;
let statsRows = 0;
if (meta.stats) {
  const folder = join(dataDir, 'stats');
  try {
    const index = readJson(join(folder, 'index.json'));
    const names = readdirSync(folder);
    if (names.length !== meta.stats.files) fail(`meta.json announces ${meta.stats.files} files of the statistics, stats/ has ${names.length}`);
    const expected = new Set(['index.json', 'people.bin', 'visits.bin', 'delegates.bin', 'organizers.bin', 'places.bin']);
    for (const [id] of index.events) {
      for (const part of ['rounds', 'person', 'best', 'average', ...(index.attempts ? ['attempts'] : [])]) expected.add(`${id}.${part}.bin`);
    }
    if (!sameSet(new Set(names), expected)) fail('stats/ does not hold the files its index names: the four lists, and the parts of every event');
    statsRows = index.events.reduce((sum, [, rows]) => sum + rows, 0);
    if (statsRows !== meta.stats.rows || index.rows !== statsRows) {
      fail(`the events of the statistics have ${statsRows} rows, their index says ${index.rows} and meta.json ${meta.stats.rows}`);
    }
    for (const name of names.filter((file) => file.endsWith('.bin'))) {
      const columns = await readColumns(readBytes(join(folder, name)), name.slice(0, -'.bin'.length));
      const rows = new Map(index.events).get(name.split('.')[0]);
      if (name.endsWith('.best.bin') && columns.best.length !== rows) fail(`stats/${name} has ${columns.best.length} rows, the index says ${rows}`);
      statsChecked++;
    }
    statsChecked++;         // the index
  } catch (error) {
    fail(`the files of the statistics cannot be used: ${error.message}`);
  }
}

// ───────────── the competition files ─────────────

const COMPETITIONS = 'competitions';
const sheetSamples = Array.isArray(fixtures.sheets) ? fixtures.sheets : [];
const competitionPath = (id) => join(dataDir, COMPETITIONS, `${id}.json`);
const sameList = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);
let competitionsChecked = 0;
let sheetsChecked = 0;

if (withCompetitions) {
  let index = null;
  try {
    index = prepareIndex(readJson(competitionPath('index')));
  } catch (error) {
    fail(`${COMPETITIONS}/index.json cannot be used: ${error.message}`);
  }
  if (index) {
    // The events of the list are those of the site, in the same order: a sheet names its event by position.
    if (!sameList(index.events, meta.events.map((event) => event.id))) {
      fail(`${COMPETITIONS}/index.json lists the events ${index.events}, meta.json has ${meta.events.map((event) => event.id)}`);
    }
    let entries = 0;
    let people = 0;
    let bytes = statSync(competitionPath('index')).size;
    for (const line of index.competitions) {
      const name = `${COMPETITIONS}/${line.id}.json`;
      let competition;
      try {
        competition = prepareCompetition(readJson(competitionPath(line.id)));
      } catch (error) {
        fail(`${name} cannot be used: ${error.message}`);
        continue;
      }
      competitionsChecked++;
      bytes += statSync(competitionPath(line.id)).size;
      people += competition.persons.length;
      for (const eventId of competition.events) entries += competition.sheets.get(eventId).n;
      // What the list says about a competition is what its own file says.
      for (const key of ['id', 'name', 'city', 'country', 'countryName', 'start', 'end']) {
        if (competition[key] !== line[key]) {
          fail(`${name} has the ${key} ${JSON.stringify(competition[key])}, the list of competitions says ${JSON.stringify(line[key])}`);
        }
      }
      if (competition.persons.length !== line.people) {
        fail(`${name} has ${competition.persons.length} people, the list of competitions says ${line.people}`);
      }
      if (!sameList(competition.events, line.events)) {
        fail(`${name} has sheets for ${competition.events}, the list of competitions says ${line.events}`);
      }
    }
    // meta.json sums them up ...
    const found = { count: index.count, entries, people, bytes };
    for (const key of Object.keys(found)) {
      if (announced?.[key] !== found[key]) {
        fail(`meta.json says the competition files have ${key} ${JSON.stringify(announced?.[key])}, they have ${found[key]}`);
      }
    }
    // ... and manifest.json names exactly these files.
    if (manifest) {
      const listed = new Set(manifest.files.filter((name) => typeof name === 'string' && name.startsWith(`${COMPETITIONS}/`)));
      const expected = new Set([`${COMPETITIONS}/index.json`, ...index.competitions.map((line) => `${COMPETITIONS}/${line.id}.json`)]);
      if (!sameSet(listed, expected)) {
        const missing = Array.from(expected).filter((name) => !listed.has(name));
        const extra = Array.from(listed).filter((name) => !expected.has(name));
        fail(`manifest.json lists ${listed.size} competition files, the list of competitions accounts for ${expected.size}`, [
          `missing: ${missing.slice(0, 5)}`,
          `extra:   ${extra.slice(0, 5)}`,
        ]);
      }
    }

    // The psych sheets that the build worked out by brute force, read from the files the way the page does.
    // "0 of 0 reproduced" would look like a success here as well.
    if (sheetSamples.length === 0) {
      fail('the fixtures file contains no reference psych sheets although the data has competition files '
        + '(build the two in one go: build_data.py --selftest N --fixtures FILE)');
    }
    const SHEET_FIELDS = 6;
    const byId = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    for (const sample of sheetSamples) {
      const label = `the psych sheet of ${sample.event} at ${sample.competition}`;
      if (!Array.isArray(sample.rows) || sample.rows.some((row) => !Array.isArray(row) || row.length !== SHEET_FIELDS)) {
        fail(`${label}: every reference row needs ${SHEET_FIELDS} fields (WCA id, single, its rank, average, its rank, place finished)`);
        continue;
      }
      let competition;
      try {
        competition = prepareCompetition(readJson(competitionPath(sample.competition)));
      } catch (error) {
        fail(`${label}: ${COMPETITIONS}/${sample.competition}.json cannot be used: ${error.message}`);
        continue;
      }
      if (competition.id !== sample.competition || competition.start !== sample.start) {
        fail(`${label}: the file is about ${competition.id}, which began on day ${competition.start}; the reference says day ${sample.start}`);
        continue;
      }
      // Whichever result a sheet is ordered by, it lists the same people with the same numbers.
      const want = sample.rows.slice().sort(byId).map((row) => JSON.stringify(row));
      let reproduced = true;
      for (const by of ['single', 'average']) {
        const got = sheetOf(competition, sample.event, by)
          .map((row) => [row.person.id, row.single, row.singleRank, row.average, row.averageRank, row.finished])
          .sort(byId)
          .map((row) => JSON.stringify(row));
        if (!sameList(want, got)) {
          const show = (list) => list.slice(0, 3).join('  ');
          fail(`${label}, ordered by ${by}: expected ${want.length} rows, got ${got.length}`, [
            `missing: ${show(want.filter((value) => !got.includes(value)))}`,
            `extra:   ${show(got.filter((value) => !want.includes(value)))}`,
          ]);
          reproduced = false;
          break;
        }
      }
      if (reproduced) sheetsChecked++;
    }
  }
}

// ───────────── rankings ─────────────

const regionsOfCountryCache = new Map();
const regionsOf = (file) => {
  if (!regionsOfCountryCache.has(file)) regionsOfCountryCache.set(file, file.countries.map((id) => regionKeysOfCountry(meta, id)));
  return regionsOfCountryCache.get(file);
};

/**
 * One reference ranking: a top `topN`, rebuilt from the file `name` of its event. Everything the site works
 * out from that file for that list size has to tell the same story as the reference.
 */
function checkRanking(sample, topN, name) {
  const label = `${sample.event} ${sample.type} ${sample.region} on ${sample.date}${name === sample.region ? '' : ` (${name}.json)`}`
    + `${topN === fixtures.topN ? '' : `, top ${topN}`}`;
  if (!Array.isArray(sample.rows) || sample.rows.some((row) => !Array.isArray(row) || row.length !== ROW_FIELDS)) {
    fail(`${label}: every reference row needs ${ROW_FIELDS} fields (rank, WCA id, value, competition, country, marker, solves); `
      + 'rebuild the fixtures with the current scripts/build_data.py');
    return;
  }
  const event = load(sample.event, name);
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
    return;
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

  // The timeline must agree with the ranking about both ends of the list. (The site keeps the timelines it has
  // worked out; the kept one and a new one have to be the same.)
  if (table) {
    const timeline = timelineOf(table, topN);
    if (JSON.stringify(timeline) !== JSON.stringify(buildTimeline(table, topN))) fail(`${label}: the timeline that is kept differs from a new one`);
    const index = timelineIndexAt(timeline, sample.day);
    if (ranking.length === 0) {
      if (index !== -1) fail(`${label}: the timeline starts before the ranking does`);
    } else {
      // Ties at the last place can push the list past N, so compare against place min(N, people). A list that
      // is shorter than N holds everybody there is, so that is also how many places the timeline calls filled.
      const filled = timeline.size[index];
      const lastValue = table.v[ranking[Math.min(filled, ranking.length) - 1].row];
      if (filled !== Math.min(topN, ranking.length)) {
        fail(`${label}: the timeline counts ${filled} places as filled, the ranking has ${ranking.length} rows`);
      } else if (timeline.best[index] !== table.v[ranking[0].row] || timeline.cutoff[index] !== lastValue) {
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

for (const sample of rankingSamples) checkRanking(sample, topN, sample.region);

// The longer (and odd-sized) lists, each from the file the site opens for its size.
let deeperFilesUsed = 0;
for (const sample of deepSamples) {
  if (!Number.isInteger(sample.top) || sample.top < 1 || sample.top > longest) {
    fail(`${sample.event} ${sample.type} ${sample.region} on ${sample.date}: a reference ranking for a top ${sample.top}, the data goes up to ${longest}`);
    continue;
  }
  const name = listFile(meta, eventsById.get(sample.event), sample.region, sample.top);
  if (name !== sample.region) deeperFilesUsed++;
  checkRanking(sample, sample.top, name);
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

// ───────────── the competitor profiles ─────────────

// Every file under persons/ is read the way person.html reads it (js/core/person.js). The lists a name is looked up
// in have to hold exactly the people whose names have a word with their two characters, and the profiles that
// the build worked out a second time from the rows of the results ("profiles" in the fixtures) have to come
// out of the files. Data without profiles (built with --no-persons) is checked without this part.
const personsMeta = meta.persons;
const profileSamples = Array.isArray(fixtures.profiles) ? fixtures.profiles : [];
let peopleChecked = 0;
let profilesChecked = 0;
let ownersChecked = 0;
const HISTORY = '.history';
const SOLVES = '.solves.bin';
const histories = new Map();        // the six characters of a file of rounds -> what prepareHistory makes of it
const historySamples = Array.isArray(fixtures.histories) ? fixtures.histories : [];
let historyPeople = 0;
let historyRounds = 0;
let historiesChecked = 0;
let solvesRead = 0;                 // the files of solves that can be read, and the rows they have together
let solvesRows = 0;
if (personsMeta) {
  const folder = join(dataDir, 'persons');
  const inFolder = readdirSync(folder);
  const names = inFolder.filter((name) => name.endsWith('.json'));
  const solveKeys = new Set(inFolder.filter((name) => name.endsWith(SOLVES)).map((name) => name.slice(0, -SOLVES.length)));
  const people = new Map();
  const bucketIds = new Map();      // the six characters of a file of profiles -> the ids in it, in its order
  const lists = new Map();          // the two characters of a list -> the ids in it
  let idsText = null;               // persons/ids.json: the ids of everybody, one after the other
  let historyBytes = 0;
  for (const name of names) {
    const key = name.slice(0, -'.json'.length);
    try {
      const raw = readJson(join(folder, name));
      if (key === 'ids') {
        idsText = String(raw.ids);
      } else if (key.endsWith(HISTORY)) {
        histories.set(key.slice(0, -HISTORY.length), prepareHistory(raw, key.slice(0, -HISTORY.length)));
        historyBytes += statSync(join(folder, name)).size;
      } else if (key.startsWith('find-')) {
        lists.set(key.slice(5), new Set(prepareFind(raw, key.slice(5)).map((row) => row.id)));
      } else {
        bucketIds.set(key, []);
        for (const [id, person] of prepareBucket(raw, key)) {
          if (bucketOf(id) !== key) fail(`persons/${name} holds ${id}, which belongs in another file`);
          people.set(id, person);
          bucketIds.get(key).push(id);
        }
      }
    } catch (error) {
      fail(`persons/${name} cannot be used: ${error.message}`);
    }
  }
  const files = names.length - (idsText === null ? 0 : 1) - histories.size;
  if (people.size !== personsMeta.count || files !== personsMeta.files + personsMeta.lists || lists.size !== personsMeta.lists) {
    fail(`meta.json announces ${personsMeta.count} profiles in ${personsMeta.files} files and ${personsMeta.lists} lists of names; `
      + `there are ${people.size} profiles, ${files - lists.size} files and ${lists.size} lists`);
  }
  let wanted = 0;
  let missing = 0;
  let example = '';
  for (const person of people.values()) {
    for (const key of new Set(nameWords(person.name).map(wordKey))) {
      wanted++;
      if (!lists.get(key)?.has(person.id)) {
        missing++;
        example = example || `${person.id} (${person.name}) in find-${key}.json`;
      }
    }
  }
  const held = Array.from(lists.values()).reduce((sum, ids) => sum + ids.size, 0);
  if (missing || held !== wanted) {
    fail(`the lists of names hold ${held} entries and the names of the profiles call for ${wanted}; ${missing} are missing`
      + (example ? `, for example ${example}` : ''));
  }
  peopleChecked = people.size;

  const eventIds = meta.events.map((event) => event.id);
  for (const sample of profileSamples) {
    const label = `the profile of ${sample.id} on day ${sample.day}`;
    const person = people.get(sample.id);
    if (!person) {
      fail(`${label}: the files have nobody with that id`);
      continue;
    }
    const got = {};
    for (const { event, single, average } of profileAt(person, sample.day, eventIds)) {
      got[event] = [single ? single.value : 0, single ? single.day : 0, average ? average.value : 0, average ? average.day : 0];
    }
    const same = Object.keys(got).length === Object.keys(sample.bests).length
      && Object.entries(sample.bests).every(([event, best]) => got[event] && got[event].join() === best.join());
    if (!same) fail(`${label}: the bests should be ${JSON.stringify(sample.bests)}, js/core/person.js gives ${JSON.stringify(got)}`);
    else if (competitionsBy(person, sample.day) !== sample.competitions) {
      fail(`${label}: ${sample.competitions} competitions by then, js/core/person.js counts ${competitionsBy(person, sample.day)}`);
    } else if (sample.country !== null && countryAt(person, sample.day) !== sample.country) {
      fail(`${label}: the country should be ${sample.country}, js/core/person.js gives ${countryAt(person, sample.day)}`);
    } else profilesChecked++;
  }

  // The sum of ranks tells people apart with persons/ids.json and the owners files. For the reference profiles
  // of the newest day, the best that the everyone file holds under somebody's number has to be their best.
  if (personsMeta.identities > 0 && idsText !== null) {
    const numberOf = new Map();
    for (let i = 0; i * 10 < idsText.length; i++) numberOf.set(idsText.substr(i * 10, 10), i);
    if (numberOf.size !== people.size || Array.from(numberOf.keys()).some((id) => !people.has(id))) {
      fail(`persons/ids.json names ${numberOf.size} people, the profiles are those of ${people.size}`);
    }
    const opened = new Map();
    for (const sample of profileSamples.filter((item) => item.day === meta.lastDay && numberOf.has(item.id))) {
      for (const [event, best] of Object.entries(sample.bests)) {
        for (const [kind, value] of [['single', best[0]], ['average', best[2]]]) {
          if (!value) continue;
          const key = `${event}/${kind}`;
          if (!opened.has(key)) {
            const everyone = prepareEveryone(readJson(join(dataDir, event, `everyone.${kind}.json`)));
            const owners = readJson(join(dataDir, event, `owners.${kind}.json`)).owners;
            if (owners.length !== everyone.segments) fail(`${event}/owners.${kind}.json names ${owners.length} owners for ${everyone.segments} segments`);
            opened.set(key, { everyone, owners, members: membersOf(everyone, meta, 'world') });
          }
          const { everyone, owners, members } = opened.get(key);
          const got = bestsOf(everyone, owners, members, sample.day, numberOf.size).best[numberOf.get(sample.id)];
          if (got !== value) fail(`${sample.id} ${event} ${kind}: the best is ${value}, the everyone file has ${got} under that person's number`);
          else ownersChecked++;
        }
      }
    }
  }

  // What everybody did round by round. The files name a competition by its place in the list of competitions:
  // the competitions somebody has rounds at have to be the ones that their profile counts, day by day.
  const tables = meta.history;
  // The solves of those rounds, where meta.json says that the data has them: a file next to every file of rounds.
  const solvesMeta = tables ? tables.solves : undefined;
  if (!solvesMeta && solveKeys.size) fail(`persons/ has ${solveKeys.size} files of solves that meta.json does not announce`);
  /** One of them, read the way the pages read it: together with the file of rounds it stands next to. */
  const readSolves = async (key) => prepareSolves(readBytes(join(folder, `${key}${SOLVES}`)), key, histories.get(key));
  if (tables || histories.size) {
    let index = null;
    try {
      index = prepareIndex(readJson(competitionPath('index')));
    } catch (error) {
      fail(`the files of everybody's rounds need ${COMPETITIONS}/index.json, which cannot be used: ${error.message}`);
    }
    if (!tables) fail(`persons/ has ${histories.size} files of rounds that meta.json does not announce`);
    if (solvesMeta) {
      const bytes = Array.from(solveKeys).reduce((sum, key) => sum + statSync(join(folder, `${key}${SOLVES}`)).size, 0);
      if (solveKeys.size !== solvesMeta.files || bytes !== solvesMeta.bytes) {
        fail(`meta.json announces ${JSON.stringify(solvesMeta.files)} files of solves of ${JSON.stringify(solvesMeta.bytes)} bytes, persons/ has ${solveKeys.size} of ${bytes}`);
      }
      if (!sameSet(solveKeys, new Set(histories.keys()))) fail(`the ${solveKeys.size} files of solves do not stand next to the ${histories.size} files of rounds, one to each`);
    }
    // When a round is held: a round type may be listed a second time, for dual rounds (scripts/person_history.py),
    // and the first place of its id is the one that says it.
    const order = new Map();
    for (const [at, type] of (tables ? tables.rounds : []).entries()) if (!order.has(type[0])) order.set(type[0], at);
    const place = new Map(meta.events.map((event, at) => [event.id, at]));
    let stray = '';
    for (const [key, file] of index && tables ? histories : []) {
      if (file.competitions !== index.count) fail(`persons/${key}.history.json goes with a list of ${file.competitions} competitions, the list has ${index.count}`);
      if (!sameList(Array.from(file.people.keys()), bucketIds.get(key) || [])) stray = stray || `persons/${key}.history.json lists other people than persons/${key}.json`;
      let solves = null;
      if (solvesMeta && solveKeys.has(key)) {
        try {
          solves = await readSolves(key);
          solvesRead++;
          solvesRows += solves.rows;
        } catch (error) {
          // To a page, two files that do not go together are of different builds; here they are of one, which is wrong.
          fail(`persons/${key}${SOLVES} cannot be used: ${error.stale ? `it has another number of people than persons/${key}${HISTORY}.json` : error.message}`);
        }
      }
      for (const [id, text] of file.people) {
        const person = people.get(id);
        if (!person) continue;
        try {
          const rounds = roundsOf(text, tables);
          const visits = careerOf(rounds, index.competitions);
          // By event in the order of the site, and the rounds of an event as they were held. The same round
          // twice is not an error of the files: now and then the export has a round under the id of another
          // one (the first round of an event as a second final, say), and both are listed as it has them.
          const unordered = visits.some((visit) => visit.rounds.some((round, at) => at > 0
            && (place.get(round.event) - place.get(visit.rounds[at - 1].event) || order.get(round.round) - order.get(visit.rounds[at - 1].round)) < 0));
          if (unordered) stray = stray || `the rounds of ${id} are not in order`;
          if (!sameList(visits.map((visit) => visit.competition.end), person.competitions)) {
            stray = stray || `${id} has rounds at ${visits.length} competitions, the profile counts ${person.competitions.length} (or on other days)`;
          }
          historyRounds += rounds.length;
          if (rounds.length) historyPeople++;
          if (!solves) continue;
          withSolves(rounds, solves, id);
          // The best single of a round is one of its attempts, and a round without one has no solved attempt. Only
          // a head-to-head final, and a row with more attempts than five, may have it among those the file leaves out.
          const first = solves.from[solves.people.get(id)];
          const odd = rounds.find((round, at) => (round.best > 0
            ? !round.apart && !solves.more.has(first + at) && !round.attempts.includes(round.best) : round.solved !== 0));
          if (odd) {
            stray = stray || `the solves of ${id} in ${odd.event} at ${index.competitions[odd.competition].id}: `
              + (odd.best > 0 ? 'the best single of a round is none of its attempts' : 'a round without a best single has a solved attempt');
          }
        } catch (error) {
          stray = stray || (error.stale ? `persons/${key}${SOLVES} has another number of rounds for ${id} than persons/${key}${HISTORY}.json`
            : `the rounds of ${id} cannot be read: ${error.message}`);
        }
      }
    }
    if (stray) fail(stray);
    if (tables) {
      const found = { files: histories.size, people: historyPeople, results: historyRounds, bytes: historyBytes };
      for (const name of Object.keys(found)) {
        if (index && tables[name] !== found[name]) fail(`meta.json says the files of everybody's rounds have ${name} ${JSON.stringify(tables[name])}, they have ${found[name]}`);
      }
      if (histories.size !== personsMeta.files) fail(`${histories.size} files of rounds stand next to ${personsMeta.files} files of profiles`);
      if (solvesMeta && index && solvesRows !== tables.results) {
        fail(`the files of solves have ${solvesRows} rows, meta.json says that everybody's rounds are ${JSON.stringify(tables.results)}`);
      }
    }
    // The reference lists: every round of somebody, in any order. Where the build read the attempts, a round
    // has two more entries: whether it was held head to head, and all of its attempts. The files have the
    // first five of them, and how many of all were solved and how many were DNFs.
    const lines = (rows) => rows.map((row) => JSON.stringify(row)).sort().join('\n');
    const counted = (row) => (row.length === 10 && Array.isArray(row[9])
      ? [...row.slice(0, 9), [0, 1, 2, 3, 4].map((slot) => row[9][slot] || 0), row[9].filter((value) => value > 0).length,
        row[9].filter((value) => value === -1).length] : row);
    for (const sample of index && tables ? historySamples : []) {
      const key = bucketOf(sample.id);
      const text = histories.get(key)?.people.get(sample.id);
      if (text === undefined) {
        fail(`the rounds of ${sample.id}: the files have nobody with that id`);
        continue;
      }
      const rounds = roundsOf(text, tables);
      const got = rounds.map((round) => [index.competitions[round.competition].id, round.event, round.round,
        round.place, round.best, round.average, round.singleRecord, round.averageRecord]);
      if (lines(got) !== lines(sample.rounds.map((row) => row.slice(0, 8)))) {
        fail(`the rounds of ${sample.id}: the results table has ${sample.rounds.length}, js/core/history.js reads ${got.length} (or other ones)`);
        continue;
      }
      if (sample.rounds.some((row) => row.length > 8)) {
        try {
          withSolves(rounds, await readSolves(key), sample.id);
        } catch { /* the rounds are without solves then, and that is what is said below */ }
        const mine = rounds.map((round, at) => [...got[at], round.apart ? 1 : 0, round.attempts, round.solved, round.dnf]);
        if (lines(mine) !== lines(sample.rounds.map(counted))) {
          fail(`the solves of ${sample.id}: the attempts table has other attempts for some of the ${got.length} rounds than `
            + `js/core/history.js reads from persons/${key}${SOLVES}, or the file has none`);
          continue;
        }
      }
      historiesChecked++;
    }
  }
}

// ───────────── the attempts, by event and by person ─────────────

// The rows of the statistics have everybody's attempts by event, the files of the solves have them by person.
// Both are read the way the profile reads them. It makes the line of somebody's attempts in an event of their
// rounds (lineOf of js/core/rolling.js) and shows the best averages of that line, and it ranks those among
// everybody's, which js/stats/averages.js works out from the lines of the statistics (attemptLines of
// js/stats/lib.js). So for some people - those of the reference lists of rounds, and the ones who were at the
// most competitions - the two lines have to be the same in every event that has averages, and in two events
// the best averages that the profile shows have to be the ones it ranks. Somebody without a profile has no
// rounds to compare. Somebody with the same round of an event twice at a competition is left out: the
// statistics have those two rows by place and the list of rounds has them as the export does, so the lines
// may differ without anything being wrong.
const BUSIEST = 50;                 // how many of the people who were at the most competitions are compared
const AVERAGED = ['333', '333fm'];  // the events whose best averages are compared as well
let linesCompared = false;          // whether the data has the attempts twice
let linesChecked = 0;               // the lines that are the same from both, and how many people they are of
let linePeople = 0;
let lineSkipped = 0;                // the people left out for a round that the export has twice
/** Whether somebody has the same round of an event twice at one of their competitions. */
const roundTwice = (visits) => visits.some((visit) => new Set(visit.rounds.map((round) => `${round.event} ${round.round}`)).size < visit.rounds.length);
/** Attempt `at` of a line of `count` attempts, as a message names it. */
const attemptText = (solves, count, at) => (at >= count ? 'missing' : solves[at] === DNF ? 'a DNF' : String(solves[at]));
if (meta.stats && meta.history && meta.history.solves) {
  try {
    // The statistics of the files on disk, opened as scripts/stat.mjs opens them.
    const list = readJson(competitionPath('index'));
    const hub = new Hub({
      meta, index: readJson(join(dataDir, 'stats', 'index.json')), competitions: list,
      fetchBytes: async (name) => readBytes(join(dataDir, 'stats', `${name}.bin`)),
    });
    if (hub.hasAttempts) {
      linesCompared = true;
      const index = prepareIndex(list);
      await hub.need(['names', 'visits']);
      const d = hub.at(hub.lastDay);
      // Who is compared, by their numbers in the statistics: of equally many competitions the lower number.
      const chosen = new Set();
      for (const sample of historySamples) {
        const person = hub.numberOf(sample.id);
        if (person < 0) fail(`${sample.id} has a list of rounds, but the statistics have nobody of that id`);
        else chosen.add(person);
      }
      const visited = new Int32Array(d.people);
      for (let i = 0; i < d.visits.rows; i++) visited[d.visits.person[i]]++;
      for (const person of Array.from(visited.keys()).sort((a, b) => visited[b] - visited[a] || a - b).slice(0, BUSIEST)) chosen.add(person);
      // The events with averages, each with its rows and the lines of everybody that the statistics make of them.
      const events = [];
      for (const event of d.events) {
        if (event.format === 'multi') continue;
        await hub.need(['person', 'attempts'], [event.id]);
        const t = d.table(event.id);
        events.push({ event, t, lines: attemptLines(d, t), scale: scaleOf(event.format) });
      }
      const theirs = { solves: new Int32Array(1024), count: 0 };
      for (const person of chosen) {
        const id = d.personId(person);
        const key = bucketOf(id);
        const file = histories.get(key);
        if (!file || !file.people.has(id)) continue;
        let visits;
        try {
          // The career as a page puts it together. A file of solves that cannot be read leaves it without them.
          const career = await careerFrom(id, key, file, index, meta.history, readBytes(join(dataDir, 'persons', `${key}${SOLVES}`)));
          if (!career.solves) throw new Error(`persons/${key}${SOLVES} cannot be used`);
          visits = career.visits;
        } catch (error) {
          // To a page, files that do not go together are of different builds; here they are of one, which is wrong.
          fail(`the attempts of ${id} cannot be compared: `
            + (error.stale ? `persons/${key}${HISTORY}.json does not go with persons/${key}${SOLVES} or with the list of competitions` : error.message));
          continue;
        }
        if (roundTwice(visits)) {
          lineSkipped++;
          continue;
        }
        const otherLines = [];          // for the messages: the events whose two lines differ, and the averages that do
        const otherAverages = [];
        let same = 0;
        for (const { event, t, lines, scale } of events) {
          const mine = lineOf(visits, event.id);
          const { solves } = mine;
          lines.fill(person, theirs);
          const shared = Math.min(solves.length, theirs.count);
          let at = 0;
          while (at < shared && solves[at] === theirs.solves[at]) at++;
          if (at < shared || solves.length !== theirs.count) {
            otherLines.push(`${event.id}: ${solves.length} attempts from the files of their rounds and ${theirs.count} from the statistics; `
              + `attempt ${at + 1} is ${attemptText(solves, solves.length, at)} and ${attemptText(theirs.solves, theirs.count, at)}`);
            continue;
          }
          if (shared) same++;
          // The best average of so many attempts as the profile shows it, and as it is ranked among everybody's.
          for (const n of AVERAGED.includes(event.id) ? ROLLING_SIZES : []) {
            const { value } = rollingOf(mine, [n], scale)[0].best;
            const ranked = ranksOf(d, t, person, n);
            if ((value > 0 ? value : null) !== (ranked ? ranked.value : null)) {
              otherAverages.push(`${event.id}: the best average of ${n} is ${value > 0 ? value : 'none'} as the profile shows it `
                + `and ${ranked ? ranked.value : 'none'} as it is ranked among everybody's`);
            }
          }
        }
        linesChecked += same;
        if (same) linePeople++;
        if (otherLines.length) {
          const shown = otherLines.slice(0, 5);
          if (otherLines.length > shown.length) shown.push(`and ${otherLines.length - shown.length} more events`);
          fail(`the attempts of ${id} are not the same in the files of the statistics and in the files of their rounds`, shown);
        }
        if (otherAverages.length) fail(`the best averages of ${id} that the profile shows are not the ones that it ranks among everybody's`, otherAverages);
      }
    }
  } catch (error) {
    fail(`the attempts of the statistics cannot be compared with those of everybody's rounds: ${error.message}`);
  }
}

// ───────────────────────── the fastest results (how often under a barrier) ─────────────────────────

// Every fast file is read the way clubs.html reads it. Its results have to be in the order of their days and
// under its limit, and the best of them has to be the best result the world's ranking has on the newest day.
let fastChecked = 0;
if (meta.persons && meta.persons.fast > 0) {
  for (const event of meta.events) {
    for (const kind of ['single', 'average']) {
      const path = join(dataDir, event.id, `fast.${kind}.json`);
      if (!existsSync(path)) continue;
      try {
        const fast = prepareFast(readJson(path));
        let best = -1;
        for (let i = 0; i < fast.n; i++) {
          if (i > 0 && fast.d[i] < fast.d[i - 1]) throw new Error('its results are not in the order of their days');
          if (fast.limit && fast.v[i] >= fast.limit) throw new Error('a result is not under its limit');
          if (best < 0 || fast.v[i] < fast.v[best]) best = i;
        }
        const world = prepareFile(readJson(join(dataDir, event.id, 'world.json')));
        const top = world[kind] ? rankingAt(world[kind], world.persons.length, meta.lastDay, 1)[0] : null;
        if (top && (best < 0 || fast.v[best] !== world[kind].v[top.row])) {
          fail(`${event.id}/fast.${kind}.json: its best result is ${best < 0 ? 'missing' : fast.v[best]}, the world's ranking has ${world[kind].v[top.row]}`);
        } else fastChecked++;
      } catch (error) {
        fail(`${event.id}/fast.${kind}.json cannot be used: ${error.message}`);
      }
    }
  }
  if (fastChecked !== meta.persons.fast) fail(`meta.json announces ${meta.persons.fast} files of the fastest results, ${fastChecked} are in order`);
}

// ───────────── the place of any result (the everyone files) ─────────────

// The fixtures hold places ("places") and the days on which a result was overtaken ("crossings")
// that were counted by brute force. Both are worked out again here the way "Rank a result" does it:
// js/core/lookup.js on the everyone file of the event.
const placeSamples = Array.isArray(fixtures.places) ? fixtures.places : [];
const crossingSamples = Array.isArray(fixtures.crossings) ? fixtures.crossings : [];
const everyoneFiles = new Map();
let everyoneOpened = 0;

function everyoneOf(sample) {
  const key = `${sample.event}/everyone.${sample.type}`;
  if (!everyoneFiles.has(key)) {
    let entry = null;
    try {
      entry = { everyone: prepareEveryone(readJson(join(dataDir, sample.event, `everyone.${sample.type}.json`))), members: new Map() };
      everyoneOpened++;
    } catch (error) {
      fail(`${key}.json cannot be used: ${error.message}`);
    }
    everyoneFiles.set(key, entry);
  }
  return everyoneFiles.get(key);
}

function membersFor(entry, region) {
  if (!entry.members.has(region)) entry.members.set(region, membersOf(entry.everyone, meta, region));
  return entry.members.get(region);
}

let placesChecked = 0;
for (const sample of placeSamples) {
  const entry = everyoneOf(sample);
  if (!entry) continue;
  const got = placeOf(entry.everyone, membersFor(entry, sample.region), sample.day, sample.value);
  if (got.better !== sample.better || got.equal !== sample.equal || got.total !== sample.total) {
    fail(`${sample.event} ${sample.type} ${sample.region} on ${sample.date}: the value ${sample.value} should have `
      + `${sample.better} people ahead and ${sample.equal} level among ${sample.total}; js/core/lookup.js counts `
      + `${got.better} ahead and ${got.equal} level among ${got.total}`);
  } else {
    placesChecked++;
  }
}

let crossingsChecked = 0;
for (const sample of crossingSamples) {
  const entry = everyoneOf(sample);
  if (!entry) continue;
  const got = crossingDays(entry.everyone, membersFor(entry, sample.region), sample.value);
  // The fixtures keep the number of days and the first of them.
  const differs = sample.days.findIndex((day, i) => got[i] !== day);
  if (got.length !== sample.count || differs >= 0) {
    fail(`${sample.event} ${sample.type} ${sample.region}: ${sample.count} people were better than the value ${sample.value} `
      + `at some time, js/core/lookup.js finds ${got.length}`
      + (differs >= 0 ? `; their first days differ from position ${differs} on` : ''));
  } else {
    crossingsChecked++;
  }
}

const records = (fixtures.records || []).length;
const seed = fixtures.seed === undefined ? '' : ` (self-test seed ${fixtures.seed})`;
console.log(`${filesChecked} data files are well-formed and match the index`);
if (withCompetitions) {
  console.log(`${competitionsChecked} competition files and the list of them are well-formed and agree with each other, `
    + 'with meta.json and with manifest.json');
  console.log(`${sheetsChecked} of ${sheetSamples.length} reference psych sheets reproduced with js/core/psych.js`);
} else {
  console.log('This data has no competition files (meta.json does not announce any): nothing of them was checked'
    + (sheetSamples.length ? `, and the ${sheetSamples.length} reference psych sheets of the fixtures file were skipped` : ''));
}
if (personsMeta) {
  console.log(`${peopleChecked} competitor profiles are well-formed and can be found by every word of their names; `
    + `${profilesChecked} of ${profileSamples.length} reference profiles reproduced with js/core/person.js`
    + (ownersChecked ? `; ${ownersChecked} of their bests found under their number in the everyone files` : ''));
}
if (meta.history) {
  console.log(`${historyRounds} rounds of ${historyPeople} competitors are at the competitions that their profiles count; `
    + `${historiesChecked} of ${historySamples.length} reference lists of rounds reproduced with js/core/history.js`
    + (meta.history.solves ? `; the solves of ${solvesRows} rounds read from ${solvesRead} files` : ''));
}
if (fastChecked) console.log(`${fastChecked} files of the fastest results are in order and begin with the world's best`);
if (meta.stats) console.log(`${statsChecked} files of the statistics unpack with js/core/columns.js and hold ${statsRows} rows`);
if (linesCompared) {
  console.log(`${linesChecked} lines of attempts of ${linePeople} competitors are the same in the files of the statistics and in the files of their rounds`
    + (lineSkipped ? `; ${lineSkipped} left out for a round that the export has twice` : ''));
}
if (placeSamples.length || crossingSamples.length) {
  console.log(`${placesChecked} of ${placeSamples.length} reference places and ${crossingsChecked} of ${crossingSamples.length} `
    + `lists of the days a result was overtaken reproduced with js/core/lookup.js (from ${everyoneOpened} everyone files)`);
}
const longer = deepSamples.length ? `, ${deepSamples.length} rankings of other sizes (${deeperFilesUsed} of them from deeper files)` : '';
console.log(`${rankingSamples.length} reference rankings${seed}${longer} and ${records} sets of record holders checked against js/core/engine.js and js/core/stats.js: `
  + (failures ? `${failures} problem(s)` : 'all reproduced'));
process.exit(failures ? 1 : 0);
