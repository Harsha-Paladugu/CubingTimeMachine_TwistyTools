// Unit tests of what the psych sheet page shows and says (js/core/psych-view.js). Run with:  node --test tests/psych-view.test.mjs
//
// This file is plain ASCII on purpose: characters outside ASCII are built from their code points
// (see `ch` below), so no editor or tool can change them by accident.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import * as view from '../js/core/psych-view.js';
import {
  FIND_ROWS, FIND_MORE, SHEET_ROWS, SHEET_SLACK, ADDRESS_MS, ANNOUNCE_MS, KEPT_COMPETITIONS, MAX_ID, SHOWN_ID,
  readAddress, addressOf, saveEntry, readEntry, writeRule,
  canBeId, listedAs, listUrl, competitionUrl, listWanted, sheetState, dropped,
  defaultEvent, eventShown, chosenState, orderOf, wishKept, sheetView,
  hasWords, startFinder, finderTyped, finderArrow, finderEscape, finderMore, finderLeft, finderView, spanOf, finderNote, moreLabel,
  START_TITLE, documentTitle, LOADING_HEADING, NOT_FOUND_HEADING, NOT_FOUND_STATUS,
  nameOf, hostName, cityAndCountry, matchTexts, headLines, headOf, notFoundSentence,
  reasonOf, listFailure, sheetFailure, hasCompetitionFiles, dataNote,
} from '../js/core/psych-view.js';
import { prepareIndex, prepareCompetition, sheetOf, searchCompetitions } from '../js/core/psych.js';
import { formatRange, formatLong, formatMedium } from '../js/core/dates.js';

const ch = (...codePoints) => String.fromCodePoint(...codePoints);
// Browsers put narrow or non-breaking spaces into dates, so white space is normalised before a date is compared.
const tidy = (text) => text.replace(/\s+/g, ' ');

const ELLIPSIS = ch(0x2026);
const DASH = ch(0x2013);                  // the en dash of a range and of a title
const DOT = ch(0xB7);                     // the middle dot between the parts of a line
const quoted = (text) => `${ch(0x201C)}${text}${ch(0x201D)}`;

// The number of a day as the files write it: days since 1970-01-01, counted in UTC.
const day = (year, month, dayOfMonth) => Date.UTC(year, month - 1, dayOfMonth) / 86400000;

const SAO_PAULO = `S${ch(0xE3)}o Paulo`;
const COTE = `C${ch(0xF4)}te d'Ivoire`;

// The block "countries" of meta.json: the name a country has on the pages, its code and its continent.
// It lists the countries people represent. "XE" - several countries of Europe at once - is none of them.
const COUNTRIES = {
  Brazil: ['Brazil', 'BR', 'south-america'],
  'Cote d_Ivoire': [COTE, 'CI', 'africa'],
  Poland: ['Poland', 'PL', 'europe'],
  USA: ['United States', 'US', 'north-america'],
};

// A list of six competitions, as the file of the list has them.
function smallList() {
  return {
    schema: 2,
    events: ['333', '222', '333bf', '333fm', '333mbf'],
    countries: ['Brazil', 'Cote d_Ivoire', 'Poland', 'USA', 'XE'],
    countryNames: ['Brazil', COTE, 'Poland', 'United States', 'Multiple Countries (Europe)'],
    ids: ['First1982', 'LodzOpen2003', 'WC2015', 'Abidjan2016', 'FMCEurope2019', 'Newest2024'],
    names: ['Open Day 1982', 'Lodz Open 2003', 'World Championship 2015', 'Abidjan Open', 'FMC Europe 2019', 'Newest Open 2024'],
    cities: ['Recife', ' Lodz  ', `${SAO_PAULO}, ${SAO_PAULO}`, 'Abidjan', 'Multiple cities', 'Airway Heights'],
    country: [0, 2, 0, 1, 4, 3],
    start: [day(1982, 6, 5), day(2003, 8, 23), day(2015, 7, 17), day(2016, 2, 29), day(2019, 12, 31), day(2024, 11, 30)],
    end: [day(1982, 6, 5), day(2003, 8, 24), day(2015, 7, 19), day(2016, 2, 29), day(2020, 1, 2), day(2024, 12, 1)],
    //   333 = 1, 222 = 2, 333bf = 4, 333fm = 8, 333mbf = 16
    ev: [1, 3, 31, 6, 8, 23],
    people: [19, 1, 968, 12, 150, 4],
  };
}

// The file of the last of them: four people, four events.
//
//   333        single   average   finished
//     Dora       500      900        3
//     Sam        700      800        2
//     Abe        600        -        1        Abe has no average yet
//     adam         -        -        4        adam has never competed before
//   222        Abe and adam, with nothing
//   333bf      Dora 3000 with an average of 4000, Abe 2500 without one
//   333mbf     Dora and Abe: an event that has no averages
function newest() {
  return {
    schema: 2,
    id: 'Newest2024',
    name: 'Newest Open 2024',
    city: 'Airway Heights',
    country: 'USA',
    countryName: 'United States',
    start: day(2024, 11, 30),
    end: day(2024, 12, 1),
    countries: ['Brazil', 'Poland', 'USA'],
    persons: [
      ['2004ALFA01', 'Dora Dee', 1],
      ['2006BETA01', 'Sam Same', 2],
      ['2008GAMA01', 'Abe Able', 1],
      ['2012EPSI01', 'adam lower', 0],
    ],
    events: [
      { id: '333', p: [0, 1, 2, 3], s: [500, 700, 600, 0], sr: [10, 40, 20, 0], a: [900, 800, 0, 0], ar: [25, 15, 0, 0], f: [3, 2, 1, 4] },
      { id: '222', p: [2, 3], s: [0, 0], sr: [0, 0], a: [0, 0], ar: [0, 0], f: [2, 1] },
      { id: '333bf', p: [0, 2], s: [3000, 2500], sr: [100, 80], a: [4000, 0], ar: [50, 0], f: [0, 1] },
      { id: '333mbf', p: [0, 2], s: [940360001, 910352300], sr: [9, 7], a: [0, 0], ar: [0, 0], f: [2, 1] },
    ],
  };
}

const ids = (rows) => rows.map((row) => row.person.id);

test('the module needs no page to be loaded, and its opening comment lists everything it offers', () => {
  // This file imported js/core/psych-view.js in Node, at its top: nothing in the module reached for a document on the way.
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
  const offered = Object.keys(view).sort();
  assert.ok(offered.length > 0);

  // The list at the top of the file is what somebody who works on the page reads first.
  const source = fs.readFileSync(new URL('../js/core/psych-view.js', import.meta.url), 'utf8');
  const opening = source.slice(0, source.indexOf('\nimport ')).split(/\r?\n/);
  const start = opening.findIndex((line) => line.includes('What is in here:'));
  assert.ok(start > 0, 'the opening comment has a list headed "What is in here:"');
  const listed = [];
  for (const line of opening.slice(start + 1).filter((text) => text.trim() !== '')) {
    const entry = /^\/\/ {3}(\S.*?) {2,}(\S.*)$/.exec(line);
    assert.ok(entry, `not a line of the form "name   what it is": ${line}`);
    for (const name of entry[1].replace(/\([^)]*\)/g, '').split(', ')) listed.push(name);
  }
  assert.deepEqual(listed.sort(), offered);
});

test('the numbers of the page', () => {
  assert.equal(FIND_ROWS, 10);
  assert.equal(FIND_MORE, 30);
  assert.equal(SHEET_ROWS, 500);
  assert.equal(SHEET_SLACK, 20);
  assert.equal(ADDRESS_MS, 300);
  assert.equal(ANNOUNCE_MS, 800);
  assert.equal(KEPT_COMPETITIONS, 20);
  assert.equal(MAX_ID, 64);
  assert.equal(SHOWN_ID, 40);
});

// ---------- the address ----------

const NOTHING = { comp: '', event: '', wanted: '', query: '' };

