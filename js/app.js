// Cubing Time Machine – user interface.
// Loads the pruned data files, rebuilds the picture of the selected day with
// js/engine.js and js/stats.js and renders it. No framework, no build step.

import { SUPPORTED_SCHEMA, prepareFile, rankingAt, countThrough, buildTimeline, timelineIndexAt } from './engine.js';
import { recordProgression, daysAtNumberOne, daysInTopN, longestGap, countryBreakdown, regionKeysOfCountry, recordsAt } from './stats.js';
import { formatResult, formatAttempts, describeChange, decodeMulti } from './format.js';
import {
  isoToDay, dayToISO, readTypedDate, addMonths, addStep, startOfYear, yearOf,
  formatLong, formatDate, formatMedium, formatMonth, formatRange,
} from './dates.js';
import { fold, queryWords, ordinal, splitName, number, plural, people } from './text.js';
import { secondsLabel, timeTicks, linearTicks } from './axis.js';
import { VIEWS, SORTS, readParams, writeParams } from './url.js';
import { createTimeline } from './chart.js';

const WCA = 'https://www.worldcubeassociation.org';
// Event icons: the open-source cubing icon font (https://github.com/cubing/icons). Decorative; loaded after the page.
const ICON_STYLESHEET = 'https://cdn.cubing.net/v0/css/@cubing/icons/css';
const TIMELINE_START = isoToDay('2003-01-01');     // the modern WCA era; the lone 1982 championship stays reachable by date
const MAX_FILES = 150;                             // data files kept in memory

const SHORT_NAMES = {
  333: '3x3', 222: '2x2', 444: '4x4', 555: '5x5', 666: '6x6', 777: '7x7',
  '333bf': '3BLD', '333fm': 'FMC', '333oh': 'OH', clock: 'Clock', minx: 'Mega', pyram: 'Pyra',
  skewb: 'Skewb', sq1: 'Sq-1', '444bf': '4BLD', '555bf': '5BLD', '333mbf': 'MBLD',
  '333ft': 'Feet', magic: 'Magic', mmagic: 'M. Magic', '333mbo': 'Old MBLD', fto: 'FTO',
};
// Glyphs available in the cubing icon font (class "event-<id>" unless listed otherwise).
const ICON_CLASS = { fto: 'unofficial-fto' };
const ICON_EVENTS = new Set(['222', '333', '333bf', '333fm', '333ft', '333mbf', '333mbo', '333oh', '444', '444bf',
  '555', '555bf', '666', '777', 'clock', 'magic', 'minx', 'mmagic', 'pyram', 'skewb', 'sq1', 'fto']);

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

const $ = (id) => document.getElementById(id);
const dom = {
  alert: $('alert'),
  events: $('events'),
  regionField: document.querySelector('.field-region'),
  levelRadios: Array.from(document.querySelectorAll('input[name="level"]')),
  continent: $('continent'),
  country: $('country'),
  typeRadios: Array.from(document.querySelectorAll('input[name="type"]')),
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
  figures: $('figures'),
  tabs: Array.from(document.querySelectorAll('.tab')),
  panel: $('panel'),
  panelTitle: $('panel-title'),
  search: $('search'),
  compare: $('compare'),
  compareWrap: $('compare-wrap'),
  share: $('share'),
  shareLabel: $('share-label'),
  notice: $('notice'),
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
  type: 'single',       // "single" | "average"
  region: 'world',      // "world", a continent key such as "europe" or a country key such as "PL"
  day: 0,               // day number being shown
  view: 'ranking',      // one of VIEWS
  compare: 'off',
  sort: 'record',       // order of the countries view
  query: '',
  stepUnit: 'month',
};

let meta = null;
let eventsById = new Map();
let regionInfo = new Map();   // region key -> { key, name, level, continent, countryId }
let minDay = 0;
let maxDay = 0;

const escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (character) => escapeMap[character]);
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

async function fetchJson(url, fresh) {
  const response = await fetch(url, fresh ? { cache: 'no-cache' } : undefined);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.json();
}

const EMPTY_FILE = Object.freeze({
  uid: 0, id: '', region: '', persons: [], comps: [], countries: [], markers: [''], single: null, average: null,
});
const files = new Map();      // "event/name" -> { id, status: "loading" | "ready" | "error", data, error }
let fileCounter = 0;

/**
 * The state of one data file: data/<event>/<name>.json, where name is a region key or "records".
 * The first call starts the download; the page is rendered again when it arrives.
 */
function getFile(eventId, name) {
  const eventMeta = eventsById.get(eventId);
  const listed = name === 'records' ? Boolean(eventMeta?.records) : Boolean(eventMeta?.regions?.[name]);
  if (!listed) return { id: '', status: 'ready', data: EMPTY_FILE, error: null };   // nothing to fetch: no such results
  const id = `${eventId}/${name}`;
  let entry = files.get(id);
  if (entry) {
    files.delete(id);         // most recently used last
    files.set(id, entry);
    return entry;
  }
  entry = { id, status: 'loading', data: null, error: null };
  files.set(id, entry);
  // The build time, not the export date: a rebuild of the same export may change the files as well.
  const version = encodeURIComponent(meta.generatedAt || meta.export?.date || '');
  fetchJson(`data/${encodeURIComponent(eventId)}/${encodeURIComponent(name)}.json?v=${version}`)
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
      for (const [key, other] of files) {       // forget what has not been looked at for the longest time
        if (files.size <= MAX_FILES) break;
        if (other !== entry && other.status !== 'loading') files.delete(key);
      }
      scheduleRender();
    });
  return entry;
}

function showAlert(message, retry) {
  dom.alert.replaceChildren();
  const text = document.createElement('span');
  text.textContent = message;
  dom.alert.appendChild(text);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.textContent = 'Try again';
    button.addEventListener('click', retry);
    dom.alert.appendChild(button);
  }
  dom.alert.hidden = false;
}

function loadErrorMessage(error) {
  if (location.protocol === 'file:') {
    return 'This page loads its data with fetch(), which browsers block for pages opened straight from disk. '
      + 'Serve the folder instead: run “python -m http.server” inside it and open http://localhost:8000.';
  }
  return `The data could not be loaded (${error?.message || 'network error'}).`;
}

// ───────────────────────── start-up ─────────────────────────

/** meta.json decides what the whole page shows, so anything that does not look right is refused. */
function checkMeta(data) {
  const whole = (value) => Number.isInteger(value);
  const ok = data && typeof data === 'object'
    && data.schema === SUPPORTED_SCHEMA
    && Array.isArray(data.events) && data.events.length > 0
    && data.events.every((event) => event && typeof event.id === 'string' && typeof event.name === 'string'
      && event.regions && typeof event.regions === 'object')
    && whole(data.topN) && data.topN > 0
    && whole(data.firstDay) && whole(data.lastDay) && whole(data.lastResultDay) && data.firstDay <= data.lastDay
    && data.countries && typeof data.countries === 'object';
  if (!ok) throw new Error('unexpected data format');
  return data;
}

/** Nothing can be shown: leave only the message (and the way to try again) on the page. */
function showStartFailure(message) {
  meta = null;
  document.documentElement.classList.add('is-broken');
  showAlert(message, () => location.reload());
}

