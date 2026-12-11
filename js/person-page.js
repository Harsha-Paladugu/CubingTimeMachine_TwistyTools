// Cubing Time Machine – user interface of the competitor profiles (person.html).
// Looks somebody up by name or WCA id, loads the file their profile is in and shows their personal bests
// as they stood on any day, with the place each of them had in the country, the continent and the world.
//   js/person.js   reads the files of the profiles and answers what a profile shows
//   js/lookup.js   the place of a result on a day, from the everyone file of its event
//   this file      wires both to the document, the network and the history of the browser

import { number, plural, splitName } from './text.js';
import { formatResult } from './format.js';
import { isoToDay, dayToISO, addMonths, formatLong, formatMedium } from './dates.js';
import { prepareEveryone, membersOf, placeOf } from './lookup.js';
import {
  WCA_ID, bucketOf, bucketUrl, findUrl, wordsOf, wordKey, idPrefix, prepareBucket, prepareFind, searchFind,
  countryAt, competitionsBy, profileAt,
} from './person.js';
import {
  WCA, esc, ICON_CLASS, ICON_EVENTS, loadIconFont, wireThemeSwitch, startPage,
  fetchJson, checkMeta, dataVersion, loadErrorMessage, showAlert, exportDayOf, fillExportDate,
} from './site.js';

const MATCHES = 10;           // matches of a search that are shown at first ...
const MORE = 30;              // ... and how many "Show more" adds
const TYPING_MS = 150;        // typing has to pause this long before a search starts
const WORKERS = 4;            // everyone files that are loaded at the same time
const START_TITLE = 'Cubing Time Machine – competitor profiles on any day';

const $ = (id) => document.getElementById(id);
const dom = {
  skipLink: document.querySelector('.skip-link'),
  alert: $('alert'),
  finder: $('finder'),
  finderInput: $('finder-input'),
  finderNote: $('finder-note'),
  finderList: $('finder-list'),
  finderMoreLine: $('finder-more-line'),
  finderMore: $('finder-more'),
  dateField: $('date-field'),
  date: $('date'),
  noProfiles: $('no-profiles'),
  results: $('results'),
  title: $('results-title'),
  place: $('results-place'),
  asOf: $('results-asof'),
  sheetAlert: $('sheet-alert'),
  panel: $('panel'),
  tableWrap: document.querySelector('#panel .table-wrap'),
  head: $('table-head'),
  body: $('table-body'),
  key: $('key'),
  empty: $('empty'),
  status: $('status'),
  about: document.querySelector('.about'),
  dataNote: $('data-note'),
  attributionDate: $('attribution-date'),
  theme: $('theme-toggle'),
};

// What is asked for; the address says the same: ?id=2009ZEMD01&date=2015-03-14 (no date: the newest day).
const state = { id: '', day: null };
let meta = null;
let version = '';
let eventsById = new Map();
let longest = 0;              // the longest list the rankings page can show

const dayNow = () => (state.day === null ? meta.lastDay : Math.min(meta.lastDay, Math.max(meta.firstDay, state.day)));
const reasonOf = (error) => (error && error.status ? `HTTP ${error.status}` : 'no answer from the server');
const countryOf = (id) => (meta.countries && Object.hasOwn(meta.countries, id) ? meta.countries[id] : [id, '', '']);

// ───────────────────────── files ─────────────────────────

// Every file is asked for once and kept; a failed request is forgotten, so that the next try asks again.
const kept = new Map();
function load(url, prepare) {
  if (!kept.has(url)) {
    const promise = fetchJson(url).then(prepare);
    promise.catch(() => kept.delete(url));
    kept.set(url, promise);
  }
  return kept.get(url);
}
const getBucket = (key) => load(bucketUrl(key, version), (raw) => prepareBucket(raw, key));
const getFind = (key) => load(findUrl(key, version), (raw) => prepareFind(raw, key));
const getEveryone = (event, kind) => load(`data/${event}/everyone.${kind}.json?v=${version}`,
  (raw) => ({ everyone: prepareEveryone(raw), members: new Map() }));

// ───────────────────────── address ─────────────────────────