test('an address is read into the competition, the event, the order and the filter it asks for', () => {
  assert.deepEqual(readAddress(''), NOTHING);
  assert.deepEqual(readAddress('?'), NOTHING);
  assert.deepEqual(readAddress('?comp='), NOTHING);
  assert.deepEqual(readAddress('?comp=WC2015'), { ...NOTHING, comp: 'WC2015' });
  assert.deepEqual(readAddress('?comp=WC2015&event=333bf&sort=average&q=brazil'),
    { comp: 'WC2015', event: '333bf', wanted: 'average', query: 'brazil' });
  // Neither the order of the parameters nor the question mark makes a difference.
  assert.deepEqual(readAddress('q=brazil&sort=single&event=333bf&comp=WC2015'),
    { comp: 'WC2015', event: '333bf', wanted: 'single', query: 'brazil' });

  // The id is taken as it is spelled: whether there is such a competition is for the data to say.
  for (const comp of ['wc2015', 'Nowhere2031', 'a b', '../meta', '<b>"&\'', ' WC2015', 'x'.repeat(300), `L${ch(0xF3)}dz2003`]) {
    assert.equal(readAddress(`?comp=${encodeURIComponent(comp)}`).comp, comp);
  }
  // So is the event: whether it was held is known once the competition is.
  assert.equal(readAddress('?comp=WC2015&event=magic').event, 'magic');
  assert.equal(readAddress('?comp=WC2015&event=no+such+event').event, 'no such event');

  // An order is one of two words, spelled exactly so. Anything else asks for nothing.
  assert.equal(readAddress('?comp=WC2015&sort=single').wanted, 'single');
  assert.equal(readAddress('?comp=WC2015&sort=average').wanted, 'average');
  for (const sort of ['Single', 'AVERAGE', 'best', '', 'single ', 'single,average', '1', 'true']) {
    assert.equal(readAddress(`?comp=WC2015&sort=${encodeURIComponent(sort)}`).wanted, '', sort);
  }

  // The words of the filter: as they are, but no more of them than the filter box takes.
  assert.equal(readAddress('?comp=WC2015&q=s%C3%A3o+paulo').query, `s${ch(0xE3)}o paulo`);
  assert.equal(readAddress('?comp=WC2015&q=+bra+').query, ' bra ');
  assert.equal(readAddress(`?comp=WC2015&q=${'a'.repeat(200)}`).query, 'a'.repeat(80));
  assert.equal(readAddress(`?comp=WC2015&q=${'a'.repeat(80)}`).query, 'a'.repeat(80));
  // A character of two code units at the limit is kept whole or left out, never cut in two.
  assert.equal(readAddress(`?comp=WC2015&q=${'a'.repeat(79)}${encodeURIComponent(ch(0x1F600))}`).query, 'a'.repeat(79));

  // Of a parameter that is given twice the first one counts.
  assert.deepEqual(readAddress('?comp=WC2015&comp=WC2019&event=222&event=333'), { ...NOTHING, comp: 'WC2015', event: '222' });
  // What the page does not know is not read - neither the parameters of the main page nor anybody else's.
  assert.deepEqual(readAddress('?date=2015-07-16&comp=WC2015&type=single&utm_source=x&find=abc&view=records'), { ...NOTHING, comp: 'WC2015' });
  // Event, order and filter belong to a sheet. Without a competition they mean nothing.
  assert.deepEqual(readAddress('?event=333bf&sort=single&q=x'), NOTHING);
  assert.deepEqual(readAddress('?comp=&event=333bf&sort=single&q=x'), NOTHING);
});

test('the address of what is on screen: comp, event, sort and q in this order, without what goes without saying', () => {
  const state = (changes) => ({ comp: 'WC2015', event: '', wanted: '', query: '', ...changes });
  const held = ['333', '222', '333bf'];

  // No competition, no parameters - whatever else the state may hold.
  assert.equal(addressOf(NOTHING), '');
  assert.equal(addressOf({ comp: '', event: '333bf', wanted: 'single', query: 'x' }, { events: held }), '');
  assert.equal(addressOf(state()), '?comp=WC2015');
  assert.equal(addressOf(state({ event: '333bf', wanted: 'average', query: 'brazil' }), { events: held, order: { by: 'average', start: 'single' } }),
    '?comp=WC2015&event=333bf&sort=average&q=brazil');

  // The event is left out when it is the one the competition opens with: the 3x3x3 Cube, or the first one held.
  assert.equal(addressOf(state({ event: '333' }), { events: held }), '?comp=WC2015');
  assert.equal(addressOf(state({ event: '222' }), { events: held }), '?comp=WC2015&event=222');
  assert.equal(addressOf(state({ event: '222' }), { events: ['222', '333bf'] }), '?comp=WC2015');
  assert.equal(addressOf(state({ event: '333bf' }), { events: ['222', '333bf'] }), '?comp=WC2015&event=333bf');
  // An event that was not held is not on screen: the one the competition opens with is.
  assert.equal(addressOf(state({ event: 'magic' }), { events: held }), '?comp=WC2015');
  assert.equal(addressOf(state({ event: '' }), { events: held }), '?comp=WC2015');
  // While the events are not known, the event stays as it was asked for: nothing can be said against it yet.
  assert.equal(addressOf(state({ event: '333' })), '?comp=WC2015&event=333');
  assert.equal(addressOf(state({ event: 'magic' })), '?comp=WC2015&event=magic');
  assert.equal(addressOf(state({ event: 'magic' }), { events: null }), '?comp=WC2015&event=magic');

  // The order is left out when the sheet is in the order it starts out with.
  assert.equal(addressOf(state({ wanted: 'average' }), { events: held, order: { by: 'average', start: 'average' } }), '?comp=WC2015');
  assert.equal(addressOf(state({ wanted: 'single' }), { events: held, order: { by: 'single', start: 'average' } }), '?comp=WC2015&sort=single');
  assert.equal(addressOf(state({ event: '333bf', wanted: 'single' }), { events: held, order: { by: 'single', start: 'single' } }),
    '?comp=WC2015&event=333bf');
  assert.equal(addressOf(state({ event: '333bf', wanted: 'average' }), { events: held, order: { by: 'average', start: 'single' } }),
    '?comp=WC2015&event=333bf&sort=average');
  // An order that was asked for and cannot be had: the sheet is ordered as it starts out, and the address says nothing else.
  assert.equal(addressOf(state({ wanted: 'average' }), { events: held, order: { by: 'single', start: 'single' } }), '?comp=WC2015');
  // While the sheet is not here, the order stays as it was asked for.
  assert.equal(addressOf(state({ wanted: 'single' }), { events: held }), '?comp=WC2015&sort=single');
  assert.equal(addressOf(state({ wanted: 'average' })), '?comp=WC2015&sort=average');
  assert.equal(addressOf(state({ wanted: 'best' })), '?comp=WC2015');

  // The filter: trimmed, at most 80 characters, left out when nothing is left of it.
  assert.equal(addressOf(state({ query: '  bra  ' })), '?comp=WC2015&q=bra');
  assert.equal(addressOf(state({ query: '   ' })), '?comp=WC2015');
  assert.equal(addressOf(state({ query: 'a'.repeat(200) })), `?comp=WC2015&q=${'a'.repeat(80)}`);
  assert.equal(addressOf(state({ query: `s${ch(0xE3)}o paulo & co` })), '?comp=WC2015&q=s%C3%A3o+paulo+%26+co');

  // Whatever an id may be, it cannot get out of its parameter.
  assert.equal(addressOf(state({ comp: 'a b&event=333#x' })), '?comp=a+b%26event%3D333%23x');

  // What an address carried besides is gone as soon as the page writes it.
  assert.equal(addressOf(readAddress('?utm_source=x&comp=WC2015&date=2015-07-16&event=222&ref=y'), { events: held }), '?comp=WC2015&event=222');

  // Every address the page writes is read back as what was on screen.
  const known = { events: held, order: { by: 'single', start: 'average' } };
  for (const shown of [
    state(), state({ event: '222' }), state({ event: '333bf', wanted: 'single' }), state({ event: '222', wanted: 'single', query: 'new zealand' }),
    state({ query: `M${ch(0xFC)}ller & "S${ch(0xF8)}n" <b> 100%` }), state({ comp: 'x y', event: '222', query: '+' }),
  ]) {
    const address = addressOf(shown, known);
    assert.deepEqual(readAddress(address), { ...shown, event: shown.event === '333' ? '' : shown.event, wanted: 'single' }, address);
    assert.equal(addressOf(readAddress(address), known), address);
  }
});

test('an entry of the history remembers what the address does not say', () => {
  const state = { comp: 'WC2015', event: '333bf', wanted: 'single', query: 'bra' };
  const saved = saveEntry(state, 'world 2015');
  assert.deepEqual(saved, { psych: 1, comp: 'WC2015', event: '333bf', wanted: 'single', query: 'bra', find: 'world 2015' });
  // A browser keeps a copy of it, not the object itself.
  assert.deepEqual(readEntry(structuredClone(saved)), { ...state, find: 'world 2015' });
  assert.deepEqual(readEntry(JSON.parse(JSON.stringify(saved))), { ...state, find: 'world 2015' });
  // The start of the page has an entry too: it is what brings the words in the search field back.
  assert.deepEqual(readEntry(saveEntry(NOTHING, 'sao paulo')), { ...NOTHING, find: 'sao paulo' });
  assert.deepEqual(readEntry(saveEntry(NOTHING, '')), { ...NOTHING, find: '' });

  // Not an entry of this page: one of an address that was typed or followed (no state at all), or one of the main page.
  for (const other of [null, undefined, 0, 1, 'psych', true, [], {}, { psych: 2, comp: 'WC2015' }, { psych: '1', comp: 'WC2015' },
    { psych: true, comp: 'WC2015' }, { psych: 1 }, { psych: 1, comp: 5 }, { psych: 1, comp: null }, { view: 'ranking', event: '333' }]) {
    assert.equal(readEntry(other), null, JSON.stringify(other));
  }

  // Nothing in an entry is trusted more than an address is.
  assert.deepEqual(readEntry({ psych: 1, comp: 'WC2015', event: 7, wanted: 'best', query: null, find: ['x'] }),
    { comp: 'WC2015', event: '', wanted: '', query: '', find: '' });
  assert.deepEqual(readEntry({ psych: 1, comp: 'WC2015' }), { comp: 'WC2015', event: '', wanted: '', query: '', find: '' });
  const long = readEntry({ psych: 1, comp: 'WC2015', query: 'a'.repeat(100), find: 'b'.repeat(100) });
  assert.equal(long.query, 'a'.repeat(80));
  assert.equal(long.find, 'b'.repeat(80));
  assert.equal(readEntry({ psych: 1, comp: 'a b', event: 'magic', wanted: 'average', query: '', find: '' }).comp, 'a b');
  // Without a competition, event, order and filter mean nothing.
  assert.deepEqual(readEntry({ psych: 1, comp: '', event: '333bf', wanted: 'single', query: 'x', find: 'y' }), { ...NOTHING, find: 'y' });
});

