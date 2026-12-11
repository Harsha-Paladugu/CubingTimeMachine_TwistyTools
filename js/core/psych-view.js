// Psych sheets as they were: what the page shows and says, worked out without a document.
//
// Pure functions, no DOM access, so the same module runs in the browser and in
// Node (see tests/psych-view.test.mjs).
//
// js/core/psych.js reads the data files and builds a sheet. js/pages/psych.js fetches those files and puts
// everything on the page (psych.html). What lies between the two is kept here, where it can be tested
// without a browser: what an address asks for and how the page writes one, what an entry of the browser
// history remembers, which file is asked for when, what stands in the place of a sheet while its file is
// on the way or cannot be had, which matches of the search are on the page and which of them is marked -
// and every sentence of the page, word for word.
//
// What is in here:
//   FIND_ROWS, FIND_MORE                      how many matches the search shows at first, and how many more it adds
//   SHEET_ROWS, SHEET_SLACK                   where a long sheet is cut, and how much longer it has to be for that
//   ADDRESS_MS, ANNOUNCE_MS                   how long typing has to pause before the address is rewritten, and before something is announced
//   KEPT_COMPETITIONS                         how many competitions stay in memory
//   MAX_ID, SHOWN_ID                          how long the id of a competition can be, and how much of an unknown one is repeated
//   readAddress(search)                       what a query string asks for: competition, event, order and filter
//   addressOf(state, known)                   the query string of what is on screen
//   saveEntry(state, find)                    what an entry of the browser history remembers
//   readEntry(saved)                          the same read back; null for an entry of another page
//   writeRule(change)                         whether a change makes a new entry of the history, and how long the address waits for it
//   canBeId(text)                             whether a text from an address can be the id of a competition
//   listedAs(index, id)                       the id the list of competitions has for an id, whatever the case of its letters
//   listUrl(version)                          the address of the list of competitions
//   competitionUrl(id, version)               the address of the file of one competition
//   listWanted(known)                         whether the list of competitions is to be asked for now
//   sheetState(known)                         what stands in the place of the sheet: nothing, "Loading", the sheet, a failure, "not found"
//   dropped(used, needed, limit)              the competitions that are let go from memory
//   defaultEvent(events)                      the event a competition opens with
//   eventShown(events, asked)                 the event that is shown when `asked` was asked for
//   chosenState(competition)                  what is asked for when a competition is chosen from the matches
//   orderOf(eventId, wanted, hasAverage)      the order of a sheet, the order it starts out with, and whether there is a choice
//   wishKept(wanted, order)                   what is left of an order that an address asked for
//   sheetView(competition, eventId, wanted)   the rows of a sheet in the order they are shown in, with that order
//   hasWords(text)                            whether the search field holds a word to look for
//   startFinder(text)                         the search before anything was done in it
//   finderTyped(finder, text)                 ... after typing
//   finderArrow(finder, step, chosen, total)  ... after Arrow Down or Arrow Up
//   finderEscape(finder)                      ... after Escape; null when the key does nothing
//   finderMore(finder, total)                 ... after "Show 30 more"
//   finderLeft(finder)                        ... after the focus has left it
//   finderView(finder, chosen, total)         whether the matches are on the page, how many rows, which one is marked, how many more can come
//   spanOf(index)                             how many competitions the list has, and the years it reaches from and to
//   finderNote(search)                        the sentence above the matches
//   moreLabel(count)                          what the button under the matches says
//   START_TITLE                               the title of the document while no competition is on screen
//   documentTitle(kind, competition, event)   the title of the document
//   LOADING_HEADING, NOT_FOUND_HEADING        what the heading of the sheet says in place of a name
//   NOT_FOUND_STATUS                          what a screen reader is told when the data has no such competition
//   nameOf(competition)                       the name of a competition as it is shown
//   hostName(competition, countries)          the name of the country a competition took place in
//   cityAndCountry(competition, countries)    where a competition took place
//   matchTexts(competition, countries)        the four texts of a match: name, place, dates, people
//   headLines(competition, countries)         the two lines under the name of a competition
//   headOf(known)                             the head of the sheet: the heading and the two lines under it
//   notFoundSentence(comp, exportDay)         what the page says about an id that the data does not have
//   reasonOf(error)                           why a file could not be had, as the alert of the page puts it
//   listFailure(error), sheetFailure(error)   the sentences for a list of competitions, and for a competition, that could not be loaded
//   hasCompetitionFiles(meta)                 whether this copy of the data holds what psych sheets are made from
//   dataNote(competitions, exportDay)         the last sentences of the small print

