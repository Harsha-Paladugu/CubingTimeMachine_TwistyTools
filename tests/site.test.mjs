// Unit tests of what the pages of the site have in common (js/ui/site.js). Run with:  node --test tests/site.test.mjs
//
// This file is plain ASCII on purpose: characters outside ASCII are built from their code points
// (see `ch` below), so no editor or tool can change them by accident.
//
// js/ui/site.js is written for the browser, but it asks little of one. A test that needs some of it puts a
// stand-in in place for as long as it runs (see `withGlobals`): a `location`, a `fetch` that answers what the
// test tells it to, a `document` of two or three properties, a clock that only the test moves.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import * as site from '../js/ui/site.js';
import {
  WCA, esc, personHtml, compLinkHtml, SHORT_NAMES, ICON_EVENTS, ICON_CLASS, eventCellHtml, loadIconFont,
  wireThemeSwitch, onLeave, startPage, fetchJson, checkMeta, dataVersion, loadErrorMessage, showAlert,
  exportDayOf, fillExportDate, pendingCompetitions,
} from '../js/ui/site.js';
import { SUPPORTED_SCHEMA } from '../js/core/engine.js';
import { isoToDay, formatMedium } from '../js/core/dates.js';

const ch = (...codePoints) => String.fromCodePoint(...codePoints);
// Browsers put narrow or non-breaking spaces into dates, so white space is normalised before a date is compared.
const tidy = (text) => text.replace(/\s+/g, ' ');

/**
 * Run `body` with stand-ins for what only a browser has (or, for fetch, for the real one), and take them away
 * again whatever happens: the next test starts from what Node offers.
 */
async function withGlobals(standIns, body) {
  const before = Object.keys(standIns).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  for (const [name, value] of Object.entries(standIns)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  try {
    return await body();
  } finally {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
}

/**
 * What Node itself has under these names, to be compared before and after a test: the stand-ins have to be gone
 * and whatever was there has to be back. It is looked at, not asked for: some versions of Node have a
 * `localStorage` of their own, and merely asking for it fails where Node was not told in which file to keep it.
 */
const nodeHas = (...names) => names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));

/** Let everything that is waiting for a promise have its turn. */
const turn = () => new Promise((resolve) => { setImmediate(resolve); });

