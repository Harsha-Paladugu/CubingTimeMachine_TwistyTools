// Cubing Time Machine – user interface of the competitor profiles (person.html).
// Looks somebody up by name or WCA id, loads the file their profile is in and shows their personal bests
// as they stood on any day, with the place each of them had in the country, the continent and the world.
// Under them stands what their competitions tell, round by round and solve by solve.
//   js/core/person.js   reads the files of the profiles and answers what a profile shows
//   js/core/lookup.js   the place of a result on a day, from the everyone file of its event
//   js/core/history.js  what somebody did at their competitions, round by round, with the solves of every round
//   js/stats/           where an average of many solves stands among everybody's, when that is asked for
//   this file      wires them to the document, the network and the history of the browser

import { number, plural, splitName } from '../core/text.js';
import { formatResult } from '../core/format.js';
import { isoToDay, dayToISO, readTypedDate, addMonths, formatLong, formatMedium } from '../core/dates.js';
import { prepareEveryone, membersOf, placeOf, placesAt, crossingDays } from '../core/lookup.js';
import { rankPoints, bestRanks } from '../core/statlib.js';
import { countThrough } from '../core/engine.js';
import { drawChart, roundTimes } from '../ui/plot.js';
import { prepareIndex } from '../core/psych.js';
import { historyUrl, solvesUrl, staleError, prepareHistory, careerFrom } from '../core/history.js';
import { recapUrl, latestYear, setAt, ownRank, shareText } from '../core/recap.js';
import { Hub } from '../stats/data.js';
import { ranksOf } from '../stats/averages.js';
import {
  eventHtml, recordsHtml, barriersHtml, sumOfRanksHtml, rollingParts, latestParts, byEventHtml, yearsHtml, pastParts,
} from './person-extras.js';
import {
  WCA_ID, bucketOf, bucketUrl, findUrl, wordsOf, wordKey, idPrefix, prepareBucket, prepareFind, searchFind,
  countryAt, competitionsBy, firstResultDay, bestAt, profileAt,
} from '../core/person.js';
import {
  WCA, esc, loadIconFont, wireThemeSwitch, onLeave, startPage,
  fetchJson, checkMeta, dataVersion, loadErrorMessage, showAlert, exportDayOf, fillExportDate,
} from '../ui/site.js';

const MATCHES = 10;           // matches of a search that are shown at first ...
const MORE = 30;              // ... and how many "Show more" adds
const TYPING_MS = 150;        // typing has to pause this long before a search starts
const WORKERS = 4;            // everyone files that are loaded at the same time
const START_TITLE = 'Cubing Time Machine – competitor profiles on any day';
const DOWNLOAD_NOTE = 'Downloads 22 MB for 3x3x3 and 5 to 14 MB for other events.';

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
  rankMode: $('rank-mode'),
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
  peaksKeyOpen: $('peaks-key-open'),
  peaksKeyIn: $('peaks-key-in'),
  honours: $('honours'),
  honoursBody: $('honours-body'),
  rolling: $('rolling'),
  rollingNote: $('rolling-note'),
  rollingMain: $('rolling-main'),
  rollingBody: $('rolling-body'),
  rollingPick: $('rolling-pick'),
  rollingEvent: $('rolling-event'),
  rollingPlot: $('rolling-plot'),
  rollingRanks: $('rolling-ranks'),
  rollingGo: $('rolling-go'),
  rollingGoNote: $('rolling-go-note'),
  allround: $('allround'),
  allroundGo: $('allround-go'),
  allroundNote: $('allround-note'),
  allroundBody: $('allround-body'),
  latest: $('latest'),
  latestLead: $('latest-lead'),
  latestBody: $('latest-body'),
  byevent: $('byevent'),
  byeventBody: $('byevent-body'),
  yearly: $('yearly'),
  yearlyBody: $('yearly-body'),
  past: $('past'),
  pastEvent: $('past-event'),
  pastNote: $('past-note'),
  pastLead: $('past-lead'),
  pastBody: $('past-body'),
  pastMoreLine: $('past-more-line'),
  pastMore: $('past-more'),
  status: $('status'),
  about: document.querySelector('.about'),
  aboutPbs: $('about-pbs'),
  aboutRolling: $('about-rolling'),
  dataNote: $('data-note'),
  attributionDate: $('attribution-date'),
  theme: $('theme-toggle'),
};

// What is asked for; the address says the same: ?id=2009ZEMD01&date=2015-03-14&ranks=share (no date: the newest
// day; no ranks: places).
const state = { id: '', day: null, share: false };
let meta = null;
let version = '';
let eventsById = new Map();
let longest = 0;              // the longest list the rankings page can show