import { isCompetitionId, positionOf, searchCompetitions, sheetOf, defaultOrder } from './psych.js';
import { yearOf, formatLong, formatMedium, formatRange } from './dates.js';
import { number, plural, people } from './text.js';
import { cutQuery } from './url.js';

// ───────────────────────── the numbers of the page ─────────────────────────

export const FIND_ROWS = 10;              // matches of the search that are shown at first ...
export const FIND_MORE = 30;              // ... and how many "Show 30 more" adds to them
export const SHEET_ROWS = 500;            // a long sheet shows this many rows until all of them are asked for ...
export const SHEET_SLACK = 20;            // ... and "long" begins this many rows above that: no button in place of a few rows
export const ADDRESS_MS = 300;            // typing has to pause this long before the address is rewritten
export const ANNOUNCE_MS = 800;           // ... and this long before a screen reader is told what is on the page now
export const KEPT_COMPETITIONS = 20;      // the competitions used last stay in memory: going back to one loads nothing
export const MAX_ID = 64;                 // twice the longest id there is; nothing longer is asked for
export const SHOWN_ID = 40;               // this much of an id that the data does not have is repeated on the page

// ───────────────────────── the address, and the history ─────────────────────────

const isOrder = (value) => value === 'single' || value === 'average';
const textOf = (value) => (typeof value === 'string' ? value : '');

/**
 * Read a query string ("?comp=WC2015&event=333bf") into what it asks for:
 *   comp     the id of the competition, as it is spelled there; '' when the address names none
 *   event    the id of the event; '' when it names none
 *   wanted   the order that is asked for, "single" or "average"; '' for none and for anything else
 *   query    the words of the filter, cut to the length the filter box accepts
 * Nothing in it is checked against the data: whether there is such a competition, whether it held
 * that event and whether its sheet can be ordered that way is known only once its file is here
 * (see sheetState, eventShown and wishKept).
 */
export function readAddress(search) {
  const params = new URLSearchParams(search);
  const comp = params.get('comp') || '';
  // Event, order and filter belong to a sheet: without a competition there is nothing they could mean.
  if (comp === '') return { comp, event: '', wanted: '', query: '' };
  const sort = params.get('sort');
  return {
    comp,
    event: params.get('event') || '',
    wanted: isOrder(sort) ? sort : '',
    query: cutQuery(params.get('q') || ''),
  };
}

/**
 * The query string of what is on screen: "" or "?comp=...", with the parameters always in the
 * order comp, event, sort, q. What goes without saying is left out, so that the address of a sheet
 * stays as short as the sheet is plain: the event when it is the one the competition opens with,
 * the order when it is the one the sheet starts out with, the filter when it is empty. Anything
 * else an address may have carried is not written back.
 *
 * `state` is { comp, event, wanted, query } as readAddress returns it. `known` says what is known
 * of the competition by now:
 *   events   the events it held (from its file, or from its line in the list)
 *   order    { by, start } of the sheet on screen (see orderOf), which takes the file
 * For as long as one of them is missing, that part of the address stays as it was asked for:
 * nothing can be said against it yet.
 */
export function addressOf(state, known = {}) {
  if (!state.comp) return '';
  const params = new URLSearchParams();
  params.set('comp', state.comp);
  const events = Array.isArray(known.events) ? known.events : null;
  const event = events ? eventShown(events, state.event) : state.event;
  if (event && !(events && event === defaultEvent(events))) params.set('event', event);
  let sort = isOrder(state.wanted) ? state.wanted : '';
  if (known.order) sort = known.order.by === known.order.start ? '' : known.order.by;
  if (sort) params.set('sort', sort);
  const query = cutQuery(String(state.query || '').trim());
  if (query) params.set('q', query);
  return `?${params.toString()}`;
}

/**
 * What an entry of the browser history remembers, so that Back, Forward and Reload bring back what
 * was on screen. The address alone is not enough for that: the words in the search field (`find`)
 * are not in it - half-typed words are not a view to pass on -, and neither is an order that was
 * asked for but makes no difference on the sheet of this event.
 */
