// Cubing Time Machine – statistics about delegates: who delegated how many competitions, with whom, and how
// many records were set under their eyes. js/stats/index.js says what a statistic is, data.js what it is given
// and lib.js what helps.

import { LIMIT, top, recordsByCompetition } from './lib.js';

const DAYS_PER_YEAR = 365.25;

const HELD = 'The region is where the competitions were held, not where the delegate is from.';
const NAMES = 'The WCA’s export names the delegates of a competition and nothing else: two delegates of the same name count as one.';

/** Puts delegates in the order of their names. */
function byName(d) {
  const { names } = d.delegates;
  return (a, b) => (names[a] < names[b] ? -1 : names[a] > names[b] ? 1 : a - b);
}

/**
 * Per delegate: how many competitions of the region they delegated by the day (count), and the last days of
 * the first and of the last of them (first, last).
 */
function delegated(d, o) {
  const { comp, delegate, rows, names } = d.delegates;
  const mask = d.compInRegion(o.region);
  const { end } = d.comps;
  const count = new Int32Array(names.length);
  const first = new Int32Array(names.length);
  const last = new Int32Array(names.length);
  for (let i = 0; i < rows; i++) {
    if (mask && !mask[comp[i]]) continue;
    const who = delegate[i];
    if (count[who]++ === 0) first[who] = end[comp[i]];      // the pairs come by the last day of the competition
    last[who] = end[comp[i]];
  }
  return { count, first, last };
}

