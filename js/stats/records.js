// Cubing Time Machine – statistics about records: who set them, where, and how long they stood.
// js/stats/index.js says what a statistic is, data.js what it is given and lib.js what helps.

import { top, topPeople, byCountryName, eachRecord, recordsByCompetition, championshipsOf } from './lib.js';

const KINDS = ['single', 'average'];
const KIND_NAMES = { single: 'Single', average: 'Average' };
const LEVELS = { world: 3, continent: 2, country: 1 };          // as eachRecord() numbers them
const LEVEL_CHOICE = { key: 'level', label: 'Records', values: [['world', 'World'], ['continent', 'Continental'], ['country', 'National']] };
const EVENTS_CHOICE = { key: 'events', label: 'Events', values: [['all', 'All events'], ['current', 'Events still held']] };
const HOLDERS = {
  person: { key: 'person', label: 'Person', type: 'person' },
  country: { key: 'country', label: 'Country', type: 'country' },
  competition: { key: 'comp', label: 'Competition', type: 'comp' },
};
/** The ids of the events a choice of EVENTS_CHOICE leaves. */
const chosenEvents = (o, events) => events.filter((event) => o.events !== 'current' || !event.retired).map((event) => event.id);

/** The least level a record of a region has: 3 for the world, 2 for a continent, 1 for a country. */
const reach = (d, region) => (!region || region === 'world' ? 3 : d.countries.some((country) => country.continent === region) ? 2 : 1);

/**
 * The rows of a table that were a record of a region, of one kind ('single' or 'average') and in the order of the
 * table: for the world its world records, for a continent or a country the records of it. A record that reaches
 * further is one of them when somebody who stood for the region set it. Needs 'person' for a region.
 */
function recordRows(d, t, kind, region = 'world') {
  const least = reach(d, region);
  const counts = least < 3 ? d.countriesIn(region) : null;
  const country = counts && d.visits.country;
  const visit = counts && t.visit;
  const rows = [];
  eachRecord(d, t, (row, set, level) => {
    if (set === kind && level >= least && (!counts || counts[country[visit[row]]])) rows.push(row);
  });
  return rows;
}

/**
 * Per visit (a row of d.visits: one person at one competition): how many records they set there by the day in
 * the tables of the view: { world, continent, country }, each record counted once, as recordsByCompetition() does.
 */
function recordsByVisit(d) {
  const out = { world: new Int32Array(d.visits.rows), continent: new Int32Array(d.visits.rows), country: new Int32Array(d.visits.rows) };
  const lists = [null, out.country, out.continent, out.world];
  for (const t of d.tables) {
    const { visit } = t;
    eachRecord(d, t, (row, _kind, level) => { lists[level][visit[row]]++; });
  }
  return out;
}

/**
 * Which of some numbers can still make a list of `limit`: the positions of those above 0 that `allowed(position)`
 * lets count (all of them without it), less those that are smaller than what the last of the list has.
 */
function leaders(values, allowed, limit) {
  const found = [];
  for (let i = 0; i < values.length; i++) if (values[i] > 0 && (!allowed || allowed(i))) found.push(i);
  if (found.length <= limit) return found;
  const last = found.map((i) => values[i]).sort((a, b) => b - a)[limit - 1];
  return found.filter((i) => values[i] >= last);
}

