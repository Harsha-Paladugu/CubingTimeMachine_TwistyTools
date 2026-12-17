// Cubing Time Machine – statistics about solves and milestones: how much somebody has solved, and how fast
// they got somewhere. js/stats/index.js says what a statistic is, data.js what it is given and lib.js what helps.

import { startOfYear } from '../core/dates.js';
import { number } from '../core/text.js';
import { topPeople, firstVisits, ATTEMPT_ORDER } from './lib.js';
import { yearChoices } from './run.js';

const GROUP = 'Solves and milestones';
const MILESTONES = [1000, 5000, 10000, 15000, 20000];
const BARRIERS = [5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 90, 120, 180, 240, 300, 600];
const DAYS_PER_YEAR = 365.25;
const NONE = 0x7fffffff;         // no result yet: every result is better

// The barriers of the lists of results under one (sub-X): the steps there are, in seconds and in moves, and per
// event the lowest and the highest step it offers and the one a list begins with. The lowest is below every
// result so far, so that it is there when somebody gets under it; an event that is not named offers every step.
const STEPS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 28,
  30, 35, 40, 45, 50, 55, 60, 70, 80, 90, 100, 110, 120, 135, 150, 165, 180, 210, 240, 300, 360, 420, 480, 600, 720, 900, 1200, 1800];
const MOVES = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 32, 35, 40, 45, 50, 60, 80];
const RANGES = {
  '333': [3, 30, 6], '222': [0.75, 10, 1.5], '444': [16, 90, 25], '555': [28, 180, 50], '666': [55, 300, 90], '777': [80, 480, 120],
  '333bf': [10, 180, 20], '333fm': [16, 80, 25], '333oh': [6, 40, 10], clock: [1.5, 15, 4], minx: [20, 180, 40], pyram: [0.75, 12, 2],
  skewb: [0.75, 12, 3], sq1: [3.5, 40, 8], '444bf': [45, 900, 180], '555bf': [100, 1800, 300],
  '333ft': [14, 120, 40], magic: [0.75, 4, 1.25], mmagic: [1.5, 8, 3],
};
const BARRIER_NOTE = 'The barrier is in seconds or minutes, or in moves for Fewest Moves.';
const MEAN_OF_3 = 'A mean of 3 counts like an average of 5.';
const LONGEST = 'Each person’s longest streak is listed, the earliest of equal ones.';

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

/** The barriers a list offers for the event of the options: [[seconds or moves, what the choice says], ...]. */
function barrierChoices(hub, o) {
  const event = hub.events.find((info) => info.id === o.event);
  const moves = Boolean(event) && event.format === 'number';
  const [lowest, highest] = RANGES[o.event] || [0, Infinity];
  return (moves ? MOVES : STEPS).filter((step) => step >= lowest && step <= highest)
    .map((step) => [step, moves || step < 60 ? String(step) : `${Math.floor(step / 60)}:${String(step % 60).padStart(2, '0')}`]);
}

/** The barrier a list begins with for the event of the options. */
const firstBarrier = (o) => (RANGES[o.event] || [0, 0, 10])[2];

/** A barrier as a table has its results: for one solve, and for an average (of moves, that is in hundredths). */
const barrierOf = (t, under) => ({ solve: t.info.format === 'number' ? under : Math.round(under * 100), average: Math.round(under * 100) });

// What the lists of results under a barrier share: the events that have times or moves, and the barrier.
const UNDER = {
  options: ['region', 'event'],
  event: { default: '333', only: (event) => event.format !== 'multi' },
  choices: [{ key: 'under', label: 'Under', values: barrierChoices, default: firstBarrier, follows: 'event' }],
};

/** Whether row i of a table has a pure average: one of at least 3 solves that are all under `limit`, and nothing else. */
function isPure(t, i, limit) {
  if (t.average[i] <= 0) return false;
  let solves = 0;
  for (let k = 0; k < 5; k++) {
    const value = t.attempts[k][i];
    if (value === 0) continue;
    if (value < 0 || value >= limit) return false;
    solves++;
  }
  return solves >= 3;
}

/**
 * The longest streak of everybody. next(person, good, row) takes what somebody did, in the order it was done:
 * `good` goes on with their streak or begins one, anything else ends it. Per person then: `longest` is how long
 * their longest streak was, the earliest of equal ones, `from` the row it began with and `broken` the row that
 * ended it, -1 when nothing has.
 */
