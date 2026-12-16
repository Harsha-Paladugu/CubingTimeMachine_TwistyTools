// Cubing Time Machine – statistics about competitions and countries: how large, how often, how many events.
// js/stats/index.js says what a statistic is, data.js what it is given and lib.js what helps.

import { countUpTo } from '../core/columns.js';
import { yearOf } from '../core/dates.js';
import { LIMIT, top, weekOf, personalBests, collator, byCountryName } from './lib.js';
import { yearChoices } from './run.js';

const GROUP = 'Competitions and countries';
const DAYS_PER_YEAR = 365.25;

const byCompName = (d) => (a, b) => collator.compare(d.comps.name[a.comp], d.comps.name[b.comp]) || a.comp - b.comp;

/** Per competition: how many people were there by the day. */
function competitorsOf(d) {
  const { comp, from, count } = d.visits.comps;
  const out = new Int32Array(d.comps.count);
  for (let j = 0; j < count; j++) out[comp[j]] = from[j + 1] - from[j];
  return out;
}

/**
 * The competitions with the largest numbers (or the smallest), of those held in the region the options ask
 * for. `values` has a number per competition; listed are those with at least `min`. Returns rows
 * { rank, comp, [key]: the number, country, date }; `more(comp)` may give further fields for a row of the list.
 */
function topComps(d, values, o, { key = 'count', min = 1, smallest = false, more = null } = {}) {
  const mask = d.compInRegion(o.region);
  const limit = o.limit || LIMIT;
  const counts = (comp) => values[comp] >= min && (!mask || mask[comp]);
  // Only the best can make the list: find the number that the last of them has, then make rows of those.
  const found = [];
  for (let at = 0; at < d.held; at++) if (counts(d.order[at])) found.push(values[d.order[at]]);
  found.sort((a, b) => (smallest ? a - b : b - a));
  const last = found.length > limit ? found[limit - 1] : null;
  const rows = [];
  for (let at = 0; at < d.held; at++) {
    const comp = d.order[at];
    const value = values[comp];
    if (!counts(comp) || (last !== null && (smallest ? value > last : value < last))) continue;
    rows.push({ comp, [key]: value, country: d.comps.country[comp], date: d.comps.end[comp] });
  }
  const list = top(rows, { by: [smallest ? key : `-${key}`], then: byCompName(d), limit });
  if (more) for (const row of list) Object.assign(row, more(row.comp));
  return list;
}

const COMP_COLUMNS = [
  { key: 'country', label: 'Country', type: 'country' },
  { key: 'date', label: 'Date', type: 'date' },
];

/** The competitions by how many people were there: the largest, or the smallest. */
const bySize = (d, o, smallest) => topComps(d, competitorsOf(d), o, { smallest });

/** Per country: how many competitions it has held by the day and, with `each`, whatever each(comp, country) adds up. */
function competitionsByCountry(d, each = null) {
  const counts = new Int32Array(d.countries.length);
  for (let at = 0; at < d.held; at++) {
    const comp = d.order[at];
    counts[d.comps.country[comp]]++;
    if (each) each(comp, d.comps.country[comp]);
  }
  return counts;
}

// A period of whole years, as two choices. What their sources fix is what they begin with.
const PERIOD = [
  { key: 'from', label: 'From', values: yearChoices, default: 2021 },
  { key: 'to', label: 'To', values: yearChoices, default: 2025 },
];
const PERIOD_NOTE = 'A competition belongs to the year of its last day (in the source: of its first day). '
  + 'Of a year that is still running on the chosen day, the competitions it has had so far count; later years are left out.';

/** The first and the last year of the period the options ask for, as far as it had come by the day. */
const periodOf = (d, o) => [Math.min(o.from, o.to), Math.min(Math.max(o.from, o.to), d.year)];

/** The columns of a list of countries with a number for each of the years first .. last. */
const yearColumns = (first, last) => [
  { key: 'country', label: 'Country', type: 'country' },
  { key: 'average', label: 'Average', type: 'decimal', title: 'Competitions per year of the period' },
  ...Array.from({ length: Math.max(0, last - first + 1) }, (_, at) => ({ key: `y${first + at}`, label: String(first + at), type: 'number' })),
];

const SUM_COLUMNS = [
  { key: 'country', label: 'Country', type: 'country' },
  { key: 'sum', label: 'Sum', type: 'number' },
];

