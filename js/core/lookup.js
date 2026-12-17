// Rank lookup: the place ANY result would have taken on any day, in any region.
//
// Pure functions, no DOM access, so the same module runs in the browser and in
// Node (see tests/lookup.test.mjs).
//
// The ranking files hold the results that made a list and nothing below them.
// To place a result that is far outside every list the page has to know
// everybody's personal best, so each event has one more file per kind,
// data/<event>/everyone.<kind>.json. It carries no names and no ids, only
// every result that improved somebody's personal best for the country they
// represented at the time:
//
//   { "schema": 2, "event": "333", "kind": "single",
//     "countries": ["Argentina", "Poland", ...],
//     "counts":    [812, 2113, ...],
//     "n": [...], "d": [...], "v": [...],
//     "same": [[4, 9310], ...] }
//
//   countries  WCA country ids in ascending order (by code point); only countries somebody has a result for
//   counts     how many segments each of these countries has
//   n          how many entries each segment has (at least one)
//   d, v       one number per entry: its day and its value, both written as differences (see below)
//   same       for the few people with more than one segment: the positions of their segments
//
// A segment is one person's results for one country: the results that improved
// their best FOR THAT COUNTRY, oldest first, at most one per day and each
// strictly better than the one before. Segments are grouped by country, in the
// order of "countries"; inside a country they are ordered by the day of their
// first entry, then by its value. Somebody who changed country has a segment
// for each, and a list in "same" says which segments are one and the same
// person (positions count through "n" from 0; ascending inside a list, and the
// lists are ordered by their first position).
//
// Days and values are written as differences, which keeps the file small:
//   d   first entry of the first segment of a country: the day number (days since 1970-01-01)
//       first entry of any other segment: days since the first entry of the segment before it (0 or more)
//       any other entry: days since the entry before it (1 or more)
//   v   first entry of a segment: the value (centiseconds, moves, moves x 100 or the multi-blind code)
//       any other entry: by how much it improved on the entry before it (1 or more)
//
// A person's best in a region on day D is the smallest value among their
// entries up to D in the segments of the region's countries - for nearly
// everybody simply the latest entry of their only segment. The place of a
// result on that day is one more than the number of people whose best is
// smaller. A result counts from the last day of its competition, as everywhere
// else on the site.

import { SUPPORTED_SCHEMA, countThrough } from './engine.js';
import { regionKeysOfCountry } from './stats.js';

// Days and values are kept in 32-bit arrays. The largest value there is, an old-style multi-blind
// result, stays below 2,000,000,000.
const LIMIT = 2 ** 31 - 1;
// No file comes near this: the largest one holds well under a million entries. A file that claims
// more is not one of ours, and nothing in here may reserve memory on the say-so of such a file.
const MAX_ENTRIES = 20000000;

