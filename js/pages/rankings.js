// Cubing Time Machine – user interface of the rankings (rankings.html).
// Loads the pruned data files, rebuilds the picture of the selected day with
// js/core/engine.js and js/core/stats.js and renders it. No framework, no build step.
// What every page of the site needs in the same form comes from js/ui/site.js.

import { prepareFile, rankingAt, countThrough, timelineOf, timelineIndexAt, nextChangeAfter } from '../core/engine.js';
import {
  recordProgression, daysAtNumberOne, daysInTopN, sharingTheLead, longestGap, countryBreakdown, regionKeysOfCountry, recordsAt,
} from '../core/stats.js';
import { formatResult, formatAttempts, describeChange, decodeMulti, formatSeconds } from '../core/format.js';
import {
  isoToDay, dayToISO, readTypedDate, addMonths, addStep, startOfYear, yearOf, wholeYears,
  formatLong, formatMedium, formatMonth, formatRange,
} from '../core/dates.js';
import {
  fold, queryWords, nth, splitName, number, plural, people, peopleHave, mostDays, countriesOfLanguages,
  nounFor, keyLinks, countriesTitle, percent, topHint, topCorrected, longerListFailed, sharedLastPlace, shortList, listNote,
} from '../core/text.js';
import { secondsLabel, timeTicks, fallbackTimeTicks, linearTicks } from '../core/axis.js';
import { VIEWS, SORTS, readParams, writeParams, kindFor, saveState, readSaved } from '../core/url.js';
import { DEFAULT_TOP, readTop, readResult, resultHint } from '../core/input.js';
import { prepareEveryone, membersOf, placeOf, crossingDays } from '../core/lookup.js';
import { largestTop, standardTop, listFile, isDeeper, fileListed, longerSizes, rowLimit, ranksResults, sizeFor } from '../core/lists.js';
import { createTimeline } from '../ui/chart.js';
import {
  esc, personHtml, compLinkHtml, eventCellHtml, loadIconFont, wireThemeSwitch, startPage,
  fetchJson, checkMeta, dataVersion, loadErrorMessage, showAlert, exportDayOf, fillExportDate, pendingCompetitions,
} from '../ui/site.js';

const TIMELINE_START = isoToDay('2003-01-01');     // the modern WCA era; the lone 1982 championship stays reachable by date
const MAX_FILES = 150;                             // data files kept in memory ...
const MAX_DEEPER_FILES = 8;                        // ... of which this many may be deeper files (for the longer lists): they are several times as large

const COMPARE = {
  off: null,
  '1w': { label: '1 week earlier', back: (day) => day - 7 },
  '1m': { label: '1 month earlier', back: (day) => addMonths(day, -1) },
  '3m': { label: '3 months earlier', back: (day) => addMonths(day, -3) },
  '1y': { label: '1 year earlier', back: (day) => addMonths(day, -12) },
  '5y': { label: '5 years earlier', back: (day) => addMonths(day, -60) },
  '10y': { label: '10 years earlier', back: (day) => addMonths(day, -120) },
};

// The record flags the WCA attached to a result when it was set, most important first.
const RECORD_NAMES = {
  WR: 'world record', AfR: 'African record', AsR: 'Asian record', ER: 'European record',
  NAR: 'North American record', OcR: 'Oceanian record', SAR: 'South American record', NR: 'national record',
};
const PLAY_DAYS_PER_SECOND = 75;
const PLAY_SPEEDS = [1, 2, 4, 8];
const WARM_UP_MS = 120;                            // the pointer has to rest this long on an event before its file is fetched
const TYPING_PAUSE_MS = 600;                       // a size typed into "Top" takes effect once the keys have rested this long
const UNREADABLE_PAUSE_MS = 1500;                  // a typed result that cannot be read is answered once the keys have rested this long
const MAX_EVERYONE_FILES = 3;                      // files with everybody's results (for "Rank a result") kept in memory: they are large

const $ = (id) => document.getElementById(id);
const dom = {
  skipLink: document.querySelector('.skip-link'),
  alert: $('alert'),
  events: $('events'),
  regionField: document.querySelector('.field-region'),
  levelRadios: Array.from(document.querySelectorAll('input[name="level"]')),
  continent: $('continent'),
  country: $('country'),
  typeRadios: Array.from(document.querySelectorAll('input[name="type"]')),
  top: $('top'),
  topHint: $('top-hint'),
  topSpans: Array.from(document.querySelectorAll('[data-topn]')),
  date: $('date'),
  stepBack: $('step-back'),
  stepForward: $('step-forward'),
  stepUnit: $('step-unit'),
  latest: $('latest'),
  play: $('play'),
  playLabel: $('play-label'),
  speed: $('speed'),
  timeline: $('timeline'),
  timelineFigure: document.querySelector('.timeline'),
  caption: $('timeline-caption'),
  legend: $('timeline-legend'),
  timelineTable: $('timeline-table'),
  results: $('results'),
  title: $('results-title'),
  dateLine: $('results-date'),
  lookup: $('lookup'),          // the field "Rank a result"; a page without it ranks nothing (see settleResult)
  lookupWrap: $('lookup-wrap'),
  lookupOut: $('lookup-out'),   // where its answer is written
  aboutLookup: $('about-lookup'),
  figures: $('figures'),
  figuresTitle: $('figures-title'),
  tabs: Array.from(document.querySelectorAll('.tab')),
  panel: $('panel'),
  panelTitle: $('panel-title'),
  search: $('search'),
  compare: $('compare'),
  compareWrap: $('compare-wrap'),
  currentOnly: $('current-only'),
  currentOnlyWrap: $('current-only-wrap'),
  share: $('share'),
  shareLabel: $('share-label'),
  notice: $('notice'),
  noticeLine: $('notice-line'),
  noticeShowing: $('notice-showing'),
  noticeList: $('notice-list'),
  noticeText: $('notice-text'),
  tableWrap: document.querySelector('.table-main'),
  table: $('table'),
  head: $('table-head'),
  body: $('table-body'),
  key: $('key'),
  empty: $('empty'),
  status: $('status'),
  dataNote: $('data-note'),
  attributionDate: $('attribution-date'),
  theme: $('theme-toggle'),
};

const state = {
  event: '333',
  type: 'single',       // "single" | "average": the kind of result that is shown
  wanted: 'single',     // the kind that was asked for (an event without averages shows singles, but does not forget)
  region: 'world',      // "world", a continent key such as "europe" or a country key such as "PL"
  day: 0,               // day number being shown
  view: 'ranking',      // one of VIEWS
  compare: 'off',
  sort: 'record',       // order of the countries view
  only: false,          // the days in the top N list only the people who are in it on the chosen day
  query: '',
  top: DEFAULT_TOP,     // how many places the lists have: the size that was asked for (see listSources for the one on screen)
  result: '',           // a result to rank, as the address spells it ('' when there is none)
  stepUnit: 'month',
};

let meta = null;
let eventsById = new Map();
let regionInfo = new Map();   // region key -> { key, name, level, continent, countryId }
let minDay = 0;
let maxDay = 0;

const clampDay = (day) => Math.min(maxDay, Math.max(minDay, day));
const kindWord = (kind) => (kind === 'average' ? 'average' : 'single');

/** Only touch the DOM when the markup really changed (rendering runs on every day change). */
const lastHtml = new WeakMap();
function setHtml(element, html) {
  if (lastHtml.get(element) === html) return;
  lastHtml.set(element, html);
  element.innerHTML = html;
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// ───────────────────────── data loading ─────────────────────────

const EMPTY_FILE = Object.freeze({
  uid: 0, id: '', region: '', persons: [], comps: [], countries: [], markers: [''], single: null, average: null,
});
const files = new Map();      // "event/name" -> { id, status: "loading" | "ready" | "error", data, error }
let fileCounter = 0;

/**
 * The state of one data file: data/<event>/<name>.json, where name is a region key, the name of the deeper
 * file of a region (see listFile in js/core/lists.js) or "records".
 * The first call starts the download; the page is rendered again when it arrives.
 */
function getFile(eventId, name) {
  if (!fileListed(eventsById.get(eventId), name)) return { id: '', status: 'ready', data: EMPTY_FILE, error: null };   // nothing to fetch: no such results
  const id = `${eventId}/${name}`;
  let entry = files.get(id);
  if (entry) {
    files.delete(id);         // most recently used last
    files.set(id, entry);
    return entry;
  }
  entry = { id, status: 'loading', data: null, error: null };
  files.set(id, entry);
  fetchJson(`data/${encodeURIComponent(eventId)}/${encodeURIComponent(name)}.json?v=${dataVersion(meta)}`)
    .then(prepareFile)
    .then((data) => {
      data.uid = ++fileCounter;
      entry.status = 'ready';
      entry.data = data;
    }, (error) => {
      entry.status = 'error';
      entry.error = error;
    })
    .then(() => {
      forgetOldFiles(entry);
      scheduleRender();
    });
  return entry;
}

/**
 * Forget what has not been looked at for the longest time: files beyond MAX_FILES, and deeper files beyond
 * MAX_DEEPER_FILES. Never `keep` (the file that has just arrived), nor one that is still on its way.
 */
function forgetOldFiles(keep) {
  let deeper = 0;
  for (const id of files.keys()) if (isDeeper(id)) deeper++;
  for (const [id, other] of files) {            // the Map is in order of use, oldest first
    const tooMany = files.size > MAX_FILES;
    const tooDeep = deeper > MAX_DEEPER_FILES;
    if (!tooMany && !tooDeep) break;
    if (other === keep || other.status === 'loading' || !(tooMany || isDeeper(id))) continue;
    files.delete(id);
    if (isDeeper(id)) deeper--;
  }
}

/** A message in the alert box of the page, with a "Try again" button when there is something to try. */
function showPageAlert(message, retry) {
  // Whatever takes the box over, it no longer shows a failed download (showFailure and showTopFailure say so themselves).
  failureShown = null;
  fallbackShown = null;
  showAlert(dom.alert, message, retry);
}

// ───────────────────────── start-up ─────────────────────────

/**
 * What the rankings read in meta.json on top of what every page reads (that part is checked by checkMeta in
 * js/ui/site.js, which asks this once it is in order): the regions of every event, and the days the data spans.
 */
function rankingsMetaOk(data) {
  const whole = (value) => Number.isInteger(value);
  return data.events.every((event) => event.regions && typeof event.regions === 'object')
    && whole(data.firstDay) && whole(data.lastDay) && whole(data.lastResultDay) && data.firstDay <= data.lastDay;
}

/** Nothing can be shown: leave only the message (and the way to try again) on the page. */
function showStartFailure(message) {
  meta = null;
  document.documentElement.classList.add('is-broken');
  showPageAlert(message, () => location.reload());
}

async function boot() {
  wireControls();
  try {
    meta = checkMeta(await fetchJson('data/meta.json', true), rankingsMetaOk);
  } catch (error) {
    showStartFailure(loadErrorMessage(error));
    return;
  }

  eventsById = new Map(meta.events.map((event) => [event.id, event]));
  maxDay = meta.lastDay;
  minDay = Math.min(startOfYear(yearOf(meta.firstDay)), maxDay);
  dom.date.min = dayToISO(minDay);
  dom.date.max = dayToISO(maxDay);
  // The "Top" field says which sizes this copy of the data holds.
  const hint = topHint(largestTop(meta), standardTop(meta));
  dom.top.title = hint;
  dom.topHint.textContent = hint;
  dom.top.placeholder = number(standardTop(meta));
  // "Rank a result" is explained only where the data can rank a result at all.
  if (dom.aboutLookup) {
    dom.aboutLookup.hidden = !meta.events.some((event) => ranksResults(event, 'single') || ranksResults(event, 'average'));
  }

  buildRegionIndex();
  buildEventPicker();
  readUrl();
  showTop(state.top);         // nothing is on screen yet that the labels could describe: they start with the size that was asked for
  fillSmallPrint();
  syncInputs();
  dom.stepUnit.value = state.stepUnit;
  render();
  loadIconFont();
}

/** Every region some event has a ranking for: the world, continents, countries. */
function buildRegionIndex() {
  const available = new Set();
  for (const event of meta.events) for (const key of Object.keys(event.regions || {})) available.add(key);
  regionInfo = new Map([['world', { key: 'world', name: 'World', level: 'world', continent: null, countryId: null }]]);
  for (const [key, name] of Object.entries(meta.continents || {})) {
    if (available.has(key)) regionInfo.set(key, { key, name, level: 'continent', continent: key, countryId: null });
  }
  for (const [id, info] of Object.entries(meta.countries || {})) {
    const key = info[1];
    if (key && available.has(key) && !regionInfo.has(key)) {
      regionInfo.set(key, { key, name: info[0], level: 'country', continent: info[2] || null, countryId: id });
    }
  }
  dom.regionField.hidden = regionInfo.size < 2;
  for (const radio of dom.levelRadios) {
    radio.closest('.choice-item').hidden = radio.value !== 'world' && !regionsOfLevel(radio.value).length;
  }
}

const regionsOfLevel = (level) => Array.from(regionInfo.values())
  .filter((info) => info.level === level)
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));

function buildEventPicker() {
  const button = (event) => eventCellHtml(event.id, event.name, event.retired);
  const active = meta.events.filter((event) => !event.retired);
  const retired = meta.events.filter((event) => event.retired);
  let html = active.map(button).join('');
  if (retired.length) {
    // The label stays with the first event it introduces: the two are one item of the strip, which wraps as a whole.
    html += `<span class="retired-lead"><span class="events-divider">Retired</span>${button(retired[0])}</span>`
      + retired.slice(1).map(button).join('');
  }
  dom.events.innerHTML = html;
}

// The region control: World / Continent / Country, with a list for the last two.
const lastPicked = { continent: '', country: '' };
let regionPickerKey = '';

function syncRegionPicker(eventMeta) {
  const key = `${state.event}|${state.type}`;
  if (key !== regionPickerKey) {
    regionPickerKey = key;
    const column = state.type === 'average' ? 1 : 0;
    const option = (info) => {
      const rows = eventMeta.regions?.[info.key]?.[column] || 0;
      return `<option value="${esc(info.key)}">${esc(info.name)}${rows ? '' : ' – no results'}</option>`;
    };
    dom.continent.innerHTML = regionsOfLevel('continent').map(option).join('');
    dom.country.innerHTML = regionsOfLevel('country').map(option).join('');
  }
  const region = regionInfo.get(state.region);
  if (region.level !== 'world') lastPicked[region.level] = region.key;
  for (const radio of dom.levelRadios) radio.checked = radio.value === region.level;
  dom.continent.hidden = region.level !== 'continent';
  dom.country.hidden = region.level !== 'country';
  if (region.level === 'continent' && dom.continent.value !== region.key) dom.continent.value = region.key;
  if (region.level === 'country' && dom.country.value !== region.key) dom.country.value = region.key;
}

/** Where the World / Continent / Country switch lands: the region used last on that level, else a sensible guess. */
function defaultRegion(level) {
  const candidates = level === 'world' ? [] : regionsOfLevel(level);
  if (!candidates.length) return 'world';
  const current = regionInfo.get(state.region);
  const column = state.type === 'average' ? 1 : 0;
  const rows = (info) => eventsById.get(state.event)?.regions?.[info.key]?.[column] || 0;
  const busiest = (list) => list.reduce((best, info) => (rows(info) > rows(best) ? info : best), list[0]).key;

  // The visitor's own country, when the browser names one ("pl-PL" -> "PL"; country keys are these codes).
  const home = countriesOfLanguages(navigator.languages);

  if (level === 'continent') {
    const fits = (key) => candidates.some((info) => info.key === key);
    if (current.level === 'country' && fits(current.continent)) return current.continent;
    if (fits(lastPicked.continent)) return lastPicked.continent;
    for (const code of home) {                  // the continent of the visitor's country
      const country = Object.values(meta.countries || {}).find((info) => info[1] === code);
      if (country && fits(country[2])) return country[2];
    }
    return busiest(candidates);
  }
  // A country: stay inside the continent that is on screen.
  const inside = current.level === 'continent' ? candidates.filter((info) => info.continent === current.key) : candidates;
  const pool = inside.length ? inside : candidates;
  const fits = (key) => pool.some((info) => info.key === key);
  if (fits(lastPicked.country)) return lastPicked.country;
  for (const code of home) if (fits(code)) return code;
  return busiest(pool);
}

function fillSmallPrint() {
  const exportDay = exportDayOf(meta);
  fillExportDate(dom.attributionDate, meta);
  const totals = meta.totals || {};
  // The number counts the rows of the lists, not different results: with several regions, a result that made the
  // top N of its country, of its continent and of the world is in three lists - and the sentence says so.
  const several = regionInfo.size > 1;
  const regions = several ? `${number(regionInfo.size)} regions and ` : '';
  const waiting = pendingCompetitions(meta.pending, null, '; they will show up here once it has');
  dom.dataNote.textContent = `Built from the WCA results export${exportDay != null ? ` of ${formatMedium(exportDay)}` : ''}: `
    + `${number(totals.results)} results from ${number(totals.competitions)} competitions and ${number(totals.persons)} competitors, `
    + `boiled down to ${number(totals.regionRows || totals.keptRows)} entries in the top-${meta.topN} lists of ${regions}${meta.events.length} events`
    + `${several ? ' (a result that made several lists is counted in each)' : ''}. The newest results are from ${formatMedium(meta.lastResultDay)}.`
    + (waiting ? ` ${waiting}` : '');
}

// ───────────────────────── URL ─────────────────────────

const site = () => ({ events: eventsById, regions: regionInfo, minDay, maxDay, maxTop: largestTop(meta) });

function readUrl() {
  Object.assign(state, readParams(location.search, site()));
  if (!Object.hasOwn(COMPARE, state.compare)) state.compare = 'off';
  settleResult();
}

/**
 * A result to rank is kept only where the page can rank it: where it has the field for one, and the data has
 * everybody's results for the event and the kind on screen. Anywhere else it is dropped without a word, so that
 * the address does not carry on a result that nothing on the page answers.
 */