async function boot() {
  wireControls();
  try {
    meta = checkMeta(await fetchJson('data/meta.json', true));
  } catch (error) {
    showStartFailure(loadErrorMessage(error));
    return;
  }

  eventsById = new Map(meta.events.map((event) => [event.id, event]));
  maxDay = meta.lastDay;
  minDay = Math.min(startOfYear(yearOf(meta.firstDay)), maxDay);
  dom.date.min = dayToISO(minDay);
  dom.date.max = dayToISO(maxDay);
  for (const element of document.querySelectorAll('[data-topn]')) element.textContent = String(meta.topN);

  buildRegionIndex();
  buildEventPicker();
  readUrl();
  fillSmallPrint();
  dom.compare.value = state.compare;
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
  const button = (event) => {
    const iconClass = ICON_EVENTS.has(event.id) ? (ICON_CLASS[event.id] || `event-${event.id}`) : '';
    const icon = iconClass ? `<span class="cubing-icon ${iconClass}" aria-hidden="true"></span>` : '';
    const label = event.retired ? `${event.name} (retired event)` : event.name;
    const short = SHORT_NAMES[event.id] || event.name;
    // The spoken name starts with what is printed on the button ("OH, 3x3x3 One-Handed"), so that
    // people who operate the page by voice can say what they see.
    const spoken = [short === event.name ? '' : event.name, event.retired ? 'retired event' : ''].filter(Boolean).join(', ');
    return `<label class="event${event.retired ? ' is-retired' : ''}" title="${esc(label)}">`
      + `<input type="radio" name="event" value="${esc(event.id)}">`
      + `<span class="event-face">${icon}<span class="event-name">${esc(short)}</span>`
      + `${spoken ? `<span class="visually-hidden">, ${esc(spoken)}</span>` : ''}</span>`
      + '</label>';
  };
  const active = meta.events.filter((event) => !event.retired);
  const retired = meta.events.filter((event) => event.retired);
  let html = active.map(button).join('');
  if (retired.length) html += `<span class="events-divider">Retired</span>${retired.map(button).join('')}`;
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

  if (level === 'continent') {
    if (current.level === 'country' && regionInfo.has(current.continent)) return current.continent;
    if (candidates.some((info) => info.key === lastPicked.continent)) return lastPicked.continent;
    return busiest(candidates);
  }
  // A country: stay inside the continent that is on screen.
  const inside = current.level === 'continent' ? candidates.filter((info) => info.continent === current.key) : candidates;
  const pool = inside.length ? inside : candidates;
  const fits = (key) => pool.some((info) => info.key === key);
  if (fits(lastPicked.country)) return lastPicked.country;
  for (const language of navigator.languages || []) {       // the visitor's own country, when the browser names one
    let code = '';
    try {
      code = new Intl.Locale(language).region || '';
    } catch { /* not a language tag */ }
    if (fits(code)) return code;
  }
  return busiest(pool);
}

function fillSmallPrint() {
  const exportDay = isoToDay(String(meta.export?.date || '').slice(0, 10));
  if (exportDay != null) dom.attributionDate.textContent = ` as of ${formatDate(exportDay)}`;
  const totals = meta.totals || {};
  const regions = regionInfo.size > 1 ? `${number(regionInfo.size)} regions and ` : '';
  const waiting = pendingCompetitions();
  dom.dataNote.textContent = `Built from the WCA results export${exportDay != null ? ` of ${formatMedium(exportDay)}` : ''}: `
    + `${number(totals.results)} results from ${number(totals.competitions)} competitions and ${number(totals.persons)} competitors, `
    + `boiled down to the ${number(totals.regionRows || totals.keptRows)} singles and averages that ever made a top ${meta.topN} `
    + `in one of ${regions}${meta.events.length} events. The newest results are from ${formatMedium(meta.lastResultDay)}.`
    + (waiting ? ` ${waiting}` : '');
}

/**
 * Competitions that were over when the data was built but whose results the WCA had not published yet.
 * Their results will be filed under the day the competition ended, so the lists from that day on can still change.
 * With a `day`, only the competitions that had ended by then are counted (they are the ones missing from the
 * picture of that day); null when there is nothing to say.
 */
function pendingCompetitions(day = null) {
  const pending = meta.pending;
  if (!pending || typeof pending !== 'object' || !Number.isInteger(pending.fromDay)) return null;
  let count = pending.competitions;
  let fromDay = pending.fromDay;
  let toDay = Number.isInteger(pending.toDay) && pending.toDay > fromDay ? pending.toDay : fromDay;
  // Newer data files say how many of them ended on which day: [[day, competitions], ...].
  const perDay = Array.isArray(pending.days)
    ? pending.days.filter((item) => Array.isArray(item) && Number.isInteger(item[0]) && item[1] > 0)
    : null;
  if (day != null) {
    if (day < fromDay) return null;
    if (perDay && perDay.length) {
      const ended = perDay.filter((item) => item[0] <= day);
      count = ended.reduce((sum, item) => sum + item[1], 0);
      if (ended.length) {
        fromDay = Math.min(...ended.map((item) => item[0]));
        toDay = Math.max(...ended.map((item) => item[0]));
      }
    }
  }
  if (!(count > 0)) return null;
  const when = toDay === fromDay ? `on ${formatMedium(fromDay)}` : `between ${formatMedium(fromDay)} and ${formatMedium(toDay)}`;
  return `When this data was built, the WCA had not yet published the results of ${plural(count, 'competition')} that ended ${when}`
    + `${day == null ? '; they will show up here once it has' : ', so what is shown for this day can still change'}.`;
}

// ───────────────────────── URL ─────────────────────────

const site = () => ({ events: eventsById, regions: regionInfo, minDay, maxDay });

function readUrl() {
  Object.assign(state, readParams(location.search, site()));
  if (!Object.hasOwn(COMPARE, state.compare)) state.compare = 'off';
  dom.search.value = state.query;
}

/** The address of the current view. `pinned` always spells out the date (for sharing). */
function buildUrl(pinned) {
  return `${location.pathname}${writeParams(state, site(), pinned)}`;
}

const VIEW_TITLES = {
  ranking: () => `top ${meta.topN}`,
  records: () => 'record history',
  leaders: () => 'days at No. 1',
  tenure: () => `days in the top ${meta.topN}`,
  countries: () => 'countries',
};

// What the filter box of each view looks through.
const FILTER_HINTS = {
  ranking: 'Name, country or competition',
  records: 'Name, country or competition',
  leaders: 'Name or country',
  tenure: 'Name or country',
  countries: 'Country or name',
};

let urlTimer = 0;
function scheduleUrlSync() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    const event = eventsById.get(state.event);
    const region = regionInfo.get(state.region);
    try {
      history.replaceState(null, '', buildUrl(false));
    } catch { /* some browsers limit how often this may be called */ }
    document.title = `${event.name} ${kindWord(state.type)} – ${region.name} ${VIEW_TITLES[state.view]()} on ${formatMedium(state.day)} · Cubing Time Machine`;
  }, 300);
}

// ───────────────────────── state changes ─────────────────────────

