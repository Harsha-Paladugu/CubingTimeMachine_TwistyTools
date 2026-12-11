// Tests of js/core/history.js: what somebody did at their competitions, round by round.
//   node --test tests/history.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { historyUrl, unpack, prepareHistory, roundsOf, careerOf, visitsBy, eventsIn, podiumsOf } from '../js/core/history.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** What scripts/person_history.py does with one number. */
function pack(number) {
  let text = '';
  let left = number;
  while (left >= 32) {
    text += ALPHABET[32 + (left % 32)];
    left = Math.floor(left / 32);
  }
  return text + ALPHABET[left];
}
const text = (...numbers) => numbers.map(pack).join('');

const TABLES = {
  events: ['333', '222'],
  rounds: [['1', 'First round', 0], ['b', 'B Final', 0], ['f', 'Final', 1]],
  markers: ['', 'NR', 'WR'],
};
/** One round as the file has it: the event and the round as positions in TABLES, results as they are. */
const round = (event, type, place, best, average, marks) => [event * 32 + type * 2 + (marks ? 1 : 0), place, best + 2, average + 2, ...(marks || [])];

test('a number is written five bits to a character, the lowest first', () => {
  assert.deepEqual(unpack(''), []);
  assert.deepEqual(unpack('A'), [0]);
  assert.deepEqual(unpack('f'), [31]);
  assert.deepEqual(unpack('gB'), [32]);
  assert.deepEqual(unpack('_f'), [1023]);
  assert.deepEqual(unpack('ggB'), [1024]);
  assert.deepEqual(unpack('AfgB_fggB'), [0, 31, 32, 1023, 1024]);
  const numbers = [7, 1999999999, 2 ** 31 - 1, 0, 990036001, 33];
  assert.deepEqual(unpack(text(...numbers)), numbers);
});

test('a text that is not made of such numbers is refused', () => {
  assert.throws(() => unpack('A!'), /stands for nothing/);
  assert.throws(() => unpack('Aé'), /stands for nothing/);
  assert.throws(() => unpack('Ag'), /middle of a number/);
});

test('a file of rounds is read by the six characters of its people', () => {
  assert.equal(historyUrl('2009ZE', 'v1'), 'data/persons/2009ZE.history.json?v=v1');
  const file = prepareHistory({ schema: 2, persons: '2009ZE.history', competitions: 12, ids: ['2009ZEMD01', '2009ZEBR01'], rows: ['AB', ''] }, '2009ZE');
  assert.equal(file.competitions, 12);
  assert.deepEqual(Array.from(file.people), [['2009ZEMD01', 'AB'], ['2009ZEBR01', '']]);
  assert.throws(() => prepareHistory({ persons: '2009ZE', competitions: 1, ids: [], rows: [] }, '2009ZE'), /2009ZE\.history\.json/);
  assert.throws(() => prepareHistory({ persons: '2009ZE.history', competitions: 1, ids: ['2009ZEMD01'], rows: [] }, '2009ZE'), /not a file of rounds/);
  assert.throws(() => prepareHistory({ persons: '2009ZE.history', competitions: 1, ids: ['2009ZEMD01'], rows: [5] }, '2009ZE'), /the row of 2009ZEMD01/);
  assert.throws(() => prepareHistory(null, '2009ZE'), /not a file of rounds/);
});

test('the rounds of a text: competition by competition, with places, results and records', () => {
  const mine = text(
    5, 2, ...round(0, 0, 12, 1000, 1200), ...round(0, 2, 1, 900, -1, [2, 0]),
    4, 1, ...round(1, 2, 3, -2, 0),
  );
  assert.deepEqual(roundsOf(mine, TABLES), [
    { competition: 5, event: '333', round: '1', name: 'First round', final: false, place: 12, best: 1000, average: 1200, singleRecord: '', averageRecord: '' },
    { competition: 5, event: '333', round: 'f', name: 'Final', final: true, place: 1, best: 900, average: -1, singleRecord: 'WR', averageRecord: '' },
    { competition: 9, event: '222', round: 'f', name: 'Final', final: true, place: 3, best: -2, average: 0, singleRecord: '', averageRecord: '' },
  ]);
  assert.deepEqual(roundsOf('', TABLES), []);
  // A multi-blind result is a number of ten digits: it comes back as it was.
  assert.equal(roundsOf(text(0, 1, ...round(1, 0, 1, 1949900360, 0)), TABLES)[0].best, 1949900360);
});