// What a browser makes of escaped text again: the reverse of esc().
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const unesc = (text) => text.replace(/&(amp|lt|gt|quot|#39);/g, (whole, name) => ENTITIES[name]);
// An ampersand that does not start one of those five would be one that esc() let through.
const STRAY_AMPERSAND = /&(?!(amp|lt|gt|quot|#39);)/;

// Text that tries to get out of the place it is put into: out of an element, out of an attribute in double or in
// single quotes, into an entity. The last one mixes all of it with names in other scripts.
const HOSTILE = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  "' onmouseover='alert(1)",
  'Tom & Jerry',
  '&lt;b&gt; &amp; &quot; &#39;',
  '</a><a href="https://example.org/">elsewhere',
  `${ch(0x674e)} <${ch(0x738b)}> & "${ch(0xb0a8, 0xc2b9)}" '${ch(0x418, 0x432, 0x430, 0x43d)}'`,
];

test('the module needs no page to be loaded, and its opening comment lists everything it offers', () => {
  // This file imported js/ui/site.js in Node, at its top: nothing in the module reached for a document on the way.
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof window, 'undefined');
  const offered = Object.keys(site).sort();
  assert.ok(offered.length > 0);

  // The list at the top of the file is what somebody who writes another page reads first.
  const source = fs.readFileSync(new URL('../js/ui/site.js', import.meta.url), 'utf8');
  const opening = source.slice(0, source.indexOf('\nimport ')).split(/\r?\n/);
  const start = opening.findIndex((line) => line.includes('What it offers:'));
  assert.ok(start > 0, 'the opening comment has a list headed "What it offers:"');
  const listed = [];
  for (const line of opening.slice(start + 1).filter((text) => text.trim() !== '')) {
    const entry = /^\/\/ {3}(\S.*?) {2,}(\S.*)$/.exec(line);
    assert.ok(entry, `not a line of the form "name   what it is": ${line}`);
    for (const name of entry[1].replace(/\(.*\)/, '').split(', ')) listed.push(name);
  }
  assert.deepEqual(listed.sort(), offered);
});

test('text is made safe for markup and for the value of an attribute', () => {
  assert.equal(esc('a < b > c & "d" \'e\''), 'a &lt; b &gt; c &amp; &quot;d&quot; &#39;e&#39;');
  assert.equal(esc('plain text 123'), 'plain text 123');
  assert.equal(esc(''), '');
  // Nothing at all is nothing; a number is its digits.
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(0), '0');
  assert.equal(esc(12.5), '12.5');
  // Text that looks escaped already is escaped once more: it comes out on the page as it went in.
  assert.equal(esc('&amp; &lt;'), '&amp;amp; &amp;lt;');
  // Other scripts pass untouched, also a character that takes two code units (U+20BB7).
  const names = `${ch(0x675c, 0x5b87, 0x751f)} ${ch(0x20bb7, 0x7530)} ${ch(0xb0a8, 0xc2b9, 0xd601)} Micha${ch(0x142)}`;
  assert.equal(esc(names), names);
  for (const text of HOSTILE) {
    const safe = esc(text);
    assert.doesNotMatch(safe, /[<>"']/, text);
    assert.doesNotMatch(safe, STRAY_AMPERSAND, text);
    assert.equal(unesc(safe), text);
  }
});

test('a name is a link to the profile on the WCA website, with the local spelling after it', () => {
  assert.equal(WCA, 'https://www.worldcubeassociation.org');
  assert.equal(personHtml('2012PARK03', 'Max Park'),
    '<a class="person" href="https://www.worldcubeassociation.org/persons/2012PARK03" target="_blank" rel="noopener">Max Park</a>');

  // Names in two scripts: the Latin one is the link, the other one follows it in brackets.
  const twoScripts = [
    ['2015DUYU01', 'Yusheng Du', `(${ch(0x675c, 0x5b87, 0x751f)})`],                              // Chinese
    ['2010NAHM01', 'Seung Hyuk Nahm', `(${ch(0xb0a8, 0xc2b9, 0xd601)})`],                         // Korean
    ['2011THAI01', 'Somchai Example', `(${ch(0xe2a, 0xe21, 0xe0a, 0xe32, 0xe22)})`],              // Thai
    ['2013IVAN01', 'Ivan Example', `(${ch(0x418, 0x432, 0x430, 0x43d)})`],                        // Cyrillic
    ['2014MOHA01', 'Mohamed Example', `(${ch(0x645, 0x62d, 0x645, 0x62f)})`],                     // Arabic, written right to left
    ['2016YOSH01', 'Yoshida Example', `(${ch(0x20bb7, 0x7530)})`],                                // a character of two code units
    ['2009TWO01', 'Ann Lee', `(${ch(0x674e)} ${ch(0x5b89)})`],                                    // a space inside the brackets
  ];
  for (const [wcaId, latin, local] of twoScripts) {
    assert.equal(personHtml(wcaId, `${latin} ${local}`),
      `<a class="person" href="${WCA}/persons/${wcaId}" target="_blank" rel="noopener">${latin}</a> <span class="local-name">${local}</span>`);
  }
  // Letters with marks are part of the Latin name; brackets inside a name are no local spelling.
  const marked = `Micha${ch(0x142)} Gr${ch(0xe9)}goire`;
  assert.equal(personHtml('2009MARK01', marked), `<a class="person" href="${WCA}/persons/2009MARK01" target="_blank" rel="noopener">${marked}</a>`);
  assert.equal(personHtml('2009MARK01', 'Ann (A) Lee'), `<a class="person" href="${WCA}/persons/2009MARK01" target="_blank" rel="noopener">Ann (A) Lee</a>`);
  // What cannot be seen after the closing bracket is dropped (a few names in the data end in a zero-width space).
  assert.equal(personHtml('2009MARK01', `Ann Lee (local)${ch(0x200b)}`),
    `<a class="person" href="${WCA}/persons/2009MARK01" target="_blank" rel="noopener">Ann Lee</a> <span class="local-name">(local)</span>`);

  // Both parts of a name are text, whatever they say.
  assert.equal(personHtml('2009TEST01', 'A <b> & "c" \'d\' (<i> & "e")'),
    `<a class="person" href="${WCA}/persons/2009TEST01" target="_blank" rel="noopener">A &lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;</a>`
    + ' <span class="local-name">(&lt;i&gt; &amp; &quot;e&quot;)</span>');
  // An id cannot leave the address it is part of.
  assert.equal(personHtml('2009"><x y=\'z\'>&#/?', 'Max Park'),
    `<a class="person" href="${WCA}/persons/2009%22%3E%3Cx%20y%3D'z'%3E%26%23%2F%3F" target="_blank" rel="noopener">Max Park</a>`);

  // Whatever goes in: one link, at most one span after it, and the text of the two is what was given
  // (but for the white space between them, which belongs to neither).
  const shape = /^<a class="person" href="https:\/\/www\.worldcubeassociation\.org\/persons\/([^"<>\s]*)" target="_blank" rel="noopener">([^<>]*)<\/a>(?: <span class="local-name">([^<>]*)<\/span>)?$/;
  const bare = (text) => text.replace(/\s+/g, '');
  for (const text of HOSTILE) {
    for (const fullName of [text, `${text} (${text})`, `Ann Lee (${text})`, `${text} (${ch(0x674e)})`]) {
      const html = personHtml(text, fullName);
      const parts = shape.exec(html);
      assert.ok(parts, `markup of another shape: ${html}`);
      assert.doesNotMatch(html, STRAY_AMPERSAND);
      assert.equal(decodeURIComponent(parts[1]), text);
      assert.equal(bare(unesc(parts[2]) + unesc(parts[3] ?? '')), bare(fullName));
    }
  }
});

test('the name of a competition is a link to its page on the WCA website', () => {
  assert.equal(compLinkHtml('WC2019', 'WCA World Championship 2019'),
    '<a href="https://www.worldcubeassociation.org/competitions/WC2019" target="_blank" rel="noopener">WCA World Championship 2019</a>');
  const krakow = `Krak${ch(0xf3)}w Open 2015`;
  assert.equal(compLinkHtml('KrakowOpen2015', krakow), `<a href="${WCA}/competitions/KrakowOpen2015" target="_blank" rel="noopener">${krakow}</a>`);
  assert.equal(compLinkHtml('A&B "C" <D>', 'Tom & Jerry\'s <Open> "2015"'),
    `<a href="${WCA}/competitions/A%26B%20%22C%22%20%3CD%3E" target="_blank" rel="noopener">Tom &amp; Jerry&#39;s &lt;Open&gt; &quot;2015&quot;</a>`);
  // Letters outside ASCII in an id (the WCA has none so far) are written the way addresses write them.
  assert.equal(compLinkHtml(`Krak${ch(0xf3)}w2015`, 'x'), `<a href="${WCA}/competitions/Krak%C3%B3w2015" target="_blank" rel="noopener">x</a>`);

  const shape = /^<a href="https:\/\/www\.worldcubeassociation\.org\/competitions\/([^"<>\s]*)" target="_blank" rel="noopener">([^<>]*)<\/a>$/;
  for (const id of HOSTILE) {
    for (const name of HOSTILE) {
      const html = compLinkHtml(id, name);
      const parts = shape.exec(html);
      assert.ok(parts, `markup of another shape: ${html}`);
      assert.doesNotMatch(html, STRAY_AMPERSAND);
      assert.equal(decodeURIComponent(parts[1]), id);
      assert.equal(unesc(parts[2]), name);
    }
  }
});

