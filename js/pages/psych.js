// Cubing Time Machine – user interface of the psych sheets (psych.html).
// Looks a competition up in the list of all of them, loads its file and shows its psych sheets.
// No framework, no build step.
//   js/core/psych.js        reads the two kinds of data file and builds a sheet
//   js/core/psych-view.js   works out what the page shows and says: every rule and every sentence, without a document
//   this file          wires the two to the document, the network and the history of the browser
// What every page of the site needs in the same form comes from js/ui/site.js.
// The numbers of the page - how many matches are shown, where a long sheet is cut, how long typing has to pause
// before the address is rewritten or something is announced, how many competitions stay in memory - stand
// together at the top of js/core/psych-view.js.

import { prepareIndex, prepareCompetition, searchCompetitions, positionOf, referenceDay } from '../core/psych.js';
import { formatResult } from '../core/format.js';
import { dayToISO, formatMedium } from '../core/dates.js';
import { fold, queryWords, ordinal, splitName, number, plural, people, listNote } from '../core/text.js';
import { podiumOf, climbsOf, recordsSetAt } from '../core/statlib.js';
import { prepareFile } from '../core/engine.js';
import {
  SHEET_ROWS, SHEET_SLACK,
  ANNOUNCE_MS, readAddress, addressOf, saveEntry, readEntry, writeRule,
  canBeId, listedAs, listUrl, competitionUrl, listWanted, sheetState, dropped,
  eventShown, chosenState, wishKept, sheetView,
  hasWords, startFinder, finderTyped, finderArrow, finderEscape, finderMore, finderLeft, finderView, spanOf, finderNote, moreLabel,
  documentTitle, NOT_FOUND_STATUS, nameOf, matchTexts, headOf, listFailure, sheetFailure, hasCompetitionFiles, dataNote,
} from '../core/psych-view.js';
import {
  esc, personHtml, compLinkHtml, eventCellHtml, loadIconFont, wireThemeSwitch, startPage,
  fetchJson, checkMeta, dataVersion, loadErrorMessage, showAlert, exportDayOf, fillExportDate, pendingCompetitions,
} from '../ui/site.js';

// The layout of a phone begins at the same width as in the stylesheets.
const NARROW = window.matchMedia('(max-width: 760px)');

const $ = (id) => document.getElementById(id);
const dom = {
  skipLink: document.querySelector('.skip-link'),
  alert: $('alert'),
  finder: $('finder'),
  finderField: $('finder-field'),
  finderInput: $('finder-input'),
  finderClear: $('finder-clear'),
  finderResults: $('finder-results'),
  finderNote: $('finder-note'),
  finderList: $('finder-list'),
  finderMoreLine: $('finder-more-line'),
  finderMore: $('finder-more'),
  finderAlert: $('finder-alert'),
  finderStatus: $('finder-status'),
  noSheets: $('no-sheets'),
  results: $('results'),
  title: $('results-title'),
  place: $('results-place'),
  asOf: $('results-asof'),
  sheetAlert: $('sheet-alert'),
  eventsField: $('events-field'),
  events: $('events'),
  panel: $('panel'),
  panelTitle: $('panel-title'),
  search: $('search'),
  recap: $('recap'),
  notice: $('notice'),
  noticeText: $('notice-text'),
  noticeList: $('notice-list'),
  table: $('table'),
  tableWrap: document.querySelector('#panel .table-wrap'),
  head: $('table-head'),
  body: $('table-body'),
  key: $('key'),
  empty: $('empty'),
  again: $('again'),
  status: $('status'),
  about: document.querySelector('.about'),
  dataNote: $('data-note'),
  attributionDate: $('attribution-date'),
  theme: $('theme-toggle'),
};

// What is asked for. The address says the same (see addressOf in js/core/psych-view.js), and an entry of the
// browser history keeps all of it.
const state = {
  comp: '',         // the id of the competition; '' while none is chosen
  event: '',        // the id of the event; '' for the one the competition opens with
  wanted: '',       // the order that was asked for ("single" | "average"); '' for the one the sheet starts out with
  query: '',        // the words in the filter
};
let finder = startFinder();   // the search: the words in its field, how many matches are shown, which one is marked
let unchecked = false;        // the order was read from an address and the sheet has yet to say whether it can be had
let notHeld = '';             // the event that an address asked for and the competition did not hold

let meta = null;
let eventsById = new Map();
let exportDay = null;         // the day of the WCA export the data was built from; null when meta.json does not say
let sheets = true;            // false for a copy of the data without competition files: there is nothing to look up

const eventName = (id) => eventsById.get(id)?.name || id;

/** Only touch the DOM when the markup really changed (the page is drawn again after every answer and every key). */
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

// The list of all competitions (data/competitions/index.json): "waiting" until somebody asks for it.
const list = { status: 'waiting', index: null, span: null, error: null };
// The files of single competitions, by the id they were asked for:
// { id, status: "loading" | "ready" | "failed" | "missing" | "other", data, error, other } - see sheetState.
const files = new Map();

/**
 * The state of the file of one competition: data/competitions/<id>.json.
 * The first call starts the download; the page is drawn again when it arrives.
 */
function getCompetition(id) {
  let entry = files.get(id);
  if (entry) {
    files.delete(id);         // most recently used last
    files.set(id, entry);
    return entry;
  }
  entry = { id, status: 'loading', data: null, error: null, other: '' };
  files.set(id, entry);
  loadCompetition(entry);
  return entry;
}

