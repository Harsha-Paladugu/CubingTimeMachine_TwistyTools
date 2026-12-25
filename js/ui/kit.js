// Cubing Time Machine – what the pages of the further statistics share: how a page starts, how it gets its files
// (the rounds of a competitor among them), its controls, its address, the field somebody is looked up in and
// how a text gets onto the clipboard.

import { plural, splitName } from '../core/text.js';
import { isoToDay, dayToISO } from '../core/dates.js';
import { prepareEveryone } from '../core/lookup.js';
import { prepareFile } from '../core/engine.js';
import { prepareFast } from '../core/statlib.js';
import { prepareIndex } from '../core/psych.js';
import { prepareHistory, solvesUrl, careerFrom } from '../core/history.js';
import { bucketOf, wordsOf, wordKey, idPrefix, prepareBucket, prepareFind, searchFind } from '../core/person.js';
import {
  esc, loadIconFont, wireThemeSwitch, startPage, fetchJson, checkMeta, dataVersion, loadErrorMessage, showAlert, fillExportDate,
} from './site.js';

export const $ = (id) => document.getElementById(id);

let version = '';

/**
 * Start a page: load the index of the data, then call setup(meta). A failure leaves one message on the page.
 * `icons` is false for a page that shows no event icons, so that it does not ask for their font.
 */
export function start(setup, icons = true) {
  const fail = (message) => {
    document.documentElement.classList.add('is-broken');
    showAlert($('alert'), message, () => location.reload());
  };
  startPage(async () => {
    wireThemeSwitch($('theme-toggle'));
    let meta;
    try {
      meta = checkMeta(await fetchJson('data/meta.json', true), (data) => Number.isInteger(data.firstDay) && Number.isInteger(data.lastDay));
    } catch (error) {
      fail(loadErrorMessage(error));
      return;
    }
    version = dataVersion(meta);
    fillExportDate($('attribution-date'), meta);
    await setup(meta);
    if (icons) loadIconFont();
  }, fail);
}