test('a cell of the event strip: icon, short name, and the full name for those who do not see it', () => {
  assert.equal(eventCellHtml('333oh', '3x3x3 One-Handed'),
    '<label class="event" title="3x3x3 One-Handed"><input type="radio" name="event" value="333oh">'
    + '<span class="event-face"><span class="cubing-icon event-333oh" aria-hidden="true"></span><span class="event-name">OH</span>'
    + '<span class="visually-hidden">, 3x3x3 One-Handed</span></span></label>');
  // The glyph of one event has a class of its own.
  assert.equal(eventCellHtml('fto', 'Face-Turning Octahedron'),
    '<label class="event" title="Face-Turning Octahedron"><input type="radio" name="event" value="fto">'
    + '<span class="event-face"><span class="cubing-icon unofficial-fto" aria-hidden="true"></span><span class="event-name">FTO</span>'
    + '<span class="visually-hidden">, Face-Turning Octahedron</span></span></label>');
  // Where the cell prints the full name anyway, nothing is said twice.
  assert.equal(eventCellHtml('clock', 'Clock'),
    '<label class="event" title="Clock"><input type="radio" name="event" value="clock">'
    + '<span class="event-face"><span class="cubing-icon event-clock" aria-hidden="true"></span><span class="event-name">Clock</span></span></label>');
  // An event the tables do not know (one of a later year): no icon, the name as it is.
  assert.equal(eventCellHtml('333new', 'Something New'),
    '<label class="event" title="Something New"><input type="radio" name="event" value="333new">'
    + '<span class="event-face"><span class="event-name">Something New</span></span></label>');

  // A retired event is set apart, in grey (the class) and in words (the tooltip, and what a screen reader says).
  assert.equal(eventCellHtml('333ft', '3x3x3 With Feet', true),
    '<label class="event is-retired" title="3x3x3 With Feet (retired event)"><input type="radio" name="event" value="333ft">'
    + '<span class="event-face"><span class="cubing-icon event-333ft" aria-hidden="true"></span><span class="event-name">Feet</span>'
    + '<span class="visually-hidden">, 3x3x3 With Feet, retired event</span></span></label>');
  assert.equal(eventCellHtml('magic', 'Magic', true),
    '<label class="event is-retired" title="Magic (retired event)"><input type="radio" name="event" value="magic">'
    + '<span class="event-face"><span class="cubing-icon event-magic" aria-hidden="true"></span><span class="event-name">Magic</span>'
    + '<span class="visually-hidden">, retired event</span></span></label>');
  // A page that makes no such difference leaves the third argument out; meta.json leaves "retired" out as well
  // where it does not apply.
  for (const notRetired of [undefined, false, null, 0]) {
    assert.equal(eventCellHtml('333ft', '3x3x3 With Feet', notRetired), eventCellHtml('333ft', '3x3x3 With Feet'));
    assert.doesNotMatch(eventCellHtml('333ft', '3x3x3 With Feet', notRetired), /retired/);
  }

  // The tables of the module, written out once more so that a slip in one of them shows: every event they know,
  // what is printed on its cell, and the class of its glyph in the icon font (each of them has one).
  const EVENTS = [
    ['333', '3x3', 'event-333'], ['222', '2x2', 'event-222'], ['444', '4x4', 'event-444'], ['555', '5x5', 'event-555'],
    ['666', '6x6', 'event-666'], ['777', '7x7', 'event-777'], ['333bf', '3BLD', 'event-333bf'], ['333fm', 'FMC', 'event-333fm'],
    ['333oh', 'OH', 'event-333oh'], ['clock', 'Clock', 'event-clock'], ['minx', 'Mega', 'event-minx'], ['pyram', 'Pyra', 'event-pyram'],
    ['skewb', 'Skewb', 'event-skewb'], ['sq1', 'Sq-1', 'event-sq1'], ['444bf', '4BLD', 'event-444bf'], ['555bf', '5BLD', 'event-555bf'],
    ['333mbf', 'MBLD', 'event-333mbf'], ['333ft', 'Feet', 'event-333ft'], ['magic', 'Magic', 'event-magic'],
    ['mmagic', 'M. Magic', 'event-mmagic'], ['333mbo', 'Old MBLD', 'event-333mbo'], ['fto', 'FTO', 'unofficial-fto'],
  ];
  assert.deepEqual(SHORT_NAMES, Object.fromEntries(EVENTS.map(([id, short]) => [id, short])));
  assert.deepEqual([...ICON_EVENTS].sort(), EVENTS.map(([id]) => id).sort());
  assert.deepEqual(ICON_CLASS, { fto: 'unofficial-fto' });
  // ... and the cell of each of them: its glyph, its short name, and its id as the value of the button.
  const shape = /^<label class="event( is-retired)?" title="([^"<>]*)"><input type="radio" name="event" value="([^"<>]*)"><span class="event-face">(?:<span class="cubing-icon ([a-z0-9-]+)" aria-hidden="true"><\/span>)?<span class="event-name">([^<>]*)<\/span>(?:<span class="visually-hidden">, ([^<>]*)<\/span>)?<\/span><\/label>$/;
  for (const [id, short, glyph] of EVENTS) {
    for (const retired of [false, true]) {
      const parts = shape.exec(eventCellHtml(id, `Full name of ${id}`, retired));
      assert.ok(parts, id);
      assert.equal(parts[1], retired ? ' is-retired' : undefined);
      assert.equal(parts[2], `Full name of ${id}${retired ? ' (retired event)' : ''}`);
      assert.equal(parts[3], id);
      assert.equal(parts[4], glyph);
      assert.equal(parts[5], short);
      assert.equal(parts[6], `Full name of ${id}${retired ? ', retired event' : ''}`);
    }
  }
  // A short name is text for a small cell.
  for (const [id, short] of Object.entries(SHORT_NAMES)) {
    assert.equal(typeof short, 'string', id);
    assert.ok(short.length > 0 && short.length <= 10, id);
    assert.equal(esc(short), short, id);
  }

  // An id and a name are text, whatever they say; no icon is made up for an id that is not in the table.
  assert.equal(eventCellHtml('x"y<z>', 'New & <odd> "event"', true),
    '<label class="event is-retired" title="New &amp; &lt;odd&gt; &quot;event&quot; (retired event)">'
    + '<input type="radio" name="event" value="x&quot;y&lt;z&gt;">'
    + '<span class="event-face"><span class="event-name">New &amp; &lt;odd&gt; &quot;event&quot;</span>'
    + '<span class="visually-hidden">, retired event</span></span></label>');
  for (const id of HOSTILE) {
    for (const name of HOSTILE) {
      const html = eventCellHtml(id, name);
      const parts = shape.exec(html);
      assert.ok(parts, `markup of another shape: ${html}`);
      assert.doesNotMatch(html, STRAY_AMPERSAND);
      assert.deepEqual([parts[1], unesc(parts[2]), unesc(parts[3]), parts[4], unesc(parts[5]), parts[6]], [undefined, name, id, undefined, name, undefined]);
    }
  }
  // ... also where the name is not printed but only spoken, after the short one.
  for (const name of HOSTILE) {
    const html = eventCellHtml('333oh', name, true);
    const parts = shape.exec(html);
    assert.ok(parts, `markup of another shape: ${html}`);
    assert.doesNotMatch(html, STRAY_AMPERSAND);
    assert.deepEqual([parts[1], unesc(parts[2]), parts[3], parts[4], parts[5], unesc(parts[6])],
      [' is-retired', `${name} (retired event)`, '333oh', 'event-333oh', 'OH', `${name}, retired event`]);
  }
});

