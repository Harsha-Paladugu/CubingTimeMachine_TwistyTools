// Tests of js/core/history.js: what somebody did at their competitions, round by round, and the solves of
// those rounds.
//   node --test tests/history.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import {
  historyUrl, solvesUrl, staleError, unpack, prepareHistory, roundsOf, prepareSolves, withSolves, careerOf, careerFrom,
  visitsBy, eventsIn, podiumsOf,
} from '../js/core/history.js';
import { attemptOf } from '../js/core/columns.js';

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

test('a career follows the last days of the competitions and marks every personal best and first result', () => {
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
  // The first successful result of an event is marked as that as well, single and average apart.
  const firsts = (career) => career.flatMap((visit) => visit.rounds.map((item) => [item.singleFirst, item.averageFirst]));
  assert.deepEqual(firsts(visits), [[true, true], [false, false], [false, false], [true, false], [false, false], [false, false], [false, false]]);
  // It may come after rounds without a result, and the first average later than the first single. A result
  // that only equals the best is neither a first one nor a best.
  const late = careerOf(roundsOf(text(
    0, 2, ...round(0, 0, 9, -1, -1), ...round(0, 2, 3, 1000, -1),
    1, 2, ...round(0, 0, 2, 1100, 1300), ...round(0, 2, 1, 1000, 1300),
  ), TABLES), COMPETITIONS);
  assert.deepEqual(firsts(late), [[false, false], [true, false], [false, true], [false, false]]);
  assert.deepEqual(late.flatMap((visit) => visit.rounds.map((item) => [item.singlePb, item.averagePb])),
    [[false, false], [true, false], [false, true], [false, false]]);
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

test('an attempt comes back from what the files write of it', () => {
  assert.deepEqual([0, 1, 2].map((coded) => attemptOf(coded, 500)), [0, -1, -2]);       // none, DNF, DNS
  assert.ok(Object.is(attemptOf(0, 500), 0));               // and not -0, which a list would not take for 0
  // A solved attempt by its distance from the best single of the row: twice it, or twice its negative less one.
  assert.deepEqual([3, 5, 203, 4, 22].map((coded) => attemptOf(coded, 500)), [500, 501, 600, 499, 490]);
  assert.equal(attemptOf(3 + 2 * 451, -1), 450);            // whatever the row has for a best
  assert.equal(attemptOf(3 + 2 * 90000003, 890360000), 980360003);
  // The files have 32 bits for it; a typed array shows the upper half of them as negative numbers.
  assert.equal(attemptOf(Int32Array.of(3 + 2 * 1100000000)[0], 100), 1100000100);
});

/** One column as scripts/stat_columns.py writes it: its numbers as bytes (a JSON value as its text), packed with zlib. */
function piece(type, code, values) {
  if (type === 'json') return deflateSync(Buffer.from(JSON.stringify(values), 'utf8'), { level: 6 });
  let numbers = Array.from(values);
  let width = { u8: 1, u16: 2, i32: 4 }[type];
  if (code === 'delta') {       // the difference from the number before: twice it, or twice its negative less one
    numbers = numbers.map((value, at) => {
      const step = (value - (at ? values[at - 1] : 0)) | 0;
      return (step << 1) ^ (step >> 31);
    });
    width = 4;
  }
  const raw = Buffer.alloc(width * numbers.length);
  numbers.forEach((number, at) => {
    // Plain: the bytes of a number side by side. Else the lowest byte of every number, then the second, and so on.
    for (let byte = 0; byte < width; byte++) raw[code === 'plain' ? at * width + byte : byte * numbers.length + at] = (number >>> (8 * byte)) & 255;
  });
  return deflateSync(raw, { level: 6 });
}

/** A file as scripts/stat_columns.py writes it: `columns` are [name, type, code, values], in the order of the file. */
function container(name, columns) {
  const pieces = columns.map(([, type, code, values]) => piece(type, code, values));
  const head = { schema: 2, stats: name, columns: columns.map(([column, type, code, values], at) => (
    { name: column, type, code, count: values.length ?? 0, bytes: pieces[at].length })) };
  const file = Buffer.concat([Buffer.from(`${JSON.stringify(head)}\n`, 'utf8'), ...pieces]);
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
}

/** The attempts of a row as a file of solves writes them: `best` is the best single of the row. */
const written = (attempts, best) => attempts.map((value) => {
  const far = value - best;
  return value > 0 ? 3 + (far < 0 ? -2 * far - 1 : 2 * far) : -value;
});

// Three people share a file: Ann has three rounds at two competitions, Ben has none and Cal two.
const ANN = '2009ZEAN01';
const BEN = '2009ZEBE01';
const CAL = '2009ZECA01';
const SOLVED = {
  schema: 2,
  persons: '2009ZE.history',
  competitions: 4,
  ids: [ANN, BEN, CAL],
  rows: [
    text(0, 2, ...round(0, 0, 9, 1000, 1200), ...round(0, 2, 3, 900, -1), 1, 1, ...round(1, 2, 1, 500, 0)),
    '',
    text(2, 1, ...round(1, 2, 2, 610, 0), 1, 1, ...round(0, 0, 4, -1, -1)),
  ],
};
// The file of their solves has a row per round, in the order of those texts: its first five attempts, here with
// the best single they are written from. Ann's final of 2x2x2 was held head to head and took seven attempts,
// 5.00 and a DNF after these five; Cal's took three.
// The last row is Cal's other round, which was no such final. The file counts two more DNFs for it than these
// five show: the totals go by the row of the file, and that is another number than the round has among Cal's.
const ROWS = [
  [[1000, 1300, 1150, 1250, 1200], 1000],
  [[900, -1, -1, 1100, -2], 900],
  [[600, -1, 700, 650, 620], 500],
  [[610, 620, 630, 0, 0], 610],
  [[-1, -1, -2, -2, -2], -1],
];
const solvesColumns = () => [
  ['from', 'i32', 'delta', [0, 3, 3, 5]],
  ['attempts', 'i32', 'planes', ROWS.flatMap(([attempts, best]) => written(attempts, best))],
  ['apart', 'u8', 'plain', [0, 0, 1, 1, 0]],
  ['more', 'json', 'plain', [[2, 5, 2], [4, 0, 4]]],
];
/** That file. `changed` gives other columns for some of its own, { name: [type, code, values] }, or null to leave one out. */
const solvesFile = (changed = {}) => container('2009ZE.solves', solvesColumns()
  .filter(([name]) => changed[name] !== null)
  .map((column) => (changed[column[0]] ? [column[0], ...changed[column[0]]] : column)));
const STALE = { stale: true, message: 'The data was updated. Reload the page.' };

test('the solves of a file are set on the rounds of its people', async () => {
  assert.equal(solvesUrl('2009ZE', 'v1'), 'data/persons/2009ZE.solves.bin?v=v1');
  const file = prepareHistory(SOLVED, '2009ZE');
  const solves = await prepareSolves(solvesFile(), '2009ZE', file);
  assert.equal(solves.rows, 5);
  assert.deepEqual(Array.from(solves.people), [[ANN, 0], [BEN, 1], [CAL, 2]]);
  assert.deepEqual([...solves.from], [0, 3, 3, 5]);
  assert.ok(solves.attempts instanceof Int32Array && solves.attempts.length === 25);
  assert.deepEqual([...solves.attempts.subarray(10, 15)], [203, 1, 403, 303, 243]);        // as the file writes them
  assert.deepEqual([...solves.apart], [0, 0, 1, 1, 0]);
  assert.deepEqual(Array.from(solves.more), [[2, [5, 2]], [4, [0, 4]]]);
  const rounds = roundsOf(file.people.get(ANN), TABLES);
  assert.equal(withSolves(rounds, solves, ANN), rounds);
  assert.deepEqual(rounds.map((item) => [item.attempts, item.solved, item.dnf, item.apart]), [
    [[1000, 1300, 1150, 1250, 1200], 5, 0, false],
    [[900, -1, -1, 1100, -2], 2, 2, false],             // a DNS is neither solved nor a DNF
    [[600, -1, 700, 650, 620], 5, 2, true],             // all seven attempts are counted, five of them are there
  ]);
  assert.ok(Array.isArray(rounds[0].attempts) && !rounds[2].attempts.includes(rounds[2].best));     // 5.00 came later
  // Somebody without rounds, and somebody the file does not have.
  assert.deepEqual(withSolves([], solves, BEN), []);
  assert.deepEqual(withSolves([], solves, '2009ZEXX01'), []);
  // The rows go by the order of the text, whatever order a career has put the competitions in.
  const later = roundsOf(file.people.get(CAL), TABLES);
  const visits = careerOf(later, COMPETITIONS);
  withSolves(later, solves, CAL);
  assert.deepEqual(visits.map((visit) => [visit.competition.id, ...visit.rounds.map((item) => [item.attempts, item.solved, item.dnf, item.apart])]), [
    ['Short2011', [[-1, -1, -2, -2, -2], 0, 4, false]],           // row 4 of the file and Cal's second round: four DNFs
    ['Long2011', [[610, 620, 630, 0, 0], 3, 0, true]],            // head to head in three attempts: nothing beyond the fifth
  ]);
  // A file of people who all have no rounds still has its four columns.
  const idle = prepareHistory({ ...SOLVED, ids: [BEN], rows: [''] }, '2009ZE');
  const empty = await prepareSolves(solvesFile({ from: ['i32', 'delta', [0, 0]], attempts: ['i32', 'planes', []],
    apart: ['u8', 'plain', []], more: ['json', 'plain', []] }), '2009ZE', idle);
  assert.deepEqual([empty.rows, [...empty.from], empty.attempts.length, empty.apart.length, empty.more.size], [0, [0, 0], 0, 0, 0]);
  assert.deepEqual(withSolves([], empty, BEN), []);
});

test('a file of solves of another build, or with other content, is refused', async () => {
  const file = prepareHistory(SOLVED, '2009ZE');
  assert.ok(staleError() instanceof Error);
  assert.throws(() => { throw staleError(); }, STALE);
  // Another number of people than the file of rounds has: the two are of different builds.
  const fewer = prepareHistory({ ...SOLVED, ids: SOLVED.ids.slice(0, 2), rows: SOLVED.rows.slice(0, 2) }, '2009ZE');
  await assert.rejects(prepareSolves(solvesFile(), '2009ZE', fewer), STALE);
  // Another number of rounds than somebody's text has: the same, and nothing is set on any round.
  const solves = await prepareSolves(solvesFile(), '2009ZE', file);
  const rounds = roundsOf(file.people.get(ANN), TABLES);
  for (const other of [rounds.slice(1), [...rounds, rounds[0]], []]) assert.throws(() => withSolves(other, solves, ANN), STALE);
  assert.throws(() => withSolves(rounds, solves, BEN), STALE);
  assert.throws(() => withSolves(rounds, solves, '2009ZEXX01'), STALE);
  assert.ok(rounds.every((item) => !('attempts' in item || 'solved' in item || 'dnf' in item || 'apart' in item)));

  const wrong = /Unexpected content in the file 2009ZE\.solves\.bin \(not a file of solves\)/;
  const broken = [
    // A column is missing, or of another kind.
    { from: null }, { attempts: null }, { apart: null }, { more: null },
    { from: ['u16', 'planes', [0, 3, 3, 5]] }, { attempts: ['u16', 'planes', new Array(25).fill(3)] },
    { apart: ['i32', 'planes', [0, 0, 1, 1, 0]] }, { more: ['json', 'plain', {}] }, { more: ['json', 'plain', 7] },
    { more: ['json', 'plain', '[[2,5,2]]'] },
    // Where the rounds of each person begin: at 0, never before those of the person before, and up to the last row.
    { from: ['i32', 'delta', [1, 3, 3, 5]] }, { from: ['i32', 'delta', [0, 3, 2, 5]] }, { from: ['i32', 'delta', [0, 3, 3, 4]] },
    { from: ['i32', 'delta', [0, 3, 3, 6]] },
    // Five attempts to a row.
    { attempts: ['i32', 'planes', new Array(24).fill(3)] }, { attempts: ['i32', 'planes', new Array(30).fill(3)] },
    { apart: ['u8', 'plain', [0, 0, 1, 1]] },
    // The rows with more attempts: [row, solved, DNFs] in whole numbers from 0 on, each row once, in ascending
    // order, and a row that the file has.
    ...[[[2, 5]], [[2, 5, 2, 0]], [[2, 5, -1]], [[2, 5.5, 2]], [['2', 5, 2]], [[-1, 5, 2]], [[5, 5, 2]], [[2, 5, 2], [2, 1, 0]],
      [[3, 1, 0], [2, 5, 2]], [7], [null]].map((more) => ({ more: ['json', 'plain', more] })),
  ];
  for (const changed of broken) await assert.rejects(prepareSolves(solvesFile(changed), '2009ZE', file), wrong, JSON.stringify(changed));
  // The kinds of the columns are looked at first, then the number of people, then the rest.
  await assert.rejects(prepareSolves(solvesFile({ apart: ['i32', 'planes', [0, 0, 1, 1, 0]] }), '2009ZE', fewer), wrong);
  await assert.rejects(prepareSolves(solvesFile({ from: ['i32', 'delta', [1, 3, 3, 5]] }), '2009ZE', fewer), STALE);
  // What is no such file at all, js/core/columns.js refuses under the name it was asked for.
  await assert.rejects(prepareSolves(container('2009ZF.solves', solvesColumns()), '2009ZE', file),
    /Unexpected content in the file 2009ZE\.solves\.bin \(not this file\)/);
  for (const bytes of [solvesFile().slice(0, 60), solvesFile().slice(0, -1), new ArrayBuffer(0)]) {
    await assert.rejects(prepareSolves(bytes, '2009ZE', file), /Unexpected content in the file 2009ZE\.solves\.bin/);
  }
});

test('a career is put together from the files of one build, with the solves where they can be read', async () => {
  const file = prepareHistory(SOLVED, '2009ZE');
  const index = { count: COMPETITIONS.length, competitions: COMPETITIONS };
  const career = await careerFrom(ANN, '2009ZE', file, index, TABLES, solvesFile());
  assert.equal(career.solves, true);
  assert.deepEqual(career.visits.map((visit) => [visit.competition.id, ...visit.rounds.map((item) => [item.singlePb, item.solved])]),
    [['First2010', [true, 5], [true, 2]], ['Second2010', [true, 5]]]);
  assert.deepEqual(career.visits,
    careerOf(withSolves(roundsOf(file.people.get(ANN), TABLES), await prepareSolves(solvesFile(), '2009ZE', file), ANN), COMPETITIONS));
  // Without the file of solves - the data has none, or it could not be fetched - and with one that cannot be
  // read, the career is there all the same, and its rounds say nothing of their solves.
  const bare = careerOf(roundsOf(file.people.get(ANN), TABLES), COMPETITIONS);
  assert.ok(!('attempts' in bare[0].rounds[0]));
  for (const bytes of [null, new ArrayBuffer(0), solvesFile().slice(0, 60), solvesFile({ more: null }), solvesFile({ from: ['i32', 'delta', [0, 3, 3, 4]] })]) {
    assert.deepEqual(await careerFrom(ANN, '2009ZE', file, index, TABLES, bytes), { visits: bare, solves: false });
  }
  // Somebody without rounds, in the file or not: no visits, and no solves are missing.
  assert.deepEqual(await careerFrom(BEN, '2009ZE', file, index, TABLES, solvesFile()), { visits: [], solves: true });
  assert.deepEqual(await careerFrom('2009ZEXX01', '2009ZE', file, index, TABLES, solvesFile()), { visits: [], solves: true });
  assert.deepEqual(await careerFrom(BEN, '2009ZE', file, index, TABLES, null), { visits: [], solves: false });
  // Files of different builds are refused: another list of competitions, other people, other rounds.
  await assert.rejects(careerFrom(ANN, '2009ZE', file, { ...index, count: 5 }, TABLES, solvesFile()), STALE);
  await assert.rejects(careerFrom(ANN, '2009ZE', file, { ...index, count: 5 }, TABLES, null), STALE);
  const fewer = prepareHistory({ ...SOLVED, ids: SOLVED.ids.slice(0, 2), rows: SOLVED.rows.slice(0, 2) }, '2009ZE');
  await assert.rejects(careerFrom(ANN, '2009ZE', fewer, index, TABLES, solvesFile()), STALE);
  await assert.rejects(careerFrom(ANN, '2009ZE', file, index, TABLES, solvesFile({ from: ['i32', 'delta', [0, 2, 3, 5]] })), STALE);
});
