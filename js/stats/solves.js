// Cubing Time Machine – statistics about solves and milestones: how much somebody has solved, and how fast
// they got somewhere. js/stats/index.js says what a statistic is, data.js what it is given and lib.js what helps.

import { startOfYear } from '../core/dates.js';
import { number } from '../core/text.js';
import { topPeople, firstVisits } from './lib.js';
import { yearChoices } from './run.js';

const GROUP = 'Solves and milestones';
const MILESTONES = [1000, 5000, 10000, 15000, 20000];
const BARRIERS = [5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 90, 120, 180, 240, 300, 600];
const DAYS_PER_YEAR = 365.25;
const NONE = 0x7fffffff;         // no result yet: every result is better

const currentIds = (_o, events) => events.filter((event) => !event.retired).map((event) => event.id);

/** Per visit of d.visits: how many attempts were solved there and how many were made, in the tables of the view. */
function solvesByVisit(d) {
  const solved = new Int32Array(d.visits.rows);
  const tried = new Int32Array(d.visits.rows);
  for (const t of d.tables) {
    const { visit, rows } = t;
    const done = t.solved;
    const failed = t.dnf;
    for (let i = 0; i < rows; i++) {
      solved[visit[i]] += done[i];
      tried[visit[i]] += done[i] + failed[i];
    }
  }
  return { solved, tried };
}

/**
 * Who got a result in every event the soonest after their first competition: a single in each of the tables of
 * the view, and with `averages` an average too. An event counts when anybody had such a result by the day.
 * Returns rows { rank, person, days, comp, date }: where and when the last of them came.
 */
function allEvents(d, o, averages) {
  const { end } = d.comps;
  const bits = averages ? 3 : 1;
  const seen = new Uint8Array(d.people);
  const have = new Uint8Array(d.people);
  const date = new Int32Array(d.people);
  const where = new Int32Array(d.people);
  let wanted = 0;
  for (const t of d.tables) {
    const { ok, person, comps } = t;
    let any = 0;
    seen.fill(0);
    for (let j = 0; j < comps.count; j++) {
      const day = comps.end[j];
      for (let i = comps.from[j]; i < comps.from[j + 1]; i++) {
        const p = person[i];
        const fresh = ok[i] & bits & ~seen[p];          // what the person has for the first time
        if (!fresh) continue;
        seen[p] |= fresh;
        any |= fresh;
        have[p] += fresh === 3 ? 2 : 1;
        if (day >= date[p]) {
          date[p] = day;
          where[p] = comps.comp[j];
        }
      }
    }
    wanted += any === 3 ? 2 : any ? 1 : 0;
  }
  const first = firstVisits(d);
  const days = new Int32Array(d.people).fill(-1);
  for (let p = 0; p < d.people; p++) if (wanted && have[p] === wanted) days[p] = date[p] - end[d.visits.comp[first[p]]];
  return topPeople(d, days, o, { key: 'days', min: 0, smallest: true, more: (p) => ({ comp: where[p], date: date[p] }) });
}

const ALL_EVENTS_NOTES = [
  'Counted are the events that are still held today, and of those the ones somebody had such a result in by the day: before an event was first held, nobody needed it.',
  'The days run from the last day of the first competition to the last day of the competition where the last missing result came.',
  'Jonatan Kłosko’s lists go from first day to first day, and cubing.com does too and counts both days; so their numbers are a day or two off ours.',
];