test('the sentence about results the WCA had not published yet', () => {
  const first = isoToDay('2026-11-29');
  const last = isoToDay('2026-12-06');
  const START = 'The WCA has not yet published the results of ';
  const on = (day) => `that ended on ${formatMedium(day)}`;
  const between = (from, to) => `that ended between ${formatMedium(from)} and ${formatMedium(to)}`;

  // Nothing to say: no such block in meta.json, one that does not say from when, or no competition in it.
  for (const nothing of [undefined, null, 0, '', 'soon', 7, [], {}, { competitions: 3 }, { competitions: 3, fromDay: '20786' },
    { competitions: 3, fromDay: first + 0.5 }, { competitions: 0, fromDay: first }, { competitions: -2, fromDay: first },
    { fromDay: first }, { competitions: 'three', fromDay: first }]) {
    assert.equal(pendingCompetitions(nothing), null, JSON.stringify(nothing));
    assert.equal(pendingCompetitions(nothing, last, ', and so on'), null, JSON.stringify(nothing));
  }

  // One competition or several; one day or several.
  const one = pendingCompetitions({ competitions: 1, fromDay: first, toDay: first });
  assert.equal(one, `${START}1 competition ${on(first)}.`);
  assert.match(tidy(one), /^The WCA has not yet published the results of 1 competition that ended on (Nov 29, 2026|29 Nov 2026)\.$/);
  const week = { competitions: 49, fromDay: first, toDay: last };
  assert.equal(pendingCompetitions(week), `${START}49 competitions ${between(first, last)}.`);
  // (Some kinds of English write a day of one digit with a zero in front: "06 Dec 2026" in South Africa.)
  assert.match(tidy(pendingCompetitions(week)), / the results of 49 competitions that ended between (Nov 29, 2026 and Dec 6, 2026|29 Nov 2026 and 0?6 Dec 2026)\.$/);
  assert.equal(pendingCompetitions({ competitions: 2, fromDay: first, toDay: first }), `${START}2 competitions ${on(first)}.`);
  assert.equal(pendingCompetitions({ competitions: 1234, fromDay: first, toDay: last }), `${START}1,234 competitions ${between(first, last)}.`);
  // A last day that is missing, is no day or does not come after the first one: a single day.
  for (const toDay of [undefined, null, first, first - 3, first + 0.5, String(last)]) {
    assert.equal(pendingCompetitions({ competitions: 5, fromDay: first, toDay }), `${START}5 competitions ${on(first)}.`, String(toDay));
  }

  // How the sentence goes on is said by the place that prints it; the full stop is added here.
  const endings = ['', '; they will show up here once it has', ', so what is shown for this day can still change', ' (see the note below)'];
  for (const ending of endings) {
    assert.equal(pendingCompetitions(week, null, ending), `${START}49 competitions ${between(first, last)}${ending}.`);
    assert.equal(pendingCompetitions(week, undefined, ending), `${START}49 competitions ${between(first, last)}${ending}.`);
    assert.equal(pendingCompetitions(week, last, ending), `${START}49 competitions ${between(first, last)}${ending}.`);
  }
  assert.equal(pendingCompetitions(week, null), pendingCompetitions(week));

  // For a day: only what had ended by then is missing from the picture of that day.
  const END = ', so what is shown for this day can still change';
  const perDay = { competitions: 49, fromDay: first, toDay: last, days: [[first, 1], [last - 1, 18], [last, 30]] };
  assert.equal(pendingCompetitions(perDay, first - 1, END), null);
  assert.equal(pendingCompetitions(perDay, 0, END), null);
  assert.equal(pendingCompetitions(perDay, first, END), `${START}1 competition ${on(first)}${END}.`);
  assert.equal(pendingCompetitions(perDay, last - 2, END), `${START}1 competition ${on(first)}${END}.`);
  assert.equal(pendingCompetitions(perDay, last - 1, END), `${START}19 competitions ${between(first, last - 1)}${END}.`);
  assert.equal(pendingCompetitions(perDay, last, END), `${START}49 competitions ${between(first, last)}${END}.`);
  assert.equal(pendingCompetitions(perDay, last + 400, END), `${START}49 competitions ${between(first, last)}${END}.`);
  // Without a day all of them count, as the block says in its own numbers.
  assert.equal(pendingCompetitions(perDay, null, END), `${START}49 competitions ${between(first, last)}${END}.`);
  // The days named are those of the competitions that count, in whatever order the list has them.
  const late = { competitions: 6, fromDay: first, toDay: last, days: [[last, 2], [first + 2, 4]] };
  assert.equal(pendingCompetitions(late, first + 3, END), `${START}4 competitions ${on(first + 2)}${END}.`);
  assert.equal(pendingCompetitions(late, last, END), `${START}6 competitions ${between(first + 2, last)}${END}.`);
  // ... and on a day by which none of the listed ones had ended there is nothing to say.
  assert.equal(pendingCompetitions(late, first, END), null);
  assert.equal(pendingCompetitions(late, first + 1, END), null);
  // Entries of the list that are out of shape are passed over.
  const untidy = { competitions: 9, fromDay: first, toDay: last, days: [[first, 1], 'x', null, [first + 1.5, 2], [first + 2, 0], [first + 3, -1], [last, 3]] };
  assert.equal(pendingCompetitions(untidy, last, END), `${START}4 competitions ${between(first, last)}${END}.`);
  assert.equal(pendingCompetitions(untidy, last - 1, END), `${START}1 competition ${on(first)}${END}.`);
  // Older data files have no such list (or an empty one): from the first day on it is all of them.
  for (const days of [undefined, null, [], 'none']) {
    const older = { ...week, days };
    assert.equal(pendingCompetitions(older, first - 1, END), null);
    assert.equal(pendingCompetitions(older, first, END), `${START}49 competitions ${between(first, last)}${END}.`);
    assert.equal(pendingCompetitions(older, last + 1, END), `${START}49 competitions ${between(first, last)}${END}.`);
  }
});

