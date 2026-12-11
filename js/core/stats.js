// Statistics on top of the ranking tables: record histories, time spent at
// number one and in the top N, countries in a ranking and the records of every
// region.
//
// Pure functions, no DOM access (tests/unit.test.mjs and tests/check_engine.mjs
// run them in Node). `table` is always a table prepared by engine.js: parallel
// columns p (person), v (value), k (country), d (day), in chronological order.

import { countThrough, lowerBound } from './engine.js';

/**
 * The record history of a table: every day on which its best result was
 * beaten or equalled, up to and including `untilDay`.
 * Returns [{ day, value, rows, tie }] in chronological order:
 *   rows   the table rows that set (or equalled) the record that day - several when it is shared
 *   tie    true when the standing record was equalled rather than beaten
 */
export function recordProgression(table, untilDay = Infinity) {
  const out = [];
  if (!table) return out;
  const { v, d, n } = table;
  let best = Infinity;
  let i = 0;
  while (i < n && d[i] <= untilDay) {
    const day = d[i];
    let dayBest = Infinity;
    let j = i;
    while (j < n && d[j] === day) {
      if (v[j] < dayBest) dayBest = v[j];
      j++;
    }
    if (dayBest <= best) {
      const rows = [];
      for (let row = i; row < j; row++) if (v[row] === dayBest) rows.push(row);
      out.push({ day, value: dayBest, rows, tie: dayBest === best });
      best = dayBest;
    }
    i = j;
  }
  return out;
}

/**
 * Who was number one, and when. A reign starts on the day somebody sets or
 * equals the record and ends on the day a better result appears; somebody who
 * improves their own record simply stays number one.
 * Returns [{ person, start, end, row, records }] ordered by start:
 *   end      the day the reign ended, or null while it is still running at the end of `untilDay`
 *   row      the row of the best result of that reign
 *   records  how many times the record was set or improved during it
 */
export function reignsOf(table, untilDay = Infinity) {
  const out = [];
  const open = new Map();           // person -> their running reign
  for (const step of recordProgression(table, untilDay)) {
    if (!step.tie) {
      const holders = new Set(step.rows.map((row) => table.p[row]));
      for (const [person, reign] of open) {
        if (holders.has(person)) continue;
        reign.end = step.day;
        open.delete(person);
      }
    }
    for (const row of step.rows) {
      const person = table.p[row];
      const running = open.get(person);
      if (running) {
        running.row = row;
        running.records += 1;
      } else {
        const reign = { person, start: step.day, end: null, row, records: 1 };
        open.set(person, reign);
        out.push(reign);
      }
    }
  }
  return out;
}

/**
 * Time spent at number one per person, as of the end of `day`.
 * Returns [{ person, days, reigns, longest, first, last, current, row }], most days first:
 *   days     total days at number one       longest  their longest unbroken stretch
 *   reigns   number of separate stretches   first    the day they first got there
 *   last     the day their latest stretch ended (null while `current`)
 *   row      the row of their best result while number one
 */
export function daysAtNumberOne(table, day) {
  const byPerson = new Map();
  for (const reign of reignsOf(table, day)) {
    const length = (reign.end ?? day) - reign.start;
    let entry = byPerson.get(reign.person);
    if (!entry) {
      entry = { person: reign.person, days: 0, reigns: 0, longest: 0, first: reign.start, last: null, current: false, row: reign.row };
      byPerson.set(reign.person, entry);
    }
    entry.days += length;
    entry.reigns += 1;
    entry.longest = Math.max(entry.longest, length);
    entry.last = reign.end;
    entry.current = reign.end === null;
    entry.row = reign.row;          // later reigns are always better results
  }
  return Array.from(byPerson.values()).sort((a, b) => b.days - a.days || a.first - b.first || a.person - b.person);
}

