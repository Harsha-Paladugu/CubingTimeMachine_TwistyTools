// Cubing Time Machine – statistics about averages of many solves: the best run of consecutive attempts, the
// recent form, and what single attempts were worth. js/stats/index.js says what a statistic is, data.js what
// it is given and lib.js what helps.

import { formatResult } from '../core/format.js';
import { top, topPeople, smallestRows, groupRows, personalBests } from './lib.js';

const GROUP = 'Averages of many solves';
const SIZES = [5, 12, 25, 50, 100];
const DNF = 0x40000000;           // a DNF among the attempts of a window: worse than any result
const FADE = 0.8;                 // the weight of an average in a moving average, next to the one after it
const ENOUGH = 5;                 // averages somebody needs for a moving average
const BLIND = ['333bf', '444bf', '555bf', '333mbf'];
const NO_AVERAGE_OF_5 = ['666', '777', '333fm', '333bf', '444bf', '555bf', '333mbf', '333mbo'];

/** How many of the best and of the worst attempts of a window of n do not count: 5% each, rounded up. */
const dropped = (n) => Math.ceil(n / 20);

/** The positions below `count` with the smallest values above 0 that can make a list of `limit`. */
const smallest = (values, count, limit) => smallestRows(count, (i) => (values[i] > 0 ? values[i] : NaN), limit);

/**
 * The best average of n consecutive attempts among the first `count` of `solves` (DNF for a DNF): `found.sum`
 * is the sum of the attempts that count in it and `found.start` where it begins, -1 when there is none.
 * `sorted` has room for n numbers: the attempts of the window in order, kept so from one window to the next.
 */