export default [
  {
    id: 'delegated-competitions-per-year',
    title: 'Delegated competitions per year',
    group: 'Delegates',
    about: 'Which delegates have delegated the most competitions per year, between their first and their latest one.',
    sources: { klosko: 'delegated_competition_per_year' },
    needs: ['delegates'],
    options: ['region'],
    choices: [{ key: 'min', label: 'Delegated at least', values: [5, 10, 25, 50, 100].map((count) => [count, `${count} competitions`]), default: 5 }],
    columns: [
      { key: 'delegate', label: 'Delegate', type: 'delegate' },
      { key: 'perYear', label: 'Delegated per year', type: 'decimal' },
      { key: 'count', label: 'Delegated', type: 'number' },
      { key: 'years', label: 'Years', type: 'decimal', title: 'From the first to the latest competition they delegated' },
    ],
    notes: ['The years are the time from the first to the latest competition somebody delegated, a year being 365.25 days;'
      + ' the competitions they delegated are divided by them.',
      'A competition counts on its last day. Jonatan Kłosko’s list measures the time from the first day of the first competition,'
      + ' and counts the competitions that are announced but not yet held as well.',
      'Somebody whose competitions all ended on the same day has no such time and is left out.',
      HELD, NAMES],
    run(d, o) {
      const { count, first, last } = delegated(d, o);
      const rows = [];
      for (let delegate = 0; delegate < count.length; delegate++) {
        if (count[delegate] < o.min || last[delegate] === first[delegate]) continue;
        const years = (last[delegate] - first[delegate]) / DAYS_PER_YEAR;
        rows.push({ delegate, perYear: count[delegate] / years, count: count[delegate], years });
      }
      const order = byName(d);
      return top(rows, { by: ['-perYear'], then: (a, b) => order(a.delegate, b.delegate), limit: o.limit });
    },
  },
  {
    id: 'most-delegated-competitions',
    title: 'Most delegated competitions',
    group: 'Delegates',
    about: 'Who has delegated the most competitions.',
    sources: { klosko: 'most_delegated_competitions' },
    needs: ['delegates'],
    options: ['region'],
    columns: [
      { key: 'delegate', label: 'Delegate', type: 'delegate' },
      { key: 'count', label: 'Delegated', type: 'number' },
    ],
    notes: ['A competition counts for each of its delegates, from its last day on.',
      'Jonatan Kłosko’s list also counts the competitions that are announced but not yet held.',
      HELD, NAMES],
    run(d, o) {
      const { count } = delegated(d, o);
      const rows = [];
      for (let delegate = 0; delegate < count.length; delegate++) if (count[delegate]) rows.push({ delegate, count: count[delegate] });
      const order = byName(d);
      return top(rows, { by: ['-count'], then: (a, b) => order(a.delegate, b.delegate), limit: o.limit });
    },
  },
  {
    id: 'most-frequent-delegate-pairs',
    title: 'Most frequent delegate pairs',
    group: 'Delegates',
    about: 'Which two delegates have delegated the most competitions together.',
    sources: { klosko: 'most_frequent_delegate_pairs' },
    needs: ['delegates'],
    options: ['region'],
    columns: [
      { key: 'pair', label: 'Delegates', type: 'delegates' },
      { key: 'count', label: 'Competitions', type: 'number', title: 'Competitions they delegated together' },
    ],
    notes: ['A competition counts for every two of its delegates, whoever else delegated it with them.',
      'Jonatan Kłosko’s list also counts the competitions that are announced but not yet held.',
      HELD, NAMES],
    run(d, o) {
      const { comp, delegate, rows, names } = d.delegates;
      const mask = d.compInRegion(o.region);
      const size = names.length;
      const counts = new Map();             // per pair, as the smaller number times `size` plus the larger one
      for (let from = 0, to = 0; from < rows; from = to) {
        while (to < rows && comp[to] === comp[from]) to++;
        if (mask && !mask[comp[from]]) continue;
        for (let i = from; i < to; i++) {
          for (let j = i + 1; j < to; j++) {
            const key = delegate[i] < delegate[j] ? delegate[i] * size + delegate[j] : delegate[j] * size + delegate[i];
            counts.set(key, (counts.get(key) || 0) + 1);
          }
        }
      }
      // Only the most frequent pairs can make the list: find what the last of them has, then make rows of those.
      const limit = o.limit || LIMIT;
      const values = Int32Array.from(counts.values()).sort().reverse();
      const least = values.length > limit ? values[limit - 1] : 1;
      const order = byName(d);
      const list = [];
      for (const [key, count] of counts) {
        if (count >= least) list.push({ pair: [Math.floor(key / size), key % size].sort(order), count });
      }
      return top(list, { by: ['-count'], then: (a, b) => order(a.pair[0], b.pair[0]) || order(a.pair[1], b.pair[1]), limit });
    },
  },
  {
    id: 'most-records-delegated',
    title: 'Most records delegated',
    group: 'Delegates',
    about: 'Whose competitions have seen the most world, continental and national records.',
    sources: { klosko: 'most_records_delegated' },
    needs: ['delegates', 'rounds'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [
      { key: 'delegate', label: 'Delegate', type: 'delegate' },
      { key: 'records', label: 'Records', type: 'number' },
      { key: 'world', label: 'World', type: 'number' },
      { key: 'continent', label: 'Continental', type: 'number' },
      { key: 'country', label: 'National', type: 'number' },
    ],
    notes: ['Counted are the results the WCA marked as a record when they were set, singles and averages alike, at the competitions somebody delegated.',
      'A record counts for each delegate of its competition. A world record is not counted again as a continental and a national one.',
      'The list goes by all records together; of delegates with as many, those with more world and more continental records come first.',
      HELD, NAMES],
    run(d, o) {
      const records = recordsByCompetition(d);
      const { comp, delegate, rows, names } = d.delegates;
      const mask = d.compInRegion(o.region);
      const world = new Int32Array(names.length);
      const continent = new Int32Array(names.length);
      const country = new Int32Array(names.length);
      for (let i = 0; i < rows; i++) {
        if (mask && !mask[comp[i]]) continue;
        world[delegate[i]] += records.world[comp[i]];
        continent[delegate[i]] += records.continent[comp[i]];
        country[delegate[i]] += records.country[comp[i]];
      }
      const list = [];
      for (let who = 0; who < names.length; who++) {
        const all = world[who] + continent[who] + country[who];
        if (all) list.push({ delegate: who, records: all, world: world[who], continent: continent[who], country: country[who] });
      }
      const order = byName(d);
      return top(list, { by: ['-records'], then: (a, b) => b.world - a.world || b.continent - a.continent || order(a.delegate, b.delegate), limit: o.limit });
    },
  },
];
