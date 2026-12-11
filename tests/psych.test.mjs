// Unit tests of the psych sheets (js/core/psych.js). Run with:  node --test tests/psych.test.mjs
//
// This file is plain ASCII on purpose: characters outside ASCII are built from their code points
// (see `ch` below), so no editor or tool can change them by accident.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  prepareIndex, prepareCompetition, sheetOf, defaultOrder, searchCompetitions, positionOf, isCompetitionId, referenceDay, summaryOf,
} from '../js/core/psych.js';

const ch = (...codePoints) => String.fromCodePoint(...codePoints);

// The number of a day as the files write it: days since 1970-01-01. Counted in UTC, so that the
// clock of the machine has no say in it - and the same goes for the year a day lies in.
const day = (year, month, dayOfMonth) => Date.UTC(year, month - 1, dayOfMonth) / 86400000;
const yearOfDay = (number) => new Date(number * 86400000).getUTCFullYear();

// A small seeded generator (mulberry32). Math.random would make up other cases on every run; with
// this one a failure can be repeated, and the message of a failed check says which case it was.
function seeded(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));      // lo and hi included
  const pick = (list) => list[int(0, list.length - 1)];
  return { next, int, pick };
}

// Texts in the order of their code points, the way the build script sorts them - spelled out the long way.
const byCodePoint = (a, b) => {
  const x = Array.from(a, (character) => character.codePointAt(0));
  const y = Array.from(b, (character) => character.codePointAt(0));
  for (let i = 0; i < x.length && i < y.length; i++) {
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return x.length - y.length;
};

const throwsWith = (run, pattern) => assert.throws(run, (error) => {
  assert.ok(error instanceof Error);
  assert.match(error.message, pattern);
  return true;
});

// ---------- a competition worked out by hand ----------
//
// Ten people from three countries, four events. What each of them had before the competition began:
//
//   333        single  rank   average  rank   finished
//     Dora       500    10       900    25        5
//     Sam        700    40       800    15        2       there are two people called Sam Same,
//     Sam        700    40       800    15        3       level in everything but their WCA ids
//     Abe        600    20       800    15        1
//     Ext        650    30         -     -        4       Ext and Wide have no average yet
//     Wide       650    30         -     -        6
//     adam         -     -         -     -        -       adam and Zoe have never competed before
//     Zoe          -     -         -     -        8
//     Ina        700    40         -     -        7
//   222        adam and Zoe again, with nothing
//   333bf      Abe 3000 (100th) with an average of 4000 (50th), Ina 2500 (80th) without one, Bly with nothing
//   333mbf     Dora and Abe: an event that has no averages
//
// The name of Ext begins with a character beyond U+FFFF and that of Wide with one just below that
// line. By code point Wide comes first; compared the way JavaScript's < does it, Ext would.
const EXT = `${ch(0x20BB7)} Ext`;
const WIDE = `${ch(0xFF21)} Wide`;

function newest() {
  return {
    schema: 2,
    id: 'Newest2024',
    name: 'Newest Open 2024',
    city: 'Recife',
    country: 'Brazil',
    countryName: 'Brazil',
    start: day(2024, 11, 30),
    end: day(2024, 12, 1),
    countries: ['Brazil', 'Poland', 'USA'],
    persons: [
      ['2004ALFA01', 'Dora Dee', 1],
      ['2006BETA01', 'Sam Same', 2],
      ['2006BETA02', 'Sam Same', 0],
      ['2008GAMA01', 'Abe Able', 1],
      ['2010DELT01', EXT, 1],
      ['2010DELT02', WIDE, 2],
      ['2012EPSI01', 'adam lower', 0],
      ['2012EPSI02', 'Zoe Upper', 1],
      ['2014ZETA01', 'Ina Inn', 2],
      ['2015ETAA01', 'Bly Blind', 1],
    ],
    events: [
      {
        id: '333',
        p: [0, 1, 2, 3, 4, 5, 6, 7, 8],
        s: [500, 700, 700, 600, 650, 650, 0, 0, 700],
        sr: [10, 40, 40, 20, 30, 30, 0, 0, 40],
        a: [900, 800, 800, 800, 0, 0, 0, 0, 0],
        ar: [25, 15, 15, 15, 0, 0, 0, 0, 0],
        f: [5, 2, 3, 1, 4, 6, 0, 8, 7],
      },
      { id: '222', p: [6, 7], s: [0, 0], sr: [0, 0], a: [0, 0], ar: [0, 0], f: [2, 1] },
      { id: '333bf', p: [3, 8, 9], s: [3000, 2500, 0], sr: [100, 80, 0], a: [4000, 0, 0], ar: [50, 0, 0], f: [0, 1, 2] },
      { id: '333mbf', p: [0, 3], s: [940360001, 910352300], sr: [9, 7], a: [0, 0], ar: [0, 0], f: [2, 1] },
    ],
  };
}

// A row in short: who, the single and its rank, the average and its rank, the place finished, the seed, shared or not.
const brief = (rows) => rows.map((row) => [row.person.id, row.single, row.singleRank, row.average, row.averageRank, row.finished,
  row.seed, row.shared]);

test('a competition file is decoded into its people and its events', () => {
  const raw = newest();
  const competition = prepareCompetition(raw);
  assert.equal(competition.id, 'Newest2024');
  assert.equal(competition.name, 'Newest Open 2024');
  assert.equal(competition.city, 'Recife');
  assert.equal(competition.country, 'Brazil');
  assert.equal(competition.countryName, 'Brazil');
  assert.equal(competition.start, 20057);
  assert.equal(competition.end, 20058);
  assert.deepEqual(competition.countries, ['Brazil', 'Poland', 'USA']);
  assert.deepEqual(competition.events, ['333', '222', '333bf', '333mbf']);
  assert.deepEqual(competition.persons, [
    { id: '2004ALFA01', name: 'Dora Dee', country: 'Poland' },
    { id: '2006BETA01', name: 'Sam Same', country: 'USA' },
    { id: '2006BETA02', name: 'Sam Same', country: 'Brazil' },
    { id: '2008GAMA01', name: 'Abe Able', country: 'Poland' },
    { id: '2010DELT01', name: EXT, country: 'Poland' },
    { id: '2010DELT02', name: WIDE, country: 'USA' },
    { id: '2012EPSI01', name: 'adam lower', country: 'Brazil' },
    { id: '2012EPSI02', name: 'Zoe Upper', country: 'Poland' },
    { id: '2014ZETA01', name: 'Ina Inn', country: 'USA' },
    { id: '2015ETAA01', name: 'Bly Blind', country: 'Poland' },
  ]);
  assert.ok(competition.sheets instanceof Map);
  assert.deepEqual(Array.from(competition.sheets.keys()), ['333', '222', '333bf', '333mbf']);

  // The file is left as it was, and nothing of it is kept: changing it later changes nothing.
  assert.deepEqual(raw, newest());
  const before = brief(sheetOf(competition, '333', 'average'));
  raw.countries[0] = 'Elsewhere';
  raw.persons[0][1] = 'Somebody Else';
  raw.persons.reverse();
  raw.events[0].s[3] = 1;
  raw.events[0].p.reverse();
  raw.events.pop();
  assert.deepEqual(competition.countries, ['Brazil', 'Poland', 'USA']);
  assert.equal(competition.persons[0].name, 'Dora Dee');
  assert.deepEqual(competition.events, ['333', '222', '333bf', '333mbf']);
  assert.deepEqual(brief(sheetOf(competition, '333', 'average')), before);

  // A file arrives as JSON text. Keys that this version does not know are left alone.
  const again = prepareCompetition(JSON.parse(JSON.stringify(newest())));
  assert.deepEqual(again.persons, competition.persons);
  assert.deepEqual(brief(sheetOf(again, '333', 'single')), brief(sheetOf(competition, '333', 'single')));
  const later = prepareCompetition({ ...newest(), venue: 'A hall', rounds: [1, 2, 3] });
  assert.deepEqual(brief(sheetOf(later, '333', 'average')), before);

  // The people cannot be changed: the rows of every sheet share them.
  assert.ok(Object.isFrozen(competition.persons));
  assert.ok(competition.persons.every((person) => Object.isFrozen(person)));
});

test('the sheet of an event, by average and by single', () => {
  const competition = prepareCompetition(newest());
  // By average: Abe has the best single of the three with 800. The two Sams are level in both
  // results and share the second seed; the one with the smaller WCA id stands first. Dora is
  // fourth, not third. Then the people without an average, by their single: Wide and Ext share a
  // seed as well, and Ina's 700 puts her behind them. Zoe and adam have no seed; Z sorts before a.
  assert.deepEqual(brief(sheetOf(competition, '333', 'average')), [
    ['2008GAMA01', 600, 20, 800, 15, 1, 1, false],
    ['2006BETA01', 700, 40, 800, 15, 2, 2, true],
    ['2006BETA02', 700, 40, 800, 15, 3, 2, true],
    ['2004ALFA01', 500, 10, 900, 25, 5, 4, false],
    ['2010DELT02', 650, 30, 0, 0, 6, 5, true],
    ['2010DELT01', 650, 30, 0, 0, 4, 5, true],
    ['2014ZETA01', 700, 40, 0, 0, 7, 7, false],
    ['2012EPSI02', 0, 0, 0, 0, 8, 0, false],
    ['2012EPSI01', 0, 0, 0, 0, 0, 0, false],
  ]);
  // By single: of the three people with 700 the Sams have an average and Ina has none, so she comes after them.
  assert.deepEqual(brief(sheetOf(competition, '333', 'single')), [
    ['2004ALFA01', 500, 10, 900, 25, 5, 1, false],
    ['2008GAMA01', 600, 20, 800, 15, 1, 2, false],
    ['2010DELT02', 650, 30, 0, 0, 6, 3, true],
    ['2010DELT01', 650, 30, 0, 0, 4, 3, true],
    ['2006BETA01', 700, 40, 800, 15, 2, 5, true],
    ['2006BETA02', 700, 40, 800, 15, 3, 5, true],
    ['2014ZETA01', 700, 40, 0, 0, 7, 7, false],
    ['2012EPSI02', 0, 0, 0, 0, 8, 0, false],
    ['2012EPSI01', 0, 0, 0, 0, 0, 0, false],
  ]);
  // A row carries the person as the competition lists them.
  const rows = sheetOf(competition, '333', 'average');
  assert.deepEqual(rows[0].person, { id: '2008GAMA01', name: 'Abe Able', country: 'Poland' });
  assert.equal(rows[0].person, competition.persons[3]);
  assert.equal(rows[4].person.name, WIDE);
  assert.deepEqual(Object.keys(rows[0]), ['person', 'single', 'singleRank', 'average', 'averageRank', 'finished', 'seed', 'shared']);
});

test('sheets of events without averages, and of people without results', () => {
  const competition = prepareCompetition(newest());
  // Nobody has anything: no seeds, and the names decide.
  const nothing = [['2012EPSI02', 0, 0, 0, 0, 1, 0, false], ['2012EPSI01', 0, 0, 0, 0, 2, 0, false]];
  assert.deepEqual(brief(sheetOf(competition, '222', 'average')), nothing);
  assert.deepEqual(brief(sheetOf(competition, '222', 'single')), nothing);
  // Ina has the better single, Abe is the only one with an average.
  assert.deepEqual(brief(sheetOf(competition, '333bf', 'single')), [
    ['2014ZETA01', 2500, 80, 0, 0, 1, 1, false],
    ['2008GAMA01', 3000, 100, 4000, 50, 0, 2, false],
    ['2015ETAA01', 0, 0, 0, 0, 2, 0, false],
  ]);
  assert.deepEqual(brief(sheetOf(competition, '333bf', 'average')), [
    ['2008GAMA01', 3000, 100, 4000, 50, 0, 1, false],
    ['2014ZETA01', 2500, 80, 0, 0, 1, 2, false],
    ['2015ETAA01', 0, 0, 0, 0, 2, 0, false],
  ]);
  // Without averages the two orders are one and the same.
  const multi = [['2008GAMA01', 910352300, 7, 0, 0, 1, 1, false], ['2004ALFA01', 940360001, 9, 0, 0, 2, 2, false]];
  assert.deepEqual(brief(sheetOf(competition, '333mbf', 'single')), multi);
  assert.deepEqual(brief(sheetOf(competition, '333mbf', 'average')), multi);
  // An event that was not held here has an empty sheet.
  for (const event of ['444', '333fm', '', 'sheets', '__proto__', 'constructor', undefined, null, 333]) {
    assert.deepEqual(sheetOf(competition, event, 'average'), [], String(event));
    assert.deepEqual(sheetOf(competition, event, 'single'), [], String(event));
  }
});

test('a sheet is a new list every time, and the competition stays as it was', () => {
  const competition = prepareCompetition(newest());
  const picture = () => JSON.stringify([competition.id, competition.name, competition.city, competition.country, competition.start,
    competition.end, competition.countries, competition.persons, competition.events,
    Array.from(competition.sheets, ([event, sheet]) => [event, sheet.n, ...['p', 's', 'sr', 'a', 'ar', 'f'].map((key) => Array.from(sheet[key]))])]);
  const before = picture();
  const first = sheetOf(competition, '333', 'average');
  const second = sheetOf(competition, '333', 'average');
  assert.notEqual(first, second);
  assert.deepEqual(first, second);
  assert.notEqual(first[0], second[0]);
  assert.equal(first[0].person, second[0].person);
  // Whatever happens to the rows of one sheet, the next one knows nothing about it.
  first[0].seed = 99;
  first[0].single = 1;
  first.reverse();
  first.pop();
  assert.deepEqual(brief(sheetOf(competition, '333', 'average')), brief(second));
  sheetOf(competition, '333', 'single');
  sheetOf(competition, '333bf', 'single');
  sheetOf(competition, 'no such event', 'average');
  assert.equal(picture(), before);
  const empty = sheetOf(competition, 'no such event', 'average');
  empty.push('something');
  assert.deepEqual(sheetOf(competition, 'no such event', 'average'), []);
});

// A competition with one event, from one line per person: [WCA id, name, single, average]. The
// ranks are the places the results would have if these people were the whole world.
function oneEvent(people) {
  const sorted = people.slice().sort((x, y) => byCodePoint(x[0], y[0]));
  const rank = (value, column) => (value === 0 ? 0 : 1 + sorted.filter((one) => one[column] > 0 && one[column] < value).length);
  return {
    schema: 2,
    id: 'One2020',
    name: 'One Event 2020',
    city: 'Onetown',
    country: 'X',
    countryName: 'Xland',
    start: 18300,
    end: 18300,
    countries: ['X'],
    persons: sorted.map(([id, name]) => [id, name, 0]),
    events: [{
      id: '333',
      p: sorted.map((one, i) => i),
      s: sorted.map((one) => one[2]),
      sr: sorted.map((one) => rank(one[2], 2)),
      a: sorted.map((one) => one[3]),
      ar: sorted.map((one) => rank(one[3], 3)),
      f: sorted.map(() => 0),
    }],
  };
}
// The seeds of such a sheet in short: "A 2=" is person A on seed 2, shared with somebody.
const seeds = (people, by) => sheetOf(prepareCompetition(oneEvent(people)), '333', by)
  .map((row) => `${row.person.id} ${row.seed}${row.shared ? '=' : ''}`);

test('seeds: who stands where, and who shares a seed', () => {
  // The same average: the single decides, and nobody shares anything.
  let people = [['A', 'a', 600, 800], ['B', 'b', 700, 800], ['C', 'c', 500, 900]];
  assert.deepEqual(seeds(people, 'average'), ['A 1', 'B 2', 'C 3']);
  assert.deepEqual(seeds(people, 'single'), ['C 1', 'A 2', 'B 3']);
  // Each of two people is better in one of the results.
  people = [['A', 'a', 500, 900], ['B', 'b', 600, 800]];
  assert.deepEqual(seeds(people, 'average'), ['B 1', 'A 2']);
  assert.deepEqual(seeds(people, 'single'), ['A 1', 'B 2']);
  // Three people level in both results share the first seed, and the next seed is the fourth.
  people = [['A', 'a', 700, 800], ['B', 'b', 700, 800], ['C', 'c', 700, 800], ['D', 'd', 700, 900]];
  assert.deepEqual(seeds(people, 'average'), ['A 1=', 'B 1=', 'C 1=', 'D 4']);
  assert.deepEqual(seeds(people, 'single'), ['A 1=', 'B 1=', 'C 1=', 'D 4']);
  // 1, 2, 2, 2, 5.
  people = [['A', 'a', 500, 600], ['B', 'b', 700, 800], ['C', 'c', 700, 800], ['D', 'd', 700, 800], ['E', 'e', 900, 1000]];
  assert.deepEqual(seeds(people, 'average'), ['A 1', 'B 2=', 'C 2=', 'D 2=', 'E 5']);
  assert.deepEqual(seeds(people, 'single'), ['A 1', 'B 2=', 'C 2=', 'D 2=', 'E 5']);
  // A shared seed at the very end, and two pairs behind each other.
  people = [['A', 'a', 500, 600], ['B', 'b', 700, 800], ['C', 'c', 700, 800]];
  assert.deepEqual(seeds(people, 'average'), ['A 1', 'B 2=', 'C 2=']);
  people = [['A', 'a', 500, 600], ['B', 'b', 500, 600], ['C', 'c', 700, 800], ['D', 'd', 700, 800]];
  assert.deepEqual(seeds(people, 'single'), ['A 1=', 'B 1=', 'C 3=', 'D 3=']);
  // Nobody has an average: the singles decide in either order, and whoever has nothing comes last without a seed.
  people = [['A', 'a', 700, 0], ['B', 'b', 600, 0], ['C', 'c', 700, 0], ['D', 'd', 0, 0]];
  assert.deepEqual(seeds(people, 'average'), ['B 1', 'A 2=', 'C 2=', 'D 0']);
  assert.deepEqual(seeds(people, 'single'), ['B 1', 'A 2=', 'C 2=', 'D 0']);
  // With the same first result, somebody without the other one comes after those who have one.
  people = [['A', 'a', 700, 0], ['B', 'b', 700, 900], ['C', 'c', 700, 800]];
  assert.deepEqual(seeds(people, 'single'), ['C 1', 'B 2', 'A 3']);
  assert.deepEqual(seeds(people, 'average'), ['C 1', 'B 2', 'A 3']);
  people = [['A', 'a', 0, 800], ['B', 'b', 600, 800]];
  assert.deepEqual(seeds(people, 'average'), ['B 1', 'A 2']);
  assert.deepEqual(seeds(people, 'single'), ['B 1', 'A 2']);
  // First everybody who has the result the sheet is ordered by, however good the other result of the rest is.
  people = [['A', 'a', 100, 0], ['B', 'b', 900, 950], ['C', 'c', 0, 990]];
  assert.deepEqual(seeds(people, 'average'), ['B 1', 'C 2', 'A 3']);
  assert.deepEqual(seeds(people, 'single'), ['A 1', 'B 2', 'C 3']);
  // The same number as a single and as an average is not the same pair of results.
  people = [['A', 'a', 700, 0], ['B', 'b', 0, 700]];
  assert.deepEqual(seeds(people, 'average'), ['B 1', 'A 2']);
  assert.deepEqual(seeds(people, 'single'), ['A 1', 'B 2']);
  // Nobody has any result: by name, then by WCA id; no seeds, and nothing is shared.
  people = [['A', 'b name', 0, 0], ['C', 'a name', 0, 0], ['B', 'a name', 0, 0]];
  assert.deepEqual(seeds(people, 'average'), ['B 0', 'C 0', 'A 0']);
  assert.deepEqual(seeds(people, 'single'), ['B 0', 'C 0', 'A 0']);
  // More newcomers than the best rank on the sheet: a rank says nothing about people without a result.
  people = [['A', 'a', 0, 0], ['B', 'b', 0, 0], ['C', 'c', 0, 0], ['D', 'd', 500, 600]];
  assert.deepEqual(seeds(people, 'average'), ['D 1', 'A 0', 'B 0', 'C 0']);
  assert.deepEqual(seeds(people, 'single'), ['D 1', 'A 0', 'B 0', 'C 0']);
  // One person alone.
  assert.deepEqual(seeds([['A', 'a', 0, 0]], 'average'), ['A 0']);
  assert.deepEqual(seeds([['A', 'a', 500, 0]], 'average'), ['A 1']);
  assert.deepEqual(seeds([['A', 'a', 500, 600]], 'single'), ['A 1']);
  // People who are level stand in the order of their names, by code point: capitals before small letters, accents after both.
  people = [['A', 'b', 500, 600], ['B', 'B', 500, 600], ['C', ch(0xE9), 500, 600], ['D', 'a', 500, 600], ['E', 'ab', 500, 600]];
  assert.deepEqual(seeds(people, 'average'), ['B 1=', 'D 1=', 'E 1=', 'A 1=', 'C 1=']);
  // The largest results there can be.
  people = [['A', 'a', 2147483647, 2147483647], ['B', 'b', 2147483646, 2147483647], ['C', 'c', 2147483647, 0]];
  assert.deepEqual(seeds(people, 'average'), ['B 1', 'A 2', 'C 3']);
  assert.deepEqual(seeds(people, 'single'), ['B 1', 'A 2', 'C 3']);
  assert.equal(sheetOf(prepareCompetition(oneEvent(people)), '333', 'single')[1].average, 2147483647);
  // Even the largest result is a result: whoever has it stands in front of somebody who has none.
  people = [['A', 'z', 5, 2147483647], ['B', 'a', 5, 0]];
  assert.deepEqual(seeds(people, 'average'), ['A 1', 'B 2']);
  people = [['A', 'z', 2147483647, 7], ['B', 'a', 0, 7]];
  assert.deepEqual(seeds(people, 'single'), ['A 1', 'B 2']);
  people = [['A', 'z', 2147483647, 0], ['B', 'a', 0, 0]];
  assert.deepEqual(seeds(people, 'average'), ['A 1', 'B 0']);
  assert.deepEqual(seeds(people, 'single'), ['A 1', 'B 0']);
});

test('a sheet for more people than two bytes can count', () => {
  // No competition has had 2,000 people yet, and nothing in here leans on that. These 66,000 stand on
  // the sheet in the opposite order of their ids: the last one of the file has the best single.
  const count = 66000;
  const persons = [];
  const positions = [];
  for (let i = 0; i < count; i++) {
    persons.push([`2030MANY${String(i).padStart(5, '0')}`, `Person ${i}`, 0]);
    positions.push(i);
  }
  const results = positions.map((i) => count - i);          // also the rank of each: nobody else has it
  const nothing = positions.map(() => 0);
  const competition = prepareCompetition({
    schema: 2,
    id: 'Many2030',
    name: 'Many People 2030',
    city: 'Everywhere',
    country: 'X',
    countryName: 'Xland',
    start: 22000,
    end: 22000,
    countries: ['X'],
    persons,
    events: [{ id: '333', p: positions, s: results, sr: results, a: nothing, ar: nothing, f: positions }],
  });
  assert.equal(competition.persons.length, count);
  for (const by of ['single', 'average']) {
    const rows = sheetOf(competition, '333', by);
    assert.equal(rows.length, count);
    for (let k = 0; k < count; k++) {
      const row = rows[k];
      const i = count - 1 - k;
      const right = row.person === competition.persons[i] && row.single === k + 1 && row.singleRank === k + 1 && row.average === 0
        && row.averageRank === 0 && row.finished === i && row.seed === k + 1 && row.shared === false;
      if (!right) assert.fail(`row ${k} of the sheet by ${by}: ${JSON.stringify(row)}`);
    }
    assert.equal(rows[0].person.id, '2030MANY65999');
    assert.equal(rows[count - 1].person.id, '2030MANY00000');
    assert.deepEqual(summaryOf(rows), { people: count, countries: 1, withoutResult: 0 });
  }
});

test('the numbers for the line above a sheet', () => {
  const competition = prepareCompetition(newest());
  assert.deepEqual(summaryOf(sheetOf(competition, '333', 'average')), { people: 9, countries: 3, withoutResult: 2 });
  assert.deepEqual(summaryOf(sheetOf(competition, '333', 'single')), { people: 9, countries: 3, withoutResult: 2 });
  assert.deepEqual(summaryOf(sheetOf(competition, '222', 'average')), { people: 2, countries: 2, withoutResult: 2 });
  assert.deepEqual(summaryOf(sheetOf(competition, '333bf', 'single')), { people: 3, countries: 2, withoutResult: 1 });
  assert.deepEqual(summaryOf(sheetOf(competition, '333mbf', 'single')), { people: 2, countries: 1, withoutResult: 0 });
  assert.deepEqual(summaryOf(sheetOf(competition, '444', 'average')), { people: 0, countries: 0, withoutResult: 0 });
  assert.deepEqual(summaryOf([]), { people: 0, countries: 0, withoutResult: 0 });
  // Somebody with a single only has a result.
  const rows = sheetOf(prepareCompetition(oneEvent([['A', 'a', 700, 0], ['B', 'b', 0, 700], ['C', 'c', 0, 0]])), '333', 'average');
  assert.deepEqual(summaryOf(rows), { people: 3, countries: 1, withoutResult: 1 });
});

test('the order a sheet starts in', () => {
  for (const event of ['333bf', '444bf', '555bf', '333mbf', '333mbo']) assert.equal(defaultOrder(event), 'single', event);
  for (const event of ['333', '222', '444', '555', '666', '777', '333fm', '333oh', 'clock', 'minx', 'pyram', 'skewb', 'sq1',
    '333ft', 'magic', 'mmagic']) assert.equal(defaultOrder(event), 'average', event);
  for (const event of ['', '333BF', ' 333bf', 'bf', 'single', undefined, null, 333]) assert.equal(defaultOrder(event), 'average', String(event));
});

test('the day the sheets of a competition look back from', () => {
  const competition = prepareCompetition(newest());
  assert.equal(referenceDay(competition), day(2024, 11, 29));
  assert.equal(referenceDay(prepareCompetition(oneEvent([['A', 'a', 0, 0]]))), 18299);
  assert.equal(referenceDay(prepareIndex(tinyIndex()).competitions[3]), day(2015, 7, 16));
  // The earliest first day a file may have is one whose day before can still be printed.
  const early = prepareCompetition({ ...oneEvent([['A', 'a', 0, 0]]), start: -99999999, end: -99999999 });
  assert.equal(referenceDay(early), -100000000);
  assert.ok(!Number.isNaN(new Date(referenceDay(early) * 86400000).getTime()));
});

test('a sheet wants a prepared competition and one of the two orders', () => {
  const competition = prepareCompetition(newest());
  for (const by of ['best', 'Average', 'AVERAGE', 'averages', ' single', '', undefined, null, 0, 1, true, ['single'], { by: 'single' }]) {
    throwsWith(() => sheetOf(competition, '333', by), /^Unexpected order .* \(expected "average" or "single"\)$/);
  }
  throwsWith(() => sheetOf(competition, '333', 'best'), /^Unexpected order "best" \(expected "average" or "single"\)$/);
  throwsWith(() => sheetOf(competition, '333'), /^Unexpected order undefined /);
  throwsWith(() => sheetOf(competition, '333', ['single']), /^Unexpected order a list /);
  // The order is looked at first, also for an event that was not held.
  throwsWith(() => sheetOf(competition, '444', 'best'), /^Unexpected order "best"/);
  for (const nothing of [null, undefined, 'Newest2024', 7, {}, [], newest(), { sheets: {}, persons: [] }, { sheets: new Map() },
    { persons: [] }]) {
    throwsWith(() => sheetOf(nothing, '333', 'average'), /^This is not a competition that prepareCompetition returned$/);
  }
});

// ---------- an index worked out by hand ----------
//
// Fourteen competitions in six countries. The last one is the competition above.
//
//    #  id              name                               city                    country         first day    last day
//    0  First1982       Open Day 1982                      Recife                  Brazil          1982-06-05
//    1  LodzOpen2003    Lodz Open 2003                     Lodz                    Poland          2003-08-23   2003-08-24
//    2  WC2015Warmup    Warm-Up Day                        Sao Paulo, Sao Paulo    Brazil          2015-07-16
//    3  WC2015          World Championship 2015            Sao Paulo, Sao Paulo    Brazil          2015-07-17   2015-07-19
//    4  Echo2016        WC2015 Revisited                   Abidjan                 Cote d_Ivoire   2016-02-29
//    5  Rubiks2017      Rubik's Cube Day: Tri-City Open    O'Fallon                USA             2017-05-06   2017-05-07
//    6  Fan2018         After WC2015 Party                 Recife                  Brazil          2018-03-10
//    7  Retro2018       PostWC2015 Reopening               Lodz                    Poland          2018-03-10   2018-03-11
//    8  BigLodz2019     Big Lodz Open                      Lodz                    Poland          2019-12-31   2020-01-01
//    9  USAFinals2019   USA Finals                         Airway Heights          USA             2019-12-31   2020-01-01
//   10  Letters2021     (one word for every special letter)   Multiple cities      XE              2021-01-01
//   11  Nagoya2022      Nagoya Open                        Nagoya                  Japan           2022-04-02   2022-04-03
//   12  Sun2023         Dial Open                          Airway Heights          USA             2023-06-10   2023-06-11
//   13  Newest2024      Newest Open 2024                   Recife                  Brazil          2024-11-30   2024-12-01
//
// Lodz and Sao Paulo are written with their accents wherever the table has them (except the city of
// competition 7), "Nagoya" in the name of competition 11 in Japanese letters.
const LODZ = `${ch(0x141, 0xF3)}d${ch(0x17A)}`;                // L with a stroke, o with an acute accent, d, z with an acute accent
const SAO_PAULO = `S${ch(0xE3)}o Paulo, S${ch(0xE3)}o Paulo`;
const COTE = `C${ch(0xF4)}te d${ch(0x2019)}Ivoire`;              // with a circumflex and a typographic apostrophe
const NAGOYA = ch(0x306A, 0x3054, 0x3084);                       // na, go, ya - and "go" is "ko" with a mark once it is decomposed
const ISTANBUL = `${ch(0x130)}stanbul`;                          // with the dotted capital I of Turkish
// Sharp s, ae, o with a stroke, oe, d with a stroke, eth, thorn, h with a stroke, dotless i, schwa, the raised o and a.
const LETTERS = [`Stra${ch(0xDF)}e`, `${ch(0xC6)}r${ch(0xF8)}`, `C${ch(0x153)}ur`, `${ch(0x110)}akovo`, `Fj${ch(0xF6)}r${ch(0xF0)}ur`,
  `${ch(0xDE)}ing`, `${ch(0x126)}amrun`, `Diyarbak${ch(0x131)}r`, `G${ch(0x259)}nc${ch(0x259)}`, `1${ch(0xBA)}`, `2${ch(0xAA)}`, ISTANBUL];
const AS_TYPED = ['strasse', 'aero', 'coeur', 'dakovo', 'fjordur', 'thing', 'hamrun', 'diyarbakir', 'gence', '1o', '2a', 'istanbul'];

function tinyIndex() {
  return {
    schema: 2,
    events: ['333', '222', '333bf', '333fm', '333mbf'],
    countries: ['Brazil', 'Cote d_Ivoire', 'Japan', 'Poland', 'USA', 'XE'],
    countryNames: ['Brazil', COTE, 'Japan', 'Poland', 'United States', 'Multiple Countries (Europe)'],
    ids: ['First1982', 'LodzOpen2003', 'WC2015Warmup', 'WC2015', 'Echo2016', 'Rubiks2017', 'Fan2018', 'Retro2018', 'BigLodz2019',
      'USAFinals2019', 'Letters2021', 'Nagoya2022', 'Sun2023', 'Newest2024'],
    names: ['Open Day 1982', `${LODZ} Open 2003`, 'Warm-Up Day', 'World Championship 2015', 'WC2015 Revisited',
      "Rubik's Cube Day: Tri-City Open", 'After WC2015 Party', 'PostWC2015 Reopening', `Big ${LODZ} Open`, 'USA Finals',
      LETTERS.join(' '), `${NAGOYA} Open`, 'Dial Open', 'Newest Open 2024'],
    cities: ['Recife', LODZ, SAO_PAULO, SAO_PAULO, 'Abidjan', "O'Fallon", 'Recife', 'Lodz', LODZ, 'Airway Heights', 'Multiple cities',
      'Nagoya', 'Airway Heights', 'Recife'],
    country: [0, 3, 0, 0, 1, 4, 0, 3, 3, 4, 5, 2, 4, 0],
    start: [day(1982, 6, 5), day(2003, 8, 23), day(2015, 7, 16), day(2015, 7, 17), day(2016, 2, 29), day(2017, 5, 6), day(2018, 3, 10),
      day(2018, 3, 10), day(2019, 12, 31), day(2019, 12, 31), day(2021, 1, 1), day(2022, 4, 2), day(2023, 6, 10), day(2024, 11, 30)],
    end: [day(1982, 6, 5), day(2003, 8, 24), day(2015, 7, 16), day(2015, 7, 19), day(2016, 2, 29), day(2017, 5, 7), day(2018, 3, 10),
      day(2018, 3, 11), day(2020, 1, 1), day(2020, 1, 1), day(2021, 1, 1), day(2022, 4, 3), day(2023, 6, 11), day(2024, 12, 1)],
    //   333 = 1, 222 = 2, 333bf = 4, 333fm = 8, 333mbf = 16
    ev: [1, 3, 1, 31, 5, 11, 1, 2, 1, 16, 8, 3, 1, 23],
    people: [19, 83, 40, 968, 12, 150, 31, 25, 60, 222, 7, 48, 2, 10],
  };
}

test('an index is decoded into its competitions', () => {
  const raw = tinyIndex();
  const index = prepareIndex(raw);
  assert.equal(index.count, 14);
  assert.deepEqual(index.events, ['333', '222', '333bf', '333fm', '333mbf']);
  assert.deepEqual(index.countries, ['Brazil', 'Cote d_Ivoire', 'Japan', 'Poland', 'USA', 'XE']);
  assert.deepEqual(index.countryNames, ['Brazil', COTE, 'Japan', 'Poland', 'United States', 'Multiple Countries (Europe)']);
  assert.equal(index.competitions.length, 14);
  assert.deepEqual(index.competitions[3], {
    id: 'WC2015',
    name: 'World Championship 2015',
    city: SAO_PAULO,
    country: 'Brazil',
    countryName: 'Brazil',
    start: 16633,
    end: 16635,
    people: 968,
    events: ['333', '222', '333bf', '333fm', '333mbf'],
  });
  assert.deepEqual(index.competitions[0], {
    id: 'First1982', name: 'Open Day 1982', city: 'Recife', country: 'Brazil', countryName: 'Brazil', start: 4538, end: 4538, people: 19,
    events: ['333'],
  });
  assert.deepEqual(index.competitions[8], {
    id: 'BigLodz2019', name: `Big ${LODZ} Open`, city: LODZ, country: 'Poland', countryName: 'Poland', start: 18261, end: 18262, people: 60,
    events: ['333'],
  });
  assert.deepEqual(index.competitions.map((one) => one.id), raw.ids);
  assert.deepEqual(index.competitions.map((one) => one.name), raw.names);
  assert.deepEqual(index.competitions.map((one) => one.city), raw.cities);
  assert.deepEqual(index.competitions.map((one) => one.start), raw.start);
  assert.deepEqual(index.competitions.map((one) => one.end), raw.end);
  assert.deepEqual(index.competitions.map((one) => one.people), raw.people);
  assert.deepEqual(index.competitions.map((one) => one.country),
    ['Brazil', 'Poland', 'Brazil', 'Brazil', 'Cote d_Ivoire', 'USA', 'Brazil', 'Poland', 'Poland', 'USA', 'XE', 'Japan', 'USA', 'Brazil']);
  // A country has an id and a name, and they are not always alike.
  assert.deepEqual([4, 5, 10].map((position) => index.competitions[position].countryName), [COTE, 'United States', 'Multiple Countries (Europe)']);
  // The events of a competition, in the order of the site.
  assert.deepEqual(index.competitions.map((one) => one.events.join(' ')), ['333', '333 222', '333', '333 222 333bf 333fm 333mbf',
    '333 333bf', '333 222 333fm', '333', '222', '333', '333mbf', '333fm', '333 222', '333', '333 222 333bf 333mbf']);

  // The file is left as it was, and nothing of it is kept: changing it later changes nothing.
  assert.deepEqual(raw, tinyIndex());
  raw.ids[3] = 'Changed';
  raw.names.reverse();
  raw.events.push('444');
  raw.countries[0] = 'Elsewhere';
  raw.countryNames[0] = 'Elsewhere';
  assert.equal(index.competitions[3].id, 'WC2015');
  assert.equal(index.competitions[0].name, 'Open Day 1982');
  assert.deepEqual(index.events, ['333', '222', '333bf', '333fm', '333mbf']);
  assert.equal(index.countries[0], 'Brazil');
  assert.equal(index.countryNames[0], 'Brazil');
  assert.deepEqual(searchCompetitions(index, 'wc2015', 1), [3]);

  // A file arrives as JSON text. Keys that this version does not know are left alone.
  assert.deepEqual(prepareIndex(JSON.parse(JSON.stringify(tinyIndex()))).competitions, index.competitions);
  assert.deepEqual(prepareIndex({ ...tinyIndex(), venues: ['a', 'b'], built: '2026-12-06' }).competitions, index.competitions);

  // Positions point into the list of competitions, so the list stays as it is.
  assert.ok(Object.isFrozen(index.competitions));
  assert.throws(() => index.competitions.push({ id: 'Another' }), TypeError);
});

test('the index and the file of a competition tell the same story', () => {
  const index = prepareIndex(tinyIndex());
  const competition = prepareCompetition(newest());
  const position = positionOf(index, competition.id);
  assert.equal(position, 13);
  const listed = index.competitions[position];
  for (const key of ['id', 'name', 'city', 'country', 'countryName', 'start', 'end']) assert.equal(listed[key], competition[key], key);
  assert.equal(listed.people, competition.persons.length);
  assert.deepEqual(listed.events, competition.events);
  assert.equal(referenceDay(listed), referenceDay(competition));
});

test('where a competition stands in the index', () => {
  const index = prepareIndex(tinyIndex());
  tinyIndex().ids.forEach((id, position) => assert.equal(positionOf(index, id), position, id));
  // An id is spelled one way only.
  for (const id of ['wc2015', 'Wc2015', 'WC2015 ', ' WC2015', 'WC2015\n', 'WC201', 'WC20155', 'World Championship 2015', '', '3', 'length',
    '__proto__', 'constructor', 'toString']) assert.equal(positionOf(index, id), -1, id);
  for (const nothing of [undefined, null, 3, 3.5, true, ['WC2015'], { id: 'WC2015' }, { toLowerCase: () => 'wc2015' }]) {
    assert.equal(positionOf(index, nothing), -1);
  }
  for (const nothing of [null, undefined, 'index', 7, {}, [], tinyIndex(), { positions: new Map(), texts: [] },
    { positions: {}, texts: [], competitions: [] }, { positions: new Map(), competitions: [] }]) {
    throwsWith(() => positionOf(nothing, 'WC2015'), /^This is not an index that prepareIndex returned$/);
    throwsWith(() => searchCompetitions(nothing, 'wc2015', 5), /^This is not an index that prepareIndex returned$/);
  }
});

test('what can be the id of a competition', () => {
  for (const id of ['WC2015', 'wc2015', 'a', 'Z', '0', '2015', 'LodzOpen2003', 'A'.repeat(300), 'CONx', 'xCON', 'Cone2019', 'COM0', 'COM10',
    'COM', 'LPT0', 'LPT', 'LPT10', 'NULL', 'AUX1', 'PRN2', 'constructor', 'toString']) assert.equal(isCompetitionId(id), true, id);
  for (const id of ['', ' ', 'a b', ' WC2015', 'WC2015 ', 'WC2015\n', '\nWC2015', 'WC\n2015', 'WC2015\r', 'a-b', 'a_b', 'a.b', 'a.json', '.',
    '..', '../WC2015', 'a/b', 'a\\b', 'a:b', 'a?b', 'a#b', 'a%20b', 'WC2015\0', `Wc${ch(0xE9)}2015`, ch(0xFF37, 0xFF23), `WC2015${ch(0x301)}`,
    ch(0x661, 0x662), ch(0x1F600), '__proto__']) assert.equal(isCompetitionId(id), false, JSON.stringify(id));
  // Names that Windows keeps for devices, however they are spelled.
  const devices = ['CON', 'PRN', 'AUX', 'NUL'];
  for (let n = 1; n <= 9; n++) devices.push(`COM${n}`, `LPT${n}`);
  for (const device of devices) {
    assert.equal(isCompetitionId(device), false, device);
    assert.equal(isCompetitionId(device.toLowerCase()), false, device);
    assert.equal(isCompetitionId(device[0] + device.slice(1).toLowerCase()), false, device);
  }
  for (const nothing of [undefined, null, 2015, 0, true, ['WC2015'], { id: 'WC2015' }, { toString: () => 'WC2015' }, () => 'WC2015']) {
    assert.equal(isCompetitionId(nothing), false);
  }
});

// ---------- looking for a competition ----------

const everything = [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];

test('a search finds competitions by id, name, city, country and year', () => {
  const index = prepareIndex(tinyIndex());
  const find = (query, limit) => searchCompetitions(index, query, limit);
  // The whole id first, then what begins with the word (an id or a name), then a word inside a name, then the inside of a word.
  assert.deepEqual(find('wc2015'), [3, 4, 2, 6, 7]);
  assert.deepEqual(find('WC2015'), [3, 4, 2, 6, 7]);
  assert.deepEqual(find('  Wc2015 '), [3, 4, 2, 6, 7]);
  // A name that begins with the word, then every other word that does, the newest first - and "Reopening" last.
  assert.deepEqual(find('open'), [0, 13, 12, 11, 8, 5, 1, 7]);
  assert.deepEqual(find('lodz'), [1, 8, 7]);
  assert.deepEqual(find('big lodz'), [8]);
  assert.deepEqual(find('championship'), [3]);
  assert.deepEqual(find('newest'), [13]);
  assert.deepEqual(find('day'), [5, 2, 0]);
  // Cities.
  assert.deepEqual(find('recife'), [13, 6, 0]);
  assert.deepEqual(find('sao paulo'), [3, 2]);
  assert.deepEqual(find('airway'), [12, 9]);
  assert.deepEqual(find('heights'), [12, 9]);
  assert.deepEqual(find('nagoya'), [11]);
  // Countries, by their WCA ids. "USA" is also how a name begins.
  assert.deepEqual(find('brazil'), [13, 6, 3, 2, 0]);
  assert.deepEqual(find('poland'), [8, 7, 1]);
  assert.deepEqual(find('usa'), [9, 12, 5]);
  assert.deepEqual(find('japan'), [11]);
  assert.deepEqual(find('xe'), [10]);
  assert.deepEqual(find('cote divoire'), [4]);
  assert.deepEqual(find('ivoire'), [4]);
  // And by their names, where a name says something else than the id.
  assert.deepEqual(find('united states'), [12, 9, 5]);
  assert.deepEqual(find('United States'), [12, 9, 5]);
  assert.deepEqual(find('united'), [12, 9, 5]);
  assert.deepEqual(find('states'), [12, 9, 5]);
  assert.deepEqual(find('state'), [12, 9, 5]);
  assert.deepEqual(find('tates'), [12, 9, 5]);
  assert.deepEqual(find('united states 2019'), [9]);
  assert.deepEqual(find('usa 2019'), [9]);
  assert.deepEqual(find('usa united states'), [9, 12, 5]);
  assert.deepEqual(find('multiple countries'), [10]);
  assert.deepEqual(find('Multiple Countries (Europe)'), [10]);
  assert.deepEqual(find('europe xe'), [10]);
  assert.deepEqual(find('countries'), [10]);
  assert.deepEqual(find('country'), []);
  assert.deepEqual(find('united kingdom'), []);
  // Years: of the first day and of the last one. Two competitions began in 2019 and ended in 2020.
  assert.deepEqual(find('1982'), [0]);
  assert.deepEqual(find('2003'), [1]);
  assert.deepEqual(find('2019'), [9, 8]);
  assert.deepEqual(find('2020'), [9, 8]);
  assert.deepEqual(find('2019 2020'), [9, 8]);
  assert.deepEqual(find('2021'), [10]);
  assert.deepEqual(find('2015'), [3, 2, 7, 6, 4]);          // the year of two; inside a word of the names of three more
  assert.deepEqual(find('201'), [9, 8, 7, 6, 5, 4, 3, 2]);
  assert.deepEqual(find('20'), [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(find('19'), [0, 9, 8]);                  // 1982 begins with it, 2019 ends with it
  // Every word has to be found somewhere.
  assert.deepEqual(find('lodz open'), [1, 8, 7]);
  assert.deepEqual(find('open lodz'), [1, 8, 7]);
  assert.deepEqual(find('lodz 2019'), [8]);
  assert.deepEqual(find('open 2024'), [13]);
  assert.deepEqual(find('open brazil'), [0, 13]);
  assert.deepEqual(find('open usa'), [12, 5]);
  assert.deepEqual(find('recife 2018'), [6]);
  assert.deepEqual(find('poland 2018 retro'), [7]);
  assert.deepEqual(find('lodz recife'), []);
  assert.deepEqual(find('open 1999'), []);
  assert.deepEqual(find('zzz'), []);
  assert.deepEqual(find('wc2015 zzz'), []);
  // A word is looked for in the id, in the name, in the city, in the id and the name of the country and in
  // the years, each on its own: nothing is found where one of them ends and the next one begins.
  for (const query of ['openair', 'opena', 'sun2023dial', '2023dial', 'heightsusa', 'usa2023', 'a2023', 'recifebrazil', 'day1982recife',
    'usaunited', 'heightsunited', 'states2023', 'states20', 'xemultiple', 'europe2021']) {
    assert.deepEqual(find(query), [], query);
  }
});

test('capitals, accents and special letters make no difference to a search', () => {
  const index = prepareIndex(tinyIndex());
  const find = (query) => searchCompetitions(index, query);
  for (const query of ['lodz', 'LODZ', 'Lodz', 'lOdZ', LODZ, LODZ.toUpperCase(), LODZ.toLowerCase(), `l${ch(0xF3)}dz`, `${ch(0x142)}odz`,
    `lod${ch(0x17A)}`, `lo${ch(0x301)}dz${ch(0x301)}`, `l${ch(0xF6)}dz`]) assert.deepEqual(find(query), [1, 8, 7], query);
  for (const query of ['sao paulo', 'SAO PAULO', `s${ch(0xE3)}o paulo`, `S${ch(0xC3)}O PAULO`, `sa${ch(0x303)}o paulo`, 'Sao Paulo, Sao Paulo',
    SAO_PAULO]) assert.deepEqual(find(query), [3, 2], query);
  // Every special letter, as it is written and as it is typed without it.
  AS_TYPED.forEach((typed, i) => {
    assert.deepEqual(find(typed), [10], typed);
    assert.deepEqual(find(typed.toUpperCase()), [10], typed);
    assert.deepEqual(find(LETTERS[i]), [10], typed);
    assert.deepEqual(find(LETTERS[i].toUpperCase()), [10], typed);
    assert.deepEqual(find(LETTERS[i].toLowerCase()), [10], typed);
  });
  assert.deepEqual(find(LETTERS.join(' ')), [10]);
  assert.deepEqual(find(AS_TYPED.join(' ')), [10]);
  assert.deepEqual(find(`${ch(0x131)}stanbul`), [10]);       // typed with a dotless i
  assert.deepEqual(find('ISTANBUL'), [10]);
  assert.deepEqual(find(`${ch(0x1E9E)}`), [10]);              // the capital sharp s
  // Japanese letters, composed and decomposed.
  assert.deepEqual(find(NAGOYA), [11]);
  assert.deepEqual(find(ch(0x306A, 0x3053, 0x3099, 0x3084)), [11]);
  assert.deepEqual(find(NAGOYA.normalize('NFD')), [11]);
  assert.deepEqual(find(ch(0x306A, 0x3053, 0x3084)), []);    // "nakoya" is another word
  // The id of a country as people would write its name.
  for (const query of ["cote d'ivoire", 'COTE D_IVOIRE', 'Cote d_Ivoire', COTE, COTE.toUpperCase(), 'cote divoire', `c${ch(0xF4)}te d'ivoire`]) {
    assert.deepEqual(find(query), [4], query);
  }
});

// An index made up on the spot from what matters to a test. Every competition is a day later than
// the one before it, so the later one in the list is the newer one. What is left out is filled with
// something that no query of these tests looks for: ids of letters only, a country called Qq. The
// name of a country is its id, unless the first competition that takes place there says otherwise.
const letters = (i) => (i < 26 ? '' : letters(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
function indexOf(competitions) {
  const countries = Array.from(new Set(competitions.map((one) => one.country ?? 'Qq'))).sort(byCodePoint);
  return prepareIndex({
    schema: 2,
    events: ['333'],
    countries,
    countryNames: countries.map((id) => competitions.find((one) => (one.country ?? 'Qq') === id).countryName ?? id),
    ids: competitions.map((one, i) => one.id ?? `Qq${letters(i)}`),
    names: competitions.map((one) => one.name ?? ''),
    cities: competitions.map((one) => one.city ?? ''),
    country: competitions.map((one) => countries.indexOf(one.country ?? 'Qq')),
    start: competitions.map((one, i) => one.start ?? 10000 + i),
    end: competitions.map((one, i) => one.end ?? one.start ?? 10000 + i),
    ev: competitions.map(() => 1),
    people: competitions.map(() => 2),
  });
}
const named = (...names) => indexOf(names.map((name) => ({ name })));

test('how well a word matches decides the order, then the newer competition comes first', () => {
  const index = indexOf([
    { id: 'Kappa', name: 'Something Else' },            // 0  the whole id
    { id: 'KappaTwo', name: 'Something Else' },         // 1  the id begins with it
    { name: 'Kappa Cup' },                              // 2  the name begins with it
    { name: 'The Kappa Cup' },                          // 3  a word of the name begins with it
    { city: 'Kappa Town' },                             // 4  the city begins with it
    { city: 'Old Kappa' },                              // 5  a word of the city begins with it
    { country: 'Kappa' },                               // 6  the country begins with it
    { country: 'New Kappa' },                           // 7  a word of the country begins with it
    { name: 'Alkappa' },                                // 8  inside a word of the name
    { id: 'TheKappa' },                                 // 9  inside the id
    { city: 'Xkappax' },                                // 10 inside a word of the city
    { name: 'Lambda', city: 'Lambda', country: 'Lambda' },
  ]);
  assert.deepEqual(searchCompetitions(index, 'kappa'), [0, 2, 1, 7, 6, 5, 4, 3, 10, 9, 8]);
  assert.deepEqual(searchCompetitions(index, 'KAPPA'), [0, 2, 1, 7, 6, 5, 4, 3, 10, 9, 8]);
  assert.deepEqual(searchCompetitions(index, 'kappatwo'), [1]);
  assert.deepEqual(searchCompetitions(index, 'kapp'), [2, 1, 0, 7, 6, 5, 4, 3, 10, 9, 8]);     // nobody's whole id any more
  assert.deepEqual(searchCompetitions(index, 'appa'), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);     // inside a word everywhere
  assert.deepEqual(searchCompetitions(index, 'thekappa'), [9]);
  assert.deepEqual(searchCompetitions(index, 'the'), [9, 3]);                                  // an id that begins with it, a name that does
  assert.deepEqual(searchCompetitions(index, 'cup'), [3, 2]);
  assert.deepEqual(searchCompetitions(index, 'lambda'), [11]);

  // The best place a word is found at counts: here it is the beginning of the name, although the id has it inside.
  assert.deepEqual(searchCompetitions(indexOf([{ id: 'TheKappa', name: 'Kappa Cup' }, { name: 'Kappa Day' }]), 'kappa'), [1, 0]);
  assert.deepEqual(searchCompetitions(indexOf([{ id: 'TheKappa', name: 'A Kappa Cup' }, { name: 'Alkappa' }]), 'kappa'), [0, 1]);
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'Alkappa Kappa' }, { name: 'Alkappa' }]), 'kappa'), [0, 1]);
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'Kappa Cup' }, { name: 'Alkappa', city: 'Alkappa', country: 'A Kappa' }]), 'kappa'), [0, 1]);
  // Only the beginning of the name counts like the beginning of an id, also when there is no name at all.
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'Kappa Cup' }, { name: '', city: 'Kappa' }]), 'kappa'), [0, 1]);
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'Kappa Cup' }, { name: '', city: '', country: 'Kappa' }]), 'kappa'), [0, 1]);
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'A Kappa' }, { name: '', city: 'Kappa' }]), 'kappa'), [1, 0]);
  // A word that is found more than once, the second time in a better place.
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'Banana Nana' }, { name: 'Banana' }]), 'nana'), [0, 1]);
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'Aaa Aa' }, { name: 'Baaa' }]), 'aa'), [0, 1]);
  // A year is a word like any other.
  const years = indexOf([{ name: 'Alpha', start: day(2001, 5, 5) }, { name: 'Year2001x', start: day(2002, 5, 5) },
    { name: '2001 Odyssey', start: day(2003, 5, 5) }]);
  assert.deepEqual(searchCompetitions(years, '2001'), [2, 0, 1]);

  // A country has an id and a name, and a word may be found in either. Neither counts for more than a
  // word of a city does: the beginning of the name of a competition comes first, the inside of a word last.
  const lands = indexOf([
    { country: 'USA', countryName: 'United States' },                           // 0
    { country: 'Korea', countryName: 'Republic of Korea' },                     // 1
    { name: 'United Open' },                                                    // 2  the name begins with "united"
    { name: 'The United Open' },                                                // 3  a word of the name does
    { name: 'Reunited' },                                                       // 4  "united" inside a word
    { country: 'Hong Kong', countryName: 'Hong Kong, China' },                  // 5
    { country: 'China', countryName: 'China' },                                 // 6
    { country: 'XE', countryName: 'Multiple Countries (Europe)' },              // 7
    { country: 'Cote d_Ivoire', countryName: COTE },                            // 8
    { country: 'Taiwan', countryName: 'Chinese Taipei' },                       // 9
  ]);
  const land = (query) => searchCompetitions(lands, query);
  assert.deepEqual(land('united'), [2, 3, 0, 4]);
  assert.deepEqual(land('usa'), [0]);
  assert.deepEqual(land('united states'), [0]);
  assert.deepEqual(land('states united'), [0]);
  assert.deepEqual(land('UNITED STATES'), [0]);
  assert.deepEqual(land('korea'), [1]);
  assert.deepEqual(land('republic of korea'), [1]);
  assert.deepEqual(land('republic'), [1]);
  assert.deepEqual(land('china'), [6, 5]);
  assert.deepEqual(land('chin'), [9, 6, 5]);                  // "Chinese" begins with it as well
  assert.deepEqual(land('hong kong china'), [5]);
  assert.deepEqual(land('Hong Kong, China'), [5]);
  assert.deepEqual(land('taiwan'), [9]);
  assert.deepEqual(land('chinese taipei'), [9]);
  assert.deepEqual(land('taipei'), [9]);
  assert.deepEqual(land('aipe'), [9]);
  assert.deepEqual(land('europe'), [7]);
  assert.deepEqual(land('xe multiple'), [7]);
  assert.deepEqual(land(COTE), [8]);
  assert.deepEqual(land("cote d'ivoire"), [8]);
  assert.deepEqual(land('ivoire'), [8]);
  // The id and the name of a country are two texts: no word reaches from one into the other.
  for (const query of ['usaunited', 'korearepublic', 'kongchina', 'kong hongkong', 'taiwanchinese', 'xemultiple', 'ivoirecote']) {
    assert.deepEqual(land(query), [], query);
  }
  // The name of a country is no name of a competition: the beginning of it counts like the beginning of any other word.
  const korea = { country: 'Korea', countryName: 'Republic of Korea' };
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'Republic Day' }, korea]), 'republic'), [0, 1]);
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'A Republic Day' }, korea]), 'republic'), [1, 0]);
  assert.deepEqual(searchCompetitions(indexOf([{ name: 'Kappa Cup' }, { name: '', city: '', country: 'Xx', countryName: 'Kappa' }]), 'kappa'), [0, 1]);
  const inside = { name: 'Alkappa' };
  assert.deepEqual(searchCompetitions(indexOf([inside, { name: 'Alkappa', country: 'Xx', countryName: 'Old Kappa' }, inside]), 'kappa'), [1, 2, 0]);

  // More than one word: what the words score together decides.
  const two = indexOf([
    { name: 'Lodz Reopening' },                         // 0  begins with "lodz", has "open" inside a word
    { name: 'Big Lodz Open' },                          // 1  a word begins with either
    { name: 'Lodz Open' },                              // 2  begins with "lodz", a word begins with "open"
    { name: 'Reopening', city: 'Xlodz' },               // 3  both inside words
    { name: 'Lodz' },                                   //    no "open" at all
    { name: 'Open' },                                   //    no "lodz" at all
  ]);
  assert.deepEqual(searchCompetitions(two, 'lodz open'), [2, 1, 0, 3]);
  assert.deepEqual(searchCompetitions(two, 'open lodz'), [2, 1, 0, 3]);
  // A word that is typed twice counts once.
  assert.deepEqual(searchCompetitions(two, 'lodz lodz open'), [2, 1, 0, 3]);
  assert.deepEqual(searchCompetitions(two, 'LODZ lodz Open open'), [2, 1, 0, 3]);
  assert.deepEqual(searchCompetitions(two, 'lodz lodz'), searchCompetitions(two, 'lodz'));
});

