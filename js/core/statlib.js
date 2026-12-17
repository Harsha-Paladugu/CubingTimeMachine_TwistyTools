// Cubing Time Machine – the arithmetic of the further statistics. No DOM access; tests/statlib.test.mjs tests it.
// "Table" is a table of a ranking or records file as js/core/engine.js prepares it (columns p, v, k, c, m, d; the rows
// in the order of their days), "everyone" an everyone file as js/core/lookup.js prepares it.

import { countThrough, lowerBound, timelineOf } from './engine.js';
import { countryAt } from './person.js';

// ───────────────────────── head-to-head ─────────────────────────

/**
 * Two lists of personal bests (day, value, day, value, ...) against each other, up to and including `lastDay`.
 * Returns null when one of them has no result by then, else
 *   { from, a, b, level, changes }
 *     from      the first day both had a result
 *     a, b      the days each of them was ahead; level: the days they were level
 *     changes   [{ day, lead, a, b }]: the first day and every day the lead changed ("a", "b" or "level"),
 *               with the bests of both at the end of that day
 */
export function compareBests(listA, listB, lastDay) {
  if (listA.length === 0 || listB.length === 0) return null;
  const from = Math.max(listA[0], listB[0]);
  if (from > lastDay) return null;
  const days = new Set([from]);
  for (const list of [listA, listB]) for (let i = 0; i < list.length; i += 2) if (list[i] > from && list[i] <= lastDay) days.add(list[i]);
  const ordered = Array.from(days).sort((x, y) => x - y);
  const valueAt = (list, day) => {
    let value = list[1];
    for (let i = 0; i < list.length && list[i] <= day; i += 2) value = list[i + 1];
    return value;
  };
  const result = { from, a: 0, b: 0, level: 0, changes: [] };
  let lead = '';
  ordered.forEach((day, index) => {
    const a = valueAt(listA, day);
    const b = valueAt(listB, day);
    const now = a < b ? 'a' : b < a ? 'b' : 'level';
    if (now !== lead) result.changes.push({ day, lead: now, a, b });
    lead = now;
    result[now] += (index + 1 < ordered.length ? ordered[index + 1] : lastDay + 1) - day;
  });
  return result;
}

// ───────────────────────── sub-X clubs ─────────────────────────

/**
 * The first people under a barrier, from a ranking table: the rows with which each of them got there, in the
 * order of the days, up to `day` and at most `size` of them. The table only has the results that stood in its
 * list when they were set, which is why the answer is right for as many people as that list is long.
 */
export function clubMembers(table, barrier, day, size) {
  const seen = new Set();
  const rows = [];
  for (let i = 0; i < table.n && table.d[i] <= day && rows.length < size; i++) {
    if (table.v[i] < barrier && !seen.has(table.p[i])) {
      seen.add(table.p[i]);
      rows.push(i);
    }
  }
  return rows;
}

/** The growth of a club for a chart: [[day, members], ...] from the days its members got in, thinned out. */
export function clubGrowth(crossing, day, points = 300) {
  const count = countThrough(crossing, day);
  const step = Math.max(1, Math.floor(count / points));
  const growth = [];
  for (let i = 0; i < count; i += step) growth.push([crossing[i], i + 1]);
  if (count > 0 && growth[growth.length - 1][1] !== count) growth.push([crossing[count - 1], count]);
  return growth;
}

// ───────────────────────── sum of ranks ─────────────────────────

/** The events that count on a day: held by then, and for a retired event until its last result. */
export function activeEvents(meta, kind, day) {
  return meta.events.filter((event) => event[kind] && Number.isInteger(event[kind].firstDay) && event[kind].firstDay <= day
    && !(event.retired && event.lastResultDay < day) && event.everyone && Object.hasOwn(event.everyone, kind));
}

/**
 * Everybody's best in one event at the end of a day, by the number of the person.
 *   owners    whose every segment of the everyone file is (see scripts/person_profiles.py); -1 for nobody known
 *   members   the part of the file that belongs to a region (membersOf of js/core/lookup.js)
 * Returns { best, others }: best[number] is the result (0 for none), `others` the results of people without a number.
 */
