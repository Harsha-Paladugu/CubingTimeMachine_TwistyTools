// Cubing Time Machine – statistics about medals and places: who finished where in the finals.
// js/stats/index.js says what a statistic is, data.js what it is given and lib.js what helps.

import { top, topPeople, eachFinal, medalled, DUAL_ROUNDS } from './lib.js';

const GROUP = 'Medals and places';
const ALL_EVENTS = { all: 'All events', default: 'all' };
const MEDAL_COLUMNS = [
  { key: 'gold', label: 'Gold', type: 'number' },
  { key: 'silver', label: 'Silver', type: 'number' },
  { key: 'bronze', label: 'Bronze', type: 'number' },
  { key: 'total', label: 'Medals', type: 'number' },
];
const MEDAL_NOTES = ['A medal is one of the first three places of a final, with a successful result.',
  'The list goes by gold medals, then by silver and by bronze ones.', DUAL_ROUNDS];
const ABROAD_NOTES = [MEDAL_NOTES[0],
  'It was won abroad when the competition was held in another country than the one its winner stood for there.'
  + ' A competition that was held in several countries at once is abroad for everybody.',
  MEDAL_NOTES[1], DUAL_ROUNDS];

/**
 * The medals of the tables of a view: [gold, silver, bronze], each a number per owner. `ownerOf(t)` gives for
 * a table the function that says whose medal row i of a final at competition comp is: a number below
 * `owners`, or -1 for a medal that is left out.
 */
function countMedals(d, owners, ownerOf) {
  const medals = [null, new Int32Array(owners), new Int32Array(owners), new Int32Array(owners)];
  for (const t of d.tables) {
    const { pos } = t;
    const owner = ownerOf(t);
    eachFinal(d, t, (from, to, comp) => {
      for (let i = from; i < to; i++) {
        if (!medalled(t, i)) continue;
        const who = owner(i, comp);
        if (who >= 0) medals[pos[i]][who]++;
      }
    });
  }
  return medals.slice(1);
}

/** The owners with a medal that `keep` lets count (all of them without one), the most gold first: `key` of a row is the owner. */
function medalList([gold, silver, bronze], key, keep, o) {
  const rows = [];
  for (let who = 0; who < gold.length; who++) {
    const total = gold[who] + silver[who] + bronze[who];
    if (total && (!keep || keep[who])) rows.push({ [key]: who, gold: gold[who], silver: silver[who], bronze: bronze[who], total });
  }
  return top(rows, { by: ['-gold', '-silver', '-bronze'], then: (a, b) => a[key] - b[key], limit: o.limit });
}

/**
 * Whose medal a row is when only those from abroad count: the person - with `byCountry` the country they stood
 * for - where that country is not the one the competition was held in, else -1.
 */
function abroad(d, byCountry) {
  const { country } = d.visits;
  const host = d.comps.country;
  return (t) => {
    const { visit, person } = t;
    return (i, comp) => {
      const stoodFor = country[visit[i]];
      return stoodFor === host[comp] ? -1 : byCountry ? stoodFor : person[i];
    };
  };
}

/** Per person: how often they finished a round in `place` with a successful result: a final, or with `all` any round. */
function placesOf(d, place, all) {
  const counts = new Int32Array(d.people);
  for (const t of d.tables) {
    const { pos, ok, person } = t;
    const count = (from, to) => {
      for (let i = from; i < to; i++) if (pos[i] === place && (ok[i] & 1)) counts[person[i]]++;
    };
    if (all) count(0, t.rows);
    else eachFinal(d, t, count);
  }
  return counts;
}

/** A statistic that counts one place: in every round or in the finals only, and `rounds` says which it begins with. */
const placeStatistic = ({ id, title, place, word, rounds, sources, notes = [] }) => ({
  id,
  title,
  group: GROUP,
  about: `Who has finished ${word} the most often.`,
  sources,
  needs: ['person'],
  options: ['region', 'event'],
  event: ALL_EVENTS,
  choices: [{ key: 'rounds', label: 'Rounds', values: [['all', 'All rounds'], ['final', 'Finals only']], default: rounds }],
  columns: [
    { key: 'person', label: 'Person', type: 'person' },
    { key: 'count', label: `${word[0].toUpperCase()}${word.slice(1)} places`, type: 'number' },
  ],
  notes: [`Counted are the rounds somebody finished in ${word} place with a successful result: every round, or the finals only.`,
    'People who share a place all have it.', ...notes,
    'Two dual rounds - ranked together, by the better result of everybody - count as one round, with the place of that ranking.'],
  run: (d, o) => topPeople(d, placesOf(d, place, o.rounds === 'all'), o),
});

const byName = new Intl.Collator('en');

