// Cubing Time Machine – running a statistic: its options, the data it needs, its rows, and what a cell says.
// The page (js/pages/stats.js), the command line (scripts/stat.mjs) and the tests all go through here.
// No DOM access.

import { formatResult } from '../core/format.js';
import { formatMedium, formatMonth, startOfYear, addMonths, yearOf } from '../core/dates.js';
import { number } from '../core/text.js';
import { LIMIT, mondayOf } from './lib.js';

const PERSONAL = ['person', 'people', 'results', 'delegate', 'delegates', 'organizer', 'organizers'];       // the types of columns that name people
export const LIMITS = [100, 250, 1000];

/**
 * What a further choice of a statistic offers: [[value, label], ...]. A statistic may give them as a function
 * of the data and of the options so far, which have the day: `o` of optionsOf().
 */
export const valuesOf = (choice, hub, o) => (typeof choice.values === 'function' ? choice.values(hub, o) : choice.values);

/** The values of a choice of a year: the years the data has up to that of the chosen day, the newest first. */
export function yearChoices(hub, o) {
  const years = [];
  for (let year = yearOf(o ? o.day : hub.lastDay); year >= yearOf(hub.firstDay); year--) years.push([year, String(year)]);
  return years;
}

/** The same with all years together first: for a statistic that counts every year unless one is chosen (o.year is 'all' then). */
export const anyYearChoices = (hub, o) => [['all', 'All years'], ...yearChoices(hub, o)];

/** The events a statistic lets one choose from. */
export function eventsOf(statistic, events) {
  const only = statistic.event && statistic.event.only;
  return only ? events.filter(only) : events;
}

/** The events a statistic reads the rows of, for the options `o`: what `tables` says, else the chosen event or all. */
export function tablesOf(statistic, o, events) {
  if (statistic.tables) return statistic.tables(o, events);
  if (!statistic.needs.some((part) => ['rounds', 'person', 'best', 'average', 'attempts'].includes(part))) return [];
  return o.event && o.event !== 'all' ? [o.event] : eventsOf(statistic, events).map((event) => event.id);
}

/**
 * The options a statistic is run with: what `given` asks for (a Map or an object of texts, as an address has
 * them) where that is something the statistic offers, and what it begins with otherwise.
 */
export function optionsOf(statistic, given, hub) {
  const asked = (key) => (given instanceof Map || given instanceof URLSearchParams ? given.get(key) : given[key]) ?? null;
  const has = (name) => (statistic.options || []).includes(name);
  const o = { day: hub.lastDay, region: 'world', limit: LIMIT };
  const day = Number(asked('day'));
  if (asked('day') !== null && Number.isInteger(day)) o.day = Math.min(hub.lastDay, Math.max(hub.firstDay, day));
  if (LIMITS.includes(Number(asked('limit')))) o.limit = Number(asked('limit'));
  if (has('region') && asked('region')) o.region = asked('region');
  if (has('event')) {
    const offered = eventsOf(statistic, hub.events).map((event) => event.id);
    const all = Boolean(statistic.event && statistic.event.all);
    const first = (statistic.event && statistic.event.default) || (all ? 'all' : offered.includes('333') ? '333' : offered[0]);
    o.event = (asked('event') === 'all' && all) || offered.includes(asked('event')) ? asked('event') : first;
  }
  if (has('kind')) o.kind = ['single', 'average'].includes(asked('kind')) ? asked('kind') : (statistic.kind && statistic.kind.default) || 'single';
  for (const choice of statistic.choices || []) {
    const values = valuesOf(choice, hub, o);
    const first = typeof choice.default === 'function' ? choice.default(o) : choice.default;
    const found = values.find(([value]) => String(value) === asked(choice.key))
      || values.find(([value]) => value === first) || values[0];
    o[choice.key] = found[0];
  }
  return o;
}

/**
 * Run a statistic for the options `o` (see optionsOf): fetches what it needs and returns
 * { d, rows, tied, columns }. `tied` says how many more share the last place of a list that was cut.
 */