test('apostrophes are left out, and everything else that is no letter separates words', () => {
  // Typed with any of the marks that pass for an apostrophe, or with none.
  const marks = ["'", ch(0x2019), ch(0x2018), ch(0x2BC), ch(0x2BB), '`', ch(0xB4), '_'];
  for (const mark of marks) {
    const label = `U+${mark.codePointAt(0).toString(16)}`;
    assert.deepEqual(searchCompetitions(named("Rubik's Day"), `rubik${mark}s`), [0], label);
    assert.deepEqual(searchCompetitions(named(`Rubik${mark}s Day`), 'rubiks'), [0], label);
    assert.deepEqual(searchCompetitions(named(`Rubik${mark}s Day`), "rubik's"), [0], label);
    assert.deepEqual(searchCompetitions(named(`Xi${mark}an Open`), 'xian'), [0], label);
    assert.deepEqual(searchCompetitions(named('Xian Open'), `xi${mark}an`), [0], label);
    // The word goes on behind the mark: "s" is found inside "Rubik's", which counts less than a word that begins with it.
    assert.deepEqual(searchCompetitions(named('Day S', `Rubik${mark}s Day`), 's'), [0, 1], label);
    assert.deepEqual(searchCompetitions(named(`${mark}Quoted${mark} Cup`), 'quoted'), [0], label);
  }
  // Everything else between letters and digits ends a word - the last two are halves of a character, as a broken file may hold them.
  const separators = [' ', '  ', '-', ' - ', ',', ', ', '.', ':', ';', '/', '\\', '(', ')', '[', ']', '{', '}', '&', '+', '!', '?', '"', '|',
    '#', '@', '*', '~', '%', '=', '<', '>', '^', '$', '\t', '\n', '\r\n', ch(0xA0), ch(0x2013), ch(0x2014), ch(0x3000), ch(0xB7), ch(0x2026),
    ch(0x201C), ch(0xAB), ch(0x200B), ch(0x1F600), ch(0xD83D), ch(0xDE00)];
  for (const separator of separators) {
    const label = JSON.stringify(separator);
    // "City" begins a word of the first name and stands inside a word of the second, newer one.
    assert.deepEqual(searchCompetitions(named(`Tri${separator}City`, 'Atrocity'), 'city'), [0, 1], label);
    assert.deepEqual(searchCompetitions(named('Tri City', 'Tricity'), `tri${separator}city`), [0, 1], label);
    assert.deepEqual(searchCompetitions(named('Tri City'), `${separator}tri${separator}city${separator}`), [0], label);
    // What stands in front of the first word or behind the last one is no part of the name: it begins with "City".
    assert.deepEqual(searchCompetitions(named(`${separator}City${separator}`, 'A City'), 'city'), [0, 1], label);
    assert.deepEqual(searchCompetitions(named(`${separator}${separator}City Cup`, 'The City'), 'city'), [0, 1], label);
  }
  // A mark that belongs to a letter does not end a word: the last letter of Nagoya stays inside it.
  const marked = named(`X ${ch(0x3084, 0x307E)}`, NAGOYA);
  assert.deepEqual(searchCompetitions(marked, ch(0x3084)), [0, 1]);
  // Digits are part of a word, in every script.
  assert.deepEqual(searchCompetitions(named('Cup 2a', 'Cup2a'), '2a'), [0, 1]);
  assert.deepEqual(searchCompetitions(named(`Cup ${ch(0x662)}${ch(0x660)}`), ch(0x662)), [0]);
  // A query of nothing but such signs is an empty one.
  const index = prepareIndex(tinyIndex());
  for (const query of ['', ' ', '   ', '-', ' - , . ', "'", "''", '_', '\t\n', ch(0xA0), ch(0x2019), '?!', '()', ch(0x301)]) {
    assert.deepEqual(searchCompetitions(index, query), everything, JSON.stringify(query));
  }
  assert.deepEqual(searchCompetitions(index, 'tri-city'), [5]);
  assert.deepEqual(searchCompetitions(index, 'tri city'), [5]);
  assert.deepEqual(searchCompetitions(index, 'city, tri'), [5]);
  assert.deepEqual(searchCompetitions(index, 'warm-up'), [2]);
  assert.deepEqual(searchCompetitions(index, 'warmup'), [2]);
  assert.deepEqual(searchCompetitions(index, 'rubiks'), [5]);
  assert.deepEqual(searchCompetitions(index, "rubik's cube"), [5]);
  assert.deepEqual(searchCompetitions(index, `Rubik${ch(0x2019)}s Cube Day: Tri-City Open`), [5]);
  assert.deepEqual(searchCompetitions(index, "o'fallon"), [5]);
  assert.deepEqual(searchCompetitions(index, 'ofallon'), [5]);
  assert.deepEqual(searchCompetitions(index, 'O Fallon'), [5]);        // two words now: "open" begins with one, the other is inside the city
  assert.deepEqual(searchCompetitions(index, 'O Fallan'), []);
});

