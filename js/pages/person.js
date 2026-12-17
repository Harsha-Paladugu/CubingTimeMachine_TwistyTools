// Cubing Time Machine – user interface of the competitor profiles (person.html).
// Looks somebody up by name or WCA id, loads the file their profile is in and shows their personal bests
// as they stood on any day, with the place each of them had in the country, the continent and the world.
//   js/core/person.js   reads the files of the profiles and answers what a profile shows
//   js/core/lookup.js   the place of a result on a day, from the everyone file of its event
//   js/core/history.js  what somebody did at their competitions, round by round
//   this file      wires both to the document, the network and the history of the browser

import { number, plural, splitName } from '../core/text.js';
import { formatResult } from '../core/format.js';
import { isoToDay, dayToISO, addMonths, formatLong, formatMedium } from '../core/dates.js';
import { prepareEveryone, membersOf, placeOf, placesAt, crossingDays } from '../core/lookup.js';
import { rankPoints, bestRanks } from '../core/statlib.js';
import { countThrough } from '../core/engine.js';
import { drawChart } from '../ui/plot.js';
import { prepareIndex } from '../core/psych.js';
import { historyUrl, prepareHistory, roundsOf, careerOf } from '../core/history.js';
import { recordsHtml, barriersHtml, sumOfRanksHtml, pastParts } from './person-extras.js';
import {
  WCA_ID, bucketOf, bucketUrl, findUrl, wordsOf, wordKey, idPrefix, prepareBucket, prepareFind, searchFind,
  countryAt, competitionsBy, profileAt,
} from '../core/person.js';
import {
  WCA, esc, SHORT_NAMES, ICON_CLASS, ICON_EVENTS, loadIconFont, wireThemeSwitch, startPage,
  fetchJson, checkMeta, dataVersion, loadErrorMessage, showAlert, exportDayOf, fillExportDate,
} from '../ui/site.js';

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
  panelTitle: $('panel-title'),
  tableWrap: document.querySelector('#panel .table-wrap'),
  head: $('table-head'),
  body: $('table-body'),
  key: $('key'),
  empty: $('empty'),
  career: $('career'),
  careerEvent: $('career-event'),
  careerKind: $('career-kind'),
  careerNote: $('career-note'),
  careerPlot: $('career-plot'),
  careerJumps: $('career-jumps'),
  careerBarriers: $('career-barriers'),
  links: $('results-links'),
  peaks: $('peaks'),
  peaksHead: $('peaks-head'),
  peaksBody: $('peaks-body'),
  honours: $('honours'),
  honoursBody: $('honours-body'),
  allround: $('allround'),
  allroundGo: $('allround-go'),
  allroundNote: $('allround-note'),
  allroundBody: $('allround-body'),
  past: $('past'),
  pastEvent: $('past-event'),
  pastNote: $('past-note'),
  pastLead: $('past-lead'),
  pastBody: $('past-body'),
  pastMoreLine: $('past-more-line'),
  pastMore: $('past-more'),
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
const reasonOf = (error) => (error && error.status ? `HTTP ${error.status}` : 'network error');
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
const getRounds = (key) => load(historyUrl(key, version), (raw) => prepareHistory(raw, key));
const getCompetitions = () => load(`data/competitions/index.json?v=${version}`, prepareIndex);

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
    finder.note = text === '' ? '' : 'Type at least 2 Latin letters of a name, or the start of a WCA ID.';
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
      finder.note = `Could not load the names (${reasonOf(error)}). Type again to retry.`;
      drawFinder();
      return;
    }
  }
  if (token !== finder.token) return;
  finder.rows = rows;
  if (rows.length === 0) finder.note = `No one found for “${text}”.`;
  else if (rows.length === 1) finder.note = '1 competitor found.';
  else finder.note = `${number(rows.length)} competitors found${rows.length > MATCHES && !prefix ? ', most competitions first' : ''}.`;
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
  const name = eventsById.get(id).name;
  // The full name, and the short one for a narrow screen (the stylesheet shows one of the two).
  return `${icon}<span class="event-long">${esc(name)}</span><span class="event-short">${esc(SHORT_NAMES[id] || name)}</span>`;
}