function settleResult() {
  const text = dom.lookup && ranksResults(eventsById.get(state.event), state.type) ? state.result : '';
  state.result = '';
  lookup.value = 0;
  lookup.shown = '';
  lookup.error = '';
  if (!dom.lookup) return;
  // The field follows: it holds the result as the page spells it, and one that cannot be read for this event
  // and kind is dropped as if there had been none.
  dom.lookup.value = text;
  dom.lookup.removeAttribute('aria-invalid');
  dom.lookup.setAttribute('aria-describedby', 'lookup-hint');
  if (text) {
    evaluateLookup(true);
    if (lookup.error) clearLookup();
  }
}

/** The address of the current view. `pinned` always spells out the date (for sharing). */
function buildUrl(pinned) {
  return `${location.pathname}${writeParams(state, site(), pinned)}`;
}

let shownTop = DEFAULT_TOP;       // the size of the lists that are on screen: what the tabs and the title of the page say

/**
 * Write a list size into the labels that name it. They follow the lists, not the "Top" field: a size that was
 * asked for shows up in them when its list does (renderNow), and not at all when that list could not be loaded.
 */
function showTop(top) {
  shownTop = top;
  for (const element of dom.topSpans) setText(element, number(top));
}

// What each view is called in the title of the page.
const VIEW_TITLES = {
  ranking: (region) => `${region.name} top ${number(shownTop)}`,
  records: (region) => `${region.name} record history`,
  leaders: (region) => `${region.name} days at No. 1`,
  tenure: (region) => `${region.name} days in the top ${number(shownTop)}`,
  // This view lists a whole scope, which is not always the selected region: it is named as its panel names it.
  countries: (region) => countriesTitle(countriesScope(region)),
};

// What the filter box of each view looks through.
const FILTER_HINTS = {
  ranking: 'Name, country or competition',
  records: 'Name, country or competition',
  leaders: 'Name or country',
  tenure: 'Name or country',
  countries: 'Country or name',
};

/**
 * Put the view on screen into the address bar and the page title. The entry of the browser history is replaced, not
 * added to: only a jump made inside a table adds one (see openRegion). The entry also keeps the state itself,
 * because the address does not hold all of it (see saveState in js/core/url.js).
 */
function writeAddress() {
  const event = eventsById.get(state.event);
  const region = regionInfo.get(state.region);
  try {
    history.replaceState(saveState(state), '', buildUrl(false));
  } catch { /* some browsers limit how often this may be called */ }
  document.title = `${event.name} ${kindWord(state.type)} – ${VIEW_TITLES[state.view](region)} on ${formatMedium(state.day)} · Cubing Time Machine`;
}

let urlTimer = 0;
function scheduleUrlSync() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(writeAddress, 300);
}

/** The controls that render() does not look after, set from the state (after the address or the history was read). */
function syncInputs() {
  dom.search.value = state.query;
  dom.compare.value = state.compare;
  dom.currentOnly.checked = state.only;
}

/** Back and Forward: an entry of the history says what was on screen when it was left. */
function restoreFromHistory(saved) {
  if (!meta) return;
  stopPlaying();
  dateTyped = false;          // like every other way of choosing a day, this overrides a half-typed date
  const restored = readSaved(saved, site());
  // (An entry may be older than a part of the state: such a part goes back to its default, not to what it is now.)
  if (restored) Object.assign(state, { only: false, top: standardTop(meta), result: '' }, restored);
  else readUrl();             // an entry this page did not write: the address is all there is
  settleResult();
  longList = '';
  syncInputs();
  render();
}

// ───────────────────────── state changes ─────────────────────────

const QUICK_STEP_MS = 350;        // two changes of the day closer together than this count as "moving"
let lastDayChange = -Infinity;    // when the day last changed: the time of the input that did it
let longList = '';                // the listKey of the list that is shown in full ('' when none is)

// What tells one list that can be cut short from another: the view, what is ranked, and how many places it has.
const listKeyOf = (view, top) => `${view}|${state.event}|${state.region}|${state.type}|${top}`;

// The table is the expensive part of a render: a hundred rows to write and to lay out again. While the date is
// moving it is therefore written at most once every TABLE_EVERY_MS; the heading, the date controls, the chart and
// the key figures keep following every change. Whatever else asks for a render gets the table at once.
const TABLE_EVERY_MS = 180;
const TABLE_WAIT_MAX_MS = 1000;   // on a slow device the table waits longer (see tableWaits), but never longer than this
let tableDue = true;              // something other than a moving date has asked for the table
let tableBehind = false;          // the table on screen is older than the rest of the page
let tableAt = -Infinity;          // when the table was last written
let tableCost = 0;                // what that write cost, its layout included
let tableTimer = 0;               // brings a table that was left behind up to date

let renderQueued = false;
/** Render with the next frame. `lazy`: nothing but a moving date asks for it, so the table may wait a moment. */
function scheduleRender(lazy = false) {
  if (!lazy) tableDue = true;
  if (renderQueued) return;
  renderQueued = true;
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    renderQueued = false;
    render(true);             // whether the table is due was noted when this render was asked for
  };
  requestAnimationFrame(run);
  setTimeout(run, 150);       // a tab in the background gets no animation frames; it must not stay half-updated
}

/**
 * Show another day.
 *   typed   the call comes from the date field itself; every other way of choosing a day (chart, buttons,
 *           playback) overrides whatever is still half-typed in that field
 *   stamp   the time of the input event that asked for it (event.timeStamp); now, where there is no event
 *   moving  the caller knows that this change is one of a run (a drag on the chart, a held key)
 */
function setDay(day, { typed = false, stamp = performance.now(), moving = false } = {}) {
  if (!typed) dateTyped = false;
  const next = clampDay(Math.round(day));
  if (next === state.day) return;
  state.day = next;
  // The date is moving while history plays, during a drag, and when one change follows another closely.
  // That is told by the times of the inputs, not by when the page got round to them: a slow redraw between
  // two quick inputs must not make them look far apart.
  const quick = playing || moving || stamp - lastDayChange < QUICK_STEP_MS;
  lastDayChange = stamp;
  // A list that is shown in full takes a moment to redraw. One step can wait for that; a moving date cannot,
  // so the list is cut short again.
  if (quick) longList = '';
  scheduleRender(quick);
}

function setEvent(id) {
  if (!eventsById.has(id) || id === state.event) return;
  stopPlaying();
  state.event = id;
  // An event without averages shows singles; the kind that was asked for comes back with the next event that has it.
  state.type = kindFor(eventsById.get(id), state.wanted);
  longList = '';              // another list: whichever was shown in full, this one starts cut short
  clearLookup();              // a typed result belongs to its event
  render();
}

function setType(kind) {
  const eventMeta = eventsById.get(state.event);
  if (!eventMeta || !eventMeta[kind] || kind === state.type) return;
  state.type = kind;
  state.wanted = kind;
  longList = '';
  // A typed result stays and is read again: a mean of 25.33 moves is no single.
  if (dom.lookup && !ranksResults(eventMeta, kind)) clearLookup();
  else if (dom.lookup && dom.lookup.value.trim()) evaluateLookup(true);
  render();
}

function setRegion(key) {
  if (!regionInfo.has(key) || key === state.region) return;
  stopPlaying();
  state.region = key;
  longList = '';
  render();
}

/**
 * Another size for the lists. `whole`: the list of that size is wanted in full - it was asked for where the
 * top 100 ends, by somebody who wants to read on. Otherwise a long list starts cut short, like every other
 * list that is new on screen.
 */
function setTop(top, whole = false) {
  if (top === state.top) return;
  state.top = top;
  longList = whole ? listKeyOf('ranking', top) : '';
  render();
}

function setView(view) {
  if (!VIEWS.includes(view) || view === state.view) return;
  state.view = view;
  render();
}

/**
 * The lists on screen: how many places they have, and the files they are built from.
 * A list of the size that was asked for may need the deeper file of its region (see listFile in js/core/lists.js).
 * When such a file could not be loaded, the page goes on with the standard files and the size they are good
 * for - all of its lists, so that no label says more than the list under it holds.
 * Returns { top, name, mainEntry, failed }:
 *   top         the size of the lists
 *   name(key)   the name of the file of a region for that size
 *   mainEntry   the cache entry of the selected region's file
 *   failed      the cache entry of the deeper file that could not be loaded, null when there is none
 */
function listSources(region) {
  const eventMeta = eventsById.get(state.event);
  const keys = [region.key];
  // The countries view counts places in a second list. (Only while that view is selected: asking for a file starts its download.)
  if (state.view === 'countries') {
    const scope = countriesScope(region);
    if (scope.key !== region.key) keys.push(scope.key);
  }
  const failed = keys
    .map((key) => listFile(meta, eventMeta, key, state.top))
    .filter(isDeeper)
    .map((name) => getFile(state.event, name))
    .find((entry) => entry.status === 'error') || null;
  const top = failed ? Math.min(state.top, meta.topN) : state.top;
  const name = (key) => listFile(meta, eventMeta, key, top);
  return { top, name, mainEntry: getFile(state.event, name(region.key)), failed };
}

/** The table the date controls act on: the selected region's ranking, once it has arrived. */
function mainTable() {
  if (!meta) return null;
  const entry = listSources(regionInfo.get(state.region)).mainEntry;
  return entry.status === 'ready' ? entry.data[state.type] : null;
}

// ───────────────────────── playback ─────────────────────────

let playing = false;
let playClock = 0;
let playCarry = 0;
let speedIndex = 0;

function setPlayingUi() {
  // The button is named after what it does next ("Play" / "Pause"); no pressed state on top of that.
  dom.play.classList.toggle('is-playing', playing);
  dom.playLabel.textContent = playing ? 'Pause' : 'Play';
  dom.play.title = playing ? 'Pause the playback' : 'Play history forward from the selected date';
}

function stopPlaying() {
  if (!playing) return;
  playing = false;
  lastDayChange = -Infinity;      // whatever changes the day next is a step of its own, not part of the run that ended
  setPlayingUi();
}

/**
 * The tables whose rows decide what is on screen on a given day: the list of the selected region and, in the
 * countries view, the records of the event and the list in which that view counts places.
 * null while one of them is still on its way (or failed); empty when no result will ever show up here.
 */
function playTables() {
  const region = regionInfo.get(state.region);
  const lists = listSources(region);
  const entries = [lists.mainEntry];
  if (state.view === 'countries') {       // only while that view is selected: asking for its files starts their download
    const sources = countriesSources(region, lists);
    entries.push(sources.recordsEntry, sources.scopeEntry);
  }
  if (entries.some((entry) => entry.status !== 'ready')) return null;
  return entries.map((entry) => entry.data[state.type]).filter((table) => table && table.n);
}

function startPlaying() {
  // Behind a failed download there is nothing to play - and the date must stay where it is: started on the newest
  // day, Play would first go back to the beginning, and "Try again" would then bring the list of that day.
  if (playing || !meta || failureShown) return;
  if (state.day >= maxDay) {
    const tables = playTables();
    if (tables && !tables.length) return;       // no result ever reaches this view: there is nothing to play
    // Already at the end: start over from just before the first results of this list.
    const table = mainTable();
    state.day = clampDay((table && table.n ? table.d[0] : TIMELINE_START) - 1);
  }
  playing = true;
  longList = '';          // a list shown in full is cut short again: it would be redrawn for every day
  playClock = performance.now();
  playCarry = 0;
  setPlayingUi();
  scheduleRender();
  requestAnimationFrame(playFrame);
}

function playFrame(now) {
  if (!playing) return;
  const elapsed = Math.min(0.25, Math.max(0, (now - playClock) / 1000));
  playClock = now;
  playCarry += elapsed * PLAY_DAYS_PER_SECOND * PLAY_SPEEDS[speedIndex];
  const whole = Math.floor(playCarry);
  if (whole >= 1) {
    playCarry -= whole;
    let next = state.day + whole;
    // Fast-forward through long stretches in which nothing on screen changes (never while a file is on its way).
    const tables = playTables();
    if (tables && !tables.length) {
      next = maxDay;              // nothing will ever change here: playback is over at once
    } else if (tables) {
      const nextChange = nextChangeAfter(tables, next, maxDay);
      if (nextChange - next > 120) next = nextChange - 30;
    }
    setDay(next, { stamp: now });
  }
  if (state.day >= maxDay) {
    stopPlaying();
    return;
  }
  requestAnimationFrame(playFrame);
}

// ───────────────────────── timeline model ─────────────────────────

let timelineInfo = null;      // { timeline, readout, lines, lastPlaceDrawn, topN } for the legend and the table twin
let timelineKey = '';

/** Nothing to chart: only the caption stays. */
function clearTimeline(caption) {
  timelineInfo = null;
  timeline.setModel(null);
  dom.timelineFigure.classList.add('is-empty');
  setText(dom.caption, caption);
  dom.timelineTable.replaceChildren();
}

function refreshTimeline(eventMeta, region, table, topN) {
  const lastPlace = `${nth(topN)} place`;
  if (!table || !table.n) {
    clearTimeline(`${region.name}: no results to chart`);
    return;
  }
  dom.timelineFigure.classList.remove('is-empty');
  const kind = state.type;
  const format = eventMeta.format;
  const tl = timelineOf(table, topN);         // (kept from one visit of a list to the next: not to be changed here)
  const xMin = Math.min(TIMELINE_START, maxDay - 1);
  const xMax = maxDay;

  let toUnits;
  let rising = false;
  let unitText = '';
  let lastPlaceCharted = topN > 1;  // the last place of a top 1 is its first: a second line would only repeat it
  let charted = () => true;         // which No. 1 results have a place on the scale of the chart
  if (format === 'multi') {
    // Old-style results (until 2008) count cubes solved, new-style ones points, and the WCA ranks every new-style
    // result above every old-style one. A list that holds both has no common measure: joined into one line, the
    // record would seem to fall on the day a new-style result with fewer cubes took it over. Such a list charts
    // only the new-style part of No. 1 (in points, by which those results are ranked) and no last place.
    const isOld = (value) => value >= 1000000000;
    const values = tl.best.concat(tl.cutoff);
    const allOld = values.every(isOld);
    const mixed = !allOld && values.some(isOld);
    toUnits = (value) => (allOld ? decodeMulti(value).solved : decodeMulti(value).points);
    rising = true;
    if (mixed) lastPlaceCharted = false;
    if (mixed) charted = (value) => !isOld(value);
    unitText = mixed ? ', in points (old- and new-style results are mixed here: only new-style No. 1 results are charted)'
      : allOld ? ', in cubes solved' : ', in points (cubes solved minus cubes missed)';
  } else if (format === 'number') {
    toUnits = kind === 'average' ? (value) => value / 100 : (value) => value;
    unitText = ', in moves';
  } else {
    toUnits = (value) => Math.log10(value / 100);      // seconds on a log scale
    unitText = ' (logarithmic scale)';
  }
  const y1 = tl.best.map((value) => (charted(value) ? toUnits(value) : null));
  // There is no Nth place until N people have a result, so that line only starts then.
  const y2 = tl.cutoff.map((value, i) => (lastPlaceCharted && tl.size[i] >= topN ? toUnits(value) : null));

  // Vertical range: everything visible between xMin and xMax (a value that is not charted takes no part in it).
  const from = Math.max(0, timelineIndexAt(tl, xMin));
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = from; i < tl.days.length; i++) {
    for (const value of [y1[i], y2[i]]) {
      if (value == null) continue;
      if (value < lo) lo = value;
      if (value > hi) hi = value;
    }
  }
  if (!(hi >= lo)) {                // nothing in sight is charted: any range will do
    lo = 0;
    hi = 0;
  }
  // The second line exists only in a list that fills up: most national lists never do, and their chart has one line.
  const lastPlaceDrawn = y2.slice(from).some((value) => value != null);
  let yTicks;
  let yMin;
  let yMax;
  if (format === 'time') {
    const pad = Math.max(0.03, (hi - lo) * 0.08);
    yMin = lo - pad;
    yMax = hi + pad;
    let seconds = timeTicks(yMin, yMax);
    if (seconds.length < 2) seconds = fallbackTimeTicks(yMin, yMax);      // a range too short for two round values
    yTicks = seconds.map((s) => ({ u: Math.log10(s), label: secondsLabel(s) }));
  } else {
    const pad = Math.max(0.6, (hi - lo) * 0.08);
    yMin = lo - pad;
    yMax = hi + pad;
    const whole = format === 'multi' || kind === 'single';
    yTicks = linearTicks(yMin, yMax, whole).map((t) => ({ u: t, label: String(t) }));
  }

  const readout = (index) => {
    const first = { label: 'No. 1', value: formatResult(tl.best[index], format, kind) };
    if (topN === 1) return [first];
    return [first, {
      label: tl.size[index] >= topN ? lastPlace : `Last place (${number(tl.size[index])} ranked)`,
      value: formatResult(tl.cutoff[index], format, kind),
    }];
  };

  // Caption, direct label and colour key name the second line only where there is one.
  timelineInfo = { timeline: tl, readout, lines: [y1, y2], lastPlaceDrawn, topN };
  setText(dom.caption, `${region.name}: No. 1${lastPlaceDrawn ? ` and ${lastPlace}` : ''} over time${unitText}`);
  timeline.setModel({
    xMin, xMax, days: tl.days, series: [{ y: y1 }, { y: y2 }], yMin, yMax, yTicks, rising,
    labels: ['No. 1', lastPlaceDrawn ? lastPlace : ''], readout,
  });
  renderTimelineTable();
}

function updateLegend() {
  const info = timelineInfo;
  if (!info) {
    setHtml(dom.legend, '');
    return;
  }
  const index = timelineIndexAt(info.timeline, state.day);
  let rows;
  if (index >= 0) {
    rows = info.readout(index);
  } else {
    rows = [{ label: 'No. 1', value: '–' }];
    if (info.topN > 1) rows.push({ label: info.lastPlaceDrawn ? `${nth(info.topN)} place` : 'Last place', value: '–' });
  }
  // The colour of a line stands in front of its figure only on a day on which that line is drawn (as in the
  // read-out of the chart): the last place of a list that is not full yet is a figure without a line.
  setHtml(dom.legend, rows.map((row, i) => '<span class="legend-item">'
    + `${index >= 0 && info.lines[i][index] != null ? `<span class="tl-key tl-key-${i + 1}"></span>` : ''}`
    + `${esc(row.label)} <strong>${esc(row.value)}</strong></span>`).join(''));
}