const QUICK_STEP_MS = 350;        // two changes of the day closer together than this count as "moving"
let lastDayChange = -Infinity;
let longList = '';                // the listKey of the list that is shown in full ('' when none is)

let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    renderQueued = false;
    render();
  };
  requestAnimationFrame(run);
  setTimeout(run, 150);       // a tab in the background gets no animation frames; it must not stay half-updated
}

/**
 * Show another day. `typed` marks the calls that come from the date field itself; every other way of
 * choosing a day (chart, buttons, playback) overrides whatever is still half-typed in that field.
 */
function setDay(day, typed = false) {
  if (!typed) dateTyped = false;
  const next = clampDay(Math.round(day));
  if (next === state.day) return;
  state.day = next;
  // A list that is shown in full takes a moment to redraw. One step can wait for that; a date that is being
  // dragged or stepped through with a held key cannot, so the list is cut short again.
  const now = performance.now();
  if (now - lastDayChange < QUICK_STEP_MS) longList = '';
  lastDayChange = now;
  scheduleRender();
}

function setEvent(id) {
  if (!eventsById.has(id) || id === state.event) return;
  stopPlaying();
  state.event = id;
  const eventMeta = eventsById.get(id);
  if (!eventMeta[state.type]) state.type = eventMeta.single ? 'single' : 'average';
  render();
}

function setType(kind) {
  const eventMeta = eventsById.get(state.event);
  if (!eventMeta || !eventMeta[kind] || kind === state.type) return;
  state.type = kind;
  render();
}

function setRegion(key) {
  if (!regionInfo.has(key) || key === state.region) return;
  stopPlaying();
  state.region = key;
  render();
}

function setView(view) {
  if (!VIEWS.includes(view) || view === state.view) return;
  state.view = view;
  render();
}

/** The table the date controls act on: the selected region's ranking, once it has arrived. */
function mainTable() {
  if (!meta) return null;
  const entry = getFile(state.event, state.region);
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
  setPlayingUi();
}

function startPlaying() {
  if (playing || !meta) return;
  const table = mainTable();
  if (state.day >= maxDay) {
    // Already at the end: start over from just before the first results of this list.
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
    // Fast-forward through long stretches in which nothing changes.
    const table = mainTable();
    if (table) {
      const upcoming = countThrough(table.d, next);
      const nextChange = upcoming < table.n ? table.d[upcoming] : maxDay;
      if (nextChange - next > 120) next = nextChange - 30;
    }
    setDay(next);
  }
  if (state.day >= maxDay) {
    stopPlaying();
    return;
  }
  requestAnimationFrame(playFrame);
}

// ───────────────────────── timeline model ─────────────────────────

let timelineInfo = null;      // { key, timeline, readout } for the legend and the table twin
let timelineKey = '';

/** Nothing to chart: only the caption stays. */
function clearTimeline(caption) {
  timelineInfo = null;
  timeline.setModel(null);
  dom.timelineFigure.classList.add('is-empty');
  setText(dom.caption, caption);
  dom.timelineTable.replaceChildren();
}

