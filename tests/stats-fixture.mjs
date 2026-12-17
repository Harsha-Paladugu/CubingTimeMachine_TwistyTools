// A small world for the tests of the statistics: fixture() makes the data a statistic is given (a Hub of
// js/stats/data.js) from a list of competitions and a list of result rows, with no file involved.
//
//   const hub = fixture({
//     competitions: [['Alpha2010', 'USA', '2010-01-09', '2010-01-10'], ...],   // id, country, first day, last day
//                                                   // and, if need be, { delegates: ['Dee Legate'], organizers: ['Cube Club'],
//                                                   //   championship: 'world', latitude: 52.5, longitude: 13.4, name: '...', city: '...',
//                                                   //   dual: ['333'] }: the events whose first two rounds are dual ones
//     people: [['2010ANNA01', 'Ann Alpha'], ...],   // may be left out: somebody without a name is called by their id
//     organizations: ['Cube Club'],                 // may be left out: then every organizer is one whose name no competitor
//                                                   // and no delegate has
//     results: [
//       // competition, event, round type, format, place, WCA id, country, best, average, attempts, markers
//       ['Alpha2010', '333', 'f', 'a', 1, '2010ANNA01', 'USA', 900, 1000, [900, 1000, 1100, 1000, 1000], 'WR', 'NR'],
//     ],
//   });
//   const outcome = await run(hub, statistic, { region: 'US', date: '2010-06-01' });    // statistic: its definition
//   outcome.rows, outcome.table      the rows, and the same as texts: one list of cells per row, the place first
//
// Round types: '1' first round, '2' second round, '3' semi final, 'f' final ('d', 'e', 'g', 'c' are the same
// with a cutoff; 'c' is a final too). Formats: 'a' average of five, 'm' mean of three, '1' '2' '3' '5' best of,
// 'h' a head-to-head final (which may have more attempts than five).
// The countries are those of COUNTRIES below; a result is in centiseconds (-1 DNF, -2 DNS, 0 none).
// In dual rounds a row is given the place as the files have it: that of the two rounds together on the row
// with the better result of somebody, and 0 on their other row.

import { Hub } from '../js/stats/data.js';
import { optionsOf, runStatistic, cellText } from '../js/stats/run.js';
import { isoToDay } from '../js/core/dates.js';

export const COUNTRIES = {
  USA: ['United States', 'US', 'north-america'],
  Canada: ['Canada', 'CA', 'north-america'],
  Germany: ['Germany', 'DE', 'europe'],
  France: ['France', 'FR', 'europe'],
  China: ['China', 'CN', 'asia'],
  Japan: ['Japan', 'JP', 'asia'],
  Australia: ['Australia', 'AU', 'oceania'],
  Brazil: ['Brazil', 'BR', 'south-america'],
};
const CONTINENTS = { asia: 'Asia', europe: 'Europe', 'north-america': 'North America', oceania: 'Oceania', 'south-america': 'South America' };
export const EVENTS = [
  ['333', '3x3x3 Cube', 'time'], ['222', '2x2x2 Cube', 'time'], ['444', '4x4x4 Cube', 'time'], ['555', '5x5x5 Cube', 'time'],
  ['333bf', '3x3x3 Blindfolded', 'time'], ['333fm', '3x3x3 Fewest Moves', 'number'], ['333oh', '3x3x3 One-Handed', 'time'],
  ['444bf', '4x4x4 Blindfolded', 'time'], ['555bf', '5x5x5 Blindfolded', 'time'], ['333mbf', '3x3x3 Multi-Blind', 'multi'],
  ['magic', 'Magic', 'time', true],
];
const ROUNDS = [['h', 'Qualification round', 0], ['0', 'Qualification round', 0], ['d', 'First round', 0], ['1', 'First round', 0],
  ['b', 'B Final', 0], ['2', 'Second round', 0], ['e', 'Second round', 0], ['g', 'Semi Final', 0], ['3', 'Semi Final', 0],
  ['c', 'Final', 1], ['f', 'Final', 1]];
const FORMATS = ['a', 'm', '1', '2', '3', '5', 'h'];
const MARKERS = ['', 'WR', 'ER', 'NAR', 'AsR', 'OcR', 'SAR', 'AfR', 'NR'];

const position = (list, value, what) => {
  const at = list.indexOf(value);
  if (at < 0) throw new Error(`The fixture knows no ${what} "${value}"`);
  return at;
};