test('an empty query shows the newest competitions, and a limit cuts every answer short', () => {
  const index = prepareIndex(tinyIndex());
  assert.deepEqual(searchCompetitions(index, ''), everything);
  assert.deepEqual(searchCompetitions(index, '', 3), [13, 12, 11]);
  assert.deepEqual(searchCompetitions(index, '', 1), [13]);
  assert.deepEqual(searchCompetitions(index, '', 14), everything);
  assert.deepEqual(searchCompetitions(index, '', 15), everything);
  assert.deepEqual(searchCompetitions(index, '', 1000000), everything);
  assert.deepEqual(searchCompetitions(index, '', Infinity), everything);
  assert.deepEqual(searchCompetitions(index, '', undefined), everything);
  assert.deepEqual(searchCompetitions(index, 'open'), [0, 13, 12, 11, 8, 5, 1, 7]);
  assert.deepEqual(searchCompetitions(index, 'open', undefined), [0, 13, 12, 11, 8, 5, 1, 7]);
  assert.deepEqual(searchCompetitions(index, 'open', 1), [0]);
  assert.deepEqual(searchCompetitions(index, 'open', 2), [0, 13]);
  assert.deepEqual(searchCompetitions(index, 'open', 7), [0, 13, 12, 11, 8, 5, 1]);
  assert.deepEqual(searchCompetitions(index, 'open', 8), [0, 13, 12, 11, 8, 5, 1, 7]);
  assert.deepEqual(searchCompetitions(index, 'open', 9), [0, 13, 12, 11, 8, 5, 1, 7]);
  assert.deepEqual(searchCompetitions(index, 'open', Infinity), [0, 13, 12, 11, 8, 5, 1, 7]);
  // A limit with a fraction is rounded down; anything that is no number of competitions gives nothing.
  assert.deepEqual(searchCompetitions(index, 'open', 2.9), [0, 13]);
  assert.deepEqual(searchCompetitions(index, '', 1.5), [13]);
  for (const limit of [0, -1, -Infinity, 0.5, 0.999, NaN, null, '3', '', true, [3], { limit: 3 }, 3n]) {
    assert.deepEqual(searchCompetitions(index, 'open', limit), [], String(limit));
    assert.deepEqual(searchCompetitions(index, '', limit), [], String(limit));
  }
  // What is no text at all is an empty query.
  for (const query of [undefined, null, 7, 2015, true, ['open'], { query: 'open' }, { toString: () => 'open' }]) {
    assert.deepEqual(searchCompetitions(index, query), everything);
    assert.deepEqual(searchCompetitions(index, query, 2), [13, 12]);
  }
  // Nobody types more than 200 characters to find a competition.
  assert.deepEqual(searchCompetitions(index, `open${' '.repeat(196)}`), [0, 13, 12, 11, 8, 5, 1, 7]);
  assert.deepEqual(searchCompetitions(index, `open${' '.repeat(197)}`), []);
  assert.deepEqual(searchCompetitions(index, ' '.repeat(200)), everything);
  assert.deepEqual(searchCompetitions(index, ' '.repeat(201)), []);
  assert.deepEqual(searchCompetitions(index, 'open '.repeat(40)), [0, 13, 12, 11, 8, 5, 1, 7]);
  assert.deepEqual(searchCompetitions(index, 'open '.repeat(1000)), []);
  assert.deepEqual(searchCompetitions(index, 'o p e n '.repeat(25)), searchCompetitions(index, 'o p e n'));
  // Every answer is a list of its own, and asking changes nothing.
  const before = JSON.stringify(index.competitions);
  const first = searchCompetitions(index, 'open');
  first.length = 0;
  first.push(99);
  assert.deepEqual(searchCompetitions(index, 'open'), [0, 13, 12, 11, 8, 5, 1, 7]);
  const none = searchCompetitions(index, 'zzz');
  none.push(1);
  assert.deepEqual(searchCompetitions(index, 'zzz'), []);
  const newest3 = searchCompetitions(index, '', 3);
  newest3.push(1);
  assert.deepEqual(searchCompetitions(index, '', 3), [13, 12, 11]);
  assert.equal(JSON.stringify(index.competitions), before);
  // An index without any competition.
  const empty = prepareIndex({ schema: 2, events: ['333'], countries: [], countryNames: [], ids: [], names: [], cities: [], country: [],
    start: [], end: [], ev: [], people: [] });
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.competitions, []);
  assert.deepEqual(searchCompetitions(empty, ''), []);
  assert.deepEqual(searchCompetitions(empty, 'open', 5), []);
  assert.equal(positionOf(empty, 'WC2015'), -1);
});

