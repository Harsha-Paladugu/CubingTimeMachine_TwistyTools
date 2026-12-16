// Cubing Time Machine – statistics about results: the best podiums, the best results that won nothing, firsts,
// the rankings of a year, sums of ranks. js/stats/index.js says what a statistic is, data.js what it is given
// and lib.js what helps.

import { startOfYear } from '../core/dates.js';
import { top, topPeople, smallestRows, eachFinal, medalled, personalBests, ranks, DUAL_ROUNDS } from './lib.js';
import { yearChoices } from './run.js';

const GROUP = 'Results';
const PERSON = { key: 'person', label: 'Person', type: 'person' };
const COMPETITION = { key: 'comp', label: 'Competition', type: 'comp' };
const SINGLE = { key: 'single', label: 'Single', type: 'result', kind: 'single' };
const AVERAGE = { key: 'average', label: 'Average', type: 'result', kind: 'average' };

/** Per person: the row of a table that is their first by the day, -1 for those who have none. */
function firstRows(d, t) {
  const { person } = t;
  const out = new Int32Array(d.people).fill(-1);
  for (let i = t.rows - 1; i >= 0; i--) out[person[i]] = i;
  return out;
}

/** Per person: the row of the first round of a table they had a successful single in, -1 for those who have none. */
function firstSuccesses(d, t) {
  const { person, best } = t;
  const out = new Int32Array(d.people).fill(-1);
  for (let i = t.rows - 1; i >= 0; i--) if (best[i] > 0) out[person[i]] = i;
  return out;
}

/** What most finals of a table went by: 'average' or 'single'. */
function usualKind(d, t) {
  let averages = 0;
  let finals = 0;
  eachFinal(d, t, (_from, _to, _comp, r) => {
    finals++;
    if (d.formats[t.rounds.format[r]].average) averages++;
  });
  return averages * 2 > finals ? 'average' : 'single';
}

/**
 * The results of the finals next to the edge of the podium: with `onPodium` the worst that still were one of the
 * first three places, without it the best that were not. Counted is the result the places of a final went by.
 */
function podiumEdge(d, o, onPodium) {
  const t = d.table(o.event);
  const { pos, person, best, average, comp, final, byAverage, rows } = t;
  const kind = o.by === 'usual' ? usualKind(d, t) : o.by;
  const wanted = kind === 'average' ? 1 : 0;
  const values = wanted ? average : best;
  const mask = d.inRegion(o.region);
  const sign = onPodium ? -1 : 1;
  const counts = (i) => final[i] === 1 && byAverage[i] === wanted && values[i] > 0 && (onPodium ? pos[i] >= 1 && pos[i] <= 3 : pos[i] > 3)
    && (!mask || mask[person[i]]);
  const found = smallestRows(rows, (i) => (counts(i) ? sign * values[i] : NaN), o.limit);
  const list = found.map((i) => ({ person: person[i], single: best[i], average: average[i], comp: comp[i], place: pos[i], value: values[i], row: i }));
  const other = wanted ? 'single' : 'average';
  return top(list, { by: [onPodium ? '-value' : 'value'], then: (a, b) => sign * (a[other] - b[other]) || a.row - b.row, limit: o.limit });
}

const HEAD_TO_HEAD = 'A head-to-head final has no average and its places go by the matches: it is listed by the best single,'
  + ' with the finals that went by that.';
const PODIUM_EDGE = {
  group: GROUP,
  needs: ['person', 'best', 'average'],
  options: ['event', 'region'],
  choices: [{ key: 'by', label: 'Finals that went by',
    values: [['usual', 'What the event usually goes by'], ['average', 'The average'], ['single', 'The best single']] }],
  columns: [PERSON, SINGLE, AVERAGE, COMPETITION, { key: 'place', label: 'Place', type: 'number' }],
};

/** The 4BLD and 5BLD statistics: both read the first successful results of the two events. */
const BLD = {
  group: GROUP,
  needs: ['person', 'best'],
  options: ['region'],
  tables: () => ['444bf', '555bf'],
};
const bldColumns = (first, second, firstLabel, secondLabel) => [
  { key: 'days', label: 'Days', type: 'number' },
  PERSON,
  { key: 'first', label: firstLabel, type: 'result', event: first, kind: 'single' },
  { key: 'firstComp', label: 'Competition', type: 'comp' },
  { key: 'second', label: secondLabel, type: 'result', event: second, kind: 'single' },
  { key: 'secondComp', label: 'Competition', type: 'comp' },
];