async function loadCompetition(entry) {
  try {
    const data = prepareCompetition(await fetchJson(competitionUrl(entry.id, dataVersion(meta))));
    if (data.id === entry.id) {
      entry.status = 'ready';
      entry.data = data;
    } else if (data.id.toLowerCase() === entry.id.toLowerCase()) {
      // A server that does not tell capitals apart has answered with the file of "WC2015" when it was asked
      // for "wc2015". The id inside the file counts, and the file is kept under it.
      entry.status = 'other';
      entry.other = data.id;
      if (files.get(data.id)?.status !== 'ready') files.set(data.id, { id: data.id, status: 'ready', data, error: null, other: '' });
    } else {
      throw new Error('the file is that of another competition');
    }
  } catch (error) {
    // A file the server does not have is an answer, not a failure: the list says what it means.
    entry.status = error?.status === 404 ? 'missing' : 'failed';
    entry.error = error;
  }
  const needed = (id) => id === state.comp || files.get(id).status === 'loading';
  for (const id of dropped(Array.from(files.keys()), needed)) files.delete(id);
  // An answer is only drawn if the competition it belongs to is still the one that is asked for.
  if (entry.id === state.comp) {
    render();
    writeAddress();
  } else {
    forgetFailures();         // a failure that nobody saw is not kept for the day they come back
  }
  listIfDue();
}

async function loadList() {
  if (list.status === 'loading' || list.status === 'ready') return;
  list.status = 'loading';
  try {
    const index = prepareIndex(await fetchJson(listUrl(dataVersion(meta))));
    // meta.json has counted the competitions, so a list without any is a broken one.
    if (index.count === 0) throw new Error('the list is empty');
    list.index = index;
    list.span = spanOf(index);
    list.status = 'ready';
  } catch (error) {
    list.status = 'failed';
    list.error = error || new Error('network error');
  }
  render();
  writeAddress();
}

/**
 * Ask for the list of competitions if it is time for that (see listWanted in js/core/psych-view.js).
 * `used` says that somebody is at the search right now.
 */
function listIfDue(used = false) {
  if (!meta || !sheets) return;
  const known = {
    comp: state.comp,
    file: files.get(state.comp)?.status,
    list: list.status,
    saveData: navigator.connection?.saveData === true,
    used: used || document.activeElement === dom.finderInput,
    open: finderView(finder, true, 0).open,
  };
  if (listWanted(known)) loadList();
}

/** A failed download is remembered only while its message is on screen: nobody should meet an old error on coming back. */
function forgetFailures() {
  for (const [id, entry] of files) {
    if (id !== state.comp && entry.status !== 'ready' && entry.status !== 'loading') files.delete(id);
  }
}

// ───────────────────────── start-up ─────────────────────────

/** Nothing can be shown: leave only the message (and the way to try again) on the page. */
function showStartFailure(message) {
  meta = null;
  document.documentElement.classList.add('is-broken');
  showAlert(dom.alert, message, () => location.reload());
}

async function boot() {
  wireControls();
  restore(history.state);
  // Whatever was typed while the script was on its way is what the visitor wants to look up.
  if (dom.finderInput.value !== '') finder = startFinder(dom.finderInput.value);
  syncInputs();
  render();                   // the frame of what the address asks for, before any data is here

  try {
    meta = checkMeta(await fetchJson('data/meta.json', true));
  } catch (error) {
    showStartFailure(loadErrorMessage(error));
    return;
  }
  eventsById = new Map(meta.events.map((event) => [event.id, event]));
  exportDay = exportDayOf(meta);
  fillExportDate(dom.attributionDate, meta);

  if (!hasCompetitionFiles(meta)) {
    // This copy of the data was built without the competition files. One sentence says so, whatever the
    // address asks for, and not one of those files is requested.
    sheets = false;
    dom.finder.hidden = true;
    dom.results.hidden = true;
    dom.skipLink.hidden = true;
    dom.about.hidden = true;
    dom.noSheets.hidden = false;
    return;
  }
  dom.dataNote.textContent = dataNote(meta.competitions, exportDay);

  render();
  writeAddress();             // what the address carried besides is gone from here on
  listIfDue();
  loadIconFont();
}

// ───────────────────────── address and history ─────────────────────────

// What drawSheet() last put on the page: the kind of sheetState, the competition as far as it is known (from
// its file, else its line in the list) and, for a sheet, its rows with their order (see sheetView).
let shown = { kind: 'none', competition: null, view: null };

let addressTimer = 0;
/**
 * Write what is on screen into the address bar and into the entry of the browser history, which also keeps
 * what the address does not say (see saveEntry). `change` names what was changed, and writeRule (js/core/psych-view.js)
 * says what follows from that: only a competition that was chosen makes a new entry, and typing is written once
 * it has paused. `known` is what is known of the competition, for a call that comes before the page is drawn.
 */
function record(change, known = null) {
  const { push, wait } = writeRule(change);
  clearTimeout(addressTimer);
  const write = () => {
    const address = addressOf(state, known || { events: shown.competition?.events, order: shown.view });
    try {
      history[push ? 'pushState' : 'replaceState'](saveEntry(state, finder.text), '', `${location.pathname}${address}`);
    } catch { /* some browsers limit how often this may be called: the page goes on, only the address lags */ }
  };
  if (wait > 0) addressTimer = setTimeout(write, wait);
  else write();
}

/** Rewrite the entry now: after the page was drawn from an answer, which may have corrected what was asked for. */
const writeAddress = () => record('');

/**
 * Take what is asked for from an entry of the browser history - or from the address, when the entry is not one
 * that this page wrote (an address that was typed or followed).
 */
function restore(saved) {
  const entry = readEntry(saved);
  const asked = entry || readAddress(location.search);
  Object.assign(state, { comp: asked.comp, event: asked.event, wanted: asked.wanted, query: asked.query });
  unchecked = !entry;
  notHeld = '';
  whole = '';
  // The words of the search come back with their matches, the first of them marked.
  finder = startFinder(entry ? entry.find : '');
}

/** The fields that drawing does not look after, set from the state (after the address or the history was read). */
function syncInputs() {
  dom.finderInput.value = finder.text;
  dom.search.value = state.query;
}

// ───────────────────────── looking up a competition ─────────────────────────

const NO_MATCHES = [];
let found = { index: null, text: '', positions: NO_MATCHES };