export function saveEntry(state, find) {
  return { psych: 1, comp: state.comp, event: state.event, wanted: state.wanted, query: state.query, find };
}

/**
 * Read an object that saveEntry() made: { comp, event, wanted, query, find } - or null when it is
 * not one (the entry of an address somebody typed or followed, or of another page).
 * Like readAddress, it trusts nothing in it and checks nothing against the data.
 */
export function readEntry(saved) {
  if (!saved || typeof saved !== 'object' || saved.psych !== 1 || typeof saved.comp !== 'string') return null;
  const find = cutQuery(textOf(saved.find));
  if (saved.comp === '') return { comp: '', event: '', wanted: '', query: '', find };
  return {
    comp: saved.comp,
    event: textOf(saved.event),
    wanted: isOrder(saved.wanted) ? saved.wanted : '',
    query: cutQuery(textOf(saved.query)),
    find,
  };
}

/**
 * How a change reaches the address and the history. `change` is what was changed:
 *   "competition"   a competition was chosen from the matches. This alone makes a new entry: Back
 *                   leads from a sheet to what was on screen before it - the search with its
 *                   words, or the sheet before
 *   "filter", "find"   the words of the filter, or of the search field: the entry is rewritten once
 *                   typing has paused for ADDRESS_MS (browsers limit how often that may be done)
 *   anything else   the event, the order, an emptied field: the entry is rewritten at once
 * Returns { push, wait }: whether a new entry is made, and for how many milliseconds without
 * another change the address waits.
 */
export function writeRule(change) {
  if (change === 'competition') return { push: true, wait: 0 };
  return { push: false, wait: change === 'filter' || change === 'find' ? ADDRESS_MS : 0 };
}

// ───────────────────────── the files, and when they are asked for ─────────────────────────

/**
 * Whether a text from an address can be the id of a competition. Only then is its file asked for:
 * the id becomes the name of that file. Letters and digits only (see isCompetitionId), and no
 * longer than MAX_ID.
 */
export function canBeId(text) {
  return isCompetitionId(text) && text.length <= MAX_ID;
}

/**
 * The id under which the list of competitions has a competition: `id` itself, the same id with
 * other capitals ("wc2015" is listed as "WC2015"), or '' when the list has no such competition.
 * The list never holds two ids that differ in nothing but the case of their letters.
 */
export function listedAs(index, id) {
  if (!canBeId(id)) return '';
  if (positionOf(index, id) >= 0) return id;
  // An id is one word, and the search ranks nothing above the competition whose whole id that word is.
  const [best] = searchCompetitions(index, id, 1);
  if (best === undefined) return '';
  const listed = index.competitions[best].id;
  return listed.toLowerCase() === id.toLowerCase() ? listed : '';
}

/**
 * The addresses of the two kinds of file. `version` is what dataVersion of js/ui/site.js makes of
 * meta.json: it ends every address, so that the files of a new build are not taken from the
 * browser's cache.
 */
export const listUrl = (version) => `data/competitions/index.json?v=${version}`;

export function competitionUrl(id, version) {
  // Nothing but an id is ever made part of a path.
  if (!canBeId(id)) throw new Error('not the id of a competition');
  return `data/competitions/${id}.json?v=${version}`;
}

/**
 * Whether the list of competitions is to be asked for now. It is the one big file of the page, and
 * a sheet that is opened by its address does not need it: the file of that competition is asked
 * for first and alone, and the list follows when it has arrived or failed. A browser that was told
 * to save data does not get the list on that occasion at all, only when it is needed. `known` is
 *   comp, file, list   as for sheetState
 *   saveData   the browser asks to save data (navigator.connection.saveData)
 *   used       somebody is at the search right now: its field has the focus, or "Look up another
 *              competition" was pressed. Nobody is kept waiting there: the list is asked for at once
 *   open       the matches are on the page and wait for the list, with nobody at the field: words
 *              that Reload or Back brought back into it. The file keeps its turn; the list follows
 *              it also for a browser that saves data, because the matches cannot do without
 */
export function listWanted({ comp, file, list, saveData, used, open }) {
  if (list !== 'waiting') return false;       // asked for once; after a failure only "Try again" asks again
  if (!comp || used) return true;
  const due = open || !saveData;
  if (!canBeId(comp)) return due;             // no file is asked for under such a name, so none is in the way
  if (file === 'missing') return true;        // only the list can say whether there is such a competition
  if (file !== 'ready' && file !== 'failed' && file !== 'other') return false;      // the file first, and alone
  return due;
}

