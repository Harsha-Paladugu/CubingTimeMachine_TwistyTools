// Cubing Time Machine – statistics about podiums and near misses: who stood on them how often, with whom, for
// how long in a row, and the best who never did. js/stats/index.js says what a statistic is, data.js what it is
// given and lib.js what helps.

import { top, topPeople, eachFinal, medalled, eachRecord, championshipsOf, personalBests, weekOf, DUAL_ROUNDS } from './lib.js';

/** What the last of the `limit` largest of some numbers is: a row with less cannot make a list of that length. */
function lowest(counts, limit) {
  return counts.length > limit ? Int32Array.from(counts).sort()[counts.length - limit] : 0;
}

/**
 * The streaks of podiums in a table: each(person, count, start, end) for every run of competitions in a row at
 * which somebody who took part in the event stood on its podium. `start` is the first competition of the run and
 * `end` the one that ended it, -1 for a run that still goes on.
 */
function eachStreak(d, t, each) {
  const { person, final } = t;
  const length = new Int32Array(d.people);
  const start = new Int32Array(d.people);
  const podium = new Int32Array(d.people);      // the last competition (counted from 1) somebody stood on the podium of
  const seen = new Int32Array(d.people);        // and the last one they have been looked at
  for (let j = 0; j < t.comps.count; j++) {
    const from = t.comps.from[j];
    const to = t.comps.from[j + 1];
    for (let i = from; i < to; i++) if (final[i] && medalled(t, i)) podium[person[i]] = j + 1;
    for (let i = from; i < to; i++) {
      const who = person[i];
      if (seen[who] === j + 1) continue;
      seen[who] = j + 1;
      if (podium[who] === j + 1) {
        if (length[who] === 0) start[who] = t.comps.comp[j];
        length[who]++;
      } else if (length[who]) {
        each(who, length[who], start[who], t.comps.comp[j]);
        length[who] = 0;
      }
    }
  }
  for (let who = 0; who < d.people; who++) if (length[who]) each(who, length[who], start[who], -1);
}

/** The medals of the World Championships by the day, final by final: each(row of the table t, place 1 to 3). */
function eachWorldMedal(d, each) {
  const worlds = championshipsOf(d);
  for (const t of d.tables) {
    eachFinal(d, t, (from, to, comp) => {
      if (!worlds[comp]) return;
      for (let i = from; i < to; i++) if (medalled(t, i)) each(t, i, t.pos[i]);
    });
  }
}

const MEDALS = [
  { key: 'gold', label: 'Gold', type: 'number' },
  { key: 'silver', label: 'Silver', type: 'number' },
  { key: 'bronze', label: 'Bronze', type: 'number' },
  { key: 'total', label: 'Total', type: 'number' },
];

/** What has to be a record for somebody to have held "the record" of a region: the world's (3), a continent's (2), a country's (1). */
function recordOf(d, region) {
  return region === 'world' ? 3 : d.countries.some((country) => country.continent === region) ? 2 : 1;
}

/** Calls mark(person) for everybody who had one of the first `places` places of a final of the table, with a successful result. */
function markPlaced(d, t, places, mark) {
  const { pos, ok, person } = t;
  eachFinal(d, t, (from, to) => {
    for (let i = from; i < to; i++) if (pos[i] >= 1 && pos[i] <= places && (ok[i] & 1)) mark(person[i]);
  });
}

/**
 * A list of the best who never got somewhere in an event: the people by their best result, without those
 * `reached(d, t, o, mark)` calls mark(person) for - who won, stood on the podium or held the record.
 */
const nearMiss = ({ notes, reached, ...own }) => ({
  ...own,
  group: 'Podiums and near misses',
  needs: ['person', 'best', 'average'],
  options: ['event', 'kind', 'region'],
  event: { default: '333' },
  kind: { default: 'average' },
  columns: [
    { key: 'person', label: 'Person', type: 'person' },
    { key: 'value', label: 'Result', type: 'result' },
  ],
  notes: [...notes, 'The result is the personal best, always the single for Multi-Blind.'],
  run(d, o) {
    const t = d.table(o.event);
    const kind = t.info.format === 'multi' ? 'single' : o.kind;
    const bests = personalBests(d, t, kind);
    reached(d, t, o, (person) => { bests[person] = 0; });
    const list = topPeople(d, bests, o, { key: 'value', smallest: true });
    for (const row of list) row.kind = kind;
    return list;
  },
});

