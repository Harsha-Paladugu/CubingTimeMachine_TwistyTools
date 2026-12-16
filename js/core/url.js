// The address of a view: which parts of the page state go into the URL and how they are read back.
// Pure functions, no DOM access.

import { isoToDay, dayToISO } from './dates.js';
import { DEFAULT_TOP, readTop } from './input.js';

export const VIEWS = ['ranking', 'records', 'leaders', 'tenure', 'countries'];
export const SORTS = ['record', 'name', 'count'];
export const COMPARES = ['off', '1w', '1m', '3m', '1y', '5y', '10y'];
export const MAX_QUERY = 80;
export const MAX_RESULT = 16;         // the longest text the "Rank a result" field takes
/**
 * Every name an address of the rankings can have. The front page knows an old address of the rankings by them
 * and sends it on (js/ui/moved.js has the same list).
 */
export const PARAMS = ['event', 'type', 'region', 'date', 'view', 'compare', 'sort', 'only', 'q', 'top', 'result'];

/**
 * A text cut to `max` (a length counted as the browser counts it), character by character: a character that
 * takes two of those units, an emoji for one, is kept whole or left out, never cut in two - half of one
 * cannot be written into an address.
 */
function cutTo(text, max) {
  let cut = '';
  for (const character of String(text ?? '')) {
    if (cut.length + character.length > max) break;
    cut += character;
  }
  return cut;
}

/** The filter text cut to MAX_QUERY, the length the filter box accepts (see cutTo). */
export function cutQuery(text) {
  return cutTo(text, MAX_QUERY);
}

/** The largest list size of a site, and the size that an address does not have to name (100, where the lists are that long). */
const largestTop = (site) => (Number.isInteger(site.maxTop) && site.maxTop >= 1 ? site.maxTop : DEFAULT_TOP);
const standardTop = (site) => Math.min(DEFAULT_TOP, largestTop(site));

/** A result to rank as an address or an entry of the history holds it: a short text, read by the page. */
const resultText = (value) => (typeof value === 'string' ? cutTo(value.trim(), MAX_RESULT) : '');

/**
 * The kind of result ("single" | "average") an event shows when `wanted` was asked for:
 * the wanted one where the event has it, otherwise the one it does have.
 */
export function kindFor(eventMeta, wanted) {
  if ((wanted === 'single' || wanted === 'average') && eventMeta[wanted]) return wanted;
  return eventMeta.single ? 'single' : 'average';
}

/**
 * Read a query string ("?event=333&date=2015-03-14") into a complete, valid state.
 * Anything missing or unknown falls back to the default, so every address shows something.
 * `type` is the kind of result that is shown, `wanted` the one that was asked for (they differ
 * for an event that does not have it; the wanted one comes back with the next event that does).
 * `only` is the switch of the tenure view ("only=current": only the people who are in the list on the chosen day).
 * `top` is the list size, read like the field that holds it (js/core/input.js): "1,000" is 1000, a whole number
 * outside the range becomes the nearest end, anything else the size that needs no asking.
 * `result` is a result to rank, as it was typed: whether it can be read depends on the event, so the page sees to that.
 *
 * `site` says what exists:
 *   events   Map of event id -> { single: bool, average: bool }
 *   regions  Map or Set of region keys ("world", "europe", "PL", ...)
 *   minDay, maxDay  the reachable days
 *   maxTop   the largest list size the data holds (100 when it is left out)
 */
export function readParams(search, site) {
  const params = new URLSearchParams(search);
  const askedEvent = params.get('event');
  const event = site.events.has(askedEvent) ? askedEvent : (site.events.has('333') ? '333' : site.events.keys().next().value);
  const wanted = params.get('type') === 'average' ? 'average' : 'single';
  const type = kindFor(site.events.get(event), wanted);
  const asked = String(params.get('region') || '');
  const region = [asked, asked.toUpperCase(), asked.toLowerCase()].find((key) => site.regions.has(key)) || 'world';
  const parsed = isoToDay(params.get('date'));
  const day = parsed == null ? site.maxDay : Math.min(site.maxDay, Math.max(site.minDay, parsed));
  const view = VIEWS.includes(params.get('view')) ? params.get('view') : 'ranking';
  const compare = COMPARES.includes(params.get('compare')) ? params.get('compare') : 'off';
  const sort = SORTS.includes(params.get('sort')) ? params.get('sort') : 'record';
  const only = params.get('only') === 'current';
  const query = cutQuery(params.get('q') || '');
  const top = readTop(params.get('top'), largestTop(site)).n || standardTop(site);
  const result = resultText(params.get('result') || '');
  return { event, type, wanted, region, day, view, compare, sort, only, query, top, result };
}