/** A value from a file as it may appear in an error message: short, and without running any code of the value. */
function show(value) {
  if (typeof value === 'string') return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}...` : value);
  if (typeof value === 'number' || typeof value === 'boolean' || value == null) return String(value);
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

/**
 * Compares two texts by code point: negative when `a` sorts first, 0 when they are equal.
 * That is the order the build script sorts in. JavaScript's own < compares UTF-16 units, which
 * puts the characters beyond U+FFFF before those from U+E000 to U+FFFF.
 */
function compareCodePoints(a, b) {
  for (let i = 0; i < a.length && i < b.length; i++) {
    // Up to here the texts are the same, so a character begins here in both of them (or in neither,
    // and then they agree here as well): where they first differ, the two characters decide.
    const x = a.codePointAt(i);
    const y = b.codePointAt(i);
    if (x !== y) return x - y;
  }
  return a.length - b.length;
}

/**
 * Turn a parsed data/<event>/everyone.<kind>.json into the structure the lookup works on.
 * Throws when anything in the file is not as described at the top of this module: every
 * later step relies on it (the order of the segments, for one, lets placeOf stop early).
 * Keys it does not know are ignored, so that a later build may add some.
 * Returns
 *   event, kind   as in the file
 *   countries     the country ids, as in the file
 *   segments, entries, people   how many there are of each (people: segments of one person count once)
 *   first    country c owns the segments first[c] .. first[c + 1] - 1
 *   start    segment s owns the entries start[s] .. start[s + 1] - 1
 *   d, v     the day and the value of every entry, no longer as differences
 *   shared   per segment: 1 when its owner has other segments as well
 *   same     the lists of the file: per person with several segments, their positions
 * (first, start, d, v and shared are typed arrays.)
 */
export function prepareEveryone(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Unexpected data file layout');
  // Every property is read once and every element once: whatever the checks below have seen is what is used.
  const { schema, event, kind, countries, counts, n, d, v, same } = raw;
  if (schema !== SUPPORTED_SCHEMA) throw new Error(`Data schema ${show(schema)} is not supported (expected ${SUPPORTED_SCHEMA})`);
  if (typeof event !== 'string' || event === '') throw new Error('The file does not say which event it is for');
  if (kind !== 'single' && kind !== 'average') throw new Error(`Unexpected kind ${show(kind)} (expected "single" or "average")`);
  for (const [name, column] of [['countries', countries], ['counts', counts], ['n', n], ['d', d], ['v', v], ['same', same]]) {
    if (!Array.isArray(column)) throw new Error(`Column ${name} is missing or not a list`);
  }
  // The lengths have to fit together before anything is set aside for them.
  const countryCount = countries.length;
  const segments = n.length;
  const entries = d.length;
  if (entries > MAX_ENTRIES) throw new Error(`The file is too large: ${entries} entries (at most ${MAX_ENTRIES} are read)`);
  if (v.length !== entries) throw new Error(`Columns d and v differ in length: ${entries} and ${v.length} numbers`);
  if (segments > entries) throw new Error(`Column n lists ${segments} segments for ${entries} entries`);
  if (countryCount > segments) throw new Error(`Column countries lists ${countryCount} countries for ${segments} segments`);
  if (counts.length !== countryCount) throw new Error(`Column counts has ${counts.length} numbers for ${countryCount} countries`);

  const ids = [];
  const first = new Int32Array(countryCount + 1);
  for (let c = 0; c < countryCount; c++) {
    const id = countries[c];
    if (typeof id !== 'string') throw new Error(`Country ${c} has no id`);
    if (c > 0) {
      const order = compareCodePoints(ids[c - 1], id);
      if (order === 0) throw new Error(`Country ${show(id)} is listed twice`);
      if (order > 0) throw new Error(`The countries are not in ascending order: ${show(id)} follows ${show(ids[c - 1])}`);
    }
    const count = counts[c];
    if (!Number.isInteger(count) || count < 1) throw new Error(`Country ${show(id)} has an invalid number of segments`);
    if (count > segments - first[c]) throw new Error(`Column counts adds up to more than the ${segments} segments of column n`);
    ids.push(id);
    first[c + 1] = first[c] + count;
  }
  if (first[countryCount] !== segments) {
    throw new Error(`Column counts adds up to ${first[countryCount]} segments, column n lists ${segments}`);
  }

  const start = new Int32Array(segments + 1);
  for (let s = 0; s < segments; s++) {
    const size = n[s];
    if (!Number.isInteger(size) || size < 1) throw new Error(`Segment ${s} has an invalid number of entries`);
    if (size > entries - start[s]) throw new Error(`Column n adds up to more than the ${entries} entries of columns d and v`);
    start[s + 1] = start[s] + size;
  }
  if (start[segments] !== entries) throw new Error(`Column n adds up to ${start[segments]} entries, columns d and v have ${entries}`);

  const days = new Int32Array(entries);
  const values = new Int32Array(entries);
  let e = 0;
  for (let c = 0; c < countryCount; c++) {
    let firstDay = 0;         // of the segment in front, inside this country
    let firstValue = 0;       // no result is smaller than this, so a country's first segment is never out of order
    for (let s = first[c]; s < first[c + 1]; s++) {
      let day = d[e];
      let value = v[e];
      if (!Number.isInteger(day)) throw new Error(`Entry ${e} has no valid day`);
      if (s > first[c]) {
        if (day < 0) throw new Error(`Segment ${s} starts before the segment in front of it`);
        day += firstDay;
      }
      if (day < -LIMIT || day > LIMIT) throw new Error(`Entry ${e} has a day out of range`);
      if (!Number.isInteger(value) || value < 1) throw new Error(`Entry ${e} has no valid result`);
      if (value > LIMIT) throw new Error(`Entry ${e} has a result out of range`);
      // Whoever starts on the same day is ordered by that first result (and then by WCA id, which is not in here).
      if (day === firstDay && value < firstValue) throw new Error(`Segments ${s - 1} and ${s} are in the wrong order`);
      firstDay = day;
      firstValue = value;
      days[e] = day;
      values[e] = value;
      for (e++; e < start[s + 1]; e++) {
        const later = d[e];
        const gain = v[e];
        if (!Number.isInteger(later)) throw new Error(`Entry ${e} has no valid day`);
        if (later < 1) throw new Error(`Entry ${e} is not later than the entry before it`);
        day += later;
        if (day > LIMIT) throw new Error(`Entry ${e} has a day out of range`);
        if (!Number.isInteger(gain)) throw new Error(`Entry ${e} has no valid result`);
        if (gain < 1) throw new Error(`Entry ${e} does not improve on the entry before it`);
        value -= gain;
        if (value < 1) throw new Error(`Entry ${e} improves on the entry before it by more than its whole result`);
        days[e] = day;
        values[e] = value;
      }
    }
  }

  // The people with several segments. Each list ends at the latest when the countries run out, and
  // the lists end when the segments do, so there is no need to trust the lengths the file gives.
  const shared = new Uint8Array(segments);
  const lists = [];
  let people = segments;
  const listCount = same.length;
  for (let i = 0; i < listCount; i++) {
    const list = same[i];
    if (!Array.isArray(list)) throw new Error(`List ${i} of column same is not a list`);
    const size = list.length;
    if (size < 2) throw new Error(`List ${i} of column same has fewer than two segments`);
    const positions = [];
    let country = -1;
    for (let j = 0; j < size; j++) {
      const s = list[j];
      if (!Number.isInteger(s) || s < 0 || s >= segments) throw new Error(`List ${i} of column same points at an unknown segment`);
      if (j > 0 && s <= positions[j - 1]) throw new Error(`List ${i} of column same is not in ascending order`);
      if (shared[s]) throw new Error(`Segment ${s} is in two lists of column same`);
      // A segment is everything somebody did for one country, so two segments of one country are two people.
      const countryOfSegment = countThrough(first, s) - 1;
      if (countryOfSegment === country) throw new Error(`List ${i} of column same has two segments of one country`);
      country = countryOfSegment;
      shared[s] = 1;
      positions.push(s);
    }
    if (i > 0 && positions[0] < lists[i - 1][0]) throw new Error('The lists of column same are not in order');
    lists.push(positions);
    people -= positions.length - 1;
  }

  return { event, kind, countries: ids, segments, entries, people, first, start, d: days, v: values, shared, same: lists };
}

/**
 * Which part of a file belongs to a region: "world", a continent key such as "north-america" or the
 * ISO code of a country such as "PL". `meta` is the parsed data/meta.json; a country it does not
 * know counts for the world only.
 * Returns the value that placeOf and crossingDays take, { everyone, region, countries, same }:
 *   countries  the positions (in everyone.countries) of the countries of the region, ascending;
 *              empty when nobody from the region is in the file
 *   same       everyone.same cut down to the region: per person with several segments, those that count here
 * Work it out once per file and region and keep it.
 */
export function membersOf(everyone, meta, regionKey) {
  const inside = new Uint8Array(everyone.countries.length);
  const countries = [];
  everyone.countries.forEach((id, c) => {
    if (!regionKeysOfCountry(meta, id).includes(regionKey)) return;
    inside[c] = 1;
    countries.push(c);
  });
  const same = [];
  for (const list of everyone.same) {
    const here = list.filter((s) => inside[countThrough(everyone.first, s) - 1] === 1);
    if (here.length > 0) same.push(here);
  }
  return { everyone, region: regionKey, countries, same };
}

/** The columns of a file, after making sure that `members` was worked out for this very file. */
function columnsFor(everyone, members) {
  if (!members || members.everyone !== everyone) throw new Error('These members were worked out for another file');
  return everyone;
}

/** What a segment has reached at the end of `day`: the value of its last entry up to then, 0 before its first one. */
function bestOfSegment(start, d, v, s, day) {
  let e = start[s];
  if (!(d[e] <= day)) return 0;
  // Most questions are about a recent day, by which most people have long set their latest best: look there first.
  const last = start[s + 1] - 1;
  if (d[last] <= day) return v[last];
  while (d[e + 1] <= day) e++;                // stops before that last entry, which comes too late
  return v[e];
}

/** The first day on which a segment is better than `value`, Infinity when it never is. */
function crossingOfSegment(start, d, v, s, value) {
  let e = start[s + 1] - 1;
  if (!(v[e] < value)) return Infinity;       // the last entry is the best one
  e = start[s];
  while (!(v[e] < value)) e++;                // stops at that last entry at the latest
  return d[e];
}

/**
 * Where a result stands in a region at the end of `day`.
 * Returns { better, equal, total }, counted among the people who have at least one entry in the
 * region by then: how many have a best smaller than `value`, how many exactly `value`, and how many
 * there are altogether. The place of `value` is better + 1, shared with `equal` people.
 * `value` is a raw WCA value (see parseResult) and need not occur in the file.
 * One pass over the entries of the region up to `day`: fast enough to follow a date slider.
 */
export function placeOf(everyone, members, day, value) {
  const { first, start, d, v, shared } = columnsFor(everyone, members);
  let better = 0;
  let equal = 0;
  let total = 0;
  for (const c of members.countries) {
    for (let s = first[c]; s < first[c + 1]; s++) {
      const best = bestOfSegment(start, d, v, s, day);
      if (best === 0) break;              // ordered by first day: nobody further down has a result yet either
      if (shared[s] === 1) continue;      // counted below, together with the other segments of that person
      total++;
      // Added as numbers: an "if" per person would be a coin toss that the processor keeps losing.
      better += +(best < value);
      equal += +(best === value);
    }
  }
  for (const list of members.same) {
    let best = 0;
    for (const s of list) {
      const here = bestOfSegment(start, d, v, s, day);
      if (here !== 0 && (best === 0 || here < best)) best = here;
    }
    if (best === 0) continue;
    total++;
    better += +(best < value);
    equal += +(best === value);
  }
  return { better, equal, total };
}

/**
 * When a result was overtaken in a region, person by person.
 * Returns an ascending Int32Array with one day per person who ever was better than `value` there:
 * the first day on which their best in the region was smaller than `value`.
 * So the place of `value` on day D is 1 + the number of elements <= D (countThrough in engine.js
 * counts them), and `value` leaves the top K on the day at index K - 1 - if there is one.
 */
export function crossingDays(everyone, members, value) {
  const { first, start, d, v, shared } = columnsFor(everyone, members);
  let room = 0;
  for (const c of members.countries) room += first[c + 1] - first[c];
  const days = new Int32Array(room);
  let count = 0;
  for (const c of members.countries) {
    for (let s = first[c]; s < first[c + 1]; s++) {
      if (shared[s] === 1) continue;
      const day = crossingOfSegment(start, d, v, s, value);
      if (day !== Infinity) days[count++] = day;
    }
  }
  for (const list of members.same) {
    let day = Infinity;
    for (const s of list) day = Math.min(day, crossingOfSegment(start, d, v, s, value));
    if (day !== Infinity) days[count++] = day;
  }
  return days.slice(0, count).sort();
}

/**
 * Where several results of one person stand, each on a day of its own: what placeOf says of them, in one pass
 * over the file instead of three per result.
 * `points` are [{ day, value, country }, ...] in ascending order of their days: a result, the day it is placed
 * on and the WCA id of the country the person stood for then. `meta` is the parsed data/meta.json.
 * Returns { world, continent, country }, each with one number per point: how many people had a smaller best at
 * the end of that day in the world, in the continent of that country and in that country (one less than the
 * place). The number is -1 where meta.json knows no such region for the country of the point.
 */
export function placesAt(everyone, meta, points) {
  const { countries, first, start, d, v, shared, same } = everyone;
  // The continent and the region key of a country, as regionKeysOfCountry has them ('' for none).
  const regionsOf = (id) => {
    const info = meta && meta.countries ? meta.countries[id] : null;
    return info ? [info[2] || '', info[1] || ''] : ['', ''];
  };
  const size = points.length;
  const days = Int32Array.from(points, (point) => point.day);
  const values = Int32Array.from(points, (point) => point.value);
  const asked = points.map((point) => regionsOf(point.country));
  const world = new Int32Array(size);
  const continent = Int32Array.from(asked, (regions) => (regions[0] ? 0 : -1));
  const country = Int32Array.from(asked, (regions) => (regions[1] ? 0 : -1));
  let worst = 0;                        // the largest of the results: whoever never gets below it is never ahead
  for (let e = 0; e < size; e++) if (values[e] > worst) worst = values[e];

  const inContinent = new Uint8Array(size);       // per point: 1 when the country at hand is in its continent
  const inCountry = new Uint8Array(size);
  for (let c = 0; c < countries.length; c++) {
    const [continentKey, countryKey] = regionsOf(countries[c]);
    for (let e = 0; e < size; e++) {
      inContinent[e] = +(continentKey !== '' && asked[e][0] === continentKey);
      inCountry[e] = +(countryKey !== '' && asked[e][1] === countryKey);
    }
    let from = 0;                       // the first point that a segment has a result by: they are ordered by first day
    for (let s = first[c]; s < first[c + 1] && from < size; s++) {
      const begin = start[s];
      const end = start[s + 1];
      while (from < size && days[from] < d[begin]) from++;
      if (shared[s] === 1 || !(v[end - 1] < worst)) continue;     // (the people with several segments follow below)
      let entry = begin;
      for (let e = from; e < size; e++) {
        while (entry + 1 < end && d[entry + 1] <= days[e]) entry++;
        if (v[entry] < values[e]) {
          world[e]++;
          continent[e] += inContinent[e];
          country[e] += inCountry[e];
        }
      }
    }
  }
  for (const list of same) {
    const regions = list.map((s) => regionsOf(countries[countThrough(first, s) - 1]));
    for (let e = 0; e < size; e++) {
      let all = 0;
      let near = 0;
      let home = 0;
      list.forEach((s, at) => {
        const here = bestOfSegment(start, d, v, s, days[e]);
        if (here === 0) return;
        if (all === 0 || here < all) all = here;
        if (asked[e][0] !== '' && regions[at][0] === asked[e][0] && (near === 0 || here < near)) near = here;
        if (asked[e][1] !== '' && regions[at][1] === asked[e][1] && (home === 0 || here < home)) home = here;
      });
      world[e] += +(all !== 0 && all < values[e]);
      continent[e] += +(near !== 0 && near < values[e]);
      country[e] += +(home !== 0 && home < values[e]);
    }
  }
  return { world, continent, country };
}

// What follows turns a result as somebody types it into the raw value that the functions above take.

const MAX_TYPED = 40;                       // no result is that long; whatever is longer is not looked at
const MAX_TIME = 100 * 60 * 60 * 100 - 1;   // 99:59:59.99
const MAX_MULTI_SECONDS = 99998;            // the multi-blind code has five digits for the time, and 99999 means "unknown"

// What a typed time is made of: [[hours:]minutes:]seconds[.decimals]
const CLOCK = /^(?:(?:([0-9]+):)?([0-9]+):)?([0-9]+)(?:\.([0-9]+))?$/;
const MOVES = /^([0-9]+)(?:\.([0-9]+))?$/;
const SCORE = /^([0-9]+)\/([0-9]+)(?:\s+(.+))?$/;

/**
 * Reads a typed time. Returns { seconds, decimals, colons } - whole seconds, the decimals as typed ('' without) and
 * the number of colons - or { problem }: 'shape' when it is no time at all, 'digits' when a part after a colon does
 * not have two digits ("1:2" could be 1:02 or 1:20), 'sixty' when such a part is 60 or more.
 */
function readClock(typed) {
  const match = CLOCK.exec(typed);
  if (!match) return { problem: 'shape' };
  const [, hours, minutes, seconds, decimals = ''] = match;
  let afterColon = [];
  if (hours !== undefined) afterColon = [minutes, seconds];
  else if (minutes !== undefined) afterColon = [seconds];
  if (afterColon.some((part) => part.length !== 2)) return { problem: 'digits' };
  if (afterColon.some((part) => Number(part) >= 60)) return { problem: 'sixty' };
  return { seconds: (Number(hours || 0) * 60 + Number(minutes || 0)) * 60 + Number(seconds), decimals, colons: afterColon.length };
}

/** A time, as hundredths of a second: "7.5" is 750 and "1:02:04.12" is 372412. */
function parseTime(typed) {
  const clock = readClock(typed);
  if (clock.problem === 'shape') return { error: 'Write a time like 7.50 or 1:23.45.' };
  if (clock.problem === 'digits') return { error: 'Write two digits after a colon, like 1:02.30.' };
  if (clock.problem === 'sixty') return { error: 'After a colon, write a number below 60, like 1:59.99.' };
  if (clock.decimals.length > 2) return { error: 'Write a time with two decimals at most, like 7.50.' };
  const value = clock.seconds * 100 + Number(clock.decimals.padEnd(2, '0'));
  if (value === 0) return { error: 'Write a time greater than zero.' };
  if (value > MAX_TIME) return { error: 'Write a time below 100 hours.' };
  return { value };
}

/** A number of moves: "24" is 24 as a single, and "25.33" is 2533 as a mean of three. */
function parseMoves(typed, kind) {
  const match = MOVES.exec(typed);
  if (kind !== 'average') {
    if (!match) return { error: 'Write a number of moves like 24.' };
    if (match[2] !== undefined) return { error: 'Write a whole number of moves, like 24.' };
    const moves = Number(match[1]);
    if (moves < 1 || moves > 999) return { error: 'Write a number of moves from 1 to 999.' };
    return { value: moves };
  }
  if (!match) return { error: 'Write a number of moves like 25.33.' };
  const decimals = match[2] || '';
  if (decimals.length > 2) return { error: 'Write a number of moves with two decimals at most, like 25.33.' };
  const value = Number(match[1]) * 100 + Number(decimals.padEnd(2, '0'));      // a mean is stored x 100
  if (value === 0) return { error: 'Write a number of moves greater than zero.' };
  if (value > 99999) return { error: 'Write a number of moves below 1000.' };
  return { value };
}

/** A multi-blind result: "12/13 58:21" is 880350101 (11 points in 3501 seconds, 1 cube missed). */
function parseMulti(typed) {
  const match = SCORE.exec(typed);
  if (!match) return { error: 'Write the cubes solved, the cubes attempted and the time, like 12/13 58:21.' };
  const solved = Number(match[1]);
  const attempted = Number(match[2]);
  if (attempted < 2 || attempted > 99) return { error: 'Write between 2 and 99 cubes attempted, like 12/13 58:21.' };
  if (solved > attempted) return { error: 'Write the cubes solved before the cubes attempted, like 12/13 58:21.' };
  const missed = attempted - solved;
  // Fewer cubes solved than missed is no result at all (and that rules out 0 solved, too).
  if (solved < missed) return { error: 'Write a result with at least half of the cubes solved, like 12/13 58:21.' };
  if (match[3] === undefined) return { error: 'Add the time, like 12/13 58:21.' };
  const clock = readClock(match[3]);
  if (clock.problem === 'digits') return { error: 'Write two digits after a colon, like 12/13 58:07.' };
  if (clock.problem === 'sixty') return { error: 'After a colon, write a number below 60, like 12/13 58:21.' };
  if (clock.problem || clock.colons === 0 || clock.decimals !== '') {
    return { error: 'Write the time in minutes and whole seconds, like 12/13 58:21.' };
  }
  if (clock.seconds === 0) return { error: 'Write a time greater than zero.' };
  if (clock.seconds > MAX_MULTI_SECONDS) return { error: 'Write a time of at most 27:46:38.' };
  // New style 0DDTTTTTMM: DD = 99 - (solved - missed), TTTTT = seconds, MM = missed (see decodeMulti in format.js).
  return { value: (99 - (solved - missed)) * 10000000 + clock.seconds * 100 + missed };
}

/**
 * Reads what a visitor typed into the raw WCA value that placeOf and crossingDays take.
 * @param {string} text    as typed; white space around it is ignored and a decimal comma reads as a point
 * @param {string} format  the event's format in meta.json: "time" | "number" | "multi"
 * @param {string} kind    "single" | "average"
 * Returns { value } or { error }; `error` is one sentence for the visitor that says what is expected.
 *   time    seconds or minutes:seconds or hours:minutes:seconds, with up to two decimals:
 *           7.5 (which is 7.50), 83.45 (which is 1:23.45), 1:23, 1:23.45, 1:02:03.45
 *   number  moves: a whole number for a single (24), up to two decimals for a mean (25.33)
 *   multi   solved/attempted and the time in whole seconds: 12/13 58:21, 12/13 1:02:03
 * Whatever formatResult in format.js prints for a value that comes out of here reads back as that value.
 */
export function parseResult(text, format, kind) {
  let typed = typeof text === 'string' ? text.trim() : '';
  if (typed.length > MAX_TYPED) typed = '';
  typed = typed.replace(',', '.');            // the first comma only: no result has two decimal marks
  if (format === 'number') return parseMoves(typed, kind);
  if (format === 'multi') return parseMulti(typed);
  return parseTime(typed);
}

/** An example of what parseResult reads, for the placeholder of the field: "7.50 or 1:23.45". */
export function resultHint(format, kind) {
  if (format === 'number') return kind === 'average' ? '25.33' : '24';
  if (format === 'multi') return '12/13 58:21';
  return '7.50 or 1:23.45';
}
