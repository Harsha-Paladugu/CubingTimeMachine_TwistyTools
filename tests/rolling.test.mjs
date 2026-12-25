// Tests of js/core/rolling.js: averages of many consecutive attempts, on one career worked out by hand.
//   node --test tests/rolling.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { DNF, ROLLING_SIZES, dropped, bestWindow, scaleOf, averageOf, lineOf, visitOf, rollingOf, bestIn } from '../js/core/rolling.js';

const round = (event, attempts, apart = false) => ({ event, attempts, apart });
// A competition lasts one day unless it is given a first day of its own.
const visit = (position, id, end, rounds, start = end) => ({ position, competition: { id, start, end }, rounds });

// Four competitions, each with its last day: what it adds counts from then on. C began on day 295, the others
// lasted one day. In 3x3x3 the attempts in a row are
//   A (day 100)   10.00 11.00 12.00 13.00 14.00 | 9.00 DNF 10.00 11.00 10.00
//   B (day 200)   none: its final was held head to head
//   S (day 250)   none: two attempts that were not started
//   C (day 300)   9.50 8.00 (DNS) 9.00 8.50
const A = visit(0, 'A', 100, [
  round('333', [1000, 1100, 1200, 1300, 1400]), round('222', [300, 300, 300, 300, 300]), round('333', [900, -1, 1000, 1100, 1000]),
  round('333bf', [-1, 100, -1, 0, 0]), round('333bf', [200, -1, 300, 0, 0]), round('333fm', [30, 28, 35, 0, 0]),
]);
const B = visit(1, 'B', 200, [round('333', [500, 500, 500, 500, 500], true), round('222', [200, 200, 200, 200, 200])]);
const S = visit(2, 'S', 250, [round('333', [-2, -2, 0, 0, 0])]);
const C = visit(3, 'C', 300, [round('333', [950, 800, -2, 900, 850]), round('333fm', [27, 30, 29, 0, 0]), round('333fm', [25, 24, 0, 0, 0])], 295);
const CAREER = [A, B, S, C];
const LINE = [1000, 1100, 1200, 1300, 1400, 900, DNF, 1000, 1100, 1000, 950, 800, 900, 850];

const NONE = { value: 0, start: -1, from: null, to: null };

test('what an average of n is made of: how many attempts are dropped, and the result of the others', () => {
  assert.deepEqual([5, 12, 20, 21, 25, 50, 100].map(dropped), [1, 1, 1, 2, 2, 3, 5]);
  assert.equal(averageOf(3100, 5, 1), 1033);
  assert.equal(averageOf(3101, 5, 1), 1034);
  assert.equal(averageOf(81, 5, 100), 2700);                  // moves: the average is written in hundredths
  assert.equal(averageOf(180150, 5, 1), 60050);
  assert.deepEqual(['time', 'number'].map(scaleOf), [1, 100]);
  assert.deepEqual(ROLLING_SIZES, [12, 50, 100]);
  assert.equal(DNF, 0x40000000);
});

test('the line of an event: attempt after attempt, a DNF kept, a DNS and a head-to-head final passed over', () => {
  const line = lineOf(CAREER, '333');
  assert.ok(line.solves instanceof Int32Array && line.ends instanceof Int32Array);
  assert.deepEqual([...line.solves], LINE);
  assert.deepEqual(line.visits, [A, C]);                      // B and S added no attempt
  assert.deepEqual([...line.ends], [10, 14]);
  assert.deepEqual([0, 9, 10, 13].map((i) => visitOf(line, i)), [A, A, C, C]);
  // By a day: what the competitions that were over by then added.
  assert.deepEqual([...lineOf(CAREER, '333', 250).solves], LINE.slice(0, 10));
  assert.deepEqual(lineOf(CAREER, '333', 250).visits, [A]);
  assert.deepEqual([lineOf(CAREER, '333', 300).solves.length, lineOf(CAREER, '333', 99).solves.length], [14, 0]);
  // C began on day 295 and ended on day 300: before its last day it adds nothing.
  assert.equal(lineOf(CAREER, '333', 299).solves.length, 10);
  assert.deepEqual([...lineOf(CAREER, '222').solves], [300, 300, 300, 300, 300, 200, 200, 200, 200, 200]);
  assert.deepEqual(lineOf(CAREER, '444'), { solves: new Int32Array(0), visits: [], ends: new Int32Array(0) });
  // The visits are taken in the order they are given in.
  assert.deepEqual([...lineOf([C, A], '333').ends], [4, 14]);
  // Without the solves of a round of the event there is no line - of that event, by that day.
  const bare = [A, visit(4, 'D', 400, [{ event: '333' }])];
  assert.throws(() => lineOf(bare, '333'), { message: 'A round has no attempts' });
  assert.deepEqual([lineOf(bare, '222').solves.length, lineOf(bare, '333', 399).solves.length], [5, 10]);
});