function refreshTimeline(eventMeta, region, table) {
  const lastPlace = `${ordinal(meta.topN)} place`;
  if (!table || !table.n) {
    clearTimeline(`${region.name}: no results to chart`);
    return;
  }
  dom.timelineFigure.classList.remove('is-empty');
  const kind = state.type;
  const format = eventMeta.format;
  const topN = meta.topN;
  const tl = buildTimeline(table, topN);
  const xMin = Math.min(TIMELINE_START, maxDay - 1);
  const xMax = maxDay;

  let toUnits;
  let rising = false;
  let unitText = '';
  let lastPlaceCharted = true;
  if (format === 'multi') {
    // Old-style results (until 2008) count cubes solved, new-style ones points. The WCA ranks every new-style
    // result above every old-style one, so a list that holds both has no common measure for its last place.
    const isOld = (value) => value >= 1000000000;
    const values = tl.best.concat(tl.cutoff);
    const allOld = values.every(isOld);
    const mixed = !allOld && values.some(isOld);
    toUnits = (value) => (allOld || mixed ? decodeMulti(value).solved : decodeMulti(value).points);
    rising = true;
    lastPlaceCharted = !mixed;
    unitText = mixed ? ', in cubes solved (old- and new-style results are mixed here, so only No. 1 is charted)'
      : allOld ? ', in cubes solved' : ', in points (cubes solved minus cubes missed)';
  } else if (format === 'number') {
    toUnits = kind === 'average' ? (value) => value / 100 : (value) => value;
    unitText = ', in moves';
  } else {
    toUnits = (value) => Math.log10(value / 100);      // seconds on a log scale
    unitText = ' (logarithmic scale)';
  }
  const y1 = tl.best.map(toUnits);
  // There is no Nth place until N people have a result, so that line only starts then.
  const y2 = tl.cutoff.map((value, i) => (lastPlaceCharted && tl.size[i] >= topN ? toUnits(value) : null));

  // Vertical range: everything visible between xMin and xMax.
  const from = Math.max(0, timelineIndexAt(tl, xMin));
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = from; i < tl.days.length; i++) {
    lo = Math.min(lo, y1[i], y2[i] ?? y1[i]);
    hi = Math.max(hi, y1[i], y2[i] ?? y1[i]);
  }
  let yTicks;
  let yMin;
  let yMax;
  if (format === 'time') {
    const pad = Math.max(0.03, (hi - lo) * 0.08);
    yMin = lo - pad;
    yMax = hi + pad;
    let seconds = timeTicks(yMin, yMax);
    if (seconds.length < 2) {
      seconds = Array.from(new Set([0.15, 0.5, 0.85].map((f) => Number((10 ** (yMin + f * (yMax - yMin))).toPrecision(2)))));
    }
    yTicks = seconds.map((s) => ({ u: Math.log10(s), label: secondsLabel(s) }));
  } else {
    const pad = Math.max(0.6, (hi - lo) * 0.08);
    yMin = lo - pad;
    yMax = hi + pad;
    const whole = format === 'multi' || kind === 'single';
    yTicks = linearTicks(yMin, yMax, whole).map((t) => ({ u: t, label: String(t) }));
  }

  const readout = (index) => [
    { label: 'No. 1', value: formatResult(tl.best[index], format, kind) },
    {
      label: tl.size[index] >= topN ? lastPlace : `Last place (${tl.size[index]} ranked)`,
      value: formatResult(tl.cutoff[index], format, kind),
    },
  ];

  timelineInfo = { timeline: tl, readout, charted: [true, lastPlaceCharted] };
  setText(dom.caption, `${region.name}: No. 1 and ${lastPlace} over time${unitText}`);
  timeline.setModel({
    xMin, xMax, days: tl.days, series: [{ y: y1 }, { y: y2 }], yMin, yMax, yTicks, rising,
    labels: ['No. 1', lastPlaceCharted ? lastPlace : ''], readout,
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
  const rows = index >= 0 ? info.readout(index) : [{ label: 'No. 1', value: '–' }, { label: `${ordinal(meta.topN)} place`, value: '–' }];
  setHtml(dom.legend, rows.map((row, i) => '<span class="legend-item">'
    + `${info.charted[i] ? `<span class="tl-key tl-key-${i + 1}"></span>` : ''}`
    + `${esc(row.label)} <strong>${esc(row.value)}</strong></span>`).join(''));
}

function renderTimelineTable() {
  const info = timelineInfo;
  if (!info) return;
  const tl = info.timeline;
  const firstYear = yearOf(tl.days[0]);
  const lastYear = yearOf(maxDay);
  // One row per year end, newest first. Years in a row in which nothing changed share a row.
  const runs = [];
  for (let year = lastYear; year >= firstYear; year--) {
    const day = Math.min(startOfYear(year + 1) - 1, maxDay);
    const index = timelineIndexAt(tl, day);
    if (index < 0) continue;
    const run = runs[runs.length - 1];
    if (run && run.index === index) run.fromYear = year;
    else runs.push({ index, day, year, fromYear: year });
  }
  let rows = '';
  for (const run of runs) {
    const [first, last] = info.readout(run.index);
    const label = run.fromYear === run.year ? formatMedium(run.day) : `${run.fromYear} – ${run.year}, no change`;
    rows += `<tr><th scope="row"><button type="button" class="link-button" data-day="${run.day}">${esc(label)}</button></th>`
      + `<td>${esc(first.value)}</td><td>${esc(last.value)}</td><td>${tl.size[run.index]}</td></tr>`;
  }
  dom.timelineTable.innerHTML = '<table class="data-table mini-table"><thead><tr><th scope="col">Date</th><th scope="col">No. 1</th>'
    + `<th scope="col">${esc(ordinal(meta.topN))} place <span class="th-note">(last place while fewer are ranked)</span></th>`
    + `<th scope="col">Places filled</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ───────────────────────── building blocks of the tables ─────────────────────────

function personHtml(file, personIndex) {
  const [wcaId, fullName] = file.persons[personIndex];
  const [name, localName] = splitName(fullName);
  return `<a class="person" href="${WCA}/persons/${encodeURIComponent(wcaId)}" target="_blank" rel="noopener">${esc(name)}</a>`
    + (localName ? ` <span class="local-name">${esc(localName)}</span>` : '');
}

const shortName = (file, personIndex) => splitName(file.persons[personIndex][1])[0];

function compHtml(file, compIndex) {
  const comp = file.comps[compIndex];
  return {
    link: `<a href="${WCA}/competitions/${encodeURIComponent(comp[0])}" target="_blank" rel="noopener">${esc(comp[1])}</a>`,
    when: formatRange(comp[2], comp[3]),
    end: formatMedium(comp[3]),           // the day its results count from
    days: comp[3] - comp[2] + 1,
    name: comp[1],
  };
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

function firstResultsNote(eventMeta, region, firstDay, who) {
  const kind = kindWord(state.type);
  if (firstDay == null) {
    return `<p class="empty-title">No ${esc(eventMeta.name)} ${kind}s for ${esc(region.name)}</p>`
      + `<p>The WCA results hold no official ${kind} in this event by anybody${region.level === 'world' ? '' : ` representing ${esc(region.name)}`}.</p>`;
  }
  return `<p class="empty-title">No official ${esc(eventMeta.name)} ${kind}s ${esc(who)}yet</p>`
    + `<p>Nobody had one by ${esc(formatMedium(state.day))}. The first ${firstDay === state.day ? 'one was' : 'ones were'} set on ${esc(formatMedium(firstDay))}.</p>`
    + `<p><button type="button" class="btn btn-primary" data-day="${firstDay}">Jump to ${esc(formatMedium(firstDay))}</button></p>`;
}

const regionWho = (region) => (region.level === 'world' ? '' : `for ${region.name} `);

// ───────────────────────── view: the ranking ─────────────────────────

function moveCell(entry, person, previousRanks) {
  const before = previousRanks.get(person);
  if (before === undefined) {
    return `<span class="move move-new" title="Not in the top ${meta.topN} back then">new</span>`;
  }
  const diff = before - entry.rank;
  const spoken = (text) => `<span class="visually-hidden"> ${text}</span>`;
  if (diff > 0) {
    return `<span class="move move-up" title="Was #${before}"><span aria-hidden="true">▲</span>&nbsp;${diff}`
      + `${spoken(`${diff === 1 ? 'place' : 'places'} up, from ${before}`)}</span>`;
  }
  if (diff < 0) {
    return `<span class="move move-down" title="Was #${before}"><span aria-hidden="true">▼</span>&nbsp;${-diff}`
      + `${spoken(`${diff === -1 ? 'place' : 'places'} down, from ${before}`)}</span>`;
  }
  return `<span class="move move-same" title="Was #${before} as well"><span aria-hidden="true">–</span>${spoken('same place')}</span>`;
}

function buildRanking(ctx) {
  const { eventMeta, region, file, table, ranking, previousRanks, compare, compareDay } = ctx;
  const kind = state.type;
  const { format } = eventMeta;
  const topN = meta.topN;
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
    const comp = compHtml(file, table.c[row]);
    const country = countryOf(file, table, row);
    const solves = showSolves ? solvesHtml(table, row, format, measure) : '';
    if (entry.tied) ties = true;
    const html = `<tr${entry.rank <= 3 ? ' class="is-podium"' : ''}>`
      + `<td class="col-rank">${entry.tied ? '<span class="tie" aria-hidden="true">=</span><span class="visually-hidden">shared place </span>' : ''}`
      + `<span class="rank">${entry.rank}</span></td>`
      + (showMove ? `<td class="col-move">${moveCell(entry, personIndex, previousRanks)}</td>` : '')
      // The .sub lines stand in for the hidden columns on narrow screens.
      + `<td class="col-name">${personHtml(file, personIndex)}`
      + `<div class="sub">${showCountry ? `${country.html} · ` : ''}${comp.link} · <span class="nowrap">${esc(comp.when)}</span></div>`
      + (showSolves ? `<div class="sub solves">${solves}</div>` : '') + '</td>'
      + `<td class="col-result">${valueHtml(table.v[row], format, kind, measure)}${tagHtml(file, table, row, tags)}</td>`
      + (showCountry ? `<td class="col-country c-wide">${country.html}</td>` : '')
      + `<td class="col-comp c-wide">${comp.link}</td>`
      + `<td class="col-date c-wide"${comp.days > 1 ? ` title="Held ${esc(comp.when)}"` : ''}>${esc(comp.end)}</td>`
      + (showSolves ? `<td class="col-solves c-wide solves">${solves}</td>` : '')
      + '</tr>';
    const person = file.persons[personIndex];
    return {
      html,
      text: lazyText(() => [person[1], person[0], country.name, country.id, country.key, comp.name, file.markers[table.m[row]] || '']),
    };
  });

  const notes = [];
  if (compare && ranking.length) notes.push(`Movement is measured against ${formatMedium(compareDay)} (${compare.label}).`);
  if (eventMeta.retired && ranking.length && state.day > eventMeta.lastResultDay) {
    notes.push(`${eventMeta.name} is no longer an official event; this ranking has been frozen since ${formatMedium(eventMeta.lastResultDay)}.`);
  }
  const key = tagKey(tags);
  if (ties) key.push('<span class="key-symbol">=</span> shared place');
  // Said below the table, not above it: this comes and goes from day to day, and the table must not jump while history plays.
  if (ranking.length > topN) key.push(`${ranking.length} people listed: ${ordinal(topN)} place is shared`);
  if (measure.dropped) key.push(KEY_DROPPED);
  if (showMove) {
    key.push('<span class="move-up" aria-hidden="true">▲</span> <span class="move-down" aria-hidden="true">▼</span> places gained or lost');
    key.push(`<span class="move move-new">new</span> not in the top ${topN} back then`);
  }
  return {
    title: `${region.level === 'world' ? 'World' : region.name} top ${topN}`,
    head,
    rows,
    notes,
    key,
    measure,
    noun: 'people',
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
      const html = `<tr${standing ? ' class="is-current"' : ''}>`
        + `<td class="col-date nowrap">${esc(formatMedium(step.day))}</td>`
        + `<td class="col-result">${valueHtml(step.value, format, kind, measure)}${tagHtml(file, table, row, tags)}</td>`
        + `<td class="col-name">${personHtml(file, personIndex)}`
        + `<div class="sub">${showCountry ? `${country.html} · ` : ''}${comp.link}</div>`
        + `<div class="sub">${gain} · stood ${plural(stood, 'day')}${standing ? ' so far' : ''}</div>`
        + (showSolves ? `<div class="sub solves">${solves}</div>` : '') + '</td>'
        + `<td class="col-gain c-wide">${gain}</td>`
        + `<td class="col-days c-wide">${stoodHtml}</td>`
        + (showCountry ? `<td class="col-country c-wide">${country.html}</td>` : '')
        + `<td class="col-comp c-wide">${comp.link}</td>`
        + (showSolves ? `<td class="col-solves c-wide solves">${solves}</td>` : '')
        + '</tr>';
      const person = file.persons[personIndex];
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
    empty: firstResultsNote(eventMeta, region, table && table.n ? table.d[0] : null, regionWho(region)),
    status: () => (steps.length
      ? `${number(rows.length)} records listed. The record is ${formatResult(steps[steps.length - 1].value, format, kind)}.`
      : 'no results yet.'),
  };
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
    const last = entry.current ? '<strong>still No. 1</strong>' : esc(formatMedium(entry.last));
    const html = `<tr${entry.current ? ' class="is-current"' : ''}>`
      + `<td class="col-rank"><span class="rank">${rank}</span></td>`
      + `<td class="col-name">${personHtml(file, entry.person)}`
      + `<div class="sub">${showCountry ? `${country.html} · ` : ''}best ${esc(best)}</div>`
      + `<div class="sub">${plural(entry.reigns, 'stretch', 'stretches')} · ${esc(formatMedium(entry.first))} – ${entry.current ? 'still No. 1' : esc(formatMedium(entry.last))}</div></td>`
      + `<td class="col-days col-num"><span class="value">${number(entry.days)}</span></td>`
      + `<td class="col-bar c-wide">${barHtml(entry.days / most)}</td>`
      + `<td class="col-count col-num c-wide">${entry.reigns}</td>`
      + `<td class="col-date c-wide nowrap">${esc(formatMedium(entry.first))}</td>`
      + `<td class="col-date c-wide nowrap">${last}</td>`
      + `<td class="col-result c-wide">${valueHtml(table.v[row], format, kind, measure)}</td>`
      + (showCountry ? `<td class="col-country c-wide">${country.html}</td>` : '')
      + '</tr>';
    const person = file.persons[entry.person];
    return { html, text: lazyText(() => [person[1], person[0], country.name, country.id, country.key]) };
  });

  const notes = [];
  if (rows.length) {
    notes.push(`Counted from the day a record counts until the day a better one does, up to ${formatMedium(state.day)}. `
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
    empty: firstResultsNote(eventMeta, region, table && table.n ? table.d[0] : null, regionWho(region)),
    status: () => (board.length
      ? `${people(board.length)} have been number one. Longest: ${file.persons[board[0].person][1]}, ${plural(board[0].days, 'day')}.`
      : 'no results yet.'),
  };
}

// ───────────────────────── view: days in the top N ─────────────────────────

const TENURE_ROWS = 100;      // a list this long is shown at first; hundreds of people have been in a busy top 100
const QUIET_YEARS = 10;       // a spell without one new result that is worth a remark (1982 to 2003, above all)

function buildTenure(ctx) {
  const { eventMeta, region, file, table } = ctx;
  const topN = meta.topN;
  const showCountry = region.level !== 'country';
  const board = table ? daysInTopN(table, state.day, topN) : [];
  const most = board.length ? Math.max(1, board[0].days) : 1;
  const still = `still top ${topN}`;

  const head = '<tr>'
    + headCell('col-rank', '#')
    + headCell('col-name', 'Name')
    + headCell('col-days col-num', `<span class="h-wide">Days in the top ${topN}</span><span class="h-narrow">Days</span>`)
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
      return `<tr${entry.current ? ' class="is-current"' : ''}>`
        + `<td class="col-rank"><span class="rank">${place}</span></td>`
        + `<td class="col-name">${personHtml(file, entry.person)}`
        + `<div class="sub">${showCountry ? `${countryInfo().html} · ` : ''}best place ${entry.bestRank}</div>`
        + `<div class="sub">${plural(entry.stays, 'stretch', 'stretches')} · ${first} – ${last ?? still}</div></td>`
        + `<td class="col-days col-num"><span class="value">${number(entry.days)}</span></td>`
        + `<td class="col-bar c-wide">${barHtml(entry.days / most)}</td>`
        + `<td class="col-count col-num c-wide">${entry.stays}</td>`
        + `<td class="col-date c-wide nowrap">${first}</td>`
        + `<td class="col-date c-wide nowrap">${last ?? `<strong>${still}</strong>`}</td>`
        + `<td class="col-count col-num c-wide" title="First reached on ${esc(formatMedium(entry.bestDay))}">${entry.bestRank}</td>`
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
    notes.push(`Counted from the day a result puts somebody into the top ${topN} until the day they drop out of it, `
      + `up to ${formatMedium(state.day)}. Whoever shares ${ordinal(topN)} place is in; coming back later starts a new stretch.`);
    const quiet = longestGap(table, state.day);
    if (quiet && quiet.days >= QUIET_YEARS * 365) {
      notes.push(`Nothing new reached this list between ${formatMedium(quiet.from)} and ${formatMedium(quiet.to)}, `
        + `so everybody on it kept their place for those ${Math.floor(quiet.days / 365.25)} years.`);
    }
    if (eventMeta.retired && state.day > eventMeta.lastResultDay) {
      notes.push(`${eventMeta.name} is no longer an official event: its last top ${topN} stands for good, and the days of those in it keep counting.`);
    }
  }
  return {
    title: `${region.level === 'world' ? 'World' : region.name}: days in the top ${topN}`,
    head,
    rows,
    notes,
    key: board.some((entry) => entry.current) ? [keyMark(`in the top ${topN} on the chosen date`)] : [],
    measure: newMeasure(),
    noun: 'people',
    limit: TENURE_ROWS,
    listKey: `tenure|${state.event}|${state.region}|${state.type}`,
    empty: firstResultsNote(eventMeta, region, table && table.n ? table.d[0] : null, regionWho(region)),
    status: () => (board.length
      ? `${people(board.length)} have been in the top ${topN}. Longest: ${file.persons[board[0].person][1]}, ${plural(board[0].days, 'day')}.`
      : 'no results yet.'),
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

/** The files the countries view needs: every record of the event plus the ranking the places are counted in. */
function countriesSources(region, mainEntry) {
  const scopeKey = region.level === 'country' ? (regionInfo.has(region.continent) ? region.continent : 'world') : region.key;
  return {
    scope: regionInfo.get(scopeKey),
    recordsEntry: getFile(state.event, 'records'),
    scopeEntry: scopeKey === region.key ? mainEntry : getFile(state.event, scopeKey),
  };
}

function buildCountries(ctx, sources) {
  const { eventMeta, region } = ctx;
  const kind = state.type;
  const { format } = eventMeta;
  const topN = meta.topN;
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
      `<span class="h-wide">In the ${esc(listName)} top ${topN}</span><span class="h-narrow">In top ${topN}</span>`)}</th>`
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
    const holders = record.rows.map((row) => personHtml(recordsFile, recordsTable.p[row])).join(', ');
    const names = record.rows.map((row) => recordsFile.persons[recordsTable.p[row]]);
    const html = `<tr${key === state.region ? ' class="is-current"' : ''}>`
      + `<td class="col-rank"><span class="rank">${state.sort === 'count' && !count ? '' : item.place}</span></td>`
      + `<td class="col-name">${regionButton(key, info.name)}`
      + `<div class="sub">${holders} · <span class="nowrap">${esc(formatMedium(record.since))}</span></div></td>`
      + `<td class="col-result">${valueHtml(record.value, format, kind, measure)}</td>`
      + `<td class="col-holder c-wide">${holders}</td>`
      + `<td class="col-date c-wide nowrap">${esc(formatMedium(record.since))}</td>`
      + `<td class="col-count col-num">${count || '<span class="muted">–</span>'}</td>`
      + `<td class="col-bar c-wide">${count ? barHtml(count / Math.max(1, scopeRanking.length)) : ''}</td>`
      + `<td class="col-place col-num c-wide">${bestPlace === null ? '<span class="muted">–</span>' : `#${bestPlace}`}</td>`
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
    notes.push(`${plural(countries.length, 'country', 'countries')} had an official ${kindWord(kind)} by ${formatMedium(state.day)}. `
      + `${state.sort === 'count' ? `Numbered by the people they have in the ${listName} top ${topN}` : 'Numbered by record'}; `
      + `the top ${topN} column counts the people each one has in the ${listName} top ${topN}. Pick a region to open its own top ${topN}.`);
  }
  const firstDay = recordsTable && recordsTable.n ? recordsTable.d[0] : null;
  return {
    title: scope.level === 'world' ? 'Continents and countries' : `Countries of ${scope.name}`,
    head,
    rows,
    notes,
    key: [...continents, ...countries].some((item) => item.key === state.region) ? [keyMark(`${region.name}, the selected region`)] : [],
    measure,
    columns: 8,
    noun: 'regions',
    empty: firstResultsNote(eventMeta, regionInfo.get('world'), firstDay, ''),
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

function renderFigures(ctx) {
  const { eventMeta, region, file, table, ranking, previous, compare } = ctx;
  if (!ranking.length) {
    setHtml(dom.figures, '');
    dom.figures.hidden = true;
    return;
  }
  const { format } = eventMeta;
  const kind = state.type;
  const topN = meta.topN;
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
    figure(full ? `${ordinal(topN)} place` : 'Last place', formatResult(valueOf(lastEntry), format, kind),
      full ? `the mark for the top ${topN}` : `${people(ranking.length)} ranked`, lastChange),
  ];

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
      return `<span class="nowrap">${esc(info[0])} ${item.count}</span>`;
    }).join(', ');
    items.push(figure('Countries in the list', String(breakdown.length), top));
  }

  let oldest = ranking[0];
  for (const entry of ranking) if (entry.row < oldest.row) oldest = entry;
  items.push(figure('Oldest result in the list', formatMonth(table.d[oldest.row]),
    `${esc(nameOf(oldest))}, ${esc(formatResult(valueOf(oldest), format, kind))}`));

  setHtml(dom.figures, items.join(''));
  dom.figures.hidden = false;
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
  setAvailable(dom.stepBack, state.day > minDay);
  setAvailable(dom.stepForward, state.day < maxDay);
  setAvailable(dom.latest, state.day < maxDay);
  for (const tab of dom.tabs) {
    const selected = tab.dataset.view === state.view;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (!selected) continue;
    dom.panel.setAttribute('aria-labelledby', tab.id);
    if (syncedView !== state.view) {
      // On a narrow screen the row of tabs scrolls sideways: bring the selected one into it (the page itself stays put).
      syncedView = state.view;
      const strip = tab.parentElement;
      if (strip.scrollWidth > strip.clientWidth) {
        strip.scrollLeft = Math.max(0, tab.offsetLeft - strip.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2);
      }
    }
  }
  dom.compareWrap.hidden = state.view !== 'ranking';
  dom.search.placeholder = FILTER_HINTS[state.view];
}

