// The address of a view: which parts of the page state go into the URL and how they are read back.
// Pure functions, no DOM access.

import { isoToDay, dayToISO } from './dates.js';

export const VIEWS = ['ranking', 'records', 'leaders', 'tenure', 'countries'];
export const SORTS = ['record', 'name', 'count'];
export const COMPARES = ['off', '1w', '1m', '3m', '1y', '5y', '10y'];
export const MAX_QUERY = 80;

/**
 * Read a query string ("?event=333&date=2015-03-14") into a complete, valid state.
 * Anything missing or unknown falls back to the default, so every address shows something.
 *
 * `site` says what exists:
 *   events   Map of event id -> { single: bool, average: bool }
 *   regions  Map or Set of region keys ("world", "europe", "PL", ...)
 *   minDay, maxDay  the reachable days
 */
export function readParams(search, site) {
  const params = new URLSearchParams(search);
  const wanted = params.get('event');
  const event = site.events.has(wanted) ? wanted : (site.events.has('333') ? '333' : site.events.keys().next().value);
  const eventMeta = site.events.get(event);
  let type = params.get('type') === 'average' ? 'average' : 'single';
  if (!eventMeta[type]) type = eventMeta.single ? 'single' : 'average';
  const asked = String(params.get('region') || '');
  const region = [asked, asked.toUpperCase(), asked.toLowerCase()].find((key) => site.regions.has(key)) || 'world';
  const parsed = isoToDay(params.get('date'));
  const day = parsed == null ? site.maxDay : Math.min(site.maxDay, Math.max(site.minDay, parsed));
  const view = VIEWS.includes(params.get('view')) ? params.get('view') : 'ranking';
  const compare = COMPARES.includes(params.get('compare')) ? params.get('compare') : 'off';
  const sort = SORTS.includes(params.get('sort')) ? params.get('sort') : 'record';
  const query = String(params.get('q') || '').slice(0, MAX_QUERY);
  return { event, type, region, day, view, compare, sort, query };
}

/**
 * The query string of a state: "" or "?...". Defaults are left out so that the plain address stays plain;
 * `pinned` spells out event, type and date regardless (a link that is meant to keep showing the same day).
 */
export function writeParams(state, site, pinned) {
  const params = new URLSearchParams();
  if (state.event !== '333' || pinned) params.set('event', state.event);
  if (state.type !== 'single' || pinned) params.set('type', state.type);
  if (state.region !== 'world') params.set('region', state.region);
  if (state.day !== site.maxDay || pinned) params.set('date', dayToISO(state.day));
  if (state.view !== 'ranking') params.set('view', state.view);
  if (state.view === 'ranking' && state.compare !== 'off') params.set('compare', state.compare);
  if (state.view === 'countries' && state.sort !== 'record') params.set('sort', state.sort);
  const query = String(state.query || '').trim().slice(0, MAX_QUERY);
  if (query) params.set('q', query);
  const text = params.toString();
  return text ? `?${text}` : '';
}