test('the best and the latest averages of a line, and the latest after every competition', () => {
  const line = lineOf(CAREER, '333');
  const [five, twelve, fifty] = rollingOf(line, [5, 12, 50], 1);
  assert.deepEqual([five.n, twelve.n, fifty.n], [5, 12, 50]);
  // Five: 10.00 9.50 8.00 9.00 8.50 goes from the last attempt of A into C, and these are the last five as well.
  assert.deepEqual(five.best, { value: 900, start: 9, from: A, to: C });
  assert.deepEqual(five.last, { value: 900, start: 9, from: A, to: C, solved: 5 });
  // A point stands on the last day of its competition: that of C on day 300, though C began on day 295.
  assert.deepEqual(five.series, [[100, 1033], [300, 900]]);     // after A: 9.00 DNF 10.00 11.00 10.00
  // Twelve: the last twelve are the only ones without the 10.00 and the 11.00 the line begins with. Their DNF is the
  // worst and their 8.00 the best, and the other ten add up to 106.00.
  assert.deepEqual(twelve.best, { value: 1060, start: 2, from: A, to: C });
  assert.deepEqual(twelve.last, { value: 1060, start: 2, from: A, to: C, solved: 11 });
  assert.deepEqual(twelve.series, [[300, 1060]]);               // A ended with ten attempts
  assert.deepEqual(fifty, { n: 50, best: NONE, last: { ...NONE, solved: 0 }, series: [] });
  assert.deepEqual(rollingOf(line, [], 1), []);
  // Ten: A ended with exactly ten attempts, which is enough for its point. Eight of them count: 91.00, and 81.00 at the end.
  const [ten] = rollingOf(line, [10], 1);
  assert.deepEqual(ten.best, { value: 1013, start: 4, from: A, to: C });
  assert.deepEqual(ten.series, [[100, 1138], [300, 1013]]);
  // A line of exactly n attempts has one run: the best and the last.
  assert.deepEqual(rollingOf(lineOf(CAREER, '333', 250), [10], 1), [{
    n: 10, best: { value: 1138, start: 0, from: A, to: A }, last: { value: 1138, start: 0, from: A, to: A, solved: 9 }, series: [[100, 1138]],
  }]);
});

test('runs of which none has an average, and averages of moves', () => {
  // Blindfolded: DNF 1.00 DNF | 2.00 DNF 3.00, so every five have more than one DNF.
  const blind = lineOf(CAREER, '333bf');
  assert.deepEqual([...blind.solves], [DNF, 100, DNF, 200, DNF, 300]);
  const [five, twelve] = rollingOf(blind, [5, 12], 1);
  assert.deepEqual(five.best, { value: -1, start: -1, from: null, to: null });
  assert.deepEqual(five.last, { value: -1, start: 1, from: A, to: A, solved: 3 });
  assert.deepEqual(five.series, [[100, null]]);
  assert.deepEqual(twelve, { n: 12, best: NONE, last: { ...NONE, solved: 0 }, series: [] });
  // Fewest Moves: 30 28 35 | 27 30 29 | 25 24, and 27 29 25 of the last five make 27.00.
  const moves = lineOf(CAREER, '333fm');
  assert.deepEqual([[...moves.solves], [...moves.ends]], [[30, 28, 35, 27, 30, 29, 25, 24], [3, 8]]);
  const [mean] = rollingOf(moves, [5], scaleOf('number'));
  assert.deepEqual(mean.best, { value: 2700, start: 3, from: C, to: C });
  assert.deepEqual(mean.last, { value: 2700, start: 3, from: C, to: C, solved: 5 });
  assert.deepEqual(mean.series, [[300, 2700]]);
});

test('two competitions that end on one day make one point, that of the later one', () => {
  const first = visit(0, 'First', 100, [round('333', [1000, 1000, 1000, 1000, 1000])]);
  const second = visit(1, 'Second', 100, [round('333', [500, 500, 500, 500, 500])]);
  const third = visit(2, 'Third', 200, [round('333', [600, 600, 600, 600, 600])]);
  const [five] = rollingOf(lineOf([first, second, third], '333'), [5], 1);
  assert.deepEqual(five.series, [[100, 500], [200, 600]]);
  // The best run is the earliest of equal ones: 10.00 and four times 5.00 are 5.00 already.
  assert.deepEqual(five.best, { value: 500, start: 4, from: first, to: second });
  assert.deepEqual(five.last, { value: 600, start: 10, from: third, to: third, solved: 5 });
});

