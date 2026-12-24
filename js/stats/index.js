// Cubing Time Machine – every statistic of stats.html: the list the page and its catalogue are made of.
//
// A statistic is an object in one of the files of this folder (one file per subject):
//
//   id        what the address calls it: stats.html?id=<id>
//   title     its heading, `about` one sentence that says what it lists
//   group     where the catalogue puts it: one of GROUPS
//   sources   where else the statistic is found: { wca, klosko, cubing }, each the last part of the address
//             there, or a list of them. A part that begins with a slash is a page outside the list of that
//             site: '/results/sum-of-ranks'
//   needs     the parts of the data it reads (PARTS of data.js): 'visits', 'person', 'best', 'average',
//             'attempts', 'rounds', 'names', 'delegates', 'organizers', 'places'
//   also      (o) => further parts it reads for some options only, so that the others need not fetch them
//   options   the choices the page offers: 'region', 'event', 'kind', and further ones under `choices`
//   event     for the choice of an event: { all: 'All events' } offers all of them together (o.event is 'all'
//             then), default: the id to begin with, only(event): which events are offered
//   kind      { default: 'average' }: which of 'single' and 'average' to begin with
//   choices   further choices: [{ key, label, values: [[value, label], ...], default }]; `values` may be a
//             function of the data and the options so far (yearChoices of run.js gives the years up to the
//             chosen day, anyYearChoices the same after 'all' for all of them). The statistic begins with
//             `default` - a value, or a function of the options so far that gives one - and with the first
//             value where there is none or it is not offered. A choice that names the option it `follows`
//             ('event') starts over on the page when that option changes
//   tables    (o, events) => the ids of the events whose rows it reads, of the events of the site (d.events);
//             without it those of the chosen event, or all
//   columns   the columns of its table: [{ key, label, type }], or a function of the options that gives them;
//             run() may also return { rows, columns } where they depend on the data. A column may have a
//             `title` that explains a short label.
//             Types: person, people, comp, comps, country, event, result, results, number, decimal, percent,
//             days, date, year, month, week, delegate, delegates, organizer, organizers, text, list (cellText()
//             of run.js says what each expects)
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

/** The subjects, in the order the front page and the catalogue list them: what was achieved, the places it earned, who came. */
export const GROUPS = ['Records', 'Results', 'Medals and places', 'Podiums and near misses', 'Solves and milestones', 'Averages of many solves',
  'Participation', 'Competitions and countries', 'Delegates', 'Organizers'];

/** The name a subject has in an address: stats.html#group-medals-and-places. */
export const groupId = (group) => `group-${group.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

export const STATISTICS = [participation, competitions, medals, podiums, records, results, solves, averages, delegates].flat();

const byId = new Map(STATISTICS.map((statistic) => [statistic.id, statistic]));
export const findStatistic = (id) => byId.get(id) || null;

/**
 * The tools: the pages with a search, a chart or a map of their own. The front page and the catalogue list them in
 * this order (the front page as it was written by scripts/front_index.mjs: run it after a change here); `group` is
 * the subject whose statistics a tool belongs with, where it has one.
 */
export const PAGES = [
  { page: 'rankings.html', title: 'Rankings', group: 'Results', about: 'The top 100 on any date, with record history.' },
  { page: 'sor.html', title: 'Sum of ranks', group: 'Results', about: 'Ranks in all events, added up.', sources: { wca: 'sum-of-all-ranks', cubing: '/results/sum-of-ranks' } },
  { page: 'clubs.html', title: 'Sub-X clubs', group: 'Results', about: 'Who broke a barrier such as sub-10, and when.' },
  { page: 'person.html', title: 'Competitors', group: 'Participation', about: 'Any competitor’s profile on any date.', sources: { wca: '/best-ever-ranks' } },
  { page: 'versus.html', title: 'Head-to-head', group: 'Results', about: 'Two competitors compared over time.' },
  { page: 'whatif.html', title: 'Your times', group: 'Results', about: 'How your results would have ranked in the past.' },
  { page: 'psych.html', title: 'Psych sheets', group: 'Competitions and countries', about: 'The psych sheet of any past competition.' },
  { page: 'records.html', title: 'Oldest records', group: 'Records', about: 'The longest-standing records.', sources: { wca: 'oldest-standing-records', cubing: 'oldest-records' } },
  { page: 'evolution.html', title: 'Record evolution', group: 'Records', about: 'The results in places 1, 10 and 100 over time.', sources: { wca: '/record-evolution' } },
  { page: 'today.html', title: 'On this day', group: 'Records', about: 'Records set on this day in past years.' },
  { page: 'countries.html', title: 'Country race', group: 'Competitions and countries', about: 'Each country’s share of the world’s top 100.' },
  { page: 'map.html', title: 'World map', group: 'Competitions and countries', about: 'National records and top-ranked people on a map.' },
  { page: 'recap.html', title: 'Yearly recap', group: 'Participation', about: 'One competitor’s year in numbers, beside the year before.' },
];

/** Where a statistic is found elsewhere: [[name of the site, address], ...]. */
export function sourceLinks(sources = {}) {
  const sites = {
    wca: ['WCA Statistics', 'https://statistics.worldcubeassociation.org/statistics-list/'],
    klosko: ['Jonatan Kłosko’s WCA statistics', 'https://jonatanklosko.github.io/wca_statistics/'],
    cubing: ['cubing.com (for China)', 'https://cubing.com/results/statistics/'],
  };
  return Object.entries(sources).filter(([site]) => sites[site])
    .flatMap(([site, paths]) => [paths].flat().filter(Boolean).map((path) => [sites[site][0], new URL(path, sites[site][1]).href]));
}