function readAddress() {
  const params = new URLSearchParams(location.search);
  state.id = (params.get('id') || '').trim().toUpperCase().slice(0, 20);
  state.day = isoToDay(params.get('date'));
}

function writeAddress(push = false) {
  const params = new URLSearchParams();
  if (state.id) {
    params.set('id', state.id);
    if (meta && dayNow() < meta.lastDay) params.set('date', dayToISO(dayNow()));
  }
  const query = params.toString();
  try {
    history[push ? 'pushState' : 'replaceState'](null, '', `${location.pathname}${query ? `?${query}` : ''}`);
  } catch { /* browsers limit how often this may be called: the page goes on, only the address lags */ }
}

// ───────────────────────── looking somebody up ─────────────────────────

const finder = { rows: [], shown: MATCHES, mark: 0, note: '', token: 0, timer: 0 };

function drawFinder() {
  dom.finderNote.textContent = finder.note;
  dom.finderNote.hidden = finder.note === '';
  dom.finderList.innerHTML = finder.rows.slice(0, finder.shown).map((row, i) => {
    const [name, local] = splitName(row.name);
    return `<li class="finder-option" role="option" aria-selected="${i === finder.mark}" data-id="${esc(row.id)}">`
      + `<span class="finder-name">${esc(name)}${local ? ` <span class="local-name">${esc(local)}</span>` : ''}</span> `
      + `<span class="finder-place">${esc(countryOf(row.country)[0])}</span> `
      + `<span class="finder-date">${esc(row.id)}</span> `
      + `<span class="finder-people">${esc(plural(row.competitions, 'competition'))}</span></li>`;
  }).join('');
  const left = finder.rows.length - finder.shown;
  dom.finderMoreLine.hidden = left <= 0;
  if (left > 0) dom.finderMore.textContent = `Show ${number(Math.min(MORE, left))} more`;
}

function clearFinder() {
  finder.token++;
  clearTimeout(finder.timer);
  Object.assign(finder, { rows: [], shown: MATCHES, mark: 0, note: '' });
  drawFinder();
}

async function search() {
  const text = dom.finderInput.value.trim();
  const token = ++finder.token;
  const prefix = idPrefix(text);
  const words = wordsOf(text);
  const lead = words.find((word) => word.length >= 2);
  Object.assign(finder, { rows: [], shown: MATCHES, mark: 0 });
  if (!meta || (!prefix && !lead)) {
    finder.note = text === '' ? '' : 'Type at least two letters of a name, or a WCA ID from its year on.';
    drawFinder();
    return;
  }
  let rows = [];
  try {
    if (prefix) {
      // A WCA id: everybody whose id begins that way is in one file.
      const people = await getBucket(bucketOf(prefix));
      rows = Array.from(people.values()).filter((person) => person.id.startsWith(prefix)).map((person) => ({
        id: person.id, name: person.name, country: person.countries[person.countries.length - 1], competitions: person.competitions.length,
      }));
    } else {
      rows = searchFind(await getFind(wordKey(lead)), words);
    }
  } catch (error) {
    if (token !== finder.token) return;
    if (error.status !== 404) {         // a file that does not exist means that nobody is called that
      finder.note = `The names could not be loaded (${reasonOf(error)}). Type again to try once more.`;
      drawFinder();
      return;
    }
  }
  if (token !== finder.token) return;
  finder.rows = rows;
  if (rows.length === 0) finder.note = `Nobody found for “${text}”.`;
  else if (rows.length === 1) finder.note = '1 competitor found.';
  else finder.note = `${number(rows.length)} competitors found${rows.length > MATCHES ? ', those with the most competitions first' : ''}.`;
  drawFinder();
}

function openPerson(id) {
  state.id = id;
  dom.finderInput.value = '';
  clearFinder();
  writeAddress(true);
  render();
  dom.results.scrollIntoView({ block: 'nearest' });
  dom.results.focus({ preventScroll: true });
}

// ───────────────────────── the profile ─────────────────────────

let renderToken = 0;
let shown = null;             // the person whose profile is on screen
let cells = new Map();        // "event kind level" -> the cell of that rank