// The sets of events a sum of ranks can be of: [key, label, the events in the order of the site], and what the
// columns of the events are called.
const RANK_SETS = [
  ['333-555', '3x3 to 5x5', ['333', '444', '555']],
  ['222-555', '2x2 to 5x5', ['333', '222', '444', '555']],
  ['222-777', '2x2 to 7x7', ['333', '222', '444', '555', '666', '777']],
  ['blind', '3x3 to 5x5 blindfolded', ['333bf', '444bf', '555bf']],
  ['other', 'Clock, Megaminx, Pyraminx, Skewb and Square-1', ['clock', 'minx', 'pyram', 'skewb', 'sq1']],
];
const SHORT_NAMES = { 222: '2x2', 333: '3x3', 444: '4x4', 555: '5x5', 666: '6x6', 777: '7x7', '333bf': '3BLD', '444bf': '4BLD', '555bf': '5BLD',
  clock: 'Clock', minx: 'Megaminx', pyram: 'Pyraminx', skewb: 'Skewb', sq1: 'Square-1' };
const rankSet = (o) => (RANK_SETS.find(([key]) => key === o.set) || RANK_SETS[0])[2];

export default [
  {
    id: 'best-podiums',
    title: 'Best podiums',
    group: 'Results',
    about: 'The finals whose three medallists were the best together: the sum of their results.',
    sources: { wca: 'best-podiums', cubing: 'best-podiums' },
    needs: ['person', 'best', 'average'],
    options: ['event', 'region'],
    event: { default: '333', only: (event) => event.format !== 'multi' },
    columns: [
      { key: 'comp', label: 'Competition', type: 'comp' },
      { key: 'sum', label: 'Sum', type: 'result' },
      { key: 'podium', label: 'First, second and third', type: 'results' },
    ],
    notes: ['Counted is the result the places of the final went by: the average where one was held, else the best single.',
      'A final counts when its first three places all have such a result. The region is where the competition was held.', DUAL_ROUNDS],
    run(d, o) {
      const t = d.table(o.event);
      const mask = d.compInRegion(o.region);
      const rows = [];
      eachFinal(d, t, (from, to, comp, r) => {
        if (mask && !mask[comp]) return;
        const kind = d.formats[t.rounds.format[r]].average ? 'average' : 'single';
        const values = kind === 'average' ? t.average : t.best;
        const found = [];
        for (let i = from; i < to; i++) if (medalled(t, i) && values[i] > 0) found.push(i);
        if (found.length < 3) return;
        // The first three as they finished: in dual rounds the rows of a final do not come by place.
        const podium = found.sort((a, b) => t.pos[a] - t.pos[b] || a - b).slice(0, 3).map((i) => ({ person: t.person[i], value: values[i] }));
        rows.push({ comp, kind, sum: podium[0].value + podium[1].value + podium[2].value, podium });
      });
      // An event is held one way or the other; the few finals of its early days that were not are left out.
      const usual = rows.filter((row) => row.kind === 'average').length * 2 > rows.length ? 'average' : 'single';
      return top(rows.filter((row) => row.kind === usual), { by: ['sum'], then: (a, b) => d.comps.end[a.comp] - d.comps.end[b.comp], limit: o.limit });
    },
  },
  {
    id: 'best-first-result',
    title: 'Best first result',
    group: GROUP,
    about: 'Who had the best result in the first round they ever took part in of an event.',
    sources: { wca: 'best-first-average', klosko: ['best_first_average', 'best_first_single'],
      cubing: ['best-first?type=single&eventId=333', 'best-first?type=average&eventId=333'] },
    needs: ['person', 'best', 'average'],
    options: ['event', 'kind', 'region'],
    kind: { default: 'average' },
    columns: (o) => [PERSON, { key: 'value', label: o.kind === 'single' ? 'First single' : 'First average', type: 'result' }, COMPETITION],
    notes: ['The first result of somebody is that of the first round of the event at their first competition with it.'
      + ' Who had no average there, or no successful solve, is not listed.',
      'The single is the best single of that round, as on cubing.com. Jonatan Kłosko’s list of singles takes the very first solve instead,'
      + ' so it has other numbers.',
      'The WCA’s list of averages has another round for some people; here it is always the round that was held first.'],
    run(d, o) {
      const t = d.table(o.event);
      const values = o.kind === 'average' ? t.average : t.best;
      const first = firstRows(d, t);
      const results = new Int32Array(d.people);
      for (let person = 0; person < d.people; person++) if (first[person] >= 0 && values[first[person]] > 0) results[person] = values[first[person]];
      return topPeople(d, results, o, { key: 'value', smallest: true, more: (person) => ({ comp: t.comp[first[person]] }) });
    },
  },
  {
    ...PODIUM_EDGE,
    id: 'best-result-off-podium',
    title: 'Best result not providing a podium',
    about: 'The best results of finals that were not enough for one of the first three places.',
    sources: { wca: 'best-result-not-providing-a-podium', klosko: 'best_result_off_podium' },
    notes: ['Only finals count, and of a final the result its places went by: the average where one was held, else the best single.',
      'Listed are the finals that went by what most finals of the event go by, unless the other ones are chosen.'
      + ' Results that are equal come in the order of the other result.',
      HEAD_TO_HEAD,
      'The region is the one of the person, wherever the competition was.', DUAL_ROUNDS],
    run: (d, o) => podiumEdge(d, o, false),
  },
  {
    ...PODIUM_EDGE,
    id: 'worst-result-on-podium',
    title: 'Worst result providing a podium',
    about: 'The worst results of finals that still were one of the first three places.',
    sources: { klosko: 'worst_result_on_podium' },
    notes: ['Only finals count, and of a final the result its places went by: the average where one was held, else the best single.'
      + ' A result that is a DNF is left out.',
      'Listed are the finals that went by what most finals of the event go by, unless the other ones are chosen.',
      HEAD_TO_HEAD,
      'The region is the one of the person, wherever the competition was.', DUAL_ROUNDS],
    run: (d, o) => podiumEdge(d, o, true),
  },
  {
    ...BLD,
    id: '5bld-faster-than-4bld',
    title: '5BLD became faster than 4BLD',
    about: 'Who solved the 5x5x5 blindfolded faster than their first 4x4x4 blindfolded the soonest after it.',
    sources: { wca: '5bld-became-faster-than-4bld' },
    columns: bldColumns('444bf', '555bf', 'First 4BLD', 'First faster 5BLD'),
    notes: ['The first 4x4x4 blindfolded result is the best single of the first round somebody had a success in.',
      'The 5x5x5 blindfolded result is the first one that was faster than it. Listed is who had it at a later competition.',
      'The days run from the last day of the one competition to the last day of the other; the WCA counts from first day to first day.'],
    run(d, o) {
      const four = d.table('444bf');
      const five = d.table('555bf');
      const { end } = d.comps;
      const first = firstSuccesses(d, four);
      const faster = new Int32Array(d.people).fill(-1);
      const { person, best, comp } = five;
      for (let i = five.rows - 1; i >= 0; i--) {
        const p = person[i];
        if (best[i] > 0 && first[p] >= 0 && best[i] < four.best[first[p]]) faster[p] = i;
      }
      // Who was faster in the 5x5x5 before or at the competition of their first 4x4x4 has no days to count.
      const days = new Int32Array(d.people);
      for (let p = 0; p < d.people; p++) if (faster[p] >= 0) days[p] = end[comp[faster[p]]] - end[four.comp[first[p]]];
      return topPeople(d, days, o, { key: 'days', smallest: true,
        more: (p) => ({ first: four.best[first[p]], firstComp: four.comp[first[p]], second: best[faster[p]], secondComp: comp[faster[p]] }) });
    },
  },
  {
    ...BLD,
    id: '5bld-before-4bld',
    title: '5BLD before 4BLD',
    about: 'Who solved the 5x5x5 blindfolded in competition before the 4x4x4, and how long before.',
    sources: { wca: 'competitors-who-got-5bld-before-4bld' },
    columns: bldColumns('555bf', '444bf', 'First 5BLD', 'First 4BLD'),
    notes: ['Listed is who has a successful result in both events and had the one of the 5x5x5 at an earlier competition.',
      'The first result is the best single of the first round somebody had a success in.',
      'The days run from the last day of the one competition to the last day of the other; the WCA counts from first day to first day.'],
    run(d, o) {
      const four = d.table('444bf');
      const five = d.table('555bf');
      const { end } = d.comps;
      const first4 = firstSuccesses(d, four);
      const first5 = firstSuccesses(d, five);
      const days = new Int32Array(d.people);
      for (let p = 0; p < d.people; p++) {
        if (first4[p] >= 0 && first5[p] >= 0) days[p] = end[four.comp[first4[p]]] - end[five.comp[first5[p]]];
      }
      return topPeople(d, days, o, { key: 'days',
        more: (p) => ({ first: five.best[first5[p]], firstComp: five.comp[first5[p]], second: four.best[first4[p]], secondComp: four.comp[first4[p]] }) });
    },
  },
  {
    id: 'yearly-rankings',
    title: 'Yearly rankings',
    group: GROUP,
    about: 'The best people of one year: everybody with their best result of that year alone.',
    sources: { klosko: 'yearly_rankings' },
    needs: ['person', 'best', 'average'],
    options: ['event', 'kind', 'region'],
    choices: [{ key: 'year', label: 'Year', values: yearChoices }],
    columns: [PERSON, { key: 'value', label: 'Result', type: 'result' }, COMPETITION],
    notes: ['A competition belongs to the year of its last day. Of the year the chosen day is in, only what was over by that day is counted,'
      + ' and later years are not offered.',
      'The competition is the first of the year where the result was achieved.',
      'Jonatan Kłosko’s list also shows the solves of the round; they are left out here.'],
    run(d, o) {
      const t = d.table(o.event);
      const values = o.kind === 'average' ? t.average : t.best;
      const { person, comps } = t;
      const from = startOfYear(o.year);
      const to = startOfYear(o.year + 1);
      const bests = new Int32Array(d.people);
      const where = new Int32Array(d.people);
      for (let j = 0; j < comps.count; j++) {
        if (comps.end[j] < from || comps.end[j] >= to) continue;
        for (let i = comps.from[j]; i < comps.from[j + 1]; i++) {
          const value = values[i];
          if (value > 0 && (bests[person[i]] === 0 || value < bests[person[i]])) {
            bests[person[i]] = value;
            where[person[i]] = comps.comp[j];
          }
        }
      }
      return topPeople(d, bests, o, { key: 'value', smallest: true, more: (p) => ({ comp: where[p] }) });
    },
  },
  {
    id: 'smallest-single-average-difference',
    title: 'Smallest difference between a single and an average',
    group: GROUP,
    about: 'The rounds in which somebody’s average was the closest to their best single.',
    sources: { klosko: 'smallest_diff_between_single_and_average' },
    needs: ['person', 'best', 'average'],
    options: ['event', 'region'],
    event: { only: (event) => event.format === 'time' },
    columns: [{ key: 'diff', label: 'Difference', type: 'decimal', title: 'The average less the best single, in seconds' },
      PERSON, SINGLE, AVERAGE, COMPETITION],
    notes: ['Compared are the best single and the average of one round. A round without an average does not count.',
      'Fewest moves is left out: its results are whole numbers, so a single and a mean are easily the same. Multi-blind has no averages.',
      'Results with the same difference come by the single, the faster first.'],
    run(d, o) {
      const t = d.table(o.event);
      const { person, best, average, comp } = t;
      const mask = d.inRegion(o.region);
      const found = smallestRows(t.rows, (i) => (average[i] > 0 && best[i] > 0 && (!mask || mask[person[i]]) ? average[i] - best[i] : NaN), o.limit);
      const list = found.map((i) => ({ diff: (average[i] - best[i]) / 100, person: person[i], single: best[i], average: average[i], comp: comp[i], row: i }));
      return top(list, { by: ['diff'], then: (a, b) => a.single - b.single || a.row - b.row, limit: o.limit });
    },
  },
  {
    id: 'most-frequent-results',
    title: 'Most frequent results',
    group: GROUP,
    about: 'The results of single solves that have occurred the most often.',
    sources: { klosko: 'most_frequent_results' },
    needs: ['attempts'],
    options: ['event'],
    columns: [{ key: 'count', label: 'Count', type: 'number' }, { key: 'value', label: 'Result', type: 'result', kind: 'single' }],
    notes: ['Counted is every solved attempt of every round, by everybody.',
      'A row of the results has room for five attempts here: of a head-to-head final, which has more, the first five are counted.'],
    run(d, o) {
      const t = d.table(o.event);
      const { rows } = t;
      let largest = 0;
      for (const slot of t.attempts) for (let i = 0; i < rows; i++) if (slot[i] > largest) largest = slot[i];
      const list = [];
      if (largest < 1 << 22) {
        const often = new Int32Array(largest + 1);
        for (const slot of t.attempts) for (let i = 0; i < rows; i++) if (slot[i] > 0) often[slot[i]]++;
        // Only the most frequent can make the list: find how often the last of them occurred.
        const counts = often.filter((count) => count > 0).sort().reverse();
        const least = counts.length > o.limit ? counts[o.limit - 1] : 1;
        for (let value = 1; value <= largest; value++) if (often[value] >= least) list.push({ count: often[value], value });
      } else {
        // Results that are no times (multi-blind) are too far apart to count in a list: put them in order instead.
        let solved = 0;
        for (const slot of t.attempts) for (let i = 0; i < rows; i++) if (slot[i] > 0) solved++;
        const all = new Int32Array(solved);
        let at = 0;
        for (const slot of t.attempts) for (let i = 0; i < rows; i++) if (slot[i] > 0) all[at++] = slot[i];
        all.sort();
        for (let i = 0, start = 0; i < solved; i++) {
          if (i + 1 === solved || all[i + 1] !== all[i]) {
            list.push({ count: i + 1 - start, value: all[i] });
            start = i + 1;
          }
        }
      }
      return top(list, { by: ['-count'], then: (a, b) => a.value - b.value, limit: o.limit });
    },
  },
  {
    id: 'top-100-appearances',
    title: 'Appearances in the top 100 results',
    group: GROUP,
    about: 'Whose results are among the best 100 that were ever achieved, and how many of them.',
    sources: { cubing: ['top-100?type=single&eventId=333', 'top-100?type=average&eventId=333'] },
    needs: ['person', 'best', 'average'],
    options: ['event', 'kind', 'region'],
    choices: [{ key: 'size', label: 'Best results', values: [[100, '100'], [1000, '1,000']] }],
    columns: [PERSON, { key: 'count', label: 'Appearances', type: 'number' }, { key: 'value', label: 'Best', type: 'result' }],
    notes: ['The best results are those of rounds, not of people: somebody can have many of them.'
      + ' A single is the best single of a round, so a round counts once.',
      'Results that are equal to the last of the best 100 (or 1,000) count as well.',
      'With a region the best results are those of its people.'],
    run(d, o) {
      const t = d.table(o.event);
      const values = o.kind === 'average' ? t.average : t.best;
      const { person } = t;
      const mask = d.inRegion(o.region);
      const found = smallestRows(t.rows, (i) => (values[i] > 0 && (!mask || mask[person[i]]) ? values[i] : NaN), o.size);
      const byPerson = new Map();
      for (const i of found) {
        const row = byPerson.get(person[i]) || { person: person[i], count: 0, value: values[i] };
        row.count++;
        row.value = Math.min(row.value, values[i]);
        byPerson.set(person[i], row);
      }
      return top([...byPerson.values()], { by: ['-count'], then: (a, b) => a.value - b.value || a.person - b.person, limit: o.limit });
    },
  },
  {
    id: 'sum-of-ranks',
    title: 'Sum of ranks of chosen events',
    group: GROUP,
    about: 'The best all-rounders of a few events: the places somebody has in each of them, added up.',
    sources: { wca: 'sum-of-3x34x45x5-ranks' },
    needs: ['person', 'best', 'average'],
    options: ['kind', 'region'],
    choices: [{ key: 'set', label: 'Events', values: RANK_SETS.map(([key, label]) => [key, label]) }],
    tables: (o) => rankSet(o),
    columns: (o) => [PERSON, { key: 'sum', label: 'Sum', type: 'number' },
      ...rankSet(o).map((event) => ({ key: event, label: SHORT_NAMES[event], type: 'number', title: `The place in ${SHORT_NAMES[event]}` }))],
    notes: ['The places are those among the people of the chosen region, by their personal bests.',
      'Somebody without a result in an event has the place after the last one there. Listed is who has a result in at least one of the events.'],
    run(d, o) {
      const events = rankSet(o);
      const mask = d.inRegion(o.region);
      const places = events.map((event) => ranks(personalBests(d, d.table(event), o.kind), mask));
      const sums = new Int32Array(d.people);
      const listed = new Uint8Array(d.people);
      for (const { rank, count } of places) {
        for (let p = 0; p < d.people; p++) {
          sums[p] += rank[p] || count + 1;
          if (rank[p]) listed[p] = 1;
        }
      }
      for (let p = 0; p < d.people; p++) if (!listed[p]) sums[p] = 0;
      return topPeople(d, sums, o, { key: 'sum', smallest: true,
        more: (p) => Object.fromEntries(events.map((event, at) => [event, places[at].rank[p] || places[at].count + 1])) });
    },
  },
];