/** The competitions that match the words in the field, best first: positions in the list. */
function matchesOf(text) {
  if (list.status !== 'ready') return NO_MATCHES;
  if (found.index !== list.index || found.text !== text) {
    found = { index: list.index, text, positions: searchCompetitions(list.index, text, list.index.count) };
  }
  return found.positions;
}

// The four texts of a match are the same every time it comes up, and putting dates and numbers into words is the
// slowest part of drawing a row: they are made once per competition, for as long as the list lives.
const rowTexts = new WeakMap();
function rowHtml(competition, row) {
  let texts = rowTexts.get(competition);
  if (texts === undefined) {
    const { name, place, dates, people } = matchTexts(competition, meta.countries);
    texts = `<span class="finder-name">${esc(name)}</span> <span class="finder-place">${esc(place)}</span> `
      + `<span class="finder-date">${esc(dates)}</span> <span class="finder-people">${esc(people)}</span>`;
    rowTexts.set(competition, texts);
  }
  return `<li id="finder-option-${row}" class="finder-option" role="option" aria-selected="false" data-comp="${esc(competition.id)}">${texts}</li>`;
}

let drawn = { index: null, positions: NO_MATCHES, rows: 0 };      // the rows that are on the page
function drawRows(positions, rows) {
  if (rows === 0 && drawn.rows === 0) return;
  const html = (from) => {
    let out = '';
    for (let row = from; row < rows; row++) out += rowHtml(list.index.competitions[positions[row]], row);
    return out;
  };
  // The rows at the top that stay what they are, are left alone, so that the browser has nothing to lay out
  // again for them: often that is all of them when one more letter is typed, and always after "Show 30 more".
  let kept = 0;
  if (drawn.index === list.index) {
    const most = Math.min(rows, drawn.rows);
    while (kept < most && positions[kept] === drawn.positions[kept]) kept++;
  }
  if (kept === 0) {
    dom.finderList.innerHTML = html(0);
  } else {
    while (dom.finderList.children.length > kept) dom.finderList.lastElementChild.remove();
    if (rows > kept) dom.finderList.insertAdjacentHTML('beforeend', html(kept));
  }
  drawn = { index: list.index, positions, rows };
}

let marked = null;            // the row that is marked on the page
function markRow(row) {
  const next = (row >= 0 && dom.finderList.children[row]) || null;
  if (marked && marked !== next) marked.setAttribute('aria-selected', 'false');
  marked = next;
  if (marked) {
    marked.setAttribute('aria-selected', 'true');
    dom.finderInput.setAttribute('aria-activedescendant', marked.id);
  } else {
    dom.finderInput.removeAttribute('aria-activedescendant');
  }
}

// What a screen reader is told about the matches, once the typing has paused.
let finderStatusTimer = 0;
function sayMatches(sentence) {
  clearTimeout(finderStatusTimer);
  if (sentence === '') setText(dom.finderStatus, '');
  else finderStatusTimer = setTimeout(() => setText(dom.finderStatus, sentence), ANNOUNCE_MS);
}

let listFailureShown = null;  // the error of the list whose message is on screen; null when none is
/** Without the list of competitions nothing can be looked up: the message, and the way to try again, take the place of the field. */
function drawListFailure(failed) {
  if (!failed) {
    listFailureShown = null;
    dom.finderAlert.hidden = true;
    return;
  }
  // Built once per failure: a button that is replaced on every drawing could not be pressed.
  if (listFailureShown === list.error && !dom.finderAlert.hidden) return;
  listFailureShown = list.error;
  const focusLost = dom.finderField.contains(document.activeElement) || dom.finderResults.contains(document.activeElement);
  showAlert(dom.finderAlert, listFailure(list.error), () => {
    list.status = 'waiting';
    loadList();
    render();
    focusFinder();            // the button is gone and the field is back: typing can go on while the list is on its way
  });
  if (focusLost) dom.finderAlert.querySelector('button').focus({ preventScroll: true });
}

function drawFinder() {
  const failed = list.status === 'failed';
  drawListFailure(failed);
  dom.finderField.hidden = failed;
  dom.finderClear.hidden = finder.text === '';

  const positions = matchesOf(finder.text);
  const view = finderView(finder, state.comp !== '', positions.length);
  const open = view.open && !failed;
  dom.finderResults.hidden = !open;
  dom.finderInput.setAttribute('aria-expanded', String(open));
  if (!open) {
    drawRows(NO_MATCHES, 0);
    markRow(-1);
    sayMatches('');
    return;
  }
  const loading = list.status !== 'ready';
  dom.finderList.setAttribute('aria-busy', String(loading));
  const note = finderNote({ loading, text: finder.text, total: positions.length, rows: view.rows, ...list.span });
  setText(dom.finderNote, note);
  drawRows(positions, view.rows);
  markRow(view.mark);
  dom.finderMoreLine.hidden = view.more <= 0;
  if (view.more > 0) setText(dom.finderMore, moreLabel(view.more));
  sayMatches(hasWords(finder.text) ? note : '');
}

// The page puts the focus into the field itself in a few places. Where that happens far down the rows, the
// field must not be brought to the top of a phone's screen for it (see the "focus" listener).
let quietFocus = false;
/** Put the focus into the search field - or on "Try again", where that stands in its place. */
function focusFinder(quiet = false) {
  const target = dom.finderField.hidden ? dom.finderAlert.querySelector('button') : dom.finderInput;
  quietFocus = quiet;
  target?.focus({ preventScroll: true });
  quietFocus = false;
}

