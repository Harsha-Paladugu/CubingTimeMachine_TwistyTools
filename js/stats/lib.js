// Cubing Time Machine – what the statistics do over and over: lists with places, rows by person, lines of
// attempts, weeks, records. js/stats/data.js says what the view `d` of a day holds. No DOM access.

import { MS_PER_DAY, startOfYear } from '../core/dates.js';
import { DNF } from '../core/rolling.js';

export const LIMIT = 100;         // how many rows a list has unless it is asked for more

/** Names in order whatever their accents and capitals. */
export const collator = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true });

/** For top(): rows of countries that share a place, by the names of the countries. */
export const byCountryName = (d) => (a, b) => collator.compare(d.countries[a.country].name, d.countries[b.country].name);

/**
 * Put rows in order, give them places and keep the first `limit`.
 *
 * `by` names what decides the place: keys of a row, the most important first, with '-' in front of a key
 * whose larger values come first (['-gold', '-silver', '-bronze'], ['value']). Rows that are equal in all of
 * them share a place, and the next row has the place it would have had without sharing: 1, 2, 2, 4.
 * `then(a, b)` puts the rows of one place in order; without it they stay as they came.
 *
 * Everybody who shares the last place is kept - unless that makes the list over twice as long as asked for:
 * then it ends at `limit`, and `tied` of the list that comes back says how many more share its last place.
 * Returns the rows, each with `rank` added.
 */
export function top(rows, { by, then = null, limit = LIMIT }) {
  const keys = by.map((key) => (key.startsWith('-') ? [key.slice(1), -1] : [key, 1]));
  const order = (a, b) => {
    for (const [key, sign] of keys) {
      if (a[key] !== b[key]) return (a[key] < b[key] ? -1 : 1) * sign;
    }
    return 0;
  };
  const sorted = rows.slice().sort((a, b) => order(a, b) || (then ? then(a, b) : 0));
  let rank = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0 || order(sorted[i - 1], sorted[i]) !== 0) rank = i + 1;
    sorted[i].rank = rank;
  }
  if (sorted.length <= limit) return Object.assign(sorted, { tied: 0 });
  let end = limit;
  while (end < sorted.length && sorted[end].rank === sorted[limit - 1].rank) end++;
  const kept = end <= 2 * limit ? end : limit;
  return Object.assign(sorted.slice(0, kept), { tied: end - kept });
}

/**
 * The rows that can still make a list of the `limit` smallest numbers. `value(i)` is the number row i < rows is
 * listed by, NaN for a row that is left out. Returns the rows whose number is at most the `limit`-th smallest,
 * in no order: with millions of rows only these need a row of the list made of them.
 */
export function smallestRows(rows, value, limit) {
  const found = [];
  let bound = Infinity;
  let room = 4 * limit;
  // Keep the best `limit` and what is equal to the last of them: only what is as good can still make the list.
  const cut = () => {
    if (found.length <= limit) return;
    found.sort((a, b) => value(a) - value(b));
    bound = value(found[limit - 1]);
    let end = limit;
    while (end < found.length && value(found[end]) === bound) end++;
    found.length = end;
    room = Math.max(4 * limit, 2 * end);
  };
  for (let i = 0; i < rows; i++) {
    if (!(value(i) <= bound)) continue;
    found.push(i);
    if (found.length > room) cut();
  }
  cut();
  return found;
}

/**
 * The people with the largest numbers. `counts` has a number per person; listed are those with at least `min`
 * who belong to the region the options `o` ask for. Returns rows { rank, person, [key]: the number }; `more(person)`
 * may give further fields for a row that made the list.
 */
export function topPeople(d, counts, o, { key = 'count', min = 1, more = null, smallest = false } = {}) {
  const mask = d.inRegion(o.region);
  const limit = o.limit || LIMIT;
  // Only the best can make the list: find the number that the last of them has, then make rows of those.
  const values = new Float64Array(counts.length);
  let found = 0;
  for (let person = 0; person < counts.length; person++) {
    if (counts[person] >= min && (!mask || mask[person])) values[found++] = counts[person];
  }
  const sorted = values.subarray(0, found).sort();
  const last = found > limit ? sorted[smallest ? limit - 1 : found - limit] : null;
  const rows = [];
  for (let person = 0; person < counts.length; person++) {
    const value = counts[person];
    if (value < min || (mask && !mask[person])) continue;
    if (last !== null && (smallest ? value > last : value < last)) continue;
    rows.push({ person, [key]: value });
  }
  const list = top(rows, { by: [smallest ? key : `-${key}`], then: (a, b) => a.person - b.person, limit });
  if (more) for (const row of list) Object.assign(row, more(row.person));
  return list;
}

