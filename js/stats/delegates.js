// Cubing Time Machine – statistics about delegates and organizers: who delegated or organized how many
// competitions, with whom, and how many records were set there. Every list is written once and made for both.
// The organizers can be people or organizations, and their lists can be of either.
// js/stats/index.js says what a statistic is, data.js what it is given and lib.js what helps.

import { LIMIT, top, recordsByCompetition, yearSpan } from './lib.js';
import { anyYearChoices } from './run.js';

const DAYS_PER_YEAR = 365.25;

const HELD = 'The region is where the competition was held.';
const UPCOMING = 'Jonatan Kłosko’s list also counts competitions not yet held.';

// Whom a list of organizers is of: all of them, the people or the organizations (o.organizers).
const AMONG = { key: 'organizers', label: 'Organizers', values: [['all', 'All'], ['people', 'People'], ['organizations', 'Organizations']] };

/**
 * The two kinds of people a competition names. `part` is where the data has them (d.delegates, d.organizers)
 * and `type` the type of a column of them; `one`, `many` and `did` are the words of the texts, `notes` what
 * is said of them under every list and `choices` what every list lets the visitor choose. Each of the four
 * lists is [id, title, Jonatan Kłosko's list where he has one].
 */
const ROLES = [
  {
    part: 'delegates', type: 'delegate', group: 'Delegates', one: 'delegate', many: 'delegates', did: 'delegated',
    perYear: ['delegated-competitions-per-year', 'Delegated competitions per year', 'delegated_competition_per_year'],
    most: ['most-delegated-competitions', 'Most delegated competitions', 'most_delegated_competitions'],
    pairs: ['most-frequent-delegate-pairs', 'Most frequent delegate pairs', 'most_frequent_delegate_pairs'],
    records: ['most-records-delegated', 'Most records delegated', 'most_records_delegated'],
    notes: ['Delegates are known only by name, so those who share a name are counted together.'],
    choices: [],
  },
  {
    part: 'organizers', type: 'organizer', group: 'Organizers', one: 'organizer', many: 'organizers', did: 'organized',
    perYear: ['organized-competitions-per-year', 'Organized competitions per year'],
    most: ['most-organized-competitions', 'Most organized competitions'],
    pairs: ['most-frequent-organizer-pairs', 'Most frequent organizer pairs'],
    records: ['most-records-organized', 'Most records organized'],
    notes: ['People and organizations are told apart by their names, so a few may be wrong.',
      'Organizers marked “delegate” have also been the delegate of a competition.',
      'Organizers are known only by name, so those who share a name are counted together.'],
    choices: [AMONG],
  },
];

const capital = (word) => word[0].toUpperCase() + word.slice(1);

/** Puts the names of a list (d.delegates, d.organizers) in their order. */
function byName(list) {
  const { names } = list;
  return (a, b) => (names[a] < names[b] ? -1 : names[a] > names[b] ? 1 : a - b);
}

/**
 * Per name of a list: 1 where the options ask for it, as the people or the organizations among the organizers.
 * Nothing where they ask for everybody.
 */
function chosen(list, o) {
  if (o.organizers !== 'people' && o.organizers !== 'organizations') return null;
  const organizations = o.organizers === 'organizations' ? 1 : 0;
  return list.organization.map((is) => (is === organizations ? 1 : 0));
}

/**
 * Per name of a list: how many competitions of the region - and of the year, where the options have one - are
 * theirs by the day (count), and the last days of the first and of the last of them (first, last). Only the
 * names the options ask for are counted.
 */
function tally(d, list, o) {
  const { comp, who, rows, names } = list;
  const only = chosen(list, o);
  const mask = d.compInRegion(o.region);
  const [from, to] = yearSpan(o.year);
  const { end } = d.comps;
  const count = new Int32Array(names.length);
  const first = new Int32Array(names.length);
  const last = new Int32Array(names.length);
  for (let i = 0; i < rows; i++) {
    const day = end[comp[i]];
    if ((mask && !mask[comp[i]]) || (only && !only[who[i]]) || day < from || day >= to) continue;
    if (count[who[i]]++ === 0) first[who[i]] = day;       // the pairs come by the last day of the competition
    last[who[i]] = day;
  }
  return { count, first, last };
}