function renderTimelineTable() {
  const info = timelineInfo;
  if (!info) return;
  const tl = info.timeline;
  const firstYear = yearOf(tl.days[0]);
  const lastYear = yearOf(maxDay);
  const endOf = (year) => Math.min(startOfYear(year + 1) - 1, maxDay);
  // One row per year end, newest first. Years in a row at whose ends the values were the same form a run.
  const runs = [];
  for (let year = lastYear; year >= firstYear; year--) {
    const index = timelineIndexAt(tl, endOf(year));
    if (index < 0) continue;
    const run = runs[runs.length - 1];
    if (run && run.index === index) run.fromYear = year;
    else runs.push({ index, year, fromYear: year });
  }
  // A top 1 has one value per day: the columns about its last place would repeat the first, and are left out.
  const lastPlaceToo = info.topN > 1;
  let rows = '';
  const addRow = (run, day, label) => {
    const [first, last] = info.readout(run.index);
    rows += `<tr><th scope="row"><button type="button" class="link-button" data-day="${day}">${esc(label)}</button></th>`
      + `<td>${esc(first.value)}</td>${lastPlaceToo ? `<td>${esc(last.value)}</td><td>${number(tl.size[run.index])}</td>` : ''}</tr>`;
  };
  for (const run of runs) {
    // The first year of a run is the one in which the values became what they are (or the list began): it gets a
    // dated row of its own. Only the years after it saw no change; they share a row, which leads to their last day.
    const quiet = run.year - run.fromYear;
    if (quiet > 0) addRow(run, endOf(run.year), quiet === 1 ? formatMedium(endOf(run.year)) : `${run.fromYear + 1} – ${run.year}, no change`);
    addRow(run, endOf(run.fromYear), formatMedium(endOf(run.fromYear)));
  }
  const place = `${nth(info.topN)} place`;
  dom.timelineTable.innerHTML = '<p class="notice">The values at the end of each year, newest first.'
    + `${lastPlaceToo ? ` ${esc(place)} is the last place while fewer are ranked.` : ''}</p>`
    + '<table class="data-table mini-table"><thead><tr><th scope="col">Date</th><th scope="col">No. 1</th>'
    + (lastPlaceToo ? `<th scope="col">${esc(place)}</th><th scope="col">Places filled</th>` : '')
    + `</tr></thead><tbody>${rows}</tbody></table>`;
}

// ───────────────────────── building blocks of the tables ─────────────────────────

/**
 * Somebody's name as a link to their WCA profile. `person` is an entry of the list `persons` of a data file,
 * which has to be a list itself: [WCA id, name]. It is taken apart as one, so that a file whose entries are
 * something else stops the view with a message instead of filling it with names that are not there.
 */
const personLink = ([wcaId, fullName]) => personHtml(wcaId, fullName);

const shortName = (file, personIndex) => splitName(file.persons[personIndex][1])[0];

// What the cells of a competition say is the same on every day and in every list built from its file, and writing
// the days of a competition is slow work for a browser: it is done once per competition and kept with the file.
const compCells = new WeakMap();

/** The link, the dates and the name of a competition of `file`. (Kept and shared: not to be changed by the caller.) */
function compHtml(file, compIndex) {
  let cells = compCells.get(file);
  if (!cells) {
    cells = [];
    compCells.set(file, cells);
  }
  if (!cells[compIndex]) {
    const comp = file.comps[compIndex];
    cells[compIndex] = {
      link: compLinkHtml(comp[0], comp[1]),
      when: formatRange(comp[2], comp[3]),
      end: formatMedium(comp[3]),           // the day its results count from
      days: comp[3] - comp[2] + 1,
      name: comp[1],
    };
  }
  return cells[compIndex];
}

/** A button that switches to another region (plain text when that is not possible). */
function regionButton(key, label) {
  const info = regionInfo.get(key);
  if (!info || key === state.region) return esc(label);
  return `<button type="button" class="link-button" data-region="${esc(key)}" title="Show ${esc(info.name)}">${esc(label)}</button>`;
}

function countryOf(file, table, row) {
  const id = file.countries[table.k[row]];
  const info = meta.countries[id] || [id, '', ''];
  return { id, name: info[0], key: info[1], html: regionButton(info[1], info[0]) };
}

const tagClass = (marker) => (marker === 'WR' ? 'tag-wr' : marker === 'NR' ? 'tag-nr' : 'tag-cr');

/** The record flag of a result; `seen` collects the flags of a list for its key. */
function tagHtml(file, table, row, seen) {
  const marker = file.markers[table.m[row]] || '';
  if (!marker) return '';
  seen.add(marker);
  const name = RECORD_NAMES[marker] || 'continental record';
  return ` <span class="tag ${tagClass(marker)}" title="${esc(name[0].toUpperCase() + name.slice(1))} at the time">${esc(marker)}</span>`;
}

/** What the record flags of a list stand for: world first, then continents, then national. */
function tagKey(seen) {
  const order = Object.keys(RECORD_NAMES);
  const place = (marker) => (order.includes(marker) ? order.indexOf(marker) : order.length);
  return Array.from(seen)
    .sort((a, b) => place(a) - place(b) || a.localeCompare(b, 'en'))
    .map((marker) => `<span class="tag ${tagClass(marker)}">${esc(marker)}</span> ${esc(RECORD_NAMES[marker] || 'continental record')}`);
}

const KEY_DROPPED = '<span class="key-symbol">( )</span> best and worst solve, not counted in the average';
const keyMark = (text) => `<span class="key-mark" aria-hidden="true"></span>${esc(text)}`;

/**
 * The solves behind an average, one fixed-width box each so that they line up as columns.
 * `measure` collects what the list needs to know: the longest text and whether any solve is bracketed.
 */
function solvesHtml(table, row, format, measure) {
  if (!table.a) return '';
  return formatAttempts(table.a[row], format).map((attempt) => {
    if (attempt.text.length > measure.solve) measure.solve = attempt.text.length;
    if (!attempt.dropped) return `<span class="solve">${esc(attempt.text)}</span>`;
    measure.dropped = true;
    return `<span class="solve dropped">(${esc(attempt.text)}<span class="paren">)</span></span>`;
  }).join(' ');
}

/** A result value; `measure` remembers the longest one so that the column can be aligned on the right. */
function valueHtml(value, format, kind, measure) {
  const text = formatResult(value, format, kind);
  if (format !== 'multi' && text.length > measure.value) measure.value = text.length;
  return `<span class="value">${esc(text)}</span>`;
}

const newMeasure = () => ({ solve: 0, value: 0, dropped: false });

// How long the texts of a row are - its result and the longest of its solves - and whether one of its solves is
// bracketed. That is the same whenever the row is listed, so it is worked out once per row and kept with the table.
const rowWidths = new WeakMap();

/**
 * Note in `measure` what valueHtml and solvesHtml would note for a row, without writing the row out: a list
 * needs the widths of all its rows, also of those that are not on screen (see buildRanking).
 */
function noteWidths(table, row, format, kind, withSolves, measure) {
  let widths = rowWidths.get(table);
  if (!widths) {
    widths = { value: new Uint8Array(table.n), solve: new Uint8Array(table.n), dropped: new Uint8Array(table.n) };
    rowWidths.set(table, widths);
  }
  if (!widths.value[row]) {         // (no result is written with nothing: 0 means "not looked at yet")
    widths.value[row] = Math.min(255, formatResult(table.v[row], format, kind).length);
    if (table.a) {
      for (const attempt of formatAttempts(table.a[row], format)) {
        if (attempt.text.length > widths.solve[row]) widths.solve[row] = Math.min(255, attempt.text.length);
        if (attempt.dropped) widths.dropped[row] = 1;
      }
    }
  }
  if (format !== 'multi' && widths.value[row] > measure.value) measure.value = widths.value[row];
  if (withSolves) {
    if (widths.solve[row] > measure.solve) measure.solve = widths.solve[row];
    if (widths.dropped[row]) measure.dropped = true;
  }
}

function daysHtml(days) {
  const years = days >= 365 ? ` title="${(days / 365.25).toFixed(1)} years"` : '';
  return `<span${years}>${plural(days, 'day')}</span>`;
}

/** A bar as long as `fraction` of its cell. An SVG, so that no inline style is needed (see the Content-Security-Policy). */
function barHtml(fraction) {
  const width = Math.max(0.6, Math.min(100, Math.round(fraction * 1000) / 10));
  return '<svg class="bar-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
    + `<rect class="bar" width="${width}" height="10"/></svg>`;
}

/** Text of a row for the filter box, built only when somebody types. */
function lazyText(parts) {
  let text = null;
  return () => {
    if (text === null) text = fold(parts().join(' | '));
    return text;
  };
}

const headCell = (className, label) => `<th scope="col" class="${className}">${label}</th>`;

/** Every row carries a key that says whose row it is, so that the keyboard focus can find it again after a rewrite. */
const rowKey = (key) => ` data-key="${esc(key)}"`;

/**
 * What a list says while it is empty. The chosen day is not in it (the heading names it): this markup has to stay
 * the same from day to day, or its button would be replaced on every frame while history plays and could not be pressed.
 */
function firstResultsNote(eventMeta, region, firstDay, who) {
  const kind = kindWord(state.type);
  if (firstDay == null) {
    const whose = region.level === 'world' ? '' : region.level === 'continent' ? ` from ${esc(region.name)}` : ` representing ${esc(region.name)}`;
    return `<p class="empty-title">No ${esc(eventMeta.name)} ${kind}s for ${esc(region.name)}</p>`
      + `<p>The WCA results hold no official ${kind} in this event by anybody${whose}.</p>`;
  }
  return `<p class="empty-title">No official ${esc(eventMeta.name)} ${kind}s ${esc(who)}yet</p>`
    + `<p>The first one is from ${esc(formatMedium(firstDay))}.</p>`
    + `<p><button type="button" class="btn btn-primary" data-day="${firstDay}">Jump to ${esc(formatMedium(firstDay))}</button></p>`;
}

const regionWho = (region) => (region.level === 'world' ? '' : `for ${region.name} `);

// ───────────────────────── rank lookup ("Rank a result") ─────────────────────────

// The result that is ranked and how the page spells it, or the sentence for a text that cannot be read.
const lookup = { value: 0, shown: '', error: '' };
// "event/kind" -> { id, status: "loading" | "ready" | "error", data, error, members }: the files with everybody's
// results (see js/core/lookup.js). One is asked for when the first readable result is there, not before.
const everyoneFiles = new Map();
let lookupSpoken = '';            // the answer in plain words, for the status line
let showLine = false;             // "Show in the list" was pressed: go to the line of the result once its list is on screen

function clearLookup() {
  if (!dom.lookup) return;
  dom.lookup.value = '';
  lookup.value = 0;
  lookup.shown = '';
  lookup.error = '';
  state.result = '';
  dom.lookup.removeAttribute('aria-invalid');
  dom.lookup.setAttribute('aria-describedby', 'lookup-hint');
}

/**
 * Read the text of the field. `settle` (Enter, leaving the field): a text that cannot be read gets its sentence,
 * and with `tidy` a readable one is spelled the way the page spells results. Without `settle` a half-typed
 * text is left alone.
 */
function evaluateLookup(settle, tidy = settle) {
  const eventMeta = eventsById.get(state.event);
  const read = readResult(dom.lookup.value, eventMeta.format, state.type);
  if (!read) {
    clearLookup();
    return;
  }
  if (read.value) {
    lookup.value = read.value;
    lookup.shown = read.text;
    lookup.error = '';
    state.result = read.text;
    if (tidy) dom.lookup.value = read.text;
  } else if (settle) {
    lookup.value = 0;
    lookup.shown = '';
    lookup.error = read.error;
    state.result = '';
  } else {
    return;
  }
  if (lookup.error) dom.lookup.setAttribute('aria-invalid', 'true');
  else dom.lookup.removeAttribute('aria-invalid');
  // The sentence that says what is expected stands in the answer's place: it describes the field while it is shown.
  dom.lookup.setAttribute('aria-describedby', lookup.error ? 'lookup-hint lookup-out' : 'lookup-hint');
}

function wireLookup() {
  if (!dom.lookup) return;
  let timer = 0;
  let slowTimer = 0;
  const rest = () => {
    clearTimeout(timer);
    clearTimeout(slowTimer);
  };
  dom.lookup.addEventListener('input', () => {
    rest();
    if (!meta) return;
    if (!dom.lookup.value.trim()) {       // emptied (also by the cross of the field): nothing to rank, at once
      clearLookup();
      scheduleRender();
      return;
    }
    timer = setTimeout(() => {
      evaluateLookup(false);
      scheduleRender();
    }, TYPING_PAUSE_MS);
    // Still unreadable after a longer pause: say what is expected, but leave the text alone.
    slowTimer = setTimeout(() => {
      evaluateLookup(true, false);
      scheduleRender();
    }, UNREADABLE_PAUSE_MS);
  });
  const settle = () => {
    rest();
    if (!meta) return;
    evaluateLookup(true);
    scheduleRender();
  };
  dom.lookup.addEventListener('change', settle);
  dom.lookup.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      settle();
    } else if (event.key === 'Escape' && dom.lookup.value) {
      event.preventDefault();
      rest();
      clearLookup();
      scheduleRender();
    }
  });
}

/**
 * The state of the file with everybody's results for the event and kind on screen
 * (data/<event>/everyone.<kind>.json). The first call starts the download; the page is rendered again when it arrives.
 */
function everyoneFile() {
  const id = `${state.event}/${state.type}`;
  let entry = everyoneFiles.get(id);
  if (entry) {
    everyoneFiles.delete(id);       // most recently used last
    everyoneFiles.set(id, entry);
    return entry;
  }
  const path = `data/${encodeURIComponent(state.event)}/everyone.${encodeURIComponent(state.type)}.json`;
  entry = { id, status: 'loading', data: null, error: null, members: new Map() };
  everyoneFiles.set(id, entry);
  fetchJson(`${path}?v=${dataVersion(meta)}`)
    .then(prepareEveryone)
    .then((data) => {
      entry.status = 'ready';
      entry.data = data;
    }, (error) => {
      entry.status = 'error';
      entry.error = error;
    })
    .then(() => {
      for (const [otherId, other] of everyoneFiles) {       // the Map is in order of use, oldest first
        if (everyoneFiles.size <= MAX_EVERYONE_FILES) break;
        if (other !== entry && other.status !== 'loading') everyoneFiles.delete(otherId);
      }
      scheduleRender();
    });
  return entry;
}

/** The part of such a file that belongs to a region (see membersOf in js/core/lookup.js), worked out once and kept with the file. */
function membersFor(entry, regionKey) {
  let members = entry.members.get(regionKey);
  if (!members) {
    members = membersOf(entry.data, meta, regionKey);
    entry.members.set(regionKey, members);
  }
  return members;
}

/** Where a value stands in a region at the end of a day: { better, equal, total }, counted among everybody with a result there by then. */
const standing = (entry, regionKey, day, value) => placeOf(entry.data, membersFor(entry, regionKey), day, value);

const milestoneMemo = { key: '', list: [] };
/**
 * Until when a value would have been number one, in the top 10, the top 100 and the top 1,000 of a region:
 * [{ n, day }] - day: the first day on which it no longer was, null while it still is, -1 when it never was.
 * `firstDay` is the day of the first result of the region: the days before it do not count.
 */
function milestones(entry, regionKey, value, firstDay) {
  const key = `${entry.id}|${regionKey}|${value}|${firstDay}`;
  if (milestoneMemo.key !== key) {
    // One day per person who ever was better, in order: the result leaves the top K on the day at position K - 1.
    const crossing = crossingDays(entry.data, membersFor(entry, regionKey), value);
    milestoneMemo.key = key;
    milestoneMemo.list = [1, 10, 100, 1000].map((n) => {
      const day = crossing.length >= n ? crossing[n - 1] : null;
      return { n, day: day !== null && day <= firstDay ? -1 : day };
    });
  }
  return milestoneMemo.list;
}

const CONTINENT_ADJECTIVES = {
  africa: 'African', asia: 'Asian', europe: 'European', 'north-america': 'North American', oceania: 'Oceanian', 'south-america': 'South American',
};
// Country names that take an article after "in": "in the United States", "in the Netherlands".
const WITH_ARTICLE = /^(United |Republic of |Democratic )|Republic$|Islands$|^(Bahamas|Maldives|Netherlands|Philippines|Seychelles|Comoros|Gambia)$/;
const inRegion = (region) => (region.level === 'world' ? 'in the world'
  : `in ${region.level === 'country' && WITH_ARTICLE.test(region.name) ? 'the ' : ''}${region.name}`);
const recordOf = (region) => (region.level === 'world' ? 'the world record'
  : region.level === 'continent' ? `the ${CONTINENT_ADJECTIVES[region.key] || region.name} record` : 'the national record');

/** By how much a value beats the record it would have taken ("0.31", "2 moves", "3 points"); '' where there is no simple measure. */
function recordMargin(value, best, format, kind) {
  if (format === 'time') return formatResult(best - value, 'time', kind);
  if (format === 'number') return kind === 'average' ? `${((best - value) / 100).toFixed(2)} moves` : plural(best - value, 'move');
  const oldStyle = value >= 1000000000;
  if (oldStyle !== (best >= 1000000000)) return '';
  const typed = decodeMulti(value);
  const record = decodeMulti(best);
  if (oldStyle) return typed.solved !== record.solved ? plural(typed.solved - record.solved, 'cube') : '';
  if (typed.points !== record.points) return plural(typed.points - record.points, 'point');
  if (typed.seconds !== null && record.seconds !== null && typed.seconds !== record.seconds) return formatSeconds(record.seconds - typed.seconds);
  return '';
}