export default [
  {
    id: 'records-by-person',
    title: 'Records by person',
    group: 'Records',
    about: 'Who has set the most world, continental and national records.',
    sources: { klosko: 'world_records_by_person', cubing: 'records-by-person' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'world', label: 'World', type: 'number' },
      { key: 'continent', label: 'Continental', type: 'number' },
      { key: 'country', label: 'National', type: 'number' },
    ],
    notes: ['Counted are the results the WCA marked as a record when they were set, singles and averages alike.',
      'A world record is not counted again as a continental and a national one.',
      'The list goes by world records, then by continental and by national ones.'],
    run(d, o) {
      const counts = [null, new Int32Array(d.people), new Int32Array(d.people), new Int32Array(d.people)];
      for (const t of d.tables) {
        const { person } = t;
        eachRecord(d, t, (row, _kind, level) => { counts[level][person[row]]++; });
      }
      const [, country, continent, world] = counts;
      const mask = d.inRegion(o.region);
      const rows = [];
      for (let person = 0; person < d.people; person++) {
        if ((world[person] || continent[person] || country[person]) && (!mask || mask[person])) {
          rows.push({ person, world: world[person], continent: continent[person], country: country[person] });
        }
      }
      return top(rows, { by: ['-world', '-continent', '-country'], then: (a, b) => a.person - b.person, limit: o.limit });
    },
  },
  {
    id: 'world-records-in-most-events',
    title: 'World records in most events',
    group: 'Records',
    about: 'Who has set a record in the most events: people, countries or competitions.',
    sources: { wca: 'world-records-in-most-events', klosko: 'records_in_most_events' },
    needs: ['person'],
    options: ['region'],
    choices: [
      { key: 'of', label: 'Records of', values: [['person', 'People'], ['country', 'Countries'], ['competition', 'Competitions']] },
      LEVEL_CHOICE,
      EVENTS_CHOICE,
    ],
    tables: chosenEvents,
    columns: (o) => [HOLDERS[o.of] || HOLDERS.person, { key: 'count', label: 'Events', type: 'number' }, { key: 'events', label: 'List', type: 'list' }],
    notes: ['Counted are the events in which a record was set, single or average: the records of the past count like those of today.',
      'A world record is a continental and a national record too, so the continental and the national lists count it as well.',
      'A country has the records of those who stood for it when they set them, a competition those that were set there.',
      'The region is that of the person, of the country, or of where the competition was held.',
      'The WCA lists people and countries for the events that are still held: that is the other choice of events.'],
    run(d, o) {
      const column = HOLDERS[o.of];
      const least = LEVELS[o.level];
      const holder = d.visits[column.key];
      const mask = o.of === 'country' ? d.countriesIn(o.region) : o.of === 'competition' ? d.compInRegion(o.region) : d.inRegion(o.region);
      const counts = new Int32Array(o.of === 'country' ? d.countries.length : o.of === 'competition' ? d.comps.count : d.people);
      const each = (use) => d.tables.forEach((t, at) => {
        const { visit } = t;
        eachRecord(d, t, (row, _kind, level) => { if (level >= least) use(holder[visit[row]], at, t); });
      });
      const last = new Int32Array(counts.length).fill(-1);        // the table that counted last for each of them
      each((who, at) => {
        if (last[who] !== at) counts[who]++;
        last[who] = at;
      });
      // The names of the events only for those who can make the list.
      const listed = leaders(counts, mask && ((who) => mask[who]), o.limit);
      const rows = new Map(listed.map((who) => [who, { [column.key]: who, count: counts[who], events: [] }]));
      each((who, _at, t) => {
        const row = rows.get(who);
        if (row && row.events[row.events.length - 1] !== t.info.name) row.events.push(t.info.name);
      });
      return top([...rows.values()], { by: ['-count'], then: (a, b) => a[column.key] - b[column.key], limit: o.limit });
    },
  },
  {
    id: 'world-records-by-country',
    title: 'World records by country',
    group: 'Records',
    about: 'How many world records the people of each country have set.',
    sources: { klosko: 'world_records_by_country' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [
      { key: 'country', label: 'Country', type: 'country' },
      { key: 'count', label: 'World records', type: 'number' },
    ],
    notes: ['Counted are the results the WCA marked as a world record when they were set, singles and averages alike, those of the past too.',
      'A record counts for the country its holder stood for at that competition.'],
    run(d, o) {
      const counts = new Int32Array(d.countries.length);
      const { country } = d.visits;
      for (const t of d.tables) {
        const { visit } = t;
        eachRecord(d, t, (row, _kind, level) => { if (level === LEVELS.world) counts[country[visit[row]]]++; });
      }
      const allowed = d.countriesIn(o.region);
      const rows = [];
      for (let at = 0; at < counts.length; at++) if (counts[at] && allowed[at]) rows.push({ country: at, count: counts[at] });
      return top(rows, { by: ['-count'], then: byCountryName(d), limit: o.limit });
    },
  },
  {
    id: 'current-world-records-by-country',
    title: 'Current world records by country',
    group: 'Records',
    about: 'How many of the world records of the day each country holds, and who holds them.',
    sources: { klosko: 'current_world_records_by_country' },
    needs: ['person', 'best', 'average'],
    options: ['region'],
    columns: [
      { key: 'country', label: 'Country', type: 'country' },
      { key: 'count', label: 'World records', type: 'number' },
      { key: 'people', label: 'People', type: 'people' },
    ],
    notes: ['The world records of a day are the best single and the best average of every event up to it, of the events that are no longer held too.',
      'A record that several results share counts once for each of them.',
      'A record counts for the country its holder stood for at that competition.'],
    run(d, o) {
      const counts = new Int32Array(d.countries.length);
      const holders = new Map();
      const { country } = d.visits;
      for (const t of d.tables) {
        for (const kind of KINDS) {
          const values = kind === 'average' ? t.average : t.best;
          const records = recordRows(d, t, kind);
          const best = records.reduce((least, row) => Math.min(least, values[row]), Infinity);
          for (const row of records) {
            if (values[row] !== best) continue;
            const at = country[t.visit[row]];
            counts[at]++;
            if (!holders.has(at)) holders.set(at, new Set());
            holders.get(at).add(t.person[row]);
          }
        }
      }
      const allowed = d.countriesIn(o.region);
      const name = (person) => d.personName(person);
      const rows = [...holders.keys()].filter((at) => allowed[at])
        .map((at) => ({ country: at, count: counts[at], people: [...holders.get(at)].sort((a, b) => (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : a - b)) }));
      return top(rows, { by: ['-count'], then: byCountryName(d), limit: o.limit });
    },
  },
  {
    id: 'most-records-at-a-competition',
    title: 'Most records at a single competition',
    group: 'Records',
    about: 'The most records that one person, or everybody together, set at one competition.',
    sources: { klosko: 'most_records_at_single_competition', cubing: 'records-by-competition' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    choices: [
      { key: 'by', label: 'Records of', values: [['person', 'One person'], ['competition', 'Everybody']] },
      { ...LEVEL_CHOICE, values: [...LEVEL_CHOICE.values, ['score', 'All, by score']] },
    ],
    columns: (o) => [
      ...(o.by === 'competition' ? [] : [{ key: 'person', label: 'Person', type: 'person' }]),
      { key: 'comp', label: 'Competition', type: 'comp' },
      ...(o.level === 'score' ? [
        { key: 'count', label: 'Score', type: 'number', title: 'Ten for a world record, five for a continental and one for a national one' },
        { key: 'world', label: 'World', type: 'number' },
        { key: 'continent', label: 'Continental', type: 'number' },
        { key: 'country', label: 'National', type: 'number' },
      ] : [{ key: 'count', label: 'Records', type: 'number' }]),
    ],
    notes: ['Counted are the results the WCA marked as a record when they were set, singles and averages alike.',
      'A world record is a continental and a national record too, so the continental and the national lists count it as well.',
      'The score is cubing.com’s: ten for a world record, five for a continental and one for a national one, each record counted once as what reaches furthest.',
      'The region is that of the person, or for everybody together that of where the competition was held.'],
    run(d, o) {
      const together = o.by === 'competition';
      const set = together ? recordsByCompetition(d) : recordsByVisit(d);
      const weights = { world: [1, 0, 0], continent: [1, 1, 0], country: [1, 1, 1], score: [10, 5, 1] }[o.level];
      const values = new Int32Array(set.world.length);
      for (let i = 0; i < values.length; i++) values[i] = weights[0] * set.world[i] + weights[1] * set.continent[i] + weights[2] * set.country[i];
      const { person, comp } = d.visits;
      const mask = together ? d.compInRegion(o.region) : d.inRegion(o.region);
      const rows = leaders(values, mask && (together ? (i) => mask[i] : (i) => mask[person[i]]), o.limit).map((i) => ({
        ...(together ? { comp: i } : { person: person[i], comp: comp[i] }),
        count: values[i],
        ...(o.level === 'score' ? { world: set.world[i], continent: set.continent[i], country: set.country[i] } : {}),
      }));
      const { end } = d.comps;
      return top(rows, { by: ['-count'], then: (a, b) => end[a.comp] - end[b.comp] || a.comp - b.comp || a.person - b.person, limit: o.limit });
    },
  },
  {
    id: 'longest-standing-records',
    title: 'Longest standing records',
    group: 'Records',
    about: 'The records that stood the longest before they were beaten, those of the past and those that still stand.',
    sources: { klosko: 'longest_standing_records' },
    needs: ['person', 'best', 'average'],
    options: ['region', 'event'],
    event: { all: 'Events still held', default: 'all' },
    tables: (o, events) => (o.event === 'all' ? chosenEvents({ events: 'current' }, events) : [o.event]),
    columns: [
      { key: 'event', label: 'Event', type: 'event' },
      { key: 'type', label: 'Type', type: 'text' },
      { key: 'days', label: 'Stood for', type: 'days' },
      { key: 'value', label: 'Result', type: 'result' },
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'comp', label: 'Competition', type: 'comp' },
      { key: 'until', label: 'Beaten on', type: 'date' },
    ],
    notes: ['For the world these are the world records; for a continent or a country its own records, and a record that reaches further is one of them when '
      + 'somebody who stood for the region set it.',
    'A record stands from the last day of the competition it was set at to the last day of the competition where a better result was a record, '
      + 'or to the chosen day when it still stands. Records that were equalled stand together until a better one.',
    'Listed together are the events that are still held. One that is not can be chosen alone: its last records count as standing.',
    'Kłosko counts from the first day of a competition, so his numbers can differ from these by a few days.'],
    run(d, o) {
      const { end } = d.comps;
      const rows = [];
      for (const t of d.tables) {
        for (const kind of KINDS) {
          const values = kind === 'average' ? t.average : t.best;
          let best = 0;
          let standing = [];              // the records that are not beaten yet: equal ones
          for (const i of recordRows(d, t, kind, o.region)) {
            const value = values[i];
            const date = end[t.comp[i]];
            if (best && value > best) continue;         // by our days a better one was there already: it never stood
            if (value !== best) {
              for (const row of standing) Object.assign(row, { until: date, days: date - row.date });
              standing = [];
            }
            best = value;
            standing.push({ event: t.event, kind, type: KIND_NAMES[kind], value, person: t.person[i], comp: t.comp[i], date, until: null, days: d.day - date });
            rows.push(standing[standing.length - 1]);
          }
        }
      }
      return top(rows, { by: ['-days'], then: (a, b) => a.date - b.date, limit: o.limit });
    },
  },
  {
    id: 'longest-streak-of-world-records',
    title: 'Longest streak of world records',
    group: 'Records',
    about: 'The most records of one kind in an event that one person set in a row, with nobody else setting one in between.',
    sources: { klosko: 'longest_streak_of_world_records' },
    needs: ['person'],
    options: ['region', 'event'],
    event: { all: 'All events', default: 'all' },
    columns: [
      { key: 'count', label: 'Records', type: 'number' },
      { key: 'event', label: 'Event', type: 'event' },
      { key: 'type', label: 'Type', type: 'text' },
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'from', label: 'Started at', type: 'comp' },
      { key: 'to', label: 'Ended at', type: 'comp' },
      { key: 'years', label: 'Years', type: 'decimal' },
    ],
    notes: ['A streak is two or more records of the single, or of the average, of one event by the same person in a row.',
      'It ends at the competition where somebody else set that record. Without one it still runs, and its years are counted to the chosen day.',
      'For the world these are the world records; for a continent or a country its own records, and a record that reaches further is one of them when '
        + 'somebody who stood for the region set it.',
      'The years go from last day to last day of the two competitions.'],
    run(d, o) {
      const { end } = d.comps;
      const rows = [];
      for (const t of d.tables) {
        for (const kind of KINDS) {
          let streak = null;
          for (const i of recordRows(d, t, kind, o.region)) {
            if (streak && streak.person === t.person[i]) {
              streak.count++;
              continue;
            }
            if (streak) streak.to = t.comp[i];
            streak = { count: 1, event: t.event, type: KIND_NAMES[kind], person: t.person[i], from: t.comp[i], to: null };
            rows.push(streak);
          }
        }
      }
      const streaks = rows.filter((row) => row.count > 1);
      for (const row of streaks) row.years = ((row.to === null ? d.day : end[row.to]) - end[row.from]) / 365.25;
      return top(streaks, { by: ['-count'], then: (a, b) => b.years - a.years || end[a.from] - end[b.from], limit: o.limit });
    },
  },
  {
    id: 'potentially-seen-world-records',
    title: 'Potentially seen world records',
    group: 'Records',
    about: 'Who was at the competitions where the most world records were set, and so could have seen them.',
    sources: { klosko: 'potentially_seen_world_records' },
    needs: ['visits', 'rounds'],
    options: ['region'],
    columns: [
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'count', label: 'World records', type: 'number' },
    ],
    notes: ['Somebody could have seen a world record when they have a result at the competition where it was set: their own records count too.',
      'Nothing says whether they were in the room on that day.'],
    run(d, o) {
      const set = recordsByCompetition(d).world;
      const seen = new Int32Array(d.people);
      const { person, comps } = d.visits;
      for (let j = 0; j < comps.count; j++) {
        const records = set[comps.comp[j]];
        if (records) for (let i = comps.from[j]; i < comps.from[j + 1]; i++) seen[person[i]] += records;
      }
      return topPeople(d, seen, o);
    },
  },
  {
    id: 'world-championship-records',
    title: 'World Championship records',
    group: 'Records',
    about: 'The best result of every event at all the World Championships: what the Olympic records are for Olympic sports.',
    sources: { klosko: 'world_championship_records' },
    needs: ['person', 'best', 'average'],
    options: ['kind', 'region'],
    kind: { default: 'single' },
    choices: [{ ...EVENTS_CHOICE, default: 'current' }],
    tables: chosenEvents,
    columns: [
      { key: 'event', label: 'Event', type: 'event' },
      { key: 'value', label: 'Result', type: 'result' },
      { key: 'person', label: 'Person', type: 'person' },
      { key: 'comp', label: 'Competition', type: 'comp' },
    ],
    notes: ['Counted are the results of all rounds of the World Championships that were over by the chosen day.',
      'With a region it is the best result of the people of that region. Results that are equal are all listed.'],
    run(d, o) {
      const worlds = championshipsOf(d);
      const mask = d.inRegion(o.region);
      const rows = [];
      for (const t of d.tables) {
        const values = o.kind === 'average' ? t.average : t.best;
        const { person } = t;
        const { comp, from, count } = t.comps;
        let best = 0;
        let found = [];
        for (let j = 0; j < count; j++) {
          if (!worlds[comp[j]]) continue;
          for (let i = from[j]; i < from[j + 1]; i++) {
            const value = values[i];
            if (value <= 0 || (best && value > best) || (mask && !mask[person[i]])) continue;
            if (value !== best) found = [];
            best = value;
            found.push(i);
          }
        }
        for (const i of found) rows.push({ event: t.event, value: best, person: person[i], comp: t.comp[i] });
      }
      return rows;
    },
  },
];