/**
 * Everybody's stays in the top N of a table, over the whole of its history. A
 * stay begins on the day a result puts somebody on the list and ends on the day
 * enough better results have pushed them off it. Only a new personal best can
 * bring them back, and that begins another stay. Whoever shares the Nth place
 * is on the list, as in rankingAt().
 * Returns [{ person, start, end, rows, ranks }] ordered by start:
 *   end     the first day they were no longer on the list; null when they still are at the end of the data
 *   rows    their rows during the stay, oldest first (every one of them a personal best)
 *   ranks   the place each of those rows took at the end of its day; until their next row the
 *           place can only get worse, so the best of these is the best place of the stay
 */
export function staysInTopN(table, topN) {
  const out = [];
  if (!table) return out;
  const { p, v, d, n } = table;
  // Everybody who is on the list, with their value. Somebody who has dropped off it can be forgotten:
  // their result ranks behind everybody who is on it, and only a result of their own can change that -
  // which is a row of this table.
  const listed = new Map();         // person -> { person, value, stay, row, day }
  // The values of everybody listed, in ascending order. They are kept in order row by row - a value goes in
  // where it belongs, the one it replaces comes out - because sorting them anew for every day costs more than
  // all the rest together once the list is a thousand places long.
  const values = [];
  const today = [];                 // the entries that got a row on the day at hand
  let i = 0;
  while (i < n) {
    const day = d[i];
    today.length = 0;
    for (; i < n && d[i] === day; i++) {
      let entry = listed.get(p[i]);
      if (!entry) {
        entry = { person: p[i], value: v[i], stay: null, row: i, day: null };
        listed.set(p[i], entry);
      } else {
        values.splice(lowerBound(values, entry.value), 1);
      }
      values.splice(lowerBound(values, v[i]), 0, v[i]);
      entry.value = v[i];           // later rows of a person are always improvements
      entry.row = i;
      if (entry.day !== day) {
        entry.day = day;
        today.push(entry);
      }
    }
    const last = values.length > topN ? values[topN - 1] : Infinity;      // the value in place N
    if (last !== Infinity && values[values.length - 1] > last) {
      // Whoever is behind place N at the end of the day is off the list (or never got onto it).
      for (const entry of listed.values()) {
        if (entry.value <= last) continue;
        if (entry.stay) entry.stay.end = day;
        listed.delete(entry.person);
      }
      let kept = values.length;
      while (values[kept - 1] > last) kept--;
      values.length = kept;
    }
    for (const entry of today) {
      if (entry.value > last) continue;
      if (!entry.stay) {
        entry.stay = { person: entry.person, start: day, end: null, rows: [], ranks: [] };
        out.push(entry.stay);
      }
      entry.stay.rows.push(entry.row);
      entry.stay.ranks.push(lowerBound(values, entry.value) + 1);
    }
  }
  return out;
}

const staysOfTable = new WeakMap();     // table -> { topN, stays }: the stays do not depend on the day that is shown

/**
 * Time spent in the top N per person, as of the end of `day`.
 * Returns [{ person, days, stays, longest, first, last, current, row, bestRank, bestDay }], most days first:
 *   days      total days on the list           longest   their longest unbroken stay
 *   stays     number of separate stays         first     the day they first got onto the list
 *   last      the day their latest stay ended (null while `current`)
 *   row       the row of their best result by then
 *   bestRank  the best place they reached, bestDay the day they first reached it
 * Days are counted like the days at number one: from the day a stay begins to the day it ends,
 * so a stay that began on `day` itself counts 0 days so far.
 */
export function daysInTopN(table, day, topN) {
  if (!table) return [];
  let known = staysOfTable.get(table);
  if (!known || known.topN !== topN) {
    known = { topN, stays: staysInTopN(table, topN) };
    staysOfTable.set(table, known);
  }
  const { d } = table;
  const byPerson = new Map();
  for (const stay of known.stays) {
    if (stay.start > day) break;        // the stays are ordered by start
    const over = stay.end !== null && stay.end <= day;
    const length = (over ? stay.end : day) - stay.start;
    let entry = byPerson.get(stay.person);
    if (!entry) {
      entry = {
        person: stay.person, days: 0, stays: 0, longest: 0, first: stay.start, last: null, current: false,
        row: stay.rows[0], bestRank: Infinity, bestDay: stay.start,
      };
      byPerson.set(stay.person, entry);
    }
    entry.days += length;
    entry.stays += 1;
    entry.longest = Math.max(entry.longest, length);
    entry.last = over ? stay.end : null;
    entry.current = !over;
    for (let i = 0; i < stay.rows.length && d[stay.rows[i]] <= day; i++) {
      entry.row = stay.rows[i];         // later rows are always better results
      if (stay.ranks[i] < entry.bestRank) {
        entry.bestRank = stay.ranks[i];
        entry.bestDay = d[stay.rows[i]];
      }
    }
  }
  return Array.from(byPerson.values()).sort((a, b) => b.days - a.days || a.first - b.first || a.person - b.person);
}