/** Show the psych sheets of a competition that was chosen from the matches. `competition` is its line in the list. */
function openCompetition(competition) {
  writeAddress();             // the entry that is being left keeps the words of the search: Back brings them back
  Object.assign(state, chosenState(competition));
  unchecked = false;
  notHeld = '';
  finder = startFinder();     // the heading names the competition from here on; the field is free for the next one
  syncInputs();
  record('competition', { events: competition.events });
  render();
  // On a phone the sheet goes to the top of the screen, which is short. On a wide screen the page moves only
  // if the field is out of sight (after a long list of matches): the sheet stands right under it.
  if (NARROW.matches) dom.results.scrollIntoView({ block: 'start' });
  else dom.finder.scrollIntoView({ block: 'nearest' });
  dom.results.focus({ preventScroll: true });       // this also closes the keyboard of a phone
}

// ───────────────────────── the sheet ─────────────────────────

/** What stands in the place of the sheet (see sheetState), with the file of the competition that is asked for. */
function sheetNow() {
  if (!meta) return { kind: state.comp === '' ? 'none' : 'loading', entry: null };
  const entry = canBeId(state.comp) ? getCompetition(state.comp) : null;
  let other = entry?.other || '';
  if (entry?.status === 'missing' && list.status === 'ready') other = listedAs(list.index, state.comp);
  return { ...sheetState({ comp: state.comp, file: entry?.status, list: list.status, other }), entry };
}

// The rows of the sheet on screen. They are the same list for as long as competition, event and order are the
// same, so that whatever is drawn from them can tell whether it has to be drawn again.
const lastView = { competition: null, event: '', wanted: '', view: null };
function viewOf(competition, eventId, wanted) {
  if (lastView.competition !== competition || lastView.event !== eventId || lastView.wanted !== wanted) {
    Object.assign(lastView, { competition, event: eventId, wanted, view: sheetView(competition, eventId, wanted) });
  }
  return lastView.view;
}

let failureShown = null;      // the file whose failed download is on screen; null when none is
function showSheetFailure(entry) {
  // Built once per failure, like the alert of the list. (A second failure of the same file is another entry.)
  if (failureShown === entry && !dom.sheetAlert.hidden) return;
  failureShown = entry;
  showAlert(dom.sheetAlert, sheetFailure(entry.error), () => {
    files.delete(entry.id);
    render();
    dom.results.focus({ preventScroll: true });     // the button is gone: go on at the sheet it brought (or its message)
  });
}

function clearSheetFailure() {
  if (!failureShown) return;
  failureShown = null;
  dom.sheetAlert.hidden = true;
}

let stripOf = '';             // the competition whose events are in the strip
function drawEvents(competition) {
  dom.eventsField.hidden = !competition;
  if (!competition) return;
  const key = `${competition.id} ${competition.events.join(' ')}`;
  if (key !== stripOf) {
    // Built once per competition, so that the chosen event keeps the focus while the sheet under it changes.
    // Only the events that were held are in it, and each of them is an event like any other here.
    stripOf = key;
    dom.events.innerHTML = competition.events.map((id) => eventCellHtml(id, eventName(id))).join('');
  }
  for (const radio of dom.events.querySelectorAll('input[name="event"]')) radio.checked = radio.value === state.event;
}

let panelDrawn = false;       // the panel holds a sheet
/**
 * The panel under the event strip: the title of the sheet, its filter, the notes, the table and its key.
 * drawSheet() calls this every time the page as a whole is drawn (see render) - at the start, after every answer
 * of the server, after a change of event, after Back and Forward; not for what happens in the search above it -
 * with everything that is known of the sheet by then:
 *   null   there is no sheet: no competition is chosen, the data has none of that id, its file could not be
 *          loaded, or it is on its way and nothing is known of the competition yet
 *   else   { loading, competition, event, eventName, wanted, query, notHeld, view }
 *     loading       the file is still on its way. `competition` is then the line of the list (no people in it)
 *                   and `view` is null; what the panel holds from the sheet before stays where it is, dimmed
 *                   by the stylesheet, and a panel that holds nothing stays out of sight
 *     competition   the competition, as prepareCompetition returned it
 *     event         the id of the event on screen, and `eventName` its name
 *     wanted        the order that was asked for; '' for the one the sheet starts out with
 *     query         the words in the filter
 *     notHeld       the id of the event that an address asked for in vain; '' otherwise
 *     view          { rows, by, start, choice }: the rows of the sheet in the order `by` (see sheetView in
 *                   js/core/psych-view.js) - the same object for as long as competition, event and order are the same
 */
function drawPanel(sheet) {
  if (!sheet) {
    dom.panel.hidden = true;
    panelDrawn = false;
    return;
  }
  if (sheet.loading) {
    if (!panelDrawn) dom.panel.hidden = true;
    return;
  }
  panelDrawn = true;
  dom.panel.hidden = false;
  setText(dom.panelTitle, `${sheet.eventName} psych sheet`);
  drawTable(sheet);
  drawRecap(sheet);
}

// ───────────────────────── what happened at the competition ─────────────────────────

const recordLines = new Map();          // competition id -> the line about its records, once it is known
const MARKER_ORDER = (marker) => (marker === 'WR' ? 0 : marker === 'NR' ? 2 : 1);

/** The records the WCA marked at this competition, in all its events: one line, worked out once per competition. */
async function recordsLine(competition) {
  const found = [];
  await Promise.all(competition.events.filter((id) => eventsById.get(id)?.records).map(async (id) => {
    const file = prepareFile(await fetchJson(`data/${id}/records.json?v=${dataVersion(meta)}`));
    for (const kind of ['single', 'average']) {
      for (const row of recordsSetAt(file, kind, competition.id)) {
        const table = file[kind];
        found.push({ marker: file.markers[table.m[row]], event: eventsById.get(id), kind, value: table.v[row], person: file.persons[table.p[row]] });
      }
    }
  }));
  found.sort((x, y) => MARKER_ORDER(x.marker) - MARKER_ORDER(y.marker) || x.event.rank - y.event.rank || x.value - y.value);
  const big = found.filter((record) => record.marker !== 'NR');
  const national = found.length - big.length;
  if (found.length === 0) return 'none.';
  return [...big.map((record) => `<strong>${esc(record.marker)}</strong> ${esc(record.event.name)} ${record.kind} `
    + `${esc(formatResult(record.value, record.event.format, record.kind))} ${personHtml(record.person[0], record.person[1])}`),
  national ? `${big.length ? 'and ' : ''}${plural(national, 'national record')}` : ''].filter(Boolean).join(' · ');
}