test('the year of a day is the year of the calendar, whatever the time zone of the machine', () => {
  // The last day of a year and the first day of the next one, for every year from 1970 to 2100 - the leap
  // years among them - and the days around the end of February in years that are and are not leap years.
  const days = [day(1900, 2, 28), day(1900, 3, 1), day(1968, 2, 29), day(2000, 2, 28), day(2000, 2, 29), day(2000, 3, 1), day(2024, 2, 29)];
  for (let year = 1969; year <= 2100; year++) days.push(day(year, 12, 31), day(year + 1, 1, 1));
  days.push(day(1900, 12, 31), day(1901, 1, 1), day(1600, 12, 31), day(1601, 1, 1), day(2400, 2, 29), day(2400, 12, 31), day(2401, 1, 1));
  days.sort((a, b) => a - b);
  const index = indexOf(days.map((start) => ({ start })));
  const years = Array.from(new Set(days.map(yearOfDay)));
  assert.ok(years.includes(1969) && years.includes(1970) && years.includes(2101) && years.includes(1600));
  for (const year of [...years, 1599, 1602, 1899, 1902, 1967, 2102, 2399, 2402]) {
    const expected = [];
    for (let position = days.length - 1; position >= 0; position--) {
      if (yearOfDay(days[position]) === year) expected.push(position);
    }
    assert.deepEqual(searchCompetitions(index, String(year)), expected, String(year));
  }
  assert.equal(yearOfDay(0), 1970);
  assert.equal(yearOfDay(-1), 1969);
  assert.equal(yearOfDay(day(2019, 12, 31)), 2019);
  // Without a limit an answer is as long as it takes: here are a few hundred competitions, and all of them are in it.
  assert.equal(days.length, 278);
  assert.equal(searchCompetitions(index, '').length, 278);
  assert.equal(searchCompetitions(index, 'qq').length, 278);           // how every id of this index begins
  assert.equal(searchCompetitions(index, '20').length, 204);           // every day of the years from 2000 to 2099
  assert.deepEqual(searchCompetitions(index, 'qq', 3), [277, 276, 275]);

  // A competition that begins in one year and ends in the next is found under both, and under no other.
  const across = indexOf([{ start: day(1999, 12, 30), end: day(2000, 1, 2) }, { start: day(2000, 1, 1), end: day(2000, 12, 31) },
    { start: day(2000, 12, 31), end: day(2001, 1, 1) }, { start: day(2001, 1, 1), end: day(2003, 1, 1) }]);
  assert.deepEqual(searchCompetitions(across, '1999'), [0]);
  assert.deepEqual(searchCompetitions(across, '2000'), [2, 1, 0]);
  assert.deepEqual(searchCompetitions(across, '2001'), [3, 2]);
  assert.deepEqual(searchCompetitions(across, '2002'), []);
  assert.deepEqual(searchCompetitions(across, '2003'), [3]);
  // Each of the two years is a word of its own. It counts like the beginning of any other word, which is
  // more than the same digits inside a word of a newer competition - and the two do not run into each other.
  const both = indexOf([{ start: day(2019, 12, 31), end: day(2020, 1, 1) }, { name: 'Open x2019x x2020x', start: day(2021, 6, 6) }]);
  assert.deepEqual(searchCompetitions(both, '2019'), [0, 1]);
  assert.deepEqual(searchCompetitions(both, '2020'), [0, 1]);
  assert.deepEqual(searchCompetitions(both, '2019 2020'), [0, 1]);
  assert.deepEqual(searchCompetitions(both, '2020 2019'), [0, 1]);
  assert.deepEqual(searchCompetitions(both, '2021'), [1]);
  assert.deepEqual(searchCompetitions(both, '20192020'), []);
  assert.deepEqual(searchCompetitions(both, '92'), []);

  // Any day a file may hold, far beyond the days that competitions take place on.
  const random = seeded(20261208);
  const far = [-99999999, 100000000, -1, 0, 1, 365, -365, -719468, -719469, -719163, -719162, 2932896, 2932897];
  for (let i = 0; i < 400; i++) far.push(random.int(-99999999, 100000000));
  for (let i = 0; i < 400; i++) far.push(random.int(-800000, 3000000));
  for (const start of far) {
    const year = yearOfDay(start);
    const one = indexOf([{ start }]);
    assert.deepEqual(searchCompetitions(one, String(Math.abs(year))), [0], `day ${start}`);
    assert.deepEqual(searchCompetitions(one, String(Math.abs(year) + 1)), [], `day ${start}`);
    if (Math.abs(year) > 1) assert.deepEqual(searchCompetitions(one, String(Math.abs(year) - 1)), [], `day ${start}`);
  }
});