test('only choosing a competition makes a new entry of the history; typing rewrites the address after a pause', () => {
  assert.deepEqual(writeRule('competition'), { push: true, wait: 0 });
  // Rewritten at once: the event, the order, a field that was emptied, an address that had to be corrected.
  for (const change of ['event', 'order', 'clear', 'corrected', '', undefined]) {
    assert.deepEqual(writeRule(change), { push: false, wait: 0 }, String(change));
  }
  // Rewritten once typing has paused: the words of the filter and those of the search field.
  assert.deepEqual(writeRule('filter'), { push: false, wait: 300 });
  assert.deepEqual(writeRule('find'), { push: false, wait: 300 });
  assert.equal(writeRule('filter').wait, ADDRESS_MS);
});

// ---------- the files ----------

test('only letters and digits, and no more than 64 of them, can be the id of a competition', () => {
  for (const id of ['WC2015', 'wc2015', 'chilerubik2011', '5BldinTashkentPhaseOne2025', '2015', 'a', 'a'.repeat(64)]) {
    assert.equal(canBeId(id), true, id);
  }
  for (const text of ['', ' ', 'a'.repeat(65), 'a'.repeat(300), 'WC 2015', ' WC2015', 'WC2015 ', 'WC-2015', 'WC_2015', 'WC.2015', '../meta', 'a/b',
    'a\\b', 'index.json', 'WC2015?x', 'WC2015#x', '%57C2015', `L${ch(0xF3)}dz2003`, ch(0xFF37, 0xFF23), '<b>', 'con', 'NUL', 'Com1', 'lpt9']) {
    assert.equal(canBeId(text), false, text);
  }
  for (const other of [null, undefined, 2015, ['WC2015'], { id: 'WC2015' }]) assert.equal(canBeId(other), false);
});

test('the list of competitions knows an id whatever the case of its letters', () => {
  const index = prepareIndex(smallList());
  assert.equal(listedAs(index, 'WC2015'), 'WC2015');
  assert.equal(listedAs(index, 'wc2015'), 'WC2015');
  assert.equal(listedAs(index, 'Wc2015'), 'WC2015');
  assert.equal(listedAs(index, 'LODZOPEN2003'), 'LodzOpen2003');
  assert.equal(listedAs(index, 'first1982'), 'First1982');
  assert.equal(listedAs(index, 'Newest2024'), 'Newest2024');
  // A part of an id is not that id, and neither is a word of a name, a city, a country or a year.
  for (const other of ['WC201', 'WC20155', 'C2015', 'Nowhere2031', 'World', 'Championship', 'Recife', 'Brazil', 'USA', '2015', 'Open']) {
    assert.equal(listedAs(index, other), '', other);
  }
  // What cannot be an id is not looked for at all.
  for (const other of ['', ' ', 'WC2015 ', 'wc 2015', 'world championship 2015', 'a'.repeat(65), 'con']) {
    assert.equal(listedAs(index, other), '', other);
  }
});

test('both kinds of file are asked for with the version of the data at the end of their address', () => {
  assert.equal(listUrl('2026-12-07T16%3A44%3A40Z'), 'data/competitions/index.json?v=2026-12-07T16%3A44%3A40Z');
  assert.equal(competitionUrl('WC2015', '2026-12-07T16%3A44%3A40Z'), 'data/competitions/WC2015.json?v=2026-12-07T16%3A44%3A40Z');
  assert.equal(competitionUrl('5BldinTashkentPhaseOne2025', 'x'), 'data/competitions/5BldinTashkentPhaseOne2025.json?v=x');
  // Nothing but an id is ever made part of a path.
  for (const text of ['', '../meta', 'a/b', 'a b', 'index.json', 'a'.repeat(65), 'nul', null, undefined]) {
    assert.throws(() => competitionUrl(text, 'x'), /not the id of a competition/, String(text));
  }
});

test('a sheet that is opened by its address is asked for first and alone; the list of competitions follows', () => {
  const wanted = (known) => listWanted({ comp: '', file: undefined, list: 'waiting', saveData: false, used: false, open: false, ...known });

  // No competition in the address: the list at once.
  assert.equal(wanted({}), true);
  assert.equal(wanted({ saveData: true }), true);

  // A competition in the address: not while its file is on the way ...
  assert.equal(wanted({ comp: 'WC2015', file: 'loading' }), false);
  assert.equal(wanted({ comp: 'WC2015', file: undefined }), false);
  // ... but as soon as it has arrived or failed.
  for (const file of ['ready', 'failed', 'other', 'missing']) assert.equal(wanted({ comp: 'WC2015', file }), true, file);

  // A browser that was told to save data does not get the list for a sheet it could show without it ...
  for (const file of ['loading', 'ready', 'failed', 'other']) assert.equal(wanted({ comp: 'WC2015', file, saveData: true }), false, file);
  // ... only when the list is needed: to say what became of a file that the server does not have,
  assert.equal(wanted({ comp: 'WC2015', file: 'missing', saveData: true }), true);
  // or because somebody is at the search - the field has the focus, or "Look up another competition" was
  // pressed. That is not kept waiting for anything.
  for (const file of [undefined, 'loading', 'ready', 'failed', 'other', 'missing']) {
    for (const open of [false, true]) {
      assert.equal(wanted({ comp: 'WC2015', file, saveData: true, used: true, open }), true, `${file} ${open}`);
      assert.equal(wanted({ comp: 'WC2015', file, used: true, open }), true, `${file} ${open}`);
    }
  }

  // Matches that are on the page with nobody at the field (Reload brought the words back) wait for the list:
  // it comes after the file, which keeps its turn, and it comes also where data is saved.
  for (const saveData of [false, true]) {
    for (const file of [undefined, 'loading']) assert.equal(wanted({ comp: 'WC2015', file, saveData, open: true }), false, `${file} ${saveData}`);
    for (const file of ['ready', 'failed', 'other', 'missing']) assert.equal(wanted({ comp: 'WC2015', file, saveData, open: true }), true, `${file} ${saveData}`);
  }

  // An address that cannot name a competition asks for no file, so nothing stands in the way of the list.
  assert.equal(wanted({ comp: 'no such thing' }), true);
  assert.equal(wanted({ comp: 'no such thing', saveData: true }), false);
  assert.equal(wanted({ comp: 'no such thing', saveData: true, used: true }), true);
  assert.equal(wanted({ comp: 'no such thing', saveData: true, open: true }), true);

  // The list is asked for once. After a failure it is "Try again" that asks again, and nothing else.
  for (const list of ['loading', 'ready', 'failed']) {
    for (const known of [{}, { used: true }, { comp: 'WC2015', file: 'missing' }, { comp: 'WC2015', file: 'ready', used: true }]) {
      assert.equal(wanted({ ...known, list }), false, `${list} ${JSON.stringify(known)}`);
    }
  }
});

test('what stands in the place of the sheet', () => {
  const state = (known) => sheetState({ comp: 'WC2015', file: undefined, list: 'waiting', other: '', ...known });
  const LISTS = ['waiting', 'loading', 'ready', 'failed'];

  // No competition in the address: no sheet, whatever else is known.
  for (const list of LISTS) assert.deepEqual(state({ comp: '', list }), { kind: 'none' });
  assert.deepEqual(state({ comp: '', file: 'ready' }), { kind: 'none' });

  // What cannot be an id is not asked for: the data has no such competition, and that is known at once.
  for (const comp of ['a b', '../meta', 'a'.repeat(65), 'con', '<b>']) {
    for (const list of LISTS) assert.deepEqual(state({ comp, list }), { kind: 'not-found' }, `${comp} ${list}`);
  }

  // The file decides, and the list has no say in it, while the file is on its way, here, or broken.
  for (const list of LISTS) {
    assert.deepEqual(state({ file: 'loading', list }), { kind: 'loading' });
    assert.deepEqual(state({ file: undefined, list }), { kind: 'loading' });
    assert.deepEqual(state({ file: 'ready', list }), { kind: 'sheet' });
    assert.deepEqual(state({ file: 'failed', list }), { kind: 'failed' });
  }

  // The server has no such file. Only the list can say what that means, so the sheet waits for it:
  assert.deepEqual(state({ file: 'missing', list: 'waiting' }), { kind: 'loading' });
  assert.deepEqual(state({ file: 'missing', list: 'loading' }), { kind: 'loading' });
  // the list does not have the id either - the data has no such competition;
  assert.deepEqual(state({ file: 'missing', list: 'ready', other: '' }), { kind: 'not-found' });
  // the list has it with other capitals - that competition is the one that was meant;
  assert.deepEqual(state({ comp: 'wc2015', file: 'missing', list: 'ready', other: 'WC2015' }), { kind: 'other', id: 'WC2015' });
  // the list has it exactly so - then the file should be there, and the sheet could not be loaded.
  assert.deepEqual(state({ file: 'missing', list: 'ready', other: 'WC2015' }), { kind: 'failed' });
  // Without a list to ask, a missing file is all there is to go by.
  assert.deepEqual(state({ file: 'missing', list: 'failed' }), { kind: 'not-found' });

  // A server that does not tell capitals apart answers with the file all the same. The id inside the file counts.
  for (const list of LISTS) {
    assert.deepEqual(state({ comp: 'wc2015', file: 'other', other: 'WC2015', list }), { kind: 'other', id: 'WC2015' });
  }
  // (A file that names no other competition after all is one that could not be used.)
  assert.deepEqual(state({ file: 'other', other: '' }), { kind: 'failed' });
  assert.deepEqual(state({ file: 'other', other: 'WC2015' }), { kind: 'failed' });
});