const memo = { rankKey: '', ranking: [], previousKey: '', previous: null, previousRanks: null, viewKey: '', result: null };
let failureShown = false;
let syncedView = '';          // the view whose tab was last brought into sight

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
  failureShown = true;
  setBusy(false);
  memo.viewKey = '';
  setHtml(dom.body, '');
  dom.tableWrap.hidden = true;
  dom.notice.hidden = true;
  dom.key.hidden = true;
  setHtml(dom.empty, '<p class="empty-title">This part of the data could not be loaded</p>');
  dom.empty.hidden = false;
  clearTimeout(statusTimer);
  setText(dom.status, '');          // the alert speaks for itself; nothing stale may be read out after it
  showAlert(loadErrorMessage(entry.error), () => {
    files.delete(entry.id);
    dom.alert.hidden = true;
    render();
  });
}

function render() {
  if (!meta) return;
  try {
    renderNow();
  } catch (error) {
    // A fault in one view must not leave a half-drawn page behind without a word.
    console.error(error);
    stopPlaying();
    setBusy(false);
    showAlert(`This view could not be drawn (${error?.message || error}).`, () => location.reload());
  }
}

function renderNow() {
  const eventMeta = eventsById.get(state.event);
  const region = regionInfo.get(state.region);
  syncControls(eventMeta);
  setText(dom.title, `${eventMeta.name} · ${state.type === 'average' ? 'Average' : 'Single'} · ${region.name}`);
  setText(dom.dateLine, formatLong(state.day));
  timeline.setCursor(state.day);
  scheduleUrlSync();

  const mainEntry = getFile(state.event, state.region);
  if (mainEntry.status === 'error') {
    // The chart on screen belongs to another list as well: take it away rather than leave it under the new heading.
    timelineKey = '';
    clearTimeline(`${region.name}: the data for this chart could not be loaded`);
    setHtml(dom.legend, '');
    dom.figures.hidden = true;
    showFailure(mainEntry);
    return;
  }
  if (mainEntry.status === 'loading') {
    setBusy(true);      // keep what is on screen (dimmed) until the file arrives
    return;
  }
  const file = mainEntry.data;
  const table = file[state.type];

  const nextTimelineKey = `${state.event}|${state.region}|${state.type}|${file.uid}`;
  if (nextTimelineKey !== timelineKey) {
    timelineKey = nextTimelineKey;
    refreshTimeline(eventMeta, region, table);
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
    memo.ranking = rankingAt(table, file.persons.length, state.day, meta.topN);
  }
  const previousKey = `${nextTimelineKey}|${compareEnd}`;
  if (previousKey !== memo.previousKey) {
    memo.previousKey = previousKey;
    memo.previous = compareDay != null ? rankingAt(table, file.persons.length, compareDay, meta.topN) : null;
    memo.previousRanks = memo.previous ? new Map(memo.previous.map((entry) => [table.p[entry.row], entry.rank])) : null;
  }
  const ctx = {
    eventMeta, region, file, table, compare, compareDay,
    ranking: memo.ranking, previous: memo.previous, previousRanks: memo.previousRanks,
  };
  renderFigures(ctx);

  // The selected view. Every view is rebuilt only when something it shows has changed.
  let viewKey;
  let build;
  if (state.view === 'countries') {
    const sources = countriesSources(region, mainEntry);
    const failed = [sources.recordsEntry, sources.scopeEntry].find((entry) => entry.status === 'error');
    if (failed) {
      showFailure(failed);
      return;
    }
    if (sources.recordsEntry.status === 'loading' || sources.scopeEntry.status === 'loading') {
      setBusy(true, false);       // the chart above is already the right one
      return;
    }
    const recordsTable = sources.recordsEntry.data[state.type];
    const scopeTable = sources.scopeEntry.data[state.type];
    viewKey = ['countries', state.event, state.type, state.region, state.sort, sources.recordsEntry.data.uid, sources.scopeEntry.data.uid,
      recordsTable ? countThrough(recordsTable.d, state.day) : 0, scopeTable ? countThrough(scopeTable.d, state.day) : 0].join('|');
    build = () => buildCountries(ctx, sources);
  } else if (state.view === 'records') {
    viewKey = `records|${nextTimelineKey}|${state.day}`;
    build = () => buildRecords(ctx);
  } else if (state.view === 'leaders') {
    viewKey = `leaders|${nextTimelineKey}|${state.day}`;
    build = () => buildLeaders(ctx);
  } else if (state.view === 'tenure') {
    viewKey = `tenure|${nextTimelineKey}|${state.day}`;
    build = () => buildTenure(ctx);
  } else {
    viewKey = `ranking|${rankKey}|${compareEnd}|${state.compare}`;
    build = () => buildRanking(ctx);
  }
  if (viewKey !== memo.viewKey || !memo.result) {
    memo.viewKey = viewKey;
    memo.result = build();
  }
  setBusy(false);
  if (failureShown) {
    failureShown = false;
    dom.alert.hidden = true;
  }
  scheduleStatus(eventMeta, region, memo.result, applyView(memo.result));
}