// ---------- an index that is not what it should be ----------

// The smallest index with a bit of everything: three competitions, two countries, three events.
const smallIndex = (changes = {}) => ({
  schema: 2,
  events: ['333', '222', '333bf'],
  countries: ['X', 'Y'],
  countryNames: ['Xland', 'Yland'],
  ids: ['Aa2001', 'Bb2002', 'Cc2003'],
  names: ['Aa Open', 'Bb Open', 'Cc Open'],
  cities: ['Aton', 'Bton', 'Cton'],
  country: [0, 1, 0],
  start: [100, 200, 300],
  end: [100, 201, 300],
  ev: [1, 3, 5],
  people: [5, 6, 7],
  ...changes,
});
// The same with one element of a column replaced.
const smallIndexWith = (column, position, value) => {
  const file = smallIndex();
  file[column][position] = value;
  return file;
};
const rejectsIndex = (file, pattern) => throwsWith(() => prepareIndex(file), pattern);
const PER_COMPETITION = ['names', 'cities', 'country', 'start', 'end', 'ev', 'people'];

test('the small index of the tests below is a good one', () => {
  const index = prepareIndex(smallIndex());
  assert.equal(index.count, 3);
  assert.deepEqual(index.competitions, [
    { id: 'Aa2001', name: 'Aa Open', city: 'Aton', country: 'X', countryName: 'Xland', start: 100, end: 100, people: 5, events: ['333'] },
    { id: 'Bb2002', name: 'Bb Open', city: 'Bton', country: 'Y', countryName: 'Yland', start: 200, end: 201, people: 6, events: ['333', '222'] },
    { id: 'Cc2003', name: 'Cc Open', city: 'Cton', country: 'X', countryName: 'Xland', start: 300, end: 300, people: 7, events: ['333', '333bf'] },
  ]);
  assert.deepEqual(searchCompetitions(index, 'open'), [2, 1, 0]);
  // A name or a city may be empty; it is a text all the same.
  assert.equal(prepareIndex(smallIndexWith('names', 1, '')).competitions[1].name, '');
  assert.equal(prepareIndex(smallIndexWith('cities', 1, '')).competitions[1].city, '');
});

test('rejected: something that is no index at all', () => {
  for (const nothing of [null, undefined, 'a file', 5, true, [], [smallIndex()], () => smallIndex()]) {
    rejectsIndex(nothing, /^Competition index: unexpected data file layout$/);
  }
});

test('rejected: an index of another schema', () => {
  rejectsIndex(smallIndex({ schema: 1 }), /^Competition index: data schema 1 is not supported \(expected 2\)$/);
  rejectsIndex(smallIndex({ schema: 3 }), /^Competition index: data schema 3 is not supported/);
  rejectsIndex(smallIndex({ schema: '2' }), /data schema "2" is not supported/);
  rejectsIndex(smallIndex({ schema: undefined }), /data schema undefined is not supported/);
  rejectsIndex({}, /^Competition index: data schema undefined is not supported \(expected 2\)$/);
  // The schema is looked at before anything else, so that a file of a later layout says so and nothing else.
  rejectsIndex({ schema: 3, competitions: [] }, /data schema 3 is not supported/);
});

test('rejected: an index with a column that is missing or not a list', () => {
  for (const column of ['events', 'countries', 'countryNames', 'ids', ...PER_COMPETITION]) {
    const pattern = new RegExp(`^Competition index: column ${column} is missing or not a list$`);
    const without = smallIndex();
    delete without[column];
    rejectsIndex(without, pattern);
    rejectsIndex(smallIndex({ [column]: null }), pattern);
    rejectsIndex(smallIndex({ [column]: 'XY' }), pattern);
    rejectsIndex(smallIndex({ [column]: 2 }), pattern);
    rejectsIndex(smallIndex({ [column]: { 0: 1, 1: 2, length: 2 } }), pattern);
    rejectsIndex(smallIndex({ [column]: new Int32Array(3) }), pattern);
  }
});

test('rejected: an index whose columns do not fit together', () => {
  for (const column of PER_COMPETITION) {
    const full = smallIndex()[column];
    rejectsIndex(smallIndex({ [column]: full.slice(0, 2) }), new RegExp(`^Competition index: column ${column} has 2 entries for 3 competitions$`));
    rejectsIndex(smallIndex({ [column]: [...full, full[0]] }), new RegExp(`^Competition index: column ${column} has 4 entries for 3 competitions$`));
    rejectsIndex(smallIndex({ [column]: [] }), new RegExp(`column ${column} has 0 entries for 3 competitions`));
  }
  rejectsIndex(smallIndex({ ids: ['Aa2001', 'Bb2002'] }), /^Competition index: column names has 3 entries for 2 competitions$/);
  rejectsIndex(smallIndex({ ids: [] }), /column names has 3 entries for 0 competitions/);
  rejectsIndex(smallIndex({ countryNames: ['Xland'] }), /^Competition index: column countryNames has 1 entries for 2 countries$/);
  rejectsIndex(smallIndex({ countryNames: ['Xland', 'Yland', 'Zland'] }), /^Competition index: column countryNames has 3 entries for 2 countries$/);
  rejectsIndex(smallIndex({ countryNames: [] }), /column countryNames has 0 entries for 2 countries/);
});

test('rejected: an event without an id, or one that is listed twice', () => {
  rejectsIndex(smallIndex({ events: ['333', 7, '333bf'] }), /^Competition index: event 1 has no id$/);
  rejectsIndex(smallIndex({ events: ['333', '222', ''] }), /^Competition index: event 2 has no id$/);
  rejectsIndex(smallIndex({ events: [null, '222', '333bf'] }), /event 0 has no id/);
  rejectsIndex(smallIndex({ events: [['333'], '222', '333bf'] }), /event 0 has no id/);
  rejectsIndex(smallIndex({ events: ['333', '222', '333'] }), /^Competition index: event "333" is listed twice$/);
  rejectsIndex(smallIndex({ events: ['222', '222', '333bf'] }), /event "222" is listed twice/);
  // The names of things every object has are ids like any other.
  const index = prepareIndex(smallIndex({ events: ['constructor', '__proto__', 'toString'] }));
  assert.deepEqual(index.competitions.map((one) => one.events), [['constructor'], ['constructor', '__proto__'], ['constructor', 'toString']]);
});

test('rejected: countries of an index that have no id, come twice or stand in the wrong order', () => {
  rejectsIndex(smallIndex({ countries: ['X', 7] }), /^Competition index: country 1 has no id$/);
  rejectsIndex(smallIndex({ countries: [null, 'Y'] }), /^Competition index: country 0 has no id$/);
  rejectsIndex(smallIndex({ countries: [['X'], 'Y'] }), /country 0 has no id/);
  rejectsIndex(smallIndex({ countries: ['X', 'X'] }), /^Competition index: country "X" is listed twice$/);
  rejectsIndex(smallIndex({ countries: ['', ''] }), /country "" is listed twice/);
  rejectsIndex(smallIndex({ countries: ['Y', 'X'] }), /^Competition index: the countries are not in ascending order: "X" follows "Y"$/);
  rejectsIndex(smallIndex({ countries: ['x', 'Y'] }), /not in ascending order: "Y" follows "x"/);          // capitals come first
  rejectsIndex(smallIndex({ countries: ['XA', 'X'] }), /not in ascending order: "X" follows "XA"/);
  // By code point: a character beyond U+FFFF comes after every character below it.
  assert.deepEqual(prepareIndex(smallIndex({ countries: [ch(0xFF21), ch(0x20BB7)] })).countries, [ch(0xFF21), ch(0x20BB7)]);
  rejectsIndex(smallIndex({ countries: [ch(0x20BB7), ch(0xFF21)] }), /the countries are not in ascending order/);
  assert.equal(prepareIndex(smallIndex({ countries: ['X', `X${ch(0x20BB7)}`] })).count, 3);
});

test('rejected: a country without a name, or without a competition', () => {
  rejectsIndex(smallIndex({ countryNames: ['Xland', ''] }), /^Competition index: country "Y" has no name$/);
  rejectsIndex(smallIndex({ countryNames: ['Xland', 7] }), /^Competition index: country "Y" has no name$/);
  rejectsIndex(smallIndex({ countryNames: [null, 'Yland'] }), /^Competition index: country "X" has no name$/);
  rejectsIndex(smallIndex({ countryNames: [['Xland'], 'Yland'] }), /country "X" has no name/);
  rejectsIndex(smallIndex({ country: [0, 0, 0] }), /^Competition index: country "Y" has no competition$/);
  rejectsIndex(smallIndex({ country: [1, 1, 1] }), /^Competition index: country "X" has no competition$/);
  rejectsIndex(smallIndex({ countries: ['X', 'Y', 'Z'], countryNames: ['Xland', 'Yland', 'Zland'] }), /country "Z" has no competition/);
  // Two countries may well have one name; a name is only shown.
  assert.equal(prepareIndex(smallIndex({ countryNames: ['Same', 'Same'] })).competitions[1].countryName, 'Same');
});

test('rejected: an id that cannot be the name of a file', () => {
  for (const id of [7, null, undefined, ['Bb2002'], '', ' ', 'Bb 2002', 'Bb-2002', 'Bb_2002', 'Bb.2002', '../Bb2002', 'Bb/2002', 'Bb2002\n',
    `B${ch(0xE9)}2002`, 'CON', 'nul', 'Com1', 'lpt9']) {
    rejectsIndex(smallIndexWith('ids', 1, id), /^Competition index: entry 1 has no usable competition id \(.*\)$/);
  }
  rejectsIndex(smallIndexWith('ids', 1, 'Bb 2002'), /^Competition index: entry 1 has no usable competition id \("Bb 2002"\)$/);
  rejectsIndex(smallIndexWith('ids', 0, 7), /^Competition index: entry 0 has no usable competition id \(7\)$/);
  rejectsIndex(smallIndexWith('ids', 2, 'NUL'), /^Competition index: entry 2 has no usable competition id \("NUL"\)$/);
  for (const id of ['COM0', 'CONx', 'Nul2', 'B', '2002']) assert.equal(prepareIndex(smallIndexWith('ids', 1, id)).competitions[1].id, id);
});

test('rejected: a competition that is listed twice, also when only capitals tell the two apart', () => {
  rejectsIndex(smallIndexWith('ids', 1, 'Aa2001'), /^Competition index: competition "Aa2001" is listed twice$/);
  rejectsIndex(smallIndexWith('ids', 2, 'Aa2001'), /^Competition index: competition "Aa2001" is listed twice$/);
  rejectsIndex(smallIndexWith('ids', 1, 'AA2001'), /^Competition index: competitions "Aa2001" and "AA2001" differ only in the case of their letters$/);
  rejectsIndex(smallIndexWith('ids', 2, 'aa2001'), /^Competition index: competitions "Aa2001" and "aa2001" differ only in the case of their letters$/);
  rejectsIndex(smallIndex({ ids: ['bb2002', 'Bb2002', 'Cc2003'] }), /competitions "bb2002" and "Bb2002" differ only in the case/);
});

test('rejected: a competition of an index without a name, a city or a country', () => {
  for (const nothing of [7, null, undefined, ['Bb Open'], { name: 'Bb Open' }]) {
    rejectsIndex(smallIndexWith('names', 1, nothing), /^Competition index: competition "Bb2002" has no name$/);
    rejectsIndex(smallIndexWith('cities', 2, nothing), /^Competition index: competition "Cc2003" has no city$/);
  }
  for (const nothing of [2, -1, 0.5, 1.5, '1', null, undefined, NaN, Infinity, [1], true]) {
    rejectsIndex(smallIndexWith('country', 1, nothing), /^Competition index: competition "Bb2002" points at an unknown country$/);
  }
  rejectsIndex(smallIndexWith('country', 0, 2), /^Competition index: competition "Aa2001" points at an unknown country$/);
});

test('rejected: days of an index that are none, or that cannot be printed', () => {
  for (const nothing of [1.5, '200', null, undefined, NaN, Infinity, -Infinity, [200], true, 100000001, 1e300, -100000000, -100000001]) {
    rejectsIndex(smallIndex({ start: [nothing, 200, 300] }), /^Competition index: competition "Aa2001" has no valid first day$/);
  }
  for (const nothing of [200.5, '201', null, undefined, NaN, Infinity, -Infinity, [201], true, 100000001, 1e300, -100000001]) {
    rejectsIndex(smallIndexWith('end', 1, nothing), /^Competition index: competition "Bb2002" has no valid last day$/);
  }
  rejectsIndex(smallIndexWith('end', 1, 199), /^Competition index: competition "Bb2002" ends before it begins$/);
  rejectsIndex(smallIndexWith('end', 0, -100000000), /^Competition index: competition "Aa2001" ends before it begins$/);
  rejectsIndex(smallIndexWith('end', 2, 0), /competition "Cc2003" ends before it begins/);
  // The first and the last day a file may hold.
  const widest = prepareIndex(smallIndex({ start: [-99999999, 200, 100000000], end: [-99999999, 201, 100000000] }));
  assert.deepEqual(widest.competitions.map((one) => one.start), [-99999999, 200, 100000000]);
  assert.equal(prepareIndex(smallIndex({ start: [-99999999, 200, 300], end: [100000000, 201, 300] })).competitions[0].end, 100000000);
  assert.equal(prepareIndex(smallIndex({ start: [-5, 0, 300], end: [-5, 0, 300] })).competitions[1].start, 0);
});

test('rejected: competitions that are not ordered by first day, last day and id', () => {
  rejectsIndex(smallIndex({ start: [200, 100, 300], end: [200, 100, 300] }),
    /^Competition index: the competitions are not in order: "Bb2002" follows "Aa2001"$/);
  rejectsIndex(smallIndex({ start: [100, 300, 200], end: [100, 300, 200] }),
    /^Competition index: the competitions are not in order: "Cc2003" follows "Bb2002"$/);
  rejectsIndex(smallIndex({ start: [100, 100, 300], end: [105, 104, 300] }), /the competitions are not in order: "Bb2002" follows "Aa2001"/);
  rejectsIndex(smallIndex({ start: [100, 100, 300], end: [100, 100, 300], ids: ['Bb2002', 'Aa2001', 'Cc2003'] }),
    /^Competition index: the competitions are not in order: "Aa2001" follows "Bb2002"$/);
  rejectsIndex(smallIndex({ start: [100, 100, 300], end: [100, 100, 300], ids: ['a2001', 'Z2002', 'Cc2003'] }),
    /the competitions are not in order: "Z2002" follows "a2001"/);                                          // capitals come first
  rejectsIndex(smallIndex({ start: [100, 100, 300], end: [100, 100, 300], ids: ['Aa2001x', 'Aa2001', 'Cc2003'] }), /"Aa2001" follows "Aa2001x"/);
  // In order all the same: the same first day with a later last day, the same days with a later id, and
  // an earlier last day once the first day is later.
  assert.equal(prepareIndex(smallIndex({ start: [100, 100, 300], end: [100, 101, 300] })).count, 3);
  assert.equal(prepareIndex(smallIndex({ start: [100, 100, 300], end: [100, 100, 300] })).count, 3);
  assert.equal(prepareIndex(smallIndex({ start: [100, 100, 300], end: [100, 100, 300], ids: ['Z2002', 'a2001', 'Cc2003'] })).count, 3);
  assert.equal(prepareIndex(smallIndex({ start: [100, 100, 300], end: [100, 100, 300], ids: ['Aa2001', 'Aa2001x', 'Cc2003'] })).count, 3);
  assert.equal(prepareIndex(smallIndex({ start: [100, 101, 300], end: [200, 101, 300] })).count, 3);
  assert.equal(prepareIndex(smallIndex({ start: [100, 100, 100], end: [100, 100, 100] })).count, 3);
});

test('rejected: a list of events that is none', () => {
  for (const nothing of [0, -1, 1.5, '1', null, undefined, NaN, Infinity, [1], true, 8, 9, 15, 16, 2 ** 31, 2 ** 32, 2 ** 53, 1e300]) {
    rejectsIndex(smallIndexWith('ev', 1, nothing), /^Competition index: competition "Bb2002" has no valid list of events$/);
  }
  rejectsIndex(smallIndexWith('ev', 0, 8), /^Competition index: competition "Aa2001" has no valid list of events$/);
  assert.deepEqual(prepareIndex(smallIndexWith('ev', 1, 7)).competitions[1].events, ['333', '222', '333bf']);
  assert.deepEqual(prepareIndex(smallIndexWith('ev', 1, 4)).competitions[1].events, ['333bf']);
  assert.deepEqual(prepareIndex(smallIndexWith('ev', 1, 6)).competitions[1].events, ['222', '333bf']);
  rejectsIndex(smallIndex({ events: [] }), /competition "Aa2001" has no valid list of events/);
});