export function bestsOf(everyone, owners, members, day, personCount) {
  const { first, start, d, v } = everyone;
  const best = new Int32Array(personCount);
  const others = [];
  for (const country of members.countries) {
    for (let s = first[country]; s < first[country + 1]; s++) {
      let e = start[s];
      const end = start[s + 1];
      if (e >= end || d[e] > day) continue;
      while (e + 1 < end && d[e + 1] <= day) e++;
      const who = owners[s];
      if (who < 0 || who >= personCount) others.push(v[e]);
      else if (best[who] === 0 || v[e] < best[who]) best[who] = v[e];
    }
  }
  return { best, others };
}

/**
 * The sum of ranks. `events` is one { best, others } of bestsOf per event. Somebody without a result in an event
 * gets the rank after its last person. Returns { rows, total, worst, mine }:
 *   rows    the first `top` people (more when the last place is shared): { who, place, sum, ranks }, where
 *           ranks[i] is the rank in event i, or null where `worst[i]` was counted instead
 *   total   how many people have a result in at least one of the events
 *   mine    { place, sum } of the person with the number `whom`, or null when they have no result (or none was asked for)
 */
export function sumOfRanks(events, personCount, top, whom = -1) {
  const off = new Float64Array(personCount);
  const listed = new Uint8Array(personCount);
  const ordered = [];
  let penalty = 0;
  for (const { best, others } of events) {
    const values = others.slice();
    for (let who = 0; who < personCount; who++) if (best[who] > 0) values.push(best[who]);
    const sorted = Float64Array.from(values).sort();
    ordered.push(sorted);
    penalty += sorted.length + 1;
    for (let who = 0; who < personCount; who++) {
      if (best[who] > 0) {
        off[who] += lowerBound(sorted, best[who]) + 1 - (sorted.length + 1);
        listed[who] = 1;
      }
    }
  }
  const people = [];
  for (let who = 0; who < personCount; who++) if (listed[who]) people.push(who);
  people.sort((x, y) => off[x] - off[y] || x - y);
  const rows = [];
  for (let i = 0; i < people.length; i++) {
    const who = people[i];
    const place = i > 0 && off[who] === off[people[i - 1]] ? rows[i - 1].place : i + 1;
    if (place > top) break;
    rows.push({ who, place, sum: penalty + off[who], ranks: events.map(({ best }, e) => (best[who] > 0 ? lowerBound(ordered[e], best[who]) + 1 : null)) });
  }
  // Somebody in particular (`whom`, the number of a person): their sum and place, also when they are not among the first.
  let mine = null;
  if (whom >= 0 && whom < personCount && listed[whom]) {
    let ahead = 0;
    for (const who of people) if (off[who] < off[whom]) ahead++;
    mine = { place: ahead + 1, sum: penalty + off[whom] };
  }
  return { rows, total: people.length, worst: ordered.map((sorted) => sorted.length + 1), mine };
}

// ───────────────────────── records ─────────────────────────

/**
 * The records of a table that stand at the end of `day`, with the day each of them was beaten afterwards.
 * `standing` is the answer of recordsAt (js/core/stats.js), `regionsOfCountry` what it was asked with.
 * Returns Map(region key -> day), without the regions whose record still stands at the end of the table.
 */
export function beatenAfter(table, regionsOfCountry, standing, day) {
  const beaten = new Map();
  for (let i = countThrough(table.d, day); i < table.n; i++) {
    for (const key of regionsOfCountry[table.k[i]]) {
      const record = standing.get(key);
      if (record && !beaten.has(key) && table.v[i] < record.value) beaten.set(key, table.d[i]);
    }
  }
  return beaten;
}

/**
 * Every time a record of one of the regions `wanted(key)` was beaten, from a records table.
 * Returns [{ day, key, value, previous, row }] in the order of the days; `previous` is undefined for the first
 * result of a region. A record that was only equalled is not in the list, and of several results that beat the
 * same record on one day only the best is.
 */