test('the best run that ended in a span of days', () => {
  const line = lineOf(CAREER, '333');
  assert.deepEqual(bestIn(line, 5, 250, 350, 1), { value: 900, start: 9, from: A, to: C });      // it began at A, before the span
  assert.deepEqual(bestIn(line, 5, 50, 150, 1), { value: 1033, start: 5, from: A, to: A });
  assert.deepEqual(bestIn(line, 5, 150, 250, 1), NONE);         // B and S made no attempt
  assert.deepEqual(bestIn(line, 5, 301, 400, 1), NONE);
  assert.deepEqual(bestIn(line, 5, 100, 100, 1), { value: 1033, start: 5, from: A, to: A });     // both days count
  assert.deepEqual(bestIn(line, 5, 300, 300, 1), { value: 900, start: 9, from: A, to: C });
  assert.deepEqual(bestIn(line, 5, 295, 299, 1), NONE);         // C began in these days and ended after them
  assert.deepEqual(bestIn(line, 5, 300, 250, 1), NONE);         // no day at all
  assert.deepEqual(bestIn(line, 12, 50, 150, 1), NONE);         // ten attempts by the end of A
  assert.deepEqual(bestIn(line, 12, 250, 350, 1), { value: 1060, start: 2, from: A, to: C });
  for (const n of [5, 12, 50]) assert.deepEqual(bestIn(line, n, -Infinity, Infinity, 1), rollingOf(line, [n], 1)[0].best);
  // A run has to end in the span: the five 1.00 of the first day are no run of the second, four of them and a 2.00 are.
  const early = visit(0, 'Early', 100, [round('333', [100, 100, 100, 100, 100])]);
  const late = visit(1, 'Late', 200, [round('333', [200, 200, 200, 200, 200])]);
  const both = lineOf([early, late], '333');
  assert.deepEqual(bestIn(both, 5, 200, 200, 1), { value: 100, start: 1, from: early, to: late });
  assert.deepEqual(bestIn(both, 5, 100, 200, 1), { value: 100, start: 0, from: early, to: early });
  // Too many DNFs in every run that ends there.
  assert.deepEqual(bestIn(lineOf(CAREER, '333bf'), 5, 100, 100, 1), { value: -1, start: -1, from: null, to: null });
});

/** The best average of n among the first `count` attempts, every window added up on its own: [sum, start] or null. */
function slowly(solves, count, n) {
  let best = null;
  for (let start = 0; start + n <= count; start++) {
    const sorted = Array.from(solves.subarray(start, start + n)).sort((a, b) => a - b);
    const counting = sorted.slice(dropped(n), n - dropped(n));
    if (counting[counting.length - 1] === DNF) continue;
    const sum = counting.reduce((total, value) => total + value, 0);
    if (!best || sum < best[0]) best = [sum, start];
  }
  return best;
}

test('the best window of a line is the best of all its windows, the earliest of equal ones', () => {
  const found = { sum: 0, start: -1 };
  const best = (solves, count, n) => {
    bestWindow(Int32Array.from(solves), count, n, new Int32Array(n), found);
    return found.start < 0 ? null : [found.sum, found.start];
  };
  assert.deepEqual(best(LINE, LINE.length, 5), [2700, 9]);
  assert.deepEqual(best(LINE, 10, 5), [3100, 5]);               // 9.00 DNF 10.00 11.00 10.00, before DNF 10.00 11.00 10.00 9.50
  assert.equal(best(LINE, 4, 5), null);
  assert.equal(best([DNF, 100, DNF, 200, DNF, 300], 6, 5), null);
  assert.deepEqual(best([500, 500, 500, 500, 500, 500, 500], 7, 5), [1500, 0]);
  // Lines that nobody worked out: a third of the attempts repeat the one before, some are DNFs.
  let seed = 20261223;
  const next = (below) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >>> 8) % below;
  };
  for (const [n, length, failing] of [[5, 40, 6], [12, 60, 8], [25, 90, 12], [50, 130, 20], [100, 260, 30], [100, 100, 40]]) {
    for (let turn = 0; turn < 20; turn++) {
      const solves = new Int32Array(length);
      for (let i = 0; i < length; i++) solves[i] = i > 0 && next(3) === 0 ? solves[i - 1] : next(failing) === 0 ? DNF : 500 + next(700);
      for (const count of [length, length - 1, n]) {
        assert.deepEqual(best(solves, count, n), slowly(solves, count, n), `an average of ${n}, line ${turn} with ${count} attempts`);
      }
    }
  }
});