/** A place as the link to the ranking it is a place in - where the rankings page has a list that long. */
function rankHtml(rank, job, region, day) {
  if (rank > longest) return number(rank);
  const params = new URLSearchParams({ event: job.event, type: job.kind });
  if (region !== 'world') params.set('region', region);
  params.set('date', dayToISO(day));
  if (rank > meta.topN) params.set('top', String(longest));
  return `<a href="rankings.html?${esc(params.toString())}">${number(rank)}</a>`;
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
    cell.classList.toggle('is-first', rank === 1);      // the record of the region at the time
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
  // The facts of the WCA profile, as far as the data has them.
  const fact = (label, value) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
  dom.place.hidden = false;
  dom.place.innerHTML = fact('Country', countryName) + fact('WCA ID', person.id)
    + fact('Competitions', number(competitions)) + fact('First competition', formatMedium(first));
  dom.asOf.hidden = true;
  // The ways from here to the statistics that start from one person.
  dom.links.hidden = false;
  dom.links.innerHTML = `<a href="versus.html?a=${encodeURIComponent(person.id)}">Compare with someone</a> · `
    + `<a href="whatif.html?id=${encodeURIComponent(person.id)}">Current bests in past rankings</a>`;
  dom.panelTitle.textContent = day === meta.lastDay ? 'Current Personal Records' : `Personal Records on ${formatLong(day)}`;
  document.title = `${name} on ${formatMedium(day)} – profile · Cubing Time Machine`;
  dom.date.value = dayToISO(day);
  dom.panel.hidden = false;

  dom.empty.hidden = rows.length > 0;
  dom.tableWrap.hidden = rows.length === 0;
  dom.key.hidden = rows.length === 0;
  if (rows.length === 0) {
    dom.empty.innerHTML = `<p class="empty-title">${esc(name)} had not competed yet on ${esc(formatLong(day))}</p>`
      + `<p><button type="button" class="btn" data-day="first">Go to the first results (${esc(formatMedium(first))})</button></p>`;
    dom.status.textContent = `${name} had not competed yet on ${formatLong(day)}.`;
    dom.career.hidden = true;
    dom.honours.hidden = true;
    dom.peaks.hidden = true;
    dom.allround.hidden = true;
    dom.past.hidden = true;
    return;
  }

  const rankHead = (label, words) => `<th scope="col" class="col-num col-wr"><abbr title="${words}">${label}</abbr></th>`;
  dom.head.innerHTML = '<tr><th scope="col" class="col-name">Event</th>'
    + rankHead('NR', 'National rank') + rankHead('CR', 'Continental rank') + rankHead('WR', 'World rank')
    + '<th scope="col" class="col-num col-result">Single</th><th scope="col" class="col-num col-result">Average</th>'
    + rankHead('WR', 'World rank') + rankHead('CR', 'Continental rank') + rankHead('NR', 'National rank')
    + '</tr>';
  const jobs = [];
  const rankCell = (event, kind, level, best) => `<td class="col-num col-wr"${best ? ` data-cell="${event} ${kind} ${level}"` : ''}></td>`;
  const valueCell = (event, kind, best, format) => (best
    ? `<td class="col-num col-result is-sorted"><span class="value">${esc(formatResult(best.value, format, kind))}</span>`
      + `<div class="since">${esc(formatMedium(best.day))}</div></td>`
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
  dom.key.innerHTML = '<span class="key-item">Under a result: the last day of its competition</span>'
    + (jobs.length ? '<span class="key-item">NR, CR, WR: rank in the country, continent and world, with links to those rankings</span>' : '')
    + '<span class="key-item key-links">The name opens the WCA profile in a new tab</span>';
  dom.status.textContent = `${name} on ${formatLong(day)}: personal bests in ${plural(rows.length, 'event')}.`;

  dom.results.setAttribute('aria-busy', String(jobs.length > 0));
  for (const job of jobs) for (const level of ['nr', 'cr', 'wr']) cells.get(`${job.event} ${job.kind} ${level}`).textContent = '…';
  drawPeaks(jobs);
  fillRanks(jobs, token, day, [['nr', countryKey], ['cr', continentKey], ['wr', 'world']]).then(() => fillPeaks(person, jobs, token, day));
  showCareer(person);
  showHonours(person, day, token, ['world', continentKey, countryKey]);
  showPast(person, token);
}

// ───────────────────────── best ranks ─────────────────────────

const LEVELS = [['wr', 'world rank'], ['cr', 'continental rank'], ['nr', 'national rank']];
let peakCells = new Map();    // "event kind level" -> the cell of that best rank

/** The table of the best ranks, without its figures: they arrive event by event (fillPeaks). */
function drawPeaks(jobs) {
  dom.peaks.hidden = jobs.length === 0;
  const asked = new Set(jobs.map((job) => `${job.event} ${job.kind}`));
  const kinds = [['single', 'Single'], ['average', 'Average']];
  const gap = (kind, level) => (kind === 'average' && level === 'wr' ? ' col-gap' : '');
  dom.peaksHead.innerHTML = `<tr><th scope="col" class="col-name">Event</th>${kinds.map(([kind, label]) => LEVELS.map(([level, words]) => `<th scope="col" `
    + `class="col-num col-wr${gap(kind, level)}">${label} <abbr title="${label} ${words}">${level.toUpperCase()}</abbr></th>`).join('')).join('')}</tr>`;
  dom.peaksBody.innerHTML = [...new Set(jobs.map((job) => job.event))].map((event) => `<tr><td class="col-name profile-event">${eventHtml(event)}</td>`
    + `${kinds.map(([kind]) => LEVELS.map(([level]) => `<td class="col-num col-wr${gap(kind, level)}"`
      + `${asked.has(`${event} ${kind}`) ? ` data-peak="${event} ${kind} ${level}">…` : '>'}</td>`).join('')).join('')}</tr>`).join('');
  peakCells = new Map(Array.from(dom.peaksBody.querySelectorAll('[data-peak]'), (cell) => [cell.dataset.peak, cell]));
}

/** Work out the best ranks. Each event takes a pass over everybody’s bests, so the page gets a breath before each. */
async function fillPeaks(person, jobs, token, day) {
  for (const job of jobs) {
    let file = null;
    try {
      file = await getEveryone(job.event, job.kind);
    } catch { /* this event stays without them */ }
    await new Promise((resolve) => { setTimeout(resolve); });
    if (token !== renderToken) return;
    const points = file ? rankPoints(person, person.bests[job.event][job.kind === 'single' ? 0 : 1], day) : [];
    const ranks = bestRanks(points, file ? placesAt(file.everyone, meta, points) : { world: [], continent: [], country: [] });
    for (const [level, found] of [['wr', ranks.world], ['cr', ranks.continent], ['nr', ranks.country]]) {
      const cell = peakCells.get(`${job.event} ${job.kind} ${level}`);
      if (!cell) continue;
      cell.classList.toggle('is-first', Boolean(found) && found.rank === 1);
      if (!found) {
        cell.replaceChildren();
        continue;
      }
      // The place leads to the ranking it was a place in: that of the day, and of the region of that day.
      const [countryName, countryKey, continentKey] = countryOf(found.country);
      const region = level === 'wr' ? 'world' : level === 'cr' ? continentKey : countryKey;
      const where = level === 'wr' ? '' : ` in ${level === 'cr' ? (meta.continents && meta.continents[continentKey]) || continentKey : countryName}`;
      cell.title = `With ${formatResult(found.value, eventsById.get(job.event).format, job.kind)}${where}`;
      cell.innerHTML = `${rankHtml(found.rank, job, region, found.day)}<div class="since">${esc(formatMedium(found.day))}</div>`;
    }
  }
}

// ───────────────────────── records and sum of ranks ─────────────────────────

// What js/pages/person-extras.js needs of this page.
const extras = () => ({ meta, version, eventsById, load, getEveryone, eventHtml });
let regionsShown = ['world', '', ''];     // the regions of the person on the day on screen

/** The records of the person by that day (they arrive a moment later), and the offer to work out the sum of ranks. */
function showHonours(person, day, token, regions) {
  regionsShown = regions;
  dom.honours.hidden = false;
  dom.honoursBody.innerHTML = '<p class="notice">Loading…</p>';
  recordsHtml(extras(), person, day, regions).catch(() => '<p class="notice">Could not load the records.</p>').then((html) => {
    if (token === renderToken) dom.honoursBody.innerHTML = html;
  });
  // The sum of ranks is only worked out when it is asked for: it takes the personal bests of every event.
  dom.allround.hidden = !(meta.persons && meta.persons.identities > 0);
  dom.allroundGo.hidden = false;
  dom.allroundNote.textContent = '';
  dom.allroundBody.innerHTML = '';
}

async function workOutSumOfRanks() {
  const token = renderToken;
  dom.allroundGo.hidden = true;
  try {
    const html = await sumOfRanksHtml(extras(), shown, dayNow(), regionsShown, (text) => {
      if (token === renderToken) dom.allroundNote.textContent = text;
    });
    if (token === renderToken) dom.allroundBody.innerHTML = html;
  } catch (error) {
    if (token === renderToken) {
      dom.allroundNote.textContent = `Could not load the sum of ranks (${reasonOf(error)}).`;
      dom.allroundGo.hidden = false;
    }
  }
}

// ───────────────────────── the career ─────────────────────────

let careerKey = '';           // "id event kind" of the chart on the page

/** The chart under the records: the world rank of one event through the whole career, and its biggest jumps. */
async function showCareer(person) {
  dom.career.hidden = false;
  const had = dom.careerEvent.value;
  const events = meta.events.filter((event) => Object.hasOwn(person.bests, event.id) && event.everyone);
  dom.careerEvent.innerHTML = events.map((event) => `<option value="${esc(event.id)}">${esc(event.name)}</option>`).join('');
  if (events.some((event) => event.id === had)) dom.careerEvent.value = had;
  const event = eventsById.get(dom.careerEvent.value);
  const kind = dom.careerKind.value;
  const key = `${person.id} ${event ? event.id : ''} ${kind}`;
  if (key === careerKey) return;
  careerKey = key;
  dom.careerPlot.innerHTML = '';
  dom.careerJumps.innerHTML = '';
  dom.careerBarriers.innerHTML = '';
  const list = event ? person.bests[event.id][kind === 'single' ? 0 : 1] : [];
  if (list.length === 0 || !Object.hasOwn(event.everyone, kind)) {
    dom.careerNote.textContent = event ? `No ${kind} in ${event.name}.` : '';
    return;
  }
  dom.careerNote.textContent = 'Loading…';
  let file = null;
  try {
    file = await getEveryone(event.id, kind);
  } catch { /* said below */ }
  if (key !== careerKey) return;
  if (!file) {
    dom.careerNote.textContent = 'Could not load the ranks.';
    careerKey = '';
    return;
  }
  if (!file.members.has('world')) file.members.set('world', membersOf(file.everyone, meta, 'world'));
  const points = [];
  const jumps = [];
  let before = 0;
  for (let i = 0; i < list.length; i += 2) {
    // While a best stands, its rank only gets worse: by one with everybody who gets better than it.
    const from = list[i];
    const until = i + 2 < list.length ? list[i + 2] - 1 : meta.lastDay;
    const crossing = crossingDays(file.everyone, file.members.get('world'), list[i + 1]);
    const rankOn = (day) => countThrough(crossing, day) + 1;
    if (i > 0 && before > rankOn(from)) jumps.push({ day: from, from: before, to: rankOn(from), value: list[i + 1] });
    points.push([from, rankOn(from)]);
    const steps = Math.min(20, until - from);
    for (let step = 1; step <= steps; step++) {
      const day = from + Math.round((step * (until - from)) / steps);
      points.push([day, rankOn(day)]);
    }
    before = rankOn(until);
  }
  drawChart(dom.careerPlot, { series: [{ name: 'World rank', points }], yLog: true, yFlip: true, yWhole: true, yFormat: number,
    label: `World rank of ${splitName(person.name)[0]} in ${event.name} over time` });
  dom.careerNote.textContent = `${event.name} ${kind}, from the first result to ${formatMedium(meta.lastDay)}. `
    + 'Each step up is a new personal best.' + (jumps.length ? ' Biggest jumps:' : '');
  dom.careerJumps.innerHTML = jumps.sort((x, y) => (y.from - y.to) - (x.from - x.to)).slice(0, 5).map((jump) => `<li>${esc(formatMedium(jump.day))}: `
    + `from ${number(jump.from)} to <strong>${number(jump.to)}</strong> with ${esc(formatResult(jump.value, event.format, kind))}</li>`).join('');
  dom.careerBarriers.innerHTML = barriersHtml(extras(), file, person, event, kind);
}

// ───────────────────────── results by competition ─────────────────────────

// The career on the page: whose it is, their competitions (null until they are loaded), and what of them is shown.
const past = { id: '', visits: null, event: '', all: false };

function drawPast() {
  const parts = pastParts(extras(), past.visits, dayNow(), past);
  dom.pastNote.textContent = '';
  dom.pastEvent.innerHTML = '<option value="">All events</option>'
    + parts.events.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
  dom.pastEvent.value = parts.events.some(([id]) => id === past.event) ? past.event : '';
  dom.pastLead.innerHTML = parts.lead;
  dom.pastBody.innerHTML = parts.body;
  dom.pastMoreLine.hidden = parts.left === 0;
  dom.pastMore.textContent = `Show all ${plural(parts.total, 'competition')}`;
}

/** The competitions under the profile, round by round: loaded once for a person, drawn again for every day. */
async function showPast(person, token) {
  // Only where the data has these files, and the list of competitions that they name their competitions by.
  const there = Boolean(meta.history && meta.history.files > 0 && meta.competitions);
  dom.past.hidden = !there;
  if (!there) return;
  if (past.id !== person.id) Object.assign(past, { id: person.id, visits: null, event: '', all: false });
  if (past.visits) {
    drawPast();
    return;
  }
  dom.pastNote.textContent = 'Loading…';
  dom.pastEvent.innerHTML = '<option value="">All events</option>';
  dom.pastLead.innerHTML = '';
  dom.pastBody.innerHTML = '';
  dom.pastMoreLine.hidden = true;
  let visits = null;
  let stale = false;            // the two files are of different builds: the data was updated in between
  try {
    const [file, index] = await Promise.all([getRounds(bucketOf(person.id)), getCompetitions()]);
    stale = file.competitions !== index.count;
    if (!stale) visits = careerOf(roundsOf(file.people.get(person.id) || '', meta.history), index.competitions);
  } catch { /* said below */ }
  if (token !== renderToken) return;
  if (!visits) {
    dom.pastNote.textContent = stale ? 'The data was updated. Reload the page to see the competitions.'
      : 'Could not load the competitions.';
    return;
  }
  past.visits = visits;
  drawPast();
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
  dom.career.hidden = true;
  dom.honours.hidden = true;
  dom.peaks.hidden = true;
  dom.allround.hidden = true;
  dom.past.hidden = true;
  dom.links.hidden = true;
  dom.dateField.hidden = true;
  dom.place.hidden = true;
  dom.asOf.hidden = false;
  if (failure) {
    dom.title.textContent = state.id;
    dom.asOf.textContent = '';
    showAlert(dom.sheetAlert, `Could not load this profile (${reasonOf(failure)}).`, render);
    return;
  }
  dom.title.textContent = 'Competitor not found';
  dom.asOf.textContent = `No one has the WCA ID “${state.id}”. Search by name above.`;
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

  for (const select of [dom.careerEvent, dom.careerKind]) select.addEventListener('change', () => shown && showCareer(shown));
  dom.allroundGo.addEventListener('click', () => shown && workOutSumOfRanks());
  dom.pastEvent.addEventListener('change', () => {
    Object.assign(past, { event: dom.pastEvent.value, all: false });
    if (past.visits) drawPast();
  });
  dom.pastMore.addEventListener('click', () => {
    past.all = true;
    if (past.visits) drawPast();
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
  dom.dataNote.textContent = `${built === null ? 'From the WCA results export' : `From the WCA results export of ${formatMedium(built)}`}: `
    + `${number(meta.persons.count)} competitors.`;

  render();
  writeAddress();             // what the address carried besides is gone from here on
  if (dom.finderInput.value.trim() !== '') search();
  loadIconFont();
}

startPage(boot, showStartFailure);