export default [
  {
    id: 'most-podiums-at-a-competition',
    title: 'Most podiums at a single competition',
    group: 'Podiums and near misses',
    about: 'Who stood on the most podiums at one competition.',
    sources: { klosko: 'most_podiums_at_single_competition' },
    needs: ['visits', 'person'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Podiums', type: 'number' },
      { key: 'comp', label: 'Competition', type: 'comp' },
    ],
    notes: ['A podium is a top 3 place in a final, with a successful result.', DUAL_ROUNDS],
    run(d, o) {
      const counts = new Int32Array(d.visits.rows);
      for (const t of d.tables) {
        const { visit } = t;
        eachFinal(d, t, (from, to) => {
          for (let i = from; i < to; i++) if (medalled(t, i)) counts[visit[i]]++;
        });
      }
      const mask = d.inRegion(o.region);
      const { person, comp } = d.visits;
      const found = [];
      for (let i = 0; i < counts.length; i++) if (counts[i] && (!mask || mask[person[i]])) found.push(counts[i]);
      const least = Math.max(1, lowest(found, o.limit));
      const rows = [];
      for (let i = 0; i < counts.length; i++) {
        if (counts[i] >= least && (!mask || mask[person[i]])) rows.push({ person: person[i], count: counts[i], comp: comp[i], at: i });
      }
      return top(rows, { by: ['-count'], then: (a, b) => a.at - b.at, limit: o.limit });
    },
  },
  {
    id: 'most-podiums-together',
    title: 'Most podiums together',
    group: 'Podiums and near misses',
    about: 'Pairs or triples who stood on the same podium most often.',
    sources: { klosko: 'most_podiums_together' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    choices: [{ key: 'size', label: 'Together', values: [[2, 'Pairs'], [3, 'Triples']], default: 2 }],
    columns: [
      { key: 'people', label: 'People', type: 'people' },
      { key: 'count', label: 'Podiums', type: 'number' },
    ],
    notes: ['A podium is the top 3 of a final, with successful results.',
      'Ties can put more than 3 people on a podium.',
      'With a region, only its people are counted.', DUAL_ROUNDS],
    run(d, o) {
      const mask = d.inRegion(o.region);
      const { size } = o;
      // Everybody who stood on a podium gets a number, so that two or three of them are one number that can be sorted.
      const number = new Int32Array(d.people).fill(-1);
      for (const t of d.tables) {
        const { person } = t;
        eachFinal(d, t, (from, to) => {
          for (let i = from; i < to; i++) if (medalled(t, i) && (!mask || mask[person[i]])) number[person[i]] = 0;
        });
      }
      const people = [];
      for (let person = 0; person < d.people; person++) if (number[person] === 0) number[person] = people.push(person) - 1;
      const base = people.length;       // base ** 3 stays a whole number that is exact up to 208,000 people with a podium
      const keys = [];
      const podium = [];
      for (const t of d.tables) {
        const { person } = t;
        eachFinal(d, t, (from, to) => {
          podium.length = 0;
          for (let i = from; i < to; i++) if (medalled(t, i) && number[person[i]] >= 0) podium.push(number[person[i]]);
          if (podium.length < size) return;
          podium.sort((a, b) => a - b);
          for (let a = 0; a < podium.length; a++) {
            for (let b = a + 1; b < podium.length; b++) {
              if (size === 2) keys.push(podium[a] * base + podium[b]);
              else for (let c = b + 1; c < podium.length; c++) keys.push((podium[a] * base + podium[b]) * base + podium[c]);
            }
          }
        });
      }
      const sorted = Float64Array.from(keys).sort();
      const counts = [];
      for (let i = 0, from = 0; i < sorted.length; i++) {
        if (i + 1 === sorted.length || sorted[i + 1] !== sorted[i]) {
          counts.push(i + 1 - from);
          from = i + 1;
        }
      }
      const least = lowest(counts, o.limit);
      const name = (person) => d.personName(person);
      const rows = [];
      for (let i = 0, at = 0; at < counts.length; i += counts[at++]) {
        if (counts[at] < least) continue;
        const members = [];
        for (let key = sorted[i], k = 0; k < size; k++, key = Math.floor(key / base)) members.push(people[key % base]);
        rows.push({ people: members.sort((a, b) => (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : a - b)), count: counts[at], at: sorted[i] });
      }
      return top(rows, { by: ['-count'], then: (a, b) => a.at - b.at, limit: o.limit });
    },
  },
  {
    id: 'longest-streak-of-podiums',
    title: 'Longest streak of podiums',
    group: 'Podiums and near misses',
    about: 'Most podiums in a row by one person in one event.',
    sources: { klosko: 'longest_streak_of_podiums' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'event', label: 'Event', type: 'event' },
      { key: 'count', label: 'Podiums', type: 'number' },
      { key: 'start', label: 'Started at', type: 'comp' },
      { key: 'end', label: 'Ended at', type: 'comp', title: 'The competition that ended the streak, if any' },
    ],
    notes: ['A podium is a top 3 place in the final, with a successful result.',
      'Competing in the event without a podium ends a streak, but skipping it does not.',
      'Every streak is listed, so a person can appear more than once.', DUAL_ROUNDS],
    run(d, o) {
      const mask = d.inRegion(o.region);
      const found = { person: [], count: [], start: [], end: [], event: [] };
      for (const t of d.tables) {
        eachStreak(d, t, (person, count, start, end) => {
          if (mask && !mask[person]) return;
          found.person.push(person);
          found.count.push(count);
          found.start.push(start);
          found.end.push(end);
          found.event.push(t.event);
        });
      }
      const least = lowest(found.count, o.limit);
      const rows = [];
      for (let i = 0; i < found.count.length; i++) {
        if (found.count[i] < least) continue;
        const end = found.end[i] < 0 ? null : found.end[i];
        rows.push({ person: found.person[i], event: found.event[i], count: found.count[i], start: found.start[i], end });
      }
      return top(rows, { by: ['-count'], then: (a, b) => d.comps.end[a.start] - d.comps.end[b.start] || a.person - b.person, limit: o.limit });
    },
  },
  {
    id: 'most-competitions-before-winning',
    title: 'Most competitions before winning',
    group: 'Podiums and near misses',
    about: 'Most competitions in an event before a first win.',
    sources: { klosko: 'most_competitions_before_winning' },
    needs: ['person'],
    options: ['event', 'region'],
    event: { default: '333' },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Competitions', type: 'number' },
      { key: 'comp', label: 'First win', type: 'comp' },
    ],
    notes: ['A win is first place in a final, with a successful result.',
      'People who have not won the event are not listed.',
      'Jonatan Kłosko’s list orders competitions by first day, not last, so overlapping ones can change a count by 1.', DUAL_ROUNDS],
    run(d, o) {
      const t = d.table(o.event);
      const { person, pos, ok, final } = t;
      const counts = new Int32Array(d.people);
      const won = new Int32Array(d.people).fill(-1);
      const seen = new Int32Array(d.people);
      for (let j = 0; j < t.comps.count; j++) {
        const from = t.comps.from[j];
        const to = t.comps.from[j + 1];
        for (let i = from; i < to; i++) {
          const who = person[i];
          if (won[who] >= 0 || seen[who] === j + 1) continue;
          seen[who] = j + 1;
          counts[who]++;
        }
        for (let i = from; i < to; i++) if (final[i] && pos[i] === 1 && (ok[i] & 1) && won[person[i]] < 0) won[person[i]] = t.comps.comp[j];
      }
      // The competition of the win was counted too: without it, and nobody without a win.
      for (let who = 0; who < d.people; who++) counts[who] = won[who] < 0 ? -1 : counts[who] - 1;
      return topPeople(d, counts, o, { min: 0, more: (who) => ({ comp: won[who] }) });
    },
  },
  {
    id: 'weeks-with-a-win',
    title: 'Weeks with a win',
    group: 'Podiums and near misses',
    about: 'Most weeks with the week’s best result in an event.',
    sources: { klosko: 'winned_week_count' },
    needs: ['person', 'best', 'average'],
    options: ['event', 'kind', 'region'],
    event: { default: '333' },
    kind: { default: 'single' },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Weeks', type: 'number' },
    ],
    notes: ['A week runs Monday to Sunday, and a competition belongs to the week of its last day.',
      'Everyone tied for a week’s best result gets that week.',
      'With a region, only its people’s results are compared.',
      'Jonatan Kłosko’s list uses the first day, so some numbers are a week or two off.'],
    run(d, o) {
      const t = d.table(o.event);
      const values = o.kind === 'average' ? t.average : t.best;
      const mask = d.inRegion(o.region);
      const { person } = t;
      const { end, from, count } = t.comps;
      const wins = new Int32Array(d.people);
      const given = new Int32Array(d.people);       // the last week somebody has been given
      for (let j = 0, next = 0; j < count; j = next) {
        const week = weekOf(end[j]);
        while (next < count && weekOf(end[next]) === week) next++;
        let best = 0;
        for (let i = from[j]; i < from[next]; i++) {
          if (values[i] > 0 && (best === 0 || values[i] < best) && (!mask || mask[person[i]])) best = values[i];
        }
        for (let i = from[j]; best && i < from[next]; i++) {
          if (values[i] !== best || given[person[i]] === week || (mask && !mask[person[i]])) continue;
          given[person[i]] = week;
          wins[person[i]]++;
        }
      }
      return topPeople(d, wins, o);
    },
  },
  {
    id: 'world-championship-podiums-by-country',
    title: 'World Championship podiums by country',
    group: 'Podiums and near misses',
    about: 'World Championship medals by country.',
    sources: { klosko: 'world_championship_podiums_by_country' },
    needs: ['visits', 'person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [{ key: 'country', label: 'Country', type: 'country' }, ...MEDALS],
    notes: ['A medal is a top 3 place in a World Championship final, with a successful result.',
      'Medals count for the country represented at that championship.',
      'Sorted by gold, then silver, then bronze.'],
    run(d, o) {
      const medals = [null, new Int32Array(d.countries.length), new Int32Array(d.countries.length), new Int32Array(d.countries.length)];
      const { country } = d.visits;
      eachWorldMedal(d, (t, i, place) => { medals[place][country[t.visit[i]]]++; });
      const [, gold, silver, bronze] = medals;
      const counts = d.countriesIn(o.region);
      const rows = [];
      for (let at = 0; at < d.countries.length; at++) {
        const total = gold[at] + silver[at] + bronze[at];
        if (total && counts[at]) rows.push({ country: at, gold: gold[at], silver: silver[at], bronze: bronze[at], total });
      }
      const name = (row) => d.countries[row.country].name;
      return top(rows, { by: ['-gold', '-silver', '-bronze'], then: (a, b) => (name(a) < name(b) ? -1 : 1), limit: o.limit });
    },
  },
  {
    id: 'world-championship-podiums-by-person',
    title: 'World Championship podiums by person',
    group: 'Podiums and near misses',
    about: 'World Championship medals by person.',
    sources: { klosko: 'world_championship_podiums_by_person' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [{ key: 'person', label: 'Person', type: 'person' }, ...MEDALS],
    notes: ['A medal is a top 3 place in a World Championship final, with a successful result.',
      'Sorted by gold, then silver, then bronze.'],
    run(d, o) {
      const medals = [null, new Int32Array(d.people), new Int32Array(d.people), new Int32Array(d.people)];
      eachWorldMedal(d, (t, i, place) => { medals[place][t.person[i]]++; });
      const [, gold, silver, bronze] = medals;
      const mask = d.inRegion(o.region);
      const rows = [];
      for (let person = 0; person < d.people; person++) {
        const total = gold[person] + silver[person] + bronze[person];
        if (total && (!mask || mask[person])) rows.push({ person, gold: gold[person], silver: silver[person], bronze: bronze[person], total });
      }
      return top(rows, { by: ['-gold', '-silver', '-bronze'], then: (a, b) => a.person - b.person, limit: o.limit });
    },
  },
  nearMiss({
    id: 'uncrowned-kings',
    title: 'Uncrowned kings',
    about: 'The best people who have never won the event.',
    sources: { cubing: 'uncrowned-kings?eventId=333' },
    notes: ['A win is first place in a final, with a successful result.', DUAL_ROUNDS],
    reached: (d, t, _o, mark) => markPlaced(d, t, 1, mark),
  }),
  nearMiss({
    id: 'podium-missers',
    title: 'Podium missers',
    about: 'The best people who have never reached the podium in the event.',
    sources: { cubing: 'podium-missers?eventId=333' },
    notes: ['A podium is a top 3 place in a final, with a successful result.', DUAL_ROUNDS],
    reached: (d, t, _o, mark) => markPlaced(d, t, 3, mark),
  }),
  nearMiss({
    id: 'record-missers',
    title: 'Record missers',
    about: 'The best people who have never held the region’s record in the event.',
    sources: { cubing: 'record-missers?eventId=333' },
    notes: ['Single and average records both count.',
      'For a country any record counts, for a continent continental and world records, for the world only world records.',
      'Records set for another country or continent count too.'],
    reached(d, t, o, mark) {
      const least = recordOf(d, o.region);
      eachRecord(d, t, (row, _kind, level) => { if (level >= least) mark(t.person[row]); });
    },
  }),
];