/**
 * What stands in the place of the sheet. `known` is
 *   comp    the id in the address; '' when it names no competition
 *   file    what became of the file of that competition: "loading" while it is on its way, "ready",
 *           "failed", "missing" when the server has no such file, and "other" when the file that
 *           came says that it is the competition `other`
 *   list    what became of the list of competitions: "waiting" while nobody has asked for it,
 *           "loading", "ready" or "failed"
 *   other   the id the data has for this competition where that is known: from the file itself,
 *           or - for a missing file - from the list (see listedAs: '' when the list has none)
 * Returns { kind }, and with the kind "other" also the `id` to go on with:
 *   none        no competition is chosen
 *   loading     the file is on its way - or it is missing, and the list has yet to say why
 *   sheet       the file is here
 *   failed      the file could not be loaded: also when the list has the id and the server does not
 *   not-found   the data has no such competition: the text cannot be an id, or the file is missing
 *               and the list does not have the id (or cannot be asked, because it failed itself)
 *   other       the data has the competition under the id `id`: the address is to be corrected
 * Only the competition that is asked for now has a say in this: an answer that arrives for
 * another one changes nothing on the page.
 */
export function sheetState({ comp, file, list, other }) {
  if (!comp) return { kind: 'none' };
  if (!canBeId(comp)) return { kind: 'not-found' };
  if (file === 'ready') return { kind: 'sheet' };
  if (file === 'failed') return { kind: 'failed' };
  if (file === 'other') return other && other !== comp ? { kind: 'other', id: other } : { kind: 'failed' };
  if (file !== 'missing') return { kind: 'loading' };
  if (list === 'failed') return { kind: 'not-found' };
  if (list !== 'ready') return { kind: 'loading' };
  if (!other) return { kind: 'not-found' };
  return other === comp ? { kind: 'failed' } : { kind: 'other', id: other };
}

/**
 * The competitions that are let go from memory. `used` lists the ids of those that are kept, the
 * one that was used longest ago first; `needed(id)` says which of them cannot go (the one on
 * screen, one whose file is still on its way). Returns the ids to drop so that `limit` stay:
 * those used longest ago.
 */
export function dropped(used, needed = () => false, limit = KEPT_COMPETITIONS) {
  const drop = [];
  let extra = used.length - limit;
  for (const id of used) {
    if (extra <= 0) break;
    if (needed(id)) continue;
    drop.push(id);
    extra--;
  }
  return drop;
}

// ───────────────────────── events and orders ─────────────────────────

/** The event a competition opens with: the 3x3x3 Cube if it was held, otherwise the first of `events`. */
export function defaultEvent(events) {
  return events.includes('333') ? '333' : events[0] || '';
}

/** The event that is shown when `asked` was asked for: that one if the competition held it, otherwise the one it opens with. */
export function eventShown(events, asked) {
  return events.includes(asked) ? asked : defaultEvent(events);
}

/**
 * What is asked for when a competition is chosen from the matches: that competition, the event it
 * opens with, no order and no filter. `competition` is its line in the list.
 */
export function chosenState(competition) {
  return { comp: competition.id, event: defaultEvent(competition.events), wanted: '', query: '' };
}

/**
 * How a sheet is ordered. `wanted` is the order somebody asked for ('' for none), `hasAverage`
 * says whether anybody on the sheet has an average. Returns
 *   by       "average" or "single": the order of the sheet
 *   start    the order it starts out with: the one the WCA ranks the event by - but by single
 *            where nobody has an average, because there is nothing else to order by then
 *   choice   whether the sheet can be ordered either way
 * A wish that cannot be met is not an error: the sheet is then in the order it starts out with.
 */
export function orderOf(eventId, wanted, hasAverage) {
  const start = hasAverage ? defaultOrder(eventId) : 'single';
  const choice = Boolean(hasAverage);
  return { by: choice && isOrder(wanted) ? wanted : start, start, choice };
}

/**
 * What is left of an order that an address asked for, once the sheet is here (`order` is what
 * orderOf says about it): the wish itself when it changes the sheet, and '' when it asks for an
 * order the sheet does not have or for the one it starts out with anyway. Such a wish is ignored
 * for good, so that it does not come true later, on the sheet of another event.
 * (An order that was asked for by pressing a heading is another matter: it stays while the events
 * of one competition are looked through.)
 */
