// Cubing Time Machine – every statistic of stats.html: the list the page and its catalogue are made of.
//
// A statistic is an object in one of the files of this folder (one file per subject):
//
//   id        what the address calls it: stats.html?id=<id>
//   title     its heading, `about` one sentence that says what it lists
//   group     where the catalogue puts it: one of GROUPS
//   sources   where else the statistic is found: { wca, klosko, cubing }, each the last part of the address
//             there, or a list of them
//   needs     the parts of the data it reads (PARTS of data.js): 'visits', 'person', 'best', 'average',
//             'attempts', 'rounds', 'names', 'delegates', 'places'
//   options   the choices the page offers: 'region', 'event', 'kind', and further ones under `choices`
//   event     for the choice of an event: { all: 'All events' } offers all of them together (o.event is 'all'
//             then), default: the id to begin with, only(event): which events are offered
//   kind      { default: 'average' }: which of 'single' and 'average' to begin with
//   choices   further choices: [{ key, label, values: [[value, label], ...], default }]; `values` may be a
//             function of the data and the options so far (yearChoices of run.js gives the years up to the
//             chosen day). The statistic begins with `default`, and with the first value where there is none
//             or it is not offered
//   tables    (o, events) => the ids of the events whose rows it reads, of the events of the site (d.events);
//             without it those of the chosen event, or all
//   columns   the columns of its table: [{ key, label, type }], or a function of the options that gives them;
//             run() may also return { rows, columns } where they depend on the data. A column may have a
//             `title` that explains a short label.
//             Types: person, people, comp, comps, country, event, result, results, number, decimal, percent,
//             days, date, year, month, week, delegate, delegates, text, list (cellText() of run.js says what
//             each expects)
//   notes     sentences for "How this is counted"
//   run(d, o) the rows of its table for the view `d` of a day (data.js) and the options `o`: { day, region,
//             event, kind, limit } and the further choices. A row is an object with the keys of the columns and
//             `rank`; lib.js has top() and topPeople() to make such lists.
//
// Nothing here touches the page: run.js runs a statistic anywhere (see scripts/stat.mjs and tests/stats-*.test.mjs).

import participation from './participation.js';
import competitions from './competitions.js';
import medals from './medals.js';
import podiums from './podiums.js';
import records from './records.js';
import results from './results.js';
import solves from './solves.js';
import averages from './averages.js';
import delegates from './delegates.js';

export const GROUPS = ['Participation', 'Competitions and countries', 'Medals and places', 'Podiums and near misses', 'Records', 'Results',
  'Solves and milestones', 'Averages of many solves', 'Delegates'];

export const STATISTICS = [participation, competitions, medals, podiums, records, results, solves, averages, delegates].flat();

const byId = new Map(STATISTICS.map((statistic) => [statistic.id, statistic]));
export const findStatistic = (id) => byId.get(id) || null;

/** The statistics that have a page of their own: the catalogue lists them next to the others. */
export const PAGES = [
  { page: 'index.html', title: 'Rankings', group: 'Results', about: 'The top 100 of any day, with the records and who led for how long.' },
  { page: 'sor.html', title: 'Sum of ranks', group: 'Results', about: 'The all-round ranking of any day.', sources: { wca: 'sum-of-all-ranks' } },
  { page: 'clubs.html', title: 'Sub-X clubs', group: 'Results', about: 'Who had broken a barrier, and when.' },
  { page: 'records.html', title: 'Oldest standing records', group: 'Records', about: 'The records that had stood the longest on any day.', sources: { wca: 'oldest-standing-records', cubing: 'oldest-records' } },
  { page: 'today.html', title: 'On this day', group: 'Records', about: 'The records that were set on a day of the year.' },
  { page: 'countries.html', title: 'Country race', group: 'Competitions and countries', about: 'How many of the world’s best each country had.' },
  { page: 'map.html', title: 'World map', group: 'Competitions and countries', about: 'The countries on any day, by national record or by people in the world’s list.' },
];

/** Where a statistic is found elsewhere: [[name of the site, address], ...]. */
export function sourceLinks(sources = {}) {
  const sites = {
    wca: ['WCA Statistics', 'https://statistics.worldcubeassociation.org/statistics-list/'],
    klosko: ['Jonatan Kłosko’s WCA statistics', 'https://jonatanklosko.github.io/wca_statistics/'],
    cubing: ['cubing.com (for China)', 'https://cubing.com/results/statistics/'],
  };
  return Object.entries(sources).filter(([site]) => sites[site])
    .flatMap(([site, paths]) => [paths].flat().filter(Boolean).map((path) => [sites[site][0], sites[site][1] + path]));
}