export default [
  {
    id: 'most-competitors',
    title: 'Most competitors at a competition',
    group: GROUP,
    about: 'The competitions that the most people took part in.',
    sources: { wca: 'most-competitors', cubing: 'most-persons' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'comp', label: 'Competition', type: 'comp' },
      { key: 'count', label: 'Competitors', type: 'number' },
      ...COMP_COLUMNS,
    ],
    notes: ['A competitor is somebody who has a result at the competition, successful or not.',
      'The region is where the competition was held.'],
    run: (d, o) => bySize(d, o, false),
  },
  {
    id: 'fewest-competitors',
    title: 'Fewest competitors at a competition',
    group: GROUP,
    about: 'The competitions that the fewest people took part in.',
    sources: { klosko: 'fewest_competitors_contest' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'comp', label: 'Competition', type: 'comp' },
      { key: 'count', label: 'Competitors', type: 'number' },
      ...COMP_COLUMNS,
    ],
    notes: ['A competitor is somebody who has a result at the competition, successful or not.',
      'The region is where the competition was held. Competitions of the same size come by name.'],
    run: (d, o) => bySize(d, o, true),
  },
  {
    id: 'competitors-by-event',
    title: 'Competitors by event',
    group: GROUP,
    about: 'How many people have competed in each event.',
    sources: { wca: 'most-competitors' },
    needs: ['person'],
    options: ['region'],
    columns: [
      { key: 'event', label: 'Event', type: 'event' },
      { key: 'count', label: 'Competitors', type: 'number' },
    ],
    notes: ['Somebody has competed in an event when they have a result in it, successful or not.',
      'The events that are no longer held are listed too.'],
    run(d, o) {
      const mask = d.inRegion(o.region);
      const seen = new Uint8Array(d.people);
      const rows = [];
      d.tables.forEach((t, at) => {
        const { person } = t;
        let count = 0;
        for (let i = 0; i < t.rows; i++) {
          const who = person[i];
          if (seen[who] === at + 1) continue;
          seen[who] = at + 1;
          if (!mask || mask[who]) count++;
        }
        if (count) rows.push({ event: t.event, count });
      });
      return top(rows, { by: ['-count'], limit: o.limit });
    },
  },
  {
    id: 'competitions-by-week',
    title: 'Competitions by week',
    group: GROUP,
    about: 'The weeks with the most competitions.',
    sources: { klosko: 'competitions_count_by_week' },
    needs: [],
    options: ['region'],
    columns: [
      { key: 'week', label: 'Week', type: 'week' },
      { key: 'count', label: 'Competitions', type: 'number' },
    ],
    notes: ['A week goes from Monday to Sunday. A competition belongs to the week of its last day.',
      'The source goes by the first day, and also counts the competitions that are announced or have no results yet.',
      'The region is where the competition was held.'],
    run(d, o) {
      if (!d.held) return [];
      const mask = d.compInRegion(o.region);
      const first = weekOf(d.comps.end[d.order[0]]);
      const counts = new Int32Array(weekOf(d.day) - first + 1);
      for (let at = 0; at < d.held; at++) {
        const comp = d.order[at];
        if (!mask || mask[comp]) counts[weekOf(d.comps.end[comp]) - first]++;
      }
      const rows = [];
      counts.forEach((count, at) => { if (count) rows.push({ week: first + at, count }); });
      return top(rows, { by: ['-count'], then: (a, b) => b.week - a.week, limit: o.limit });
    },
  },
  {
    id: 'competition-days-by-region',
    title: 'Competition days by region',
    group: GROUP,
    about: 'How many days a competition takes on average, by where it was held.',
    sources: { klosko: 'competition_days_count_by_region' },
    needs: [],
    options: ['region'],
    choices: [{ key: 'by', label: 'List', values: [['country', 'Countries'], ['continent', 'Continents']], default: 'country' }],
    columns: (o) => [
      o.by === 'continent' ? { key: 'region', label: 'Region', type: 'text' } : { key: 'country', label: 'Country', type: 'country' },
      { key: 'days', label: 'Days', type: 'decimal', title: 'The days of a competition, on average' },
      { key: 'count', label: 'Competitions', type: 'number' },
    ],
    notes: ['The days of a competition are those from its first day to its last.',
      'Counted are the competitions that have results; the source also counts those that are announced or were cancelled.',
      'The countries are those of the chosen region. The continents are those the region lies in, and the world is listed without a place when it is the region.',
      'A competition held in several countries at once belongs to no continent here.'],
    run(d, o) {
      const days = new Int32Array(d.countries.length);
      const counts = competitionsByCountry(d, (comp, country) => { days[country] += d.comps.end[comp] - d.comps.start[comp] + 1; });
      const inRegion = d.countriesIn(o.region);
      if (o.by !== 'continent') {
        const rows = [];
        counts.forEach((count, country) => { if (count && inRegion[country]) rows.push({ country, days: days[country] / count, count }); });
        return top(rows, { by: ['-days'], then: byCountryName(d), limit: o.limit });
      }
      const continents = new Map();
      const world = { region: 'World', sum: 0, count: 0 };
      d.countries.forEach(({ continent }, country) => {
        world.sum += days[country];
        world.count += counts[country];
        if (!continent) return;
        if (!continents.has(continent)) continents.set(continent, { region: d.continents[continent] || continent, sum: 0, count: 0, listed: false });
        const row = continents.get(continent);
        row.sum += days[country];
        row.count += counts[country];
        if (inRegion[country]) row.listed = true;
      });
      const average = (row) => ({ region: row.region, days: row.sum / row.count, count: row.count });
      const rows = top([...continents.values()].filter((row) => row.listed && row.count).map(average),
        { by: ['-days'], then: (a, b) => collator.compare(a.region, b.region), limit: o.limit });
      if (o.region === 'world' && world.count) rows.unshift(average(world));
      return rows;
    },
  },
  {
    id: 'competitions-per-year-by-country',
    title: 'Competitions per year by country',
    group: GROUP,
    about: 'How many competitions a country has held per year since its first one.',
    sources: { klosko: 'competitions_per_year_by_country' },
    needs: [],
    options: ['region'],
    columns: [
      { key: 'country', label: 'Country', type: 'country' },
      { key: 'rate', label: 'Per year', type: 'decimal', title: 'Competitions per year' },
      { key: 'count', label: 'Competitions', type: 'number' },
      { key: 'years', label: 'Years', type: 'decimal', title: 'The years since the first competition of the country' },
    ],
    notes: ['The years go from the last day of the first competition of a country to the chosen day, a year being 365.25 days; the source goes from its first day.',
      'Counted are the competitions that have results; the source also counts those that are over and still wait for theirs.',
      'A country whose first competition ended on the chosen day itself is left out.',
      'Competitions held in several countries at once are listed as a country of their own.'],
    run(d, o) {
      const first = new Int32Array(d.countries.length).fill(-1);
      const counts = competitionsByCountry(d, (comp, country) => { if (first[country] < 0) first[country] = d.comps.end[comp]; });
      const inRegion = d.countriesIn(o.region);
      const rows = [];
      counts.forEach((count, country) => {
        const years = (d.day - first[country]) / DAYS_PER_YEAR;
        if (count && inRegion[country] && years > 0) rows.push({ country, rate: count / years, count, years });
      });
      return top(rows, { by: ['-rate'], then: byCountryName(d), limit: o.limit });
    },
  },
  {
    id: 'competitions-per-year-since-2021',
    title: 'Competitions by country, year by year',
    group: GROUP,
    about: 'How many competitions a country has held in each year of a period, and on average.',
    sources: { wca: 'average-number-of-competitions-per-year-by-country-since-2021' },
    needs: [],
    options: ['region'],
    choices: PERIOD,
    columns: (o) => yearColumns(Math.min(o.from, o.to), Math.max(o.from, o.to)),
    notes: ['Listed are the countries that held a competition in the period. A year without one counts as 0 in the average.', PERIOD_NOTE],
    run(d, o) {
      const [first, last] = periodOf(d, o);
      const years = Math.max(0, last - first + 1);
      const counts = new Int32Array(d.countries.length * years);
      competitionsByCountry(d, (comp, country) => {
        const year = yearOf(d.comps.end[comp]);
        if (year >= first && year <= last) counts[country * years + year - first]++;
      });
      const inRegion = d.countriesIn(o.region);
      const rows = [];
      for (let country = 0; country < d.countries.length && years; country++) {
        const mine = counts.subarray(country * years, (country + 1) * years);
        const total = mine.reduce((sum, count) => sum + count, 0);
        if (!total || !inRegion[country]) continue;
        const row = { country, average: total / years };
        mine.forEach((count, at) => { row[`y${first + at}`] = count; });
        rows.push(row);
      }
      return { rows: top(rows, { by: ['-average'], then: byCountryName(d), limit: o.limit }), columns: yearColumns(first, last) };
    },
  },
  {
    id: 'average-event-count',
    title: 'Average event count by competition',
    group: GROUP,
    about: 'The competitions whose competitors took part in the most events each, on average.',
    sources: { wca: 'average-event-count-by-competition-by-country', klosko: 'average_event_count_by_competition' },
    needs: ['visits', 'person'],
    options: ['region'],
    columns: [
      { key: 'comp', label: 'Competition', type: 'comp' },
      { key: 'average', label: 'Events', type: 'decimal', title: 'The events a competitor took part in, on average' },
      { key: 'count', label: 'Competitors', type: 'number' },
      ...COMP_COLUMNS,
    ],
    notes: ['Somebody took part in an event when they have a result in it at the competition, successful or not.',
      'The region is where the competition was held.'],
    run(d, o) {
      const entries = new Int32Array(d.comps.count);            // people times events
      const seen = new Int32Array(d.people);
      let mark = 0;
      for (const t of d.tables) {
        const { person } = t;
        const { comp, from, count } = t.comps;
        for (let j = 0; j < count; j++) {
          mark++;
          let found = 0;
          for (let i = from[j]; i < from[j + 1]; i++) {
            if (seen[person[i]] !== mark) {
              seen[person[i]] = mark;
              found++;
            }
          }
          entries[comp[j]] += found;
        }
      }
      const competitors = competitorsOf(d);
      const average = Float64Array.from(entries, (count, comp) => (competitors[comp] ? count / competitors[comp] : 0));
      return topComps(d, average, o, { key: 'average', more: (comp) => ({ count: competitors[comp] }) });
    },
  },
  {
    id: 'average-events-by-country',
    title: 'Average number of events at a competition by country',
    group: GROUP,
    about: 'How many events a competition of a country held on average, over a period of years.',
    sources: { wca: 'average-number-of-events-in-a-competition-for-each-country-from-2021-to-2025' },
    needs: ['rounds'],
    options: ['region'],
    choices: PERIOD,
    columns: [
      { key: 'country', label: 'Country', type: 'country' },
      { key: 'average', label: 'Events', type: 'decimal', title: 'The events of a competition, on average' },
      { key: 'count', label: 'Competitions', type: 'number' },
    ],
    notes: ['The events of a competition are those that have results there.', PERIOD_NOTE],
    run(d, o) {
      const [first, last] = periodOf(d, o);
      const held = new Uint8Array(d.comps.count);
      for (const t of d.tables) {
        const { comp, count } = t.comps;
        for (let j = 0; j < count; j++) held[comp[j]]++;
      }
      const events = new Int32Array(d.countries.length);
      const counts = new Int32Array(d.countries.length);
      competitionsByCountry(d, (comp, country) => {
        const year = yearOf(d.comps.end[comp]);
        if (year < first || year > last) return;
        events[country] += held[comp];
        counts[country]++;
      });
      const inRegion = d.countriesIn(o.region);
      const rows = [];
      counts.forEach((count, country) => { if (count && inRegion[country]) rows.push({ country, average: events[country] / count, count }); });
      return top(rows, { by: ['-average'], then: byCountryName(d), limit: o.limit });
    },
  },
  {
    id: 'sum-of-country-ranks',
    title: 'Sum of country ranks',
    group: GROUP,
    about: 'The countries by the places their best results have in the rankings, added up over the events.',
    sources: { cubing: ['sum-country-single', 'sum-country-average'] },
    needs: ['person', 'best', 'average'],
    options: ['region', 'kind'],
    kind: { default: 'single' },
    tables: (o, events) => events.filter((event) => !event.retired && (o.kind !== 'average' || event.format !== 'multi')).map((event) => event.id),
    columns: SUM_COLUMNS,
    notes: ['The place of a country in an event is the place its best result has among the personal bests of everybody in the chosen region: '
      + 'the place of its best person in the ranking of the region.',
    'A country without a result in an event has the place after the last person of that ranking.',
    'Somebody counts for the country of their latest competition by the chosen day.',
    'Counted are the events that are held today, as far as they had a result by the chosen day.'],
    run(d, o) {
      const mask = d.inRegion(o.region);
      const { countryOf } = d;
      const listed = new Uint8Array(d.countries.length);
      const events = [];
      for (const t of d.tables) {
        const bests = personalBests(d, t, o.kind);
        const best = new Int32Array(d.countries.length);          // of each country
        const all = new Int32Array(d.people);                     // of everybody in the region
        let count = 0;
        for (let person = 0; person < d.people; person++) {
          const value = bests[person];
          if (value === 0 || (mask && !mask[person])) continue;
          all[count++] = value;
          const country = countryOf[person];
          if (best[country] === 0 || value < best[country]) best[country] = value;
        }
        if (!count) continue;
        // The place of a result is one more than the number of better ones.
        const sorted = all.subarray(0, count).sort();
        const place = Int32Array.from(best, (value) => (value ? countUpTo(sorted, value - 1) + 1 : 0));
        place.forEach((value, country) => { if (value) listed[country] = 1; });
        events.push({ info: t.info, place, count });
      }
      const rows = [];
      listed.forEach((any, country) => {
        if (!any) return;
        const row = { country, sum: 0 };
        for (const { info, place, count } of events) {
          row[info.id] = place[country] || count + 1;
          row.sum += row[info.id];
        }
        rows.push(row);
      });
      const columns = [...SUM_COLUMNS, ...events.map(({ info }) => ({ key: info.id, label: info.id, title: info.name, type: 'number' }))];
      return { rows: top(rows, { by: ['sum'], then: byCountryName(d), limit: o.limit }), columns };
    },
  },
  {
    id: 'dnf-rate-by-event',
    title: 'DNF rate by event',
    group: GROUP,
    about: 'Which share of the attempts of each event ended as a DNF.',
    sources: { klosko: 'dnf_rate_by_event' },
    needs: ['person'],
    options: ['region'],
    columns: [
      { key: 'event', label: 'Event', type: 'event' },
      { key: 'rate', label: 'DNF rate', type: 'percent', digits: 2 },
      { key: 'dnf', label: 'DNFs', type: 'number' },
      { key: 'attempts', label: 'Attempts', type: 'number' },
    ],
    notes: ['The attempts are the solved ones and the DNFs; an attempt that was not started is none.',
      'The region is that of the people whose attempts they are.'],
    run(d, o) {
      const mask = d.inRegion(o.region);
      const rows = [];
      for (const t of d.tables) {
        const { solved, dnf, rows: count } = t;
        const person = mask ? t.person : null;
        let failed = 0;
        let done = 0;
        for (let i = 0; i < count; i++) {
          if (mask && !mask[person[i]]) continue;
          failed += dnf[i];
          done += solved[i];
        }
        if (failed + done) rows.push({ event: t.event, rate: failed / (failed + done), dnf: failed, attempts: failed + done });
      }
      return top(rows, { by: ['-rate'], limit: o.limit });
    },
  },
  {
    id: 'most-solves-at-a-competition',
    title: 'Most solves at a competition',
    group: GROUP,
    about: 'The competitions at which the most solves were completed.',
    sources: { cubing: 'most-solves-competition' },
    needs: ['rounds'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [
      { key: 'comp', label: 'Competition', type: 'comp' },
      { key: 'count', label: 'Solved', type: 'number' },
      { key: 'attempts', label: 'Attempts', type: 'number' },
      ...COMP_COLUMNS,
    ],
    notes: ['An attempt is solved when it has a result; the attempts are the solved ones and the DNFs.',
      'The region is where the competition was held.'],
    run(d, o) {
      const done = new Int32Array(d.comps.count);
      const tried = new Int32Array(d.comps.count);
      for (const t of d.tables) {
        const { solved, dnf } = t;
        const { comp, from, count } = t.comps;
        for (let j = 0; j < count; j++) {
          let sum = 0;
          let failed = 0;
          for (let i = from[j]; i < from[j + 1]; i++) {
            sum += solved[i];
            failed += dnf[i];
          }
          done[comp[j]] += sum;
          tried[comp[j]] += sum + failed;
        }
      }
      return topComps(d, done, o, { more: (comp) => ({ attempts: tried[comp] }) });
    },
  },
];