export function fixture({ competitions, results, people = [], organizations = null, lastDay = null }) {
  // The competitions as competitions/index.json lists them: by first day, last day and id.
  const comps = competitions.map(([id, country, start, end, more = {}]) => ({ id, country, start: isoToDay(start), end: isoToDay(end), ...more }))
    .sort((a, b) => a.start - b.start || a.end - b.end || (a.id < b.id ? -1 : 1));
  const compNumber = new Map(comps.map((comp, at) => [comp.id, at]));
  const order = comps.map((_comp, at) => at).sort((a, b) => comps[a].end - comps[b].end || a - b);
  const turn = new Map(order.map((comp, at) => [comp, at]));
  const rows = results.map(([comp, event, round, format, pos, person, country, best, average, attempts = [], single = '', mean = ''], at) => {
    if (!compNumber.has(comp)) throw new Error(`The fixture has no competition "${comp}"`);
    return { at, comp: compNumber.get(comp), event, round: ROUNDS.findIndex(([id]) => id === round), format: position(FORMATS, format, 'format'), pos, person, country,
      best, average, attempts, single: position(MARKERS, single, 'marker'), mean: position(MARKERS, mean, 'marker') };
  });
  const names = new Map(people);
  for (const row of rows) if (!names.has(row.person)) names.set(row.person, row.person);
  const ids = [...names.keys()].sort();
  const personNumber = new Map(ids.map((id, at) => [id, at]));
  const countryIds = [...new Set(rows.map((row) => row.country))];
  const hostIds = [...new Set(comps.map((comp) => comp.country))];

  // Who was where: the people of a competition in ascending order, each with the country of their first row there.
  const rosters = comps.map(() => new Map());
  for (const row of rows) if (!rosters[row.comp].has(personNumber.get(row.person))) rosters[row.comp].set(personNumber.get(row.person), countryIds.indexOf(row.country));
  const sorted = rosters.map((roster) => [...roster.keys()].sort((a, b) => a - b));
  // Who delegated or organized what: the names as they first come, each with the person who alone has that name.
  // Of an organizer also the first competition that names them as a delegate, and whether they are an organization.
  const named = (part, column) => () => {
    const all = [...new Set(order.flatMap((comp) => comps[comp][part] || []))];
    const pairs = order.flatMap((comp) => (comps[comp][part] || []).map((name) => [comp, all.indexOf(name)]));
    const holders = all.map((name) => ids.filter((id) => names.get(id) === name));
    const file = { names: all, person: Int32Array.from(holders, (found) => (found.length === 1 ? personNumber.get(found[0]) : -1)),
      comp: Int32Array.from(pairs, (pair) => pair[0]), [column]: Uint16Array.from(pairs, (pair) => pair[1]) };
    if (part !== 'organizers') return file;
    const delegated = all.map((name) => order.find((comp) => (comps[comp].delegates || []).includes(name)) ?? -1);
    const isOne = (name, at) => (organizations ? organizations.includes(name) : holders[at].length === 0 && delegated[at] < 0);
    return { ...file, delegated: Int32Array.from(delegated), organization: Uint8Array.from(all, (name, at) => (isOne(name, at) ? 1 : 0)) };
  };
  const files = {
    people: () => ({ ids: [ids.join('')], names: ids.map((id) => names.get(id)) }),
    visits: () => ({
      comp: Int32Array.from(order),
      count: Int32Array.from(order, (comp) => sorted[comp].length),
      person: Int32Array.from(order.flatMap((comp) => sorted[comp])),
      country: Uint8Array.from(order.flatMap((comp) => sorted[comp].map((person) => rosters[comp].get(person)))),
    }),
    places: () => ({ latitude: Int32Array.from(comps, (comp) => Math.round((comp.latitude || 0) * 1e6)),
      longitude: Int32Array.from(comps, (comp) => Math.round((comp.longitude || 0) * 1e6)) }),
    delegates: named('delegates', 'delegate'),
    organizers: named('organizers', 'organizer'),
  };
  const events = EVENTS.filter(([id]) => rows.some((row) => row.event === id));
  for (const row of rows) if (!events.some(([id]) => id === row.event)) throw new Error(`The fixture knows no event "${row.event}"`);
  const counts = [];
  for (const [id] of events) {
    const mine = rows.filter((row) => row.event === id)
      .sort((a, b) => turn.get(a.comp) - turn.get(b.comp) || a.round - b.round || (a.pos || 1e9) - (b.pos || 1e9) || a.at - b.at);
    counts.push([id, mine.length]);
    const runs = (key) => {
      const found = [];
      for (const row of mine) {
        if (found.length && found[found.length - 1].key === key(row)) found[found.length - 1].rows++;
        else found.push({ key: key(row), row, rows: 1 });
      }
      return found;
    };
    const held = runs((row) => row.comp);
    const rounds = runs((row) => row.comp * 100 + row.round);
    const marked = mine.map((row, at) => [at, row]).filter(([, row]) => row.single || row.mean);
    const count = (row, test) => row.attempts.filter(test).length;
    // The first two rounds of an event that a competition names under `dual` are the first and the second of a dual pair.
    const dual = rounds.map((run, at) => {
      if (!(comps[run.row.comp].dual || []).includes(id)) return 0;
      const before = rounds.slice(0, at).filter((other) => other.row.comp === run.row.comp).length;
      return before < 2 ? before + 1 : 0;
    });
    files[`${id}.rounds`] = () => ({
      comp: Int32Array.from(held, (run) => run.row.comp), compRows: Int32Array.from(held, (run) => run.rows),
      round: Uint8Array.from(rounds, (run) => run.row.round), roundRows: Int32Array.from(rounds, (run) => run.rows),
      roundFormat: Uint8Array.from(rounds, (run) => run.row.format), roundDual: Uint8Array.from(dual),
      pos: Uint16Array.from(mine, (row) => row.pos),
      ok: Uint8Array.from(mine, (row) => (row.best > 0 ? 1 : 0) + (row.average > 0 ? 2 : 0)),
      solved: Uint8Array.from(mine, (row) => count(row, (value) => value > 0)),
      dnf: Uint8Array.from(mine, (row) => count(row, (value) => value === -1)),
      markRow: Int32Array.from(marked, ([at]) => at), markSingle: Uint8Array.from(marked, ([, row]) => row.single),
      markAverage: Uint8Array.from(marked, ([, row]) => row.mean),
    });
    files[`${id}.person`] = () => ({ person: Uint16Array.from(mine, (row) => sorted[row.comp].indexOf(personNumber.get(row.person))) });
    files[`${id}.best`] = () => ({ best: Int32Array.from(mine, (row) => row.best) });
    files[`${id}.average`] = () => ({ average: Int32Array.from(mine, (row) => row.average) });
    files[`${id}.attempts`] = () => Object.fromEntries([0, 1, 2, 3, 4].map((slot) => [`a${slot + 1}`, Int32Array.from(mine, (row) => {
      const value = row.attempts[slot] || 0;
      const far = value - row.best;
      return value > 0 ? 3 + ((far << 1) ^ (far >> 31)) : -value;
    })]));
  }
  const meta = {
    events: events.map(([id, name, format, retired]) => ({ id, name, format, retired: Boolean(retired) })),
    countries: COUNTRIES,
    continents: CONTINENTS,
    lastDay: lastDay === null ? Math.max(...comps.map((comp) => comp.end)) : isoToDay(lastDay),
  };
  const index = {
    schema: 2, stats: 'index', people: ids.length, competitions: comps.length, events: counts, rounds: ROUNDS, formats: FORMATS, markers: MARKERS,
    countries: countryIds, championships: comps.flatMap((comp, at) => (comp.championship ? [[at, comp.championship]] : [])), attempts: true,
  };
  const list = {
    ids: comps.map((comp) => comp.id), names: comps.map((comp) => comp.name || comp.id), cities: comps.map((comp) => comp.city || ''),
    countries: hostIds, countryNames: hostIds.map((id) => (COUNTRIES[id] || [id])[0]), country: comps.map((comp) => hostIds.indexOf(comp.country)),
    start: comps.map((comp) => comp.start), end: comps.map((comp) => comp.end),
  };
  const hub = new Hub({ meta, index, competitions: list, fetchBytes: null });
  hub.read = async (name) => {
    if (!files[name]) throw new Error(`The fixture has no file ${name}`);
    return files[name]();
  };
  hub.person = (id) => personNumber.get(id);          // for the tests: the number of somebody, and of a competition
  hub.comp = (id) => compNumber.get(id);
  return hub;
}

/**
 * Run a statistic (its definition, as a file of js/stats has it) on a fixture. `given` are the options as an
 * address has them, with `date` as a day ('2010-06-01'). Returns what runStatistic() returns, and `table`: per
 * row its cells as texts, the place first (without a place: undefined).
 */
export async function run(hub, statistic, given = {}) {
  if (!statistic || typeof statistic.run !== 'function') throw new Error('run() of the fixture is given the definition of a statistic');
  const { date, ...rest } = given;
  const o = optionsOf(statistic, { ...rest, ...(date ? { day: String(isoToDay(date)) } : {}) }, hub);
  const outcome = await runStatistic(hub, statistic, o);
  const table = outcome.rows.map((row) => [row.rank, ...outcome.columns.map((column) => cellText(outcome.d, column, row, o))]);
  return { ...outcome, o, table };
}