export async function runStatistic(hub, statistic, o) {
  const events = tablesOf(statistic, o, hub.events);
  const declared = typeof statistic.columns === 'function' ? statistic.columns(o) : statistic.columns;
  const personal = declared.some((column) => PERSONAL.includes(column.type));
  await hub.need([...statistic.needs, ...(statistic.also ? statistic.also(o) : []), ...(personal ? ['names', 'visits'] : [])], events);
  const d = hub.at(o.day, events);
  const found = statistic.run(d, o);
  const rows = Array.isArray(found) ? found : found.rows;
  return { d, rows, tied: rows.tied || 0, columns: (!Array.isArray(found) && found.columns) || declared };
}

const formatOf = (d, id) => (d.events.find((event) => event.id === id) || { format: 'time' }).format;

/** A result as text: `value` of the event and kind that the row, the column or the options name. */
export function resultText(d, column, row, o, value) {
  const event = row.event || column.event || o.event;
  const kind = row.kind || column.kind || o.kind || 'single';
  return formatResult(value, formatOf(d, event), kind);
}

/**
 * What a cell says, as plain text. By the type of its column a row has:
 *   person      a person                         people    a list of people
 *   comp        a competition                    comps     a list of competitions
 *   country     a position in d.countries        event     the id of an event
 *   result      a result, of the event `event` and the kind `kind` of the row, the column or the options
 *   results     [{ person, value }, ...]: people with a result each
 *   number      a whole number                   decimal   a number shown with two decimals
 *   percent     a share between 0 and 1          days      a number of days
 *   date        a day                            year      a year
 *   month       a month, as monthOf() of lib.js  week      a week, as weekOf() of lib.js
 *   delegate    a position in d.delegates.names  delegates a list of them
 *   organizer   a position in d.organizers.names organizers a list of them (one who was a delegate is marked)
 *   text        a text                           list      a list of texts
 * A column of numbers may name a `unit` ('km') that follows each of them, and `digits` for decimal and percent.
 */
/** What marks an organizer who has been a delegate, after the name. */
export const DELEGATE_MARK = 'delegate';

/** Whether name `at` of d.delegates or d.organizers is marked as a delegate: an organizer who was one by the day. */
export const isMarked = (list, at) => Boolean(list.delegate && list.delegate[at]);

const namedText = (list, at) => (isMarked(list, at) ? `${list.names[at]} (${DELEGATE_MARK})` : list.names[at]);

export function cellText(d, column, row, o) {
  const value = row[column.key];
  if (value === null || value === undefined) return '';
  switch (column.type) {
    case 'person': return d.personName(value);
    case 'people': return value.map((person) => d.personName(person)).join(', ');
    case 'comp': return d.comps.name[value];
    case 'comps': return value.map((comp) => d.comps.name[comp]).join(', ');
    case 'country': return value < 0 ? '' : d.countries[value].name;
    case 'event': return (d.events.find((event) => event.id === value) || { name: value }).name;
    case 'result': return resultText(d, column, row, o, value);
    case 'results': return value.map((item) => `${d.personName(item.person)} ${resultText(d, column, row, o, item.value)}`).join(', ');
    case 'number': return column.unit ? `${number(value)} ${column.unit}` : number(value);
    case 'decimal': return column.unit ? `${value.toFixed(column.digits ?? 2)} ${column.unit}` : value.toFixed(column.digits ?? 2);
    case 'month': return formatMonth(addMonths(startOfYear(Math.floor(value / 12)), value % 12));
    case 'week': return `${formatMedium(mondayOf(value))} – ${formatMedium(mondayOf(value) + 6)}`;
    case 'delegate': case 'organizer': return namedText(d[`${column.type}s`], value);
    case 'delegates': case 'organizers': return value.map((who) => namedText(d[column.type], who)).join(', ');
    case 'percent': return `${(value * 100).toFixed(column.digits ?? 1)}%`;
    case 'days': return `${number(value)} ${value === 1 ? 'day' : 'days'}`;
    case 'date': return formatMedium(value);
    case 'list': return value.join(', ');
    default: return String(value);
  }
}