const KEY_LINKS = 'Names and competitions link to the WCA website and open in a new tab';

/**
 * Put a built view on screen: filter its rows, then head, body, notes and the empty state.
 * Returns { shown, matched }: the rows on screen, and the rows that pass the filter (more when the list is cut short).
 */
function applyView(result) {
  setText(dom.panelTitle, result.title);
  const words = queryWords(state.query);
  const columns = result.columns || 12;
  // A view with a `limit` shows that many rows until its "show all" button is used (see longList).
  const cut = Boolean(result.limit) && longList !== result.listKey;
  const limit = cut ? result.limit : Infinity;
  let html = '';
  let shown = 0;
  let held = 0;           // rows that match but are beyond the limit
  let group = '';
  for (const row of result.rows) {
    if (words.length) {
      const text = row.text();
      if (!words.every((word) => text.includes(word))) continue;
    }
    if (shown >= limit) {
      held++;
      continue;
    }
    if (row.group && row.group !== group) {
      group = row.group;
      html += `<tr class="group-row"><th scope="colgroup" colspan="${columns}">${esc(group)}</th></tr>`;
    }
    html += typeof row.html === 'function' ? row.html() : row.html;
    shown++;
  }
  if (held) {
    html += `<tr class="more-row"><td colspan="${columns}"><button type="button" class="link-button" data-list="all">`
      + `Show all ${number(shown + held)} ${words.length ? 'matches' : result.noun}</button></td></tr>`;
  } else if (result.limit && !cut && shown > result.limit) {
    html += `<tr class="more-row"><td colspan="${columns}"><button type="button" class="link-button" data-list="short">`
      + `Show only the first ${result.limit}</button></td></tr>`;
  }
  setHtml(dom.head, result.head);
  setHtml(dom.body, html);
  dom.table.dataset.view = state.view;
  // Widths (in digits) of the result and solve boxes, so that both line up as columns.
  dom.table.style.setProperty('--value-ch', String(result.measure.value));
  dom.table.style.setProperty('--solve-ch', String(result.measure.solve));
  dom.tableWrap.hidden = shown === 0;
  const keyHtml = shown > 0 ? [...result.key, KEY_LINKS].map((item) => `<span class="key-item">${item}</span>`).join('') : '';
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

  const notes = [];
  if (words.length && shown > 0) {
    notes.push(held
      ? `${number(shown + held)} of ${number(result.rows.length)} ${result.noun} match; the first ${shown} are shown.`
      : `Showing ${number(shown)} of ${number(result.rows.length)} ${result.noun}.`);
  } else if (held) {
    notes.push(`The first ${shown} of ${number(result.rows.length)} ${result.noun} are shown; the filter looks through all of them.`);
  }
  if (result.rows.length) {
    notes.push(...result.notes);
    const waiting = pendingCompetitions(state.day);
    if (waiting) notes.push(waiting);
  }
  const noteText = notes.join(' ');
  setText(dom.notice, noteText);
  dom.notice.hidden = !noteText;
  return { shown, matched: shown + held };
}