test('the competitions used last stay in memory, and those used longest ago are let go', () => {
  const used = (count) => Array.from({ length: count }, (unused, i) => `C${i + 1}`);
  assert.deepEqual(dropped([]), []);
  assert.deepEqual(dropped(used(1)), []);
  assert.deepEqual(dropped(used(20)), []);
  assert.deepEqual(dropped(used(21)), ['C1']);
  assert.deepEqual(dropped(used(23)), ['C1', 'C2', 'C3']);
  // The one on screen and one whose file is still on its way cannot go: the next in line does.
  assert.deepEqual(dropped(used(21), (id) => id === 'C1'), ['C2']);
  assert.deepEqual(dropped(used(23), (id) => id === 'C2' || id === 'C3'), ['C1', 'C4', 'C5']);
  // If none can go, none does.
  assert.deepEqual(dropped(used(25), () => true), []);
  // With another limit.
  assert.deepEqual(dropped(used(5), () => false, 2), ['C1', 'C2', 'C3']);
  assert.deepEqual(dropped(used(5), (id) => id === 'C1', 0), ['C2', 'C3', 'C4', 'C5']);
  // The list it was given is left alone.
  const list = used(22);
  dropped(list);
  assert.deepEqual(list, used(22));
});

// ---------- events and orders ----------

test('a competition opens with the 3x3x3 Cube if it was held, else with the first event held', () => {
  assert.equal(defaultEvent(['333', '222', '333bf']), '333');
  assert.equal(defaultEvent(['222', '333', '333bf']), '333');
  assert.equal(defaultEvent(['222', '333bf']), '222');
  assert.equal(defaultEvent(['333fm']), '333fm');
  assert.equal(defaultEvent(['333oh', '333bf']), '333oh');     // an event with "333" in its id is not the 3x3x3 Cube
  assert.equal(defaultEvent([]), '');

  // An event that was held is shown when it is asked for; for any other the competition opens as it would by itself.
  const held = ['222', '333', '333bf'];
  assert.equal(eventShown(held, '222'), '222');
  assert.equal(eventShown(held, '333bf'), '333bf');
  assert.equal(eventShown(held, '333'), '333');
  for (const asked of ['magic', '', '444', 'no such event', '33', '333 ', 'toString', '0']) assert.equal(eventShown(held, asked), '333', asked);
  assert.equal(eventShown(['222', '333bf'], 'magic'), '222');
  assert.equal(eventShown([], '333'), '');
});

test('choosing a competition asks for its opening event, no order and no filter', () => {
  const index = prepareIndex(smallList());
  const byId = (id) => index.competitions.find((one) => one.id === id);
  assert.deepEqual(chosenState(byId('WC2015')), { comp: 'WC2015', event: '333', wanted: '', query: '' });
  assert.deepEqual(chosenState(byId('Abidjan2016')), { comp: 'Abidjan2016', event: '222', wanted: '', query: '' });
  assert.deepEqual(chosenState(byId('FMCEurope2019')), { comp: 'FMCEurope2019', event: '333fm', wanted: '', query: '' });
  // The address of what was chosen is as short as an address gets.
  assert.equal(addressOf(chosenState(byId('Abidjan2016')), { events: byId('Abidjan2016').events }), '?comp=Abidjan2016');
});

test('a sheet starts out in the order the WCA ranks the event by - by single where nobody has an average', () => {
  // With averages on the sheet there is a choice, and the wish decides.
  assert.deepEqual(orderOf('333', '', true), { by: 'average', start: 'average', choice: true });
  assert.deepEqual(orderOf('333', 'average', true), { by: 'average', start: 'average', choice: true });
  assert.deepEqual(orderOf('333', 'single', true), { by: 'single', start: 'average', choice: true });
  // Blindfolded events are ranked by single.
  assert.deepEqual(orderOf('333bf', '', true), { by: 'single', start: 'single', choice: true });
  assert.deepEqual(orderOf('333bf', 'average', true), { by: 'average', start: 'single', choice: true });
  assert.deepEqual(orderOf('444bf', '', true).start, 'single');
  assert.deepEqual(orderOf('555bf', '', true).start, 'single');
  assert.deepEqual(orderOf('333mbf', '', true).start, 'single');
  assert.deepEqual(orderOf('333fm', '', true).start, 'average');
  // Without a single average there is nothing to choose, whatever the event and whatever was asked for.
  for (const eventId of ['333', '333bf', '333mbf', '666']) {
    for (const wanted of ['', 'single', 'average']) {
      assert.deepEqual(orderOf(eventId, wanted, false), { by: 'single', start: 'single', choice: false }, `${eventId} ${wanted}`);
    }
  }
  // Anything that is not an order asks for nothing.
  for (const wanted of ['best', 'Single', null, undefined, 1]) {
    assert.deepEqual(orderOf('333', wanted, true), { by: 'average', start: 'average', choice: true });
  }
});

test('an order that an address asks for in vain is ignored for good', () => {
  const average = { by: 'average', start: 'average', choice: true };
  const single = { by: 'single', start: 'single', choice: true };
  const none = { by: 'single', start: 'single', choice: false };
  // It changes the sheet: kept.
  assert.equal(wishKept('single', { ...average, by: 'single' }), 'single');
  assert.equal(wishKept('average', { ...single, by: 'average' }), 'average');
  // It asks for the order the sheet starts out with anyway.
  assert.equal(wishKept('average', average), '');
  assert.equal(wishKept('single', single), '');
  // It asks for an order the sheet does not have.
  assert.equal(wishKept('average', none), '');
  assert.equal(wishKept('single', none), '');
  // Nothing was asked for.
  for (const order of [average, single, none]) {
    assert.equal(wishKept('', order), '');
    assert.equal(wishKept('best', order), '');
  }
  // The address that follows says nothing of an order.
  assert.equal(addressOf({ comp: 'WC2015', event: '', wanted: wishKept('average', none), query: '' }, { events: ['333'], order: none }), '?comp=WC2015');
});

test('the rows of a sheet come in the order that is shown, together with what there is to say about that order', () => {
  const competition = prepareCompetition(newest());

  // 3x3x3 Cube: by average unless single is asked for.
  let shown = sheetView(competition, '333', '');
  assert.deepEqual([shown.by, shown.start, shown.choice], ['average', 'average', true]);
  assert.deepEqual(ids(shown.rows), ['2006BETA01', '2004ALFA01', '2008GAMA01', '2012EPSI01']);
  assert.deepEqual(shown.rows, sheetOf(competition, '333', 'average'));
  assert.deepEqual(sheetView(competition, '333', 'average'), shown);
  shown = sheetView(competition, '333', 'single');
  assert.deepEqual([shown.by, shown.start, shown.choice], ['single', 'average', true]);
  assert.deepEqual(ids(shown.rows), ['2004ALFA01', '2008GAMA01', '2006BETA01', '2012EPSI01']);
  assert.deepEqual(shown.rows.map((row) => row.seed), [1, 2, 3, 0]);

  // 3x3x3 Blindfolded: by single unless average is asked for.
  shown = sheetView(competition, '333bf', '');
  assert.deepEqual([shown.by, shown.start, shown.choice], ['single', 'single', true]);
  assert.deepEqual(ids(shown.rows), ['2008GAMA01', '2004ALFA01']);
  assert.deepEqual(sheetView(competition, '333bf', 'single'), shown);
  shown = sheetView(competition, '333bf', 'average');
  assert.deepEqual([shown.by, shown.start, shown.choice], ['average', 'single', true]);
  assert.deepEqual(ids(shown.rows), ['2004ALFA01', '2008GAMA01']);

  // An event without averages, and one where nobody has a result: by single, and nothing to choose.
  for (const eventId of ['333mbf', '222']) {
    for (const wanted of ['', 'single', 'average']) {
      shown = sheetView(competition, eventId, wanted);
      assert.deepEqual([shown.by, shown.start, shown.choice], ['single', 'single', false], `${eventId} ${wanted}`);
      assert.deepEqual(shown.rows, sheetOf(competition, eventId, 'single'));
    }
  }
  assert.deepEqual(ids(sheetView(competition, '333mbf', '').rows), ['2008GAMA01', '2004ALFA01']);

  // An event that was not held has an empty sheet.
  assert.deepEqual(sheetView(competition, '444', 'average'), { rows: [], by: 'single', start: 'single', choice: false });
  // What is not an order is not handed on to the sheet.
  assert.deepEqual(sheetView(competition, '333', 'best'), sheetView(competition, '333', ''));
});

// ---------- looking up a competition ----------