const dayNow = () => (state.day === null ? meta.lastDay : Math.min(meta.lastDay, Math.max(meta.firstDay, state.day)));
const reasonOf = (error) => (error && error.status ? `HTTP ${error.status}` : 'network error');
const countryOf = (id) => (meta.countries && Object.hasOwn(meta.countries, id) ? meta.countries[id] : [id, '', '']);
// The rounds of everybody's competitions are only there with the list of competitions that they name them by.
const hasRounds = () => Boolean(meta.history && meta.history.files > 0 && meta.competitions);

// ───────────────────────── files ─────────────────────────

// Every file is asked for once and kept; a failed request is forgotten, so that the next try asks again.
const kept = new Map();
function load(url, prepare = (raw) => raw) {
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
// The list of the competitions as js/core/psych.js reads it, with the file as it is (`raw`) for the statistics.
const getCompetitions = () => load(`data/competitions/index.json?v=${version}`, (raw) => ({ ...prepareIndex(raw), raw }));

/** A file as its bytes; an answer that is no success rejects with its HTTP status. */
async function fetchBytes(url) {
  const response = await fetch(url);
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status} for ${url}`);
    error.status = response.status;
    throw error;
  }
  return response.arrayBuffer();
}

// A career is kept once it is whole: one that failed, or came without solves the data has, is asked for again.
const careers = new Map();
/**
 * What somebody did at their competitions, round by round: { visits, solves } as careerFrom (js/core/history.js)
 * gives it. `solves` says whether the rounds carry their solves: it is false where the data has none and where
 * their file could not be read. Files of two builds reject with `error.stale`.
 */
function getVisits(person) {
  const { id } = person;
  if (!careers.has(id)) {
    const key = bucketOf(id);
    const promise = Promise.all([
      getRounds(key),
      getCompetitions(),
      meta.history.solves ? fetchBytes(solvesUrl(key, version)).catch(() => null) : null,
    ]).then(([file, index, bytes]) => careerFrom(id, key, file, index, meta.history, bytes));
    const forget = () => {
      if (careers.get(id) === promise) careers.delete(id);
    };
    promise.then((career) => {
      if (meta.history.solves && !career.solves) forget();
    }, forget);
    careers.set(id, promise);
  }
  return careers.get(id);
}

/** The visits of a career that was asked for (`career` is what getVisits gave, or null); null where there are none. */
const visitsOf = (career) => (career ? career.then((found) => found.visits, () => null) : Promise.resolve(null));

// The files of the statistics are opened when a rank among everybody is first asked for; a failure is forgotten.
let hub = null;
function getHub() {
  if (!hub) {
    const promise = Promise.all([load(`data/stats/index.json?v=${version}`), getCompetitions()]).then(([index, competitions]) => {
      if (index.rows !== meta.stats.rows) throw staleError();
      return new Hub({ meta, index, competitions: competitions.raw, fetchBytes: (name) => fetchBytes(`data/stats/${name}.bin?v=${version}`) });
    });
    promise.catch(() => {
      if (hub === promise) hub = null;
    });
    hub = promise;
  }
  return hub;
}

/** What the page says when the statistics could not be had: the HTTP status, or what went wrong. A whole sentence stands as it is. */
function statsFailure(error) {
  if (error && error.status) return `Could not load the statistics (HTTP ${error.status}).`;
  const message = (error && error.message) || 'network error';
  return message.endsWith('.') ? message : `Could not load the statistics (${message}).`;
}

// ───────────────────────── address ─────────────────────────

function readAddress() {
  const params = new URLSearchParams(location.search);
  state.id = (params.get('id') || '').trim().toUpperCase().slice(0, 20);
  state.day = isoToDay(params.get('date'));
  state.share = params.get('ranks') === 'share';
}

function writeAddress(push = false) {
  const params = new URLSearchParams();
  if (state.id) {
    params.set('id', state.id);
    if (meta && dayNow() < meta.lastDay) params.set('date', dayToISO(dayNow()));
    if (state.share) params.set('ranks', 'share');
  }
  const query = params.toString();
  try {
    history[push ? 'pushState' : 'replaceState'](null, '', `${location.pathname}${query ? `?${query}` : ''}`);
  } catch { /* browsers limit how often this may be called: the page goes on, only the address lags */ }
}

// ───────────────────────── looking somebody up ─────────────────────────

// `stale`: the text in the field is newer than the matches listed, and the search for it has not begun.
const finder = { rows: [], shown: MATCHES, mark: 0, note: '', token: 0, timer: 0, stale: false };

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
  Object.assign(finder, { rows: [], shown: MATCHES, mark: 0, note: '', stale: false });
  drawFinder();
}

async function search() {
  const text = dom.finderInput.value.trim();
  const token = ++finder.token;
  const prefix = idPrefix(text);
  const words = wordsOf(text);
  const lead = words.find((word) => word.length >= 2);
  Object.assign(finder, { rows: [], shown: MATCHES, mark: 0, stale: false });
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
let ranks = new Map();        // the same keys -> the rank that cell shows: { rank, total, job, region, day }
let ranked = false;           // whether the table on screen has ranks

/**
 * A place as the link to the ranking it is a place in - where the rankings page has a list that long. With
 * `total`, how many are ranked there, it reads as the share of them where ranks are asked for as shares.
 */
function rankHtml(rank, job, region, day, total = 0) {
  const text = state.share && total > 0 ? esc(shareText(rank, total)) : number(rank);
  if (rank > longest) return text;
  const params = new URLSearchParams({ event: job.event, type: job.kind });
  if (region !== 'world') params.set('region', region);
  params.set('date', dayToISO(day));
  if (rank > meta.topN) params.set('top', String(longest));
  return `<a href="rankings.html?${esc(params.toString())}">${text}</a>`;
}

/** One rank of the personal records into its cell, as a place or as a share. */
function writeRank(cell, { rank, total, job, region, day }) {
  cell.innerHTML = rankHtml(rank, job, region, day, total);
  cell.classList.toggle('is-first', rank === 1);      // the record of the region at the time
}

function showRanks(job, file, day, regions) {
  for (const [level, region] of regions) {
    const key = `${job.event} ${job.kind} ${level}`;
    const cell = cells.get(key);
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
    // Kept with everybody it is a place among, so that it can be written again as a share and as a place.
    const place = placeOf(file.everyone, members, day, job.value);
    ranks.set(key, { rank: place.better + 1, total: place.total, job, region, day });
    writeRank(cell, ranks.get(key));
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

/** The key under the personal records: what stands under a result, and what the ranks are. */
function drawKey() {
  dom.key.innerHTML = '<span class="key-item">Under a result: the last day of its competition</span>'
    + (ranked ? '<span class="key-item">NR, CR, WR: rank in the country, continent and world, with links to those rankings</span>' : '')
    + (ranked && state.share ? '<span class="key-item">2.4%: in the top 2.4% of everybody with a single (or an average) in the event, in that region, by this date</span>' : '')
    + '<span class="key-item key-links">The name opens the WCA profile in a new tab</span>';
}

/**
 * The ways from here to the statistics that start from one person. The recap is that of their latest year by the day.
 * They are written again with every day: a link that has the focus hands it to the one that takes its place.
 */
function drawLinks(person, day) {
  const recap = hasRounds() ? `<a href="${esc(recapUrl(person.id, latestYear(person.competitions, day), day, meta.lastDay, state.share))}">Yearly recap</a> · ` : '';
  const focused = Array.prototype.indexOf.call(dom.links.children, document.activeElement);
  dom.links.hidden = false;
  dom.links.innerHTML = `${recap}<a href="versus.html?a=${encodeURIComponent(person.id)}">Compare with someone</a> · `
    + `<a href="whatif.html?id=${encodeURIComponent(person.id)}">Current bests in past rankings</a>`;
  if (focused >= 0) dom.links.children[focused]?.focus({ preventScroll: true });
}

/** Which of the two ways to read a rank is chosen: places, or shares of everybody ranked. */
function markRankMode() {
  for (const button of dom.rankMode.querySelectorAll('[data-ranks]')) {
    button.setAttribute('aria-pressed', String((button.dataset.ranks === 'share') === state.share));
  }
}

/** Places or shares were chosen: the ranks that are known are written again, with the key and the links that say which. */
function setRankMode(share) {
  if (share === state.share) return;
  state.share = share;
  writeAddress();
  markRankMode();
  for (const [key, found] of ranks) writeRank(cells.get(key), found);
  drawKey();
  drawLinks(shown, dayNow());
  if (!dom.yearly.hidden) drawYearly();
}

function draw(token) {
  const person = shown;
  const day = dayNow();
  const rows = profileAt(person, day, meta.events.map((event) => event.id));
  const [name, local] = splitName(person.name);
  const [countryName, countryKey, continentKey] = countryOf(countryAt(person, day));
  const competitions = competitionsBy(person, day);

  dom.title.innerHTML = `<a href="${WCA}/persons/${encodeURIComponent(person.id)}" target="_blank" rel="noopener">${esc(name)}</a>`
    + (local ? ` <span class="local-name">${esc(local)}</span>` : '');
  // The facts of the WCA profile, as far as the data has them.
  const fact = (label, value) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
  dom.place.hidden = false;
  dom.place.innerHTML = fact('Country', countryName) + fact('WCA ID', person.id)
    + fact('Competitions', number(competitions)) + fact('First competition', formatMedium(person.competitions[0]));
  dom.asOf.hidden = true;
  drawLinks(person, day);
  dom.panelTitle.textContent = day === meta.lastDay ? 'Current Personal Records' : `Personal Records on ${formatLong(day)}`;
  document.title = `${name} on ${formatMedium(day)} – profile · Cubing Time Machine`;
  showDay();
  dom.panel.hidden = false;

  dom.empty.hidden = rows.length > 0;
  dom.tableWrap.hidden = rows.length === 0;
  dom.key.hidden = rows.length === 0;
  cells = new Map();
  ranks = new Map();
  if (rows.length === 0) {
    // Nothing to show of this day: before the first competition, or between it and the first successful result.
    const competed = competitions > 0;
    dom.empty.innerHTML = (competed ? '<p class="empty-title">No successful result by this date.</p>'
      : `<p class="empty-title">${esc(name)} had not competed yet on ${esc(formatLong(day))}</p>`)
      + `<p><button type="button" class="btn" data-day="first">Go to the first results (${esc(formatMedium(firstResultDay(person) ?? person.competitions[0]))})</button></p>`;
    dom.status.textContent = competed ? `${name} on ${formatLong(day)}: no successful result by this date.`
      : `${name} had not competed yet on ${formatLong(day)}.`;
    dom.rankMode.hidden = true;
    dom.career.hidden = true;
    dom.honours.hidden = true;
    dom.peaks.hidden = true;
    dom.allround.hidden = true;
    for (const section of [dom.rolling, dom.latest, dom.byevent, dom.yearly]) section.hidden = true;
    // The rounds they did have by then are listed all the same.
    if (competed) showRounds(person, token, true);
    else dom.past.hidden = true;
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
    return `<tr data-key="${esc(event)}"><td class="col-name profile-event">${eventHtml(info)}</td>`
      + rankCell(event, 'single', 'nr', single) + rankCell(event, 'single', 'cr', single) + rankCell(event, 'single', 'wr', single)
      + valueCell(event, 'single', single, info.format) + valueCell(event, 'average', average, info.format)
      + rankCell(event, 'average', 'wr', average) + rankCell(event, 'average', 'cr', average) + rankCell(event, 'average', 'nr', average)
      + '</tr>';
  }).join('');
  cells = new Map(Array.from(dom.body.querySelectorAll('[data-cell]'), (cell) => [cell.dataset.cell, cell]));
  ranked = jobs.length > 0;
  dom.rankMode.hidden = !ranked;
  markRankMode();
  drawKey();
  dom.status.textContent = `${name} on ${formatLong(day)}: personal bests in ${plural(rows.length, 'event')}.`;

  dom.results.setAttribute('aria-busy', String(jobs.length > 0));
  for (const job of jobs) for (const level of ['nr', 'cr', 'wr']) cells.get(`${job.event} ${job.kind} ${level}`).textContent = '…';
  // The rounds of the career are asked for once: the best ranks, the records and the sections of showRounds read them.
  const career = hasRounds() ? getVisits(person) : null;
  drawPeaks(jobs);
  fillRanks(jobs, token, day, [['nr', countryKey], ['cr', continentKey], ['wr', 'world']]).then(() => fillPeaks(person, jobs, token, day, career));
  showCareer(person);
  showHonours(person, day, token, ['world', continentKey, countryKey], career);
  showRounds(person, token);
}

// ───────────────────────── best ranks ─────────────────────────

const LEVELS = [['wr', 'world rank'], ['cr', 'continental rank'], ['nr', 'national rank']];
let peakCells = new Map();    // "event kind level" -> the cell of that best rank

/** The table of the best ranks, without its figures: they arrive event by event (fillPeaks). */
function drawPeaks(jobs) {
  dom.peaks.hidden = jobs.length === 0;
  dom.peaksKeyOpen.hidden = true;
  dom.peaksKeyIn.hidden = true;
  const asked = new Set(jobs.map((job) => `${job.event} ${job.kind}`));
  const kinds = [['single', 'Single'], ['average', 'Average']];
  const gap = (kind, level) => (kind === 'average' && level === 'wr' ? ' col-gap' : '');
  dom.peaksHead.innerHTML = `<tr><th scope="col" class="col-name">Event</th>${kinds.map(([kind, label]) => LEVELS.map(([level, words]) => `<th scope="col" `
    + `class="col-num col-wr${gap(kind, level)}">${label} <abbr title="${label} ${words}">${level.toUpperCase()}</abbr></th>`).join('')).join('')}</tr>`;
  dom.peaksBody.innerHTML = [...new Set(jobs.map((job) => job.event))].map((event) => `<tr><td class="col-name profile-event">${eventHtml(eventsById.get(event))}</td>`
    + `${kinds.map(([kind]) => LEVELS.map(([level]) => `<td class="col-num col-wr${gap(kind, level)}"`
      + `${asked.has(`${event} ${kind}`) ? ` data-peak="${event} ${kind} ${level}">…` : '>'}</td>`).join('')).join('')}</tr>`).join('');
  peakCells = new Map(Array.from(dom.peaksBody.querySelectorAll('[data-peak]'), (cell) => [cell.dataset.peak, cell]));
}

/**
 * Work out the best ranks. Each event takes a pass over everybody’s bests, so the page gets a breath before each.
 * `career` is the career that was asked for (null for none): with its visits a result leads to its competition.
 */
async function fillPeaks(person, jobs, token, day, career) {
  const visits = await visitsOf(career);
  if (token !== renderToken) return;
  const home = countryAt(person, day);          // the country on screen, which the ranks above are for
  for (const job of jobs) {
    let file = null;
    try {
      file = await getEveryone(job.event, job.kind);
    } catch { /* this event stays without them */ }
    await new Promise((resolve) => { setTimeout(resolve); });
    if (token !== renderToken) return;
    const points = file ? rankPoints(person, person.bests[job.event][job.kind === 'single' ? 0 : 1], day) : [];
    const found = bestRanks(points, file ? placesAt(file.everyone, meta, points) : { world: [], continent: [], country: [] });
    for (const [level, best] of [['wr', found.world], ['cr', found.continent], ['nr', found.country]]) {
      const cell = peakCells.get(`${job.event} ${job.kind} ${level}`);
      if (!cell) continue;
      cell.classList.toggle('is-first', Boolean(best) && best.rank === 1);
      if (!best) {
        cell.replaceChildren();
        continue;
      }
      // The place leads to the ranking it was a place in: that of the day, and of the region of that day.
      const [countryName, countryKey, continentKey] = countryOf(best.country);
      const region = level === 'wr' ? 'world' : level === 'cr' ? continentKey : countryKey;
      // Under it: the result that held it and the day it was first reached, and on a line of its own the region
      // where that is another one than today's.
      const result = esc(formatResult(best.value, eventsById.get(job.event).format, job.kind));
      const visit = visits ? setAt(visits, job.event, job.kind, best.value, best.day) : null;
      const elsewhere = level === 'nr' ? best.country !== home : level === 'cr' && continentKey !== countryOf(home)[2];
      const where = level === 'cr' ? (meta.continents && meta.continents[continentKey]) || continentKey : countryName;
      cell.innerHTML = `${rankHtml(best.rank, job, region, best.day)}<div class="since">`
        + `<span>${visit ? `<a href="psych.html?comp=${encodeURIComponent(visit.competition.id)}">${result}</a>` : result}</span>`
        + `<span class="dot"> · </span><span>${esc(formatMedium(best.day))}</span>${elsewhere ? `<span class="where">in ${esc(where)}</span>` : ''}</div>`;
      if (visit) dom.peaksKeyOpen.hidden = false;
      if (elsewhere) dom.peaksKeyIn.hidden = false;
    }
  }
}

// ───────────────────────── records and sum of ranks ─────────────────────────

// What js/pages/person-extras.js needs of this page.
const extras = () => ({ meta, version, eventsById, load, getEveryone });
let regionsShown = ['world', '', ''];     // the regions of the person on the day on screen

/**
 * The records of the person by that day (they arrive a moment later), and the offer to work out the sum of ranks.
 * `career` is the career that was asked for (null for none): with its visits the records are counted on the rounds.
 */
function showHonours(person, day, token, regions, career) {
  regionsShown = regions;
  dom.honours.hidden = false;
  dom.honoursBody.innerHTML = '<p class="notice">Loading…</p>';
  visitsOf(career).then((visits) => recordsHtml(extras(), person, day, regions, visits))
    .catch(() => '<p class="notice">Could not load the records.</p>').then((html) => {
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
  drawChart(dom.careerPlot, { series: [] });          // empties the box, also for a later change of its width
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

// ───────────────────────── what the rounds tell ─────────────────────────

// The career on the page: whose it is, their competitions (null until they are loaded), whether the rounds carry
// their solves, and what of the competitions is listed.
const past = { id: '', visits: null, solves: false, event: '', all: false };
// The averages of many solves: the event that was chosen, the one on screen with the sizes it has a best of, and
// a count of the times the section was drawn, by which ranks that arrive late know that they are.
const rolling = { event: '', shown: '', sizes: [], drawn: 0 };
let latestDrawn = 0;          // the same count for the latest personal bests

/** The averages of 12, 50 and 100 attempts in a row: a table of the events, and the chart and the ranks of one. */
function drawRolling() {
  rolling.drawn++;
  if (!past.solves) {
    // The data has no solves, or it has them and their file failed: then the section says so.
    const failed = Boolean(meta.history.solves);
    dom.rolling.hidden = !failed;
    dom.rollingMain.hidden = true;
    if (failed) dom.rollingNote.innerHTML = 'Could not load the solves. <button type="button" class="plain-button" id="rolling-retry">Try again</button>';
    return;
  }
  const ranksThere = Boolean(meta.stats);
  const parts = rollingParts(extras(), past.visits, dayNow(), rolling.event, ranksThere);
  dom.rolling.hidden = !parts;
  if (!parts) return;
  const { event } = parts;
  Object.assign(rolling, { shown: event ? event.id : '', sizes: parts.sizes });
  dom.rollingNote.textContent = '';
  dom.rollingMain.hidden = false;
  dom.rollingBody.innerHTML = parts.body;
  // Under the table: the chart and the ranks of one event, where an event has an average at all.
  dom.rollingPick.hidden = !event;
  if (!event) {
    drawChart(dom.rollingPlot, { series: [] });         // empties the box, also for a later change of its width
    dom.rollingRanks.innerHTML = '';
    dom.rollingGo.hidden = true;
    dom.rollingGoNote.textContent = '';
    return;
  }
  dom.rollingEvent.innerHTML = parts.events.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
  dom.rollingEvent.value = event.id;
  const time = event.format === 'time';
  drawChart(dom.rollingPlot, {
    series: parts.series,
    legend: 'only',
    yPad: 0.04,
    yFormat: time ? (seconds) => formatResult(Math.round(seconds * 100), 'time', 'average') : (amount) => (Number.isInteger(amount) ? String(amount) : amount.toFixed(2)),
    label: `Averages of the last 12, 50 and 100 attempts of ${splitName(shown.name)[0]} in ${event.name} over time`,
    ...(time ? { yTicks: roundTimes } : {}),
  });
  dom.rollingRanks.innerHTML = parts.ranks;
  // The ranks take the solves of everybody in the event: they are worked out when they are asked for.
  const offered = ranksThere && parts.sizes.length > 0;
  dom.rollingGo.hidden = !offered;
  dom.rollingGoNote.textContent = offered ? DOWNLOAD_NOTE : '';
}

/** Where the best averages of the event on screen stand among everybody's: in the country, the continent and the world. */
async function rankRolling() {
  const person = shown;
  const day = dayNow();
  const event = rolling.shown;
  const drawn = rolling.drawn;
  const late = () => drawn !== rolling.drawn;         // the section was drawn again since: for another day, event or person
  const say = (text) => {
    dom.rollingGoNote.textContent = text;
  };
  dom.rollingGo.hidden = true;
  say('Loading…');
  try {
    const found = await getHub();
    if (late()) return;
    if (!found.hasAttempts) {
      say('The statistics of this copy of the data have no solves.');
      return;
    }
    await found.need(['names', 'visits', 'person', 'best', 'attempts'], [event]);
    if (late()) return;
    const who = found.numberOf(person.id);
    if (who < 0) {
      say('This competitor is not in the statistics files.');
      return;
    }
    const d = found.at(day, [event]);
    for (const n of rolling.sizes) {
      say(`Ranking Ao${n}…`);
      await new Promise((resolve) => { setTimeout(resolve, 10); });       // let the page say so first
      if (late()) return;
      const places = ranksOf(d, d.table(event), who, n);
      if (!places) continue;
      for (const [level, place] of [['nr', places.country], ['cr', places.continent], ['wr', places.world]]) {
        const cell = dom.rollingRanks.querySelector(`[data-rank="${n} ${level}"]`);
        if (!cell || !place) continue;
        // The place leads to the list it is a place in: that of the region, and of the day.
        const params = new URLSearchParams({ id: 'average-of-n', event, n: String(n) });
        if (place.key) params.set('region', place.key);
        if (day !== meta.lastDay) params.set('date', dayToISO(day));
        const link = `<a href="stats.html?${esc(params.toString())}">${number(place.rank)}</a>`;
        cell.innerHTML = `${place.rank === 1 ? `<span class="is-first">${link}</span>` : link}<span class="c-mid"> of ${number(place.count)}</span>`;
      }
    }
    say('Among everybody with such an average by this date. NR and CR count people by the country of their latest competition.');
  } catch (error) {
    if (late()) return;
    say(statsFailure(error));
    dom.rollingGo.hidden = false;
  }
}

/** The newest personal bests; the world rank each had on its day arrives event by event. */
function drawLatest() {
  const drawn = ++latestDrawn;
  const person = shown;
  const parts = latestParts(extras(), past.visits, dayNow());
  dom.latest.hidden = !parts;
  if (!parts) return;
  dom.latestLead.innerHTML = parts.lead;
  dom.latestBody.innerHTML = parts.body;
  const waiting = new Map();    // "event kind" -> the cells of its rows, each with its row
  for (const cell of dom.latestBody.querySelectorAll('[data-latest]')) {
    const row = parts.rows[Number(cell.dataset.latest)];
    const key = `${row.event} ${row.kind}`;
    if (!waiting.has(key)) waiting.set(key, []);
    waiting.get(key).push({ cell, row });
  }
  const work = async () => {
    for (const list of waiting.values()) {
      const { event, kind } = list[0].row;
      let file = null;
      try {
        file = await getEveryone(event, kind);
      } catch { /* these rows stay without a rank */ }
      if (drawn !== latestDrawn) return;
      if (file && !file.members.has('world')) file.members.set('world', membersOf(file.everyone, meta, 'world'));
      const bests = person.bests[event][kind === 'single' ? 0 : 1];
      for (const { cell, row } of list) {
        if (!file) {
          cell.replaceChildren();
          continue;
        }
        // A better result of their own from the same day is not ahead of it.
        const held = bestAt(bests, row.day);
        const rank = ownRank(placeOf(file.everyone, file.members.get('world'), row.day, row.value), row.value, held ? held.value : 0);
        cell.textContent = number(rank);
        cell.classList.toggle('is-first', rank === 1);
      }
    }
  };
  work();
}

function drawByEvent() {
  const html = byEventHtml(extras(), past.visits, dayNow());
  dom.byevent.hidden = html === '';
  dom.byeventBody.innerHTML = html;
}

function drawYearly() {
  const html = yearsHtml(extras(), shown, past.visits, dayNow(), state.share);
  dom.yearly.hidden = html === '';
  dom.yearlyBody.innerHTML = html;
}

function drawPast() {
  const parts = pastParts(extras(), past.visits, dayNow(), past);
  dom.pastNote.textContent = '';
  dom.pastEvent.innerHTML = '<option value="">All events</option>'
    + parts.events.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
  dom.pastEvent.value = parts.events.some(([id]) => id === past.event) ? past.event : '';
  dom.pastLead.innerHTML = parts.lead;
  dom.pastBody.innerHTML = parts.body;
  // The boxes of the solves are as wide as the longest of them, so that they stand in columns.
  dom.pastBody.querySelector('table')?.style.setProperty('--solve-ch', String(parts.chars));
  dom.pastMoreLine.hidden = parts.left === 0;
  dom.pastMore.textContent = `Show all ${plural(parts.total, 'competition')}`;
}

/** Everything the rounds of the career fill, for the day on screen; `bare`: the list of the competitions alone. */
function drawRounds(bare) {
  if (!bare) {
    drawRolling();
    drawLatest();
    drawByEvent();
    drawYearly();
  }
  drawPast();
}

/**
 * What the rounds of a career tell, under the profile: the averages of many solves, the latest personal bests,
 * the numbers by event and by year, and the competitions round by round. Loaded once for a person, drawn again
 * for every day. `bare`: only the competitions, for a day without a successful result.
 */
async function showRounds(person, token, bare = false) {
  const further = [dom.rolling, dom.latest, dom.byevent, dom.yearly];
  const there = hasRounds();
  dom.past.hidden = !there;
  if (!there || bare) for (const section of further) section.hidden = true;
  if (!there) return;
  if (past.id !== person.id) {
    Object.assign(past, { id: person.id, visits: null, solves: false, event: '', all: false });
    rolling.event = '';
  }
  if (past.visits) {
    drawRounds(bare);
  } else {
    for (const section of further) section.hidden = true;
    dom.pastNote.textContent = 'Loading…';
    dom.pastEvent.innerHTML = '<option value="">All events</option>';
    dom.pastLead.innerHTML = '';
    dom.pastBody.innerHTML = '';
    dom.pastMoreLine.hidden = true;
  }
  let career = null;
  let failure = null;
  try {
    career = await getVisits(person);
  } catch (error) {
    failure = error;
  }
  if (token !== renderToken) return;
  if (!career) {
    // Two files of different builds say so themselves: the data was updated in between.
    if (!past.visits) dom.pastNote.textContent = failure && failure.stale ? failure.message : 'Could not load the competitions.';
    return;
  }
  if (career.visits === past.visits) return;        // on the page already
  Object.assign(past, { visits: career.visits, solves: career.solves });
  drawRounds(bare);
}

/** The file of the solves failed and is asked for again: with it everything the rounds fill is drawn anew. */
async function retrySolves() {
  const token = renderToken;
  dom.rollingNote.textContent = 'Loading…';
  let career = null;
  try {
    career = await getVisits(shown);
  } catch { /* the page keeps what it has */ }
  if (token !== renderToken) return;
  if (career) Object.assign(past, { visits: career.visits, solves: career.solves });
  drawRounds(false);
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
  for (const section of [dom.panel, dom.career, dom.honours, dom.peaks, dom.rolling, dom.allround, dom.latest, dom.byevent, dom.yearly, dom.past]) {
    section.hidden = true;
  }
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

/**
 * The date field names the day of the page. It does so as soon as that day is chosen, before the profile is
 * drawn: what is read back from the field when it is left is then never the day of an earlier page.
 */
function showDay() {
  const iso = dayToISO(dayNow());
  if (dom.date.value !== iso) dom.date.value = iso;
}

function setDay(day) {
  const within = Math.min(meta.lastDay, Math.max(meta.firstDay, day));
  state.day = within >= meta.lastDay ? null : within;
  showDay();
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
    finder.stale = true;
    clearTimeout(finder.timer);
    finder.timer = setTimeout(search, TYPING_MS);
  });
  dom.finderInput.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // The arrows and Enter act on the matches of the text in the field: while it is newer than the list, they wait.
    const rows = finder.stale ? 0 : Math.min(finder.rows.length, finder.shown);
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

  // Typing in the date field: the page follows as soon as the field holds a real date that can be shown. Until
  // then the field is left alone: a browser reports every key press, and a value written back into a date field
  // throws away the digits typed so far (a year could never be typed).
  dom.date.addEventListener('change', () => {
    if (!meta) return;
    const typed = readTypedDate(dom.date.value, meta.firstDay, meta.lastDay);
    if (typed.day != null && typed.day !== dayNow()) setDay(typed.day);
  });
  // Leaving the field, or Enter, settles what is still open: a real date that the page does not show yet is shown,
  // one out of range as the nearest day that can be shown, and anything else goes back to the day on screen.
  const settleDate = () => {
    if (!meta) return;
    const typed = readTypedDate(dom.date.value, meta.firstDay, meta.lastDay);
    const day = typed.day ?? typed.settle;
    if (day != null && day !== dayNow()) setDay(day);
    else showDay();
  };
  dom.date.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') settleDate();
  });
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-years], [data-day]');
    if (!button || !meta || !shown) return;
    if (button.hasAttribute('data-years')) setDay(addMonths(dayNow(), 12 * Number(button.dataset.years)));
    // The first results: the day of the first successful one, which may be later than the first competition.
    else setDay(button.dataset.day === 'first' ? firstResultDay(shown) ?? shown.competitions[0] : meta.lastDay);
  });
  // Wired after the click above: a press that leaves the field for one of those links has chosen its day by
  // then, the field names it, and nothing typed is left to settle.
  onLeave(dom.date, settleDate);
  dom.rankMode.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ranks]');
    if (button && shown) setRankMode(button.dataset.ranks === 'share');
  });

  for (const select of [dom.careerEvent, dom.careerKind]) select.addEventListener('change', () => shown && showCareer(shown));
  dom.rollingEvent.addEventListener('change', () => {
    rolling.event = dom.rollingEvent.value;
    if (shown && past.visits) drawRolling();
  });
  dom.rollingGo.addEventListener('click', () => shown && rankRolling());
  dom.rollingNote.addEventListener('click', (event) => {
    if (event.target.closest('#rolling-retry') && shown) retrySolves();
  });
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
    if (meta) showDay();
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
  // What the small print says of sections that this copy of the data cannot fill is left out with them.
  dom.aboutPbs.hidden = !hasRounds();
  dom.aboutRolling.hidden = !(hasRounds() && meta.history.solves);
  const built = exportDayOf(meta);
  dom.dataNote.textContent = `${built === null ? 'From the WCA results export' : `From the WCA results export of ${formatMedium(built)}`}: `
    + `${number(meta.persons.count)} competitors.`;

  render();
  writeAddress();             // what the address carried besides is gone from here on
  if (dom.finderInput.value.trim() !== '') search();
  loadIconFont();
}

startPage(boot, showStartFailure);