function eventHtml(id) {
  const icon = ICON_EVENTS.has(id) ? `<span class="cubing-icon ${ICON_CLASS[id] || `event-${id}`}" aria-hidden="true"></span>` : '';
  return `${icon}<span>${esc(eventsById.get(id).name)}</span>`;
}

/** A place as the link to the ranking it is a place in - where the rankings page has a list that long. */
function rankHtml(rank, job, region, day) {
  if (rank > longest) return number(rank);
  const params = new URLSearchParams({ event: job.event, type: job.kind });
  if (region !== 'world') params.set('region', region);
  params.set('date', dayToISO(day));
  if (rank > meta.topN) params.set('top', String(longest));
  return `<a href="index.html?${esc(params.toString())}">${number(rank)}</a>`;
}

function showRanks(job, file, day, regions) {
  for (const [level, region] of regions) {
    const cell = cells.get(`${job.event} ${job.kind} ${level}`);
    if (!cell) continue;
    if (!region) {
      cell.textContent = '';
      continue;
    }
    let members = file.members.get(region);
    if (!members) {
      members = membersOf(file.everyone, meta, region);
      file.members.set(region, members);
    }
    const rank = placeOf(file.everyone, members, day, job.value).better + 1;
    cell.innerHTML = rankHtml(rank, job, region, day);
    if (level === 'wr') {
      const sub = cells.get(`${job.event} ${job.kind} sub`);
      if (sub) sub.innerHTML = `<span class="visually-hidden">world rank </span><span aria-hidden="true">#</span>${number(rank)}`;
    }
  }
}

/** Work out the ranks, a few files at a time, the events in the order of the page. */
async function fillRanks(jobs, token, day, regions) {
  let next = 0;
  const work = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      let file = null;
      try {
        file = await getEveryone(job.event, job.kind);
      } catch { /* this event stays without ranks */ }
      if (token !== renderToken) return;
      if (file) showRanks(job, file, day, regions);
      else for (const [level] of regions) cells.get(`${job.event} ${job.kind} ${level}`)?.replaceChildren();
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, work));
  if (token === renderToken) dom.results.setAttribute('aria-busy', 'false');
}