export default [
  {
    id: 'most-solves',
    title: 'Most completed solves',
    group: GROUP,
    about: 'Who has completed the most solves in competition.',
    sources: { klosko: 'most_completed_solves', cubing: 'most-solves' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Solved', type: 'number' },
      { key: 'attempts', label: 'Attempts', type: 'number' },
    ],
    notes: ['An attempt is solved when it has a result; the attempts are the solved ones and the DNFs.'],
    run(d, o) {
      const solved = new Int32Array(d.people);
      const tried = new Int32Array(d.people);
      for (const t of d.tables) {
        const { person, rows } = t;
        const done = t.solved;
        const failed = t.dnf;
        for (let i = 0; i < rows; i++) {
          solved[person[i]] += done[i];
          tried[person[i]] += done[i] + failed[i];
        }
      }
      return topPeople(d, solved, o, { more: (person) => ({ attempts: tried[person] }) });
    },
  },
  {
    id: 'most-solves-by-a-person-at-a-competition',
    title: 'Most solves by one person at a competition',
    group: GROUP,
    about: 'Who completed the most solves at a single competition.',
    sources: { cubing: 'most-solves-person-competition' },
    needs: ['visits', 'person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Solved', type: 'number' },
      { key: 'attempts', label: 'Attempts', type: 'number' },
      { key: 'comp', label: 'Competition', type: 'comp' },
    ],
    notes: ['An attempt is solved when it has a result; the attempts are the solved ones and the DNFs.',
      'Everybody is listed once, with the competition they solved the most at: the earliest of several.',
      'The region is the one of the person, wherever the competition was.'],
    run(d, o) {
      const { solved, tried } = solvesByVisit(d);
      const { person, comp, rows } = d.visits;
      const most = new Int32Array(d.people);
      const at = new Int32Array(d.people);
      for (let i = 0; i < rows; i++) {
        if (solved[i] > most[person[i]]) {
          most[person[i]] = solved[i];
          at[person[i]] = i;
        }
      }
      return topPeople(d, most, o, { more: (p) => ({ attempts: tried[at[p]], comp: comp[at[p]] }) });
    },
  },
  {
    id: 'most-solves-in-a-year',
    title: 'Most solves in a year',
    group: GROUP,
    about: 'Who completed the most solves in the competitions of one year.',
    sources: { cubing: 'most-solves-year?year=2026' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    choices: [{ key: 'year', label: 'Year', values: yearChoices }],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Solved', type: 'number' },
      { key: 'attempts', label: 'Attempts', type: 'number' },
    ],
    notes: ['An attempt is solved when it has a result; the attempts are the solved ones and the DNFs.',
      'A competition belongs to the year of its last day; cubing.com takes its first day, so one that runs over New Year counts a year earlier there.',
      'Of the year the chosen day is in, only what was over by that day is counted, and later years are not offered.'],
    run(d, o) {
      const from = startOfYear(o.year);
      const to = startOfYear(o.year + 1);
      const solved = new Int32Array(d.people);
      const tried = new Int32Array(d.people);
      for (const t of d.tables) {
        const { person, comps } = t;
        const done = t.solved;
        const failed = t.dnf;
        for (let j = comps.count - 1; j >= 0 && comps.end[j] >= from; j--) {
          if (comps.end[j] >= to) continue;
          for (let i = comps.from[j]; i < comps.from[j + 1]; i++) {
            solved[person[i]] += done[i];
            tried[person[i]] += done[i] + failed[i];
          }
        }
      }
      return topPeople(d, solved, o, { more: (person) => ({ attempts: tried[person] }) });
    },
  },
  {
    id: 'solves-milestones',
    title: 'Shortest time to a number of solves',
    group: GROUP,
    about: 'Who needed the fewest days from their first competition to a number of completed solves.',
    sources: { klosko: 'shortest_time_to_achieve_solves_milestone' },
    needs: ['visits', 'person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    choices: [{ key: 'milestone', label: 'Solves', values: MILESTONES.map((count) => [count, number(count)]) }],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'comp', label: 'Reached at', type: 'comp' },
      { key: 'date', label: 'Date', type: 'date' },
    ],
    notes: ['An attempt is solved when it has a result. The solves of a competition all count on its last day.',
      'The days run from the last day of the first competition to the last day of the competition where the number was reached.',
      'Jonatan Kłosko’s list goes from first day to first day and counts both, so its numbers are a day or two off ours.',
      'With one event chosen, the solves are those of that event; the days still run from the first competition of all.'],
    run(d, o) {
      const { solved } = solvesByVisit(d);
      const { person, comp, rows } = d.visits;
      const { end } = d.comps;
      const total = new Int32Array(d.people);
      const first = new Int32Array(d.people).fill(-1);
      const reached = new Int32Array(d.people).fill(-1);
      const days = new Int32Array(d.people).fill(-1);
      for (let i = 0; i < rows; i++) {
        const p = person[i];
        if (first[p] < 0) first[p] = comp[i];
        if (reached[p] >= 0) continue;
        total[p] += solved[i];
        if (total[p] >= o.milestone) {
          reached[p] = comp[i];
          days[p] = end[comp[i]] - end[first[p]];
        }
      }
      return topPeople(d, days, o, { key: 'days', min: 0, smallest: true, more: (p) => ({ comp: reached[p], date: end[reached[p]] }) });
    },
  },
  {
    id: 'longest-time-to-sub-10',
    title: 'Longest time to a sub-10 average',
    group: GROUP,
    about: 'Who took the longest from their first competition to a result under a barrier: a 3x3x3 average under 10 seconds to begin with.',
    sources: { klosko: 'longest_time_to_sub_10' },
    needs: ['visits', 'person', 'best', 'average'],
    options: ['region', 'event', 'kind'],
    event: { default: '333', only: (event) => event.format !== 'multi' },
    kind: { default: 'average' },
    choices: [{ key: 'under', label: 'Under', values: BARRIERS.map((value) => [value, String(value)]), default: 10 }],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'years', label: 'Years', type: 'decimal' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'comp', label: 'Reached at', type: 'comp' },
      { key: 'value', label: 'Result', type: 'result' },
    ],
    notes: ['The barrier is in seconds, and in moves for the fewest moves. Listed are those who got under it, by how long that took.',
      'The time runs from the last day of the first competition of all, whatever was solved there, to the last day of the competition with the first result under it.',
      `A year is ${DAYS_PER_YEAR} days. Jonatan Kłosko’s list goes by the first days of the competitions, which can change the last digit.`],
    run(d, o) {
      const t = d.table(o.event);
      const values = o.kind === 'average' ? t.average : t.best;
      const barrier = t.info.format === 'number' && o.kind !== 'average' ? o.under : o.under * 100;
      const { person, comps } = t;
      const { end } = d.comps;
      const first = firstVisits(d);
      const days = new Int32Array(d.people).fill(-1);
      const row = new Int32Array(d.people);
      const reached = new Int32Array(d.people);
      for (let j = 0; j < comps.count; j++) {
        for (let i = comps.from[j]; i < comps.from[j + 1]; i++) {
          const p = person[i];
          if (values[i] <= 0 || values[i] >= barrier || days[p] >= 0) continue;
          days[p] = comps.end[j] - end[d.visits.comp[first[p]]];
          row[p] = i;
          reached[p] = comps.comp[j];
        }
      }
      return topPeople(d, days, o, { key: 'days', min: 0, more: (p) => ({ years: days[p] / DAYS_PER_YEAR, comp: reached[p], value: values[row[p]] }) });
    },
  },
  {
    id: 'shortest-time-to-all-singles',
    title: 'Shortest time to get all singles',
    group: GROUP,
    about: 'Who needed the fewest days from their first competition to a successful single in every event.',
    sources: { klosko: 'shortest_time_to_get_all_singles' },
    needs: ['visits', 'person'],
    options: ['region'],
    tables: currentIds,
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'comp', label: 'Completed at', type: 'comp' },
    ],
    notes: ALL_EVENTS_NOTES,
    run: (d, o) => allEvents(d, o, false),
  },
  {
    id: 'shortest-time-to-all-singles-and-averages',
    title: 'Shortest time to get all singles and averages',
    group: GROUP,
    about: 'Who needed the fewest days from their first competition to a single and an average in every event.',
    sources: { klosko: 'shortest_time_to_get_all_singles_and_averages' },
    needs: ['visits', 'person'],
    options: ['region'],
    tables: currentIds,
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'comp', label: 'Completed at', type: 'comp' },
    ],
    notes: [...ALL_EVENTS_NOTES, 'The multi-blind has no average, so its single is all it asks for.'],
    run: (d, o) => allEvents(d, o, true),
  },
  {
    id: 'all-events-achievers',
    title: 'All events achievers',
    group: GROUP,
    about: 'Who has a single and an average in every event, and how many days after their first competition they had them all.',
    sources: { cubing: 'all-events-achiever' },
    needs: ['visits', 'person'],
    options: ['region'],
    tables: currentIds,
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'date', label: 'Date', type: 'date' },
    ],
    notes: [...ALL_EVENTS_NOTES, 'The multi-blind has no average, so its single is all it asks for.'],
    run: (d, o) => allEvents(d, o, true),
  },
  {
    id: 'longest-streak-of-personal-records',
    title: 'Longest streak of competitions with a personal record',
    group: GROUP,
    about: 'Who set a personal record at the most competitions in a row.',
    sources: { klosko: 'longest_streak_of_personal_records' },
    needs: ['visits', 'person', 'best', 'average'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Competitions', type: 'number' },
      { key: 'from', label: 'Started at', type: 'comp' },
      { key: 'to', label: 'Ended at', type: 'comp' },
    ],
    notes: ['A competition has a personal record when a single or an average there was at least as good as all of the person’s earlier ones in the event.',
      'Equalling the best counts, as on the profiles of the WCA, and so does the first result in an event.',
      'Somebody’s competitions follow each other by their last day. The longest streak of each person is listed, the earliest of equally long ones.',
      '“Ended at” is the competition that broke the streak: the first one without a personal record. None is named while the streak was still running on the day.'],
    run(d, o) {
      const record = new Uint8Array(d.visits.rows);
      const single = new Int32Array(d.people);
      const average = new Int32Array(d.people);
      for (const t of d.tables) {
        const { person, visit, best, rows } = t;
        const mean = t.average;
        single.fill(NONE);
        average.fill(NONE);
        for (let i = 0; i < rows; i++) {
          const p = person[i];
          if (best[i] > 0 && best[i] <= single[p]) {
            single[p] = best[i];
            record[visit[i]] = 1;
          }
          if (mean[i] > 0 && mean[i] <= average[p]) {
            average[p] = mean[i];
            record[visit[i]] = 1;
          }
        }
      }
      const { person, comp, rows } = d.visits;
      const run = new Int32Array(d.people);              // the streak that is running, and the visit it began with
      const began = new Int32Array(d.people);
      const longest = new Int32Array(d.people);
      const from = new Int32Array(d.people);
      const broken = new Int32Array(d.people).fill(-1);  // the visit that ended the longest streak
      for (let i = 0; i < rows; i++) {
        const p = person[i];
        if (!record[i]) {
          if (run[p] === longest[p] && from[p] === began[p]) broken[p] = i;
          run[p] = 0;
        } else {
          if (run[p]++ === 0) began[p] = i;
          if (run[p] > longest[p]) {
            longest[p] = run[p];
            from[p] = began[p];
            broken[p] = -1;
          }
        }
      }
      return topPeople(d, longest, o, { more: (p) => ({ from: comp[from[p]], to: broken[p] < 0 ? null : comp[broken[p]] }) });
    },
  },
];