/** The parts of one sentence. A line breaks between two parts; inside a part only when it is wider than the line. */
const sentenceOf = (items, separator) => items
  .map((item, i) => `<span class="lookup-item">${i ? item : item[0].toUpperCase() + item.slice(1)}${i < items.length - 1 ? separator : '.'}</span>`)
  .join(' ');

/** A place in a few words, for the regions around the chosen one. */
function shortStanding(place, now) {
  if (!place.total) return `nobody ${now ? 'has' : 'had'} a result yet`;
  if (place.better >= place.total) return place.total === 1 ? 'behind the only person with a result' : `behind all ${number(place.total)}`;
  return `${nth(place.better + 1)} of ${number(place.total)}${place.equal ? ` (shared with ${number(place.equal)})` : ''}`;
}

/** Take the answer off the screen: there is nothing to rank, or the list it was about is gone. */
function hideLookup() {
  lookupSpoken = '';
  if (!dom.lookupOut) return;
  setHtml(dom.lookupOut, '');
  dom.lookupOut.hidden = true;
}

/**
 * The answer to "Rank a result", written into its place under the heading: the place in the chosen region, the
 * regions around it, and until when the result would have held its ground.
 * Returns what the list needs for the line of the result, { inList, caption, place, before }, or null when there
 * is nothing to mark.
 */
function renderLookup(ctx) {
  const { eventMeta, region, table, topN } = ctx;
  if (!dom.lookup || !ranksResults(eventMeta, state.type)) {
    hideLookup();
    return null;
  }
  const show = (html, spoken) => {
    lookupSpoken = spoken;
    // A button of the answer that has the focus must not lose it when the text around it changes (a date that
    // was pressed, history playing): the focus goes back to the button with the same meaning, or to the field.
    const held = dom.lookupOut.contains(document.activeElement) ? document.activeElement : null;
    const same = held && (held.hasAttribute('data-lookup-show') ? '[data-lookup-show]'
      : held.hasAttribute('data-day') ? `[data-day="${held.getAttribute('data-day')}"]` : '');
    setHtml(dom.lookupOut, html);
    if (held && !held.isConnected) ((same && dom.lookupOut.querySelector(same)) || dom.lookup).focus({ preventScroll: true });
    dom.lookupOut.hidden = false;
    dom.lookupOut.setAttribute('aria-busy', String(spoken === ''));
  };
  if (lookup.error) {
    show(`<p class="lookup-answer">${esc(lookup.error)}</p>`, lookup.error);
    return null;
  }
  if (!lookup.value) {
    hideLookup();
    return null;
  }
  const shown = `<strong>${esc(lookup.shown)}</strong>`;
  const entry = everyoneFile();
  if (entry.status === 'loading') {
    show(`<p class="lookup-more">Loading the data to rank ${shown}…</p>`, '');
    return null;
  }
  if (entry.status === 'error') {
    const reason = String(entry.error?.message || 'network error').replace(/\?v=[^\s)]*/, '');
    const text = `The data to rank ${lookup.shown} could not be loaded (${reason}).`;
    show(`<p class="lookup-more">${esc(text).replace(esc(lookup.shown), shown)} `
      + '<button type="button" class="link-button lookup-action" data-lookup-retry>Try again</button></p>', text);
    return null;
  }

  const { format } = eventMeta;
  const kind = state.type;
  const value = lookup.value;
  const now = state.day === maxDay;
  const ranks = now ? 'would rank' : 'would have ranked';
  const where = esc(inRegion(region));
  const here = standing(entry, region.key, state.day, value);
  const place = here.better + 1;
  const last = here.total > 0 && here.better >= here.total;

  // The sentence about the chosen region, and the words of the line in the list.
  let sentence;
  let caption = '';
  if (!here.total) {
    sentence = `Nobody ${where} ${now ? 'has' : 'had'} a result yet: there ${now ? 'is' : 'was'} nothing to rank ${shown} against.`;
  } else if (last) {
    sentence = `${shown} ${ranks} <strong>last</strong> ${where}, `
      + `behind ${here.total === 1 ? 'the only person with a result' : `all ${people(here.total)}`}.`;
    caption = `${ranks} last`;
  } else {
    sentence = `${shown} ${ranks} <strong>${nth(place)}</strong> of ${number(here.total)} ${where}`;
    if (here.equal) sentence += ` (shared with ${people(here.equal)})`;
    if (place === 1) {
      const record = recordOf(region);
      const best = table && ctx.ranking.length ? table.v[ctx.ranking[0].row] : 0;
      const margin = here.equal || !best ? '' : recordMargin(value, best, format, kind);
      sentence += here.equal ? `: level with ${record}` : `: ${record}${margin ? ` by ${esc(margin)}` : ''}`;
      caption = here.equal ? `${now ? 'would equal' : 'would have equalled'} ${record}` : `${now ? 'would be' : 'would have been'} ${record}`;
    } else {
      caption = here.equal ? `${now ? 'would share' : 'would have shared'} ${nth(place)} place` : `${ranks} ${nth(place)}`;
    }
    sentence += '.';
  }
  const spoken = sentence.replace(/<[^>]+>/g, '');
  // The place on the day movement is measured against, for the line in the list (a place only ever gets worse).
  let before = null;
  if (ctx.compareDay != null && here.total) {
    const then = standing(entry, region.key, ctx.compareDay, value);
    before = then.total ? Math.min(place, then.better + 1) : 0;
  }
  // Inside the list on screen its line can be shown; behind it, the smallest list that holds it is offered.
  const inList = here.total > 0 && place <= topN;
  if (inList) {
    sentence += ' <button type="button" class="link-button lookup-action" data-lookup-show>Show in the list</button>';
  } else if (here.total > 0 && !fallback) {
    const size = sizeFor(place, meta);
    if (size > topN) {
      sentence += ` <button type="button" class="link-button lookup-action" data-lookup-show="${size}">Show in the top ${number(size)}</button>`;
    }
  }
  let html = `<p class="lookup-answer">${sentence}</p>`;

  // The regions around the chosen one: for a country its continent and the world, for a continent the world.
  if (region.level !== 'world') {
    const items = [];
    for (const key of (region.level === 'country' ? [region.continent, 'world'] : ['world'])) {
      const outer = regionInfo.get(key);
      if (outer) items.push(`${esc(inRegion(outer))} ${shortStanding(standing(entry, key, state.day, value), now)}`);
    }
    if (items.length) html += `<p class="lookup-more">${sentenceOf(items, ',')}</p>`;
  }

  // Until when: these dates do not depend on the chosen date. Left out where nobody ever had a result.
  if (table && table.n) {
    const list = milestones(entry, region.key, value, table.d[0]);
    const name = (n) => (n === 1 ? 'No. 1' : `top ${number(n)}`);
    const dateButton = (day) => `<button type="button" class="link-button" data-day="${day}">${esc(formatMedium(day))}</button>`;
    // Nothing is said twice: of several "never" only the widest, of several "still" only the narrowest.
    const never = list.filter((item) => item.day === -1).pop();
    const still = list.find((item) => item.day === null);
    const parts = [];
    if (never) parts.push(never.n === 1 ? 'never No. 1' : `never in the top ${number(never.n)}`);
    for (const item of list) {
      if (item.day !== null && item.day !== -1) parts.push(`${name(item.n)} until ${dateButton(item.day)}`);
    }
    if (still) parts.push(still.n === 1 ? 'still No. 1' : `still in the top ${number(still.n)}`);
    // The region is named once, with the first part.
    parts[0] = parts[0].includes(' until ') ? parts[0].replace(' until ', ` ${where} until `) : `${parts[0]} ${where}`;
    html += `<p class="lookup-more">${sentenceOf(parts, ';')}</p>`;
  }
  show(html, spoken);
  return { inList, caption, place, before };
}

/**
 * The typed result as a line of the Top N list: where it goes - after everybody with a better or the same
 * result, in front of the first person with a worse one - and its row. The row is no person: it has no place
 * number, and the numbering of the list around it is not touched.
 */
function markerRow(ctx, look) {
  const { region, table, ranking } = ctx;
  const showMove = Boolean(ctx.previousRanks);
  const showSolves = state.type === 'average' && Boolean(table && table.a);
  const showCountry = region.level !== 'country';
  let index = 0;
  while (index < ranking.length && table.v[ranking[index].row] <= lookup.value) index++;
  // Movement: where it would have stood on the earlier day - at the same place or ahead of it.
  let move = '';
  if (showMove && look.before) {
    const diff = look.place - look.before;
    const was = `Would have been #${number(look.before)}`;
    move = diff > 0
      ? `<span class="move move-down" title="${was}"><span aria-hidden="true">▼</span>&nbsp;${number(diff)}`
        + `<span class="visually-hidden"> ${diff === 1 ? 'place' : 'places'} down, from ${number(look.before)}</span></span>`
      : `<span class="move move-same" title="${was} as well"><span aria-hidden="true">–</span><span class="visually-hidden"> same place</span></span>`;
  }
  const rest = (showCountry ? 1 : 0) + 2 + (showSolves ? 1 : 0);
  return {
    index,
    // (As valueHtml does it: the results of Multi-Blind are not lined up by their length.)
    width: ctx.eventMeta.format === 'multi' ? 0 : lookup.shown.length,
    html: '<tr class="marker-row" id="lookup-row" tabindex="-1"><td class="col-rank"></td>'
      + (showMove ? `<td class="col-move">${move}</td>` : '')
      + `<td class="col-name"><span class="visually-hidden">The result entered: </span>${esc(look.caption)}</td>`
      + `<td class="col-result"><span class="value">${esc(lookup.shown)}</span></td>`
      + `<td class="c-wide" colspan="${rest}"></td></tr>`,
  };
}

/** "Show in the list": to the line of the typed result - with all of the list first, if the line lies in the part that is cut off. */
function goToLine() {
  showLine = false;
  if (state.view !== 'ranking') return;
  let line = document.getElementById('lookup-row');
  if (!line && memo.result?.limit && longList !== memo.result.listKey) {
    longList = memo.result.listKey;
    render();
    line = document.getElementById('lookup-row');
  }
  if (!line) return;
  line.scrollIntoView({ block: 'center' });
  line.focus({ preventScroll: true });
}

// ───────────────────────── view: the ranking ─────────────────────────

function moveCell(entry, person, previousRanks, topN) {
  const before = previousRanks.get(person);
  if (before === undefined) {
    return `<span class="move move-new" title="Not in the top ${number(topN)} back then">new</span>`;
  }
  const diff = before - entry.rank;
  const was = number(before);
  const spoken = (text) => `<span class="visually-hidden"> ${text}</span>`;
  if (diff > 0) {
    return `<span class="move move-up" title="Was #${was}"><span aria-hidden="true">▲</span>&nbsp;${diff}`
      + `${spoken(`${diff === 1 ? 'place' : 'places'} up, from ${was}`)}</span>`;
  }
  if (diff < 0) {
    return `<span class="move move-down" title="Was #${was}"><span aria-hidden="true">▼</span>&nbsp;${-diff}`
      + `${spoken(`${diff === -1 ? 'place' : 'places'} down, from ${was}`)}</span>`;
  }
  return `<span class="move move-same" title="Was #${was} as well"><span aria-hidden="true">–</span>${spoken('same place')}</span>`;
}

function buildRanking(ctx) {
  const { eventMeta, region, file, table, ranking, previousRanks, compare, topN } = ctx;
  const kind = state.type;
  const { format } = eventMeta;
  const showMove = Boolean(previousRanks);
  const showSolves = kind === 'average' && Boolean(table && table.a);
  const showCountry = region.level !== 'country';
  const measure = newMeasure();
  const tags = new Set();
  let ties = false;

  const head = '<tr>'
    + headCell('col-rank', '#')
    + (showMove ? headCell('col-move', 'Move') : '')
    + headCell('col-name', 'Name')
    + headCell('col-result', kind === 'average' ? 'Average' : 'Single')
    + (showCountry ? headCell('col-country c-wide', 'Representing') : '')
    + headCell('col-comp c-wide', 'Competition')
    + headCell('col-date c-wide', 'Date')
    + (showSolves ? headCell('col-solves c-wide', 'Solves') : '')
    + '</tr>';

  const rows = ranking.map((entry) => {
    const row = entry.row;
    const personIndex = table.p[row];
    const person = file.persons[personIndex];
    // What the list says as a whole - its record flags, its shared places, how wide its results and solves are -
    // comes from every entry, shown or not: the key and the columns must not change when a long list is opened.
    if (entry.tied) ties = true;
    const marker = file.markers[table.m[row]] || '';
    if (marker) tags.add(marker);
    noteWidths(table, row, format, kind, showSolves, measure);
    let country = null;
    const countryInfo = () => (country ??= countryOf(file, table, row));
    let html = null;
    // Only the rows that are shown are written out: a long list shows its first hundred, and while history plays
    // the list is rebuilt whenever a result changes it.
    const build = () => {
      const comp = compHtml(file, table.c[row]);
      const solves = showSolves ? solvesHtml(table, row, format, measure) : '';
      return `<tr${rowKey(person[0])}${entry.rank <= 3 ? ' class="is-podium"' : ''}>`
        + `<td class="col-rank">${entry.tied ? '<span class="tie" aria-hidden="true">=</span><span class="visually-hidden">shared place </span>' : ''}`
        + `<span class="rank">${number(entry.rank)}</span></td>`
        + (showMove ? `<td class="col-move">${moveCell(entry, personIndex, previousRanks, topN)}</td>` : '')
        // The .sub lines stand in for the hidden columns on narrow screens. The country is plain text there: as a button
        // it would sit a pixel under the name, which is a link that does something else (the wide column keeps the button).
        + `<td class="col-name">${personLink(person)}`
        + `<div class="sub">${showCountry ? `${esc(countryInfo().name)} · ` : ''}${comp.link} · <span class="nowrap">${esc(comp.when)}</span></div>`
        + (showSolves ? `<div class="sub solves">${solves}</div>` : '') + '</td>'
        + `<td class="col-result">${valueHtml(table.v[row], format, kind, measure)}${tagHtml(file, table, row, tags)}</td>`
        + (showCountry ? `<td class="col-country c-wide">${countryInfo().html}</td>` : '')
        + `<td class="col-comp c-wide">${comp.link}</td>`
        + `<td class="col-date c-wide"${comp.days > 1 ? ` title="Held ${esc(comp.when)}"` : ''}>${esc(comp.end)}</td>`
        + (showSolves ? `<td class="col-solves c-wide solves">${solves}</td>` : '')
        + '</tr>';
    };
    return {
      html: () => (html ??= build()),
      text: lazyText(() => [person[1], person[0], countryInfo().name, countryInfo().id, countryInfo().key,
        file.comps[table.c[row]][1], marker]),
    };
  });

  // These rows are kept for as long as the list does not change, which can be many days. What depends on the
  // chosen day itself is therefore a function: applyView asks it again on every render.
  const notes = [];
  if (compare && ranking.length) {
    // Short enough for one line on a phone on every date: the table below must not move while history plays.
    notes.push(() => `Movement since ${formatMedium(compare.back(state.day))} (${compare.label}).`);
  }
  if (eventMeta.retired && ranking.length) {
    notes.push(() => (state.day > eventMeta.lastResultDay
      ? `${eventMeta.name} is no longer an official event; this ranking has been frozen since ${formatMedium(eventMeta.lastResultDay)}.`
      : ''));
  }
  const key = tagKey(tags);
  if (ties) key.push('<span class="key-symbol">=</span> shared place');
  // Said below the table, not above it: this comes and goes from day to day, and the table must not jump while history plays.
  // A list with more rows than places shares its last place; one with fewer holds everybody there is.
  if (ranking.length > topN) key.push(sharedLastPlace(ranking.length, topN));
  else if (ranking.length && ranking.length < topN) key.push(shortList(ranking.length));
  if (measure.dropped) key.push(KEY_DROPPED);
  if (showMove) {
    key.push('<span class="move-up" aria-hidden="true">▲</span> <span class="move-down" aria-hidden="true">▼</span> places gained or lost');
    key.push(`<span class="move move-new">new</span> not in the top ${number(topN)} back then`);
  }
  return {
    title: `${region.level === 'world' ? 'World' : region.name} top ${number(topN)}`,
    head,
    rows,
    notes,
    key,
    measure,
    noun: 'people',
    competitions: true,
    // A long list shows its first rows until all of them are asked for (see longList); the standard top 100 never does.
    limit: rowLimit(topN, rows.length),
    listKey: listKeyOf('ranking', topN),
    // Where a full list of the standard size ends, the longer lists are offered (see applyView).
    longer: ranking.length >= topN ? ctx.longer : [],
    empty: firstResultsNote(eventMeta, region, table && table.n ? table.d[0] : null, regionWho(region)),
    status: () => {
      if (!ranking.length) return 'no results yet.';
      const leader = file.persons[table.p[ranking[0].row]][1];
      return `${people(ranking.length)} listed. Number 1: ${leader}, ${formatResult(table.v[ranking[0].row], format, kind)}.`;
    },
  };
}

// ───────────────────────── view: record history ─────────────────────────