test('the search begins with ten rows and no mark; words in the field mark the best match', () => {
  assert.equal(hasWords(''), false);
  assert.equal(hasWords('   '), false);
  assert.equal(hasWords(' \t'), false);
  assert.equal(hasWords('a'), true);
  assert.equal(hasWords('  sao paulo '), true);
  // Punctuation alone is no word, and neither is what the search drops before it looks for words: an
  // accent by itself, an apostrophe, the okina (U+02BB) that is one.
  assert.equal(hasWords('-'), false);
  assert.equal(hasWords(' ... ?!'), false);
  assert.equal(hasWords(`${ch(0x301)}'${ch(0x2BB)}`), false);
  // A letter or a digit is one, whatever stands around it and whatever alphabet it comes from.
  assert.equal(hasWords('-1'), true);
  assert.equal(hasWords(`(${ch(0xE9)})`), true);
  assert.equal(hasWords(`O${ch(0x2BB)}ahu`), true);
  assert.equal(hasWords(ch(0xC11C, 0xC6B8)), true);

  // The rule is the search's own. What it finds no word in, it answers with the whole list, the newest first ...
  const index = prepareIndex(smallList());
  const newestFirst = [5, 4, 3, 2, 1, 0];
  const none = ['', '  ', '-', '?!', '(...)', "'", '`', '_', ch(0xB7), ch(0x2013), ch(0x2019), ch(0x2BB), ch(0x2BC), ch(0x301), `${ch(0x301)} ${ch(0x327)}`];
  for (const text of none) {
    assert.equal(hasWords(text), false, `no word in ${JSON.stringify(text)}`);
    assert.deepEqual(searchCompetitions(index, text, index.count), newestFirst, `the search finds no word in ${JSON.stringify(text)}`);
  }
  // ... and what it finds one in, with the competitions that have it: never with all six of these in that order.
  const some = ['a', 'Z', '7', '-1', `(${ch(0xE9)})`, ch(0xDF), ch(0xC11C), ch(0x430), ch(0xE34), `x${ch(0x301)}`];
  for (const text of some) {
    assert.equal(hasWords(text), true, `a word in ${JSON.stringify(text)}`);
    assert.notDeepEqual(searchCompetitions(index, text, index.count), newestFirst, `the search finds a word in ${JSON.stringify(text)}`);
  }

  assert.deepEqual(startFinder(), { text: '', rows: 10, mark: -1, asked: false });
  assert.deepEqual(startFinder(''), startFinder());
  // An entry of the history brings words back: the matches come with the first one marked.
  assert.deepEqual(startFinder('world 2015'), { text: 'world 2015', rows: 10, mark: 0, asked: false });
  assert.deepEqual(startFinder('  '), { text: '  ', rows: 10, mark: -1, asked: false });
  assert.deepEqual(startFinder(' - '), { text: ' - ', rows: 10, mark: -1, asked: false });

  // The page before anything was done: the ten newest competitions, none of them marked.
  assert.deepEqual(finderView(startFinder(), false, 18398), { open: true, rows: 10, mark: -1, more: 30 });
  // While the list is on its way there are no rows.
  assert.deepEqual(finderView(startFinder(), false, 0), { open: true, rows: 0, mark: -1, more: 0 });
  // The mark of restored words is there as soon as the rows are.
  assert.deepEqual(finderView(startFinder('world'), false, 0), { open: true, rows: 0, mark: -1, more: 0 });
  assert.deepEqual(finderView(startFinder('world'), false, 7), { open: true, rows: 7, mark: 0, more: 0 });
});

test('typing: the rows follow, the first row is marked, and the number of rows is back to ten', () => {
  let finder = finderTyped(startFinder(), 's');
  assert.deepEqual(finder, { text: 's', rows: 10, mark: 0, asked: false });
  assert.deepEqual(finderView(finder, false, 43), { open: true, rows: 10, mark: 0, more: 30 });
  // Fewer matches than rows, one match, no match.
  assert.deepEqual(finderView(finderTyped(finder, 'sao paulo'), false, 3), { open: true, rows: 3, mark: 0, more: 0 });
  assert.deepEqual(finderView(finderTyped(finder, 'sao paulo 2015'), false, 1), { open: true, rows: 1, mark: 0, more: 0 });
  assert.deepEqual(finderView(finderTyped(finder, 'sao paolo'), false, 0), { open: true, rows: 0, mark: -1, more: 0 });

  // A mark that was moved, and rows that were added, do not outlive the next key.
  finder = finderMore(finder, 100);
  finder = finderArrow(finder, 1, false, 100);
  assert.deepEqual(finder, { text: 's', rows: 40, mark: 11, asked: false });
  assert.deepEqual(finderTyped(finder, 'sa'), { text: 'sa', rows: 10, mark: 0, asked: false });
  // An emptied field, or one with nothing but spaces or punctuation, has no mark.
  assert.deepEqual(finderTyped(finder, ''), startFinder());
  assert.deepEqual(finderTyped(finder, ' '), { text: ' ', rows: 10, mark: -1, asked: false });
  assert.deepEqual(finderTyped(finder, '('), { text: '(', rows: 10, mark: -1, asked: false });
  assert.deepEqual(finderTyped(finder, '(s'), { text: '(s', rows: 10, mark: 0, asked: false });
  // The machine it was given is left alone.
  const before = finderTyped(startFinder(), 'x');
  const copy = { ...before };
  finderTyped(before, 'xy');
  finderArrow(before, 1, false, 5);
  finderMore(before, 50);
  finderLeft(before);
  finderEscape(before);
  assert.deepEqual(before, copy);
});

test('arrow keys move the mark, around the ends', () => {
  const marks = (finder, steps, total) => {
    const seen = [];
    let now = finder;
    for (const step of steps) {
      now = finderArrow(now, step, false, total);
      seen.push(finderView(now, false, total).mark);
    }
    return seen;
  };
  const DOWN = 1;
  const UP = -1;
  const typed = finderTyped(startFinder(), 'open');

  // Ten rows of 43 matches: down from the first, past the tenth to the first again; up from the first to the tenth.
  assert.deepEqual(marks(typed, Array(11).fill(DOWN), 43), [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1]);
  assert.deepEqual(marks(typed, [UP, UP, DOWN, DOWN], 43), [9, 8, 9, 0]);
  // Three matches.
  assert.deepEqual(marks(typed, [DOWN, DOWN, DOWN, UP, UP, UP, UP], 3), [1, 2, 0, 2, 1, 0, 2]);
  // One match: the mark has nowhere to go.
  assert.deepEqual(marks(typed, [DOWN, UP, UP], 1), [0, 0, 0]);
  // No match, or the list still on its way: nothing happens.
  assert.equal(finderArrow(typed, DOWN, false, 0), typed);
  assert.equal(finderArrow(typed, UP, false, 0), typed);
  assert.deepEqual(finderArrow(startFinder(), DOWN, false, 0), startFinder());

  // With no row marked yet - the newest competitions under an empty field: down marks the first row, up the last.
  assert.deepEqual(marks(startFinder(), [DOWN, DOWN, UP, UP, UP], 18398), [0, 1, 0, 9, 8]);
  assert.deepEqual(marks(startFinder(), [UP, DOWN, DOWN], 18398), [9, 0, 1]);
  assert.deepEqual(marks(startFinder(), [UP], 4), [3]);

  // After "Show 30 more" the mark goes round all forty rows.
  const more = finderMore(typed, 43);
  assert.deepEqual(marks(more, [UP, DOWN, DOWN], 43), [9, 10, 11]);
  assert.deepEqual(marks({ ...more, mark: 39 }, [DOWN, UP], 43), [0, 39]);
  // Keys change neither the words nor the number of rows.
  const moved = finderArrow(more, DOWN, false, 43);
  assert.deepEqual([moved.text, moved.rows, moved.asked], ['open', 40, false]);
});

test('the matches are on the page while no competition is chosen, while the field holds anything but spaces, or after an arrow key asked for them', () => {
  const total = 18398;
  // 1. No competition chosen: always, with the newest competitions while the field is empty.
  assert.equal(finderView(startFinder(), false, total).open, true);
  assert.equal(finderView(startFinder('wc'), false, 12).open, true);
  // 2. A competition is chosen and the field holds something other than spaces.
  assert.equal(finderView(startFinder(), true, total).open, false);
  assert.equal(finderView(startFinder('  '), true, total).open, false);
  assert.equal(finderView(startFinder('wc'), true, 12).open, true);
  assert.equal(finderView(finderTyped(startFinder(), 'w'), true, 500).open, true);
  //    Punctuation is other than spaces, but no word: the newest competitions come, and none of them is marked.
  assert.deepEqual(finderView(finderTyped(startFinder(), '-'), true, total), { open: true, rows: 10, mark: -1, more: 30 });
  assert.deepEqual(finderView(finderTyped(startFinder(), '-'), false, total), { open: true, rows: 10, mark: -1, more: 30 });
  assert.equal(finderView(finderLeft(finderTyped(startFinder(), '-')), true, total).open, true);
  // Closed means: no rows, no mark, no button.
  assert.deepEqual(finderView(startFinder(), true, total), { open: false, rows: 0, mark: -1, more: 0 });
  // Leaving the field does not take the matches of typed words away.
  assert.deepEqual(finderLeft(startFinder('wc')), startFinder('wc'));
  assert.equal(finderView(finderLeft(finderTyped(startFinder(), 'wc')), true, 12).open, true);

  // 3. A competition is chosen, the field is empty, and Arrow Down or Arrow Up is pressed: the newest
  //    competitions come, the first of them marked.
  for (const step of [1, -1]) {
    const asked = finderArrow(startFinder(), step, true, total);
    assert.deepEqual(asked, { text: '', rows: 10, mark: 0, asked: true });
    assert.deepEqual(finderView(asked, true, total), { open: true, rows: 10, mark: 0, more: 30 });
  }
  const asked = finderArrow(startFinder(), 1, true, total);
  // From there on the arrows move the mark as they always do.
  assert.equal(finderView(finderArrow(asked, 1, true, total), true, total).mark, 1);
  assert.equal(finderView(finderArrow(asked, -1, true, total), true, total).mark, 9);
  // The list may still be on its way when the key is pressed: the first row is marked once it is there.
  const early = finderArrow(startFinder(), 1, true, 0);
  assert.deepEqual(finderView(early, true, 0), { open: true, rows: 0, mark: -1, more: 0 });
  assert.deepEqual(finderView(early, true, total), { open: true, rows: 10, mark: 0, more: 30 });

  // It ends with Escape,
  assert.deepEqual(finderEscape(asked), startFinder());
  assert.equal(finderView(finderEscape(asked), true, total).open, false);
  // when the focus leaves the search,
  assert.deepEqual(finderLeft(asked), startFinder());
  assert.deepEqual(finderLeft(finderMore(asked, total)), startFinder());
  assert.equal(finderView(finderLeft(asked), true, total).open, false);
  // and when words that were typed after it are taken out again.
  const typed = finderTyped(asked, 'w');
  assert.equal(finderView(typed, true, 500).open, true);
  assert.equal(finderView(finderTyped(typed, ''), true, total).open, false);
  // Typed words stay when the focus leaves, also after an arrow key.
  assert.deepEqual(finderLeft(typed), { text: 'w', rows: 10, mark: 0, asked: false });
  assert.equal(finderView(finderLeft(typed), true, 500).open, true);
  // (Choosing a competition starts the search afresh: startFinder.)
});