test('a meta.json that does not look right is refused', () => {
  const good = () => ({
    schema: SUPPORTED_SCHEMA,
    topN: 100,
    events: [{ id: '333', name: '3x3x3 Cube' }, { id: 'magic', name: 'Magic', retired: true }],
    countries: { PL: ['Poland', 'poland', 'europe'] },
  });
  const refuses = (change, more) => {
    const data = good();
    change(data);
    assert.throws(() => checkMeta(data, more), { name: 'Error', message: 'unexpected data format' }, JSON.stringify(data));
  };

  // What is in order comes back as the very object that was given, so that a page can go on with it.
  const data = good();
  assert.equal(checkMeta(data), data);
  // More than what is checked does no harm.
  assert.doesNotThrow(() => checkMeta({ ...good(), generatedAt: '2026-12-07T01:02:03Z', maxTopN: 500, somethingNew: [1, 2] }));

  for (const value of [undefined, null, 0, 42, true, 'meta', '{"schema":2}', []]) {
    assert.throws(() => checkMeta(value), { message: 'unexpected data format' }, String(value));
  }
  refuses((meta) => { delete meta.schema; });
  refuses((meta) => { meta.schema = SUPPORTED_SCHEMA + 1; });
  refuses((meta) => { meta.schema = SUPPORTED_SCHEMA - 1; });
  refuses((meta) => { meta.schema = String(SUPPORTED_SCHEMA); });
  refuses((meta) => { delete meta.events; });
  refuses((meta) => { meta.events = []; });
  refuses((meta) => { meta.events = { 333: { id: '333', name: '3x3x3 Cube' } }; });
  refuses((meta) => { meta.events.push(null); });
  refuses((meta) => { meta.events.push('333oh'); });
  refuses((meta) => { meta.events[1].id = 333; });
  refuses((meta) => { delete meta.events[0].id; });
  refuses((meta) => { delete meta.events[0].name; });
  refuses((meta) => { meta.events[1].name = null; });
  refuses((meta) => { delete meta.topN; });
  refuses((meta) => { meta.topN = 0; });
  refuses((meta) => { meta.topN = -100; });
  refuses((meta) => { meta.topN = 99.5; });
  refuses((meta) => { meta.topN = '100'; });
  refuses((meta) => { delete meta.countries; });
  refuses((meta) => { meta.countries = null; });
  refuses((meta) => { meta.countries = 'PL'; });

  // What one page reads on top of that is asked last, with the data, and its answer counts.
  const seen = [];
  assert.equal(checkMeta(data, (given) => { seen.push(given); return true; }), data);
  assert.deepEqual(seen, [data]);
  assert.throws(() => checkMeta(data, () => false), { message: 'unexpected data format' });
  assert.throws(() => checkMeta(data, (given) => Number.isInteger(given.firstDay)), { message: 'unexpected data format' });
  assert.equal(checkMeta({ ...data, firstDay: 4000 }, (given) => Number.isInteger(given.firstDay)).firstDay, 4000);
  // ... and it is not asked about data that is out of order already, so it may rely on what was checked here.
  let asked = 0;
  const count = () => { asked++; return true; };
  refuses((meta) => { meta.events = null; }, count);
  refuses((meta) => { meta.topN = 0; }, count);
  refuses((meta) => { delete meta.countries; }, count);
  assert.throws(() => checkMeta(null, count), { message: 'unexpected data format' });
  assert.equal(asked, 0);
});

test('the version at the end of the address of a data file', () => {
  // The time of the build goes first: a rebuild of the same export may change the files as well.
  assert.equal(dataVersion({ generatedAt: '2026-12-07T01:02:03Z', export: { date: '2026-12-06T00:30:06Z' } }), '2026-12-07T01%3A02%3A03Z');
  assert.equal(dataVersion({ export: { date: '2026-12-06T00:30:06Z' } }), '2026-12-06T00%3A30%3A06Z');
  assert.equal(dataVersion({ generatedAt: '', export: { date: '2026-12-06' } }), '2026-12-06');
  assert.equal(dataVersion({}), '');
  assert.equal(dataVersion({ export: null }), '');
  // Whatever stands there stays one value of the query.
  assert.equal(dataVersion({ generatedAt: 'a b&c=d#e?f/g+h' }), 'a%20b%26c%3Dd%23e%3Ff%2Fg%2Bh');
});

test('the day of the export, and how the footer names it', () => {
  const day = isoToDay('2026-12-06');
  assert.equal(exportDayOf({ export: { date: '2026-12-06T00:30:06Z' } }), day);
  assert.equal(exportDayOf({ export: { date: '2026-12-06' } }), day);
  const footer = { textContent: '' };
  fillExportDate(footer, { export: { date: '2026-12-06T00:30:06Z' } });
  // It follows the name of the source in the same sentence, hence the space in front.
  assert.match(footer.textContent, /^\sas of \S/);
  assert.match(tidy(footer.textContent), /^ as of (December 6, 2026|6 December 2026)$/);

  // A meta.json that does not name the day: no day, and the footer is left as it was.
  for (const meta of [{}, { export: null }, { export: {} }, { export: { date: '' } }, { export: { date: 'last week' } },
    { export: { date: '2026-02-30T00:00:00Z' } }, { export: { date: 20261206 } }]) {
    assert.equal(exportDayOf(meta), null, JSON.stringify(meta));
    const untouched = { textContent: '' };
    fillExportDate(untouched, meta);
    assert.equal(untouched.textContent, '', JSON.stringify(meta));
  }
});

test('the sentence for data that could not be loaded', async () => {
  const untouched = nodeHas('location');
  for (const protocol of ['https:', 'http:']) {
    await withGlobals({ location: { protocol } }, () => {
      assert.equal(loadErrorMessage(new Error('HTTP 503 for data/333/world.json?v=1')), 'Could not load the data (HTTP 503 for data/333/world.json?v=1).');
      assert.equal(loadErrorMessage(new Error('HTTP 404 for data/meta.json')), 'Could not load the data (HTTP 404 for data/meta.json).');
      assert.equal(loadErrorMessage(new TypeError('Failed to fetch')), 'Could not load the data (Failed to fetch).');
      assert.equal(loadErrorMessage(new Error('unexpected data format')), 'Could not load the data (unexpected data format).');
      // An error that says nothing, or no error at all.
      for (const silent of [undefined, null, new Error(''), {}, 'offline']) {
        assert.equal(loadErrorMessage(silent), 'Could not load the data (network error).');
      }
    });
  }
  // A page opened straight from disk: what went wrong is always the same, so the way out is said instead.
  await withGlobals({ location: { protocol: 'file:' } }, () => {
    const advice = 'Browsers block the data of a page opened straight from disk. '
      + `Run ${ch(0x201c)}python -m http.server${ch(0x201d)} in the folder and open http://localhost:8000.`;
    assert.equal(loadErrorMessage(new TypeError('Failed to fetch')), advice);
    assert.equal(loadErrorMessage(new Error('HTTP 404 for data/meta.json')), advice);
    assert.equal(loadErrorMessage(), advice);
  });
  assert.deepEqual(nodeHas('location'), untouched);
});