test('the events of a competition are decoded for any number of events, far beyond 32 of them', () => {
  const events = [];
  for (let e = 0; e < 53; e++) events.push(`e${e}`);
  const held = (sum) => prepareIndex(smallIndex({ events, ev: [1, sum, 1] })).competitions[1].events;
  assert.deepEqual(held(1), ['e0']);
  assert.deepEqual(held(2 ** 31), ['e31']);
  assert.deepEqual(held(2 ** 32), ['e32']);
  assert.deepEqual(held(2 ** 31 + 2 ** 32 + 1), ['e0', 'e31', 'e32']);
  assert.deepEqual(held(2 ** 30 + 2 ** 31), ['e30', 'e31']);
  assert.deepEqual(held(2 ** 52), ['e52']);
  assert.deepEqual(held(2 ** 52 + 2 ** 40 + 2 ** 33 + 2 ** 20 + 2 ** 5), ['e5', 'e20', 'e33', 'e40', 'e52']);
  assert.deepEqual(held(2 ** 53 - 1), events);
  assert.deepEqual(held(2 ** 32 - 1), events.slice(0, 32));
  assert.deepEqual(held(2 ** 32 + 2 ** 31 - 1), [...events.slice(0, 31), 'e32']);
  // With 40 events, the 41st has nothing to stand for.
  const forty = events.slice(0, 40);
  assert.deepEqual(prepareIndex(smallIndex({ events: forty, ev: [1, 2 ** 39 + 1, 1] })).competitions[1].events, ['e0', 'e39']);
  rejectsIndex(smallIndex({ events: forty, ev: [1, 2 ** 40, 1] }), /competition "Bb2002" has no valid list of events/);
  rejectsIndex(smallIndex({ events: forty, ev: [1, 2 ** 40 + 1, 1] }), /competition "Bb2002" has no valid list of events/);
  // Beyond 53 events a number cannot tell every combination apart any more: such a sum is refused, not guessed at.
  const sixty = [];
  for (let e = 0; e < 60; e++) sixty.push(`e${e}`);
  assert.deepEqual(prepareIndex(smallIndex({ events: sixty, ev: [1, 2 ** 52 + 1, 1] })).competitions[1].events, ['e0', 'e52']);
  rejectsIndex(smallIndex({ events: sixty, ev: [1, 2 ** 53, 1] }), /competition "Bb2002" has no valid list of events/);
  rejectsIndex(smallIndex({ events: sixty, ev: [1, 2 ** 59, 1] }), /competition "Bb2002" has no valid list of events/);
});

test('rejected: a number of people that is none', () => {
  for (const nothing of [0, -1, 1.5, '6', null, undefined, NaN, Infinity, [6], true, 2 ** 53, 1e300]) {
    rejectsIndex(smallIndexWith('people', 1, nothing), /^Competition index: competition "Bb2002" has an invalid number of people$/);
  }
  assert.equal(prepareIndex(smallIndexWith('people', 1, 1)).competitions[1].people, 1);
  assert.equal(prepareIndex(smallIndexWith('people', 1, 2 ** 53 - 1)).competitions[1].people, 2 ** 53 - 1);
});

// ---------- a competition file that is not what it should be ----------

// The smallest file with a bit of everything: three people, two countries, two events.
const smallCompetition = (changes = {}) => ({
  schema: 2,
  id: 'Small2020',
  name: 'Small Open 2020',
  city: 'Smallville',
  country: 'X',
  countryName: 'Xland',
  start: 18300,
  end: 18301,
  countries: ['X', 'Y'],
  persons: [['2001AAAA01', 'Ann', 0], ['2002BBBB01', 'Bob', 1], ['2003CCCC01', 'Cyd', 0]],
  events: [
    { id: '333', p: [0, 1, 2], s: [900, 800, 0], sr: [20, 10, 0], a: [1000, 0, 0], ar: [15, 0, 0], f: [2, 1, 3] },
    { id: '222', p: [1], s: [300], sr: [7], a: [400], ar: [9], f: [1] },
  ],
  ...changes,
});
// The same with something else in the block of one event, with one number of a block replaced, or with another person.
const withEvent = (e, changes) => {
  const file = smallCompetition();
  file.events[e] = { ...file.events[e], ...changes };
  return file;
};
const withEntry = (e, column, i, value) => {
  const file = smallCompetition();
  file.events[e][column][i] = value;
  return file;
};
const withPerson = (i, entry) => {
  const file = smallCompetition();
  file.persons[i] = entry;
  return file;
};
const rejects = (file, pattern) => throwsWith(() => prepareCompetition(file), pattern);
const COLUMNS = ['p', 's', 'sr', 'a', 'ar', 'f'];

test('the small competition of the tests below is a good one', () => {
  const competition = prepareCompetition(smallCompetition());
  assert.deepEqual(competition.persons, [{ id: '2001AAAA01', name: 'Ann', country: 'X' }, { id: '2002BBBB01', name: 'Bob', country: 'Y' },
    { id: '2003CCCC01', name: 'Cyd', country: 'X' }]);
  assert.deepEqual(competition.events, ['333', '222']);
  assert.deepEqual(brief(sheetOf(competition, '333', 'average')), [['2001AAAA01', 900, 20, 1000, 15, 2, 1, false],
    ['2002BBBB01', 800, 10, 0, 0, 1, 2, false], ['2003CCCC01', 0, 0, 0, 0, 3, 0, false]]);
  assert.deepEqual(brief(sheetOf(competition, '333', 'single')), [['2002BBBB01', 800, 10, 0, 0, 1, 1, false],
    ['2001AAAA01', 900, 20, 1000, 15, 2, 2, false], ['2003CCCC01', 0, 0, 0, 0, 3, 0, false]]);
  assert.deepEqual(brief(sheetOf(competition, '222', 'average')), [['2002BBBB01', 300, 7, 400, 9, 1, 1, false]]);
  // The country of the competition is an id like those of its people, and need not be one of theirs.
  // Its name comes with it, as it is.
  assert.equal(competition.country, 'X');
  assert.equal(competition.countryName, 'Xland');
  const abroad = prepareCompetition(smallCompetition({ country: 'XE', countryName: 'Multiple Countries (Europe)' }));
  assert.deepEqual([abroad.country, abroad.countryName], ['XE', 'Multiple Countries (Europe)']);
  assert.equal(prepareCompetition(smallCompetition({ countryName: ` C${ch(0xF4)}te d'Ivoire ` })).countryName, ` C${ch(0xF4)}te d'Ivoire `);
  assert.deepEqual(Object.keys(competition), ['id', 'name', 'city', 'country', 'countryName', 'start', 'end', 'countries', 'persons',
    'events', 'sheets']);
  // A name or a city may be empty, and a competition may be over on the day it begins.
  assert.equal(prepareCompetition(smallCompetition({ name: '', city: '' })).city, '');
  assert.equal(prepareCompetition(withPerson(1, ['2002BBBB01', '', 1])).persons[1].name, '');
  assert.equal(prepareCompetition(smallCompetition({ end: 18300 })).end, 18300);
});

test('rejected: something that is no competition file at all', () => {
  for (const nothing of [null, undefined, 'a file', 5, true, [], [smallCompetition()], () => smallCompetition()]) {
    rejects(nothing, /^Competition file: unexpected data file layout$/);
  }
});

test('rejected: a competition file of another schema', () => {
  rejects(smallCompetition({ schema: 1 }), /^Competition Small2020: data schema 1 is not supported \(expected 2\)$/);
  rejects(smallCompetition({ schema: 3 }), /^Competition Small2020: data schema 3 is not supported/);
  rejects(smallCompetition({ schema: '2' }), /data schema "2" is not supported/);
  rejects(smallCompetition({ schema: undefined }), /data schema undefined is not supported/);
  rejects({}, /^Competition file: data schema undefined is not supported \(expected 2\)$/);
  // The schema is looked at first: a file of a later layout says so, whatever else is different in it.
  rejects({ schema: 3, competition: 'Small2020' }, /^Competition file: data schema 3 is not supported/);
  rejects(smallCompetition({ schema: 3, id: 'not an id' }), /^Competition file: data schema 3 is not supported/);
});

test('rejected: a competition file without a usable id', () => {
  for (const id of [7, null, undefined, ['Small2020'], '', ' ', 'Small 2020', 'Small-2020', '../Small2020', 'Small2020.json', 'Small2020\n',
    `Sm${ch(0xE5)}ll2020`, 'CON', 'aux', 'Lpt1']) {
    rejects(smallCompetition({ id }), /^Competition file: no usable competition id \(.*\)$/);
  }
  rejects(smallCompetition({ id: 'Small 2020' }), /^Competition file: no usable competition id \("Small 2020"\)$/);
  rejects(smallCompetition({ id: 2020 }), /^Competition file: no usable competition id \(2020\)$/);
  const without = smallCompetition();
  delete without.id;
  rejects(without, /^Competition file: no usable competition id \(undefined\)$/);
  // Whatever goes wrong after that is said with the name of the competition.
  rejects(smallCompetition({ id: 'Other7', name: 7 }), /^Competition Other7: the name is missing$/);
});

test('rejected: a competition without a name, a city, a country or its days', () => {
  for (const nothing of [7, null, undefined, ['Small'], { name: 'Small' }]) {
    rejects(smallCompetition({ name: nothing }), /^Competition Small2020: the name is missing$/);
    rejects(smallCompetition({ city: nothing }), /^Competition Small2020: the city is missing$/);
    rejects(smallCompetition({ country: nothing }), /^Competition Small2020: the country is missing$/);
    rejects(smallCompetition({ countryName: nothing }), /^Competition Small2020: the name of the country is missing$/);
  }
  // A competition may have no name and no city, but its country is called something.
  rejects(smallCompetition({ countryName: '' }), /^Competition Small2020: the name of the country is missing$/);
  const unnamed = smallCompetition();
  delete unnamed.countryName;
  rejects(unnamed, /^Competition Small2020: the name of the country is missing$/);
  for (const nothing of [1.5, '18300', null, undefined, NaN, Infinity, -Infinity, [18300], true, 100000001, 1e300, -100000000, -100000001]) {
    rejects(smallCompetition({ start: nothing }), /^Competition Small2020: no valid first day$/);
  }
  for (const nothing of [18300.5, '18301', null, undefined, NaN, Infinity, -Infinity, [18301], true, 100000001, 1e300, -100000001]) {
    rejects(smallCompetition({ end: nothing }), /^Competition Small2020: no valid last day$/);
  }
  rejects(smallCompetition({ end: 18299 }), /^Competition Small2020: it ends before it begins$/);
  rejects(smallCompetition({ end: -100000000 }), /^Competition Small2020: it ends before it begins$/);
  const widest = prepareCompetition(smallCompetition({ start: -99999999, end: 100000000 }));
  assert.deepEqual([widest.start, widest.end], [-99999999, 100000000]);
  assert.equal(prepareCompetition(smallCompetition({ start: 100000000, end: 100000000 })).start, 100000000);
});

test('rejected: a competition file with a column that is missing or not a list', () => {
  for (const column of ['countries', 'persons', 'events']) {
    const pattern = new RegExp(`^Competition Small2020: column ${column} is missing or not a list$`);
    const without = smallCompetition();
    delete without[column];
    rejects(without, pattern);
    rejects(smallCompetition({ [column]: null }), pattern);
    rejects(smallCompetition({ [column]: 'XY' }), pattern);
    rejects(smallCompetition({ [column]: 2 }), pattern);
    rejects(smallCompetition({ [column]: { 0: 1, 1: 2, length: 2 } }), pattern);
    rejects(smallCompetition({ [column]: new Int32Array(2) }), pattern);
  }
});

test('rejected: countries of a competition that have no id, come twice, stand in the wrong order or stand for nobody', () => {
  rejects(smallCompetition({ countries: ['X', 7] }), /^Competition Small2020: country 1 has no id$/);
  rejects(smallCompetition({ countries: [null, 'Y'] }), /^Competition Small2020: country 0 has no id$/);
  rejects(smallCompetition({ countries: ['X', 'X'] }), /^Competition Small2020: country "X" is listed twice$/);
  rejects(smallCompetition({ countries: ['Y', 'X'] }), /^Competition Small2020: the countries are not in ascending order: "X" follows "Y"$/);
  rejects(smallCompetition({ countries: ['x', 'Y'] }), /not in ascending order: "Y" follows "x"/);
  assert.deepEqual(prepareCompetition(smallCompetition({ countries: [ch(0xFF21), ch(0x20BB7)] })).countries, [ch(0xFF21), ch(0x20BB7)]);
  rejects(smallCompetition({ countries: [ch(0x20BB7), ch(0xFF21)] }), /the countries are not in ascending order/);
  rejects(withPerson(1, ['2002BBBB01', 'Bob', 0]), /^Competition Small2020: nobody stands for country "Y"$/);
  rejects(smallCompetition({ countries: ['W', 'X', 'Y'] }), /^Competition Small2020: nobody stands for country "Y"$/);
  rejects(smallCompetition({ countries: ['X', 'Y', 'Z'] }), /^Competition Small2020: nobody stands for country "Z"$/);
  rejects(smallCompetition({ countries: [] }), /person "2001AAAA01" points at an unknown country/);
});

test('rejected: people who are no people', () => {
  rejects(smallCompetition({ persons: [] }), /^Competition Small2020: nobody took part$/);
  for (const nothing of ['2002BBBB01', null, undefined, 7, { 0: '2002BBBB01', 1: 'Bob', 2: 1, length: 3 }, [], ['2002BBBB01'],
    ['2002BBBB01', 'Bob'], ['2002BBBB01', 'Bob', 1, 'more']]) {
    rejects(withPerson(1, nothing), /^Competition Small2020: person 1 is not an id, a name and a country$/);
  }
  rejects(withPerson(0, null), /^Competition Small2020: person 0 is not an id, a name and a country$/);
  for (const nothing of [7, null, undefined, '', ['2002BBBB01']]) {
    rejects(withPerson(1, [nothing, 'Bob', 1]), /^Competition Small2020: person 1 has no id$/);
    rejects(withPerson(1, ['2002BBBB01', nothing === '' ? 7 : nothing, 1]), /^Competition Small2020: person "2002BBBB01" has no name$/);
  }
  for (const nothing of [2, -1, 0.5, '1', null, undefined, NaN, Infinity, [1], true]) {
    rejects(withPerson(1, ['2002BBBB01', 'Bob', nothing]), /^Competition Small2020: person "2002BBBB01" points at an unknown country$/);
  }
  rejects(withPerson(0, ['2001AAAA01', 'Ann', 2]), /^Competition Small2020: person "2001AAAA01" points at an unknown country$/);
});

test('rejected: people who are listed twice or not in the order of their ids', () => {
  rejects(withPerson(1, ['2001AAAA01', 'Bob', 1]), /^Competition Small2020: person "2001AAAA01" is listed twice$/);
  rejects(withPerson(2, ['2002BBBB01', 'Cyd', 0]), /^Competition Small2020: person "2002BBBB01" is listed twice$/);
  rejects(withPerson(1, ['2000ZZZZ01', 'Bob', 1]), /^Competition Small2020: the persons are not in ascending order: "2000ZZZZ01" follows "2001AAAA01"$/);
  rejects(withPerson(2, ['2002BBBB00', 'Cyd', 0]), /the persons are not in ascending order: "2002BBBB00" follows "2002BBBB01"/);
  rejects(withPerson(1, ['2001AAAA0', 'Bob', 1]), /the persons are not in ascending order: "2001AAAA0" follows "2001AAAA01"/);
  // By code point, like everything the build script sorts.
  const beyond = smallCompetition({ persons: [[ch(0xFF21), 'Ann', 0], [ch(0x20BB7), 'Bob', 1], [ch(0x20BB8), 'Cyd', 0]] });
  assert.deepEqual(prepareCompetition(beyond).persons.map((person) => person.id), [ch(0xFF21), ch(0x20BB7), ch(0x20BB8)]);
  rejects(smallCompetition({ persons: [[ch(0x20BB7), 'Ann', 0], [ch(0xFF21), 'Bob', 1], [ch(0x20BB8), 'Cyd', 0]] }),
    /the persons are not in ascending order/);
});

test('rejected: events that are no events', () => {
  rejects(smallCompetition({ events: [] }), /^Competition Small2020: no event was held$/);
  for (const nothing of [null, undefined, 7, '222', [], [1], true]) {
    const file = smallCompetition();
    file.events[1] = nothing;
    rejects(file, /^Competition Small2020: event 1 is not a block of columns$/);
  }
  for (const nothing of [7, null, undefined, '', ['222']]) rejects(withEvent(1, { id: nothing }), /^Competition Small2020: event 1 has no id$/);
  rejects(withEvent(0, { id: '' }), /^Competition Small2020: event 0 has no id$/);
  rejects(withEvent(1, { id: '333' }), /^Competition Small2020: event "333" is listed twice$/);
  // The names of things every object has are ids like any other.
  assert.deepEqual(prepareCompetition(withEvent(1, { id: '__proto__' })).events, ['333', '__proto__']);
  assert.deepEqual(prepareCompetition(withEvent(0, { id: 'constructor' })).events, ['constructor', '222']);
});

test('rejected: an event with a column that is missing or not a list', () => {
  for (const column of COLUMNS) {
    const pattern = new RegExp(`^Competition Small2020: column ${column} of event "333" is missing or not a list$`);
    const without = smallCompetition();
    delete without.events[0][column];
    rejects(without, pattern);
    rejects(withEvent(0, { [column]: null }), pattern);
    rejects(withEvent(0, { [column]: '012' }), pattern);
    rejects(withEvent(0, { [column]: 3 }), pattern);
    rejects(withEvent(0, { [column]: { 0: 0, 1: 1, 2: 2, length: 3 } }), pattern);
    rejects(withEvent(0, { [column]: new Int32Array(3) }), pattern);
    rejects(withEvent(1, { [column]: undefined }), new RegExp(`^Competition Small2020: column ${column} of event "222" is missing or not a list$`));
  }
});

test('rejected: an event whose columns do not fit together, or that nobody took part in', () => {
  rejects(withEvent(1, { p: [], s: [], sr: [], a: [], ar: [], f: [] }), /^Competition Small2020: nobody is on the sheet of event "222"$/);
  rejects(withEvent(0, { p: [] }), /^Competition Small2020: nobody is on the sheet of event "333"$/);
  rejects(withEvent(0, { p: [0, 1, 2, 2] }), /^Competition Small2020: column p of event "333" lists 4 people, the file has 3$/);
  rejects(withEvent(1, { p: [0, 1, 2, 0, 1, 2] }), /^Competition Small2020: column p of event "222" lists 6 people, the file has 3$/);
  for (const column of COLUMNS.slice(1)) {
    rejects(withEvent(0, { [column]: [0, 0] }), new RegExp(`^Competition Small2020: column ${column} of event "333" has 2 numbers for 3 people$`));
    rejects(withEvent(0, { [column]: [0, 0, 0, 0] }), new RegExp(`^Competition Small2020: column ${column} of event "333" has 4 numbers for 3 people$`));
    rejects(withEvent(1, { [column]: [] }), new RegExp(`^Competition Small2020: column ${column} of event "222" has 0 numbers for 1 people$`));
  }
  rejects(withEvent(0, { p: [0, 1] }), /^Competition Small2020: column s of event "333" has 3 numbers for 2 people$/);
});