export function recordsBeaten(table, regionsOfCountry, wanted) {
  const best = new Map();
  const found = [];
  const last = new Map();       // "key" -> position in `found` of its entry of the current day
  for (let i = 0; i < table.n; i++) {
    for (const key of regionsOfCountry[table.k[i]]) {
      if (!wanted(key)) continue;
      const standing = best.get(key);
      if (standing !== undefined && table.v[i] >= standing.value) continue;
      const sameDay = standing !== undefined && standing.day === table.d[i] ? last.get(key) : undefined;
      const entry = { day: table.d[i], key, value: table.v[i], previous: sameDay === undefined ? standing?.value : found[sameDay].previous, row: i };
      if (sameDay === undefined) {
        last.set(key, found.length);
        found.push(entry);
      } else {
        found[sameDay] = entry;
      }
      best.set(key, { value: table.v[i], day: table.d[i] });
    }
  }
  return found;
}

/** What a record of the world or of a continent is called for short. */
export const RECORD_CODES = { world: 'WR', africa: 'AfR', asia: 'AsR', europe: 'ER', 'north-america': 'NAR', oceania: 'OcR', 'south-america': 'SAR' };

/**
 * The records of the regions `wanted(key)` in every event: recordsBeaten for the single and the average of each
 * file of records (`files[i]` belongs to `events[i]`). A result that was the record of the world is not listed
 * again as the record of its continent. `regionsOf(country id)` gives the keys of the regions of a country.
 * Returns [{ day, key, value, previous, row, event, kind, file, table }], event by event.
 */
export function recordsSet(events, files, regionsOf, wanted) {
  const found = [];
  files.forEach((file, at) => {
    const regions = file.countries.map(regionsOf);
    for (const kind of ['single', 'average']) {
      const table = file[kind];
      if (!table) continue;
      const taken = new Set();
      const worldFirst = (hit) => (hit.key === 'world' ? 0 : 1);
      for (const hit of recordsBeaten(table, regions, wanted).sort((x, y) => worldFirst(x) - worldFirst(y))) {
        if (taken.has(hit.row)) continue;
        taken.add(hit.row);
        found.push({ ...hit, event: events[at], kind, file, table });
      }
    }
  });
  return found;
}

/** The round barrier a time went under for the first time, as a value ("5.00" for 4.90 after 5.25); 0 for none. */
export function barrierBroken(previous, value) {
  if (!(previous > value)) return 0;
  // Whole seconds up to 20 seconds, tens of seconds up to ten minutes, whole minutes beyond.
  const unit = value < 2000 ? 100 : value < 60000 ? 1000 : 6000;
  const barrier = (Math.floor(value / unit) + 1) * unit;       // the smallest round value above the new record
  return previous >= barrier ? barrier : 0;
}

// ───────────────────────── a competition, looked back at ─────────────────────────

/** The people on the first three places of a psych sheet (rows of sheetOf in js/core/psych.js), by place and seed. */
export function podiumOf(rows) {
  return rows.filter((row) => row.finished >= 1 && row.finished <= 3).sort((x, y) => x.finished - y.finished || x.seed - y.seed);
}

/** The people who finished the most places above their seed: at most `count` of them, the biggest climb first. */
export function climbsOf(rows, count) {
  return rows.filter((row) => row.seed > 0 && row.finished > 0 && row.seed - row.finished > 0)
    .sort((x, y) => (y.seed - y.finished) - (x.seed - x.finished) || x.finished - y.finished).slice(0, count);
}

/** The rows of a records table that were set at one competition and that the WCA marked as a record. */
export function recordsSetAt(file, kind, competitionId) {
  const table = file[kind];
  const rows = [];
  if (!table) return rows;
  for (let i = 0; i < table.n; i++) {
    if (file.comps[table.c[i]][0] === competitionId && file.markers[table.m[i]] !== '') rows.push(i);
  }
  return rows;
}

// ───────────────────────── how often under a barrier ─────────────────────────

/**
 * Read a fast file (data/<event>/fast.<kind>.json, see scripts/person_profiles.py): the fastest results of an
 * event one by one, in the order of their days. Returns { limit, persons, n, p, v, d } with the days in full;
 * every result better than `limit` is in the file (0: all results there are).
 */