export function wishKept(wanted, order) {
  return order.choice && isOrder(wanted) && wanted !== order.start ? wanted : '';
}

/**
 * The sheet of one event as the page shows it: { rows, by, start, choice } - the rows of sheetOf
 * in the order `by`, and what orderOf says about that order.
 */
export function sheetView(competition, eventId, wanted) {
  // Without a single average on the sheet both orders are the same one: whichever is asked of
  // sheetOf here, the rows come back ordered by single.
  const rows = sheetOf(competition, eventId, isOrder(wanted) ? wanted : defaultOrder(eventId));
  return { rows, ...orderOf(eventId, wanted, rows.some((row) => row.average > 0)) };
}

// ───────────────────────── looking up a competition ─────────────────────────

// What the search makes its words of (searchCompetitions in js/core/psych.js): letters and digits. Accents
// and the two letters that are apostrophes are dropped first, and whatever else there is only stands
// between two words.
const DROPPED = /[\u0300-\u036f\u02bb\u02bc]/g;
const PART_OF_A_WORD = /[\p{L}\p{N}\p{M}]/u;

/**
 * Whether the search field holds a word to look for. Spaces and punctuation alone are none: the
 * search answers them as it answers an empty field, with the newest competitions, and the page must
 * not call those matches.
 */
export const hasWords = (text) => PART_OF_A_WORD.test(text.normalize('NFD').replace(DROPPED, ''));

/** Whether the search field holds nothing, or nothing but spaces. */
const isBlank = (text) => text.trim() === '';

/**
 * The search as it stands before anything was done in it - with `text` in the field when an entry
 * of the history brings words back. It is a small machine with four parts:
 *   text    what the field holds
 *   rows    how many rows of matches are asked for: FIND_ROWS, and FIND_MORE more with every "Show 30 more"
 *   mark    the row that Enter opens, counted from 0; -1 when none is marked. As soon as the field
 *           holds a word this is the first row - the best match -, without one only an arrow key marks a row
 *   asked   the newest competitions were asked for with an arrow key while a competition is on
 *           screen and the field is empty (see finderView)
 * Every function below returns a new one and leaves the one it was given alone. `rows` and `mark`
 * say what is wanted; how much of it there is depends on the matches, and finderView works that out.
 */
export function startFinder(text = '') {
  return { text, rows: FIND_ROWS, mark: hasWords(text) ? 0 : -1, asked: false };
}

/** Typing: the best match is marked and the rows start again at FIND_ROWS. An emptied field also ends what an arrow key asked for. */
export function finderTyped(finder, text) {
  return { ...startFinder(text), asked: finder.asked && text !== '' };
}

/**
 * Arrow Down (`step` 1) or Arrow Up (-1). `chosen` says whether a competition is on screen, `total`
 * how many matches there are. The mark moves by one row and goes round at the ends; with no row
 * marked yet it goes to the first row, or with Arrow Up to the last. Where the matches are not on
 * the page - above a sheet, with an empty field - the key brings the newest competitions and marks
 * the first of them.
 */
export function finderArrow(finder, step, chosen, total) {
  const view = finderView(finder, chosen, total);
  if (!view.open) return { ...finder, rows: FIND_ROWS, mark: 0, asked: true };
  if (view.rows === 0) return finder;
  let mark = step > 0 ? 0 : view.rows - 1;
  if (view.mark >= 0) mark = (view.mark + step + view.rows) % view.rows;
  return { ...finder, mark };
}

/**
 * Escape empties the field and gives up what an arrow key asked for. Returns null when there is
 * nothing of either: the key is then left to the browser.
 */
export function finderEscape(finder) {
  return finder.text === '' && !finder.asked ? null : startFinder();
}

/** "Show 30 more": FIND_MORE rows more (or as many as are left), the first of the new ones marked. */
export function finderMore(finder, total) {
  const shown = Math.min(finder.rows, total);
  return shown < total ? { ...finder, rows: shown + FIND_MORE, mark: shown } : finder;
}

/**
 * The focus has left the search. Matches of typed words stay where they are. The newest
 * competitions that an arrow key brought go again: nothing was typed that would be worth keeping.
 */
export function finderLeft(finder) {
  if (!finder.asked) return finder;
  return hasWords(finder.text) ? { ...finder, asked: false } : startFinder(finder.text);
}