test('rejected: people of an event who are not people of the file, or not in ascending order', () => {
  for (const nothing of [3, 4, -1, 1.5, '2', null, undefined, NaN, Infinity, [2], true]) {
    rejects(withEntry(0, 'p', 2, nothing), /^Competition Small2020: entry 2 of event "333" points at an unknown person$/);
  }
  rejects(withEntry(0, 'p', 0, -1), /^Competition Small2020: entry 0 of event "333" points at an unknown person$/);
  rejects(withEntry(1, 'p', 0, 3), /^Competition Small2020: entry 0 of event "222" points at an unknown person$/);
  rejects(withEvent(0, { p: [0, 2, 1] }), /^Competition Small2020: the people of event "333" are not in ascending order \(entry 2\)$/);
  rejects(withEvent(0, { p: [1, 0, 2] }), /^Competition Small2020: the people of event "333" are not in ascending order \(entry 1\)$/);
  rejects(withEvent(0, { p: [1, 1, 2] }), /the people of event "333" are not in ascending order \(entry 1\)/);
  rejects(withEvent(0, { p: [0, 2, 2] }), /the people of event "333" are not in ascending order \(entry 2\)/);
  rejects(withEvent(0, { p: [2, 1, 0] }), /the people of event "333" are not in ascending order \(entry 1\)/);
});

test('rejected: results, ranks and places that are none', () => {
  const none = [-1, 1.5, '900', null, undefined, NaN, Infinity, [900], true, 2 ** 31, 2 ** 32 + 900, 1e300];
  for (const nothing of none) {
    rejects(withEntry(0, 's', 0, nothing), /^Competition Small2020: entry 0 of event "333" has no valid single$/);
    rejects(withEntry(0, 'sr', 1, nothing), /^Competition Small2020: entry 1 of event "333" has no valid rank for the single$/);
    rejects(withEntry(0, 'a', 0, nothing), /^Competition Small2020: entry 0 of event "333" has no valid average$/);
    rejects(withEntry(0, 'ar', 0, nothing), /^Competition Small2020: entry 0 of event "333" has no valid rank for the average$/);
    rejects(withEntry(0, 'f', 1, nothing), /^Competition Small2020: entry 1 of event "333" has no valid place$/);
    rejects(withEntry(1, 'f', 0, nothing), /^Competition Small2020: entry 0 of event "222" has no valid place$/);
    // People without a result are looked at all the same.
    rejects(withEntry(0, 's', 2, nothing), /^Competition Small2020: entry 2 of event "333" has no valid single$/);
    rejects(withEntry(0, 'ar', 2, nothing), /^Competition Small2020: entry 2 of event "333" has no valid rank for the average$/);
  }
  // The single is looked at before the average, and both before the place.
  const file = withEntry(0, 's', 1, -1);
  file.events[0].a[1] = -1;
  file.events[0].f[1] = -1;
  rejects(file, /entry 1 of event "333" has no valid single/);
  file.events[0].s[1] = 800;
  rejects(file, /entry 1 of event "333" has no valid average/);
  file.events[0].a[1] = 0;
  rejects(file, /entry 1 of event "333" has no valid place/);
  // The largest numbers there can be.
  const largest = withEvent(1, { s: [2147483647], sr: [2147483647], a: [2147483647], ar: [2147483647], f: [2147483647] });
  assert.deepEqual(brief(sheetOf(prepareCompetition(largest), '222', 'single')),
    [['2002BBBB01', 2147483647, 2147483647, 2147483647, 2147483647, 2147483647, 1, false]]);
  assert.equal(sheetOf(prepareCompetition(withEntry(0, 'f', 0, 0)), '333', 'average')[0].finished, 0);
});

test('rejected: a result without a rank, and a rank without a result', () => {
  rejects(withEntry(0, 'sr', 0, 0), /^Competition Small2020: entry 0 of event "333" has a single without a rank$/);
  rejects(withEntry(0, 'sr', 1, 0), /^Competition Small2020: entry 1 of event "333" has a single without a rank$/);
  rejects(withEntry(0, 'sr', 2, 5), /^Competition Small2020: entry 2 of event "333" has a rank without a single$/);
  rejects(withEntry(0, 's', 0, 0), /^Competition Small2020: entry 0 of event "333" has a rank without a single$/);
  rejects(withEntry(0, 'ar', 0, 0), /^Competition Small2020: entry 0 of event "333" has an average without a rank$/);
  rejects(withEntry(0, 'ar', 1, 3), /^Competition Small2020: entry 1 of event "333" has a rank without an average$/);
  rejects(withEntry(0, 'a', 0, 0), /^Competition Small2020: entry 0 of event "333" has a rank without an average$/);
  rejects(withEntry(0, 'a', 2, 1200), /^Competition Small2020: entry 2 of event "333" has an average without a rank$/);
  rejects(withEntry(1, 'ar', 0, 0), /^Competition Small2020: entry 0 of event "222" has an average without a rank$/);
});

test('rejected: world ranks that cannot all be true', () => {
  // Whoever is faster ranks better, and the same result has the same rank.
  rejects(withEvent(0, { s: [900, 900, 0], sr: [20, 21, 0] }),
    /^Competition Small2020: the ranks of the singles of event "333" contradict each other \(entries 0 and 1\)$/);
  rejects(withEvent(0, { s: [900, 800, 0], sr: [10, 20, 0] }),
    /^Competition Small2020: the ranks of the singles of event "333" contradict each other \(entries 1 and 0\)$/);
  rejects(withEvent(0, { s: [900, 800, 0], sr: [10, 10, 0] }), /the ranks of the singles of event "333" contradict each other \(entries 1 and 0\)/);
  rejects(withEvent(0, { s: [800, 900, 1000], sr: [5, 9, 9] }), /the ranks of the singles of event "333" contradict each other \(entries 1 and 2\)/);
  rejects(withEvent(0, { s: [800, 900, 1000], sr: [5, 9, 8] }), /the ranks of the singles of event "333" contradict each other \(entries 1 and 2\)/);
  // Two people with one result have two places between them: whoever comes next is at least two ranks behind.
  rejects(withEvent(0, { s: [800, 800, 900], sr: [10, 10, 11] }), /the ranks of the singles of event "333" contradict each other \(entries 1 and 2\)/);
  rejects(withEvent(0, { s: [900, 800, 800], sr: [11, 10, 10] }), /the ranks of the singles of event "333" contradict each other \(entries 2 and 0\)/);
  assert.equal(prepareCompetition(withEvent(0, { s: [800, 800, 900], sr: [10, 10, 12] })).events.length, 2);
  assert.equal(prepareCompetition(withEvent(0, { s: [800, 800, 800], sr: [10, 10, 10] })).events.length, 2);
  // The three best in the world, and three who could not be closer together further down.
  assert.equal(prepareCompetition(withEvent(0, { s: [700, 800, 900], sr: [1, 2, 3] })).events.length, 2);
  assert.equal(prepareCompetition(withEvent(0, { s: [900, 700, 800], sr: [43, 41, 42] })).events.length, 2);
  // The same for averages, on their own.
  rejects(withEvent(0, { a: [1000, 1000, 0], ar: [15, 16, 0] }),
    /^Competition Small2020: the ranks of the averages of event "333" contradict each other \(entries 0 and 1\)$/);
  rejects(withEvent(0, { a: [1000, 1100, 0], ar: [15, 15, 0] }), /the ranks of the averages of event "333" contradict each other \(entries 0 and 1\)/);
  rejects(withEvent(0, { a: [1000, 900, 1000], ar: [15, 14, 16] }), /the ranks of the averages of event "333" contradict each other \(entries 0 and 2\)/);
  assert.equal(prepareCompetition(withEvent(0, { a: [1000, 900, 1000], ar: [15, 14, 15] })).events.length, 2);
  // A rank says nothing about another event, or about the other kind of result.
  assert.equal(prepareCompetition(withEvent(1, { s: [300], sr: [1], a: [400], ar: [1] })).events.length, 2);
  assert.equal(prepareCompetition(withEvent(0, { s: [900, 800, 0], sr: [20, 10, 0], a: [1000, 1100, 0], ar: [1, 2, 0] })).events.length, 2);
});

test('rejected: somebody who took part in nothing', () => {
  rejects(withEvent(0, { p: [0, 1], s: [900, 800], sr: [20, 10], a: [1000, 0], ar: [15, 0], f: [2, 1] }),
    /^Competition Small2020: person "2003CCCC01" is on no sheet$/);
  const file = smallCompetition({ events: [smallCompetition().events[1]] });
  rejects(file, /^Competition Small2020: person "2001AAAA01" is on no sheet$/);
});

// ---------- files that mean harm, or have been harmed ----------

test('absurd sizes are turned down at once, without a walk through them', () => {
  // A list that claims a length without holding anything costs nothing to make - and must cost nothing to refuse.
  const hollow = (length) => {
    const list = [];
    list.length = length;
    return list;
  };
  const huge = 4294967295;
  const started = performance.now();
  rejectsIndex(smallIndex({ ids: hollow(huge) }), /^Competition index: column names has 3 entries for 4294967295 competitions$/);
  rejectsIndex(smallIndex({ names: hollow(huge) }), /^Competition index: column names has 4294967295 entries for 3 competitions$/);
  rejectsIndex(smallIndex({ people: hollow(huge) }), /column people has 4294967295 entries for 3 competitions/);
  const all = {};
  for (const column of ['ids', ...PER_COMPETITION]) all[column] = hollow(huge);
  rejectsIndex(smallIndex(all), /^Competition index: entry 0 has no usable competition id \(undefined\)$/);
  rejectsIndex(smallIndex({ events: hollow(huge) }), /^Competition index: event 0 has no id$/);
  rejectsIndex(smallIndex({ countries: hollow(huge) }), /^Competition index: country 0 has no id$/);
  rejectsIndex(smallIndex({ countryNames: hollow(huge) }), /column countryNames has 4294967295 entries for 2 countries/);
  rejectsIndex(smallIndex({ countryNames: hollow(2) }), /country "X" has no name/);
  rejects(smallCompetition({ persons: hollow(huge) }), /^Competition Small2020: person 0 is not an id, a name and a country$/);
  rejects(smallCompetition({ countries: hollow(huge) }), /^Competition Small2020: country 0 has no id$/);
  rejects(smallCompetition({ events: hollow(huge) }), /^Competition Small2020: event 0 is not a block of columns$/);
  rejects(withPerson(0, hollow(huge)), /person 0 is not an id, a name and a country/);
  rejects(withPerson(0, hollow(3)), /person 0 has no id/);
  rejects(withEvent(0, { p: hollow(huge) }), /^Competition Small2020: column p of event "333" lists 4294967295 people, the file has 3$/);
  for (const column of COLUMNS.slice(1)) {
    rejects(withEvent(0, { [column]: hollow(huge) }), new RegExp(`column ${column} of event "333" has 4294967295 numbers for 3 people`));
  }
  const block = { id: '333' };
  for (const column of COLUMNS) block[column] = hollow(3);
  rejects(smallCompetition({ events: [block] }), /entry 0 of event "333" points at an unknown person/);
  // Numbers that claim more than there is.
  rejectsIndex(smallIndexWith('people', 0, 1e308), /competition "Aa2001" has an invalid number of people/);
  rejectsIndex(smallIndexWith('ev', 0, 1e308), /competition "Aa2001" has no valid list of events/);
  rejectsIndex(smallIndexWith('country', 0, 2 ** 32), /competition "Aa2001" points at an unknown country/);
  rejects(withEntry(0, 'p', 0, 2 ** 32), /entry 0 of event "333" points at an unknown person/);
  rejects(withPerson(0, ['2001AAAA01', 'Ann', 2 ** 32]), /person "2001AAAA01" points at an unknown country/);
  // A great many events, each of them looked at once.
  const many = [];
  for (let e = 0; e < 200000; e++) many.push(`e${e}`);
  assert.equal(prepareIndex(smallIndex({ events: many })).events.length, 200000);
  many.push('e0');
  rejectsIndex(smallIndex({ events: many }), /event "e0" is listed twice/);
  assert.ok(performance.now() - started < 5000, 'refusing took far too long');
});

