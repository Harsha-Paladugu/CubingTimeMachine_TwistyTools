// Cubing Time Machine – statistics about taking part: how many competitions, where, how often. And for one
// person in a span of days: who they met (metBy) and where their number of competitions stands (standingIn).
// js/stats/index.js says what a statistic is, data.js what it is given and lib.js what helps.

import { MS_PER_DAY } from '../core/dates.js';
import { LIMIT, top, topPeople, groupRows, weekOf, monthOf, firstVisits, yearSpan } from './lib.js';
import { anyYearChoices } from './run.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MILESTONES = [400, 350, 300, 250, 200, 150, 100, 50, 25, 10, 5];
const EARTH = 6371;               // the mean radius of the earth in kilometres

/** The visits of each person, their competitions by last day: those of person p are order[from[p] .. from[p + 1]). */
const visitsByPerson = (d) => groupRows(d.visits.person, d.visits.rows, d.people);

/** Per country: 1 for a real one, 0 for "Multiple Countries (...)", where a competition is held in several at once. */
const realCountries = (d) => Uint8Array.from(d.countries, (country) => (country.key ? 1 : 0));

/** Per person: how many competitions they were at whose last day is one of `from` .. `to`, `to` itself not counted. */
function countsIn(d, from, to) {
  const { person, comps } = d.visits;
  const counts = new Int32Array(d.people);
  for (let j = 0; j < comps.count; j++) {
    const end = d.comps.end[comps.comp[j]];
    if (end < from || end >= to) continue;
    for (let i = comps.from[j]; i < comps.from[j + 1]; i++) counts[person[i]]++;
  }
  return counts;
}

/** Per person: in how many different places they have competed. `placeOf[c]` is the place of competition c, -1 for none. */
function placesVisited(d, placeOf, places) {
  const { comp } = d.visits;
  const { order, from } = visitsByPerson(d);
  const counts = new Int32Array(d.people);
  const seen = new Int32Array(places).fill(-1);       // who was last counted for the place
  for (let person = 0; person < d.people; person++) {
    for (let k = from[person]; k < from[person + 1]; k++) {
      const place = placeOf[comp[order[k]]];
      if (place >= 0 && seen[place] !== person) {
        seen[place] = person;
        counts[person]++;
      }
    }
  }
  return counts;
}

/**
 * The most competitions somebody went to in one span of time: `spanOf(day)` is the week or the month of a day.
 * Returns rows { rank, person, count, span, comps }, one for each span of each person that makes the list.
 */
function busiestSpans(d, o, spanOf) {
  const { comp } = d.visits;
  const { order, from } = visitsByPerson(d);
  const mask = d.inRegion(o.region);
  const limit = o.limit || LIMIT;
  const span = new Int32Array(d.comps.count);
  for (let k = 0; k < d.held; k++) span[d.order[k]] = spanOf(d.comps.end[d.order[k]]);
  // Somebody's competitions come by day, so those of one span follow each other.
  const eachRun = (each) => {
    for (let person = 0; person < d.people; person++) {
      if (mask && !mask[person]) continue;
      for (let k = from[person], begin = k; k < from[person + 1]; k++) {
        if (k + 1 === from[person + 1] || span[comp[order[k + 1]]] !== span[comp[order[k]]]) {
          each(person, begin, k + 1);
          begin = k + 1;
        }
      }
    }
  };
  // Only the longest can make the list: find how long the last of them is, then make rows of those.
  const lengths = [];
  eachRun((_person, begin, end) => { lengths[end - begin] = (lengths[end - begin] || 0) + 1; });
  let least = lengths.length;
  for (let found = 0; least > 1 && found < limit;) found += lengths[--least] || 0;
  const rows = [];
  eachRun((person, begin, end) => {
    if (end - begin >= least) rows.push({ person, count: end - begin, span: span[comp[order[begin]]], begin });
  });
  const list = top(rows, { by: ['-count'], then: (a, b) => a.span - b.span || a.person - b.person, limit });
  for (const row of list) row.comps = Array.from(order.subarray(row.begin, row.begin + row.count), (visit) => comp[visit]);
  return list;
}