/**
 * Rows by owner. `owner[i]` is who row i < rows belongs to, a number below `owners`. Returns { order, from }:
 * the rows of owner p are order[from[p] .. from[p + 1]), in the order they have in the table - which is by day.
 */
export function groupRows(owner, rows, owners) {
  const from = new Int32Array(owners + 1);
  for (let i = 0; i < rows; i++) from[owner[i] + 1]++;
  for (let p = 0; p < owners; p++) from[p + 1] += from[p];
  const next = from.slice(0, owners);
  const order = new Int32Array(rows);
  for (let i = 0; i < rows; i++) order[next[owner[i]]++] = i;
  return { order, from };
}

/**
 * The attempts of everybody in a table by its day, each person's in one line: { order, from, apart, fill }.
 *   order, from          the rows by person (groupRows): those of person p are order[from[p] .. from[p + 1])
 *   apart                per row: 1 in a head-to-head final, whose attempts are in no line
 *   fill(person, line)   writes the line of a person into line.solves[0 .. line.count): their attempts in the
 *                        order of their rows, attempt 1 to 5 - a solved one as its value, a DNF as DNF of
 *                        js/core/rolling.js, and none for one that was not started (DNS) or is not there.
 *                        `line` is { solves: an Int32Array, count } and serves one person after the other: a
 *                        `solves` without room for five attempts per row gives way to one with room for ten
 * Needs 'person' and 'attempts'.
 */
export function attemptLines(d, t) {
  const { order, from } = groupRows(t.person, t.rows, d.people);
  const apart = new Uint8Array(t.rows);
  for (let r = 0; r < t.rounds.count; r++) {
    if (d.formats[t.rounds.format[r]].id === 'h') apart.fill(1, t.rounds.from[r], t.rounds.from[r + 1]);
  }
  const { attempts } = t;
  const fill = (person, line) => {
    const rows = from[person + 1] - from[person];
    if (line.solves.length < 5 * rows) line.solves = new Int32Array(10 * rows);
    const { solves } = line;
    let count = 0;
    for (let at = from[person]; at < from[person + 1]; at++) {
      const row = order[at];
      if (apart[row]) continue;
      for (let k = 0; k < 5; k++) {
        const value = attempts[k][row];
        if (value > 0 || value === -1) solves[count++] = value > 0 ? value : DNF;
      }
    }
    line.count = count;
  };
  return { order, from, apart, fill };
}

/**
 * The days a choice of a year stands for, as [the first, the one after the last]: every day unless a year is
 * chosen ('all' of anyYearChoices of run.js, or a statistic without the choice). A competition belongs to the
 * year of its last day.
 */
export const yearSpan = (year) => (typeof year === 'number' ? [startOfYear(year), startOfYear(year + 1)] : [-Infinity, Infinity]);