function buildRecords(ctx) {
  const { eventMeta, region, file, table } = ctx;
  const kind = state.type;
  const { format } = eventMeta;
  const showSolves = kind === 'average' && Boolean(table && table.a);
  const showCountry = region.level !== 'country';
  const steps = recordProgression(table, state.day);
  const measure = newMeasure();
  const tags = new Set();

  const head = '<tr>'
    + headCell('col-date', 'Date')
    + headCell('col-result', kind === 'average' ? 'Average' : 'Single')
    + headCell('col-name', 'Name')
    + headCell('col-gain c-wide', 'Improved by')
    + headCell('col-days c-wide', 'Stood for')
    + (showCountry ? headCell('col-country c-wide', 'Representing') : '')
    + headCell('col-comp c-wide', 'Competition')
    + (showSolves ? headCell('col-solves c-wide', 'Solves') : '')
    + '</tr>';

  const rows = [];
  const holders = new Set();
  let beatenOn = null;          // the day the record of the step at hand fell (null: it still stands)
  for (let i = steps.length - 1; i >= 0; i--) {     // newest first
    const step = steps[i];
    const stood = (beatenOn ?? state.day) - step.day;
    const standing = beatenOn === null;
    let gain = '<span class="muted">first result</span>';
    if (step.tie) gain = '<span class="muted">equalled</span>';
    else if (i > 0) gain = esc(describeChange(step.value, steps[i - 1].value, format, kind)?.text || 'better');
    for (const row of step.rows) {
      const personIndex = table.p[row];
      holders.add(personIndex);
      const comp = compHtml(file, table.c[row]);
      const country = countryOf(file, table, row);
      const solves = showSolves ? solvesHtml(table, row, format, measure) : '';
      const stoodHtml = `${daysHtml(stood)}${standing ? ' <span class="still">and counting</span>' : ''}`;
      const person = file.persons[personIndex];
      // Somebody can hold the record several times: the day of the record tells their rows apart.
      const html = `<tr${rowKey(`${step.day}|${person[0]}`)}${standing ? ' class="is-current"' : ''}>`
        + `<td class="col-date nowrap">${esc(formatMedium(step.day))}</td>`
        + `<td class="col-result">${valueHtml(step.value, format, kind, measure)}${tagHtml(file, table, row, tags)}</td>`
        + `<td class="col-name">${personLink(person)}`
        + `<div class="sub">${showCountry ? `${esc(country.name)} · ` : ''}${comp.link}</div>`
        + `<div class="sub">${gain} · stood ${plural(stood, 'day')}${standing ? ' so far' : ''}</div>`
        + (showSolves ? `<div class="sub solves">${solves}</div>` : '') + '</td>'
        + `<td class="col-gain c-wide">${gain}</td>`
        + `<td class="col-days c-wide">${stoodHtml}</td>`
        + (showCountry ? `<td class="col-country c-wide">${country.html}</td>` : '')
        + `<td class="col-comp c-wide">${comp.link}</td>`
        + (showSolves ? `<td class="col-solves c-wide solves">${solves}</td>` : '')
        + '</tr>';
      rows.push({ html, text: lazyText(() => [person[1], person[0], country.name, country.id, country.key, comp.name]) });
    }
    if (!step.tie) beatenOn = step.day;
  }

  const notes = [];
  if (rows.length) {
    const beaten = steps.filter((step) => !step.tie).length;
    notes.push(`The record was set ${beaten === 1 ? 'once' : `${number(beaten)} times`} by ${people(holders.size)}`
      + `${rows.length > beaten ? `, counting records that were equalled or shared: ${number(rows.length)} entries` : ''}.`);
  }
  const key = [keyMark('the record on the chosen date'), ...tagKey(tags)];
  if (measure.dropped) key.push(KEY_DROPPED);
  const what = region.level === 'world' ? 'World record' : region.level === 'continent' ? `${region.name}: continental record` : `${region.name}: national record`;
  return {
    title: `${what} history`,
    head,
    rows,
    notes,
    key,
    measure,
    noun: 'records',
    competitions: true,
    empty: firstResultsNote(eventMeta, region, table && table.n ? table.d[0] : null, regionWho(region)),
    status: () => (steps.length
      ? `${plural(rows.length, 'record')} listed. The record is ${formatResult(steps[steps.length - 1].value, format, kind)}.`
      : 'no results yet.'),
  };
}

// ───────────────────────── the two "days ..." views ─────────────────────────

/** A date, or words that stand in its place, kept in one piece: a line that is too long breaks at the dash, not inside them. */
const whole = (html) => `<span class="nowrap">${html}</span>`;

/** A bar with the figure it draws as text for those who do not see it (the drawing itself says nothing to a screen reader). */
function shareCell(fraction) {
  return `<td class="col-bar c-wide">${barHtml(fraction)}<span class="visually-hidden">${percent(fraction)}</span></td>`;
}

/**
 * Who has the most days, for the status line (see mostDays in js/core/text.js: nothing while that is 0 days, no single
 * name when several people share them). `board` is ordered by days, most first, and not empty.
 */
function mostDaysText(board, nameOf) {
  return mostDays(board[0].days, sharingTheLead(board), nameOf(board[0]));
}

// ───────────────────────── view: days at number one ─────────────────────────

function buildLeaders(ctx) {
  const { eventMeta, region, file, table } = ctx;
  const kind = state.type;
  const { format } = eventMeta;
  const showCountry = region.level !== 'country';
  const board = table ? daysAtNumberOne(table, state.day) : [];
  const most = board.length ? Math.max(1, board[0].days) : 1;
  const measure = newMeasure();

  const head = '<tr>'
    + headCell('col-rank', '#')
    + headCell('col-name', 'Name')
    + headCell('col-days col-num', 'Days at No. 1')
    + headCell('col-bar c-wide', '<span class="visually-hidden">Share of the longest</span>')
    + headCell('col-count col-num c-wide', 'Stretches')
    + headCell('col-date c-wide', 'First')
    + headCell('col-date c-wide', 'Last')
    + headCell('col-result c-wide', 'Best as No. 1')
    + (showCountry ? headCell('col-country c-wide', 'Representing') : '')
    + '</tr>';

  let rank = 0;
  const rows = board.map((entry, index) => {
    if (index === 0 || entry.days !== board[index - 1].days) rank = index + 1;
    const row = entry.row;
    const country = countryOf(file, table, row);
    const best = formatResult(table.v[row], format, kind);
    const first = esc(formatMedium(entry.first));
    const last = entry.current ? null : esc(formatMedium(entry.last));
    const person = file.persons[entry.person];
    const html = `<tr${rowKey(person[0])}${entry.current ? ' class="is-current"' : ''}>`
      + `<td class="col-rank"><span class="rank">${number(rank)}</span></td>`
      + `<td class="col-name">${personLink(person)}`
      + `<div class="sub">${showCountry ? `${esc(country.name)} · ` : ''}best ${esc(best)}</div>`
      + `<div class="sub">${plural(entry.reigns, 'stretch', 'stretches')} · ${whole(first)} – ${whole(last ?? 'still No. 1')}</div></td>`
      + `<td class="col-days col-num"><span class="value">${number(entry.days)}</span></td>`
      + shareCell(entry.days / most)
      + `<td class="col-count col-num c-wide">${entry.reigns}</td>`
      + `<td class="col-date c-wide nowrap">${first}</td>`
      + `<td class="col-date c-wide nowrap">${last ?? '<strong>still No. 1</strong>'}</td>`
      + `<td class="col-result c-wide">${valueHtml(table.v[row], format, kind, measure)}</td>`
      + (showCountry ? `<td class="col-country c-wide">${country.html}</td>` : '')
      + '</tr>';
    return { html, text: lazyText(() => [person[1], person[0], country.name, country.id, country.key]) };
  });

  const notes = [];
  if (rows.length) {
    // The chosen day is not named here (the heading does that): a note whose length changed from day to day
    // would now and then need another line, and the table under it would hop while history plays.
    notes.push('Counted from the day a record counts until the day a better one does, up to the chosen date. '
      + 'People who share a record are all number one.');
    if (eventMeta.retired && state.day > eventMeta.lastResultDay) {
      notes.push(`${eventMeta.name} is no longer an official event: the last record stands for good, and its days keep counting.`);
    }
  }
  return {
    title: `${region.level === 'world' ? 'World' : region.name}: days at No. 1`,
    head,
    rows,
    notes,
    key: board.some((entry) => entry.current) ? [keyMark('number one on the chosen date')] : [],
    measure,
    noun: 'people',
    competitions: false,
    empty: firstResultsNote(eventMeta, region, table && table.n ? table.d[0] : null, regionWho(region)),
    status: () => (board.length
      ? `${peopleHave(board.length)} been number one.${mostDaysText(board, (entry) => file.persons[entry.person][1])}`
      : 'no results yet.'),
  };
}

// ───────────────────────── view: days in the top N ─────────────────────────

const TENURE_ROWS = 100;      // so many rows of this list are shown at first; hundreds of people have been in a busy top 100
const QUIET_YEARS = 10;       // a spell without one new result that is worth a remark (1982 to 2003, above all)

function buildTenure(ctx) {
  const { eventMeta, region, file, table, topN } = ctx;
  const top = `top ${number(topN)}`;
  const showCountry = region.level !== 'country';
  // Everybody who has been in the list by the chosen day - or, with the switch of this view, only those who are in
  // it on that day. Either way the order is by days, and the places are counted within the list that is shown.
  const only = state.only;
  const everybody = table ? daysInTopN(table, state.day, topN) : [];
  const board = only ? everybody.filter((entry) => entry.current) : everybody;
  const most = board.length ? Math.max(1, board[0].days) : 1;
  const still = `still in the ${top}`;

  const head = '<tr>'
    + headCell('col-rank', '#')
    + headCell('col-name', 'Name')
    + headCell('col-days col-num', `<span class="h-wide">Days in the ${top}</span><span class="h-narrow">Days</span>`)
    + headCell('col-bar c-wide', '<span class="visually-hidden">Share of the longest</span>')
    + headCell('col-count col-num c-wide', 'Stretches')
    + headCell('col-date c-wide', 'First')
    + headCell('col-date c-wide', 'Last')
    + headCell('col-count col-num c-wide', 'Best place')
    + (showCountry ? headCell('col-country c-wide', 'Representing') : '')
    + '</tr>';

  let rank = 0;
  const rows = board.map((entry, index) => {
    if (index === 0 || entry.days !== board[index - 1].days) rank = index + 1;
    const place = rank;
    const person = file.persons[entry.person];
    let country = null;
    const countryInfo = () => (country ??= countryOf(file, table, entry.row));
    let html = null;
    // Only the rows that are shown are written out: this list is rebuilt for every day while history plays.
    const build = () => {
      const first = esc(formatMedium(entry.first));
      const last = entry.current ? null : esc(formatMedium(entry.last));
      return `<tr${rowKey(person[0])}${entry.current ? ' class="is-current"' : ''}>`
        + `<td class="col-rank"><span class="rank">${number(place)}</span></td>`
        + `<td class="col-name">${personLink(person)}`
        // On narrow screens: the country as plain text (see buildRanking), the dates and "still ..." each in one piece.
        + `<div class="sub">${showCountry ? `${esc(countryInfo().name)} · ` : ''}best place #${number(entry.bestRank)}</div>`
        + `<div class="sub">${plural(entry.stays, 'stretch', 'stretches')} · ${whole(first)} – ${whole(last ?? still)}</div></td>`
        + `<td class="col-days col-num"><span class="value">${number(entry.days)}</span></td>`
        + shareCell(entry.days / most)
        + `<td class="col-count col-num c-wide">${entry.stays}</td>`
        + `<td class="col-date c-wide nowrap">${first}</td>`
        + `<td class="col-date c-wide nowrap">${last ?? `<strong>${still}</strong>`}</td>`
        + `<td class="col-count col-num c-wide">#${number(entry.bestRank)}</td>`
        + (showCountry ? `<td class="col-country c-wide">${countryInfo().html}</td>` : '')
        + '</tr>';
    };
    return {
      html: () => (html ??= build()),
      text: lazyText(() => [person[1], person[0], countryInfo().name, countryInfo().id, countryInfo().key]),
    };
  });

  const notes = [];
  if (rows.length) {
    if (everybody.length <= topN) {
      // By this day the list has not held more people than it has places, so nobody can have dropped out of it.
      // (Decided by the chosen day, not by the whole table: a list that is short early on can be long later.)
      // A list that is not full holds everybody who has a result. One that is exactly full may not: somebody slower
      // than all of them would not be in the data, so that sentence speaks of the list only.
      notes.push(`${everybody.length < topN ? `Fewer than ${number(topN)} people have a result here` : `Exactly ${peopleHave(topN)} been in this list`}, `
        + `so nobody has dropped out: the days run from each person's first result.`);
    } else {
      // (The chosen day is not named: see the note of buildLeaders.)
      notes.push(`Days are counted from the day a result puts somebody into the ${top} until the day they drop out, `
        + `up to the chosen date. A tie for ${nth(topN)} place counts as in; coming back starts a new stretch.`);
    }
    if (only) {
      notes.push(`Only the people who are in the ${top} on this date are listed (${number(board.length)} of ${number(everybody.length)}), `
        + 'and the places are counted among them.');
    }
    // Spells without a single new result, in whole calendar years: one that is over (the longest), and one that
    // is still running on the chosen day. An event that is no longer held has a sentence of its own for the latter.
    // They name the top N: "this list" would be the one below, which is everybody who was ever in it.
    const quiet = longestGap(table, state.day);
    const quietYears = quiet ? wholeYears(quiet.from, quiet.to) : 0;
    if (quietYears >= QUIET_YEARS) {
      notes.push(`Nothing new reached the ${top} between ${formatMedium(quiet.from)} and ${formatMedium(quiet.to)}, `
        + `so everybody in it kept their place for those ${quietYears} years.`);
    }
    const retired = Boolean(eventMeta.retired) && state.day > eventMeta.lastResultDay;
    const latest = table.d[countThrough(table.d, state.day) - 1];
    const idleYears = wholeYears(latest, state.day);
    if (idleYears >= QUIET_YEARS && !retired) {
      notes.push(`Nothing new has reached the ${top} since ${formatMedium(latest)}, `
        + `so everybody in it has kept their place for ${idleYears} years.`);
    }
    if (retired) {
      notes.push(`${eventMeta.name} is no longer an official event: its last ${top} stands for good, and the days of those in it keep counting.`);
    }
  }
  const nameOf = (entry) => file.persons[entry.person][1];
  return {
    title: `${region.level === 'world' ? 'World' : region.name}: days in the ${top}`,
    head,
    rows,
    notes,
    key: board.some((entry) => entry.current) ? [keyMark(`in the ${top} on the chosen date`)] : [],
    measure: newMeasure(),
    columns: showCountry ? 9 : 8,
    noun: 'people',
    competitions: false,
    limit: TENURE_ROWS,
    listKey: listKeyOf('tenure', topN),
    empty: firstResultsNote(eventMeta, region, table && table.n ? table.d[0] : null, regionWho(region)),
    status: () => {
      if (!board.length) return 'no results yet.';
      return only
        ? `Only the people who are in the ${top} on this date are listed: ${number(board.length)} of ${number(everybody.length)}.${mostDaysText(board, nameOf)}`
        : `${peopleHave(board.length)} been in the ${top}.${mostDaysText(board, nameOf)}`;
    },
  };
}

// ───────────────────────── view: countries ─────────────────────────

const regionsOfCountryCache = new WeakMap();
function regionsOfCountry(file) {
  let list = regionsOfCountryCache.get(file);
  if (!list) {
    list = file.countries.map((id) => regionKeysOfCountry(meta, id));
    regionsOfCountryCache.set(file, list);
  }
  return list;
}

/**
 * The region whose countries the countries view lists: the continent of a selected country, else the selected region itself.
 * (What that list is called, in its panel and in the title of the page: countriesTitle in js/core/text.js.)
 */
function countriesScope(region) {
  const key = region.level === 'country' ? (regionInfo.has(region.continent) ? region.continent : 'world') : region.key;
  return regionInfo.get(key);
}

/**
 * The files the countries view needs: every record of the event plus the ranking the places are counted in,
 * which is as long as every other list of the page (`lists` is what listSources returned).
 */
function countriesSources(region, lists) {
  const scope = countriesScope(region);
  return {
    scope,
    recordsEntry: getFile(state.event, 'records'),
    scopeEntry: scope.key === region.key ? lists.mainEntry : getFile(state.event, lists.name(scope.key)),
  };
}