// Every file is asked for once and kept; a failed request is forgotten, so that the next try asks again.
const kept = new Map();
export function load(path, prepare = (raw) => raw) {
  if (!kept.has(path)) {
    const promise = fetchJson(`data/${path}.json?v=${version}`).then(prepare);
    promise.catch(() => kept.delete(path));
    kept.set(path, promise);
  }
  return kept.get(path);
}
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
/** A file of the statistics (data/stats/<name>.bin) as its bytes; js/core/columns.js reads them. */
export async function loadBytes(name) {
  return fetchBytes(`data/stats/${name}.bin?v=${version}`);
}
export const loadEveryone = (event, kind) => load(`${event}/everyone.${kind}`, (raw) => ({ everyone: prepareEveryone(raw), members: new Map() }));
export const loadRanking = (event, name) => load(`${event}/${name}`, prepareFile);
export const loadFast = (event, kind) => load(`${event}/fast.${kind}`, prepareFast);
export const loadBucket = (id) => load(`persons/${bucketOf(id)}`, (raw) => prepareBucket(raw, bucketOf(id)));
/** Somebody's profile, or null when the data has nobody with that id. */
export async function loadPerson(id) {
  try {
    return (await loadBucket(id)).get(id) || null;
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

// The list of the competitions, as the file has it (`raw`) and as js/core/psych.js reads it (`index`). The file is
// asked for as every page asks for it, without a `prepare`, and read once on top of that.
let competitions = null;
function loadCompetitions() {
  if (!competitions) {
    const promise = load('competitions/index').then((raw) => ({ raw, index: prepareIndex(raw) }));
    promise.catch(() => {
      if (competitions === promise) competitions = null;
    });
    competitions = promise;
  }
  return competitions;
}

// A career is kept once it is whole: one that failed, or came without solves the data has, is asked for again.
const careers = new Map();
/**
 * What somebody did at their competitions, round by round: { visits, solves } as careerFrom (js/core/history.js)
 * gives it, or null when the data has no round lists. `solves` says whether the rounds carry their solves: it is
 * false where the data has none and where their file could not be read. Files of two builds reject with `error.stale`.
 */
export async function loadRounds(id, meta) {
  if (!(meta.history && meta.history.files > 0 && meta.competitions)) return null;
  if (!careers.has(id)) {
    const key = bucketOf(id);
    const promise = Promise.all([
      load(`persons/${key}.history`, (raw) => prepareHistory(raw, key)),
      loadCompetitions(),
      meta.history.solves ? fetchBytes(solvesUrl(key, version)).catch(() => null) : null,
    ]).then(([file, { index }, bytes]) => careerFrom(id, key, file, index, meta.history, bytes));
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

export const reasonOf = (error) => (error && error.status ? `HTTP ${error.status}` : (error && error.message) || 'no answer from the server');

/** Say what is going on (or went wrong) in the line under the heading; '' empties it. */
export function note(text) {
  $('results-note').textContent = text;
}

// ───────────────────────── controls ─────────────────────────

export function fillSelect(select, options, value) {
  select.innerHTML = options.map(([key, label]) => `<option value="${esc(key)}">${esc(label)}</option>`).join('');
  select.value = options.some(([key]) => key === value) ? value : options[0][0];
}

export const hasKind = (event, kind) => Boolean(event[kind] && Number.isInteger(event[kind].firstDay));
export const eventOptions = (meta, kind) => meta.events.filter((event) => !kind || hasKind(event, kind)).map((event) => [event.id, event.name]);
export const KINDS = [['single', 'Single'], ['average', 'Average']];

/** World, the continents, and every country that has rankings of its own, by name. */
export function regionOptions(meta) {
  const countries = Object.values(meta.countries).filter((country) => country[1]).map((country) => [country[1], country[0]]);
  countries.sort((a, b) => a[1].localeCompare(b[1]));
  return [['world', 'World'], ...Object.entries(meta.continents || {}), ...countries];
}
export function regionName(meta, key) {
  if (key === 'world') return 'the world';
  if (meta.continents && meta.continents[key]) return meta.continents[key];
  const country = Object.values(meta.countries).find((item) => item[1] === key);
  return country ? country[0] : key;
}
export const countryName = (meta, id) => (meta.countries && Object.hasOwn(meta.countries, id) ? meta.countries[id][0] : id);

export const clampDay = (meta, day) => (day === null ? meta.lastDay : Math.min(meta.lastDay, Math.max(meta.firstDay, day)));
export function dayField(input, meta, day) {
  input.min = dayToISO(meta.firstDay);
  input.max = dayToISO(meta.lastDay);
  input.value = dayToISO(day);
}
export const readDay = (input) => isoToDay(input.value);

export const params = () => new URLSearchParams(location.search);
/** Write what is on screen into the address; empty values are left out. */
export function writeParams(values) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== '' && value != null) query.set(key, value);
  const text = query.toString();
  try {
    history.replaceState(null, '', `${location.pathname}${text ? `?${text}` : ''}`);
  } catch { /* browsers limit how often this may be called */ }
}

export const personLink = (id, name) => `<a class="person" href="person.html?id=${encodeURIComponent(id)}">${esc(splitName(name)[0])}</a>`;

export function showTable(head, rows) {
  $('table-head').innerHTML = head;
  $('table-body').innerHTML = rows;
  $('table').hidden = rows === '';
}

// ───────────────────────── looking somebody up ─────────────────────────

const MATCHES = 8;            // the matches the list under the field shows

/**
 * Turn a text field and the list under it into the search for a competitor: by the words of a name, or by a
 * WCA id from its year on. onPick(id, name) is called with the one that was chosen. The arrow keys move a mark
 * through the matches, Enter picks the marked one (the first when none is marked) and Escape clears the field
 * and the list.
 */
export function personPicker(input, list, meta, onPick) {
  let token = 0;
  let timer = 0;
  let rows = [];
  let mark = -1;              // the match the arrow keys are on; -1 for none
  const draw = (text) => {
    list.innerHTML = rows.slice(0, MATCHES).map((row, at) => `<li class="finder-option" role="option" aria-selected="${at === mark}" `
      + `data-id="${esc(row.id)}" data-name="${esc(row.name)}">`
      + `<span class="finder-name">${esc(splitName(row.name)[0])}</span> <span class="finder-place">${esc(countryName(meta, row.country))}</span> `
      + `<span class="finder-date">${esc(row.id)}</span> <span class="finder-people">${esc(plural(row.competitions, 'competition'))}</span></li>`).join('')
      || (text ? `<li class="finder-none">${esc(text)}</li>` : '');
  };
  const search = async () => {
    const text = input.value.trim();
    const mine = ++token;
    const prefix = idPrefix(text);
    const words = wordsOf(text);
    const lead = words.find((word) => word.length >= 2);
    rows = [];
    mark = -1;
    if (!prefix && !lead) {
      draw(text ? 'Type at least 2 letters of a name, or a WCA ID.' : '');
      return;
    }
    let found = [];
    try {
      if (prefix) {
        found = Array.from((await loadBucket(prefix)).values()).filter((person) => person.id.startsWith(prefix)).map((person) => ({
          id: person.id, name: person.name, country: person.countries[person.countries.length - 1], competitions: person.competitions.length,
        }));
      } else {
        found = searchFind(await load(`persons/find-${wordKey(lead)}`, (raw) => prepareFind(raw, wordKey(lead))), words);
      }
    } catch (error) {
      if (mine === token && error.status !== 404) {
        draw(`Could not load the names (${reasonOf(error)}).`);
        return;
      }
    }
    // An answer that arrives after the next search, or after a pick, is dropped: the keys act on what is listed.
    if (mine !== token) return;
    rows = found;
    draw(rows.length ? '' : `No one found for “${text}”.`);
  };
  // Empty the field and the list; a search that is under way is dropped.
  const clear = () => {
    token++;
    clearTimeout(timer);
    rows = [];
    mark = -1;
    list.innerHTML = '';
    input.value = '';
  };
  const pick = (row) => {
    clear();
    onPick(row.id, row.name);
  };
  input.addEventListener('input', () => {
    // The list on screen is of the earlier text now: the keys wait for the matches of this one, and a search for
    // an earlier text that is still under way is dropped. A click still picks.
    token++;
    rows = [];
    mark = -1;
    clearTimeout(timer);
    timer = setTimeout(search, 150);
  });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const shown = Math.min(rows.length, MATCHES);
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && shown > 0) {
      event.preventDefault();
      const down = event.key === 'ArrowDown';
      mark = mark < 0 ? (down ? 0 : shown - 1) : (mark + (down ? 1 : shown - 1)) % shown;
      draw('');
      list.children[mark].scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && shown > 0) {
      event.preventDefault();
      pick(rows[Math.max(mark, 0)]);
    } else if (event.key === 'Escape' && (input.value !== '' || list.childElementCount > 0)) {
      event.preventDefault();
      clear();
    }
  });
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const option = event.target.closest('.finder-option');
    if (option) pick({ id: option.dataset.id, name: option.dataset.name });
  });
}

// ───────────────────────── copying ─────────────────────────

/**
 * Put a text on the clipboard: true when the clipboard took it. Where it did not, the text is shown in a prompt
 * under the line `ask`, to be copied by hand, and the answer is false.
 */
export async function copy(text, ask) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt(ask, text);
    return false;
  }
}

// What the pages need from the modules below this one, handed on so that they have one place to import from.
export { number, plural } from '../core/text.js';
export { esc } from './site.js';