/** The lines above the sheet: the podium and the surprises of the event on screen, and the records of the competition. */
function drawRecap(sheet) {
  const { competition, view } = sheet;
  const seedOf = (row) => (row.seed ? `seed ${number(row.seed)}` : 'no earlier result');
  const lines = [];
  const podium = podiumOf(view.rows);
  if (podium.length) {
    lines.push(`<li><strong>Podium:</strong> ${podium.map((row) => `${ordinal(row.finished)} ${esc(latinName(row.person))} `
      + `<span class="muted">(${seedOf(row)})</span>`).join(' · ')}</li>`);
  }
  const favourite = view.rows.find((row) => row.seed === 1 && !row.shared);
  if (favourite && favourite.finished > 1) lines.push(`<li><strong>Top seed:</strong> ${esc(latinName(favourite.person))} finished ${ordinal(favourite.finished)}.</li>`);
  // Among those who finished in the first sixteen: a climb further down a long sheet says little.
  const climbs = climbsOf(view.rows.filter((row) => row.finished <= 16), 3);
  if (climbs.length && climbs[0].seed - climbs[0].finished >= 3) {
    lines.push(`<li><strong>Biggest climbs into the top 16:</strong> ${climbs.map((row) => `${esc(latinName(row.person))} from seed ${number(row.seed)} to ${ordinal(row.finished)}`).join(' · ')}</li>`);
  }
  const known = recordLines.get(competition.id);
  lines.push(`<li><strong>Records at this competition:</strong> <span id="recap-records">${known || '<span class="muted">loading…</span>'}</span></li>`);
  setHtml(dom.recap, `<h4 class="recap-title">What happened</h4><ul>${lines.join('')}</ul>`);
  dom.recap.hidden = false;
  if (known === undefined) {
    recordLines.set(competition.id, '');
    recordsLine(competition).catch(() => '<span class="muted">could not be loaded.</span>').then((line) => {
      recordLines.set(competition.id, line);
      lastHtml.delete(dom.recap);
      const place = document.getElementById('recap-records');
      if (place && state.comp === competition.id) place.innerHTML = line;
    });
  }
}

// The sheet that is shown whole although it is long: "id of the competition/id of the event"; '' for none.
// It lasts until another event or another competition is chosen, and it is not in the address.
let whole = '';

/** The name a country is shown by: the one of meta.json, and the id for a country that it does not list. */
function countryOf(id) {
  const listed = meta.countries && Object.hasOwn(meta.countries, id) ? meta.countries[id] : null;
  return Array.isArray(listed) && typeof listed[0] === 'string' && listed[0] !== '' ? listed[0] : id;
}

const latinName = (person) => splitName(person.name)[0];