// What a screen reader is told after the view has changed (the region is polite and waits for a pause).
let statusTimer = 0;
function scheduleStatus(eventMeta, region, result, { shown, matched }) {
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    const query = state.query.trim();
    const total = number(result.rows.length);
    let filtered = '';
    if (query && result.rows.length) {
      if (!shown) filtered = ` Filter “${query}”: nothing matches.`;
      else if (matched > shown) filtered = ` Filter “${query}”: ${number(matched)} of ${total} ${result.noun} match; the first ${shown} are shown.`;
      else filtered = ` Filter “${query}”: ${number(shown)} of ${total} ${result.noun} shown.`;
    } else if (matched > shown) {
      filtered = ` The first ${shown} are shown.`;
    }
    setText(dom.status, `${eventMeta.name} ${kindWord(state.type)}, ${region.name}, ${formatLong(state.day)}: ${result.status()}${filtered}`);
  }, 800);
}

// ───────────────────────── wiring ─────────────────────────

const timeline = createTimeline(dom.timeline, {
  onPick: (day) => {
    stopPlaying();
    setDay(day);
    return state.day;         // the day that was accepted (the chart keeps its cursor in step with it)
  },
  bigStep: (day, direction) => addStep(day, state.stepUnit, direction),
  limits: () => [minDay, maxDay],
  formatDay: formatMedium,
  formatDayLong: formatLong,
});