export function prepareFast(raw) {
  if (!raw || !Array.isArray(raw.persons) || !Array.isArray(raw.p) || !Array.isArray(raw.v) || !Array.isArray(raw.d)
    || raw.p.length !== raw.v.length || raw.p.length !== raw.d.length || !Number.isInteger(raw.limit)) {
    throw new Error('Unexpected content in a file of the fastest results');
  }
  const d = new Int32Array(raw.d.length);
  let day = 0;
  for (let i = 0; i < d.length; i++) d[i] = (day += raw.d[i]);
  return { limit: raw.limit, persons: raw.persons, n: d.length, p: raw.p, v: raw.v, d };
}

/** Whether a fast file can say how often somebody was under a barrier: only when it holds every result under it. */
export const fastCovers = (fast, barrier) => fast.limit === 0 || barrier <= fast.limit;

/**
 * Who was under a barrier at least `times` times by the end of a day, from a fast file.
 * Returns [{ person, count, best, reached }], the people with the most results first:
 *   person    the position in fast.persons            count     how many results under the barrier they had by then
 *   best      the best of them                        reached   the day of the `times`-th one
 * `counts(person)` says whether somebody of fast.persons is counted at all (a region); everybody by default.
 */
export function timesUnder(fast, barrier, day, times, counts = () => true) {
  const found = new Map();
  for (let i = 0; i < fast.n && fast.d[i] <= day; i++) {
    if (fast.v[i] >= barrier || !counts(fast.p[i])) continue;
    let item = found.get(fast.p[i]);
    if (!item) {
      item = { person: fast.p[i], count: 0, best: fast.v[i], reached: 0 };
      found.set(fast.p[i], item);
    }
    item.count++;
    if (fast.v[i] < item.best) item.best = fast.v[i];
    if (item.count === times) item.reached = fast.d[i];
  }
  return Array.from(found.values()).filter((item) => item.count >= times)
    .sort((x, y) => y.count - x.count || x.reached - y.reached || x.best - y.best || x.person - y.person);
}

// ───────────────────────── a list that is exactly as long as it says ─────────────────────────

/**
 * The first `size` entries of a ranking of rankingAt (js/core/engine.js). That function lists everybody who
 * shares the last place, so its answer can be longer than the list is said to be; where people are counted
 * (per country, say) the sum should be the size of the list. Of those who share the last place, the ones who
 * got their result first stay.
 */
export function firstOf(ranking, table, size) {
  if (ranking.length <= size) return ranking;
  const last = ranking[ranking.length - 1].rank;
  const sure = ranking.filter((entry) => entry.rank < last);
  const shared = ranking.filter((entry) => entry.rank === last).sort((x, y) => table.d[x.row] - table.d[y.row] || x.row - y.row);
  return sure.concat(shared.slice(0, Math.max(0, size - sure.length)));
}

// ───────────────────────── one person's records ─────────────────────────

/** The level of a record marker of the WCA: "WR", "NR", or "CR" for the record of a continent (ER, AsR, ...). */
export const markerLevel = (marker) => (marker === 'WR' || marker === 'NR' ? marker : 'CR');

/**
 * The records somebody set by the end of a day, from a records file: the rows of `kind` that are theirs and
 * that the WCA marked as a record. Returns { WR, CR, NR }, each a list of rows.
 */
export function collectionOf(file, kind, personId, day) {
  const table = file[kind];
  const found = { WR: [], CR: [], NR: [] };
  if (!table) return found;
  for (let i = 0; i < table.n && table.d[i] <= day; i++) {
    const marker = file.markers[table.m[i]];
    if (marker !== '' && file.persons[table.p[i]][0] === personId) found[markerLevel(marker)].push(i);
  }
  return found;
}

/**
 * For how many days somebody held a record, by the end of a day. `beaten` are the times the record of ONE region
 * was beaten, in order (recordsBeaten for that region alone); `mine(row)` says whether a row is the person's.
 * A record counts for whoever set it until it is beaten; somebody who only equals it does not take it over.
 */