function draw(token) {
  const person = shown;
  const day = dayNow();
  const rows = profileAt(person, day, meta.events.map((event) => event.id));
  const [name, local] = splitName(person.name);
  const [countryName, countryKey, continentKey] = countryOf(countryAt(person, day));
  const competitions = competitionsBy(person, day);
  const first = person.competitions[0];

  dom.title.innerHTML = `<a href="${WCA}/persons/${encodeURIComponent(person.id)}" target="_blank" rel="noopener">${esc(name)}</a>`
    + (local ? ` <span class="local-name">${esc(local)}</span>` : '');
  dom.place.hidden = false;
  dom.place.textContent = [countryName, person.id, competitions > 0
    ? `${plural(competitions, 'competition')} by then, the first one on ${formatMedium(first)}`
    : `first competition on ${formatMedium(first)}`].join(' · ');
  dom.asOf.textContent = day === meta.lastDay
    ? `Personal bests and ranks as they stand on ${formatLong(day)}, the newest day of the data.`
    : `Personal bests and ranks as they stood on ${formatLong(day)}.`;
  document.title = `${name} on ${formatMedium(day)} – profile · Cubing Time Machine`;
  dom.date.value = dayToISO(day);
  dom.panel.hidden = false;

  dom.empty.hidden = rows.length > 0;
  dom.tableWrap.hidden = rows.length === 0;
  dom.key.hidden = rows.length === 0;
  if (rows.length === 0) {
    dom.empty.innerHTML = `<p class="empty-title">${esc(name)} had not competed yet on ${esc(formatLong(day))}</p>`
      + `<p><button type="button" class="btn" data-day="first">Go to ${esc(formatMedium(first))}, the day of the first results</button></p>`;
    dom.status.textContent = `${name} had not competed yet on ${formatLong(day)}.`;
    return;
  }

  const rankHead = (label, words) => `<th scope="col" class="col-num col-wr c-wide"><abbr title="${words}">${label}</abbr></th>`;
  dom.head.innerHTML = '<tr><th scope="col" class="col-name">Event</th>'
    + rankHead('NR', 'Rank in the country') + rankHead('CR', 'Rank in the continent') + rankHead('WR', 'Rank in the world')
    + '<th scope="col" class="col-num col-result">Single</th><th scope="col" class="col-num col-result">Average</th>'
    + rankHead('WR', 'Rank in the world') + rankHead('CR', 'Rank in the continent') + rankHead('NR', 'Rank in the country')
    + '</tr>';
  const jobs = [];
  const rankCell = (event, kind, level, best) => `<td class="col-num col-wr c-wide"${best ? ` data-cell="${event} ${kind} ${level}"` : ''}></td>`;
  const valueCell = (event, kind, best, format) => (best
    ? `<td class="col-num col-result is-sorted"><span class="value">${esc(formatResult(best.value, format, kind))}</span>`
      + `<div class="since">${esc(formatMedium(best.day))}</div><div class="sub" data-cell="${event} ${kind} sub"></div></td>`
    : '<td class="col-num col-result"></td>');
  dom.body.innerHTML = rows.map(({ event, single, average }) => {
    const info = eventsById.get(event);
    for (const [kind, best] of [['single', single], ['average', average]]) {
      if (best && info.everyone && Object.hasOwn(info.everyone, kind)) jobs.push({ event, kind, value: best.value });
    }
    return `<tr data-key="${esc(event)}"><td class="col-name profile-event">${eventHtml(event)}</td>`
      + rankCell(event, 'single', 'nr', single) + rankCell(event, 'single', 'cr', single) + rankCell(event, 'single', 'wr', single)
      + valueCell(event, 'single', single, info.format) + valueCell(event, 'average', average, info.format)
      + rankCell(event, 'average', 'wr', average) + rankCell(event, 'average', 'cr', average) + rankCell(event, 'average', 'nr', average)
      + '</tr>';
  }).join('');
  cells = new Map(Array.from(dom.body.querySelectorAll('[data-cell]'), (cell) => [cell.dataset.cell, cell]));
  dom.key.innerHTML = '<span class="key-item">Under a result: the day it counts from, the last day of its competition</span>'
    + (jobs.length ? '<span class="key-item">NR, CR, WR: its place in the country, the continent and the world at the end of the day; each one links to that ranking</span>'
      + '<span class="key-item key-compact"><span class="key-symbol">#</span> under a result: its place in the world</span>' : '')
    + '<span class="key-item key-links">The name links to the profile on the WCA website and opens in a new tab</span>';
  dom.status.textContent = `${name} on ${formatLong(day)}: personal bests in ${plural(rows.length, 'event')}.`;

  dom.results.setAttribute('aria-busy', String(jobs.length > 0));
  for (const job of jobs) for (const level of ['nr', 'cr', 'wr']) cells.get(`${job.event} ${job.kind} ${level}`).textContent = '…';
  fillRanks(jobs, token, day, [['nr', countryKey], ['cr', continentKey], ['wr', 'world']]);
}

async function render() {
  const token = ++renderToken;
  const chosen = state.id !== '';
  dom.results.hidden = !chosen;
  dom.skipLink.hidden = !chosen;
  dom.dateField.hidden = !chosen;
  dom.sheetAlert.hidden = true;
  if (!chosen || !meta) {
    shown = null;
    if (!chosen) document.title = START_TITLE;
    return;
  }
  let person = null;
  let failure = null;
  if (WCA_ID.test(state.id)) {
    if (!shown || shown.id !== state.id) dom.title.textContent = state.id;
    try {
      person = (await getBucket(bucketOf(state.id))).get(state.id) || null;
    } catch (error) {
      if (error.status !== 404) failure = error;
    }
    if (token !== renderToken) return;
  }
  shown = person;
  if (person) {
    draw(token);
    return;
  }
  dom.panel.hidden = true;
  dom.dateField.hidden = true;
  dom.place.hidden = true;
  if (failure) {
    dom.title.textContent = state.id;
    dom.asOf.textContent = '';
    showAlert(dom.sheetAlert, `This profile could not be loaded (${reasonOf(failure)}).`, render);
    return;
  }
  dom.title.textContent = 'Competitor not found';
  dom.asOf.textContent = `This data has nobody with the WCA ID “${state.id}”. Look them up by name in the field above.`;
  document.title = 'Competitor not found · Cubing Time Machine';
  dom.status.textContent = 'Competitor not found.';
}

