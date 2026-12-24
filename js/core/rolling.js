// Cubing Time Machine – averages of many consecutive attempts: the line of somebody's attempts in an event, its
// best and latest runs, and the arithmetic that the list of stats.html (js/stats/averages.js) shares.
// No DOM access; tests/rolling.test.mjs tests it.
//
// A line is { solves, visits, ends }:
//   solves     an Int32Array: the attempts of one event in the order they were made - the visits of a career in
//              its order (careerOf of js/core/history.js), the rounds of a visit as its list has them, attempt 1
//              to 5. A solved attempt is its value and a DNF is DNF. An attempt that was not started (DNS) or is
//              not there is passed over, and so is every attempt of a head-to-head final
//   visits     the visits that added at least one attempt
//   ends       an Int32Array: how many attempts were made by the end of each of them
// A run is { value, start, from, to }:
//   value      the average of its n attempts (averageOf); -1 where there are runs of n but none has an average,
//              0 where there is no run of n
//   start      where it begins in line.solves; -1 without a run
//   from, to   the visits of its first and of its last attempt; null without a run

import { countUpTo } from './columns.js';

/** A DNF among the attempts of a line: worse than any result. */
export const DNF = 0x40000000;

/** The sizes of the averages the pages show. */
export const ROLLING_SIZES = [12, 50, 100];

/** How many of the best and of the worst attempts of a window of n do not count: 5% each, rounded up. */
export const dropped = (n) => Math.ceil(n / 20);

/**
 * The best average of n consecutive attempts among the first `count` of `solves` (DNF for a DNF): `found.sum`
 * is the sum of the attempts that count in it and `found.start` where it begins, -1 when there is none.
 * `sorted` has room for n numbers: the attempts of the window in order, kept so from one window to the next.
 */
export function bestWindow(solves, count, n, sorted, found) {
  const drop = dropped(n);
  found.start = -1;
  found.sum = Infinity;
  if (count < n) return;
  let sum = 0;                    // of the solved attempts of the window
  let failed = 0;
  for (let i = 0; i < n; i++) {
    sorted[i] = solves[i];
    if (solves[i] === DNF) failed++;
    else sum += solves[i];
  }
  sorted.sort();
  for (let start = 0; ; start++) {
    if (failed <= drop) {
      let counting = sum;
      for (let i = 0; i < drop; i++) counting -= sorted[i];
      for (let i = n - drop; i < n - failed; i++) counting -= sorted[i];
      if (counting < found.sum) {
        found.sum = counting;
        found.start = start;
      }
    }
    if (start + n >= count) return;
    const leaves = solves[start];
    const comes = solves[start + n];
    if (leaves === comes) continue;
    if (leaves === DNF) failed--;
    else sum -= leaves;
    if (comes === DNF) failed++;
    else sum += comes;
    // Take the one that leaves out of the order and move the ones between to make room for the one that comes.
    let low = 0;
    let high = n - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle] < leaves) low = middle + 1;
      else high = middle;
    }
    let at = low;
    if (comes > leaves) {
      for (; at + 1 < n && sorted[at + 1] < comes; at++) sorted[at] = sorted[at + 1];
    } else {
      for (; at > 0 && sorted[at - 1] > comes; at--) sorted[at] = sorted[at - 1];
    }
    sorted[at] = comes;
  }
}

/** What the attempts of an event count in when they are averaged: an average of moves is written in hundredths. */
export const scaleOf = (format) => (format === 'number' ? 100 : 1);

/** An average of n as a result: `sum` is the sum of the attempts that count in it, `scale` scaleOf() of the event. */
export const averageOf = (sum, n, scale) => Math.round((sum * scale) / (n - 2 * dropped(n)));

/**
 * The line of somebody's attempts in one event by the end of a day. `visits` is their career in its order, with
 * the solves on its rounds (withSolves of js/core/history.js): a round of the event without them is refused.
 * The line knows no formats: Multi-Blind has no averages, and whoever asks leaves it out.
 */