function buildCountries(ctx, sources) {
  const { eventMeta, region, topN } = ctx;
  const kind = state.type;
  const { format } = eventMeta;
  const top = `top ${number(topN)}`;
  const { scope } = sources;
  const recordsFile = sources.recordsEntry.data;
  const scopeFile = sources.scopeEntry.data;
  const recordsTable = recordsFile[kind];
  const scopeTable = scopeFile[kind];

  const standing = recordsAt(recordsTable, regionsOfCountry(recordsFile), state.day);
  const scopeRanking = rankingAt(scopeTable, scopeFile.persons.length, state.day, topN);
  const presence = new Map();       // country id -> { count, best }
  for (const item of countryBreakdown(scopeTable, scopeRanking)) presence.set(scopeFile.countries[item.country], item);

  const listName = scope.level === 'world' ? 'world' : scope.name;
  const measure = newMeasure();
  const sortButton = (key, label) => `<button type="button" class="sort-button" data-sort="${key}" aria-pressed="${state.sort === key}">${label}</button>`;
  const ariaSort = (key, direction) => (state.sort === key ? ` aria-sort="${direction}"` : '');
  const head = '<tr>'
    + headCell('col-rank', '#')
    + `<th scope="col" class="col-name"${ariaSort('name', 'ascending')}>${sortButton('name', 'Country')}</th>`
    + `<th scope="col" class="col-result"${ariaSort('record', 'ascending')}>${sortButton('record', 'Record')}</th>`
    + headCell('col-holder c-wide', 'Held by')
    + headCell('col-date c-wide', 'Since')
    // The long heading on wide screens, a short one where the table has to fit a phone.
    + `<th scope="col" class="col-count col-num"${ariaSort('count', 'descending')}>${sortButton('count',
      `<span class="h-wide">In the ${esc(listName)} ${top}</span><span class="h-narrow">In ${top}</span>`)}</th>`
    + headCell('col-bar c-wide', '<span class="visually-hidden">Share of the list</span>')
    + headCell('col-place col-num c-wide', 'Best place')
    + '</tr>';

  const makeItems = (level) => {
    const items = [];
    for (const [key, record] of standing) {
      const info = regionInfo.get(key);
      if (!info || info.level !== level) continue;
      if (level === 'country' && scope.level === 'continent' && info.continent !== scope.key) continue;
      let count = 0;
      let bestPlace = null;
      if (level === 'country') {
        const item = presence.get(info.countryId);
        if (item) {
          count = item.count;
          bestPlace = item.best.rank;
        }
      } else {
        for (const [id, item] of presence) {
          if ((meta.countries[id] || [])[2] !== key) continue;
          count += item.count;
          bestPlace = bestPlace === null ? item.best.rank : Math.min(bestPlace, item.best.rank);
        }
      }
      items.push({ key, info, record, count, bestPlace });
    }
    // The rows are numbered by what they are sorted by: the record, or the number of people in the list.
    // In alphabetical order the numbers still show the place by record.
    const byName = (a, b) => a.info.name.localeCompare(b.info.name, 'en');
    const byRecord = (a, b) => a.record.value - b.record.value || a.record.since - b.record.since || byName(a, b);
    const counting = state.sort === 'count';
    items.sort(counting ? (a, b) => b.count - a.count || byRecord(a, b) : byRecord);
    items.forEach((item, index) => {
      const before = items[index - 1];
      const shared = before && (counting ? before.count === item.count : before.record.value === item.record.value);
      item.place = shared ? before.place : index + 1;
    });
    if (state.sort === 'name') items.sort(byName);
    return items;
  };

  const rowOf = (item, group) => {
    const { key, info, record, count, bestPlace } = item;
    const names = record.rows.map((row) => recordsFile.persons[recordsTable.p[row]]);
    const holders = names.map((person) => personLink(person)).join(', ');
    // The row of the selected region is marked by a bar at its edge; in words for those who do not see the bar.
    const selected = key === state.region;
    const html = `<tr${rowKey(key)}${selected ? ' class="is-current"' : ''}>`
      + `<td class="col-rank"><span class="rank">${state.sort === 'count' && !count ? '' : item.place}</span></td>`
      + `<td class="col-name">${regionButton(key, info.name)}${selected ? '<span class="visually-hidden"> (selected region)</span>' : ''}`
      + `<div class="sub">${holders} · <span class="nowrap">${esc(formatMedium(record.since))}</span></div></td>`
      + `<td class="col-result">${valueHtml(record.value, format, kind, measure)}</td>`
      + `<td class="col-holder c-wide">${holders}</td>`
      + `<td class="col-date c-wide nowrap">${esc(formatMedium(record.since))}</td>`
      + `<td class="col-count col-num">${count ? number(count) : '<span class="muted">–</span>'}</td>`
      + `<td class="col-bar c-wide">${count ? barHtml(count / Math.max(1, scopeRanking.length)) : ''}</td>`
      + `<td class="col-place col-num c-wide">${bestPlace === null ? '<span class="muted">–</span>' : `#${number(bestPlace)}`}</td>`
      + '</tr>';
    return { html, group, text: lazyText(() => [info.name, key, info.countryId || '', ...names.flat()]) };
  };

  const countries = makeItems('country');
  const continents = scope.level === 'world' ? makeItems('continent') : [];
  const rows = [
    ...continents.map((item) => rowOf(item, 'Continents')),
    ...countries.map((item) => rowOf(item, continents.length ? 'Countries' : '')),
  ];

  const notes = [];
  if (rows.length) {
    // (Sorted by the people in the list, the numbering already says what that column counts: it is said once.)
    const numbering = state.sort === 'count'
      ? `Numbered by the people they have in the ${listName} ${top}.`
      : `Numbered by record; the ${top} column counts the people each one has in the ${listName} ${top}.`;
    // (The chosen day is not named: see the note of buildLeaders.)
    notes.push(`${plural(countries.length, 'country', 'countries')} had an official ${kindWord(kind)} by the chosen date. ${numbering}`);
    // An invitation that nobody can follow on paper: it is for the screen only (see applyView).
    notes.push({ screenOnly: `Pick a region to open its own ${top}.` });
  }
  // The empty state speaks about the list that is shown: a continent's own list begins on the day its first country has a record.
  const firstDay = recordsTable && recordsTable.n && scopeTable && scopeTable.n ? scopeTable.d[0] : null;
  return {
    title: countriesTitle(scope),
    head,
    rows,
    notes,
    key: [...continents, ...countries].some((item) => item.key === state.region) ? [keyMark(`${region.name}, the selected region`)] : [],
    measure,
    columns: 8,
    noun: 'regions',
    competitions: false,
    empty: firstResultsNote(eventMeta, scope, firstDay, regionWho(scope)),
    status: () => {
      if (!countries.length) return 'no results yet.';
      const best = countries.reduce((a, b) => (b.record.value < a.record.value ? b : a));
      return `${plural(countries.length, 'country', 'countries')} listed. Best national record: ${best.info.name}, `
        + `${formatResult(best.record.value, format, kind)}.`;
    },
  };
}

// ───────────────────────── key figures ─────────────────────────

function figure(label, value, note, change) {
  return '<div class="figure">'
    + `<dt>${esc(label)}</dt>`
    + `<dd class="figure-value">${esc(value)}</dd>`
    + (note ? `<dd class="figure-note">${note}</dd>` : '')
    + (change ? `<dd class="figure-change${change.better === true ? ' is-good' : change.better === false ? ' is-bad' : ''}">${esc(change.text)}</dd>` : '')
    + '</div>';
}

/** The key figures come and go together with their (visually hidden) heading. */
function showFigures(shown) {
  dom.figures.hidden = !shown;
  if (dom.figuresTitle) dom.figuresTitle.hidden = !shown;
}

function renderFigures(ctx) {
  const { eventMeta, region, file, table, ranking, previous, compare } = ctx;
  if (!ranking.length) {
    setHtml(dom.figures, '');
    showFigures(false);
    return;
  }
  const { format } = eventMeta;
  const kind = state.type;
  const topN = ctx.topN;
  const nameOf = (entry) => shortName(file, table.p[entry.row]);
  const valueOf = (entry) => table.v[entry.row];
  const change = (now, before) => {
    if (!compare || !before) return null;
    const described = describeChange(now, before, format, kind);
    if (!described) return null;
    return { text: described.text === 'unchanged' ? `the same as ${compare.label}` : `${described.text} than ${compare.label}`, better: described.better };
  };

  const leaders = ranking.filter((entry) => entry.rank === 1);
  const leaderText = leaders.length === 1 ? esc(nameOf(leaders[0]))
    : leaders.length === 2 ? `${esc(nameOf(leaders[0]))} &amp; ${esc(nameOf(leaders[1]))}`
      : `shared by ${leaders.length} people`;
  const full = ranking.length >= topN;
  const lastEntry = full ? ranking[topN - 1] : ranking[ranking.length - 1];
  // The mark for the top N is only compared when the list was full on both days: the last of a shorter list is no such mark.
  const previousLast = full && previous && previous.length >= topN ? previous[topN - 1] : null;
  let lastChange = change(valueOf(lastEntry), previousLast ? valueOf(previousLast) : 0);
  if (compare && previous && !previousLast) {
    // No such mark to compare with: say how long the list was instead, without calling it better or worse.
    lastChange = { text: `${previous.length ? people(previous.length) : 'nobody'} ranked ${compare.label}`, better: null };
  }

  const items = [
    figure('No. 1', formatResult(valueOf(ranking[0]), format, kind), leaderText,
      change(valueOf(ranking[0]), previous && previous.length ? valueOf(previous[0]) : 0)),
  ];
  // The last place of a top 1 is its first: that figure would only repeat the one before it.
  if (topN > 1) {
    items.push(figure(full ? `${nth(topN)} place` : 'Last place', formatResult(valueOf(lastEntry), format, kind),
      full ? `the mark for the top ${number(topN)}` : `${people(ranking.length)} ranked`, lastChange));
  }

  // The two figures at the end are about the top N of the day, and say so: under four of the five tabs the list
  // below them is another one. (Without an article, like the headings of the narrow tables: a label has one line.)
  const listed = `top ${number(topN)}`;

  // How long the record has stood: since the day its value was first reached.
  const steps = recordProgression(table, state.day);
  let since = steps.length - 1;
  while (since > 0 && steps[since].tie) since--;
  if (steps.length) {
    const days = state.day - steps[since].day;
    items.push(figure('Record has stood', plural(days, 'day'), `since ${esc(formatMedium(steps[since].day))}`));
  }

  if (region.level !== 'country') {
    const breakdown = countryBreakdown(table, ranking);
    const top = breakdown.slice(0, 3).map((item) => {
      const id = file.countries[item.country];
      const info = meta.countries[id] || [id, '', ''];
      return `<span class="nowrap">${esc(info[0])} ${number(item.count)}</span>`;
    }).join(' · ');       // not a comma: two country names hold one ("Hong Kong, China")
    items.push(figure(`Countries in ${listed}`, String(breakdown.length), top));
  }

  let oldest = ranking[0];
  for (const entry of ranking) if (entry.row < oldest.row) oldest = entry;
  items.push(figure(`Oldest result in ${listed}`, formatMonth(table.d[oldest.row]),
    `${esc(nameOf(oldest))}, ${esc(formatResult(valueOf(oldest), format, kind))}`));

  setHtml(dom.figures, items.join(''));
  showFigures(true);
}

// ───────────────────────── rendering ─────────────────────────

/** Buttons that can run out of road keep the focus when they do: they are marked as unavailable, not disabled. */
function setAvailable(button, available) {
  button.setAttribute('aria-disabled', String(!available));
}

function syncControls(eventMeta) {
  // The date field follows along, except while somebody is in the middle of typing a date into it.
  const iso = dayToISO(state.day);
  if (dom.date.value !== iso && !(dateTyped && document.activeElement === dom.date)) dom.date.value = iso;
  const eventRadio = dom.events.querySelector(`input[value="${CSS.escape(state.event)}"]`);
  if (eventRadio && !eventRadio.checked) eventRadio.checked = true;
  for (const radio of dom.typeRadios) {
    const available = Boolean(eventMeta[radio.value]);
    const word = radio.value === 'average' ? 'Average' : 'Single';
    radio.disabled = !available;
    radio.checked = radio.value === state.type;
    // An event without averages says so on the button itself; a tooltip would not reach touch and keyboard users.
    setText(radio.nextElementSibling, available ? word : `No ${word.toLowerCase()}`);
    radio.closest('.choice-item').title = available ? '' : `${eventMeta.name} has no official ${radio.value}s`;
  }
  syncRegionPicker(eventMeta);
  // The "Top" field holds the size that was asked for - except while somebody is typing into it.
  const top = number(state.top);
  if (document.activeElement !== dom.top && dom.top.value !== top) dom.top.value = top;
  setAvailable(dom.stepBack, state.day > minDay);
  setAvailable(dom.stepForward, state.day < maxDay);
  setAvailable(dom.latest, state.day < maxDay);
  for (const tab of dom.tabs) {
    const selected = tab.dataset.view === state.view;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected) dom.panel.setAttribute('aria-labelledby', tab.id);
  }
  // The controls that belong to one view each.
  dom.compareWrap.hidden = state.view !== 'ranking';
  dom.currentOnlyWrap.hidden = state.view !== 'tenure';
  dom.search.placeholder = FILTER_HINTS[state.view];
  // "Rank a result" is offered in every view, wherever the data can rank a result of this event and kind.
  if (dom.lookup) {
    dom.lookupWrap.hidden = !ranksResults(eventMeta, state.type);
    const hint = resultHint(eventMeta.format, state.type);
    if (dom.lookup.placeholder !== hint.placeholder) dom.lookup.placeholder = hint.placeholder;
    // Moves need digits only (and a decimal mark for a mean); a time or a Multi-Blind result needs ":" and "/".
    if (hint.inputmode) dom.lookup.setAttribute('inputmode', hint.inputmode);
    else dom.lookup.removeAttribute('inputmode');
  }
}

const memo = { rankKey: '', ranking: [], previousKey: '', previous: null, previousRanks: null, viewKey: '', result: null };
let failureShown = null;      // the cache entry whose failed download is on screen (alert and message); null when none is
let fallback = null;          // the cache entry of a deeper file that could not be loaded, while the page goes on without it (see listSources)
let fallbackShown = null;     // ... and the one whose alert is on screen; null when none is
let readOn = null;            // { listKey, row }: where the reader goes on once a longer list is on screen (see the "Longer lists" buttons)

/**
 * While a file is on its way, what is on screen belongs to another list: it is dimmed and marked as busy.
 * `chart` says whether that goes for the timeline as well.
 */
function setBusy(list, chart = list) {
  dom.results.classList.toggle('is-loading', list);
  dom.results.setAttribute('aria-busy', String(list));
  dom.timelineFigure.classList.toggle('is-loading', chart);
}

function showFailure(entry) {
  stopPlaying();                    // nothing moves on behind an error
  // The list that failed has no title of its own to show; the one of the list before it must not stay.
  setText(dom.panelTitle, dom.tabs.find((tab) => tab.dataset.view === state.view)?.textContent || '');
  // Every render of a failed list comes through here. The alert is built once per failure: a button that is
  // replaced on each of them could not be pressed, and its text would be announced again and again.
  // (A second failure of the same file is another cache entry, so it does show again.)
  if (failureShown === entry && !dom.alert.hidden) return;
  setBusy(false);
  memo.viewKey = '';
  const focusLost = dom.tableWrap.contains(document.activeElement) || dom.notice.contains(document.activeElement);
  setHtml(dom.body, '');
  dom.tableWrap.hidden = true;
  dom.notice.hidden = true;
  dom.key.hidden = true;
  setHtml(dom.empty, '<p class="empty-title">This part of the data could not be loaded</p>');
  dom.empty.hidden = false;
  // The answer to "Rank a result" was about the list that is gone: it goes with it (the field keeps its text).
  if (dom.lookupOut?.contains(document.activeElement)) dom.lookup.focus({ preventScroll: true });
  hideLookup();
  if (focusLost) dom.results.focus({ preventScroll: true });
  clearTimeout(statusTimer);
  setText(dom.status, '');          // the alert speaks for itself; nothing stale may be read out after it
  showPageAlert(loadErrorMessage(entry.error), () => {
    // Not only this file: the Countries view reads two more, and when both failed (the visitor was offline)
    // one press must ask for both again instead of meeting the old failure of the other one.
    forgetFailures();
    dom.alert.hidden = true;
    render();
    dom.results.focus({ preventScroll: true });       // the button is gone: go on at the list it brought (or its message)
  });
  failureShown = entry;
}

/** Take the news of a failed download off the screen: the list on it is another one now, or has arrived. */
function clearFailure() {
  if (!failureShown) return;
  failureShown = null;
  dom.alert.hidden = true;
}

/**
 * A longer list could not be loaded, but the standard one is there and is shown in its place (see listSources):
 * the alert says so. `asked` is the size that was asked for, which the "Top" field and the address keep, so that
 * "Try again", a reload or the next region asks for it again; `shown` is the size of the lists on screen.
 */
function showTopFailure(entry, asked, shown) {
  // Built once per failure, like the alert of a list that failed altogether (see showFailure).
  if (fallbackShown === entry && !dom.alert.hidden) return;
  showPageAlert(longerListFailed(asked, entry.error?.message || 'network error', shown), () => {
    forgetFailures();
    fallbackShown = null;
    dom.alert.hidden = true;
    render();
    dom.results.focus({ preventScroll: true });       // the button is gone: go on at the list
  });
  fallbackShown = entry;
}

/** Take the news about a longer list off the screen: it has arrived, or the lists on screen need none. */
function clearTopFailure() {
  if (!fallbackShown) return;
  fallbackShown = null;
  dom.alert.hidden = true;
}

/**
 * A file of the list is still on its way: what is on screen stays, dimmed (see setBusy) - except the message
 * of a failure, which belongs to another list, and whatever was about to be announced about the list that is leaving.
 */
function showLoading(chart) {
  clearTimeout(statusTimer);
  if (failureShown) {
    clearFailure();
    setHtml(dom.empty, '');
    dom.empty.hidden = true;
  }
  setBusy(true, chart);
}

/** A failed download is remembered only while its message is on screen: nobody should meet an old error on coming back. */
function forgetFailures() {
  for (const [id, entry] of files) {
    if (entry.status === 'error') files.delete(id);
  }
}

/** Draw the page. `lazy`: nothing but a moving date asks for it, so the table may wait a moment (see TABLE_EVERY_MS). */
function render(lazy = false) {
  if (!meta) return;
  if (!lazy) tableDue = true;
  try {
    renderNow();
    // (Not while the page goes on without a deeper file either: forgotten, that file would be asked for again by
    // the next render, and the page would dim and fail in a circle. "Try again" is what asks again.)
    if (!failureShown && !fallback) forgetFailures();
  } catch (error) {
    // A fault in one view must not leave a half-drawn page behind without a word.
    console.error(error);
    stopPlaying();
    setBusy(false);
    showPageAlert(`This view could not be drawn (${error?.message || error}).`, () => location.reload());
  }
}

/**
 * May the table stay as it is for now? Yes while a pointer is down on it (see holdTable), and while the date is
 * moving and the table was written a moment ago. It is then marked as left behind, and a timer sees to it.
 */
function tableWaits() {
  const now = performance.now();
  // A slow device needs longer than TABLE_EVERY_MS for one write: written again as soon as that time is over, the
  // table would leave no time for anything else. There it waits as long as its last write took, so that half of
  // the time is left for the parts that follow every change - but never longer than TABLE_WAIT_MAX_MS, whatever
  // that write is said to have cost (a computer that went to sleep in the middle of it, for one).
  const every = Math.min(TABLE_WAIT_MAX_MS, Math.max(TABLE_EVERY_MS, tableCost));
  // Only a table that is in order may wait for a moving date: never one that is dimmed or replaced by a failure.
  const lazy = !tableDue && now - tableAt < every && !failureShown && !dom.results.classList.contains('is-loading');
  if (!tableHold && !lazy) return false;
  tableBehind = true;
  clearTimeout(statusTimer);        // what is announced has to be what is finally on screen
  if (!tableHold) {
    // The table is written when its turn comes, or once the date has rested for TABLE_EVERY_MS: whichever is first.
    clearTimeout(tableTimer);
    tableTimer = setTimeout(() => {
      tableTimer = 0;
      if (tableBehind) render();
    }, Math.max(0, Math.min(TABLE_EVERY_MS, every - (now - tableAt))));
  }
  return true;
}