test('error messages stay short and run no code of the file', () => {
  const long = 'A'.repeat(100000);
  // An id is cut off after forty characters, wherever it appears.
  rejects(smallCompetition({ id: long, name: 7 }), /^Competition A{40}\.\.\.: the name is missing$/);
  rejects(smallCompetition({ id: 'A'.repeat(41), name: 7 }), /^Competition A{40}\.\.\.: the name is missing$/);
  rejects(smallCompetition({ id: 'A'.repeat(40), name: 7 }), /^Competition A{40}: the name is missing$/);
  rejects(smallCompetition({ id: `${long} ` }), /^Competition file: no usable competition id \("A{40}\.\.\."\)$/);
  rejectsIndex(smallIndex({ ids: [long, long, 'Cc2003'] }), /^Competition index: competition "A{40}\.\.\." is listed twice$/);
  rejectsIndex(smallIndex({ ids: [long, long.toLowerCase(), 'Cc2003'] }), /^Competition index: competitions "A{40}\.\.\." and "a{40}\.\.\." differ only/);
  rejectsIndex(smallIndexWith('ids', 1, `${long}!`), /^Competition index: entry 1 has no usable competition id \("A{40}\.\.\."\)$/);
  rejectsIndex(smallIndex({ countries: [long, long] }), /^Competition index: country "A{40}\.\.\." is listed twice$/);
  rejectsIndex(smallIndex({ events: [long, long, '333'] }), /^Competition index: event "A{40}\.\.\." is listed twice$/);
  rejects(withPerson(1, [`${long}B`, 'Bob', 7]), /^Competition Small2020: person "A{40}\.\.\." points at an unknown country$/);
  rejects(withEvent(0, { id: long, p: null }), /^Competition Small2020: column p of event "A{40}\.\.\." is missing or not a list$/);
  assert.throws(() => prepareCompetition(smallCompetition({ persons: [[`${long}B`, 'Ann', 0], [long, 'Bob', 1]] })), (error) => {
    assert.ok(error.message.length < 200);
    assert.match(error.message, /the persons are not in ascending order/);
    return true;
  });
  // A text is quoted the way JSON does it, so a message stays one line whatever the text holds.
  rejectsIndex(smallIndex({ countries: ['a"b\n', 'a"b\n'] }), /^Competition index: country "a\\"b\\n" is listed twice$/);
  rejectsIndex(smallIndexWith('ids', 0, 'a"b\n'), /^Competition index: entry 0 has no usable competition id \("a\\"b\\n"\)$/);
  rejects(smallCompetition({ id: 'a"b\n' }), /^Competition file: no usable competition id \("a\\"b\\n"\)$/);
  rejects(withEvent(1, { id: 'a"b\n', p: 7 }), /^Competition Small2020: column p of event "a\\"b\\n" is missing or not a list$/);

  const trap = {
    toString() { throw new Error('toString was called'); },
    valueOf() { throw new Error('valueOf was called'); },
    toJSON() { throw new Error('toJSON was called'); },
  };
  rejectsIndex(smallIndex({ schema: trap }), /^Competition index: data schema an object is not supported/);
  rejectsIndex(smallIndex({ schema: [2] }), /data schema a list is not supported/);
  rejectsIndex(smallIndex({ schema: null }), /data schema null is not supported/);
  rejectsIndex(smallIndex({ schema: true }), /data schema true is not supported/);
  rejectsIndex(smallIndex({ schema: Symbol('2') }), /data schema a symbol is not supported/);
  rejectsIndex(smallIndex({ schema: 2n }), /data schema a bigint is not supported/);
  rejectsIndex(smallIndex({ schema: () => 2 }), /data schema a function is not supported/);
  rejectsIndex(smallIndex({ schema: 'x'.repeat(41) }), /data schema "x{40}\.\.\." is not supported/);
  rejectsIndex(smallIndex({ schema: 'x'.repeat(40) }), /data schema "x{40}" is not supported/);
  rejectsIndex(smallIndexWith('events', 0, trap), /event 0 has no id/);
  rejectsIndex(smallIndexWith('countries', 1, trap), /country 1 has no id/);
  rejectsIndex(smallIndexWith('countryNames', 1, trap), /country "Y" has no name/);
  rejectsIndex(smallIndexWith('ids', 0, trap), /entry 0 has no usable competition id \(an object\)/);
  rejectsIndex(smallIndexWith('ids', 0, Symbol('Aa2001')), /entry 0 has no usable competition id \(a symbol\)/);
  rejectsIndex(smallIndexWith('names', 0, trap), /competition "Aa2001" has no name/);
  rejectsIndex(smallIndexWith('cities', 0, trap), /competition "Aa2001" has no city/);
  rejectsIndex(smallIndexWith('country', 0, trap), /competition "Aa2001" points at an unknown country/);
  rejectsIndex(smallIndexWith('start', 0, trap), /competition "Aa2001" has no valid first day/);
  rejectsIndex(smallIndexWith('end', 0, trap), /competition "Aa2001" has no valid last day/);
  rejectsIndex(smallIndexWith('ev', 0, trap), /competition "Aa2001" has no valid list of events/);
  rejectsIndex(smallIndexWith('people', 0, trap), /competition "Aa2001" has an invalid number of people/);
  rejects(smallCompetition({ schema: trap }), /^Competition Small2020: data schema an object is not supported/);
  rejects(smallCompetition({ id: trap }), /^Competition file: no usable competition id \(an object\)$/);
  rejects(smallCompetition({ name: trap }), /the name is missing/);
  rejects(smallCompetition({ city: trap }), /the city is missing/);
  rejects(smallCompetition({ country: trap }), /the country is missing/);
  rejects(smallCompetition({ countryName: trap }), /the name of the country is missing/);
  rejects(smallCompetition({ start: trap }), /no valid first day/);
  rejects(smallCompetition({ end: trap }), /no valid last day/);
  rejects(smallCompetition({ countries: ['X', trap] }), /country 1 has no id/);
  rejects(withPerson(0, trap), /person 0 is not an id, a name and a country/);
  rejects(withPerson(0, [trap, 'Ann', 0]), /person 0 has no id/);
  rejects(withPerson(0, ['2001AAAA01', trap, 0]), /person "2001AAAA01" has no name/);
  rejects(withPerson(0, ['2001AAAA01', 'Ann', trap]), /person "2001AAAA01" points at an unknown country/);
  rejects(smallCompetition({ events: [trap] }), /event 0 has no id/);
  rejects(withEvent(0, { id: trap }), /event 0 has no id/);
  rejects(withEntry(0, 'p', 0, trap), /entry 0 of event "333" points at an unknown person/);
  rejects(withEntry(0, 's', 0, trap), /entry 0 of event "333" has no valid single/);
  rejects(withEntry(0, 'sr', 0, trap), /entry 0 of event "333" has no valid rank for the single/);
  rejects(withEntry(0, 'a', 0, trap), /entry 0 of event "333" has no valid average/);
  rejects(withEntry(0, 'ar', 0, trap), /entry 0 of event "333" has no valid rank for the average/);
  rejects(withEntry(0, 'f', 0, trap), /entry 0 of event "333" has no valid place/);
  // The same goes for what the other functions are handed.
  const competition = prepareCompetition(smallCompetition());
  throwsWith(() => sheetOf(competition, '333', trap), /^Unexpected order an object /);
  throwsWith(() => sheetOf(competition, '333', 'x'.repeat(100000)), /^Unexpected order "x{40}\.\.\." \(expected "average" or "single"\)$/);
  assert.deepEqual(sheetOf(competition, trap, 'single'), []);
  const index = prepareIndex(smallIndex());
  assert.deepEqual(searchCompetitions(index, trap), [2, 1, 0]);
  assert.deepEqual(searchCompetitions(index, 'open', trap), []);
  assert.equal(positionOf(index, trap), -1);
  assert.equal(isCompetitionId(trap), false);
  assert.equal(defaultOrder(trap), 'average');
});

test('every part of a file is read exactly once', () => {
  // Whatever the checks have seen is what is used: a value that changes between two looks at it cannot slip through.
  const reads = new Map();
  const expected = [];
  // Counts every look at a list or an object, and notes what a single walk through it looks at.
  const counted = (target, label) => {
    if (Array.isArray(target)) expected.push(`${label}.length`);
    for (const key of Object.keys(target)) expected.push(`${label}.${key}`);
    return new Proxy(target, {
      get(object, key, receiver) {
        if (typeof key === 'string') reads.set(`${label}.${key}`, (reads.get(`${label}.${key}`) || 0) + 1);
        return Reflect.get(object, key, receiver);
      },
    });
  };
  const check = (what) => {
    assert.deepEqual(Array.from(reads).filter(([, count]) => count !== 1), [], what);
    assert.deepEqual(Array.from(reads.keys()).sort(), expected.slice().sort(), what);
    reads.clear();
    expected.length = 0;
  };

  const rawIndex = tinyIndex();
  for (const column of ['events', 'countries', 'countryNames', 'ids', ...PER_COMPETITION]) rawIndex[column] = counted(rawIndex[column], column);
  const index = prepareIndex(counted(rawIndex, 'file'));
  assert.equal(index.count, 14);
  assert.equal(expected.length, 12 + 5 + 6 + 6 + 8 * 14 + 11);
  check('the index');

  const rawCompetition = newest();
  rawCompetition.countries = counted(rawCompetition.countries, 'countries');
  rawCompetition.persons = counted(rawCompetition.persons.map((entry, i) => counted(entry, `persons[${i}]`)), 'persons');
  rawCompetition.events = counted(rawCompetition.events.map((block, e) => {
    for (const column of COLUMNS) block[column] = counted(block[column], `events[${e}].${column}`);
    return counted(block, `events[${e}]`);
  }), 'events');
  const competition = prepareCompetition(counted(rawCompetition, 'file'));
  assert.equal(competition.persons.length, 10);
  assert.equal(expected.length, 11 + 4 + 11 + 10 * 4 + 5 + 4 * 7 + 6 * (4 + 9 + 2 + 3 + 2));
  check('the competition');

  // A file that answers differently every time it is asked gets no second chance to.
  let asked = 0;
  const shifty = smallCompetition();
  Object.defineProperty(shifty, 'id', { get: () => (asked++ === 0 ? 'Small2020' : '../../elsewhere') });
  assert.equal(prepareCompetition(shifty).id, 'Small2020');
  assert.equal(asked, 1);
  asked = 0;
  const shiftyIndex = smallIndex();
  Object.defineProperty(shiftyIndex.ids, 1, { get: () => (asked++ === 0 ? 'Bb2002' : '../../elsewhere') });
  assert.equal(prepareIndex(shiftyIndex).competitions[1].id, 'Bb2002');
  assert.equal(asked, 1);
});

// ---------- made-up files against a slow and obvious calculation ----------

// A competition of up to nine people. Results come from a handful of values, so that many of them are
// the same; the ranks are those the results have in a small world of which the competition is a part.
function makeCompetition(random) {
  const names = ['Ann', 'Bob', 'ann', 'Ann', `${ch(0xC9)}va`, ch(0x20BB7), ch(0xFF21), '', 'Ann B'];
  const allCountries = ['X', 'Y', 'Z'];
  const personCount = random.int(1, 9);
  const people = [];
  for (let i = 0; i < personCount; i++) people.push({ id: `P${i}`, name: random.pick(names), country: random.pick(allCountries) });
  const countries = allCountries.filter((id) => people.some((person) => person.country === id));
  const events = ['333', '222', '333bf'].filter(() => random.next() < 0.6);
  if (events.length === 0) events.push('333');
  const taking = events.map(() => people.map(() => random.next() < 0.7));
  // Everybody takes part in something, and every event has somebody.
  people.forEach((person, i) => {
    if (!taking.some((list) => list[i])) random.pick(taking)[i] = true;
  });
  taking.forEach((list) => {
    if (!list.some(Boolean)) list[random.int(0, personCount - 1)] = true;
  });
  const blocks = events.map((id, e) => {
    const p = [];
    taking[e].forEach((takes, i) => {
      if (takes) p.push(i);
    });
    const s = p.map(() => random.pick([0, 0, 500, 600, 600, 700, 800]));
    const a = p.map((person, i) => (s[i] > 0 || random.next() < 0.15 ? random.pick([0, 0, 600, 700, 700, 900]) : 0));
    const world = { s: s.filter((value) => value > 0), a: a.filter((value) => value > 0) };
    for (let extra = random.int(0, 6); extra > 0; extra--) {
      world.s.push(random.pick([450, 500, 600, 650, 700, 800, 850]));
      world.a.push(random.pick([550, 600, 700, 800, 900, 950]));
    }
    const rank = (value, values) => (value === 0 ? 0 : 1 + values.filter((other) => other < value).length);
    return { id, p, s, sr: s.map((value) => rank(value, world.s)), a, ar: a.map((value) => rank(value, world.a)), f: p.map(() => random.int(0, 12)) };
  });
  return {
    schema: 2,
    id: 'Made2020',
    name: 'Made Up 2020',
    city: 'Nowhere',
    country: 'X',
    countryName: 'Xland',
    start: 18300,
    end: 18300,
    countries,
    persons: people.map((person) => [person.id, person.name, countries.indexOf(person.country)]),
    events: blocks,
  };
}

// The sheet of one event as the definition has it, without any cleverness: who belongs in front of whom is
// asked pair by pair, and a seed is one more than the number of people with better results.
function sheetNaively(file, block, by) {
  const rows = block.p.map((person, i) => ({
    id: file.persons[person][0],
    name: file.persons[person][1],
    country: file.countries[file.persons[person][2]],
    single: block.s[i],
    singleRank: block.sr[i],
    average: block.a[i],
    averageRank: block.ar[i],
    finished: block.f[i],
  }));
  const first = (row) => (by === 'average' ? row.average : row.single);
  const second = (row) => (by === 'average' ? row.single : row.average);
  // 0: has the result the sheet is ordered by; 1: has the other one only; 2: has neither.
  const group = (row) => {
    if (first(row) > 0) return 0;
    return second(row) > 0 ? 1 : 2;
  };
  // Negative when x has the better results, 0 when nothing in the results tells them apart.
  const results = (x, y) => {
    if (group(x) !== group(y)) return group(x) - group(y);
    if (group(x) === 2) return 0;
    if (group(x) === 1) return second(x) - second(y);
    if (first(x) !== first(y)) return first(x) - first(y);
    if (second(x) === second(y)) return 0;
    if (second(x) === 0) return 1;
    if (second(y) === 0) return -1;
    return second(x) - second(y);
  };
  const inFront = (x, y) => results(x, y) || byCodePoint(x.name, y.name) || byCodePoint(x.id, y.id);
  const ordered = [];
  for (const row of rows) {
    let at = 0;
    while (at < ordered.length && inFront(ordered[at], row) < 0) at++;
    ordered.splice(at, 0, row);
  }
  return ordered.map((row) => {
    const has = row.single > 0 || row.average > 0;
    const better = rows.filter((other) => results(other, row) < 0).length;
    const level = rows.filter((other) => other.single === row.single && other.average === row.average).length;
    return [row.id, row.name, row.country, row.single, row.singleRank, row.average, row.averageRank, row.finished, has ? better + 1 : 0,
      has && level > 1];
  });
}

test('sheets agree with a slow and obvious calculation on 500 made-up competitions', () => {
  const random = seeded(20261207);
  const seen = { shared: 0, without: 0, onlySingle: 0, onlyAverage: 0, differ: 0, sheets: 0 };
  for (let round = 0; round < 500; round++) {
    const file = makeCompetition(random);
    const label = `competition ${round}: ${JSON.stringify(file)}`;
    const competition = prepareCompetition(JSON.parse(JSON.stringify(file)));
    assert.deepEqual(competition.events, file.events.map((block) => block.id), label);
    for (const block of file.events) {
      const sheets = {};
      for (const by of ['average', 'single']) {
        const rows = sheetOf(competition, block.id, by);
        sheets[by] = rows.map((row) => row.person.id).join(' ');
        const got = rows.map((row) => [row.person.id, row.person.name, row.person.country, row.single, row.singleRank, row.average,
          row.averageRank, row.finished, row.seed, row.shared]);
        assert.deepEqual(got, sheetNaively(file, block, by), `${by} of ${block.id}, ${label}`);
        const summary = summaryOf(rows);
        assert.equal(summary.people, block.p.length, label);
        assert.equal(summary.countries, new Set(block.p.map((person) => file.persons[person][2])).size, label);
        assert.equal(summary.withoutResult, block.p.filter((person, i) => block.s[i] === 0 && block.a[i] === 0).length, label);
        seen.shared += rows.filter((row) => row.shared).length;
        seen.without += summary.withoutResult;
        seen.onlySingle += rows.filter((row) => row.single > 0 && row.average === 0).length;
        seen.onlyAverage += rows.filter((row) => row.single === 0 && row.average > 0).length;
      }
      seen.sheets++;
      if (sheets.average !== sheets.single) seen.differ++;
    }
  }
  // The made-up competitions have all of it: shared seeds, people without results, with one result only, orders that differ.
  for (const [what, count] of Object.entries(seen)) assert.ok(count > 50, `${what}: ${count}`);
});

// What the search compares, letter by letter instead of pattern by pattern: the words of a text.
const SPELLED_OUT = new Map([[0xDF, 'ss'], [0xE6, 'ae'], [0x153, 'oe'], [0xF8, 'o'], [0x142, 'l'], [0x111, 'd'], [0xF0, 'd'], [0xFE, 'th'],
  [0x127, 'h'], [0x131, 'i'], [0x259, 'e'], [0xBA, 'o'], [0xAA, 'a']]);
const LEFT_OUT = new Set([0x27, 0x2019, 0x2018, 0x2BC, 0x2BB, 0x60, 0xB4, 0x5F]);
function wordsNaively(text) {
  const words = [];
  let word = '';
  for (const character of text.toLowerCase().normalize('NFD')) {
    const code = character.codePointAt(0);
    if ((code >= 0x300 && code <= 0x36F) || LEFT_OUT.has(code)) continue;
    if (SPELLED_OUT.has(code)) {
      word += SPELLED_OUT.get(code);
    } else if (/^[\p{L}\p{N}\p{M}]$/u.test(character)) {
      word += character;
    } else if (word !== '') {
      words.push(word);
      word = '';
    }
  }
  if (word !== '') words.push(word);
  return words;
}

// The answer to a query as the description of the search has it, competition by competition and word by word.
function searchNaively(competitions, query) {
  const words = Array.from(new Set(wordsNaively(query)));
  const scored = [];
  competitions.forEach((competition, position) => {
    const id = competition.id.toLowerCase();
    const name = wordsNaively(competition.name);
    const others = [...wordsNaively(competition.city), ...wordsNaively(competition.country), ...wordsNaively(competition.countryName),
      String(yearOfDay(competition.start)), String(yearOfDay(competition.end))];
    let score = 0;
    for (const word of words) {
      if (id === word) score += 0;
      else if (id.startsWith(word) || (name.length > 0 && name[0].startsWith(word))) score += 1;
      else if ([...name, ...others].some((one) => one.startsWith(word))) score += 2;
      else if ([id, ...name, ...others].some((one) => one.includes(word))) score += 3;
      else return;
    }
    scored.push([score, position]);
  });
  return scored.sort((x, y) => x[0] - y[0] || y[1] - x[1]).map(([, position]) => position);
}

test('searches agree with a slow and obvious calculation on 150 made-up indexes', () => {
  const random = seeded(20261206);
  const pieces = ['a', 'b', 'ab', 'ba', 'c', 'A', 'B', ' ', ' ', '-', "'", ', ', ch(0xE9), ch(0x142), ch(0xDF), ch(0x130), `b${ch(0x301)}`, '1', '2',
    'o', ch(0x2019), ch(0x3054), '(', ch(0xF8)];
  const text = (most) => {
    let out = '';
    for (let k = random.int(0, most); k > 0; k--) out += random.pick(pieces);
    return out;
  };
  const allCountries = ['Ab', 'B a', 'Cote d_A', 'abba'];
  // What each of them is called: the same, other words, the same once it is folded, and the id inside something longer.
  const called = { Ab: 'Ab', 'B a': `Ba, ${ch(0xC9)}l B`, 'Cote d_A': `C${ch(0xF4)}te d${ch(0x2019)}A`, abba: 'The Isle of Abba (2a)' };
  const typed = ['a', 'b', 'c', 'ab', 'ba', 'aa', 'bb', '1', '2', 'A', 'B', ch(0xE9), "'", 'l', 'ss', 's', 'e', 'i', 'o', 'cote', 'da', 'd', '20',
    '200', '201', '2001', '2002', '2011', '2012', ch(0x3053), ch(0x3054), ch(0xDF), ch(0x141), 'th', 'el', 'isle', 'of', '2a'];
  let found = 0;
  let searches = 0;
  for (let round = 0; round < 150; round++) {
    const list = [];
    const taken = new Set();
    for (let size = random.int(0, 24); size > 0; size--) {
      let id = '';
      for (let k = random.int(1, 4); k > 0; k--) id += random.pick(['a', 'b', 'A', 'B', '1', '2', 'ab']);
      if (taken.has(id.toLowerCase())) continue;
      taken.add(id.toLowerCase());
      // Close to the turn of a year, so that competitions cross it.
      const start = day(random.pick([2001, 2002, 2011, 2012]), 12, 28) + random.int(0, 6);
      const country = random.pick(allCountries);
      list.push({ id, name: text(6), city: text(3), country, countryName: called[country], start, end: start + random.int(0, 3) });
    }
    list.sort((x, y) => x.start - y.start || x.end - y.end || byCodePoint(x.id, y.id));
    const countries = allCountries.filter((id) => list.some((one) => one.country === id));
    const index = prepareIndex({
      schema: 2,
      events: ['333'],
      countries,
      countryNames: countries.map((id) => called[id]),
      ids: list.map((one) => one.id),
      names: list.map((one) => one.name),
      cities: list.map((one) => one.city),
      country: list.map((one) => countries.indexOf(one.country)),
      start: list.map((one) => one.start),
      end: list.map((one) => one.end),
      ev: list.map(() => 1),
      people: list.map(() => 1),
    });
    for (let q = 0; q < 40; q++) {
      const words = [];
      for (let k = random.int(1, 3); k > 0; k--) {
        const kind = random.int(0, 9);
        if (kind === 0 && list.length > 0) words.push(random.pick(list).id);
        else if (kind === 1 && list.length > 0) words.push(random.pick(list).name);
        else if (kind === 2) words.push(text(3));
        else words.push(random.pick(typed) + (random.next() < 0.3 ? random.pick(typed) : ''));
      }
      const query = words.join(random.pick([' ', ' ', ', ', '-', '  ']));
      const label = `index ${round}, query ${JSON.stringify(query)}: ${JSON.stringify(list)}`;
      const expected = searchNaively(list, query);
      assert.deepEqual(searchCompetitions(index, query), expected, label);
      const limit = random.int(1, 6);
      assert.deepEqual(searchCompetitions(index, query, limit), expected.slice(0, limit), label);
      found += expected.length;
      searches++;
    }
  }
  assert.equal(searches, 6000);
  assert.ok(found > 6000, `the searches found too little to prove much: ${found}`);
});