test('fetching a JSON file: what comes back, and what the error says when nothing does', async () => {
  // The stand-in for fetch() notes what it was asked for and answers what the test has put into `answer`.
  const calls = [];
  let answer;
  const standIn = async (...args) => {
    calls.push(args);
    return answer();
  };
  const real = globalThis.fetch;
  await withGlobals({ fetch: standIn }, async () => {
    // The file is there.
    answer = () => new Response('{"schema":2,"rows":[1,2,3]}', { status: 200 });
    assert.deepEqual(await fetchJson('data/333/world.json?v=7'), { schema: 2, rows: [1, 2, 3] });
    assert.deepEqual(calls.pop(), ['data/333/world.json?v=7', undefined]);
    // `fresh`: the browser asks the server whether the copy it has kept is still the newest.
    assert.deepEqual(await fetchJson('data/meta.json', true), { schema: 2, rows: [1, 2, 3] });
    assert.deepEqual(calls.pop(), ['data/meta.json', { cache: 'no-cache' }]);
    await fetchJson('data/meta.json', false);
    assert.deepEqual(calls.pop(), ['data/meta.json', undefined]);

    // The server refuses: the message names status and address, and the status can be read off the error as well -
    // that is how a file that does not exist (404) is told from a server in trouble (503).
    for (const status of [404, 503]) {
      answer = () => new Response('<h1>No</h1>', { status });
      await assert.rejects(fetchJson('data/333/PL.json?v=7'), (error) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message, `HTTP ${status} for data/333/PL.json?v=7`);
        assert.equal(error.status, status);
        return true;
      });
    }

    // The answer is not JSON (some servers answer every address with a page of their own): no status on the error.
    answer = () => new Response('<!doctype html><title>Not here</title>', { status: 200 });
    await assert.rejects(fetchJson('data/333/PL.json'), (error) => {
      assert.equal(error.name, 'SyntaxError');
      assert.equal(error.status, undefined);
      return true;
    });
    answer = () => new Response('', { status: 200 });
    await assert.rejects(fetchJson('data/333/PL.json'), (error) => error.name === 'SyntaxError' && error.status === undefined);

    // The connection broke: fetch() itself fails, and its error is passed on as it is.
    const broken = new TypeError('Failed to fetch');
    answer = () => { throw broken; };
    await assert.rejects(fetchJson('data/333/PL.json'), (error) => {
      assert.equal(error, broken);
      assert.equal(error.status, undefined);
      return true;
    });
    assert.equal(calls.length, 5);
  });
  assert.equal(globalThis.fetch, real);
});

test('the icon font: asked for in front of the page\'s own stylesheet, and the page is told once whether it came', async () => {
  const untouched = nodeHas('document', 'setTimeout', 'clearTimeout');
  // As much of a page as loading the font asks for: a <head> that notes what is put into it and in front of
  // what, the classes of the root element, the browser's list of fonts, and a clock that stands still until the
  // test says that the time is up.
  const page = (fonts) => {
    const classes = [];
    const timers = [];
    const placed = [];
    const own = { rel: 'stylesheet', href: 'css/styles.css' };       // the first stylesheet of the page itself
    const link = { listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; } };
    return {
      classes, timers, placed, own, link,
      globals: {
        document: {
          documentElement: { classList: { add: (name) => classes.push(name) } },
          head: { insertBefore: (element, before) => placed.push([element, before]) },
          createElement: (tagName) => { assert.equal(tagName, 'link'); return link; },
          querySelector: (selector) => { assert.equal(selector, 'link[rel="stylesheet"]'); return own; },
          fonts,
        },
        setTimeout: (callback, delay) => { timers.push({ callback, delay, waiting: true }); return timers.length; },
        clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].waiting = false; },
      },
      timeIsUp: () => {
        for (const timer of timers.filter((item) => item.waiting)) {
          timer.waiting = false;
          timer.callback();
        }
      },
    };
  };
  // The list of fonts notes what it is asked for and answers with `faces`: a list, or an error to fail with.
  const fontList = (faces) => {
    const asked = [];
    return { asked, load: (font) => { asked.push(font); return faces instanceof Error ? Promise.reject(faces) : Promise.resolve(faces); } };
  };
  const face = { family: 'cubing-icons' };

  // The stylesheet of the font goes in front of the page's own, so that the page's rules keep the last word.
  // Nothing is said yet (the page keeps room for the icons), and the font is not asked for before its stylesheet
  // is there.
  const fonts = fontList([face]);
  const arriving = page(fonts);
  await withGlobals(arriving.globals, async () => {
    loadIconFont();
    assert.deepEqual(arriving.placed, [[arriving.link, arriving.own]]);
    assert.equal(arriving.link.rel, 'stylesheet');
    assert.equal(arriving.link.href, 'https://cdn.cubing.net/v0/css/@cubing/icons/css');
    assert.deepEqual(arriving.timers.map((timer) => [timer.delay, timer.waiting]), [[8000, true]]);
    await turn();
    assert.deepEqual([arriving.classes, fonts.asked], [[], []]);
    // The stylesheet arrives and the font with it: the icons are shown, and nothing waits for the clock any more.
    arriving.link.listeners.load();
    await turn();
    assert.deepEqual(fonts.asked, ['16px cubing-icons']);
    assert.deepEqual(arriving.classes, ['icons-ready']);
    assert.equal(arriving.timers[0].waiting, false);
    arriving.timeIsUp();
    assert.deepEqual(arriving.classes, ['icons-ready']);
  });

  // How it can go wrong. Each time the room for the icons is given up, once, and the clock is let go.
  const failing = async (list, happen) => {
    const it = page(list);
    await withGlobals(it.globals, async () => {
      loadIconFont();
      happen(it);
      await turn();
    });
    assert.deepEqual(it.classes, ['icons-failed']);
    assert.equal(it.timers[0].waiting, false);
  };
  // The stylesheet cannot be had (the CDN is down, or blocked): the font need not be asked for.
  const unasked = fontList([face]);
  await failing(unasked, (it) => it.link.listeners.error());
  assert.deepEqual(unasked.asked, []);
  // The stylesheet is there, but it names no such font; the font file cannot be loaded; the browser has no list
  // of fonts to ask.
  for (const list of [fontList([]), fontList(new Error('the font file is missing')), {}, undefined]) {
    await failing(list, (it) => it.link.listeners.load());
  }

  // Nothing answers: after eight seconds the room is given up - and it stays given up when the font turns up
  // after all, because icons that appear late would only move the page once more.
  const silent = page(fontList([face]));
  await withGlobals(silent.globals, async () => {
    loadIconFont();
    await turn();
    assert.deepEqual(silent.classes, []);
    silent.timeIsUp();
    assert.deepEqual(silent.classes, ['icons-failed']);
    silent.link.listeners.load();
    await turn();
    assert.deepEqual(silent.classes, ['icons-failed']);
  });
  // The same when the stylesheet came in time and only the font file took too long.
  let arrive;
  const slow = page({ load: () => new Promise((resolve) => { arrive = resolve; }) });
  await withGlobals(slow.globals, async () => {
    loadIconFont();
    slow.link.listeners.load();
    await turn();
    assert.deepEqual(slow.classes, []);
    slow.timeIsUp();
    assert.deepEqual(slow.classes, ['icons-failed']);
    arrive([face]);
    await turn();
    assert.deepEqual(slow.classes, ['icons-failed']);
  });
  assert.deepEqual(nodeHas('document', 'setTimeout', 'clearTimeout'), untouched);
});