export function daysHeld(beaten, mine, day) {
  let days = 0;
  beaten.forEach((entry, i) => {
    if (entry.day > day || !mine(entry.row)) return;
    const until = i + 1 < beaten.length ? Math.min(beaten[i + 1].day, day + 1) : day + 1;
    days += until - entry.day;
  });
  return days;
}

/**
 * The round barriers a list of personal bests (day, value, ...) went under, for a time: [{ barrier, day }], the
 * first result aside (what it began under cannot be known). Whole seconds up to 20 seconds, tens of seconds up
 * to ten minutes, whole minutes beyond.
 */
export function barriersOf(list) {
  const found = [];
  for (let i = 2; i + 1 < list.length; i += 2) {
    const [before, value] = [list[i - 1], list[i + 1]];
    for (let barrier = Math.floor(before / 100) * 100; barrier > value; barrier -= 100) {
      const unit = barrier <= 2000 ? 100 : barrier <= 60000 ? 1000 : 6000;
      if (barrier % unit === 0 && barrier <= before) found.push({ barrier, day: list[i] });
    }
  }
  return found;
}

/** The number of a person in the list of everybody's WCA ids (persons/ids.json: ten characters each, in order); -1 if not there. */
export function numberOf(ids, wcaId) {
  let lo = 0;
  let hi = ids.length / 10 - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const here = ids.substr(mid * 10, 10);
    if (here === wcaId) return mid;
    if (here < wcaId) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

// ───────────────────────── best ranks ─────────────────────────

/**
 * The days on which the place of somebody's best in an event can be the best they ever had, up to the end of `day`.
 * While a best stands its place only gets worse, so these are the days a best was set - and, for the place in a
 * country and its continent, the days the person first stood for another country.
 *   person   a profile (js/core/person.js), for the countries they stood for
 *   list     their bests of one event and kind: day, value, day, value, ...
 * Returns [{ day, value, country }] in the order of the days: the best of that day and the country of that day.
 */
export function rankPoints(person, list, day) {
  const points = [];
  for (let i = 0; i + 1 < list.length && list[i] <= day; i += 2) points.push({ day: list[i], value: list[i + 1], country: countryAt(person, list[i]) });
  if (points.length === 0) return points;
  const moves = [];
  for (let i = 1; i + 1 < person.countries.length; i += 2) {
    const moved = person.countries[i];
    if (moved > points[0].day && moved <= day && !points.some((point) => point.day === moved)) {
      const standing = points.filter((point) => point.day < moved).pop();
      moves.push({ day: moved, value: standing.value, country: person.countries[i + 1] });
    }
  }
  return moves.length ? points.concat(moves).sort((a, b) => a.day - b.day) : points;
}

/**
 * The best place of each kind among the days of rankPoints. `places` says where the points stood: what placesAt
 * of js/core/lookup.js returns for them.
 * Returns { world, continent, country }, each { rank, day, value, country } - the best place, the first day it was
 * held, the best of that day and the country the person stood for then - or null where no point has such a place.
 */
export function bestRanks(points, places) {
  const best = (ahead) => {
    let found = -1;
    for (let e = 0; e < points.length; e++) if (ahead[e] >= 0 && (found < 0 || ahead[e] < ahead[found])) found = e;
    return found < 0 ? null : { rank: ahead[found] + 1, ...points[found] };
  };
  return { world: best(places.world), continent: best(places.continent), country: best(places.country) };
}

// ───────────────────────── record evolution ─────────────────────────

/**
 * How the result in one place of a ranking moved: [[day, value], ...] with an entry for every day up to the end of
 * `day` on which the place got another value. A place has no value until that many people are ranked.
 */
export function placeHistory(table, place, day) {
  const timeline = timelineOf(table, place);
  const points = [];
  for (let i = 0; i < timeline.days.length && timeline.days[i] <= day; i++) {
    if (timeline.size[i] < place) continue;
    const value = timeline.cutoff[i];
    if (points.length === 0 || points[points.length - 1][1] !== value) points.push([timeline.days[i], value]);
  }
  return points;
}