/** How many parts a name has: its words. */
function partsOf(name) {
  let parts = 0;
  for (let i = 0, inside = false; i < name.length; i++) {
    const letter = name.charCodeAt(i) !== 32;
    if (letter && !inside) parts++;
    inside = letter;
  }
  return parts;
}

/**
 * Who somebody met at their competitions whose last day is one of `first` .. `last`, both counted, as
 * { competitions, people, countries, fresh, again, most }: how many competitions those are, how many different
 * others were at them, how many different countries these stood for there, how many of them were at none of the
 * person's earlier competitions, how many were at two or more of the span, and the `limit` met most often as rows
 * { rank, person, count, fresh } of top() (needs 'visits').
 */
export function metBy(d, person, first, last, limit = 10) {
  const { person: who, country, comps } = d.visits;
  const earlier = new Uint8Array(d.people);            // 1 for who was at a competition of the person before the span
  const count = new Int32Array(d.people);              // at how many competitions of the span somebody was met
  const stood = new Uint8Array(d.countries.length);    // 1 for a country somebody stood for where they were met
  let competitions = 0;
  for (let j = 0; j < comps.count; j++) {
    const end = d.comps.end[comps.comp[j]];
    const from = comps.from[j];
    const to = comps.from[j + 1];
    if (end > last || !who.subarray(from, to).includes(person)) continue;
    if (end < first) {
      for (let i = from; i < to; i++) earlier[who[i]] = 1;
      continue;
    }
    competitions++;
    for (let i = from; i < to; i++) {
      if (who[i] === person) continue;
      count[who[i]]++;
      stood[country[i]] = 1;
    }
  }
  const rows = [];
  let fresh = 0;
  let again = 0;
  for (let other = 0; other < d.people; other++) {
    if (count[other] === 0) continue;
    rows.push({ person: other, count: count[other], fresh: earlier[other] === 0 });
    if (earlier[other] === 0) fresh++;
    if (count[other] > 1) again++;
  }
  const most = top(rows, { by: ['-count'], then: (a, b) => a.person - b.person, limit });
  return { competitions, people: rows.length, countries: stood.reduce((sum, one) => sum + one, 0), fresh, again, most };
}

/**
 * Where somebody stands by the number of their competitions whose last day is one of `first` .. `last`, both
 * counted, as { competitions, more, same, people }: that number, how many people had more, how many others had as
 * many, and how many had one at all (needs 'visits').
 */
export function standingIn(d, person, first, last) {
  const counts = countsIn(d, first, last + 1);
  const competitions = counts[person];
  let more = 0;
  let same = 0;
  let people = 0;
  for (let other = 0; other < d.people; other++) {
    if (counts[other] === 0) continue;
    people++;
    if (counts[other] > competitions) more++;
    else if (counts[other] === competitions && other !== person) same++;
  }
  return { competitions, more, same, people };
}

