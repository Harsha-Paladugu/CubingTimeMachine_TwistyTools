// Cubing Time Machine – what the pages of the site have in common.
// Every page has a script of its own (js/pages/rankings.js is the one of the rankings). What more than one page needs in
// exactly the same form is kept here, once: the links to the WCA website, the cells of the event strip, the theme
// switch, the start of a page, loading meta.json, and the words for what could not be loaded or is still missing.
//
// Nothing here touches the document while the module is being loaded, so it can be imported in Node as well (see
// tests/site.test.mjs). The functions that work on the page are given the elements they fill, or look the
// document up when they are called.
//
// What it offers:
//   WCA                                   the address of the WCA website, without a slash at the end
//   esc(text)                             text made safe for markup and for the value of an attribute
//   personHtml(wcaId, fullName)           somebody's name as a link to their WCA profile, a local spelling after it
//   compLinkHtml(id, name)                the name of a competition as a link to its page on the WCA website
//   SHORT_NAMES                           event id -> what is printed on the cell of that event ("3BLD")
//   ICON_EVENTS, ICON_CLASS               the events that have a glyph in the icon font, and the class of a glyph
//   eventCellHtml(id, name, retired)      one cell of the event strip: a radio button with icon and short name
//   loadIconFont()                        fetch the icon font once the page is drawn, and say on <html> how that went
//   wireThemeSwitch(button)               make the "Dark mode" button of the masthead work
//   onLeave(field, settle)                call `settle` when a field is left, after the press that left it
//   startPage(boot, fail)                 the last line of a page script: mark the page as started and run `boot`
//   fetchJson(url, fresh)                 fetch a JSON file; the error of a refused request carries the HTTP status
//   checkMeta(data, more)                 refuse a meta.json that does not look right
//   dataVersion(meta)                     what the addresses of the data files end in ("?v=...")
//   loadErrorMessage(error)               the sentence for data that could not be loaded
//   showAlert(box, message, retry)        fill an alert box of the page, with a "Try again" button if wanted
//   exportDayOf(meta)                     the day of the WCA export the data was built from
//   fillExportDate(element, meta)         " as of December 6, 2026", for the footer
//   pendingCompetitions(pending, day, ending)   the sentence about results the WCA had not published yet

import { SUPPORTED_SCHEMA } from '../core/engine.js';
import { isoToDay, formatDate, formatMedium } from '../core/dates.js';
import { splitName, plural } from '../core/text.js';

// ───────────────────────── names that are links ─────────────────────────

export const WCA = 'https://www.worldcubeassociation.org';

const escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (character) => escapeMap[character]);

/** `fullName` is a name as the data files have it: "Latin Name" or "Latin Name (local spelling)". */
export function personHtml(wcaId, fullName) {
  const [name, localName] = splitName(fullName);
  return `<a class="person" href="${WCA}/persons/${encodeURIComponent(wcaId)}" target="_blank" rel="noopener">${esc(name)}</a>`
    + (localName ? ` <span class="local-name">${esc(localName)}</span>` : '');
}

/** `id` is what the WCA website calls the competition in its addresses ("WC2019"). */
export function compLinkHtml(id, name) {
  return `<a href="${WCA}/competitions/${encodeURIComponent(id)}" target="_blank" rel="noopener">${esc(name)}</a>`;
}

// ───────────────────────── the strip of events ─────────────────────────

export const SHORT_NAMES = {
  333: '3x3', 222: '2x2', 444: '4x4', 555: '5x5', 666: '6x6', 777: '7x7',
  '333bf': '3BLD', '333fm': 'FMC', '333oh': 'OH', clock: 'Clock', minx: 'Mega', pyram: 'Pyra',
  skewb: 'Skewb', sq1: 'Sq-1', '444bf': '4BLD', '555bf': '5BLD', '333mbf': 'MBLD',
  '333ft': 'Feet', magic: 'Magic', mmagic: 'M. Magic', '333mbo': 'Old MBLD', fto: 'FTO',
};
// Glyphs available in the cubing icon font (class "event-<id>" unless listed otherwise).
export const ICON_CLASS = { fto: 'unofficial-fto' };
export const ICON_EVENTS = new Set(['222', '333', '333bf', '333fm', '333ft', '333mbf', '333mbo', '333oh', '444', '444bf',
  '555', '555bf', '666', '777', 'clock', 'magic', 'minx', 'mmagic', 'pyram', 'skewb', 'sq1', 'fto']);

/**
 * One cell of the strip: the radio button of an event, with its icon, its short name and - for those who do not
 * see the cell - its full name. An event that is `retired` (the WCA holds it no more) is set apart, in grey and
 * in words; a page that makes no such difference leaves the argument out.
 */