/**
 * What of the search is on the page. `chosen` says whether a competition is on screen (the address
 * names one - also while its sheet is loading, could not be loaded or was not found), `total` how
 * many matches there are for the text in the field (none while the list is still on its way).
 * Returns
 *   open   whether the matches are on the page. They are while no competition is chosen (then the
 *          newest competitions stand there), while the field holds anything but spaces, and after an
 *          arrow key has asked for them
 *   rows   how many rows of matches there are
 *   mark   the row that Enter opens; -1 when none is marked
 *   more   how many rows the button under them would add; 0 when no match is left
 */
export function finderView(finder, chosen, total) {
  const open = !chosen || !isBlank(finder.text) || finder.asked;
  const rows = open ? Math.max(0, Math.min(finder.rows, total)) : 0;
  return {
    open,
    rows,
    mark: Math.min(finder.mark, rows - 1),
    more: open ? Math.min(FIND_MORE, total - rows) : 0,
  };
}

/**
 * What the sentence above the newest competitions says about the list as a whole: how many
 * competitions it has (`count`), the year the first of them began in and the year the last one
 * ended in. The list is in the order of the first days, so these are its two ends.
 */
export function spanOf(index) {
  const { competitions, count } = index;
  return { count, firstYear: yearOf(competitions[0].start), lastYear: yearOf(competitions[count - 1].end) };
}

/**
 * The sentence above the matches. `search` is
 *   loading   the list of competitions is still on its way
 *   text      what the field holds
 *   total     how many competitions match it
 *   rows      how many of them are on the page
 *   count, firstYear, lastYear   what spanOf says about the list
 */
export function finderNote({ loading, text, total, rows, count, firstYear, lastYear }) {
  if (loading) return 'Loading the list of competitions…';
  if (!hasWords(text)) return `The newest of ${plural(count, 'competition')} from ${firstYear} to ${lastYear}.`;
  if (total === 0) return `No competition matches “${text.trim()}”. Try fewer words, or a part of the name, the city or the year.`;
  if (total > rows) return `${number(total)} competitions match; the first ${number(rows)} are shown.`;
  return `${plural(total, 'competition')} ${total === 1 ? 'matches' : 'match'}.`;
}

/** What the button under the matches says: how many rows it adds. */
export const moreLabel = (count) => `Show ${number(count)} more`;

// ───────────────────────── titles, and the head of a sheet ─────────────────────────

export const START_TITLE = 'Cubing Time Machine – psych sheets of past WCA competitions';
export const LOADING_HEADING = 'Loading…';
export const NOT_FOUND_HEADING = 'Competition not found';
export const NOT_FOUND_STATUS = 'Competition not found.';

/**
 * The title of the document. `kind` is the kind of sheetState, `competition` the name of the
 * competition and `event` the name of the event - both as far as they are known. Competition and
 * event are named as soon as there is a name, also while the sheet is loading or could not be
 * loaded: the title is what a bookmark and the header of a printed page say.
 */
export function documentTitle(kind, competition = '', event = '') {
  if (kind === 'not-found') return `${NOT_FOUND_HEADING} · Cubing Time Machine`;
  if (kind === 'none' || !competition) return START_TITLE;
  return `${competition} – ${event} psych sheet · Cubing Time Machine`;
}

/** The name of a competition as it is shown. A name with nothing to read in it could not be a heading or a link: the id stands in. */
export function nameOf(competition) {
  return competition.name.trim() === '' ? competition.id : competition.name;
}

/**
 * The name of the country a competition took place in. `competition` is one from its file or a
 * line of the list, `countries` the block of that name in meta.json. The name comes from meta.json,
 * like the names of the countries people represent, so that one country has one name on the page.
 * A competition can also take place in several countries at once; nobody represents such a "country",
 * meta.json does not list it, and the name that the competition data has for it is used.
 */
export function hostName(competition, countries) {
  const listed = countries && Object.hasOwn(countries, competition.country) ? countries[competition.country] : null;
  if (Array.isArray(listed) && typeof listed[0] === 'string' && listed[0] !== '') return listed[0];
  return competition.countryName || competition.country;
}

/**
 * Where a competition took place: "city, country" - or the country alone when the data names no
 * city. The spaces that a few cities of the data begin or end with would stand in front of the
 * comma, so they are taken off.
 */