test('Escape empties the field; the key is left alone when there is nothing to give up', () => {
  // Nothing in the field and nothing asked for: not the page's key.
  assert.equal(finderEscape(startFinder()), null);
  // Words: the field is emptied. Without a sheet the newest competitions return, with one the rows go.
  const typed = finderMore(finderTyped(startFinder(), 'open'), 50);
  assert.deepEqual(finderEscape(typed), startFinder());
  assert.deepEqual(finderView(finderEscape(typed), false, 18398), { open: true, rows: 10, mark: -1, more: 30 });
  assert.deepEqual(finderView(finderEscape(typed), true, 18398), { open: false, rows: 0, mark: -1, more: 0 });
  // Spaces are something to empty too.
  assert.deepEqual(finderEscape(startFinder(' ')), startFinder());
  // The newest competitions that an arrow key brought above a sheet.
  assert.deepEqual(finderEscape(finderArrow(startFinder(), 1, true, 18398)), startFinder());
});

test('"Show 30 more" adds thirty rows, or what is left, and marks the first new one', () => {
  let finder = finderTyped(startFinder(), 'open');
  assert.deepEqual(finderView(finder, false, 52), { open: true, rows: 10, mark: 0, more: 30 });
  finder = finderMore(finder, 52);
  assert.deepEqual(finder, { text: 'open', rows: 40, mark: 10, asked: false });
  assert.deepEqual(finderView(finder, false, 52), { open: true, rows: 40, mark: 10, more: 12 });
  finder = finderMore(finder, 52);
  assert.deepEqual(finderView(finder, false, 52), { open: true, rows: 52, mark: 40, more: 0 });
  // Nothing is left: nothing happens.
  assert.equal(finderMore(finder, 52), finder);
  assert.deepEqual(finderMore(startFinder('x'), 10), startFinder('x'));
  assert.deepEqual(finderMore(startFinder('x'), 0), startFinder('x'));

  // What the button offers: thirty, or what is left - down to one.
  assert.equal(finderView(startFinder('x'), false, 10).more, 0);
  assert.equal(finderView(startFinder('x'), false, 11).more, 1);
  assert.equal(finderView(startFinder('x'), false, 39).more, 29);
  assert.equal(finderView(startFinder('x'), false, 40).more, 30);
  assert.equal(finderView(startFinder('x'), false, 41).more, 30);
  assert.equal(moreLabel(30), 'Show 30 more');
  assert.equal(moreLabel(12), 'Show 12 more');
  assert.equal(moreLabel(1), 'Show 1 more');

  // With an empty field the button walks back through the years, thirty competitions at a time.
  finder = startFinder();
  const rows = [];
  for (let presses = 0; presses < 3; presses++) {
    finder = finderMore(finder, 18398);
    rows.push([finderView(finder, false, 18398).rows, finderView(finder, false, 18398).mark]);
  }
  assert.deepEqual(rows, [[40, 10], [70, 40], [100, 70]]);
  // Above a sheet, after an arrow key asked for the newest: the same, and the rows stay asked for.
  finder = finderMore(finderArrow(startFinder(), 1, true, 18398), 18398);
  assert.deepEqual(finderView(finder, true, 18398), { open: true, rows: 40, mark: 10, more: 30 });
  // The next key that is typed starts again with ten rows.
  assert.deepEqual(finderView(finderTyped(finder, 'a'), true, 9000), { open: true, rows: 10, mark: 0, more: 30 });
});

test('the sentence above the matches', () => {
  const index = prepareIndex(smallList());
  assert.deepEqual(spanOf(index), { count: 6, firstYear: 1982, lastYear: 2024 });
  // The last competition of a list may end in the year after the one it began in.
  const turn = smallList();
  turn.end[5] = day(2025, 1, 1);
  assert.deepEqual(spanOf(prepareIndex(turn)), { count: 6, firstYear: 1982, lastYear: 2025 });

  const span = { count: 17023, firstYear: 1982, lastYear: 2026 };
  const note = (search) => finderNote({ loading: false, text: '', total: 0, rows: 0, ...span, ...search });

  // The list is on its way: whatever the field holds.
  assert.equal(note({ loading: true }), `Loading the list of competitions${ELLIPSIS}`);
  assert.equal(note({ loading: true, text: 'sao paulo' }), `Loading the list of competitions${ELLIPSIS}`);
  // The field is empty (or holds nothing but spaces): the newest competitions, however many rows of them.
  assert.equal(note({ total: 17023, rows: 10 }), 'The newest of 17,023 competitions from 1982 to 2026.');
  assert.equal(note({ total: 17023, rows: 40 }), 'The newest of 17,023 competitions from 1982 to 2026.');
  assert.equal(note({ text: '  ', total: 17023, rows: 10 }), 'The newest of 17,023 competitions from 1982 to 2026.');
  assert.equal(note({ count: 18398, total: 18398, rows: 10 }), 'The newest of 18,398 competitions from 1982 to 2026.');
  // Punctuation alone asks for no competition in particular: the rows are the newest ones, and are not called matches.
  assert.equal(note({ text: '-', total: 17023, rows: 10 }), 'The newest of 17,023 competitions from 1982 to 2026.');
  assert.equal(note({ text: ' ?! ', total: 17023, rows: 40 }), 'The newest of 17,023 competitions from 1982 to 2026.');
  assert.equal(finderNote({ loading: false, text: '', total: 6, rows: 6, ...spanOf(index) }), 'The newest of 6 competitions from 1982 to 2024.');
  assert.equal(note({ count: 1, firstYear: 1982, lastYear: 1982, total: 1, rows: 1 }), 'The newest of 1 competition from 1982 to 1982.');
  // One match, several, and more than there are rows.
  assert.equal(note({ text: 'sao paulo 2015', total: 1, rows: 1 }), '1 competition matches.');
  assert.equal(note({ text: 'sao paulo', total: 3, rows: 3 }), '3 competitions match.');
  assert.equal(note({ text: 'open', total: 10, rows: 10 }), '10 competitions match.');
  assert.equal(note({ text: 'sao', total: 43, rows: 10 }), '43 competitions match; the first 10 are shown.');
  assert.equal(note({ text: 'sao', total: 43, rows: 40 }), '43 competitions match; the first 40 are shown.');
  assert.equal(note({ text: 'sao', total: 43, rows: 43 }), '43 competitions match.');
  assert.equal(note({ text: 'open', total: 11204, rows: 1030 }), '11,204 competitions match; the first 1,030 are shown.');
  // No match: the words as they were typed, without the spaces around them.
  assert.equal(note({ text: 'sao paolo' }),
    `No competition matches ${quoted('sao paolo')}. Try fewer words, or a part of the name, the city or the year.`);
  assert.equal(note({ text: '  Sao  Paolo ' }),
    `No competition matches ${quoted('Sao  Paolo')}. Try fewer words, or a part of the name, the city or the year.`);
  assert.equal(note({ text: '<b>&"' }),
    `No competition matches ${quoted('<b>&"')}. Try fewer words, or a part of the name, the city or the year.`);

  // The sentences go with what the search of the list finds.
  const found = (text) => {
    const total = searchCompetitions(index, text, index.count).length;
    const shown = finderView(startFinder(text), false, total);
    return finderNote({ loading: false, text, total, rows: shown.rows, ...spanOf(index) });
  };
  assert.equal(found(''), 'The newest of 6 competitions from 1982 to 2024.');
  assert.equal(found('...'), 'The newest of 6 competitions from 1982 to 2024.');
  assert.equal(found('open'), '4 competitions match.');
  assert.equal(found('united states'), '1 competition matches.');
  assert.equal(found('usa'), '1 competition matches.');
  assert.equal(found('cote'), '1 competition matches.');
  assert.equal(found('nowhere'), `No competition matches ${quoted('nowhere')}. Try fewer words, or a part of the name, the city or the year.`);
});

// ---------- titles, and the head of a sheet ----------

test('the title of the document names the competition and the event as soon as they are known', () => {
  assert.equal(START_TITLE, `Cubing Time Machine ${DASH} psych sheets of past WCA competitions`);
  const name = "World Rubik's Cube Championship 2015";
  const sheet = `World Rubik's Cube Championship 2015 ${DASH} 3x3x3 Cube psych sheet ${DOT} Cubing Time Machine`;
  // No competition chosen.
  assert.equal(documentTitle('none'), START_TITLE);
  assert.equal(documentTitle('none', name, '3x3x3 Cube'), START_TITLE);
  // A sheet - and the same while it is loading or could not be loaded, if the name is known (from the list).
  assert.equal(documentTitle('sheet', name, '3x3x3 Cube'), sheet);
  assert.equal(documentTitle('loading', name, '3x3x3 Cube'), sheet);
  assert.equal(documentTitle('failed', name, '3x3x3 Cube'), sheet);
  assert.equal(documentTitle('sheet', 'Newest Open 2024', '3x3x3 Blindfolded'),
    `Newest Open 2024 ${DASH} 3x3x3 Blindfolded psych sheet ${DOT} Cubing Time Machine`);
  // Opened by its address, a competition has no name until its file or the list is here.
  assert.equal(documentTitle('loading'), START_TITLE);
  assert.equal(documentTitle('loading', '', '3x3x3 Cube'), START_TITLE);
  assert.equal(documentTitle('failed', ''), START_TITLE);
  // The data has no such competition.
  assert.equal(documentTitle('not-found'), `Competition not found ${DOT} Cubing Time Machine`);
  assert.equal(documentTitle('not-found', name, '3x3x3 Cube'), `Competition not found ${DOT} Cubing Time Machine`);
  // A name is text: nothing in it is taken for anything else.
  assert.equal(documentTitle('sheet', 'Tom & Jerry <Open> "2015"', 'Clock'),
    `Tom & Jerry <Open> "2015" ${DASH} Clock psych sheet ${DOT} Cubing Time Machine`);
});