export function eventCellHtml(id, name, retired = false) {
  const iconClass = ICON_EVENTS.has(id) ? (ICON_CLASS[id] || `event-${id}`) : '';
  const icon = iconClass ? `<span class="cubing-icon ${iconClass}" aria-hidden="true"></span>` : '';
  const label = retired ? `${name} (retired event)` : name;
  const short = SHORT_NAMES[id] || name;
  // The spoken name starts with what is printed on the button ("OH, 3x3x3 One-Handed"), so that
  // people who operate the page by voice can say what they see.
  const spoken = [short === name ? '' : name, retired ? 'retired event' : ''].filter(Boolean).join(', ');
  return `<label class="event${retired ? ' is-retired' : ''}" title="${esc(label)}">`
    + `<input type="radio" name="event" value="${esc(id)}">`
    + `<span class="event-face">${icon}<span class="event-name">${esc(short)}</span>`
    + `${spoken ? `<span class="visually-hidden">, ${esc(spoken)}</span>` : ''}</span>`
    + '</label>';
}

// Event icons: the open-source cubing icon font (https://github.com/cubing/icons). Decorative; loaded after the page.
const ICON_STYLESHEET = 'https://cdn.cubing.net/v0/css/@cubing/icons/css';
const ICON_TIMEOUT_MS = 8000;                      // after this long without the icon font its place is given up

/** Load the icon font after the page has been drawn, so that a slow or blocked CDN cannot hold the page up. */
export function loadIconFont() {
  // The stylesheet keeps room for the icons from the start, so that nothing moves when they arrive. They are shown
  // once the font is really there (icons-ready); when it cannot be had, the room is given up (icons-failed).
  // One of the two, once: a font that turns up after the room was given up would only move the page again.
  let settled = false;
  let timer = 0;
  const settle = (ready) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    document.documentElement.classList.add(ready ? 'icons-ready' : 'icons-failed');
  };
  timer = setTimeout(() => settle(false), ICON_TIMEOUT_MS);
  const checkIcons = () => {
    if (!document.fonts?.load) {
      settle(false);
      return;
    }
    document.fonts.load('16px cubing-icons').then((faces) => settle(faces.length > 0), () => settle(false));
  };
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ICON_STYLESHEET;
  link.addEventListener('load', checkIcons);
  link.addEventListener('error', () => settle(false));
  // In front of the page's own stylesheet, so that the page's rules keep the last word.
  const own = document.querySelector('link[rel="stylesheet"]');
  document.head.insertBefore(link, own);
}

// ───────────────────────── the theme switch ─────────────────────────

const THEME_COLORS = { light: '#ffffff', dark: '#191919' };
const systemTheme = () => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const currentTheme = () => document.documentElement.dataset.theme || systemTheme();

function syncThemeButton(button) {
  button.textContent = currentTheme() === 'dark' ? 'Light mode' : 'Dark mode';
  // The colour of the browser's own bars follows a theme that was chosen by hand as well.
  const forced = document.documentElement.dataset.theme;
  for (const tag of document.querySelectorAll('meta[name="theme-color"]')) {
    const own = /dark/.test(tag.getAttribute('media') || '') ? 'dark' : 'light';
    tag.setAttribute('content', THEME_COLORS[forced || own]);
  }
}

/**
 * `button` is the text button of the masthead; it is named after the theme it switches to. A theme that was chosen
 * by hand is kept in localStorage ("ctm-theme"), where js/ui/theme.js finds it before the next page is painted:
 * that is how every page of the site comes up in the same theme.
 */
export function wireThemeSwitch(button) {
  button.addEventListener('click', () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    // Switching back to what the system uses anyway means "follow the system" again, not a fixed choice.
    const fixed = next !== systemTheme();
    if (fixed) document.documentElement.dataset.theme = next;
    else delete document.documentElement.dataset.theme;
    try {
      if (fixed) localStorage.setItem('ctm-theme', next);
      else localStorage.removeItem('ctm-theme');
    } catch { /* not saved, still applied */ }
    syncThemeButton(button);
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => syncThemeButton(button));
  syncThemeButton(button);
}

// ───────────────────────── leaving a field ─────────────────────────

/**
 * Call `settle` once `field` has been left. A press on something else takes the focus at its start, and what
 * `settle` then draws or opens would take the click away from what was pressed. So the call waits for that
 * click, after the listeners below the document have had it and before a link is followed, or for the end of a
 * press that gives no click. A field left with the keyboard is settled once the focus has moved on.
 */