function bestWindow(solves, count, n, sorted, found) {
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

export default [
  {
    id: 'average-of-n',
    title: 'Average of 5, 12, 25, 50 or 100',
    group: GROUP,
    about: 'The best average somebody has had over consecutive official attempts, from one round into the next.',
    sources: { klosko: SIZES.map((n) => `average_of_${n}`) },
    needs: ['person', 'best', 'attempts'],
    options: ['event', 'region'],
    event: { default: '333', only: (event) => event.format !== 'multi' },
    choices: [{ key: 'n', label: 'Attempts', values: SIZES.map((n) => [n, `Average of ${n}`]), default: 5 }],
    columns: (o) => [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'value', label: `Ao${o.n || ''}`, title: `Average of ${o.n || 'so many'} consecutive attempts`, type: 'result', kind: 'average' },
      { key: 'times', label: 'Attempts', type: 'list' },
    ],
    notes: ['The attempts of somebody in the event are put in a row: by competition (by its last day), by round as held, then first to fifth attempt.',
      'Every run of so many attempts in that row is an average. The best and the worst twentieth of them, rounded up, do not count:'
        + ' one each of 5 and of 12, two of 25, three of 50, five of 100. A DNF is the worst there is; with more DNFs than may be left out there is no average.',
      'An attempt that was not started (DNS) is no attempt and is passed over. Head-to-head finals are left out, as in the source: the data has only the'
        + ' first five attempts of their matches.',
      'Everybody is listed once, with their best average and the first run of attempts that gave it.',
      'Jonatan Kłosko’s lists put the competitions in the order of their first day, and those that began on the same day together, round by round, which mixes'
        + ' the attempts of somebody who was at two of them. Here the competitions come by their last day and the attempts of each stay together, so a few'
        + ' people have another average than there.',
      'His lists look only at the 500 people with the best singles; here everybody is looked at who can still make the list.'],
    run(d, o) {
      const t = d.table(o.event);
      const { n } = o;
      const scale = t.info.format === 'number' ? 100 : 1;         // an average of moves is written in hundredths
      const counted = n - 2 * dropped(n);
      const mask = d.inRegion(o.region);
      const bests = personalBests(d, t);
      const { order, from } = groupRows(t.person, t.rows, d.people);
      const apart = new Uint8Array(t.rows);                       // 1 for the rows of a head-to-head final
      for (let r = 0; r < t.rounds.count; r++) {
        if (d.formats[t.rounds.format[r]].id === 'h') apart.fill(1, t.rounds.from[r], t.rounds.from[r + 1]);
      }
      // The people by their best single: no average is better than that, so the search can end early.
      const queue = new Float64Array(d.people);
      let waiting = 0;
      for (let person = 0; person < d.people; person++) {
        if (bests[person] > 0 && 5 * (from[person + 1] - from[person]) >= n && (!mask || mask[person])) queue[waiting++] = bests[person] * d.people + person;
      }
      queue.subarray(0, waiting).sort();
      const sorted = new Int32Array(n);
      const found = { sum: 0, start: -1 };
      let solves = new Int32Array(1024);
      let rows = [];
      let cut = Infinity;         // the average in the last place of the list so far
      let full = 2 * o.limit;
      for (let q = 0; q < waiting; q++) {
        const person = queue[q] % d.people;
        if (bests[person] * scale > cut) break;
        if (solves.length < 5 * (from[person + 1] - from[person])) solves = new Int32Array(10 * (from[person + 1] - from[person]));
        let count = 0;
        for (let at = from[person]; at < from[person + 1]; at++) {
          if (apart[order[at]]) continue;
          for (let k = 0; k < 5; k++) {
            const value = t.attempts[k][order[at]];
            if (value > 0 || value === -1) solves[count++] = value > 0 ? value : DNF;
          }
        }
        bestWindow(solves, count, n, sorted, found);
        if (found.start < 0) continue;
        const value = Math.round((found.sum * scale) / counted);
        if (value > cut) continue;
        rows.push({ person, value, sum: found.sum, times: Array.from(solves.subarray(found.start, found.start + n)) });
        if (rows.length < full) continue;
        rows.sort((a, b) => a.value - b.value);
        cut = rows[o.limit - 1].value;
        rows = rows.filter((row) => row.value <= cut);
        full = Math.max(2 * o.limit, 2 * rows.length);
      }
      const list = top(rows, { by: ['value'], then: (a, b) => a.sum - b.sum || a.person - b.person, limit: o.limit });
      for (const row of list) row.times = row.times.map((value) => formatResult(value === DNF ? -1 : value, t.info.format, 'single'));
      return list;
    },
  },
  {
    id: 'moving-average',
    title: 'Moving average',
    group: GROUP,
    about: 'How well somebody has been doing lately: their averages, the newer the heavier.',
    sources: { klosko: 'moving_average', cubing: 'moving-average?eventId=333' },
    needs: ['person', 'average'],
    options: ['event', 'region'],
    event: { default: '333', only: (event) => event.format !== 'multi' && !BLIND.includes(event.id) },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'value', label: 'Moving average', type: 'result', kind: 'average' },
      { key: 'count', label: 'Averages', type: 'number' },
    ],
    notes: ['A weighted mean of the averages of somebody in the event (an exponential moving average): the newest average has the weight 1, the one before it 0.8,'
        + ' the one before that 0.64, and so on.',
      'So the last five averages make up about two thirds of it, and older ones fade quickly.',
      'Averages without a result (DNF) are passed over. Listed is who has at least 5 averages.',
      'The averages come in the order of the competitions by their last day, as on cubing.com. Jonatan Kłosko’s list goes by their first day, and so has'
        + ' another number for a few people who were at two competitions at the same time.',
      'The blindfolded events are left out, as they are there.'],
    run(d, o) {
      const t = d.table(o.event);
      const { person, average, rows } = t;
      const sum = new Float64Array(d.people);                     // of the averages, each times its weight
      const weights = new Float64Array(d.people);
      const count = new Int32Array(d.people);
      for (let i = 0; i < rows; i++) {
        if (average[i] <= 0) continue;
        const p = person[i];
        sum[p] = FADE * sum[p] + average[i];
        weights[p] = FADE * weights[p] + 1;
        count[p]++;
      }
      const values = new Int32Array(d.people);
      for (let p = 0; p < d.people; p++) if (count[p] >= ENOUGH) values[p] = Math.round(sum[p] / weights[p]);
      return topPeople(d, values, o, { key: 'value', smallest: true, more: (p) => ({ count: count[p] }) });
    },
  },
  {
    id: 'best-counting-single',
    title: 'Best single counting into an average of 5',
    group: GROUP,
    about: 'The best attempts that counted in an average of 5: neither the best nor the worst of their five.',
    sources: { klosko: 'best_single_counting_into_average' },
    needs: ['person', 'best', 'average', 'attempts'],
    options: ['event', 'region'],
    event: { default: '333', only: (event) => !NO_AVERAGE_OF_5.includes(event.id) },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'value', label: 'Counting', title: 'An attempt that counted in the average', type: 'result', kind: 'single' },
      { key: 'average', label: 'Average', type: 'result', kind: 'average' },
      { key: 'comp', label: 'Competition', type: 'comp' },
    ],
    notes: ['Of the five attempts of an average the best and the worst do not count. Listed are the three that do, each on its own:'
        + ' one average can be there up to three times.',
      'Of two attempts that are equally the best, one counts. Only rounds held as an average of 5 are looked at, and only results with an average.'],
    run(d, o) {
      const t = d.table(o.event);
      const mask = d.inRegion(o.region);
      const { person, average, attempts } = t;
      const { format, from, count } = t.rounds;
      // Per row the second best attempt, the best one that counts: only rows where that is good enough can be listed.
      const seconds = new Int32Array(t.rows);
      for (let r = 0; r < count; r++) {
        if (d.formats[format[r]].id !== 'a') continue;
        for (let i = from[r]; i < from[r + 1]; i++) {
          if (average[i] <= 0 || (mask && !mask[person[i]])) continue;
          let best = Infinity;
          let second = Infinity;
          for (let k = 0; k < 5; k++) {
            const value = attempts[k][i];
            if (value <= 0 || value >= second) continue;
            if (value < best) {
              second = best;
              best = value;
            } else second = value;
          }
          if (second < Infinity) seconds[i] = second;
        }
      }
      const five = new Int32Array(5);
      const rows = [];
      for (const i of smallest(seconds, t.rows, o.limit)) {
        for (let k = 0; k < 5; k++) five[k] = attempts[k][i] > 0 ? attempts[k][i] : DNF;
        five.sort();
        for (let k = 1; k < 4; k++) {
          if (five[k] < DNF) rows.push({ person: person[i], value: five[k], average: average[i], comp: t.comp[i], row: i });
        }
      }
      return top(rows, { by: ['value'], then: (a, b) => a.row - b.row, limit: o.limit });
    },
  },
  {
    id: 'best-potential-fmc-mean',
    title: 'Best potential FMC mean',
    group: GROUP,
    about: 'The rounds of Fewest Moves with the best mean of three, had one person found the best solution of every attempt.',
    sources: { klosko: 'best_potential_fmc_mean' },
    needs: ['best', 'attempts'],
    options: ['region'],
    tables: () => ['333fm'],
    columns: [
      { key: 'comp', label: 'Competition', type: 'comp' },
      { key: 'value', label: 'Mean', type: 'result', event: '333fm', kind: 'average' },
      { key: 'first', label: 'Attempt 1', type: 'number' },
      { key: 'second', label: 'Attempt 2', type: 'number' },
      { key: 'third', label: 'Attempt 3', type: 'number' },
    ],
    notes: ['For each of the three attempts of a round the best result anybody had in it is taken; the mean of the three is what is listed.',
      'A round counts when each of its three attempts was solved by somebody. A competition with several such rounds is listed once for each.',
      'The region is where the competition was held.'],
    run(d, o) {
      const t = d.table('333fm');
      const mask = d.compInRegion(o.region);
      const { attempts } = t;
      const { from, comp, count } = t.rounds;
      const values = new Int32Array(count);
      const bests = [new Int32Array(count), new Int32Array(count), new Int32Array(count)];
      for (let r = 0; r < count; r++) {
        if (mask && !mask[comp[r]]) continue;
        for (let k = 0; k < 3; k++) {
          let best = 0;
          for (let i = from[r]; i < from[r + 1]; i++) {
            const value = attempts[k][i];
            if (value > 0 && (best === 0 || value < best)) best = value;
          }
          bests[k][r] = best;
        }
        if (bests[0][r] && bests[1][r] && bests[2][r]) values[r] = Math.round(((bests[0][r] + bests[1][r] + bests[2][r]) * 100) / 3);
      }
      const rows = smallest(values, count, o.limit)
        .map((r) => ({ comp: comp[r], value: values[r], first: bests[0][r], second: bests[1][r], third: bests[2][r], round: r }));
      return top(rows, { by: ['value'], then: (a, b) => a.round - b.round, limit: o.limit });
    },
  },
  {
    id: 'most-solves-before-bld-success',
    title: 'Most solves before a successful BLD attempt',
    group: GROUP,
    about: 'Who needed the most blindfolded attempts in competition before the first one was a success.',
    sources: { klosko: 'most_solves_before_bld_success' },
    needs: ['person', 'best', 'attempts'],
    options: ['event', 'region'],
    event: { default: '333bf', only: (event) => BLIND.includes(event.id) },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Attempts', title: 'Attempts before the first success', type: 'number' },
      { key: 'comp', label: 'First success', type: 'comp' },
    ],
    notes: ['Counted are the attempts of somebody in the event that came before their first success: all of them DNFs.',
      'Listed is only who has had a success by the day. An attempt that was not started (DNS) is no attempt.'],
    run(d, o) {
      const t = d.table(o.event);
      const { person, rows, attempts } = t;
      const failed = t.dnf;
      const solved = t.solved;
      const before = new Int32Array(d.people);
      const success = new Int32Array(d.people).fill(-1);          // the row of the first success
      for (let i = 0; i < rows; i++) {
        const p = person[i];
        if (success[p] >= 0) continue;
        if (!solved[i]) {
          before[p] += failed[i];
          continue;
        }
        success[p] = i;
        for (let k = 0; k < 5 && attempts[k][i] <= 0; k++) if (attempts[k][i] === -1) before[p]++;
      }
      for (let p = 0; p < d.people; p++) if (success[p] < 0) before[p] = 0;
      return topPeople(d, before, o, { more: (p) => ({ comp: t.comp[success[p]] }) });
    },
  },
];