export default [
  {
    id: 'medal-collection',
    title: 'Best medal collection',
    group: GROUP,
    about: 'Who has won the most gold, silver and bronze medals.',
    sources: { wca: 'best-medal-collection', cubing: ['medal-collection', 'medal-collection-event?eventId=333'] },
    needs: ['person'],
    options: ['region', 'event'],
    event: ALL_EVENTS,
    columns: [{ key: 'person', label: 'Person', type: 'person' }, ...MEDAL_COLUMNS],
    notes: MEDAL_NOTES,
    run(d, o) {
      const everybody = (t) => {
        const { person } = t;
        return (i) => person[i];
      };
      return medalList(countMedals(d, d.people, everybody), 'person', d.inRegion(o.region), o);
    },
  },
  {
    id: 'medals-from-abroad-by-country',
    title: 'Best medal collection from abroad by country',
    group: GROUP,
    about: 'Which countries’ people have won the most medals at competitions in other countries.',
    sources: { klosko: 'best_medal_collection_from_abroad_by_country' },
    needs: ['person', 'visits'],
    options: ['region', 'event'],
    event: ALL_EVENTS,
    columns: [{ key: 'country', label: 'Country', type: 'country' }, ...MEDAL_COLUMNS],
    notes: [...ABROAD_NOTES, 'A medal counts for the country its winner stood for at that competition, whatever country they stood for later.'],
    run: (d, o) => medalList(countMedals(d, d.countries.length, abroad(d, true)), 'country', d.countriesIn(o.region), o),
  },
  {
    id: 'medals-from-abroad-by-person',
    title: 'Best medal collection from abroad by person',
    group: GROUP,
    about: 'Who has won the most medals at competitions in other countries than their own.',
    sources: { klosko: 'best_medal_collection_from_abroad_by_person' },
    needs: ['person', 'visits'],
    options: ['region', 'event'],
    event: ALL_EVENTS,
    columns: [{ key: 'person', label: 'Person', type: 'person' }, ...MEDAL_COLUMNS],
    notes: ABROAD_NOTES,
    run: (d, o) => medalList(countMedals(d, d.people, abroad(d, false)), 'person', d.inRegion(o.region), o),
  },
  placeStatistic({ id: 'most-second-places', title: 'Most second places', place: 2, word: 'second', rounds: 'all',
    sources: { cubing: ['most-second', 'most-second-event?eventId=333'] } }),
  placeStatistic({ id: 'most-third-places', title: 'Most third places', place: 3, word: 'third', rounds: 'all', sources: { cubing: 'most-third' } }),
  placeStatistic({ id: 'most-fourth-places', title: 'Most fourth places', place: 4, word: 'fourth', rounds: 'final',
    sources: { klosko: 'most_4th_places', cubing: ['most-fourth', 'most-fourth-event?eventId=333'] },
    notes: ['Jonatan Kłosko’s list counts the finals only, cubing.com’s every round.'] }),
  {
    id: 'most-finals',
    title: 'Most finals',
    group: GROUP,
    about: 'Who has taken part in the most finals.',
    sources: { klosko: 'most_finals' },
    needs: ['person'],
    options: ['region', 'event'],
    event: ALL_EVENTS,
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Finals', type: 'number' },
    ],
    notes: ['A final counts for everybody who has a result in it, successful or not.',
      'Two dual rounds that end with the final - ranked together, by the better result of everybody - are one final for everybody in either.'],
    run(d, o) {
      const counts = new Int32Array(d.people);
      for (const t of d.tables) {
        const { person, pos } = t;
        eachFinal(d, t, (from, to) => {
          for (let i = from; i < to; i++) if (pos[i] > 0) counts[person[i]]++;       // without a place: somebody's other row in dual rounds
        });
      }
      return topPeople(d, counts, o);
    },
  },
  {
    id: 'complete-competition-winners',
    title: 'Complete competition winners',
    group: GROUP,
    about: 'Who has won every event of a competition, and how many events that were.',
    sources: { klosko: 'complete_competition_winners' },
    needs: ['person', 'names'],
    options: ['region'],
    columns: [
      { key: 'events', label: 'Events', type: 'number' },
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'comp', label: 'Competition', type: 'comp' },
      { key: 'date', label: 'Date', type: 'date' },
    ],
    notes: ['An event is won by taking the first place of its final with a successful result.',
      'A complete winner is the only person who won anything at a competition: nobody else won an event, and no first place was shared.',
      'An event whose final nobody finished successfully has no winner and is not counted.',
      'The list goes by the number of events, then by name and by the day of the competition.', DUAL_ROUNDS],
    run(d, o) {
      // Per competition: who won there (-1 nobody yet, -2 more than one person) and how many events have a winner.
      const winner = new Int32Array(d.comps.count).fill(-1);
      const events = new Uint8Array(d.comps.count);
      for (const t of d.tables) {
        const { pos, ok, person } = t;
        let last = -1;
        eachFinal(d, t, (from, to, comp) => {
          for (let i = from; i < to; i++) {
            if (pos[i] !== 1 || !(ok[i] & 1)) continue;
            if (comp !== last) events[comp]++;
            last = comp;
            if (winner[comp] === -1) winner[comp] = person[i];
            else if (winner[comp] !== person[i]) winner[comp] = -2;
          }
        });
      }
      const mask = d.inRegion(o.region);
      const rows = [];
      for (let at = 0; at < d.held; at++) {
        const comp = d.order[at];
        const person = winner[comp];
        if (person >= 0 && (!mask || mask[person])) rows.push({ events: events[comp], person, comp, date: d.comps.end[comp] });
      }
      const name = (row) => d.personName(row.person);
      return top(rows, { by: ['-events'], then: (a, b) => byName.compare(name(a), name(b)) || a.date - b.date || a.comp - b.comp, limit: o.limit });
    },
  },
];