export function onLeave(field, settle) {
  let pressed = false;        // a press on something else is under way
  let left = false;           // ... and it took the focus out of the field
  const done = () => {
    pressed = false;
    if (!left) return;
    left = false;
    settle();
  };
  // A touch gives its mouse events after its pointer events, and the focus moves with the mouse ones.
  for (const type of ['pointerdown', 'mousedown']) {
    document.addEventListener(type, (event) => {
      pressed = event.target !== field;
    }, true);
  }
  document.addEventListener('click', done);
  // A press without a click: let go elsewhere, dragged, cancelled, or one that opens the menu of the browser.
  for (const type of ['pointerup', 'pointercancel', 'mouseup', 'dragend', 'contextmenu']) {
    document.addEventListener(type, () => setTimeout(done, 0), true);
  }
  field.addEventListener('blur', () => {
    if (pressed) left = true;
    else setTimeout(settle, 0);
  });
}

// ───────────────────────── start-up and data loading ─────────────────────────

/**
 * Start a page, once everything in its script is defined. `boot` is the async function that loads the data and
 * draws the page; `fail(message)` has to put a message on the page when that could not be done.
 * js/ui/theme.js shows a message when the script of a page never gets this far. It also takes the "no-js" class off
 * <html>, which hides the controls - but when that one file is what failed to load, this has to do it.
 */
export function startPage(boot, fail) {
  document.documentElement.dataset.app = 'started';
  document.documentElement.classList.remove('no-js');
  boot().catch((error) => {
    console.error(error);
    fail(`The page could not start (${error?.message || error}).`);
  });
}

/**
 * `fresh` asks the server whether its copy is newer than the one the browser has kept.
 * The error of a request the server refused carries the HTTP status as `status`, so that a file that does not
 * exist (404) can be told from a failure; a connection that broke or a file that is not JSON has none.
 * Its message names the address as it was asked for, with the "?v=..." at its end; a page that wants to name
 * the file alone puts its own words together from `status`.
 */
export async function fetchJson(url, fresh) {
  const response = await fetch(url, fresh ? { cache: 'no-cache' } : undefined);
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status} for ${url}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

/**
 * meta.json decides what a whole page shows, so anything that does not look right is refused.
 * Checked here is what every page reads: the schema, the events and their names, the length of the lists and the
 * countries. `more(data)` is what one page needs on top of that; it is only asked once all of this is in order.
 */
export function checkMeta(data, more = () => true) {
  const ok = data && typeof data === 'object'
    && data.schema === SUPPORTED_SCHEMA
    && Array.isArray(data.events) && data.events.length > 0
    && data.events.every((event) => event && typeof event.id === 'string' && typeof event.name === 'string')
    && Number.isInteger(data.topN) && data.topN > 0
    && data.countries && typeof data.countries === 'object'
    && more(data);
  if (!ok) throw new Error('unexpected data format');
  return data;
}

/**
 * Every data file is asked for with "?v=" and this at the end of its address, so that the files of a new build are
 * not taken from the browser's cache. The build time, not the export date: a rebuild of the same export may change
 * the files as well.
 */
export const dataVersion = (meta) => encodeURIComponent(meta.generatedAt || meta.export?.date || '');

/** What the alert of a page says when data could not be loaded; `error` is what fetchJson or a check of the data threw. */
export function loadErrorMessage(error) {
  if (location.protocol === 'file:') {
    return 'Browsers block the data of a page opened straight from disk. '
      + 'Run “python -m http.server” in the folder and open http://localhost:8000.';
  }
  return `Could not load the data (${error?.message || 'network error'}).`;
}

/** `box` is an element with role="alert"; what it held before is replaced. With `retry` a "Try again" button follows the message. */
export function showAlert(box, message, retry) {
  box.replaceChildren();
  const text = document.createElement('span');
  text.textContent = message;
  box.appendChild(text);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.textContent = 'Try again';
    button.addEventListener('click', retry);
    box.appendChild(button);
  }
  box.hidden = false;
}

// ───────────────────────── small print ─────────────────────────

/** A day number, or null when meta.json does not name the day of its export. */
export const exportDayOf = (meta) => isoToDay(String(meta.export?.date || '').slice(0, 10));

/** `element` stands right after the link to the WCA results in the footer; it stays empty when the day is not known. */
export function fillExportDate(element, meta) {
  const exportDay = exportDayOf(meta);
  if (exportDay != null) element.textContent = ` as of ${formatDate(exportDay)}`;
}

/**
 * Competitions that were over when the data was built but whose results the WCA had not published yet.
 * Their results will be filed under the day the competition ended, so the lists from that day on can still change.
 * `pending` is the block of that name in meta.json. With a `day`, only the competitions that had ended by then are
 * counted (they are the ones missing from the picture of that day); null when there is nothing to say.
 * `ending` is how the sentence goes on after the days, up to its full stop: what the news means differs from
 * place to place ("; they will show up here once it has").
 */
export function pendingCompetitions(pending, day = null, ending = '') {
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
  return `The WCA has not yet published the results of ${plural(count, 'competition')} that ended ${when}${ending}.`;
}
