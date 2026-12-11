// Ranking engine: rebuilds "the top N as of day D" from the pruned data files.
//
// Pure functions, no DOM access, so the same module runs in the browser and in
// Node (see tests/check_engine.mjs, which compares it against a brute-force
// pass over the complete WCA export).
//
// A data table holds, in chronological order, every result that improved its
// owner's personal best while ranking inside the top N of its region on the
// day it was set. For any day D the ranking is therefore: per person the LAST
// row up to D (rows of one person only ever get better), sorted by value.
// Every region - the world, a continent, a country - has a file of its own.

export const SUPPORTED_SCHEMA = 2;

/** Number of leading entries of the ascending array `days` that are <= day. */
export function countThrough(days, day) {
  let lo = 0;
  let hi = days.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (days[mid] <= day) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Index of the first entry of the ascending array `values` that is >= value. */
export function lowerBound(values, value) {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (values[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Turn a parsed data file (data/<event>/<region>.json or data/<event>/records.json)
 * into the structure the engine works on.
 * Throws when the file does not look like something this code understands.
 */
export function prepareFile(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.persons) || !Array.isArray(raw.comps)) {
    throw new Error('Unexpected data file layout');
  }
  if (raw.schema !== SUPPORTED_SCHEMA) {
    throw new Error(`Data schema ${raw.schema} is not supported (expected ${SUPPORTED_SCHEMA})`);
  }
  const event = {
    id: String(raw.event),
    region: String(raw.region ?? 'world'),
    persons: raw.persons,          // [[wcaId, name], ...]
    comps: raw.comps,              // [[id, name, startDay, endDay], ...]
    countries: raw.countries || [],
    markers: raw.markers || [''],
    single: null,
    average: null,
  };
  if (!Array.isArray(event.countries) || !Array.isArray(event.markers)) throw new Error('Unexpected data file layout');
  const within = (index, list) => Number.isInteger(index) && index >= 0 && index < list.length;
  for (const kind of ['single', 'average']) {
    const t = raw[kind];
    if (!t) continue;
    if (typeof t !== 'object' || !Array.isArray(t.p)) throw new Error(`Column ${kind}.p is malformed`);
    const n = t.p.length;
    for (const column of ['v', 'c', 'k', 'm']) {
      if (!Array.isArray(t[column]) || t[column].length !== n) throw new Error(`Column ${kind}.${column} is malformed`);
    }
    if (t.a != null && (!Array.isArray(t.a) || t.a.length !== n)) throw new Error(`Column ${kind}.a is malformed`);
    const d = new Int32Array(n);       // the day each row starts to count (last day of its competition)
    for (let i = 0; i < n; i++) {
      // Every index has to lead somewhere: a row that points nowhere would vanish from the list but not from the chart.
      const comp = within(t.c[i], raw.comps) ? raw.comps[t.c[i]] : null;
      if (!Array.isArray(comp) || !Number.isInteger(comp[3])) throw new Error(`Row ${i} of ${kind} points at an unknown competition`);
      if (!within(t.p[i], raw.persons)) throw new Error(`Row ${i} of ${kind} points at an unknown person`);
      if (!within(t.k[i], event.countries)) throw new Error(`Row ${i} of ${kind} points at an unknown country`);
      if (!within(t.m[i], event.markers)) throw new Error(`Row ${i} of ${kind} points at an unknown record marker`);
      if (!(Number.isFinite(t.v[i]) && t.v[i] > 0)) throw new Error(`Row ${i} of ${kind} has no valid result`);
      d[i] = comp[3];
      if (i > 0 && d[i] < d[i - 1]) throw new Error(`Rows of ${kind} are not in chronological order`);
    }
    event[kind] = { n, p: t.p, v: t.v, c: t.c, k: t.k, m: t.m, a: t.a || null, d };
  }
  return event;
}

/**
 * The value in a given place among the rows `rows` of the column `v`: the smallest for place 1, and so on up to
 * rows.length. Found without putting all of them in order (quickselect): the stretch that holds the place is split
 * around one of its values again and again, and only the part with the place in it is looked at further.
 */
function valueInPlace(rows, v, place) {
  const values = new Float64Array(rows.length);
  for (let i = 0; i < rows.length; i++) values[i] = v[rows[i]];
  const wanted = place - 1;
  let from = 0;
  let to = values.length - 1;
  while (from < to) {
    const middle = values[(from + to) >> 1];
    let i = from;
    let j = to;
    while (i <= j) {
      while (values[i] < middle) i++;
      while (values[j] > middle) j--;
      if (i <= j) {
        const moved = values[i];
        values[i] = values[j];
        values[j] = moved;
        i++;
        j--;
      }
    }
    // Now nothing up to j is larger than `middle` and nothing from i on is smaller; what lies between equals it.
    if (wanted <= j) to = j;
    else if (wanted >= i) from = i;
    else break;
  }
  return values[wanted];
}

/**
 * The top N of one table as of the end of `day`.
 * Returns [{ rank, row, tied }, ...] ordered by rank; `row` indexes the table columns.
 * Everybody sharing the Nth place is included, so the list can be longer than N.
 */
export function rankingAt(table, personCount, day, topN) {
  if (!table) return [];
  const end = countThrough(table.d, day);
  if (end === 0) return [];
  const { p, v } = table;
  const latest = new Int32Array(personCount).fill(-1);
  for (let i = 0; i < end; i++) latest[p[i]] = i;      // later rows are always improvements
  let rows = [];
  for (let person = 0; person < personCount; person++) {
    if (latest[person] >= 0) rows.push(latest[person]);
  }
  // Only the rows of the list are put in order: those with a value up to the one in Nth place. A file can hold
  // thousands of people more, and while history plays the list is asked for with every frame.
  if (Number.isInteger(topN) && topN >= 1 && rows.length > topN) {
    const last = valueInPlace(rows, v, topN);
    rows = rows.filter((row) => v[row] <= last);
  }
  // Best value first; equal values in the order they were achieved.
  rows.sort((a, b) => v[a] - v[b] || a - b);

  const out = [];
  let rank = 0;
  let previous = null;
  for (let i = 0; i < rows.length; i++) {
    const value = v[rows[i]];
    if (value !== previous) {
      rank = i + 1;
      previous = value;
    }
    if (rank > topN) break;
    out.push({ rank, row: rows[i], tied: false });
  }
  for (let i = 1; i < out.length; i++) {
    if (out[i].rank === out[i - 1].rank) {
      out[i].tied = true;
      out[i - 1].tied = true;
    }
  }
  return out;
}

/**
 * How the two ends of the top N moved over time.
 * Returns parallel arrays with one entry per day on which something changed:
 *   days[i]   day number
 *   best[i]   the #1 value from that day on
 *   cutoff[i] the value in the last ranked place (place N once N people have a result)
 *   size[i]   how many places are filled: min(N, people with a result)
 */
export function buildTimeline(table, topN) {
  const days = [];
  const best = [];
  const cutoff = [];
  const size = [];
  if (!table) return { days, best, cutoff, size };
  const { p, v, d, n } = table;
  // Everybody's current personal best, kept as a count per value: `ladder` holds every value of the table once,
  // in ascending order, and `counts` says how many people stand on each rung. Only two places are ever asked
  // for - the first and the Nth - so the people need not be kept in order (a table that goes a thousand places
  // deep holds thousands of them). The counts are stored as a Fenwick tree, in which adding to a rung and
  // finding the rung of a place both take a number of steps that grows with the logarithm of the ladder.
  const ladder = Array.from(new Set(v)).sort((a, b) => a - b);
  const rungs = ladder.length;
  const counts = new Int32Array(rungs + 1);
  let top = 1;                    // the largest power of two that is no larger than the ladder
  while (top * 2 <= rungs) top *= 2;
  const add = (value, change) => {
    for (let x = lowerBound(ladder, value) + 1; x <= rungs; x += x & -x) counts[x] += change;
  };
  /** The value in place `place` (1 is the best) among the current personal bests. */
  const valueAt = (place) => {
    let rung = 0;
    let before = place - 1;       // so many people have to stand on the rungs below
    for (let step = top; step > 0; step >>= 1) {
      const next = rung + step;
      if (next <= rungs && counts[next] <= before) {
        rung = next;
        before -= counts[next];
      }
    }
    return ladder[rung];
  };
  const current = new Map();      // person -> current personal best
  let i = 0;
  while (i < n) {
    const day = d[i];
    while (i < n && d[i] === day) {
      const old = current.get(p[i]);
      if (old !== undefined) add(old, -1);
      add(v[i], 1);
      current.set(p[i], v[i]);
      i++;
    }
    const filled = Math.min(topN, current.size);
    const first = valueAt(1);
    const lastPlace = filled >= 1 ? valueAt(filled) : undefined;
    const last = days.length - 1;
    if (last >= 0 && best[last] === first && cutoff[last] === lastPlace && size[last] === filled) {
      continue;                   // nothing visible changed on this day
    }
    days.push(day);
    best.push(first);
    cutoff.push(lastPlace);
    size.push(filled);
  }
  return { days, best, cutoff, size };
}

const timelines = new WeakMap();      // table -> Map(list size -> timeline), the sizes asked for last
const TIMELINES_PER_TABLE = 4;

/**
 * buildTimeline(), worked out once per table and list size: going back to a list that was on screen before
 * must not cost a pass over its whole history again. The answer is shared by everybody who asks, so nobody
 * may change it.
 */
export function timelineOf(table, topN) {
  if (!table) return buildTimeline(table, topN);
  let known = timelines.get(table);
  if (!known) {
    known = new Map();
    timelines.set(table, known);
  }
  let timeline = known.get(topN);
  if (timeline) {
    known.delete(topN);           // asked for most recently: last in line to be forgotten
  } else {
    timeline = buildTimeline(table, topN);
    if (known.size >= TIMELINES_PER_TABLE) known.delete(known.keys().next().value);
  }
  known.set(topN, timeline);
  return timeline;
}

/** Index of the timeline entry in effect on `day`, or -1 before the first one. */
export function timelineIndexAt(timeline, day) {
  return countThrough(timeline.days, day) - 1;
}

/**
 * The first day after `day` on which one of `tables` gets a new row, or `lastDay` when none of them ever does.
 * Until then nothing that is built from these tables can change (playback skips such stretches).
 */
export function nextChangeAfter(tables, day, lastDay) {
  let next = lastDay;
  for (const table of tables) {
    if (!table) continue;
    const upcoming = countThrough(table.d, day);
    if (upcoming < table.n && table.d[upcoming] < next) next = table.d[upcoming];
  }
  return next;
}