function setDay(day) {
  const within = Math.min(meta.lastDay, Math.max(meta.firstDay, day));
  state.day = within >= meta.lastDay ? null : within;
  writeAddress();
  render();
}

// ───────────────────────── wiring ─────────────────────────

function wire() {
  dom.skipLink.addEventListener('click', (event) => {
    event.preventDefault();
    dom.results.focus();
  });

  dom.finderInput.addEventListener('input', () => {
    clearTimeout(finder.timer);
    finder.timer = setTimeout(search, TYPING_MS);
  });
  dom.finderInput.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const rows = Math.min(finder.rows.length, finder.shown);
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && rows > 0) {
      event.preventDefault();
      finder.mark = (finder.mark + (event.key === 'ArrowDown' ? 1 : rows - 1)) % rows;
      drawFinder();
      dom.finderList.children[finder.mark]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && rows > 0) {
      event.preventDefault();
      openPerson(finder.rows[finder.mark].id);
    } else if (event.key === 'Escape' && dom.finderInput.value !== '') {
      event.preventDefault();
      dom.finderInput.value = '';
      clearFinder();
    }
  });
  // A press on a match must not take the focus out of the field before the click arrives.
  dom.finderList.addEventListener('mousedown', (event) => event.preventDefault());
  dom.finderList.addEventListener('click', (event) => {
    const row = event.target.closest('.finder-option');
    if (row) openPerson(row.dataset.id);
  });
  dom.finderMore.addEventListener('click', () => {
    finder.shown += MORE;
    drawFinder();
  });

  dom.date.addEventListener('change', () => {
    const day = isoToDay(dom.date.value);
    if (!meta) return;
    if (day === null) dom.date.value = dayToISO(dayNow());
    else setDay(day);
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-years], [data-day]');
    if (!button || !meta || !shown) return;
    if (button.hasAttribute('data-years')) setDay(addMonths(dayNow(), 12 * Number(button.dataset.years)));
    else setDay(button.dataset.day === 'first' ? shown.competitions[0] : meta.lastDay);
  });

  window.addEventListener('popstate', () => {
    readAddress();
    render();
  });
  wireThemeSwitch(dom.theme);
}

function showStartFailure(message) {
  meta = null;
  document.documentElement.classList.add('is-broken');
  showAlert(dom.alert, message, () => location.reload());
}

async function boot() {
  wire();
  readAddress();
  try {
    meta = checkMeta(await fetchJson('data/meta.json', true),
      (data) => Number.isInteger(data.firstDay) && Number.isInteger(data.lastDay));
  } catch (error) {
    showStartFailure(loadErrorMessage(error));
    return;
  }
  version = dataVersion(meta);
  eventsById = new Map(meta.events.map((event) => [event.id, event]));
  longest = Number.isInteger(meta.maxTopN) ? meta.maxTopN : meta.topN;
  fillExportDate(dom.attributionDate, meta);

  if (!meta.persons || !(meta.persons.count > 0)) {
    // This copy of the data was built without the profiles: one sentence says so, and nothing is asked for.
    dom.finder.hidden = true;
    dom.results.hidden = true;
    dom.about.hidden = true;
    dom.noProfiles.hidden = false;
    return;
  }
  dom.date.min = dayToISO(meta.firstDay);
  dom.date.max = dayToISO(meta.lastDay);
  const built = exportDayOf(meta);
  dom.dataNote.textContent = `${built === null ? 'Built from the WCA results export' : `Built from the WCA results export of ${formatMedium(built)}`}: `
    + `the profiles of ${number(meta.persons.count)} competitors.`;

  render();
  writeAddress();             // what the address carried besides is gone from here on
  if (dom.finderInput.value.trim() !== '') search();
  loadIconFont();
}

startPage(boot, showStartFailure);