export function lineOf(visits, event, day = Infinity) {
  const solves = [];
  const made = [];
  const ends = [];
  for (const visit of visits) {
    if (visit.competition.end > day) continue;
    const before = solves.length;
    for (const round of visit.rounds) {
      if (round.event !== event || round.apart) continue;
      if (!round.attempts) throw new Error('A round has no attempts');
      for (let k = 0; k < 5; k++) {
        const value = round.attempts[k];
        if (value > 0 || value === -1) solves.push(value > 0 ? value : DNF);
      }
    }
    if (solves.length === before) continue;
    made.push(visit);
    ends.push(solves.length);
  }
  return { solves: Int32Array.from(solves), visits: made, ends: Int32Array.from(ends) };
}

/** The visit at which attempt i of a line was made. */
export const visitOf = (line, i) => line.visits[countUpTo(line.ends, i)];

const noRun = (value) => ({ value, start: -1, from: null, to: null });

/** The run of n attempts of a line that begins with attempt `start`, its average being `value`. */
const runAt = (line, n, start, value) => ({ value, start, from: visitOf(line, start), to: visitOf(line, start + n - 1) });

/**
 * The best run of n attempts of a line whose last attempt was made at a competition that ended on one of the
 * days `first` to `last`, both counted; the run may begin before them. Of equal ones it is the earliest.
 */
export function bestIn(line, n, first, last, scale) {
  const { solves, visits, ends } = line;
  let lo = 0;                     // how many attempts were made before the days, and how many by their end
  let hi = 0;
  for (let j = 0; j < visits.length; j++) {
    const { end } = visits[j].competition;
    if (end < first) lo = ends[j];
    if (end <= last) hi = ends[j];
  }
  const a = Math.max(0, lo - n + 1);              // the first attempt a run can begin with and still end in the days
  if (hi === lo || hi - a < n) return noRun(0);
  const found = { sum: 0, start: -1 };
  bestWindow(solves.subarray(a, hi), hi - a, n, new Int32Array(n), found);
  return found.start < 0 ? noRun(-1) : runAt(line, n, a + found.start, averageOf(found.sum, n, scale));
}

/**
 * The averages of a line for each size of `sizes`, in their order: [{ n, best, last, series }].
 *   best     the best run of n attempts, the earliest of equal ones
 *   last     the run of the last n attempts, with `solved`: how many of them are no DNF. Where they have no
 *            average (value -1) it still says where it begins and at which visits
 *   series   [[day, value], ...]: for every visit by whose end n attempts were made, its last day and the average
 *            of the last n attempts by then, null where they have none. Of two visits that end on one day the
 *            later one is listed
 * `scale` is scaleOf() of the event. The values are results as they are: a page divides them for its chart.
 */
export function rollingOf(line, sizes, scale) {
  const { solves, visits, ends } = line;
  return sizes.map((n) => {
    const best = bestIn(line, n, -Infinity, Infinity, scale);
    if (solves.length < n) return { n, best, last: { ...best, solved: 0 }, series: [] };
    const sorted = new Int32Array(n);
    const found = { sum: 0, start: -1 };
    // The average of the n attempts before attempt `end` of the line, -1 where too many of them are DNFs.
    const valueBy = (end) => {
      bestWindow(solves.subarray(end - n, end), n, n, sorted, found);
      return found.start < 0 ? -1 : averageOf(found.sum, n, scale);
    };
    const start = solves.length - n;
    let solved = 0;
    for (let i = start; i < solves.length; i++) if (solves[i] !== DNF) solved++;
    const last = { ...runAt(line, n, start, valueBy(solves.length)), solved };
    const series = [];
    for (let j = 0; j < visits.length; j++) {
      if (ends[j] < n) continue;
      const value = valueBy(ends[j]);
      const point = [visits[j].competition.end, value < 0 ? null : value];
      if (series.length && series[series.length - 1][0] === point[0]) series[series.length - 1] = point;
      else series.push(point);
    }
    return { n, best, last, series };
  });
}