/**
 * How many entries at the head of a board share the most days. `board` is what daysAtNumberOne() and daysInTopN()
 * return, most days first: 1 when somebody leads alone, 0 for an empty board.
 */
export function sharingTheLead(board) {
  let count = 0;
  while (count < board.length && board[count].days === board[0].days) count++;
  return count;
}

/**
 * The longest spell without a single new row in a table, among its rows up to `untilDay`: nothing changes in
 * the list during it, so everybody who is on the list stays exactly where they are.
 * Returns { from, to, days } - the days of the rows on either side - or null when the rows span fewer than two days.
 */
export function longestGap(table, untilDay = Infinity) {
  if (!table) return null;
  const { d, n } = table;
  let longest = null;
  for (let i = 1; i < n && d[i] <= untilDay; i++) {
    const days = d[i] - d[i - 1];
    if (days > 0 && (!longest || days > longest.days)) longest = { from: d[i - 1], to: d[i], days };
  }
  return longest;
}

/**
 * How many places of a ranking each country holds.
 * Returns [{ country, count, best }], most places first; `country` indexes the
 * file's country list and `best` is that country's best-placed ranking entry.
 */
export function countryBreakdown(table, ranking) {
  const byCountry = new Map();
  for (const entry of ranking) {
    const country = table.k[entry.row];
    const item = byCountry.get(country);
    if (item) item.count += 1;
    else byCountry.set(country, { country, count: 1, best: entry });
  }
  return Array.from(byCountry.values()).sort((a, b) => b.count - a.count || a.best.rank - b.best.rank || a.best.row - b.best.row);
}

/** The region keys a country belongs to: "world", its continent and the country itself (when known). */
export function regionKeysOfCountry(meta, countryId) {
  const keys = ['world'];
  const info = meta && meta.countries ? meta.countries[countryId] : null;
  if (info) {
    if (info[2]) keys.push(info[2]);
    if (info[1]) keys.push(info[1]);
  }
  return keys;
}

/**
 * The standing record of every region at the end of `day`, read from a records
 * table (data/<event>/records.json: every result that set or equalled a
 * national record - continental and world records are among them).
 * `regionsOfCountry[k]` lists the region keys of country k of that file, e.g.
 * ['world', 'europe', 'PL'].
 * Returns Map(region key -> { value, since, rows }): the record, the day that
 * value was first reached and one row per (co-)holder.
 */
export function recordsAt(table, regionsOfCountry, day) {
  const state = new Map();
  if (!table) return state;
  const { p, v, k, d } = table;
  const end = countThrough(d, day);
  const dayBest = new Map();
  let i = 0;
  while (i < end) {
    const today = d[i];
    dayBest.clear();
    let j = i;
    while (j < end && d[j] === today) {
      for (const key of regionsOfCountry[k[j]]) {
        const best = dayBest.get(key);
        if (best === undefined || v[j] < best) dayBest.set(key, v[j]);
      }
      j++;
    }
    for (let row = i; row < j; row++) {
      for (const key of regionsOfCountry[k[row]]) {
        if (v[row] !== dayBest.get(key)) continue;
        const current = state.get(key);
        if (!current || v[row] < current.value) {
          state.set(key, { value: v[row], since: today, rows: [row] });
        } else if (v[row] === current.value && !current.rows.some((other) => p[other] === p[row])) {
          current.rows.push(row);
        }
      }
    }
    i = j;
  }
  return state;
}
