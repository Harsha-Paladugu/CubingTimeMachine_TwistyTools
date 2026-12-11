// Unit tests of js/core/input.js: what is typed into "Top" and into "Rank a result".
// Run with:  node --test tests/input.test.mjs
//
// This file is plain ASCII on purpose: characters outside ASCII are built from their code points
// (see `ch` below), so no editor or tool can change them by accident.

import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_TOP, readTop, readResult, resultHint } from '../js/core/input.js';
import { formatResult, decodeMulti } from '../js/core/format.js';

const ch = (...codePoints) => String.fromCodePoint(...codePoints);

test('the list size is read from what was typed', () => {
  assert.equal(DEFAULT_TOP, 100);
  assert.deepEqual(readTop('', 1000), { empty: true });
  assert.deepEqual(readTop('   ', 1000), { empty: true });
  assert.deepEqual(readTop(null, 1000), { empty: true });
  assert.deepEqual(readTop(undefined, 1000), { empty: true });
  assert.deepEqual(readTop('1', 1000), { n: 1 });
  assert.deepEqual(readTop('250', 1000), { n: 250 });
  for (const text of ['100', '0100', ' 100 ']) assert.deepEqual(readTop(text, 1000), { n: 100 }, text);
  // One number, written in the ways people write a thousand (the last two: a typographic apostrophe, a no-break space).
  for (const text of ['1000', '1,000', '1 000', '1.000', "1'000", '01000', `1${ch(0x2019)}000`, `1${ch(0xa0)}000`]) {
    assert.deepEqual(readTop(text, 1000), { n: 1000 }, text);
  }
  // A whole number outside the range is moved to the nearest end, however long it is.
  assert.deepEqual(readTop('0', 1000), { n: 1, moved: true });
  assert.deepEqual(readTop('000', 1000), { n: 1, moved: true });
  for (const text of ['1001', '5000', '99999', '2.500', '1,000,000', '1234567890', '9'.repeat(400)]) {
    assert.deepEqual(readTop(text, 1000), { n: 1000, moved: true }, text);
  }
  // Everything else is no list size. A mark between the digits counts only where it sets thousands apart.
  for (const text of ['2.5', '2,5', 'abc', '-5', '+5', '1e3', '1.5000', '1,00', '10 00', '1 0 0', '100.', ',100', '1,,000', '0x10']) {
    assert.deepEqual(readTop(text, 1000), { bad: true }, text);
  }
  // Data that only holds the standard lists: 1 to 100.
  assert.deepEqual(readTop('250', 100), { n: 100, moved: true });
  assert.deepEqual(readTop('100', 100), { n: 100 });
  assert.deepEqual(readTop('1,000', 100), { n: 100, moved: true });
});