test('the theme switch: the other theme by hand, back to what the system uses, and remembered', async () => {
  const untouched = nodeHas('document', 'window', 'localStorage');
  // As much of a browser as the switch asks for: the root element, the two tags that colour the browser's own
  // bars, what the system prefers, and the storage of the site.
  const browser = (systemDark) => {
    const stored = new Map();
    const tags = ['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)'].map((media, index) => {
      const attributes = { name: 'theme-color', media, content: index ? '#191919' : '#ffffff' };
      return { attributes, getAttribute: (name) => attributes[name] ?? null, setAttribute: (name, value) => { attributes[name] = value; } };
    });
    const root = { dataset: {} };
    const system = { matches: systemDark, listeners: [], addEventListener(type, listener) { this.listeners.push([type, listener]); } };
    const button = { textContent: '', listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; } };
    return {
      root, system, button, stored,
      globals: {
        document: { documentElement: root, querySelectorAll: (selector) => (selector === 'meta[name="theme-color"]' ? tags : []) },
        window: { matchMedia: (query) => { assert.equal(query, '(prefers-color-scheme: dark)'); return system; } },
        localStorage: { setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) },
      },
      // button text, the theme fixed on the root element, the theme kept for the next page, the colours of the two tags
      now: () => [button.textContent, root.dataset.theme ?? null, stored.get('ctm-theme') ?? null, tags.map((tag) => tag.attributes.content).join(' ')],
    };
  };

  // The button is named after the theme it switches to. The system is light:
  const light = browser(false);
  await withGlobals(light.globals, () => {
    wireThemeSwitch(light.button);
    assert.deepEqual(light.now(), ['Dark mode', null, null, '#ffffff #191919']);
    light.button.listeners.click();
    assert.deepEqual(light.now(), ['Light mode', 'dark', 'dark', '#191919 #191919']);
    // Back to what the system uses anyway: nothing is fixed any longer, and nothing is kept.
    light.button.listeners.click();
    assert.deepEqual(light.now(), ['Dark mode', null, null, '#ffffff #191919']);
    assert.equal('theme' in light.root.dataset, false);
    assert.equal(light.stored.has('ctm-theme'), false);
    // The system changes while the page is open: the button follows, nothing is fixed.
    assert.deepEqual(light.system.listeners.map(([type]) => type), ['change']);
    light.system.matches = true;
    light.system.listeners[0][1]();
    assert.deepEqual(light.now(), ['Light mode', null, null, '#ffffff #191919']);
  });

  // The system is dark: the same the other way round.
  const dark = browser(true);
  await withGlobals(dark.globals, () => {
    wireThemeSwitch(dark.button);
    assert.deepEqual(dark.now(), ['Light mode', null, null, '#ffffff #191919']);
    dark.button.listeners.click();
    assert.deepEqual(dark.now(), ['Dark mode', 'light', 'light', '#ffffff #ffffff']);
    // A theme fixed by hand stays when the system changes.
    dark.system.matches = false;
    dark.system.listeners[0][1]();
    assert.deepEqual(dark.now(), ['Dark mode', 'light', 'light', '#ffffff #ffffff']);
    dark.system.matches = true;
    dark.button.listeners.click();
    assert.deepEqual(dark.now(), ['Light mode', null, null, '#ffffff #191919']);
  });

  // A page that comes up with a theme kept from before (js/ui/theme.js has put it on the root element by then).
  const kept = browser(false);
  kept.root.dataset.theme = 'dark';
  kept.stored.set('ctm-theme', 'dark');
  await withGlobals(kept.globals, () => {
    wireThemeSwitch(kept.button);
    assert.deepEqual(kept.now(), ['Light mode', 'dark', 'dark', '#191919 #191919']);
    kept.button.listeners.click();
    assert.deepEqual(kept.now(), ['Dark mode', null, null, '#ffffff #191919']);
  });

  // A browser that will not keep anything: the theme is applied all the same.
  const full = browser(false);
  full.globals.localStorage = { setItem: () => { throw new Error('the storage is full'); }, removeItem: () => { throw new Error('no storage'); } };
  await withGlobals(full.globals, () => {
    wireThemeSwitch(full.button);
    full.button.listeners.click();
    assert.deepEqual(full.now(), ['Light mode', 'dark', null, '#191919 #191919']);
    full.button.listeners.click();
    assert.deepEqual(full.now(), ['Dark mode', null, null, '#ffffff #191919']);
  });

  // An old browser that cannot tell when the system changes: the switch itself works.
  const old = browser(true);
  delete old.system.addEventListener;
  await withGlobals(old.globals, () => {
    wireThemeSwitch(old.button);
    old.button.listeners.click();
    assert.deepEqual(old.now(), ['Dark mode', 'light', 'light', '#ffffff #ffffff']);
  });
  assert.deepEqual(nodeHas('document', 'window', 'localStorage'), untouched);
});