const THEME_COLORS = { light: '#ffffff', dark: '#191919' };
const systemTheme = () => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const currentTheme = () => document.documentElement.dataset.theme || systemTheme();

function syncThemeButton() {
  dom.theme.textContent = currentTheme() === 'dark' ? 'Light mode' : 'Dark mode';
  // The colour of the browser's own bars follows a theme that was chosen by hand as well.
  const forced = document.documentElement.dataset.theme;
  for (const tag of document.querySelectorAll('meta[name="theme-color"]')) {
    const own = /dark/.test(tag.getAttribute('media') || '') ? 'dark' : 'light';
    tag.setAttribute('content', THEME_COLORS[forced || own]);
  }
}

/** Load the icon font after the page has been drawn, so that a slow or blocked CDN cannot hold the page up. */
function loadIconFont() {
  // Reveal the icons only once the font has really arrived (until then the event buttons show their names alone).
  const checkIcons = () => {
    if (!document.fonts?.load) return;
    document.fonts.load('16px cubing-icons')
      .then((faces) => {
        if (faces.length) document.documentElement.classList.add('icons-ready');
      })
      .catch(() => {});
  };
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ICON_STYLESHEET;
  link.addEventListener('load', checkIcons);
  // In front of the page's own stylesheet, so that the page's rules keep the last word.
  const own = document.querySelector('link[rel="stylesheet"]');
  document.head.insertBefore(link, own);
}

// The date field holds something typed that the page has not taken over (a half-typed or unreachable date).
let dateTyped = false;

function wireControls() {
  dom.events.addEventListener('change', (event) => {
    if (event.target.name === 'event') setEvent(event.target.value);
  });
  // Warm the cache as soon as somebody reaches for another event.
  dom.events.addEventListener('pointerover', (event) => {
    const input = event.target.closest?.('.event')?.querySelector('input');
    if (input && meta && input.value !== state.event) getFile(input.value, state.region);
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

  // Typing in the date field: the page follows along as soon as the field holds a real, reachable date.
  // Until then the field is left alone - browsers report every key press, and writing a value back into
  // a date field throws away the digits typed so far (a year could never be typed).
  dom.date.addEventListener('input', () => {
    if (!meta) return;
    stopPlaying();
    const typed = readTypedDate(dom.date.value, minDay, maxDay);
    dateTyped = typed.day == null;
    if (typed.day != null) setDay(typed.day, true);
  });
  // Leaving the field (or Enter) settles what is still open: a date out of range becomes the nearest reachable
  // one, anything else falls back to the day on screen. A value the page has already taken over, or that
  // nobody typed, is never read back - it may be older than what the chart or the buttons chose since.
  const commitDate = () => {
    if (!meta) return;
    if (dateTyped) {
      dateTyped = false;
      const typed = readTypedDate(dom.date.value, minDay, maxDay);
      if (typed.settle != null) setDay(typed.settle, true);
    }
    const iso = dayToISO(state.day);
    if (dom.date.value !== iso) dom.date.value = iso;
  };
  dom.date.addEventListener('blur', commitDate);
  dom.date.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') commitDate();
  });

  const step = (direction) => {
    if (!meta) return;
    stopPlaying();
    setDay(addStep(state.day, state.stepUnit, direction));      // at either end of time this changes nothing
  };
  dom.stepBack.addEventListener('click', () => step(-1));
  dom.stepForward.addEventListener('click', () => step(1));
  dom.stepUnit.addEventListener('change', () => {
    state.stepUnit = dom.stepUnit.value;
    const unit = dom.stepUnit.selectedOptions[0]?.textContent.replace(/^1\s+/, '') || 'step';
    dom.stepBack.setAttribute('aria-label', `Go back one ${unit}`);
    dom.stepForward.setAttribute('aria-label', `Go forward one ${unit}`);
  });
  dom.stepUnit.dispatchEvent(new Event('change'));
  dom.latest.addEventListener('click', () => {
    if (!meta) return;
    stopPlaying();
    setDay(maxDay);
  });

  dom.play.addEventListener('click', () => (playing ? stopPlaying() : startPlaying()));
  dom.speed.addEventListener('click', () => {
    speedIndex = (speedIndex + 1) % PLAY_SPEEDS.length;
    dom.speed.textContent = `${PLAY_SPEEDS[speedIndex]}×`;
    dom.speed.setAttribute('aria-label', `Playback speed: ${PLAY_SPEEDS[speedIndex]} times`);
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
    scheduleRender();
  });
  dom.compare.addEventListener('change', () => {
    state.compare = Object.hasOwn(COMPARE, dom.compare.value) ? dom.compare.value : 'off';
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
    const target = event.target.closest?.('[data-day], [data-region], [data-sort], [data-clear-search], [data-list]');
    if (!target || !meta) return;
    if (target.hasAttribute('data-list')) {
      // "Show all" at the end of a long list, and its way back.
      const all = target.getAttribute('data-list') === 'all';
      const from = memo.result?.limit || 0;
      if (all) stopPlaying();       // while history plays the list is kept short; whoever asks for all of it wants to read
      longList = all ? memo.result?.listKey || '' : '';
      render();
      // The button is gone now: go on at the first of the rows that were added, or back at the top of the list.
      const next = all ? dom.body.rows[from]?.querySelector('a, button') : null;
      if (next) next.focus();
      else {
        dom.panel.scrollIntoView({ block: 'start' });
        dom.tabs.find((tab) => tab.dataset.view === state.view)?.focus({ preventScroll: true });
      }
    } else if (target.hasAttribute('data-clear-search')) {
      dom.search.value = '';
      state.query = '';
      scheduleRender();
      dom.search.focus();
    } else if (target.hasAttribute('data-region')) {
      // Opening a region from the list of countries leads to its ranking; elsewhere the view stays.
      const key = target.getAttribute('data-region');
      if (!regionInfo.has(key)) return;
      stopPlaying();
      state.region = key;
      if (state.view === 'countries') state.view = 'ranking';
      if (state.query) {
        state.query = '';
        dom.search.value = '';
      }
      render();
      dom.results.scrollIntoView({ block: 'start' });
      dom.results.focus({ preventScroll: true });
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
        setDay(day);
      }
    }
  });

  dom.theme.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    // Switching back to what the system uses anyway means "follow the system" again, not a fixed choice.
    const fixed = next !== systemTheme();
    if (fixed) document.documentElement.dataset.theme = next;
    else delete document.documentElement.dataset.theme;
    try {
      if (fixed) localStorage.setItem('ctm-theme', next);
      else localStorage.removeItem('ctm-theme');
    } catch { /* not saved, still applied */ }
    syncThemeButton();
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', syncThemeButton);
  syncThemeButton();
}

// js/theme.js shows a message when this module never gets this far.
document.documentElement.dataset.app = 'started';
boot().catch((error) => {
  console.error(error);
  showStartFailure(`The page could not start (${error?.message || error}).`);
});