/**
 * What goes into an entry of the browser history (history.state) so that Back can bring a view back whole.
 * The address alone is not enough: it leaves the comparison out of every view but the ranking and the
 * order out of every view but the countries. `only` (a flag of the tenure view), the list size `top` and
 * the result to rank are kept when the state has them.
 */
export function saveState(state) {
  const saved = {
    event: state.event, type: state.type, wanted: state.wanted, region: state.region, day: state.day,
    view: state.view, compare: state.compare, sort: state.sort, query: state.query,
  };
  if (typeof state.only === 'boolean') saved.only = state.only;
  if (Number.isInteger(state.top)) saved.top = state.top;
  if (typeof state.result === 'string') saved.result = state.result;
  return saved;
}

/**
 * Read an object that saveState() made back into a complete, valid state - or null when it is not one
 * (an entry of another page, or of a version of this page that knew other events).
 * Like readParams, nothing in it is trusted: every part is checked against `site`.
 */
export function readSaved(saved, site) {
  if (!saved || typeof saved !== 'object' || !site.events.has(saved.event)) return null;
  const eventMeta = site.events.get(saved.event);
  const type = kindFor(eventMeta, saved.type);
  const state = {
    event: saved.event,
    type,
    wanted: saved.wanted === 'single' || saved.wanted === 'average' ? saved.wanted : type,
    region: site.regions.has(saved.region) ? saved.region : 'world',
    day: Number.isInteger(saved.day) ? Math.min(site.maxDay, Math.max(site.minDay, saved.day)) : site.maxDay,
    view: VIEWS.includes(saved.view) ? saved.view : 'ranking',
    compare: COMPARES.includes(saved.compare) ? saved.compare : 'off',
    sort: SORTS.includes(saved.sort) ? saved.sort : 'record',
    query: typeof saved.query === 'string' ? cutQuery(saved.query) : '',
  };
  if (typeof saved.only === 'boolean') state.only = saved.only;
  // A list size the data no longer holds (an entry written while it held more) becomes the size that needs no asking.
  if ('top' in saved) state.top = Number.isInteger(saved.top) && saved.top >= 1 && saved.top <= largestTop(site) ? saved.top : standardTop(site);
  if ('result' in saved) state.result = resultText(saved.result);
  return state;
}

/**
 * The query string of a state: "" or "?...". Defaults are left out so that the plain address stays plain;
 * `pinned` spells out event, type and date regardless (a link that is meant to keep showing the same day).
 * It carries the kind of result that is shown (`type`), never the one that was merely asked for (`wanted`).
 * What belongs to one view is written in that view only: the comparison in the ranking, the order in the
 * countries, the "only" switch in the tenure view. The list size and the result to rank belong to every
 * view and come last, in that order.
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
  if (state.view === 'tenure' && state.only) params.set('only', 'current');
  const query = cutQuery(String(state.query || '').trim());
  if (query) params.set('q', query);
  if (Number.isInteger(state.top) && state.top !== standardTop(site)) params.set('top', String(state.top));
  let text = params.toString();
  // A result stays readable in the address: ":" and "/" need no escaping in a query ("1:23.45", "12/13+58:21").
  // Only there - every other part is written as it always was.
  const result = resultText(state.result);
  if (result) {
    const written = new URLSearchParams({ result }).toString().replace(/%3A/g, ':').replace(/%2F/g, '/');
    text += `${text ? '&' : ''}${written}`;
  }
  return text ? `?${text}` : '';
}