test('a typed time is read like the WCA writes it', () => {
  const single = (text) => readResult(text, 'time', 'single');
  const average = (text) => readResult(text, 'time', 'average');
  const unreadable = { error: 'Type a time such as 7.50 or 1:23.45.' };
  assert.equal(single(''), null);
  assert.equal(single('   '), null);
  assert.equal(single(null), null);
  assert.deepEqual(single('7.50'), { value: 750, text: '7.50' });
  assert.deepEqual(single(' 7,5 '), { value: 750, text: '7.50' });
  assert.deepEqual(single('7'), { value: 700, text: '7.00' });
  assert.deepEqual(single('7.'), { value: 700, text: '7.00' });
  assert.deepEqual(single('.39'), { value: 39, text: '0.39' });
  assert.deepEqual(single('0.39'), { value: 39, text: '0.39' });
  // Seconds alone may be more than 59, and full stops may stand for colons.
  for (const text of ['83.45', '1:23.45', '1.23.45', ' 1 : 23.45 ']) assert.deepEqual(single(text), { value: 8345, text: '1:23.45' }, text);
  assert.deepEqual(single('1:23'), { value: 8300, text: '1:23.00' });
  assert.deepEqual(single('7.509'), { value: 750, text: '7.50' });               // a third decimal is cut off for a single
  assert.deepEqual(single('1:23.456'), { value: 8345, text: '1:23.45' });
  assert.deepEqual(single('12:05'), { value: 72500, text: '12:05.00' });
  assert.deepEqual(single('59:00'), { value: 354000, text: '59:00.00' });
  assert.deepEqual(single('75:00'), { value: 450000, text: '1:15:00.00' });
  for (const text of ['1:02:03.45', '1.02.03.45']) assert.deepEqual(single(text), { value: 372300, text: '1:02:03.00' }, text);
  assert.deepEqual(single('9:59.99'), { value: 59999, text: '9:59.99' });
  assert.deepEqual(single('10:00.49'), { value: 60000, text: '10:00.00' });      // whole seconds from ten minutes on
  assert.deepEqual(single('10:00.50'), { value: 60100, text: '10:01.00' });
  for (const text of ['1:2', '1:75', '1:60.00', '7..5', '7.5o', 'DNF', '0', '0.00', '.0', '123456', '1:', '12/13', '1:60:00', '-7.50', '1:23:4', '7.5.5']) {
    assert.deepEqual(single(text), unreadable, text);
  }
  assert.deepEqual(average('7.50'), { value: 750, text: '7.50' });
  assert.deepEqual(average('7.509'), { value: 751, text: '7.51' });              // and rounded for an average
  assert.deepEqual(average('7.505'), { value: 751, text: '7.51' });
  assert.deepEqual(average('7.504'), { value: 750, text: '7.50' });
  assert.deepEqual(average('7.995'), { value: 800, text: '8.00' });
  assert.deepEqual(average('59.999'), { value: 6000, text: '1:00.00' });
  assert.deepEqual(average('9:59.995'), { value: 60000, text: '10:00.00' });
  assert.deepEqual(average('1:02:03.45'), { value: 372300, text: '1:02:03.00' });
  assert.deepEqual(average('7.5o'), unreadable);
  assert.deepEqual(resultHint('time', 'single'), { placeholder: 'e.g. 7.50 or 1:23.45', inputmode: '', expected: unreadable.error });
  assert.deepEqual(resultHint('time', 'average'), resultHint('time', 'single'));
});

test('a typed number of moves', () => {
  const moves = (text) => readResult(text, 'number', 'single');
  const mean = (text) => readResult(text, 'number', 'average');
  const noMoves = { error: 'Type a whole number of moves such as 24.' };
  const noMean = { error: 'Type a number of moves such as 25.33.' };
  for (const text of ['24', '24.', '24.0', '24.00', ' 24 ', '024']) {
    assert.deepEqual(moves(text), { value: 24, text: '24' }, text);
    assert.deepEqual(mean(text), { value: 2400, text: '24.00' }, text);
  }
  for (const text of ['25.33', '25,33']) {
    assert.deepEqual(moves(text), noMoves, text);
    assert.deepEqual(mean(text), { value: 2533, text: '25.33' }, text);
  }
  assert.deepEqual(mean('25.3'), { value: 2530, text: '25.30' });
  assert.deepEqual(mean('19.67'), { value: 1967, text: '19.67' });
  for (const text of ['25.333', '.5', 'abc', '0', '0.00', '1000', '24..', '-24', '24 moves', 'DNF']) {
    assert.deepEqual(moves(text), noMoves, text);
    assert.deepEqual(mean(text), noMean, text);
  }
  assert.equal(moves(''), null);
  assert.equal(mean('  '), null);
  assert.deepEqual(resultHint('number', 'single'), { placeholder: 'moves, e.g. 24', inputmode: 'numeric', expected: noMoves.error });
  assert.deepEqual(resultHint('number', 'average'), { placeholder: 'moves, e.g. 25.33', inputmode: 'decimal', expected: noMean.error });
});