export default [
  {
    id: 'most-competitions',
    title: 'Most competitions',
    group: 'Participation',
    about: 'Who has been to the most competitions.',
    sources: { wca: 'most-competitions', cubing: 'most-competitions' },
    needs: ['visits'],
    options: ['region'],
    choices: [{ key: 'year', label: 'Year', values: anyYearChoices }],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Competitions', type: 'number' },
    ],
    notes: ['A competition counts for everyone with a result there, successful or not.',
      'A competition belongs to the year of its last day.'],
    run: (d, o) => topPeople(d, countsIn(d, ...yearSpan(o.year)), o),
  },
  {
    id: 'most-countries',
    title: 'Most countries',
    group: 'Participation',
    about: 'Who has competed in the most countries.',
    sources: { wca: 'most-countries', klosko: 'most_visited_countries' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Countries', type: 'number' },
    ],
    notes: ['Counts where the competitions were held, not the countries people represented.',
      'A competition held in several countries at once adds no country.'],
    run(d, o) {
      const real = realCountries(d);
      const placeOf = Int16Array.from(d.comps.country, (country) => (real[country] ? country : -1));
      return topPeople(d, placesVisited(d, placeOf, d.countries.length), o);
    },
  },
  {
    id: 'most-continents',
    title: 'Most continents',
    group: 'Participation',
    about: 'Who has competed on the most continents.',
    sources: { klosko: 'most_visited_continents' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Continents', type: 'number' },
    ],
    notes: ['The continents are Africa, Asia, Europe, North America, Oceania and South America.',
      'A competition held in several countries at once adds no continent.'],
    run(d, o) {
      const continents = [...new Set(d.countries.map((country) => country.continent).filter(Boolean))];
      const placeOf = Int16Array.from(d.comps.country, (country) => continents.indexOf(d.countries[country].continent));
      return topPeople(d, placesVisited(d, placeOf, continents.length), o);
    },
  },
  {
    id: 'most-competitions-abroad',
    title: 'Most competitions abroad',
    group: 'Participation',
    about: 'Who has been to the most competitions outside the country they represented.',
    sources: { klosko: 'most_competitions_abroad' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Competitions', type: 'number' },
    ],
    notes: ['Uses the country the person represented at that competition.',
      'A competition held in several countries at once is not counted.'],
    run(d, o) {
      const { person, country, comps } = d.visits;
      const real = realCountries(d);
      const counts = new Int32Array(d.people);
      for (let j = 0; j < comps.count; j++) {
        const host = d.comps.country[comps.comp[j]];
        if (!real[host]) continue;
        for (let i = comps.from[j]; i < comps.from[j + 1]; i++) if (country[i] !== host) counts[person[i]]++;
      }
      return topPeople(d, counts, o);
    },
  },
  {
    id: 'competitions-per-year',
    title: 'Competitions per year by person',
    group: 'Participation',
    about: 'Who has been to the most competitions per year since their first.',
    sources: { klosko: 'competitions_per_year_by_person' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'rate', label: 'Competitions per year', type: 'decimal' },
      { key: 'count', label: 'Competitions', type: 'number' },
      { key: 'years', label: 'Years', type: 'decimal' },
    ],
    notes: ['Lists people whose first competition was at least 1 year before the chosen date.',
      'Years start at the last day of the first competition (Jonatan Kłosko’s list uses its first day).'],
    run(d, o) {
      const { person, comp, rows } = d.visits;
      const counts = new Int32Array(d.people);
      for (let i = 0; i < rows; i++) counts[person[i]]++;
      const first = firstVisits(d);
      const days = (who) => d.day - d.comps.end[comp[first[who]]];
      const rate = new Float64Array(d.people);
      for (let who = 0; who < d.people; who++) if (first[who] >= 0 && days(who) >= 365.25) rate[who] = counts[who] / (days(who) / 365.25);
      return topPeople(d, rate, o, { key: 'rate', min: Number.MIN_VALUE, more: (who) => ({ count: counts[who], years: days(who) / 365.25 }) });
    },
  },
  {
    id: 'most-competitions-in-a-month',
    title: 'Most competitions in a single month',
    group: 'Participation',
    about: 'Who went to the most competitions in one calendar month.',
    sources: { klosko: 'most_attended_competitions_in_single_month' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Competitions', type: 'number' },
      { key: 'span', label: 'Month', type: 'month' },
      { key: 'comps', label: 'List', type: 'comps' },
    ],
    notes: ['A competition belongs to the month of its last day (Jonatan Kłosko’s list uses its first day).',
      'A person can be listed more than once, for different months.'],
    run: (d, o) => busiestSpans(d, o, monthOf),
  },
  {
    id: 'most-competitions-in-a-week',
    title: 'Most competitions in a single week',
    group: 'Participation',
    about: 'Who went to the most competitions in one week, Monday to Sunday.',
    sources: { klosko: 'most_attended_competitions_in_single_week' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Competitions', type: 'number' },
      { key: 'span', label: 'Week', type: 'week' },
      { key: 'comps', label: 'List', type: 'comps' },
    ],
    notes: ['A competition belongs to the week of its last day (Jonatan Kłosko’s list uses its first day).',
      'A person can be listed more than once, for different weeks.'],
    run: (d, o) => busiestSpans(d, o, weekOf),
  },
  {
    id: 'most-distinct-dates',
    title: 'Most distinct dates competed on',
    group: 'Participation',
    about: 'Who has competed on the most of the 366 days of the year.',
    sources: { klosko: 'most_distinct_dates_competed_on' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Dates', type: 'number' },
      ...MONTHS.map((name, month) => ({ key: `m${month}`, label: name.slice(0, 3), type: 'number', title: `Dates competed on in ${name}` })),
    ],
    notes: ['A date is a day and month in any year, February 29 included.',
      'All days of a competition count, even ones the person did not compete on.'],
    run(d, o) {
      const { comp } = d.visits;
      const { order, from } = visitsByPerson(d);
      // The dates of each competition: those of competition c are date[dateFrom[c] .. dateFrom[c + 1]), a month times 31 plus the day.
      const dateFrom = new Int32Array(d.comps.count + 1);
      for (let k = 0; k < d.held; k++) dateFrom[d.order[k] + 1] = d.comps.end[d.order[k]] - d.comps.start[d.order[k]] + 1;
      for (let c = 0; c < d.comps.count; c++) dateFrom[c + 1] += dateFrom[c];
      const date = new Int16Array(dateFrom[d.comps.count]);
      for (let c = 0; c < d.comps.count; c++) {
        for (let at = dateFrom[c], day = d.comps.start[c]; at < dateFrom[c + 1]; at++, day++) {
          const calendar = new Date(day * MS_PER_DAY);
          date[at] = calendar.getUTCMonth() * 31 + calendar.getUTCDate() - 1;
        }
      }
      const seen = new Int32Array(12 * 31).fill(-1);       // who was last counted for the date
      const counts = new Int32Array(d.people);
      const count = (person, each) => {
        for (let k = from[person]; k < from[person + 1]; k++) {
          const c = comp[order[k]];
          for (let at = dateFrom[c]; at < dateFrom[c + 1]; at++) {
            if (seen[date[at]] !== person) {
              seen[date[at]] = person;
              each(date[at]);
            }
          }
        }
      };
      for (let person = 0; person < d.people; person++) count(person, () => { counts[person]++; });
      return topPeople(d, counts, o, {
        more: (person) => {
          const months = new Array(12).fill(0);
          seen.fill(-1);
          count(person, (found) => { months[Math.floor(found / 31)]++; });
          return Object.fromEntries(months.map((days, month) => [`m${month}`, days]));
        },
      });
    },
  },
  {
    id: 'longest-streak-in-own-country',
    title: 'Longest streak of competitions in own country',
    group: 'Participation',
    about: 'Who went to the most of their own country’s competitions in a row.',
    sources: { klosko: 'longest_streak_of_competitions_in_own_country' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'Competitions', type: 'number' },
      { key: 'first', label: 'Started at', type: 'comp' },
      { key: 'missed', label: 'Missed', type: 'comp' },
    ],
    notes: ['A person’s own country is the one they last represented.',
      'Competitions in other countries neither count nor end a streak.',
      '“Missed” is the competition that ended the streak, empty if it was still going.'],
    run(d, o) {
      const { comp } = d.visits;
      const { order, from } = visitsByPerson(d);
      const host = d.comps.country;
      // The competitions of each country as they were held: number n of country k is list[listFrom[k] + n].
      const listFrom = new Int32Array(d.countries.length + 1);
      for (let k = 0; k < d.held; k++) listFrom[host[d.order[k]] + 1]++;
      for (let k = 0; k < d.countries.length; k++) listFrom[k + 1] += listFrom[k];
      const list = new Int32Array(d.held);
      const turn = new Int32Array(d.comps.count);
      const next = listFrom.slice(0, d.countries.length);
      for (let k = 0; k < d.held; k++) {
        turn[d.order[k]] = next[host[d.order[k]]];
        list[next[host[d.order[k]]]++] = d.order[k];
      }
      const longest = new Int32Array(d.people);
      const begin = new Int32Array(d.people);              // the first competition of the longest streak, as a place in `list`
      for (let person = 0; person < d.people; person++) {
        const own = d.countryOf[person];
        for (let k = from[person], last = -2, length = 0; k < from[person + 1]; k++) {
          const c = comp[order[k]];
          if (host[c] !== own) continue;
          length = turn[c] === last + 1 ? length + 1 : 1;
          last = turn[c];
          if (length >= longest[person]) {
            longest[person] = length;
            begin[person] = last - length + 1;
          }
        }
      }
      return topPeople(d, longest, o, {
        more: (person) => {
          const end = begin[person] + longest[person];
          return { first: list[begin[person]], missed: end < listFrom[d.countryOf[person] + 1] ? list[end] : null };
        },
      });
    },
  },
  {
    id: 'competitions-milestones',
    title: 'Shortest time to a number of competitions',
    group: 'Participation',
    about: 'Who reached a chosen number of competitions in the fewest days.',
    sources: { klosko: 'shortest_time_to_reach_milestone_in_comps_count' },
    needs: ['visits'],
    options: ['region'],
    choices: [{ key: 'milestone', label: 'Competitions', values: MILESTONES.map((count) => [count, String(count)]), default: 100 }],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'comp', label: 'Reached at', type: 'comp' },
      { key: 'date', label: 'Date', type: 'date' },
    ],
    notes: ['Days run from the first competition to the one that reached the number, both days included.',
      'Jonatan Kłosko’s list uses each competition’s first day, not its last, so numbers can differ by 1 or 2 days.'],
    run(d, o) {
      const { comp } = d.visits;
      const { order, from } = visitsByPerson(d);
      const { end } = d.comps;
      const days = new Int32Array(d.people);
      for (let person = 0; person < d.people; person++) {
        if (from[person + 1] - from[person] < o.milestone) continue;
        days[person] = end[comp[order[from[person] + o.milestone - 1]]] - end[comp[order[from[person]]]] + 1;
      }
      return topPeople(d, days, o, {
        key: 'days',
        smallest: true,
        more: (person) => {
          const reached = comp[order[from[person] + o.milestone - 1]];
          return { comp: reached, date: end[reached] };
        },
      });
    },
  },
  {
    id: 'most-people-met',
    title: 'Most people met',
    group: 'Participation',
    about: 'Who has been at competitions with the most different people.',
    sources: { cubing: 'most-met-persons' },
    needs: ['visits'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'People met', type: 'number' },
      { key: 'comps', label: 'Competitions', type: 'number' },
    ],
    notes: ['People have met if they both have a result at the same competition.',
      'The region applies to the person listed, not to the people they met.'],
    run(d, o) {
      const { person, comp, comps, rows } = d.visits;
      const { order, from } = visitsByPerson(d);
      const mask = d.inRegion(o.region);
      const limit = o.limit || LIMIT;
      // Nobody has met more people than their competitions had other people, all together.
      const at = new Int32Array(d.comps.count);
      for (let j = 0; j < comps.count; j++) at[comps.comp[j]] = j;
      const bound = new Int32Array(d.people);
      for (let j = 0; j < comps.count; j++) {
        const others = comps.from[j + 1] - comps.from[j] - 1;
        for (let i = comps.from[j]; i < comps.from[j + 1]; i++) bound[person[i]] += others;
      }
      const seen = new Int32Array(d.people).fill(-1);      // who last met the person
      const met = new Int32Array(d.people).fill(-1);       // -1: not worked out
      const meet = (who) => {
        let count = 0;
        seen[who] = who;
        for (let k = from[who]; k < from[who + 1]; k++) {
          const j = at[comp[order[k]]];
          for (let i = comps.from[j]; i < comps.from[j + 1]; i++) {
            if (seen[person[i]] !== who) {
              seen[person[i]] = who;
              count++;
            }
          }
        }
        met[who] = count;
      };
      // Work it out for those who can have met the most, and then for everybody who can still have met as
      // many as the last of them.
      const counts = (values) => Int32Array.from(values).sort().reverse();
      const allowed = (who) => bound[who] > 0 && (!mask || mask[who]);
      const bounds = [];
      for (let who = 0; who < d.people; who++) if (allowed(who)) bounds.push(bound[who]);
      if (rows === 0 || bounds.length === 0) return [];
      const first = bounds.length > limit ? counts(bounds)[limit - 1] : 1;
      for (let who = 0; who < d.people; who++) if (allowed(who) && bound[who] >= first) meet(who);
      const found = [];
      for (let who = 0; who < d.people; who++) if (met[who] >= 0) found.push(met[who]);
      const least = found.length >= limit ? counts(found)[limit - 1] : 1;
      for (let who = 0; who < d.people; who++) if (allowed(who) && met[who] < 0 && bound[who] >= least) meet(who);
      return topPeople(d, met, o, { more: (who) => ({ comps: from[who + 1] - from[who] }) });
    },
  },
  {
    id: 'longest-competitions-path',
    title: 'Longest path through competitions',
    group: 'Participation',
    about: 'Who has traveled the farthest from competition to competition, in a straight line.',
    sources: { klosko: 'longest_competitions_path' },
    needs: ['visits', 'places'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'km', label: 'Distance', type: 'number', unit: 'km' },
    ],
    notes: ['Competitions held in several countries at once or with no location are left out.',
      'Jonatan Kłosko’s list orders competitions by first day and puts those with no location at 0° north, 0° east.'],
    run(d, o) {
      const { comp } = d.visits;
      const { order, from } = visitsByPerson(d);
      const { latitude, longitude } = d.places;
      const real = realCountries(d);
      // Where each competition is, as a point on a ball of radius 1: the straight line between two of them gives the way over the ball.
      const known = new Uint8Array(d.comps.count);
      const x = new Float64Array(d.comps.count);
      const y = new Float64Array(d.comps.count);
      const z = new Float64Array(d.comps.count);
      for (let k = 0; k < d.held; k++) {
        const c = d.order[k];
        if (!real[d.comps.country[c]] || (latitude[c] === 0 && longitude[c] === 0)) continue;
        const across = Math.cos(latitude[c] * Math.PI / 180);
        known[c] = 1;
        x[c] = across * Math.cos(longitude[c] * Math.PI / 180);
        y[c] = across * Math.sin(longitude[c] * Math.PI / 180);
        z[c] = Math.sin(latitude[c] * Math.PI / 180);
      }
      const km = new Int32Array(d.people);
      for (let person = 0; person < d.people; person++) {
        let sum = 0;
        for (let k = from[person], last = -1; k < from[person + 1]; k++) {
          const c = comp[order[k]];
          if (!known[c]) continue;
          if (last >= 0 && last !== c) {
            const line = Math.sqrt((x[c] - x[last]) ** 2 + (y[c] - y[last]) ** 2 + (z[c] - z[last]) ** 2);
            sum += 2 * Math.asin(Math.min(1, line / 2));
          }
          last = c;
        }
        km[person] = Math.round(sum * EARTH);
      }
      return topPeople(d, km, o, { key: 'km' });
    },
  },
  {
    id: 'most-name-parts',
    title: 'Most parts in a name',
    group: 'Participation',
    about: 'How many people have 1, 2 or more parts in their name.',
    sources: { klosko: 'name_parts_count' },
    needs: ['visits', 'names'],
    options: ['region'],
    columns: [
      { key: 'parts', label: 'Parts', type: 'number' },
      { key: 'people', label: 'People', type: 'number' },
      { key: 'countries', label: 'Countries of origin', type: 'list' },
    ],
    notes: ['Parts are the words of a name, not counting a local-script name in parentheses.',
      'Uses each person’s current WCA name and the country they last represented.',
      '“Countries of origin” shows the 5 most common, with their share.'],
    run(d, o) {
      const mask = d.inRegion(o.region);
      const from = d.countryOf;
      const byParts = [];                                  // per number of parts: how many people of each country
      for (let person = 0; person < d.people; person++) {
        if (from[person] < 0 || (mask && !mask[person])) continue;
        const parts = partsOf(d.personName(person));
        byParts[parts] ||= new Int32Array(d.countries.length);
        byParts[parts][from[person]]++;
      }
      const rows = [];
      byParts.forEach((counts, parts) => {
        const people = counts.reduce((sum, count) => sum + count, 0);
        const most = Array.from(counts.keys()).filter((country) => counts[country])
          .sort((a, b) => counts[b] - counts[a] || (d.countries[a].name < d.countries[b].name ? -1 : 1)).slice(0, 5);
        rows.push({ parts, people, countries: most.map((country) => `${d.countries[country].name} (${(100 * counts[country] / people).toFixed(2)}%)`) });
      });
      return rows;
    },
  },
];