/** The week a day is in, Monday to Sunday: a number that grows by one from week to week. */
export const weekOf = (day) => Math.floor((day + 3) / 7);
/** The Monday that week begins with. */
export const mondayOf = (week) => week * 7 - 3;
/** The month a day is in: twelve times the year plus the month from 0. */
export function monthOf(day) {
  const date = new Date(day * MS_PER_DAY);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

/** How far a record reaches, by its marker: 'world', 'continent', 'country' or '' for no record. */
export function recordLevel(marker) {
  if (!marker) return '';
  return marker === 'WR' ? 'world' : marker === 'NR' ? 'country' : 'continent';
}

/** Per marker of d.markers: 3 for a world record, 2 for a continental one, 1 for a national one, 0 for none. */
export function recordLevels(d) {
  return Uint8Array.from(d.markers, (marker) => ({ world: 3, continent: 2, country: 1, '': 0 })[recordLevel(marker)]);
}

/**
 * Call each(row, kind, level) for every record of a table by its day, in the order of the table: kind is
 * 'single' or 'average', level 3 for a world record, 2 for a continental and 1 for a national one. A record is
 * named once, as what reaches furthest: the WCA marks a world record as that and nothing else.
 */
export function eachRecord(d, t, each) {
  const levels = recordLevels(d);
  const { row, single, average, count } = t.marks;
  for (let m = 0; m < count; m++) {
    if (levels[single[m]]) each(row[m], 'single', levels[single[m]]);
    if (levels[average[m]]) each(row[m], 'average', levels[average[m]]);
  }
}

/**
 * Per competition: how many records were set there by the day in the tables of the view, singles and
 * averages together: { world, continent, country }, each record counted once (see eachRecord).
 */
export function recordsByCompetition(d) {
  const out = { world: new Int32Array(d.comps.count), continent: new Int32Array(d.comps.count), country: new Int32Array(d.comps.count) };
  const lists = [null, out.country, out.continent, out.world];
  for (const t of d.tables) {
    const { comp } = t;
    eachRecord(d, t, (row, _kind, level) => { lists[level][comp[row]]++; });
  }
  return out;
}

/** Per competition: 1 when it is a championship of the type: 'world', a continent's ('_Europe') or a country's code. */
export function championshipsOf(d, type = 'world') {
  const out = new Uint8Array(d.comps.count);
  for (const [comp, kind] of d.championships) if (kind === type) out[comp] = 1;
  return out;
}

/**
 * Per person: their best result of a kind ('single' or 'average') in a table by its day, 0 for those who
 * have none. Smaller is better in every event. Needs 'person' and 'best' or 'average'.
 */
export function personalBests(d, t, kind = 'single') {
  const values = kind === 'average' ? t.average : t.best;
  const { person, rows } = t;
  const out = new Int32Array(d.people);
  for (let i = 0; i < rows; i++) {
    const value = values[i];
    if (value > 0 && (out[person[i]] === 0 || value < out[person[i]])) out[person[i]] = value;
  }
  return out;
}

/**
 * Places among numbers of which the smaller is the better: { rank, count }. rank[i] is the place of entry i
 * (1, 2, 2, 4) among the entries above 0 that `mask` lets count (all of them without one), and 0 for the
 * others; count is how many have a place. With the bests of personalBests and d.inRegion(key) these are the
 * ranks of a region.
 */
export function ranks(values, mask = null) {
  let count = 0;
  for (let i = 0; i < values.length; i++) if (values[i] > 0 && (!mask || mask[i])) count++;
  const order = new Int32Array(count);
  for (let i = 0, at = 0; i < values.length; i++) if (values[i] > 0 && (!mask || mask[i])) order[at++] = i;
  order.sort((a, b) => values[a] - values[b]);
  const rank = new Int32Array(values.length);
  for (let at = 0; at < count; at++) {
    rank[order[at]] = at > 0 && values[order[at]] === values[order[at - 1]] ? rank[order[at - 1]] : at + 1;
  }
  return { rank, count };
}

/** Per person: the first row of d.visits that is theirs by the day (their first competition), -1 for nobody's. */
export function firstVisits(d) {
  const { person, rows } = d.visits;
  const out = new Int32Array(d.people).fill(-1);
  for (let i = rows - 1; i >= 0; i--) out[person[i]] = i;
  return out;
}

/**
 * Call each(from, to, comp, r) for every final of a table by its day: from .. to are the rows of the final,
 * comp is the competition and r the number of the round in t.rounds. Two dual rounds that end with the final
 * are given as one final, from the first row of the first round on: everybody has their place on the row
 * with their better result and none (0) on the other one, so the rows do not come by place there. Go
 * through all of them, and count somebody as taking part by the row that has a place.
 */
export function eachFinal(d, t, each) {
  const { type, from, comp, dual, count } = t.rounds;
  for (let r = 0; r < count; r++) {
    if (d.roundTypes[type[r]].final) each(from[dual[r] === 2 ? r - 1 : r], from[r + 1], comp[r], r);
  }
}

/** True when row i of a final won a medal: one of the first three places, with a successful result. */
export const medalled = (t, i) => t.pos[i] >= 1 && t.pos[i] <= 3 && (t.ok[i] & 1) === 1;

/** What the notes of a statistic say that goes through somebody's attempts one after the other. */
export const ATTEMPT_ORDER = 'Attempts are lined up by competition (by last day), round and attempt order, skipping unstarted attempts (DNS) and head-to-head finals.';

/** What the notes of a statistic about medals or finals say about dual rounds. */
export const DUAL_ROUNDS = 'Dual rounds are 2 rounds ranked together by each person’s better result, and places and medals follow that ranking.'
  + ' About 1 in 50 dual rounds is not detected.';

/** The events that are still held, of those a view has. */
export const currentEvents = (d) => d.events.filter((event) => !event.retired);