export function cityAndCountry(competition, countries) {
  const city = competition.city.trim();
  const country = hostName(competition, countries);
  return city === '' ? country : `${city}, ${country}`;
}

/** The four texts of a match of the search: the name of the competition, where and when it took place, and how many people competed. */
export function matchTexts(competition, countries) {
  return {
    name: nameOf(competition),
    place: cityAndCountry(competition, countries),
    dates: formatRange(competition.start, competition.end),
    people: people(competition.people),
  };
}

/**
 * The two lines under the name of a competition:
 *   place   where and when it took place
 *   asOf    the day its sheets look back from: the day before it began
 */
export function headLines(competition, countries) {
  return {
    place: `${cityAndCountry(competition, countries)} · ${formatRange(competition.start, competition.end)}`,
    asOf: `Personal bests and world ranks as of ${formatLong(competition.start - 1)}, the day before it began.`,
  };
}

/**
 * The head of the sheet. `known` is
 *   kind          the kind of sheetState (any but "none")
 *   comp          the id in the address
 *   competition   the competition as far as it is known: from its file, else its line in the list,
 *                 else null (a sheet opened by its address knows nothing until one of them is here)
 *   countries     the block of that name in meta.json
 *   exportDay     the day of the WCA export the data was built from, or null
 * Returns
 *   heading   what the heading says
 *   linked    whether that is the name of the competition, which is the link to it on the WCA website
 *   place     the line under it; null when that line is not there at all
 *   asOf      the line after that
 */
export function headOf({ kind, comp, competition, countries, exportDay }) {
  if (kind === 'not-found') {
    return { heading: NOT_FOUND_HEADING, linked: false, place: null, asOf: notFoundSentence(comp, exportDay) };
  }
  if (competition) return { heading: nameOf(competition), linked: true, ...headLines(competition, countries) };
  // Nothing but the address is known. A sheet that could not be loaded is at least called by its id.
  return { heading: kind === 'failed' ? comp : LOADING_HEADING, linked: false, place: '', asOf: '' };
}

/**
 * What the page says about an id that the data does not have. `comp` is the id as the address
 * spells it - anything at all, so only its first SHOWN_ID characters are repeated -, `exportDay`
 * the day of the WCA export the data was built from, or null when that is not known.
 */
export function notFoundSentence(comp, exportDay) {
  const id = Array.from(comp).slice(0, SHOWN_ID).join('');
  const built = exportDay == null ? '' : ` (WCA export of ${formatMedium(exportDay)})`;
  return `This data has no competition with the id “${id}”. The address may be misspelt, or the results of the competition `
    + `had not been published when the data was built${built}. Look it up by name in the field above.`;
}

// ───────────────────────── what could not be loaded ─────────────────────────

/**
 * Why a file could not be had, in the words of the error that fetching or checking it threw.
 * The address of a data file ends in the version of the data ("?v=..."), which says nothing to
 * whoever reads the message and is left out.
 */
export function reasonOf(error) {
  return String(error?.message || 'network error').replace(/\?v=[^\s)]*/g, '');
}

export const listFailure = (error) => `The list of competitions could not be loaded (${reasonOf(error)}). Without it no competition can be looked up.`;

export const sheetFailure = (error) => `The psych sheets of this competition could not be loaded (${reasonOf(error)}).`;

// ───────────────────────── small print ─────────────────────────

/**
 * Whether this copy of the data holds the competition files that psych sheets are made from.
 * The build can leave them out; meta.json then has no "competitions" block, and the page must not
 * ask for a single one of them.
 */
export function hasCompetitionFiles(meta) {
  const count = meta?.competitions?.count;
  return Number.isFinite(count) && count > 0;
}

/**
 * The last sentences of the small print. `competitions` is the block of that name in meta.json,
 * `exportDay` the day of the WCA export the data was built from, or null when that is not known.
 */
export function dataNote(competitions, exportDay) {
  const of = exportDay == null ? '' : ` of ${formatMedium(exportDay)}`;
  const lines = Number.isFinite(competitions.entries) && competitions.entries > 0
    ? `, ${plural(competitions.entries, 'line')} in all – one for everybody in every event they took part in`
    : '';
  return `Built from the WCA results export${of}: the psych sheets of ${plural(competitions.count, 'competition')}${lines}. `
    + 'A competition whose results the WCA had not published by then is not here yet.';
}