test('a typed multi-blind result', () => {
  const multi = (text) => readResult(text, 'multi', 'single');
  const noMulti = { error: 'Type cubes solved, cubes attempted and the time, such as 12/13 58:21.' };
  for (const text of ['12/13 58:21', '12 / 13 58:21', '12 / 13  58:21', '12/13 in 58:21', '12/13 IN 58:21', ' 12/13 58:21 ']) {
    assert.deepEqual(multi(text), { value: 880350101, text: '12/13 58:21' }, text);
  }
  assert.deepEqual(decodeMulti(880350101), { solved: 12, attempted: 13, missed: 1, points: 11, seconds: 3501 });
  assert.deepEqual(multi('60/60 59:30'), { value: 390357000, text: '60/60 59:30' });
  assert.deepEqual(multi('2/2 1:30'), { value: 970009000, text: '2/2 1:30' });
  assert.deepEqual(multi('2/2 0:45'), { value: 970004500, text: '2/2 0:45' });
  assert.deepEqual(multi('12/13 1:00:00'), { value: 880360001, text: '12/13 1:00:00' });
  assert.deepEqual(multi('12/13 60:00'), { value: 880360001, text: '12/13 1:00:00' });
  assert.deepEqual(multi('2/4 20:00'), { value: 990120002, text: '2/4 20:00' });           // exactly half is enough
  // What the WCA would not count gets a sentence of its own.
  assert.deepEqual(multi('5/12 58:21'), { error: '5/12 would not count: at least half of the cubes, and at least two, have to be solved.' });
  assert.deepEqual(multi('1/2 10:00'), { error: '1/2 would not count: at least half of the cubes, and at least two, have to be solved.' });
  assert.deepEqual(multi('0/3 10:00'), { error: '0/3 would not count: at least half of the cubes, and at least two, have to be solved.' });
  for (const text of ['13/12 58:21', '12/13', '5/12', '12/13 58:61', '12/13 1:75:00', '12/13 58', '12/13 0:00', '1/1 5:00', '58:21', 'abc', '12/13 58:21.50']) {
    assert.deepEqual(multi(text), noMulti, text);
  }
  assert.equal(multi(''), null);
  assert.deepEqual(resultHint('multi', 'single'), { placeholder: 'e.g. 12/13 58:21', inputmode: '', expected: noMulti.error });
});

test('every result that can be read is spelled so that it reads back as the same result', () => {
  const same = (value, format, kind) => {
    const text = formatResult(value, format, kind);
    const back = readResult(text, format, kind);
    if (!back || back.value !== value || back.text !== text) assert.fail(`${format} ${kind} ${value} is spelled "${text}", which reads as ${JSON.stringify(back)}`);
  };
  for (const kind of ['single', 'average']) {
    // Times: every value below ten minutes; from there on whole seconds (the reader returns no others), up to the longest it takes.
    for (let value = 1; value < 60000; value++) same(value, 'time', kind);
    for (let seconds = 600; seconds <= 359999; seconds += seconds < 4000 ? 1 : 997) same(seconds * 100, 'time', kind);
    same(359999 * 100, 'time', kind);
  }
  for (let moves = 1; moves <= 999; moves++) same(moves, 'number', 'single');
  for (let mean = 1; mean <= 99999; mean++) same(mean, 'number', 'average');
  for (let attempted = 2; attempted <= 99; attempted++) {
    for (let solved = Math.max(2, Math.ceil(attempted / 2)); solved <= attempted; solved++) {
      for (const seconds of [1, 59, 60, 3501, 3599, 3600, 3661, 35999, 99998]) {
        // Typed in minutes and seconds as long as the minutes have three digits, with hours beyond that.
        const two = (n) => String(n).padStart(2, '0');
        const minutes = Math.floor(seconds / 60);
        const time = minutes < 1000 ? `${minutes}:${two(seconds % 60)}` : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(seconds % 60)}`;
        const typed = readResult(`${solved}/${attempted} ${time}`, 'multi', 'single');
        assert.deepEqual(decodeMulti(typed.value), { solved, attempted, missed: attempted - solved, points: 2 * solved - attempted, seconds });
        same(typed.value, 'multi', 'single');
      }
    }
  }
});

test('whatever is typed, the result that is read from it is one that reads back as itself', () => {
  // Pieces of typed text, put together in every way: most of the combinations are nonsense, and what is left
  // covers every shape the readers know. No text may be read into a value whose own spelling reads differently.
  const pieces = ['', '0', '7', '07', '59', '60', '75', '123', '599', '600', '99999', '.', ':', ',', '/', ' ', '5', '50', '505', '999', '00', 'in '];
  const formats = [['time', 'single'], ['time', 'average'], ['number', 'single'], ['number', 'average'], ['multi', 'single']];
  let read = 0;
  for (const a of pieces) {
    for (const b of pieces) {
      for (const c of pieces) {
        for (const d of ['', '5', '50', '505', ':00', '.99', ' 1:00', ' 59:59']) {
          const text = a + b + c + d;
          for (const [format, kind] of formats) {
            const result = readResult(text, format, kind);
            if (!result || result.error) continue;
            read++;
            assert.ok(Number.isInteger(result.value) && result.value > 0 && result.value < 2147483647, `"${text}" as ${format} ${kind}: ${result.value}`);
            assert.deepEqual(readResult(result.text, format, kind), result, `"${text}" as ${format} ${kind}`);
          }
        }
      }
    }
  }
  assert.ok(read > 5000, `only ${read} of the texts were read`);
});