function renderNow() {
  const eventMeta = eventsById.get(state.event);
  const region = regionInfo.get(state.region);
  syncControls(eventMeta);
  setText(dom.title, `${eventMeta.name} · ${state.type === 'average' ? 'Average' : 'Single'} · ${region.name}`);
  setText(dom.dateLine, formatLong(state.day));
  timeline.setCursor(state.day);
  scheduleUrlSync();

  // How long the lists are, and what they are built from. (A longer list that could not be loaded is not
  // forgotten while the page goes on without it: see render.)
  const lists = listSources(region);
  const mainEntry = lists.mainEntry;
  const topN = lists.top;
  fallback = lists.failed;
  if (mainEntry.status === 'error') {
    // The chart on screen belongs to another list as well: take it away rather than leave it under the new heading.
    timelineKey = '';
    clearTimeline(`${region.name}: the data for this chart could not be loaded`);
    setHtml(dom.legend, '');
    showFigures(false);
    showFailure(mainEntry);
    return;
  }
  if (mainEntry.status === 'loading') {
    if (!fallback) clearTopFailure();       // the news about a longer list belonged to another list
    showLoading(true);      // keep what is on screen (dimmed) until the file arrives
    return;
  }
  const file = mainEntry.data;
  const table = file[state.type];
  // The lists of this size are there: from here on the tabs and the titles name it.
  if (topN !== shownTop) showTop(topN);

  const nextTimelineKey = `${state.event}|${state.region}|${state.type}|${file.uid}|${topN}`;
  if (nextTimelineKey !== timelineKey) {
    timelineKey = nextTimelineKey;
    refreshTimeline(eventMeta, region, table, topN);
  }
  updateLegend();

  // The ranking of the day, and of the day it is compared with.
  const compare = state.view === 'ranking' ? COMPARE[state.compare] : null;
  const compareDay = compare ? compare.back(state.day) : null;
  const end = table ? countThrough(table.d, state.day) : 0;
  const compareEnd = table && compareDay != null ? countThrough(table.d, compareDay) : -1;
  const rankKey = `${nextTimelineKey}|${end}`;
  if (rankKey !== memo.rankKey) {
    memo.rankKey = rankKey;
    memo.ranking = rankingAt(table, file.persons.length, state.day, topN);
  }
  const previousKey = `${nextTimelineKey}|${compareEnd}`;
  if (previousKey !== memo.previousKey) {
    memo.previousKey = previousKey;
    memo.previous = compareDay != null ? rankingAt(table, file.persons.length, compareDay, topN) : null;
    memo.previousRanks = memo.previous ? new Map(memo.previous.map((entry) => [table.p[entry.row], entry.rank])) : null;
  }
  // The longer lists are offered where a list of the standard size ends - not under the news that one of them
  // could not be loaded.
  const longer = topN === standardTop(meta) && !fallback ? longerSizes(meta) : [];
  const ctx = {
    eventMeta, region, file, table, compare, compareDay, topN, longer,
    ranking: memo.ranking, previous: memo.previous, previousRanks: memo.previousRanks,
  };
  renderFigures(ctx);
  const look = renderLookup(ctx);

  // The selected view. Every view is rebuilt only when something it shows has changed.
  let viewKey;
  let build;
  if (state.view === 'countries') {
    const sources = countriesSources(region, lists);
    const failed = [sources.recordsEntry, sources.scopeEntry].find((entry) => entry.status === 'error');
    if (failed) {
      showFailure(failed);
      return;
    }
    if (sources.recordsEntry.status === 'loading' || sources.scopeEntry.status === 'loading') {
      showLoading(false);         // the chart above is already the right one
      return;
    }
    const recordsTable = sources.recordsEntry.data[state.type];
    const scopeTable = sources.scopeEntry.data[state.type];
    viewKey = ['countries', state.event, state.type, state.region, state.sort, topN, sources.recordsEntry.data.uid, sources.scopeEntry.data.uid,
      recordsTable ? countThrough(recordsTable.d, state.day) : 0, scopeTable ? countThrough(scopeTable.d, state.day) : 0].join('|');
    build = () => buildCountries(ctx, sources);
  } else if (state.view === 'records') {
    viewKey = `records|${nextTimelineKey}|${state.day}`;
    build = () => buildRecords(ctx);
  } else if (state.view === 'leaders') {
    viewKey = `leaders|${nextTimelineKey}|${state.day}`;
    build = () => buildLeaders(ctx);
  } else if (state.view === 'tenure') {
    viewKey = `tenure|${nextTimelineKey}|${state.day}|${state.only}`;
    build = () => buildTenure(ctx);
  } else {
    viewKey = `ranking|${rankKey}|${compareEnd}|${state.compare}|${longer.length}`;
    build = () => buildRanking(ctx);
  }
  // Every file of the view is there. If a longer list is not, the alert says which list is shown in its place.
  if (fallback) showTopFailure(fallback, state.top, topN);
  else clearTopFailure();
  // From here on it is about the table: the expensive part, which may have to wait (see tableWaits).
  if (tableWaits()) return;
  const began = performance.now();
  if (viewKey !== memo.viewKey || !memo.result) {
    memo.viewKey = viewKey;
    memo.result = build();
  }
  setBusy(false);
  clearFailure();
  // The typed result as a line of the list: only in the Top N view, and only where its place is inside the list.
  const marker = state.view === 'ranking' && look && look.inList ? markerRow(ctx, look) : null;
  const counts = applyView(memo.result, eventMeta, marker);
  tableDue = false;
  tableBehind = false;
  clearTimeout(tableTimer);
  tableTimer = 0;
  // What this write cost, its layout included (tableWaits goes by it). Reading a size makes the browser lay the
  // table out now and not at the end of the frame, where the time it takes could not be measured.
  void dom.body.offsetHeight;
  tableAt = performance.now();
  tableCost = tableAt - began;
  // (The countries view lists a whole scope, which is not always the selected region: the announcement names that scope.)
  const listed = state.view === 'countries' ? countriesScope(region) : region;
  scheduleStatus({
    eventMeta, region: listed, kind: state.type, day: state.day, query: state.query.trim(), answer: lookupSpoken,
  }, memo.result, counts);
  if (readOn) goOnReading();
  if (showLine) goToLine();
}

/**
 * A longer list was asked for where the top 100 ends, and a list has now been drawn: if it is that one, the
 * focus goes to its first new row, where the reader goes on. If it is another one (the visitor moved on, or the
 * longer list could not be loaded) the wish is forgotten. And the focus stays where it is when it has left the
 * list in the meantime: nobody who went on to another control is pulled back.
 */
function goOnReading() {
  const { listKey, row } = readOn;
  readOn = null;
  if (memo.result.listKey !== listKey) return;
  const focused = document.activeElement;
  if (focused && focused !== document.body && !dom.results.contains(focused)) return;
  const rows = Array.from(dom.body.rows).filter((item) => item.dataset.key != null);
  // (A list that turned out no longer than the one before has no new row: the reader stays at its end.)
  (rows[row] || rows[rows.length - 1])?.querySelector('a, button')?.focus({ preventScroll: true });
}

// The controls of the table, by kind: a button of the list itself (all of it, or a longer one), a button that
// sorts, and in a row the name, the country and the competition.
const TABLE_CONTROLS = ['[data-list]', '[data-top]', '[data-sort]', 'a.person', 'button[data-region]', 'a:not(.person)'];
const controlTarget = (element) => element.getAttribute('href') || element.getAttribute('data-region') || element.getAttribute('data-sort')
  || element.getAttribute('data-top') || '';

/**
 * Where the keyboard focus sits in the part of the panel that applyView rewrites (the table with its box, and the
 * note above it), or null when it is elsewhere: the element, the kind of control it is, whether it is in the note,
 * the key of its row and its number among the controls of that kind in the row (a row holds some of them twice:
 * once for narrow screens, once for wide ones).
 */
function focusInTable() {
  const element = document.activeElement;
  if (!element || !(dom.tableWrap.contains(element) || dom.notice.contains(element))) return null;
  const kind = TABLE_CONTROLS.find((selector) => element.matches(selector)) || '';
  const row = element.closest('tr');
  return {
    element,
    kind,
    inNote: dom.notice.contains(element),
    key: row?.dataset.key ?? null,
    nth: kind && row ? Array.from(row.querySelectorAll(kind)).indexOf(element) : -1,
    target: controlTarget(element),
  };
}

/**
 * The table was rewritten and the element that had the focus went with it (or it was taken off the screen, with the
 * table or with the note): put the focus on its equivalent in what is shown now (the same control of the same person
 * or row). When that is gone the focus still stays with the list: on its scrolling box or on the results section,
 * never on the document as a whole.
 */
function restoreFocus(spot) {
  const candidates = [];
  const same = (item) => controlTarget(item) === spot.target;
  // The line of a typed result is written anew with the table: the focus stays on it while there is one.
  const line = spot.element.id === 'lookup-row' ? document.getElementById('lookup-row') : null;
  if (line) candidates.push(line);
  if (spot.kind === '[data-list]') {
    // The same button first: the one in the note for the one in the note, the one after the rows for that one.
    const afterRows = Array.from(dom.body.querySelectorAll('[data-list]'));
    candidates.push(...(spot.inNote ? [dom.noticeList, ...afterRows] : [...afterRows, dom.noticeList]));
  } else if (spot.kind === '[data-top]') {
    candidates.push(...Array.from(dom.body.querySelectorAll('[data-top]')).filter(same));
  } else if (spot.kind === '[data-sort]') {
    candidates.push(...Array.from(dom.head.querySelectorAll('[data-sort]')).filter(same));
  } else if (spot.kind && spot.key != null) {
    const row = Array.from(dom.body.rows).find((item) => item.dataset.key === spot.key);
    const twins = row ? Array.from(row.querySelectorAll(spot.kind)) : [];
    if (twins[spot.nth] && same(twins[spot.nth])) candidates.push(twins[spot.nth]);
    candidates.push(...twins.filter(same), ...twins);
  }
  candidates.push(dom.tableWrap, dom.results);
  for (const candidate of candidates) {
    // Nothing that has left the screen (a table without rows, the button of a note that has no use for it): the
    // browser would take the focus away from it a moment later.
    if (candidate.closest('[hidden]')) continue;
    // One of the twins of a control is not displayed, and the box of the table can only be focused while it scrolls.
    candidate.focus({ preventScroll: true });
    if (document.activeElement === candidate) return;
  }
}

// A list that is only a little longer than its limit is not cut short: the button would stand where the few rows it
// hides could. So "long" begins this many rows above the limit.
const LIST_SLACK = 20;

// The noun a view counts its rows in ("people", "records", "regions"), in the singular for a list of one.
const nounOf = (result) => nounFor(result.noun, result.rows.length);

/**
 * Put a built view on screen: filter its rows, then head, body, notes and the empty state.
 * `marker` is the line of a typed result ({ index, html, width }, see markerRow) or null: a row that is no row of
 * the view. It is neither counted nor filtered, and stands in front of the first row on screen that comes after
 * it in the whole list.
 * Returns { shown, matched, full }: the rows on screen, the rows that pass the filter (more when the list is cut
 * short), and whether a long list is shown in full.
 */
function applyView(result, eventMeta, marker = null) {
  setText(dom.panelTitle, result.title);
  const words = queryWords(state.query);
  const columns = result.columns || 12;
  const matching = !words.length ? result.rows : result.rows.filter((row) => {
    const text = row.text();
    return words.every((word) => text.includes(word));
  });
  // A view with a `limit` shows that many rows of a long list until "show all" is used (see longList).
  const long = Boolean(result.limit) && matching.length > result.limit + LIST_SLACK;
  const cut = long && longList !== result.listKey;
  const visible = cut ? matching.slice(0, result.limit) : matching;
  const shown = visible.length;
  const matched = matching.length;
  let html = '';
  let group = '';
  const order = marker ? new Map(result.rows.map((row, index) => [row, index])) : null;
  let markerDue = Boolean(marker);
  for (const row of visible) {
    if (markerDue && order.get(row) >= marker.index) {
      html += marker.html;
      markerDue = false;
    }
    if (row.group && row.group !== group) {
      group = row.group;
      // A heading for the rows below it, down to the next one (no scope: the table has no groups of columns).
      html += `<tr class="group-row"><th colspan="${columns}">${esc(group)}</th></tr>`;
    }
    html += typeof row.html === 'function' ? row.html() : row.html;
  }
  // Behind the last row on screen: only where no row is hidden there (a list that is cut short ends before the
  // line), and never in a list without rows.
  if (markerDue && visible.length && !cut) html += marker.html;
  // How much of the list is on screen, in a sentence, and for a long list the way to the rest of it or the way
  // back: a button that stands twice, after the last row and beside that sentence in the note above the table.
  const showing = listNote({
    total: result.rows.length, matched, shown, noun: result.noun, filtered: words.length > 0, cut, long, limit: result.limit,
  });
  const listMode = cut ? 'all' : 'short';
  if (showing.button) {
    html += `<tr class="more-row"><td colspan="${columns}"><button type="button" class="link-button" data-list="${listMode}">`
      + `${esc(showing.button)}</button></td></tr>`;
  } else if (result.longer?.length && !words.length) {
    // The end of a full list of the standard size: the longer lists there are, for whoever wants to read on.
    html += `<tr class="more-row"><td colspan="${columns}">Longer lists: ${result.longer.map((size) => (
      `<button type="button" class="link-button" data-top="${size}">top ${number(size)}</button>`)).join(' · ')}</td></tr>`;
  }
  const focus = focusInTable();
  setHtml(dom.head, result.head);
  setHtml(dom.body, html);
  dom.table.dataset.view = state.view;
  // The heavier rule after every fifth row helps to count places: only where the rows are the places, one after the other.
  dom.table.toggleAttribute('data-rhythm', !words.length && state.view !== 'countries');
  // Widths (in digits) of the result and solve boxes, so that both line up as columns.
  dom.table.style.setProperty('--value-ch', String(Math.max(result.measure.value, marker ? marker.width : 0)));
  dom.table.style.setProperty('--solve-ch', String(result.measure.solve));
  dom.tableWrap.hidden = shown === 0;
  const keyHtml = shown > 0
    ? `${result.key.map((item) => `<span class="key-item">${item}</span>`).join('')}<span class="key-item key-links">${keyLinks(result.competitions)}</span>`
    : '';
  setHtml(dom.key, keyHtml);
  dom.key.hidden = !keyHtml;

  let emptyHtml = '';
  if (!result.rows.length) {
    emptyHtml = result.empty;
  } else if (shown === 0) {
    emptyHtml = `<p class="empty-title">Nothing in this list matches “${esc(state.query)}”</p>`
      + '<p><button type="button" class="btn" data-clear-search>Clear the filter</button></p>';
  }
  setHtml(dom.empty, emptyHtml);
  dom.empty.hidden = !emptyHtml;

  // The note above the table: first the sentence about how much of the list is on screen, then those of the view.
  const notes = [];
  if (result.rows.length) {
    // A note is a text, or a function for what depends on the chosen day (the rows of a view outlive the day they were built on),
    // or { screenOnly: text } for a sentence that is of no use on paper and is not printed.
    for (const note of result.notes) {
      if (note && note.screenOnly) {
        notes.push(`<span class="screen-only">${esc(note.screenOnly)}</span>`);
        continue;
      }
      const text = typeof note === 'function' ? note() : note;
      if (text) notes.push(esc(text));
    }
    // Nothing is still to come for an event that is no longer held.
    const waiting = eventMeta.retired ? null : pendingCompetitions(meta.pending, state.day, ', so what is shown for this day can still change');
    if (waiting) notes.push(esc(waiting));
  }
  const noteHtml = notes.join(' ');
  setHtml(dom.noticeText, noteHtml);
  // (What the filter does is of no use on paper: that part of the sentence is not printed.)
  const showingHtml = `${esc(showing.lead)}${showing.aside ? `<span class="screen-only">${esc(showing.aside)}</span>` : ''}${esc(showing.tail)}`;
  setHtml(dom.noticeShowing, showingHtml);
  // The button of the note is one element that stays, and only its text and what it does change: a button that
  // was written anew on every render could not be pressed while history plays, and would drop the focus.
  if (showing.button && dom.noticeList.getAttribute('data-list') !== listMode) dom.noticeList.setAttribute('data-list', listMode);
  setText(dom.noticeList, showing.button);        // (emptied when the note has no use for it: no old offer stays behind in it)
  dom.noticeList.hidden = !showing.button;
  // With its button the sentence keeps a line to itself; without one it is the first sentence of the running note.
  dom.noticeLine.classList.toggle('notice-line', Boolean(showing.button));
  dom.noticeLine.hidden = !showingHtml;
  dom.notice.hidden = !noteHtml && !showingHtml;
  // The focus must not fall back to the document when its element was replaced or has left the screen
  // (with the table, with the note, or as the button of a note that no longer needs one).
  if (focus && (!focus.element.isConnected || focus.element.closest('[hidden]'))) restoreFocus(focus);
  return { shown, matched, full: long && !cut };
}

// What a screen reader is told after the view has changed (the region is polite and waits for a pause).
// `shown` says what the announcement is about - event, region, kind, day and filter as they are now: by the time it is
// made the visitor may have chosen something else, whose list is still on its way.
let statusTimer = 0;
function scheduleStatus({ eventMeta, region, kind, day, query, answer = '' }, result, { shown, matched, full }) {
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    const total = number(result.rows.length);
    const noun = nounOf(result);
    let filtered = '';
    if (query && result.rows.length) {
      if (!shown) filtered = ` Filter “${query}”: nothing matches.`;
      else if (matched > shown) filtered = ` Filter “${query}”: ${number(matched)} of ${total} ${noun} match; the first ${shown} are shown.`;
      else filtered = ` Filter “${query}”: ${number(shown)} of ${total} ${noun} shown.`;
    } else if (matched > shown) {
      filtered = ` The first ${shown} are shown.`;
    } else if (full) {
      filtered = ` All ${total} are shown.`;       // after "show all": the sentence before it has not changed
    }
    // The answer to "Rank a result" comes first; what the list says follows it as a sentence of its own.
    let rest = result.status();
    if (answer) rest = `${answer} ${rest[0].toUpperCase()}${rest.slice(1)}`;
    setText(dom.status, `${eventMeta.name} ${kindWord(kind)}, ${region.name}, ${formatLong(day)}: ${rest}${filtered}`);
  }, 800);
}