test('the country of a competition has the name the pages use; a competition in several countries keeps the name of its data', () => {
  const index = prepareIndex(smallList());
  const byId = (id) => index.competitions.find((one) => one.id === id);

  // meta.json lists the country: its name there is the name, whatever the competition data calls it.
  assert.equal(hostName(byId('Newest2024'), COUNTRIES), 'United States');
  assert.equal(hostName(byId('Abidjan2016'), COUNTRIES), COTE);
  assert.equal(hostName({ country: 'USA', countryName: 'USA (as the list has it)' }, COUNTRIES), 'United States');
  // meta.json does not list it - a competition held in several countries at once: the name that comes with the competition.
  assert.equal(hostName(byId('FMCEurope2019'), COUNTRIES), 'Multiple Countries (Europe)');
  assert.equal(hostName({ country: 'XW', countryName: 'Multiple Countries (World)' }, COUNTRIES), 'Multiple Countries (World)');
  // The same from the file of a competition as from its line in the list.
  const competition = prepareCompetition(newest());
  assert.equal(hostName(competition, COUNTRIES), 'United States');
  assert.equal(hostName(competition, {}), 'United States');
  // Should neither have a name, the id is better than nothing.
  assert.equal(hostName({ country: 'XQ', countryName: '' }, COUNTRIES), 'XQ');
  assert.equal(hostName({ country: 'XQ' }, null), 'XQ');
  // An id is looked up in what meta.json lists, and in nothing an object has besides.
  assert.equal(hostName({ country: 'toString', countryName: 'Somewhere' }, COUNTRIES), 'Somewhere');
  assert.equal(hostName({ country: 'constructor', countryName: 'Elsewhere' }, COUNTRIES), 'Elsewhere');
  // An entry of meta.json that is not what it should be does not become a name.
  assert.equal(hostName({ country: 'Brazil', countryName: 'Brasil' }, { Brazil: 'BR' }), 'Brasil');
  assert.equal(hostName({ country: 'Brazil', countryName: 'Brasil' }, { Brazil: [''] }), 'Brasil');
  assert.equal(hostName({ country: 'Brazil', countryName: 'Brasil' }, { Brazil: [5] }), 'Brasil');
});

test('where a competition took place: the city without the spaces around it, a comma, the country', () => {
  const index = prepareIndex(smallList());
  const byId = (id) => index.competitions.find((one) => one.id === id);
  assert.equal(cityAndCountry(byId('First1982'), COUNTRIES), 'Recife, Brazil');
  assert.equal(cityAndCountry(byId('WC2015'), COUNTRIES), `${SAO_PAULO}, ${SAO_PAULO}, Brazil`);
  assert.equal(cityAndCountry(byId('FMCEurope2019'), COUNTRIES), 'Multiple cities, Multiple Countries (Europe)');
  // " Lodz  " in the data: no space before the comma, none at the beginning of the line.
  assert.equal(byId('LodzOpen2003').city, ' Lodz  ');
  assert.equal(cityAndCountry(byId('LodzOpen2003'), COUNTRIES), 'Lodz, Poland');
  assert.equal(cityAndCountry({ city: `${ch(0xA0)}Bogot${ch(0xE1)} `, country: 'Brazil', countryName: 'Brazil' }, COUNTRIES), `Bogot${ch(0xE1)}, Brazil`);
  // Whatever stands inside a city stays as it is.
  assert.equal(cityAndCountry({ city: 'Microtown "V Lesu",  Moscow Region', country: 'Poland', countryName: 'Poland' }, COUNTRIES),
    'Microtown "V Lesu",  Moscow Region, Poland');
  // No city: the country alone, without a comma.
  assert.equal(cityAndCountry({ city: '', country: 'USA', countryName: 'United States' }, COUNTRIES), 'United States');
  assert.equal(cityAndCountry({ city: '   ', country: 'XE', countryName: 'Multiple Countries (Europe)' }, COUNTRIES), 'Multiple Countries (Europe)');
  // With a competition at hand the city never stands alone: there is always the name its data has for the country.
  assert.equal(cityAndCountry(byId('Newest2024'), {}), 'Airway Heights, United States');
  assert.equal(cityAndCountry(prepareCompetition(newest()), null), 'Airway Heights, United States');
});

test('a match of the search: name, place, dates and the number of people', () => {
  const index = prepareIndex(smallList());
  const texts = (id) => {
    const match = matchTexts(index.competitions.find((one) => one.id === id), COUNTRIES);
    return { ...match, dates: tidy(match.dates) };
  };
  assert.deepEqual(texts('WC2015'), {
    name: 'World Championship 2015', place: `${SAO_PAULO}, ${SAO_PAULO}, Brazil`, dates: `Jul 17 ${DASH} 19, 2015`, people: '968 people',
  });
  // One day; one person.
  assert.deepEqual(texts('First1982'), { name: 'Open Day 1982', place: 'Recife, Brazil', dates: 'Jun 5, 1982', people: '19 people' });
  assert.deepEqual(texts('LodzOpen2003'), { name: 'Lodz Open 2003', place: 'Lodz, Poland', dates: `Aug 23 ${DASH} 24, 2003`, people: '1 person' });
  // From one month into the next, and from one year into the next.
  assert.deepEqual(texts('Newest2024'), {
    name: 'Newest Open 2024', place: 'Airway Heights, United States', dates: `Nov 30 ${DASH} Dec 1, 2024`, people: '4 people',
  });
  assert.deepEqual(texts('FMCEurope2019'), {
    name: 'FMC Europe 2019', place: 'Multiple cities, Multiple Countries (Europe)', dates: `Dec 31, 2019 ${DASH} Jan 2, 2020`, people: '150 people',
  });
  // The dates are those of the main page: the same function writes them.
  for (const competition of index.competitions) {
    assert.equal(matchTexts(competition, COUNTRIES).dates, formatRange(competition.start, competition.end));
  }
  // Thousands are separated.
  assert.equal(matchTexts({ id: 'X', name: 'X', city: 'Y', country: 'USA', countryName: 'United States', start: 20000, end: 20000, people: 1864 }, COUNTRIES).people,
    '1,864 people');
  // A name is shown as the data has it, also with two spaces in it. One with nothing to read is replaced by the id.
  assert.equal(nameOf({ id: 'Kensington2021', name: 'December Series:  Kensington 2021' }), 'December Series:  Kensington 2021');
  assert.equal(nameOf({ id: 'Blank2020', name: '' }), 'Blank2020');
  assert.equal(nameOf({ id: 'Blank2020', name: '   ' }), 'Blank2020');
});

test('the two lines under the name of a competition: where and when, and the day its sheets look back from', () => {
  const index = prepareIndex(smallList());
  const lines = (competition) => {
    const { place, asOf } = headLines(competition, COUNTRIES);
    return [tidy(place), tidy(asOf)];
  };
  const byId = (id) => index.competitions.find((one) => one.id === id);

  assert.deepEqual(lines(byId('WC2015')), [
    `${SAO_PAULO}, ${SAO_PAULO}, Brazil ${DOT} Jul 17 ${DASH} 19, 2015`,
    'Personal bests and world ranks as of Thursday, July 16, 2015, the day before it began.',
  ]);
  assert.deepEqual(lines(byId('First1982')), [
    `Recife, Brazil ${DOT} Jun 5, 1982`,
    'Personal bests and world ranks as of Friday, June 4, 1982, the day before it began.',
  ]);
  assert.deepEqual(lines(byId('LodzOpen2003')), [
    `Lodz, Poland ${DOT} Aug 23 ${DASH} 24, 2003`,
    'Personal bests and world ranks as of Friday, August 22, 2003, the day before it began.',
  ]);
  // A competition in several countries; the day before a competition that began on the last day of a year.
  assert.deepEqual(lines(byId('FMCEurope2019')), [
    `Multiple cities, Multiple Countries (Europe) ${DOT} Dec 31, 2019 ${DASH} Jan 2, 2020`,
    'Personal bests and world ranks as of Monday, December 30, 2019, the day before it began.',
  ]);
  // A competition that began on the first day of a month, and one on the first day of a year.
  assert.equal(headLines({ ...byId('First1982'), start: day(2016, 3, 1), end: day(2016, 3, 1) }, COUNTRIES).asOf,
    'Personal bests and world ranks as of Monday, February 29, 2016, the day before it began.');
  assert.equal(headLines({ ...byId('First1982'), start: day(2021, 1, 1), end: day(2021, 1, 3) }, COUNTRIES).asOf,
    'Personal bests and world ranks as of Thursday, December 31, 2020, the day before it began.');
  // The file of a competition says the same as its line in the list.
  const competition = prepareCompetition(newest());
  assert.deepEqual(headLines(competition, COUNTRIES), headLines(byId('Newest2024'), COUNTRIES));
  assert.deepEqual(lines(competition), [
    `Airway Heights, United States ${DOT} Nov 30 ${DASH} Dec 1, 2024`,
    'Personal bests and world ranks as of Friday, November 29, 2024, the day before it began.',
  ]);
  // Built with the functions that write the dates of the main page.
  for (const one of index.competitions) {
    const { place, asOf } = headLines(one, COUNTRIES);
    assert.equal(place, `${cityAndCountry(one, COUNTRIES)} ${DOT} ${formatRange(one.start, one.end)}`);
    assert.equal(asOf, `Personal bests and world ranks as of ${formatLong(one.start - 1)}, the day before it began.`);
  }
});