/** The table of a sheet with the notes above it and the key under it (see drawPanel for what `sheet` holds). */
function drawTable(sheet) {
  const { competition, event, view } = sheet;
  const { rows, by } = view;
  const format = eventsById.get(event)?.format || 'time';
  const hasSingle = rows.some((row) => row.single > 0);
  const hasAverage = rows.some((row) => row.average > 0);
  const unseeded = rows.reduce((count, row) => count + (row.seed ? 0 : 1), 0);
  const day = referenceDay(competition);

  // The headings. Columns that would be empty in every row are left out.
  const sortHead = (kind, label, there) => {
    if (!there) return '';
    if (!view.choice) return `<th scope="col" class="col-num col-result" aria-sort="ascending">${label}</th>`;
    return `<th scope="col" class="col-num col-result"${by === kind ? ' aria-sort="ascending"' : ''}>`
      + `<button type="button" class="sort-button" data-sort="${kind}" aria-pressed="${by === kind}">${label}</button></th>`;
  };
  const columns = 3 + (hasSingle ? 3 : 0) + (hasAverage ? 2 : 0);
  const head = '<tr>'
    + (hasSingle ? '<th scope="col" class="col-rank"><span aria-hidden="true">#</span><span class="visually-hidden">Seed</span></th>' : '')
    + '<th scope="col" class="col-name">Name</th>'
    + '<th scope="col" class="col-country c-wide">Representing</th>'
    + (hasSingle ? `<th scope="col" class="col-num col-wr c-wide"><span class="nowrap">World rank</span>${hasAverage ? ' <span class="nowrap">(single)</span>' : ''}</th>` : '')
    + sortHead('single', 'Single', hasSingle)
    + sortHead('average', 'Average', hasAverage)
    + (hasAverage ? '<th scope="col" class="col-num col-wr c-wide"><span class="nowrap">World rank</span> <span class="nowrap">(average)</span></th>' : '')
    + '<th scope="col" class="col-num col-finished">Finished</th>'
    + '</tr>';

  // The rows.
  let sharedSeed = false;
  let noPlace = false;
  const valueCell = (row, kind, there) => {
    if (!there) return '';
    const value = row[kind];
    return `<td class="col-num col-result${by === kind ? ' is-sorted' : ''}">`
      + (value > 0 ? `<span class="value">${esc(formatResult(value, format, kind))}</span>`
        + `<div class="sub"><span class="visually-hidden">world rank </span><span aria-hidden="true">#</span>${number(row[`${kind}Rank`])}</div>` : '')
      + '</td>';
  };
  const rankCell = (row, kind, there) => (there
    ? `<td class="col-num col-wr c-wide">${row[kind] > 0 ? number(row[`${kind}Rank`]) : ''}</td>` : '');
  const rowHtml = (row) => {
    if (row.shared) sharedSeed = true;
    if (!(row.finished > 0)) noPlace = true;
    const country = esc(countryOf(row.person.country));
    return `<tr data-key="${esc(row.person.id)}">`
      + (hasSingle ? `<td class="col-rank">${row.shared ? '<span class="tie" aria-hidden="true">=</span><span class="visually-hidden">shared seed </span>' : ''}`
        + `${row.seed ? `<span class="rank">${number(row.seed)}</span>` : ''}</td>` : '')
      + `<td class="col-name">${personHtml(row.person.id, row.person.name)}<div class="sub">${country}</div></td>`
      + `<td class="col-country c-wide">${country}</td>`
      + rankCell(row, 'single', hasSingle)
      + valueCell(row, 'single', hasSingle)
      + valueCell(row, 'average', hasAverage)
      + rankCell(row, 'average', hasAverage)
      + `<td class="col-num col-finished${row.finished > 0 && row.finished <= 3 ? ' is-top-three' : ''}">`
      + `${row.finished > 0 ? ordinal(row.finished) : '<span class="muted" aria-hidden="true">–</span><span class="visually-hidden">no place</span>'}</td>`
      + '</tr>';
  };

  // The filter looks through the whole sheet; a very long sheet shows its first rows until all are asked for.
  const query = sheet.query.trim();
  const words = queryWords(query);
  const matching = words.length === 0 ? rows : rows.filter((row) => {
    const text = fold([row.person.name, row.person.id, countryOf(row.person.country), row.person.country].join(' | '));
    return words.every((word) => text.includes(word));
  });
  const long = matching.length > SHEET_ROWS + SHEET_SLACK;
  const cut = long && whole !== `${competition.id}/${event}`;
  const visible = cut ? matching.slice(0, SHEET_ROWS) : matching;
  const note = listNote({
    total: rows.length, matched: matching.length, shown: visible.length, noun: 'people',
    filtered: words.length > 0, cut, long, limit: SHEET_ROWS,
  });

  let html = '';
  let grouped = false;
  for (const row of visible) {
    if (!row.seed && !grouped && unseeded < rows.length) {
      grouped = true;
      html += `<tr class="group-row"><th colspan="${columns}">No earlier result in this event</th></tr>`;
    }
    html += rowHtml(row);
  }
  if (note.button) {
    html += `<tr class="more-row"><td colspan="${columns}"><button type="button" class="link-button" data-list="${cut ? 'all' : 'short'}">${esc(note.button)}</button></td></tr>`;
  }
  setHtml(dom.head, head);
  setHtml(dom.body, html);
  dom.table.toggleAttribute('data-rhythm', words.length === 0 && unseeded < rows.length);
  dom.tableWrap.hidden = visible.length === 0;

  // The key under the table: an item only when its sign is on the sheet.
  const key = [];
  if (sharedSeed) key.push('<span class="key-item"><span class="key-symbol">=</span> shared seed: the same single and the same average</span>');
  if (hasSingle) key.push('<span class="key-item key-compact"><span class="key-symbol">#</span> under a result: its world rank at the time</span>');
  if (noPlace) key.push('<span class="key-item"><span class="key-symbol">–</span> no place in the results</span>');
  key.push('<span class="key-item key-links">Names, and the name of the competition, link to the WCA website and open in a new tab</span>');
  setHtml(dom.key, visible.length ? key.join('') : '');
  dom.key.hidden = visible.length === 0;

  // The notes above the table.
  const notes = [];
  if (sheet.notHeld && eventsById.has(sheet.notHeld)) {
    notes.push(esc(`${eventName(sheet.notHeld)} was not held at this competition; this is the ${sheet.eventName} sheet.`));
  }
  const countries = new Set(rows.map((row) => row.person.country)).size;
  let who = `${people(rows.length)}${rows.length > 1 ? ` from ${plural(countries, 'country', 'countries')}` : ''} competed in this event`;
  if (unseeded === rows.length) {
    who += rows.length === 1 ? ', with no earlier result in it' : ', none of them with an earlier result in it: the list is in alphabetical order';
  } else if (unseeded > 0) {
    who += `, ${number(unseeded)} of them with no earlier result in it`;
  }
  notes.push(esc(`${who}.`));
  // Who the results put first - said only when they put one person there.
  const firsts = rows.filter((row) => row.finished === 1);
  if (firsts.length === 1 && rows.length > 1) {
    const first = firsts[0];
    const seeded = unseeded === rows.length ? '' : ` (${first.seed ? `seed ${number(first.seed)}` : 'no earlier result'})`;
    notes.push(esc(`Finished 1st: ${latinName(first.person)}${seeded}.`));
  }
  // The way to the rankings of that day - not where the rankings have no list of that kind by then.
  const firstDay = eventsById.get(event)?.[by]?.firstDay;
  if (Number.isInteger(firstDay) && firstDay <= day) {
    notes.push(`<span class="screen-only"><a class="nowrap" href="rankings.html?event=${encodeURIComponent(event)}&amp;type=${by}&amp;date=${dayToISO(day)}">`
      + `World top ${number(meta.topN)} on ${esc(formatMedium(day))}</a>.</span>`);
  }
  const pending = pendingCompetitions(meta.pending, day, ', so the bests and world ranks on this sheet can still change');
  if (pending) notes.push(esc(pending));
  if (note.lead) notes.push(`${esc(note.lead)}${note.aside ? `<span class="screen-only">${esc(note.aside)}</span>` : ''}${esc(note.tail)}`);
  setHtml(dom.noticeText, notes.join(' '));
  dom.noticeList.hidden = !note.button;
  if (note.button) {
    dom.noticeList.setAttribute('data-list', cut ? 'all' : 'short');
    setText(dom.noticeList, note.button);
  }
  dom.notice.hidden = false;

  // A filter that nothing matches.
  dom.empty.hidden = visible.length > 0;
  setHtml(dom.empty, visible.length ? '' : `<p class="empty-title">Nothing on this sheet matches “${esc(query)}”</p>`
    + '<p><button type="button" class="btn" data-clear-search>Clear the filter</button></p>');

  // What a screen reader is told once the sheet is on screen.
  const top = rows.find((row) => row.seed === 1);
  let sentence = `${nameOf(competition)}, ${sheet.eventName}, ordered by ${by}: ${people(rows.length)}.`;
  if (top) {
    const kind = top[by] > 0 ? by : (by === 'average' ? 'single' : 'average');
    sentence += ` Seed 1: ${latinName(top.person)}, ${formatResult(top[kind], format, kind)}.`;
  }
  const all = `${number(rows.length)} ${rows.length === 1 ? 'person' : 'people'}`;
  if (words.length > 0) {
    sentence += visible.length === 0 ? ` Filter “${query}”: nothing matches.`
      : ` Filter “${query}”: ${number(matching.length)} of ${all} ${cut ? `match; the first ${number(visible.length)} are shown` : 'shown'}.`;
  } else if (cut) {
    sentence += ` The first ${number(visible.length)} are shown.`;
  } else if (long) {
    sentence += ` All ${number(rows.length)} are shown.`;
  }
  announce(sentence);
}