// ───────────────────────── wiring ─────────────────────────

const timeline = createTimeline(dom.timeline, {
  onPick: (day, stamp, moving) => {
    stopPlaying();
    setDay(day, { stamp, moving });
    return state.day;         // the day that was accepted (the chart keeps its cursor in step with it)
  },
  bigStep: (day, direction) => addStep(day, state.stepUnit, direction),
  limits: () => [minDay, maxDay],
  formatDay: formatMedium,
  formatDayLong: formatLong,
});

// A click needs its press and its release on the same element. While history plays the rows are rewritten
// several times a second, so a link or button in them would never be clicked: from the press until the release
// (HOLD_MS at most) the table is therefore left as it is, and brought up to date right after the click.
// The space bar presses a button in the same way: its click comes when the key is released (Enter acts at once).
const HOLD_MS = 600;
const TAP_MS = 120;           // the click of a finger or of the space bar follows the release a moment later; the table waits this long for it
const SPACE_HOLD = 'space';   // stands in for the id of a pointer while the space bar holds the table
let tableHold = null;         // { id, timer, lifted } of the pointer (or key) that is, or just was, down on the table

function holdTable(id) {
  if (tableHold) return;
  tableHold = { id, lifted: false, timer: setTimeout(releaseTable, HOLD_MS) };
}

/** The press is over and its click is still to come: the table waits for it a moment longer. */
function awaitClick() {
  tableHold.lifted = true;
  clearTimeout(tableHold.timer);
  tableHold.timer = setTimeout(releaseTable, TAP_MS);
}

function releaseTable() {
  if (!tableHold) return;
  clearTimeout(tableHold.timer);
  tableHold = null;
  // Whatever the click does comes first (it is dispatched in the same task as the release): catch up once it is through.
  if (tableBehind) {
    setTimeout(() => {
      if (tableBehind && !tableHold) render();
    }, 0);
  }
}

function wireTableHold() {
  // The rows, and the note above them (it is rewritten along with them and can hold a button as well).
  for (const element of [dom.body, dom.notice]) {
    element.addEventListener('pointerdown', (event) => holdTable(event.pointerId));
    element.addEventListener('keydown', (event) => {
      if (event.key === ' ' && !event.repeat && event.target.closest?.('button')) holdTable(SPACE_HOLD);
    });
  }
  // Listened for on the window, while the event is on its way down: the handlers of the click itself find the
  // table free again and can write to it.
  window.addEventListener('pointerup', (event) => {
    if (!tableHold || event.pointerId !== tableHold.id) return;
    if (event.pointerType === 'touch') awaitClick();
    else releaseTable();      // the click of a mouse or pen is dispatched right after its release
  }, true);
  window.addEventListener('pointercancel', (event) => {
    if (tableHold && event.pointerId === tableHold.id) releaseTable();      // it became a scroll: no click will follow
  }, true);
  window.addEventListener('keyup', (event) => {
    if (tableHold && tableHold.id === SPACE_HOLD && event.key === ' ') awaitClick();
  }, true);
  window.addEventListener('click', () => {
    if (tableHold?.lifted) releaseTable();
  }, true);
}

/**
 * A table that is wider than its box scrolls sideways inside it. For as long as it does, the box can be reached
 * and scrolled with the keyboard and says what it is; otherwise it stays out of the tab order.
 * Checked by an observer when a size changes, so that rendering never has to wait for a layout.
 */
function watchTableWidth() {
  if (typeof ResizeObserver !== 'function') return;
  const box = dom.tableWrap;
  const check = () => {
    const scrolls = !box.hidden && box.scrollWidth > box.clientWidth;
    if (scrolls === box.hasAttribute('tabindex')) return;
    if (scrolls) {
      box.setAttribute('tabindex', '0');
      box.setAttribute('role', 'region');
      box.setAttribute('aria-labelledby', 'panel-title');
    } else {
      const focused = document.activeElement === box;
      for (const name of ['tabindex', 'role', 'aria-labelledby']) box.removeAttribute(name);
      if (focused) dom.results.focus({ preventScroll: true });        // the focus does not fall back to the document
    }
  };
  const observer = new ResizeObserver(check);
  observer.observe(box);
  observer.observe(dom.table);
}

/**
 * Open a region from a row of a table. Unlike every other change this adds an entry to the browser history:
 * the jump leaves the list the visitor was reading (from the countries it also changes the view), and Back is
 * the natural way to return to it.
 */
function openRegion(key) {
  if (!regionInfo.has(key)) return;
  stopPlaying();
  clearTimeout(urlTimer);
  writeAddress();             // the entry that is being left says what was on screen (its last update may still be pending)
  state.region = key;
  longList = '';
  // From the list of countries a region leads to its ranking; elsewhere the view stays.
  if (state.view === 'countries') state.view = 'ranking';
  if (state.query) {
    state.query = '';
    dom.search.value = '';
  }
  try {
    history.pushState(saveState(state), '', buildUrl(false));
  } catch { /* the jump still works, only Back does not lead here */ }
  render();
  dom.results.scrollIntoView({ block: 'start' });
  dom.results.focus({ preventScroll: true });
}

// The date field holds something typed that the page has not taken over (a half-typed or unreachable date).
let dateTyped = false;

/**
 * The "Top" field: how many places the lists have. The field never shows an error: what cannot be used is put
 * right in front of the visitor, as the date field does with a date out of range.
 */
function wireTop() {
  let timer = 0;
  // A correction is told to a screen reader at once (the field itself only shows the number). It takes the
  // place of whatever was about to be announced: that would follow so closely that the correction went unheard.
  const say = (text) => {
    clearTimeout(statusTimer);
    setText(dom.status, '');
    setText(dom.status, text);
  };
  // Enter, or leaving the field, settles what stands in it: nothing means the standard size, a number out of
  // range becomes the nearest size there is, and a text that is no whole number gives way to the size that was
  // asked for last. The field then holds the size the way the page writes numbers ("1,000").
  const settle = () => {
    clearTimeout(timer);
    if (!meta) return;
    const largest = largestTop(meta);
    const typed = readTop(dom.top.value, largest);
    const before = state.top;
    if (typed.empty) setTop(standardTop(meta));
    else if (typed.n) setTop(typed.n);
    if (typed.moved || typed.bad) say(topCorrected(largest, state.top, state.top !== before));
    dom.top.value = number(state.top);
  };
  // Typing: the lists follow once the field has held a whole number for a moment. One that is out of range is
  // put right there and then; an empty field and a text that is no whole number wait for Enter.
  dom.top.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!meta) return;
      const typed = readTop(dom.top.value, largestTop(meta));
      if (typed.moved) settle();
      else if (typed.n) setTop(typed.n);
    }, TYPING_PAUSE_MS);
  });
  dom.top.addEventListener('change', settle);
  dom.top.addEventListener('blur', settle);
  dom.top.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      settle();
      dom.top.select();
    } else if (event.key === 'Escape') {
      // Back to the size that was asked for last; nothing else changes.
      clearTimeout(timer);
      dom.top.value = number(state.top);
      dom.top.select();
    }
  });
  // Typing replaces what stands in the field: its content is selected when the focus comes.
  dom.top.addEventListener('focus', () => dom.top.select());
}

function wireControls() {
  // The skip link moves the focus itself: followed as a link it would add an entry to the browser history.
  dom.skipLink?.addEventListener('click', (event) => {
    event.preventDefault();
    dom.results.focus();
  });

  dom.events.addEventListener('change', (event) => {
    if (event.target.name === 'event') setEvent(event.target.value);
  });
  // Warm the cache when somebody reaches for another event - once the pointer rests on its button: a pointer that
  // only passes over the strip must not fetch the file of every event it crosses. Not at all for visitors who save data.
  let warmTimer = 0;
  let warmLabel = null;
  const cancelWarmUp = () => {
    clearTimeout(warmTimer);
    warmLabel = null;
  };
  dom.events.addEventListener('pointerover', (event) => {
    const label = event.target.closest?.('.event') || null;
    if (label === warmLabel) return;        // still on the same button
    cancelWarmUp();
    const input = label?.querySelector('input');
    if (!input || !meta || input.value === state.event || navigator.connection?.saveData) return;
    warmLabel = label;
    warmTimer = setTimeout(() => {
      if (!meta || input.value === state.event) return;
      // Only a standard file: the deeper one of a longer list is too large to fetch on the off chance.
      const name = listFile(meta, eventsById.get(input.value), state.region, state.top);
      if (!isDeeper(name)) getFile(input.value, name);
    }, WARM_UP_MS);
  });
  dom.events.addEventListener('pointerout', (event) => {
    if (warmLabel && !warmLabel.contains(event.relatedTarget)) cancelWarmUp();
  });

  for (const radio of dom.levelRadios) {
    radio.addEventListener('change', () => {
      if (radio.checked && meta) setRegion(defaultRegion(radio.value));
    });
  }
  dom.continent.addEventListener('change', () => setRegion(dom.continent.value));
  dom.country.addEventListener('change', () => setRegion(dom.country.value));

  for (const radio of dom.typeRadios) {
    radio.addEventListener('change', () => {
      if (radio.checked) setType(radio.value);
    });
  }
  wireTop();
  wireLookup();

  // Typing in the date field: the page follows along as soon as the field holds a real, reachable date.
  // Until then the field is left alone - browsers report every key press, and writing a value back into
  // a date field throws away the digits typed so far (a year could never be typed).
  dom.date.addEventListener('input', (event) => {
    if (!meta) return;
    stopPlaying();
    const typed = readTypedDate(dom.date.value, minDay, maxDay);
    dateTyped = typed.day == null;
    if (typed.day != null) setDay(typed.day, { typed: true, stamp: event.timeStamp });
  });
  // Leaving the field (or Enter) settles what is still open: a date out of range becomes the nearest reachable
  // one, anything else falls back to the day on screen. A value the page has already taken over, or that
  // nobody typed, is never read back - it may be older than what the chart or the buttons chose since.
  const commitDate = (event) => {
    if (!meta) return;
    if (dateTyped) {
      dateTyped = false;
      const typed = readTypedDate(dom.date.value, minDay, maxDay);
      if (typed.settle != null) setDay(typed.settle, { typed: true, stamp: event.timeStamp });
    }
    const iso = dayToISO(state.day);
    if (dom.date.value !== iso) dom.date.value = iso;
  };
  dom.date.addEventListener('blur', commitDate);
  dom.date.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') commitDate(event);
  });

  const step = (direction, event) => {
    if (!meta) return;
    stopPlaying();
    setDay(addStep(state.day, state.stepUnit, direction), { stamp: event.timeStamp });      // at either end of time this changes nothing
  };
  dom.stepBack.addEventListener('click', (event) => step(-1, event));
  dom.stepForward.addEventListener('click', (event) => step(1, event));
  dom.stepUnit.addEventListener('change', () => {
    state.stepUnit = dom.stepUnit.value;
    const unit = dom.stepUnit.selectedOptions[0]?.textContent.replace(/^1\s+/, '') || 'step';
    dom.stepBack.setAttribute('aria-label', `Go back one ${unit}`);
    dom.stepForward.setAttribute('aria-label', `Go forward one ${unit}`);
  });
  dom.stepUnit.dispatchEvent(new Event('change'));
  dom.latest.addEventListener('click', (event) => {
    if (!meta) return;
    stopPlaying();
    setDay(maxDay, { stamp: event.timeStamp });
  });

  dom.play.addEventListener('click', () => (playing ? stopPlaying() : startPlaying()));
  dom.speed.addEventListener('click', () => {
    speedIndex = (speedIndex + 1) % PLAY_SPEEDS.length;
    const speed = PLAY_SPEEDS[speedIndex];
    dom.speed.textContent = `${speed}×`;
    // The same words as in rankings.html, which has the name of the first speed.
    dom.speed.setAttribute('aria-label', `Playback speed: ${speed === 1 ? 'normal' : `${speed} times`}`);
  });

  // The views behave like tabs: click, or arrow keys while one has the focus.
  for (const tab of dom.tabs) {
    tab.addEventListener('click', () => {
      if (meta) setView(tab.dataset.view);
    });
    tab.addEventListener('keydown', (event) => {
      const index = dom.tabs.indexOf(tab);
      let next = -1;
      if (event.key === 'ArrowRight') next = (index + 1) % dom.tabs.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + dom.tabs.length) % dom.tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = dom.tabs.length - 1;
      if (next < 0 || !meta) return;
      event.preventDefault();
      setView(dom.tabs[next].dataset.view);
      dom.tabs[next].focus();
    });
  }

  dom.search.addEventListener('input', () => {
    state.query = dom.search.value;
    // A list that is shown in full is cut short again: it would be redrawn, up to a thousand rows of it, for
    // every key. The first hundred matches come at once, with the button for the rest.
    longList = '';
    scheduleRender();
  });
  dom.compare.addEventListener('change', () => {
    state.compare = Object.hasOwn(COMPARE, dom.compare.value) ? dom.compare.value : 'off';
    scheduleRender();
  });
  dom.currentOnly.addEventListener('change', () => {
    state.only = dom.currentOnly.checked;
    scheduleRender();
  });

  dom.share.addEventListener('click', async () => {
    if (!meta) return;
    const url = new URL(buildUrl(true), location.href).href;
    let done = false;
    try {
      await navigator.clipboard.writeText(url);
      done = true;
    } catch {
      done = false;
    }
    if (!done) window.prompt('Copy this link:', url);
    dom.shareLabel.textContent = done ? 'Link copied' : 'Copy link';
    if (done) {
      clearTimeout(statusTimer);
      setText(dom.status, '');
      setText(dom.status, 'A link to this view was copied to the clipboard.');
    }
    setTimeout(() => {
      dom.shareLabel.textContent = 'Copy link';
    }, 1800);
  });

  // Buttons rendered inside tables and messages.
  document.addEventListener('click', (event) => {
    const target = event.target.closest?.('[data-day], [data-region], [data-sort], [data-clear-search], [data-list], [data-top], '
      + '[data-lookup-show], [data-lookup-retry]');
    if (!target || !meta) return;
    if (target.hasAttribute('data-lookup-retry')) {
      // The file with everybody's results could not be loaded: ask for it again, and go on in the field.
      everyoneFiles.delete(`${state.event}/${state.type}`);
      render();
      dom.lookup.focus();
    } else if (target.hasAttribute('data-lookup-show')) {
      // To the line of the typed result: in the Top N view, in a list long enough to hold it (the size the
      // button names), once that list is on screen (see goToLine).
      stopPlaying();
      const size = Number(target.getAttribute('data-lookup-show')) || 0;
      if (size && size !== state.top && size <= largestTop(meta)) {
        state.top = size;
        longList = '';
      }
      state.view = 'ranking';
      showLine = true;
      render();
    } else if (target.hasAttribute('data-top')) {
      // One of the longer lists, offered where the top 100 ends. Whoever asks there has read that far and wants
      // to read on: the list comes in full, and the focus goes to its first new row once it is on screen.
      const size = Number(target.getAttribute('data-top'));
      if (!longerSizes(meta).includes(size)) return;
      stopPlaying();
      readOn = { listKey: listKeyOf('ranking', size), row: memo.result?.rows.length || 0 };
      setTop(size, true);
    } else if (target.hasAttribute('data-list')) {
      // "Show all" of a long list and its way back: after the rows that are shown, and in the note above them.
      const all = target.getAttribute('data-list') === 'all';
      const from = memo.result?.limit || 0;
      const inNote = dom.notice.contains(target);
      if (all) stopPlaying();       // while history plays the list is kept short; whoever asks for all of it wants to read
      longList = all ? memo.result?.listKey || '' : '';
      render();
      if (inNote) {
        // The button of the note is still there and now offers the way back (or forth): the focus stays on it,
        // and the page stays where it is - the rows come and go below.
        if (!dom.noticeList.closest('[hidden]')) dom.noticeList.focus({ preventScroll: true });
        return;
      }
      // The button after the rows is gone now: go on at the first of the rows that were added, or back at the top of the list.
      const next = all ? dom.body.rows[from]?.querySelector('a, button') : null;
      if (next) next.focus();
      else {
        // To the row of tabs, not to the panel below it: the tab that takes the focus has to be in sight.
        dom.tabs[0].parentElement.scrollIntoView({ block: 'start' });
        dom.tabs.find((tab) => tab.dataset.view === state.view)?.focus({ preventScroll: true });
      }
    } else if (target.hasAttribute('data-clear-search')) {
      dom.search.value = '';
      state.query = '';
      longList = '';          // as when the filter is emptied by hand
      scheduleRender();
      dom.search.focus();
    } else if (target.hasAttribute('data-region')) {
      openRegion(target.getAttribute('data-region'));
    } else if (target.hasAttribute('data-sort')) {
      const sort = target.getAttribute('data-sort');
      if (SORTS.includes(sort) && sort !== state.sort) {
        state.sort = sort;
        render();
        dom.head.querySelector(`[data-sort="${sort}"]`)?.focus();
      }
    } else {
      const day = Number(target.getAttribute('data-day'));
      if (Number.isFinite(day)) {
        stopPlaying();
        setDay(day, { stamp: event.timeStamp });
        // "Jump to ..." in an empty list goes away with that list: go on at the results it leads to.
        // (The dates in the table twin of the chart stay where they are and keep the focus.)
        if (target.closest('#empty')) dom.results.focus({ preventScroll: true });
      }
    }
  });

  window.addEventListener('popstate', (event) => restoreFromHistory(event.state));
  wireTableHold();
  watchTableWidth();
  wireThemeSwitch(dom.theme);
}

// Set the page going. This stands last because boot() uses what is defined above; startPage (js/ui/site.js) also
// tells js/ui/theme.js that the script got this far.
startPage(boot, showStartFailure);