test('the head of the sheet, as far as the competition is known', () => {
  const index = prepareIndex(smallList());
  const listed = index.competitions.find((one) => one.id === 'Newest2024');
  const file = prepareCompetition(newest());
  const exportDay = day(2026, 12, 6);
  const head = (known) => headOf({ kind: 'sheet', comp: 'Newest2024', competition: null, countries: COUNTRIES, exportDay, ...known });
  const full = { heading: 'Newest Open 2024', linked: true, ...headLines(file, COUNTRIES) };

  assert.equal(LOADING_HEADING, `Loading${ELLIPSIS}`);
  assert.equal(NOT_FOUND_HEADING, 'Competition not found');
  assert.equal(NOT_FOUND_STATUS, 'Competition not found.');

  // The sheet is here: everything from its file.
  assert.deepEqual(head({ competition: file }), full);
  // Chosen from the list: the whole head at once, from the line of the list, while the file is on its way.
  assert.deepEqual(head({ kind: 'loading', competition: listed }), full);
  // Opened by its address: nothing is known yet. The heading says so, and the lines under it are empty.
  assert.deepEqual(head({ kind: 'loading' }), { heading: `Loading${ELLIPSIS}`, linked: false, place: '', asOf: '' });
  // The sheet could not be loaded: the head from the list if that is here, otherwise the id from the address.
  assert.deepEqual(head({ kind: 'failed', competition: listed }), full);
  assert.deepEqual(head({ kind: 'failed' }), { heading: 'Newest2024', linked: false, place: '', asOf: '' });
  // The data has no such competition: no second line at all, and the sentence about the id in the third.
  assert.deepEqual(head({ kind: 'not-found', comp: 'Nowhere2031' }), {
    heading: 'Competition not found', linked: false, place: null, asOf: notFoundSentence('Nowhere2031', exportDay),
  });
  assert.deepEqual(head({ kind: 'not-found', comp: 'Nowhere2031', competition: listed }).heading, 'Competition not found');
  // A competition whose name has nothing to read in it is called by its id.
  assert.equal(head({ competition: { ...listed, name: ' ' } }).heading, 'Newest2024');
});

test('what the page says about an id that the data does not have', () => {
  const exportDay = day(2026, 12, 6);
  assert.equal(tidy(notFoundSentence('Nowhere2031', exportDay)),
    `This data has no competition with the id ${quoted('Nowhere2031')}. The address may be misspelt, or the results of the competition had not `
    + 'been published when the data was built (WCA export of Dec 6, 2026). Look it up by name in the field above.');
  assert.equal(notFoundSentence('Nowhere2031', exportDay).includes(`(WCA export of ${formatMedium(exportDay)})`), true);
  // The day of the export is not known: the sentence does without it.
  for (const unknown of [null, undefined]) {
    assert.equal(notFoundSentence('Nowhere2031', unknown),
      `This data has no competition with the id ${quoted('Nowhere2031')}. The address may be misspelt, or the results of the competition had not `
      + 'been published when the data was built. Look it up by name in the field above.');
  }
  // An address can say anything, at any length: forty characters of it are repeated, and no half of a character.
  const shown = (comp) => new RegExp(`${ch(0x201C)}(.*)${ch(0x201D)}`, 's').exec(notFoundSentence(comp, exportDay))[1];
  assert.equal(shown('a'.repeat(40)), 'a'.repeat(40));
  assert.equal(shown('a'.repeat(41)), 'a'.repeat(40));
  assert.equal(shown('x'.repeat(5000)), 'x'.repeat(40));
  assert.equal(shown(`${'a'.repeat(39)}${ch(0x1F600)}b`), `${'a'.repeat(39)}${ch(0x1F600)}`);
  assert.equal(shown(ch(0x1F600).repeat(50)), ch(0x1F600).repeat(40));
  assert.equal(shown('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>');
  assert.equal(shown(' two words '), ' two words ');
});

// ---------- what could not be loaded ----------

test('the sentences for a list of competitions, and for a competition, that could not be loaded', () => {
  // What fetchJson of js/ui/site.js throws when the server refuses: the address it asked for ends in the version of the data.
  const refused = (url) => Object.assign(new Error(`HTTP 503 for ${url}`), { status: 503 });
  assert.equal(listFailure(refused(listUrl('2026-12-07T16%3A44%3A40Z'))),
    'The list of competitions could not be loaded (HTTP 503 for data/competitions/index.json). Without it no competition can be looked up.');
  assert.equal(sheetFailure(refused(competitionUrl('WC2015', '2026-12-07T16%3A44%3A40Z'))),
    'The psych sheets of this competition could not be loaded (HTTP 503 for data/competitions/WC2015.json).');
  assert.equal(sheetFailure(Object.assign(new Error('HTTP 404 for data/competitions/WC2015.json?v=1'), { status: 404 })),
    'The psych sheets of this competition could not be loaded (HTTP 404 for data/competitions/WC2015.json).');
  // A file that arrived and is not what it should be: the words of the check.
  assert.equal(listFailure(new Error('Competition index: column ids is missing or not a list')),
    'The list of competitions could not be loaded (Competition index: column ids is missing or not a list). Without it no competition can be looked up.');
  assert.equal(sheetFailure(new Error('Unexpected token < in JSON at position 0')),
    'The psych sheets of this competition could not be loaded (Unexpected token < in JSON at position 0).');
  // A connection that broke may leave no words at all.
  for (const error of [null, undefined, {}, new Error('')]) {
    assert.equal(reasonOf(error), 'network error');
    assert.equal(sheetFailure(error), 'The psych sheets of this competition could not be loaded (network error).');
    assert.equal(listFailure(error), 'The list of competitions could not be loaded (network error). Without it no competition can be looked up.');
  }
  assert.equal(reasonOf(new TypeError('Failed to fetch')), 'Failed to fetch');
  // Only the version is cut out of a message, wherever it stands.
  assert.equal(reasonOf(new Error('HTTP 500 for data/competitions/index.json?v=2026-12-07T16%3A44%3A40Z')), 'HTTP 500 for data/competitions/index.json');
  assert.equal(reasonOf(new Error('HTTP 500 for a.json?v=1 (and b.json?v=2)')), 'HTTP 500 for a.json (and b.json)');
  assert.equal(reasonOf(new Error('HTTP 500 for a.json?v=')), 'HTTP 500 for a.json');
  assert.equal(reasonOf(new Error('a?b=1&v=2')), 'a?b=1&v=2');
});

// ---------- small print ----------

test('a copy of the data without competition files has no psych sheets', () => {
  assert.equal(hasCompetitionFiles({ competitions: { count: 18398, entries: 5050187 } }), true);
  assert.equal(hasCompetitionFiles({ competitions: { count: 1 } }), true);
  for (const meta of [{}, { competitions: null }, { competitions: {} }, { competitions: { count: 0 } }, { competitions: { count: -3 } },
    { competitions: { count: '18398' } }, { competitions: { count: NaN } }, { competitions: { count: Infinity } }, { competitions: [18398] },
    { competitions: 18398 }, null, undefined]) {
    assert.equal(hasCompetitionFiles(meta), false, JSON.stringify(meta));
  }
});

test('the last sentences of the small print say what the data was built from and how much of it there is', () => {
  assert.equal(tidy(dataNote({ count: 17023, entries: 2541870 }, day(2026, 12, 6))),
    `Built from the WCA results export of Dec 6, 2026: the psych sheets of 17,023 competitions, 2,541,870 lines in all ${DASH} one for everybody in `
    + 'every event they took part in. A competition whose results the WCA had not published by then is not here yet.');
  assert.equal(tidy(dataNote({ count: 18398, entries: 5050187, people: 1219166, bytes: 173763538 }, day(2026, 12, 6))),
    `Built from the WCA results export of Dec 6, 2026: the psych sheets of 18,398 competitions, 5,050,187 lines in all ${DASH} one for everybody in `
    + 'every event they took part in. A competition whose results the WCA had not published by then is not here yet.');
  assert.equal(dataNote({ count: 2, entries: 9 }, day(2026, 12, 6)).includes(`export of ${formatMedium(day(2026, 12, 6))}:`), true);
  // One of each.
  assert.equal(tidy(dataNote({ count: 1, entries: 1 }, day(2004, 2, 29))),
    `Built from the WCA results export of Feb 29, 2004: the psych sheets of 1 competition, 1 line in all ${DASH} one for everybody in `
    + 'every event they took part in. A competition whose results the WCA had not published by then is not here yet.');
  // What meta.json does not say is not made up.
  assert.equal(dataNote({ count: 17023, entries: 2541870 }, null),
    `Built from the WCA results export: the psych sheets of 17,023 competitions, 2,541,870 lines in all ${DASH} one for everybody in `
    + 'every event they took part in. A competition whose results the WCA had not published by then is not here yet.');
  for (const entries of [undefined, null, 0, '2541870', NaN]) {
    assert.equal(tidy(dataNote({ count: 17023, entries }, day(2026, 12, 6))),
      'Built from the WCA results export of Dec 6, 2026: the psych sheets of 17,023 competitions. '
      + 'A competition whose results the WCA had not published by then is not here yet.');
  }
});
