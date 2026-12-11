// Cubing Time Machine – the arithmetic of the further statistics. No DOM access; tests/statlib.test.mjs tests it.
// "Table" is a table of a ranking or records file as js/core/engine.js prepares it (columns p, v, k, c, m, d; the rows
// in the order of their days), "everyone" an everyone file as js/core/lookup.js prepares it.

import { countThrough, lowerBound } from './engine.js';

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
 * gets the rank after its last person. Returns { rows, total, worst }:
 *   rows    the first `top` people (more when the last place is shared): { who, place, sum, ranks }, where
 *           ranks[i] is the rank in event i, or null where `worst[i]` was counted instead
 *   total   how many people have a result in at least one of the events
 */
export function sumOfRanks(events, personCount, top) {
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
  return { rows, total: people.length, worst: ordered.map((sorted) => sorted.length + 1) };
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