function streaks(people) {
  const run = new Int32Array(people);                // the streak that is running, and the row it began with
  const began = new Int32Array(people);
  const leads = new Uint8Array(people);              // 1 while the streak that is running is the longest
  const longest = new Int32Array(people);
  const from = new Int32Array(people);
  const broken = new Int32Array(people).fill(-1);
  const next = (p, good, row) => {
    if (!good) {
      if (leads[p]) broken[p] = row;
      leads[p] = 0;
      run[p] = 0;
    } else {
      if (run[p]++ === 0) began[p] = row;
      if (run[p] > longest[p]) {
        longest[p] = run[p];
        from[p] = began[p];
        broken[p] = -1;
        leads[p] = 1;
      }
    }
  };
  return { longest, from, broken, next };
}

/** The list of the longest streaks of a table: rows { rank, person, count, from, to }, the last two competitions. */
function longestStreaks(d, o, t, found) {
  const { comp } = t;
  return topPeople(d, found.longest, o, { more: (p) => ({ from: comp[found.from[p]], to: found.broken[p] < 0 ? null : comp[found.broken[p]] }) });
}

const streakColumns = (label) => [
  { key: 'person', label: 'Person', type: 'person' },
  { key: 'count', label, type: 'number' },
  { key: 'from', label: 'Started at', type: 'comp' },
  { key: 'to', label: 'Ended at', type: 'comp' },
];