// What a screen reader is told about the sheet, once things have settled. '' empties the place at once.
let statusTimer = 0;
function announce(sentence) {
  clearTimeout(statusTimer);
  if (sentence === '') setText(dom.status, '');
  else statusTimer = setTimeout(() => setText(dom.status, sentence), ANNOUNCE_MS);
}

let titleShown = '';
function drawSheet() {
  let now = sheetNow();
  // The data has the competition under an id with other capitals: that one is meant, and the address will say so.
  // (At most twice: once for what the list says, once for what a file says about itself.)
  for (let turn = 0; now.kind === 'other' && turn < 2; turn++) {
    state.comp = now.id;
    now = sheetNow();
  }
  const { entry } = now;
  const kind = now.kind === 'other' ? 'failed' : now.kind;
  const loading = kind === 'loading';

  // The competition as far as it is known: from its file, or from its line in the list.
  let competition = null;
  if (kind === 'sheet') competition = entry.data;
  else if ((loading || kind === 'failed') && list.status === 'ready') {
    competition = list.index.competitions[positionOf(list.index, state.comp)] || null;
  }
  if (competition) {
    // An event that was not held cannot be shown: the competition opens as it would by itself.
    const event = eventShown(competition.events, state.event);
    if (state.event !== '' && event !== state.event) notHeld = state.event;
    state.event = event;
  }
  let view = null;
  if (kind === 'sheet') {
    view = viewOf(competition, state.event, state.wanted);
    if (unchecked) {
      // An order that an address asked for in vain is ignored for good (see wishKept).
      unchecked = false;
      state.wanted = wishKept(state.wanted, view);
      view = viewOf(competition, state.event, state.wanted);
    }
  }
  const before = shown.kind;
  shown = { kind, competition, view };

  const inside = dom.results.contains(document.activeElement) && document.activeElement !== dom.results;
  const chosen = kind !== 'none';
  dom.results.hidden = !chosen;
  dom.skipLink.hidden = !chosen;
  dom.results.classList.toggle('is-loading', loading);
  dom.results.setAttribute('aria-busy', String(loading));

  if (chosen) {
    const head = headOf({ kind, comp: state.comp, competition, countries: meta?.countries, exportDay });
    setHtml(dom.title, head.linked ? compLinkHtml(competition.id, head.heading) : esc(head.heading));
    dom.place.hidden = head.place === null;
    setText(dom.place, head.place || '');
    setText(dom.asOf, head.asOf);
  }
  if (kind === 'failed') showSheetFailure(entry);
  else clearSheetFailure();
  drawEvents(competition && (loading || kind === 'sheet') ? competition : null);

  const title = documentTitle(kind, competition ? nameOf(competition) : '', competition ? eventName(state.event) : '');
  if (title !== titleShown) {
    titleShown = title;
    document.title = title;
  }
  // A sheet is announced by the panel that shows it (below). Here: what was about to be said about the sheet
  // before must not be said about the one that is on its way, "not found" is not true of any other state, and
  // an alert speaks for itself.
  if (kind === 'not-found') announce(NOT_FOUND_STATUS);
  else if (before === 'not-found' || (!loading && kind !== 'sheet')) announce('');
  else if (loading) clearTimeout(statusTimer);

  const known = { event: state.event, eventName: eventName(state.event), wanted: state.wanted, query: state.query, notHeld };
  if (kind === 'sheet') drawPanel({ loading: false, competition, view, ...known });
  else if (loading && competition) drawPanel({ loading: true, competition, view: null, ...known });
  else drawPanel(null);

  // Whatever had the focus and is gone now - an event, a button - hands it to the sheet as a whole.
  const active = document.activeElement;
  if (inside && chosen && (!active || active === document.body || active.closest('[hidden]'))) {
    dom.results.focus({ preventScroll: true });
  }
}

/** Run one drawing of the page. A fault in one part must not leave a half-drawn page behind without a word. */
function drawing(draw) {
  if (!sheets) return;
  try {
    draw();
  } catch (error) {
    console.error(error);
    showAlert(dom.alert, `This page could not be drawn (${error?.message || error}).`, () => location.reload());
  }
}

/** Draw the page from what is asked for and what has arrived. */
function render() {
  drawing(() => {
    drawSheet();
    drawFinder();
    forgetFailures();
  });
}

/**
 * Draw the search alone. Its keys and buttons change nothing under it, and a sheet of two thousand rows must not
 * be looked at again for every letter that is typed above it.
 */
function renderFinder() {
  drawing(drawFinder);
}

let finderQueued = false;
/** Draw the matches with the next frame: typing must never wait for them. */
function scheduleFinder() {
  if (finderQueued) return;
  finderQueued = true;
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    finderQueued = false;
    renderFinder();
  };
  requestAnimationFrame(run);
  setTimeout(run, 150);       // a tab in the background gets no animation frames; it must not stay half-updated
}