test('a text that breaks off, or names what the data does not have, is refused', () => {
  assert.throws(() => roundsOf(text(5, 2, ...round(0, 0, 12, 1000, 1200)), TABLES), /middle of a round/);
  assert.throws(() => roundsOf(text(5, 1, ...round(0, 0, 12, 1000, 1200, [2])), TABLES), /middle of a round/);
  assert.throws(() => roundsOf(text(5, 1, ...round(2, 0, 12, 1000, 1200)), TABLES), /does not have/);
  assert.throws(() => roundsOf(text(5, 1, ...round(0, 3, 12, 1000, 1200)), TABLES), /does not have/);
});

// Four competitions; the list has them by their first day, and number 2 ends after number 3.
const COMPETITIONS = [
  { id: 'First2010', start: 100, end: 100 },
  { id: 'Second2010', start: 200, end: 201 },
  { id: 'Long2011', start: 300, end: 310 },
  { id: 'Short2011', start: 305, end: 305 },
];
const CAREER = text(
  0, 2, ...round(0, 0, 9, 1000, 1200), ...round(0, 2, 3, 900, -1),
  1, 2, ...round(0, 2, 2, 950, 1100), ...round(1, 2, 1, 300, 0),
  1, 1, ...round(0, 2, 1, 880, 1100),
  1, 2, ...round(0, 0, 4, 900, 1050), ...round(0, 1, 1, -1, -1),
);

test('a career follows the last days of the competitions and marks every personal best', () => {
  const visits = careerOf(roundsOf(CAREER, TABLES), COMPETITIONS);
  assert.deepEqual(visits.map((visit) => [visit.position, visit.competition.id, visit.rounds.length]),
    [[0, 'First2010', 2], [1, 'Second2010', 2], [3, 'Short2011', 2], [2, 'Long2011', 1]]);
  const marks = visits.flatMap((visit) => visit.rounds.map((item) => [item.event, item.best, item.singlePb, item.average, item.averagePb]));
  assert.deepEqual(marks, [
    ['333', 1000, true, 1200, true],          // the first result is a best
    ['333', 900, true, -1, false],            // a better single; a DNF is never one
    ['333', 950, false, 1100, true],
    ['222', 300, true, 0, false],             // another event counts for itself; no average, no best
    ['333', 900, false, 1050, true],          // as good as the best is not better
    ['333', -1, false, -1, false],
    ['333', 880, true, 1100, false],          // the competition that ended last comes last
  ]);
  assert.throws(() => careerOf(roundsOf(text(7, 1, ...round(0, 0, 1, 1000, 0)), TABLES), COMPETITIONS), /does not have/);
});

test('what counts by a day, the events of a career and its podiums', () => {
  const visits = careerOf(roundsOf(CAREER, TABLES), COMPETITIONS);
  assert.deepEqual(visitsBy(visits, 99), []);
  assert.deepEqual(visitsBy(visits, 305).map((visit) => visit.competition.id), ['First2010', 'Second2010', 'Short2011']);
  assert.equal(visitsBy(visits, 310).length, 4);
  assert.deepEqual(eventsIn(visits, ['222', '333', '444']), ['222', '333']);
  assert.deepEqual(eventsIn(visitsBy(visits, 100), ['222', '333', '444']), ['333']);
  // Finals only, and only with a result: the first place in the B final and the ninth in a first round are none.
  assert.deepEqual(podiumsOf(visits), [2, 1, 1]);
  assert.deepEqual(podiumsOf(visits, '333'), [1, 1, 1]);
  assert.deepEqual(podiumsOf(visits, '222'), [1, 0, 0]);
  assert.deepEqual(podiumsOf(visitsBy(visits, 100)), [0, 0, 1]);
  // A place on the podium without a result is not a medal.
  assert.deepEqual(podiumsOf(careerOf(roundsOf(text(0, 1, ...round(0, 2, 2, -1, -1)), TABLES), COMPETITIONS)), [0, 0, 0]);
});