const ALL_EVENTS_NOTES = [
  'Events that are now retired are not needed, nor are events without results by the chosen date.',
  'Days run from the first competition to the last missing result, last day to last day.',
  'Jonatan Kłosko’s lists and cubing.com go from first day to first day, so their numbers are a day or two off.',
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
    notes: ['Attempts are solves plus DNFs.'],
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
    about: 'Who completed the most solves at one competition.',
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
    notes: ['Attempts are solves plus DNFs.',
      'Each person is listed once, with their best competition.',
      'The region is that of the person, not the competition.'],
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
    about: 'Who completed the most solves in one year.',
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
    notes: ['Attempts are solves plus DNFs.',
      'A competition belongs to the year of its last day (cubing.com uses its first day).',
      'The year of the chosen date is counted up to that date.'],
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
    about: 'Fewest days from a first competition to a number of solves.',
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
    notes: ['Days run from the first competition to the one where the number was reached, last day to last day.',
      'Jonatan Kłosko’s list goes from first day to first day, so its numbers are a day or two off.',
      'With an event chosen, only its solves count, but days still run from the first competition in any event.'],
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
    about: 'Longest time from a first competition to a result under a barrier.',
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
    notes: ['The barrier is in seconds, or in moves for Fewest Moves.',
      'Time runs from the person’s first competition in any event to their first result under the barrier.',
      `A year is ${DAYS_PER_YEAR} days.`,
      'Jonatan Kłosko’s list counts from first days, not last days, which can change the last digit.'],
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
    id: 'pure-sub-x-averages',
    title: 'Pure sub-X averages',
    group: GROUP,
    about: 'Who has the most averages with every solve under a barrier.',
    needs: ['person', 'average', 'attempts'],
    ...UNDER,
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Averages', type: 'number' },
      { key: 'comp', label: 'First at', type: 'comp' },
    ],
    notes: ['Pure means every solve of the average is under the barrier, the slowest too.', 'An average with a DNF or DNS does not count.', MEAN_OF_3,
      BARRIER_NOTE],
    run(d, o) {
      const t = d.table(o.event);
      const barrier = barrierOf(t, o.under).solve;
      const { person, rows } = t;
      const count = new Int32Array(d.people);
      const first = new Int32Array(d.people);             // the row of the first of them
      for (let i = 0; i < rows; i++) {
        if (isPure(t, i, barrier) && count[person[i]]++ === 0) first[person[i]] = i;
      }
      return topPeople(d, count, o, { more: (p) => ({ comp: t.comp[first[p]] }) });
    },
  },
  {
    id: 'longest-streak-of-sub-x-solves',
    title: 'Longest streak of sub-X solves',
    group: GROUP,
    about: 'Most solves in a row under a barrier.',
    needs: ['person', 'attempts'],
    ...UNDER,
    columns: streakColumns('Solves'),
    notes: [ATTEMPT_ORDER, 'A slower solve or a DNF ends a streak.', LONGEST,
      '“Ended at” is the competition of the attempt that ended the streak, if any.', BARRIER_NOTE],
    run(d, o) {
      const t = d.table(o.event);
      const barrier = barrierOf(t, o.under).solve;
      const { person, attempts } = t;
      const { format, from, count } = t.rounds;
      const found = streaks(d.people);
      for (let r = 0; r < count; r++) {
        if (d.formats[format[r]].id === 'h') continue;    // a head-to-head final: not all of its attempts are known
        for (let i = from[r]; i < from[r + 1]; i++) {
          for (let k = 0; k < 5; k++) {
            const value = attempts[k][i];
            if (value > 0 || value === -1) found.next(person[i], value > 0 && value < barrier, i);
          }
        }
      }
      return longestStreaks(d, o, t, found);
    },
  },
  {
    id: 'longest-streak-of-sub-x-averages',
    title: 'Longest streak of sub-X averages',
    group: GROUP,
    about: 'Most averages in a row under a barrier.',
    needs: ['person', 'average'],
    also: (o) => (o.averages === 'pure' ? ['attempts'] : []),
    ...UNDER,
    choices: [...UNDER.choices, { key: 'averages', label: 'Averages', values: [['all', 'All'], ['pure', 'Pure only']] }],
    columns: streakColumns('Averages'),
    notes: ['Averages are lined up by competition (by last day) and round, skipping rounds without an average.',
      'A slower average or a DNF average ends a streak.',
      'With “Pure only”, every solve of an average must be under the barrier, and any other average ends a streak.', MEAN_OF_3, LONGEST,
      '“Ended at” is the competition of the average that ended the streak, if any.', BARRIER_NOTE],
    run(d, o) {
      const t = d.table(o.event);
      const barrier = barrierOf(t, o.under);
      const pure = o.averages === 'pure';
      const { person, average, rows } = t;
      const found = streaks(d.people);
      for (let i = 0; i < rows; i++) {
        if (average[i] === 0) continue;
        found.next(person[i], pure ? isPure(t, i, barrier.solve) : average[i] > 0 && average[i] < barrier.average, i);
      }
      return longestStreaks(d, o, t, found);
    },
  },
  {
    id: 'shortest-time-to-all-singles',
    title: 'Shortest time to get all singles',
    group: GROUP,
    about: 'Fewest days from a first competition to a single in every event.',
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
    about: 'Fewest days from a first competition to a single and average in every event.',
    sources: { klosko: 'shortest_time_to_get_all_singles_and_averages' },
    needs: ['visits', 'person'],
    options: ['region'],
    tables: currentIds,
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'comp', label: 'Completed at', type: 'comp' },
    ],
    notes: [...ALL_EVENTS_NOTES, 'Multi-Blind has no average, so only its single is needed.'],
    run: (d, o) => allEvents(d, o, true),
  },
  {
    id: 'all-events-achievers',
    title: 'All events achievers',
    group: GROUP,
    about: 'People with a single and average in every event, and how long it took.',
    sources: { cubing: 'all-events-achiever' },
    needs: ['visits', 'person'],
    options: ['region'],
    tables: currentIds,
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'date', label: 'Date', type: 'date' },
    ],
    notes: [...ALL_EVENTS_NOTES, 'Multi-Blind has no average, so only its single is needed.'],
    run: (d, o) => allEvents(d, o, true),
  },
  {
    id: 'longest-streak-of-personal-records',
    title: 'Longest streak of competitions with a personal record',
    group: GROUP,
    about: 'Most competitions in a row with a personal record.',
    sources: { klosko: 'longest_streak_of_personal_records' },
    needs: ['visits', 'person', 'best', 'average'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Competitions', type: 'number' },
      { key: 'from', label: 'Started at', type: 'comp' },
      { key: 'to', label: 'Ended at', type: 'comp' },
    ],
    notes: ['A personal record is a single or average that beats or ties the person’s best in the event.',
      'A first result in an event counts as a personal record.',
      'Each person’s longest streak is listed, the earliest of equal ones.',
      '“Ended at” is the first competition without a personal record, if any.'],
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