// ───────────────────────── wiring ─────────────────────────

function wireFinder() {
  const input = dom.finderInput;

  input.addEventListener('input', () => {
    finder = finderTyped(finder, input.value);
    listIfDue(true);
    scheduleFinder();
    record('find');
  });

  input.addEventListener('focus', () => {
    listIfDue(true);
    // On a phone the keyboard takes the lower half of the screen: the field goes to the top, the matches have the rest.
    if (NARROW.matches && !quietFocus) dom.finder.scrollIntoView({ block: 'start' });
  });

  input.addEventListener('keydown', (event) => {
    // A key that an input method needs to put a character together is not the page's, and neither is a shortcut.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const chosen = state.comp !== '';
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();           // the caret stays where it is
      finder = finderArrow(finder, event.key === 'ArrowDown' ? 1 : -1, chosen, matchesOf(finder.text).length);
      listIfDue(true);
      renderFinder();
      marked?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      const positions = matchesOf(finder.text);
      const { mark } = finderView(finder, chosen, positions.length);
      if (mark < 0) return;             // no row is marked: nothing to open
      event.preventDefault();
      openCompetition(list.index.competitions[positions[mark]]);
    } else if (event.key === 'Escape') {
      const emptied = finderEscape(finder);
      if (!emptied) return;             // nothing to give up: the key is the browser's
      event.preventDefault();
      finder = emptied;
      dom.finderInput.value = '';
      renderFinder();
      record('find');
    }
  });

  dom.finderClear.addEventListener('click', () => {
    finder = startFinder();
    dom.finderInput.value = '';
    renderFinder();
    record('clear');
    focusFinder();
  });

  // The newest competitions that an arrow key brought above a sheet go again when the search is left.
  dom.finder.addEventListener('focusout', (event) => {
    if (dom.finder.contains(event.relatedTarget)) return;
    const left = finderLeft(finder);
    if (left === finder) return;
    finder = left;
    renderFinder();
  });

  // A press on a match, or on the button under the matches, must not take the focus out of the field.
  dom.finderResults.addEventListener('mousedown', (event) => {
    if (event.target.closest('.finder-option, #finder-more')) event.preventDefault();
  });
  dom.finderList.addEventListener('click', (event) => {
    const row = event.target.closest('.finder-option');
    if (!row || list.status !== 'ready') return;
    const position = positionOf(list.index, row.dataset.comp);
    if (position >= 0) openCompetition(list.index.competitions[position]);
  });

  let touched = false;        // the last press came from a finger or a pen, on a screen that has its own keyboard
  dom.finderMore.addEventListener('pointerdown', (event) => {
    touched = event.pointerType !== 'mouse';
  });
  dom.finderMore.addEventListener('click', (event) => {
    finder = finderMore(finder, matchesOf(finder.text).length);
    renderFinder();
    marked?.scrollIntoView({ block: 'nearest' });
    // The focus belongs in the field, where Enter opens the row that is marked now - but a finger that pressed
    // the button would only call up the keyboard of the phone that way, right over the new rows.
    // (A click without a press before it comes from the keyboard.)
    if (event.detail === 0 || !touched) focusFinder(true);
    touched = false;
  });

  dom.again.addEventListener('click', () => {
    listIfDue(true);
    dom.finder.scrollIntoView({ block: 'start' });
    focusFinder();
  });
}

function wireControls() {
  // The skip link moves the focus itself: followed as a link it would add an entry to the browser history.
  dom.skipLink.addEventListener('click', (event) => {
    event.preventDefault();
    dom.results.focus();
  });

  wireFinder();

  dom.events.addEventListener('change', (event) => {
    if (event.target.name !== 'event') return;
    state.event = event.target.value;
    notHeld = '';
    whole = '';
    render();
    record('event');
  });

  // The filter of the sheet: it is drawn with the next frame, so that typing never waits for a long sheet.
  let filterFrame = 0;
  dom.search.addEventListener('input', () => {
    state.query = dom.search.value;
    cancelAnimationFrame(filterFrame);
    filterFrame = requestAnimationFrame(render);
    record('filter');
  });

  // The headings that order the sheet, the buttons of a long sheet, and "Clear the filter".
  dom.panel.addEventListener('click', (event) => {
    const target = event.target.closest('[data-sort], [data-list], [data-clear-search]');
    if (!target || shown.kind !== 'sheet') return;
    if (target.hasAttribute('data-sort')) {
      if (target.getAttribute('aria-pressed') === 'true') return;       // there is no descending order
      const sort = target.getAttribute('data-sort');
      state.wanted = sort;
      render();
      record('sort');
      dom.head.querySelector(`[data-sort="${sort}"]`)?.focus({ preventScroll: true });
    } else if (target.hasAttribute('data-list')) {
      const all = target.getAttribute('data-list') === 'all';
      const inNote = dom.notice.contains(target);
      whole = all ? `${state.comp}/${state.event}` : '';
      render();
      if (inNote) dom.noticeList.focus({ preventScroll: true });
      else if (all) dom.body.rows[SHEET_ROWS]?.querySelector('a, button')?.focus();
      else {
        dom.panel.scrollIntoView({ block: 'start' });
        dom.results.focus({ preventScroll: true });
      }
    } else {
      dom.search.value = '';
      state.query = '';
      render();
      record('clear');
      dom.search.focus();
    }
  });

  // Back and Forward: an entry of the history says what was on screen when it was left. The page does not scroll.
  window.addEventListener('popstate', (event) => {
    if (!meta || !sheets) return;
    clearTimeout(addressTimer);         // what was about to be written belongs to the entry that was left
    restore(event.state);
    syncInputs();
    render();
    writeAddress();
    listIfDue();
  });

  wireThemeSwitch(dom.theme);
}

// Set the page going. This stands last because boot() uses what is defined above; startPage (js/ui/site.js) also
// tells js/ui/theme.js that the script got this far.
startPage(boot, showStartFailure);