/** The four lists of one kind of people. */
function listsOf(role) {
  const { part, group, one, many, did, choices } = role;
  const Did = capital(did);
  const sources = (list) => (list[2] ? { sources: { klosko: list[2] } } : {});
  const upcoming = (list) => (list[2] ? [UPCOMING] : []);
  const NAME = { key: 'who', label: capital(one), type: role.type };
  return [
    {
      id: role.perYear[0],
      title: role.perYear[1],
      group,
      about: `${capital(many)} with the most competitions per year between their first and latest.`,
      ...sources(role.perYear),
      needs: [part],
      options: ['region'],
      choices: [{ key: 'min', label: `${Did} at least`, values: [5, 10, 25, 50, 100].map((count) => [count, `${count} competitions`]), default: 5 }, ...choices],
      columns: [
        NAME,
        { key: 'perYear', label: `${Did} per year`, type: 'decimal' },
        { key: 'count', label: Did, type: 'number' },
        { key: 'years', label: 'Years', type: 'decimal', title: `From the first to the latest competition they ${did}` },
      ],
      notes: [`Years start at the last day of the first competition${role.perYear[2] ? ' (Jonatan Kłosko’s list uses its first day)' : ''}.`,
        ...upcoming(role.perYear), HELD, ...role.notes],
      run(d, o) {
        const { count, first, last } = tally(d, d[part], o);
        const rows = [];
        for (let who = 0; who < count.length; who++) {
          if (count[who] < o.min || last[who] === first[who]) continue;
          const years = (last[who] - first[who]) / DAYS_PER_YEAR;
          rows.push({ who, perYear: count[who] / years, count: count[who], years });
        }
        const order = byName(d[part]);
        return top(rows, { by: ['-perYear'], then: (a, b) => order(a.who, b.who), limit: o.limit });
      },
    },
    {
      id: role.most[0],
      title: role.most[1],
      group,
      about: `Who has ${did} the most competitions.`,
      ...sources(role.most),
      needs: [part],
      options: ['region'],
      choices: [{ key: 'year', label: 'Year', values: anyYearChoices }, ...choices],
      columns: [NAME, { key: 'count', label: Did, type: 'number' }],
      notes: [`A competition counts for each of its ${many}.`,
        'A competition belongs to the year of its last day.',
        ...upcoming(role.most), HELD, ...role.notes],
      run(d, o) {
        const { count } = tally(d, d[part], o);
        const rows = [];
        for (let who = 0; who < count.length; who++) if (count[who]) rows.push({ who, count: count[who] });
        const order = byName(d[part]);
        return top(rows, { by: ['-count'], then: (a, b) => order(a.who, b.who), limit: o.limit });
      },
    },
    {
      id: role.pairs[0],
      title: role.pairs[1],
      group,
      about: `Pairs of ${many} with the most competitions together.`,
      ...sources(role.pairs),
      needs: [part],
      options: ['region'],
      choices,
      columns: [
        { key: 'pair', label: capital(many), type: `${role.type}s` },
        { key: 'count', label: 'Competitions', type: 'number', title: `Competitions they ${did} together` },
      ],
      notes: [`A competition counts for every pair of its ${many}.`, ...upcoming(role.pairs), HELD, ...role.notes],
      run(d, o) {
        const { comp, who, rows, names } = d[part];
        const only = chosen(d[part], o);
        const mask = d.compInRegion(o.region);
        const size = names.length;
        const counts = new Map();             // per pair, as the smaller number times `size` plus the larger one
        for (let from = 0, to = 0; from < rows; from = to) {
          while (to < rows && comp[to] === comp[from]) to++;
          if (mask && !mask[comp[from]]) continue;
          for (let i = from; i < to; i++) {
            if (only && !only[who[i]]) continue;
            for (let j = i + 1; j < to; j++) {
              if (only && !only[who[j]]) continue;
              const key = who[i] < who[j] ? who[i] * size + who[j] : who[j] * size + who[i];
              counts.set(key, (counts.get(key) || 0) + 1);
            }
          }
        }
        // Only the most frequent pairs can make the list: find what the last of them has, then make rows of those.
        const limit = o.limit || LIMIT;
        const values = Int32Array.from(counts.values()).sort().reverse();
        const least = values.length > limit ? values[limit - 1] : 1;
        const order = byName(d[part]);
        const list = [];
        for (const [key, count] of counts) {
          if (count >= least) list.push({ pair: [Math.floor(key / size), key % size].sort(order), count });
        }
        return top(list, { by: ['-count'], then: (a, b) => order(a.pair[0], b.pair[0]) || order(a.pair[1], b.pair[1]), limit });
      },
    },
    {
      id: role.records[0],
      title: role.records[1],
      group,
      about: `${capital(many)} whose competitions had the most world, continental and national records.`,
      ...sources(role.records),
      needs: [part, 'rounds'],
      options: ['region', 'event'],
      event: { all: 'All events', default: 'all' },
      choices,
      columns: [
        NAME,
        { key: 'records', label: 'Records', type: 'number' },
        { key: 'world', label: 'World', type: 'number' },
        { key: 'continent', label: 'Continental', type: 'number' },
        { key: 'country', label: 'National', type: 'number' },
      ],
      notes: ['Counts results the WCA marked as records, singles and averages.',
        `A record counts once, at its highest level, for each ${one} of its competition.`,
        HELD, ...role.notes],
      run(d, o) {
        const records = recordsByCompetition(d);
        const { comp, who, rows, names } = d[part];
        const only = chosen(d[part], o);
        const mask = d.compInRegion(o.region);
        const world = new Int32Array(names.length);
        const continent = new Int32Array(names.length);
        const country = new Int32Array(names.length);
        for (let i = 0; i < rows; i++) {
          if ((mask && !mask[comp[i]]) || (only && !only[who[i]])) continue;
          world[who[i]] += records.world[comp[i]];
          continent[who[i]] += records.continent[comp[i]];
          country[who[i]] += records.country[comp[i]];
        }
        const list = [];
        for (let at = 0; at < names.length; at++) {
          const all = world[at] + continent[at] + country[at];
          if (all) list.push({ who: at, records: all, world: world[at], continent: continent[at], country: country[at] });
        }
        const order = byName(d[part]);
        return top(list, { by: ['-records'], then: (a, b) => b.world - a.world || b.continent - a.continent || order(a.who, b.who), limit: o.limit });
      },
    },
  ];
}

export default ROLES.flatMap(listsOf);