test('leaving a field: it is settled after the press that left it, and without a press once the focus has moved', async () => {
  const untouched = nodeHas('document', 'setTimeout');
  // As much of a browser as onLeave asks for: a document and a field that keep their listeners, and timers that
  // wait until the test says that the browser has come to them.
  const page = () => {
    const listeners = [];         // [type, listener, in the capture phase] of the document
    const timers = [];
    const field = { listeners: {}, addEventListener(type, listener) { this.listeners[type] = listener; } };
    const it = {
      field,
      other: {},                  // a button or a link of the page
      settled: 0,
      listeners,
      globals: {
        document: { addEventListener: (type, listener, capture = false) => listeners.push([type, listener, capture]) },
        setTimeout: (callback, ms) => { assert.equal(ms, 0); timers.push(callback); },
      },
      // What the browser reports to the document, in this order, each about `target`.
      report(target, ...types) {
        for (const type of types) for (const [, listener] of listeners.filter((entry) => entry[0] === type)) listener({ type, target });
      },
      // The field loses the focus.
      blur: () => field.listeners.blur(),
      // The browser is done with what it was doing: the timers that were set have their turn.
      later() {
        for (const callback of timers.splice(0)) callback();
      },
    };
    return it;
  };
  // Wire the field of such a page, and let `body` say what happens to it.
  const leave = async (body) => {
    const it = page();
    await withGlobals(it.globals, () => {
      onLeave(it.field, () => { it.settled++; });
      body(it);
    });
    return it;
  };

  // A press of the mouse on a button: the focus leaves the field when the press begins, and the field is settled
  // with the click, not before it. What is drawn anew by then cannot take the click away from the button.
  const mouse = await leave((it) => {
    it.report(it.other, 'pointerdown', 'mousedown');
    it.blur();
    assert.equal(it.settled, 0);
    it.report(it.other, 'pointerup', 'mouseup');
    assert.equal(it.settled, 0);
    it.report(it.other, 'click');
    assert.equal(it.settled, 1);
    it.later();
    assert.equal(it.settled, 1);                       // once, however many ends the press had
  });
  // The click is heard on its way up, after the listeners of the page below the document and before a link is
  // followed. Where a press begins is heard on its way down: nothing can keep it from the document.
  const phases = new Map(mouse.listeners.map(([type, , capture]) => [type, capture]));
  assert.equal(phases.get('click'), false);
  assert.equal(phases.get('pointerdown'), true);
  assert.equal(phases.get('mousedown'), true);

  // A press that gives no click: let go elsewhere, cancelled, dragged, or one that opens the menu of the browser.
  for (const ends of [['pointerup', 'mouseup'], ['pointercancel'], ['pointercancel', 'dragend'], ['contextmenu']]) {
    await leave((it) => {
      it.report(it.other, 'pointerdown', 'mousedown');
      it.blur();
      it.report(it.other, ...ends);
      assert.equal(it.settled, 0, ends.join(' '));
      it.later();
      assert.equal(it.settled, 1, ends.join(' '));
    });
  }

  // A touch: its pointer events are over before its mouse events come, and the focus moves with those.
  await leave((it) => {
    it.report(it.other, 'pointerdown', 'pointerup');
    it.later();
    assert.equal(it.settled, 0);
    it.report(it.other, 'mousedown');
    it.blur();
    it.report(it.other, 'mouseup');
    assert.equal(it.settled, 0);
    it.report(it.other, 'click');
    assert.equal(it.settled, 1);
    it.later();
    assert.equal(it.settled, 1);
  });

  // Left with the keyboard, or for another window: settled once the focus has moved on, not while it moves.
  await leave((it) => {
    it.blur();
    assert.equal(it.settled, 0);
    it.later();
    assert.equal(it.settled, 1);
  });

  // A press on the field itself, and a press on something that leaves the focus where it is: nothing to settle.
  // Neither of them is taken for a press that is still under way when the keyboard leaves the field afterwards.
  for (const target of ['field', 'other']) {
    await leave((it) => {
      it.report(it[target], 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click');
      it.later();
      assert.equal(it.settled, 0, target);
      it.blur();
      assert.equal(it.settled, 0, target);
      it.later();
      assert.equal(it.settled, 1, target);
    });
  }

  // A press on the field that opens its calendar, which may keep the end of the press to itself. It is no press
  // on something else: when the keyboard leaves the field afterwards, the field is settled.
  await leave((it) => {
    it.report(it.field, 'pointerdown', 'mousedown');
    it.blur();
    assert.equal(it.settled, 0);
    it.later();
    assert.equal(it.settled, 1);
  });

  // A click that the keyboard gives to a button, with no press before it, settles nothing.
  await leave((it) => {
    it.report(it.other, 'click');
    it.later();
    assert.equal(it.settled, 0);
  });
  assert.deepEqual(nodeHas('document', 'setTimeout'), untouched);
});

test('starting a page: it is marked as started, and a start that fails is said on the page', async () => {
  // As much of a document as startPage touches: the root element with its data attributes and its classes.
  const page = () => {
    const classes = new Set(['no-js']);
    return { classes, document: { documentElement: { dataset: {}, classList: { remove: (name) => classes.delete(name) } } } };
  };

  // The page is marked before anything is loaded: js/ui/theme.js looks for that mark shortly after the page arrived.
  const fine = page();
  const steps = [];
  await withGlobals({ document: fine.document }, async () => {
    startPage(async () => { steps.push(`boot runs, the page is marked as ${fine.document.documentElement.dataset.app}`); }, (message) => steps.push(message));
    await turn();
  });
  assert.deepEqual(steps, ['boot runs, the page is marked as started']);
  assert.equal(fine.classes.has('no-js'), false);

  // A start that fails: the error goes to the console, and the page is told in one sentence.
  const failures = [
    [new Error('unexpected data format'), 'The page could not start (unexpected data format).'],
    [new TypeError("Cannot read properties of null (reading 'events')"), "The page could not start (Cannot read properties of null (reading 'events'))."],
    ['offline', 'The page could not start (offline).'],
    [new Error(''), 'The page could not start (Error).'],
  ];
  for (const [error, sentence] of failures) {
    const broken = page();
    const said = [];
    const logged = [];
    await withGlobals({ document: broken.document, console: { error: (...args) => logged.push(args) } }, async () => {
      startPage(() => Promise.reject(error), (message) => said.push(message));
      await turn();
    });
    assert.deepEqual(said, [sentence]);
    assert.deepEqual(logged, [[error]]);
    assert.equal(broken.document.documentElement.dataset.app, 'started');
    assert.equal(broken.classes.has('no-js'), false);
  }
});

test('an alert box is filled with a message, and with a way to try again', async () => {
  const untouched = nodeHas('document');
  // As much of a document as showAlert asks for: elements that keep what is put into them.
  const element = (tagName) => ({
    tagName,
    children: [],
    listeners: {},
    replaceChildren() { this.children.length = 0; },
    appendChild(child) { this.children.push(child); },
    addEventListener(type, listener) { this.listeners[type] = listener; },
  });
  const box = element('div');
  box.hidden = true;
  box.appendChild(element('p'));                       // what an earlier message left behind

  await withGlobals({ document: { createElement: element } }, () => {
    showAlert(box, 'Could not load the data (HTTP 503 for data/meta.json).');
    assert.equal(box.hidden, false);
    assert.deepEqual(box.children.map((child) => [child.tagName, child.textContent]),
      [['span', 'Could not load the data (HTTP 503 for data/meta.json).']]);

    // With something to try: a button after the message. The message is text, whatever it says.
    let tried = 0;
    showAlert(box, 'This view could not be drawn (<b> is not defined).', () => { tried++; });
    assert.equal(box.children.length, 2);
    const [text, button] = box.children;
    assert.deepEqual([text.tagName, text.textContent], ['span', 'This view could not be drawn (<b> is not defined).']);
    assert.deepEqual([button.tagName, button.type, button.className, button.textContent], ['button', 'button', 'btn', 'Try again']);
    assert.equal(tried, 0);
    button.listeners.click();
    assert.equal(tried, 1);

    // The next message takes the place of all of it.
    showAlert(box, 'Third message');
    assert.deepEqual(box.children.map((child) => [child.tagName, child.textContent]), [['span', 'Third message']]);
  });
  assert.deepEqual(nodeHas('document'), untouched);
});
