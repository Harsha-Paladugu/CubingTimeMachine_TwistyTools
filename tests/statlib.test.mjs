// Unit tests of js/core/statlib.js: the arithmetic of the further statistics.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareBests, clubMembers, clubGrowth, activeEvents, bestsOf, sumOfRanks, beatenAfter, recordsBeaten, recordsSet, barrierBroken,
  podiumOf, climbsOf, recordsSetAt, prepareFast, fastCovers, timesUnder, firstOf, collectionOf, daysHeld, barriersOf, numberOf,
  rankPoints, bestRanks, placeHistory,
} from '../js/core/statlib.js';

const table = (rows) => ({ n: rows.length, d: Int32Array.from(rows.map((r) => r[0])), p: rows.map((r) => r[1]), v: rows.map((r) => r[2]),
  k: rows.map((r) => r[3] || 0), c: rows.map((r) => r[4] || 0), m: rows.map((r) => r[5] || 0) });

test('head-to-head: who was ahead, and when the lead changed', () => {
  // A: 1000 from day 10, 800 from day 30. B: 900 from day 20, 700 from day 50.
  const result = compareBests([10, 1000, 30, 800], [20, 900, 50, 700], 59);
  assert.equal(result.from, 20);
  assert.deepEqual(result.changes, [{ day: 20, lead: 'b', a: 1000, b: 900 }, { day: 30, lead: 'a', a: 800, b: 900 }, { day: 50, lead: 'b', a: 800, b: 700 }]);
  assert.deepEqual([result.a, result.b, result.level], [20, 20, 0]);
  assert.equal(compareBests([10, 1000], [], 59), null);
  assert.equal(compareBests([10, 1000], [70, 900], 59), null);
  assert.deepEqual(compareBests([10, 500], [10, 500], 12).level, 3);
});

test('sub-X clubs: the first members and the growth', () => {
  const rows = table([[10, 0, 990], [11, 1, 1200], [12, 0, 950], [13, 2, 980], [14, 1, 999], [20, 3, 900]]);
  assert.deepEqual(clubMembers(rows, 1000, 99, 10), [0, 3, 4, 5]);
  assert.deepEqual(clubMembers(rows, 1000, 13, 10), [0, 3]);
  assert.deepEqual(clubMembers(rows, 1000, 99, 2), [0, 3]);
  assert.deepEqual(clubGrowth(Int32Array.from([10, 13, 14, 20]), 14), [[10, 1], [13, 2], [14, 3]]);
  assert.deepEqual(clubGrowth(Int32Array.from([]), 14), []);
});

test('sum of ranks: ranks, penalties and shared places', () => {
  // Two countries, three segments in each event; person 2 has no result in the second event.
  const everyone = (values) => ({ first: [0, 2, 3], start: [0, 2, 3, 4], d: Int32Array.from([5, 9, 5, 5]), v: Int32Array.from(values) });
  const members = { countries: [0, 1] };
  const one = bestsOf(everyone([900, 700, 800, 600]), [0, 1, 2], members, 9, 3);       // person 0: 900 then 700 from day 9
  assert.deepEqual(Array.from(one.best), [700, 800, 600]);
  assert.deepEqual(Array.from(bestsOf(everyone([900, 700, 800, 600]), [0, 1, 2], members, 8, 3).best), [900, 800, 600]);
  assert.deepEqual(Array.from(bestsOf(everyone([900, 700, 800, 600]), [0, 1, 2], { countries: [1] }, 9, 3).best), [0, 0, 600]);
  const two = { best: Int32Array.from([500, 400, 0]), others: [450] };
  const { rows, total, worst } = sumOfRanks([one, two], 3, 10);
  assert.equal(total, 3);
  assert.deepEqual(worst, [4, 4]);
  // Event one: 2 > 0 > 1 (ranks 1, 2, 3). Event two: person 1 first, the unnamed 450 second, person 0 third, person 2 gets 4.
  assert.deepEqual(rows.map((row) => [row.who, row.place, row.sum, row.ranks]), [[1, 1, 4, [3, 1]], [0, 2, 5, [2, 3]], [2, 2, 5, [1, null]]]);
  assert.equal(sumOfRanks([one, two], 3, 1).rows.length, 1);
  assert.deepEqual(sumOfRanks([one, two], 3, 1, 2).mine, { place: 2, sum: 5 });       // also when not among the first
  assert.equal(sumOfRanks([one, two], 3, 1).mine, null);
});

test('the events that count on a day', () => {
  const meta = { events: [
    { id: 'a', single: { firstDay: 10 }, average: { firstDay: 50 }, everyone: { single: 1, average: 1 } },
    { id: 'old', single: { firstDay: 5 }, retired: true, lastResultDay: 30, everyone: { single: 1 } },
    { id: 'bare', single: { firstDay: 5 } },
  ] };
  assert.deepEqual(activeEvents(meta, 'single', 20).map((event) => event.id), ['a', 'old']);
  assert.deepEqual(activeEvents(meta, 'single', 31).map((event) => event.id), ['a']);
  assert.deepEqual(activeEvents(meta, 'average', 49), []);
});

test('records: when they were beaten, and the barriers they broke', () => {
  const rows = table([[10, 0, 1000, 0], [20, 1, 900, 1], [20, 2, 880, 1], [30, 3, 880, 0], [40, 4, 700, 0]]);
  const regions = [['world', 'x'], ['world', 'y']];
  const beaten = recordsBeaten(rows, regions, (key) => key !== 'x');
  assert.deepEqual(beaten.map((item) => [item.day, item.key, item.value, item.previous, item.row]),
    [[10, 'world', 1000, undefined, 0], [20, 'world', 880, 1000, 2], [20, 'y', 880, undefined, 2], [40, 'world', 700, 880, 4]]);
  const standing = new Map([['world', { value: 880 }], ['x', { value: 1000 }], ['y', { value: 880 }]]);
  assert.deepEqual(Array.from(beatenAfter(rows, regions, standing, 20)), [['x', 30], ['world', 40]]);
  assert.equal(barrierBroken(525, 490), 500);
  assert.equal(barrierBroken(500, 499), 500);
  assert.equal(barrierBroken(549, 510), 0);
  assert.equal(barrierBroken(610, 490), 500);
  assert.equal(barrierBroken(3120, 2950), 3000);
  assert.equal(barrierBroken(490, 490), 0);

  // The records of every event in one list: a record of the world is not the record of its continent once more.
  const files = [
    { countries: ['A', 'B'], single: rows, average: null },
    { countries: ['B'], single: table([[15, 0, 300, 0]]), average: table([[25, 0, 350, 0], [35, 1, 340, 0]]) },
  ];
  const regionsOf = (country) => (country === 'A' ? ['world', 'x'] : ['world', 'y']);
  const set = recordsSet(['first', 'second'], files, regionsOf, () => true);
  assert.deepEqual(set.map((item) => [item.event, item.kind, item.day, item.key, item.value, item.row]), [
    ['first', 'single', 10, 'world', 1000, 0], ['first', 'single', 20, 'world', 880, 2], ['first', 'single', 40, 'world', 700, 4],
    ['first', 'single', 30, 'x', 880, 3],       // equal to the record of the world, but better than the 1000 of its own region
    ['second', 'single', 15, 'world', 300, 0], ['second', 'average', 25, 'world', 350, 0], ['second', 'average', 35, 'world', 340, 1],
  ]);
  assert.equal(set[1].file, files[0]);
  assert.equal(set[5].table, files[1].average);
  // Without the world, the regions below it are what is left.
  assert.deepEqual(recordsSet(['first'], files.slice(0, 1), regionsOf, (key) => key !== 'world').map((item) => [item.day, item.key, item.value]),
    [[10, 'x', 1000], [20, 'y', 880], [30, 'x', 880], [40, 'x', 700]]);
});

test('a competition, looked back at', () => {
  const sheet = [{ seed: 1, finished: 4 }, { seed: 2, finished: 1 }, { seed: 9, finished: 2 }, { seed: 0, finished: 3 }, { seed: 30, finished: 12 }, { seed: 5, finished: 0 }];
  assert.deepEqual(podiumOf(sheet).map((row) => row.seed), [2, 9, 0]);
  assert.deepEqual(climbsOf(sheet, 2).map((row) => row.seed), [30, 9]);
  const file = { comps: [['A'], ['B']], markers: ['', 'NR', 'WR'], single: table([[1, 0, 500, 0, 0, 1], [2, 1, 400, 0, 1, 2], [3, 2, 450, 0, 1, 0]]), average: null };
  assert.deepEqual(recordsSetAt(file, 'single', 'B'), [1]);
  assert.deepEqual(recordsSetAt(file, 'average', 'B'), []);
});

test('how often somebody was under a barrier', () => {
  const fast = prepareFast({ limit: 100, persons: [['A'], ['B'], ['C']], p: [0, 1, 0, 0, 2, 1], v: [90, 95, 80, 99, 70, 50], d: [10, 0, 5, 5, 0, 10] });
  assert.deepEqual(Array.from(fast.d), [10, 10, 15, 20, 20, 30]);
  assert.deepEqual(timesUnder(fast, 96, 30, 2), [{ person: 0, count: 2, best: 80, reached: 15 }, { person: 1, count: 2, best: 50, reached: 30 }]);
  assert.deepEqual(timesUnder(fast, 96, 20, 1).map((item) => [item.person, item.count, item.reached]), [[0, 2, 10], [1, 1, 10], [2, 1, 20]]);
  assert.deepEqual(timesUnder(fast, 96, 30, 1, (person) => person !== 0).map((item) => item.person), [1, 2]);
  assert.ok(fastCovers(fast, 100) && !fastCovers(fast, 101) && fastCovers({ limit: 0 }, 99999));
  assert.throws(() => prepareFast({ limit: 1, persons: [], p: [0], v: [], d: [] }), /fastest results/);
});

test('a list that is exactly as long as it says', () => {
  const ranking = [{ rank: 1, row: 5 }, { rank: 2, row: 1 }, { rank: 2, row: 0 }, { rank: 2, row: 3 }];
  const days = { d: [30, 10, 0, 20, 0, 5] };
  assert.deepEqual(firstOf(ranking, days, 2).map((entry) => entry.row), [5, 1]);
  assert.deepEqual(firstOf(ranking, days, 3).map((entry) => entry.row), [5, 1, 3]);
  assert.equal(firstOf(ranking, days, 4), ranking);
});

test("one person's records, barriers and number", () => {
  const file = { persons: [['A'], ['B']], markers: ['', 'NR', 'WR', 'ER'],
    single: table([[1, 0, 500, 0, 0, 1], [2, 1, 400, 0, 0, 2], [3, 0, 450, 0, 0, 3], [9, 0, 300, 0, 0, 2]]), average: null };
  assert.deepEqual(collectionOf(file, 'single', 'A', 5), { WR: [], CR: [2], NR: [0] });
  assert.deepEqual(collectionOf(file, 'single', 'A', 9).WR, [3]);
  assert.deepEqual(collectionOf(file, 'average', 'A', 9), { WR: [], CR: [], NR: [] });
  const beaten = [{ day: 10, row: 0 }, { day: 20, row: 1 }, { day: 50, row: 2 }];
  const mine = (row) => row !== 1;
  assert.equal(daysHeld(beaten, mine, 59), 20);
  assert.equal(daysHeld(beaten, mine, 14), 5);
  assert.equal(daysHeld(beaten, mine, 9), 0);
  const barriers = barriersOf([10, 2150, 20, 1890, 30, 985]);
  assert.deepEqual(barriers.slice(0, 3), [{ barrier: 2000, day: 20 }, { barrier: 1900, day: 20 }, { barrier: 1800, day: 30 }]);
  assert.equal(barriers.length, 11);
  assert.deepEqual(barriersOf([10, 2000, 20, 1999]), [{ barrier: 2000, day: 20 }]);
  assert.deepEqual(barriersOf([10, 700]), []);
  assert.equal(numberOf('AAAAAAAAAABBBBBBBBBBCCCCCCCCCC', 'BBBBBBBBBB'), 1);
  assert.equal(numberOf('AAAAAAAAAABBBBBBBBBBCCCCCCCCCC', 'ABBBBBBBBB'), -1);
});

test('best ranks: the days a place can be the best one, and the best of them', () => {
  const person = { countries: ['Poland', 30, 'Germany'] };
  // Bests on days 10, 20 and 40. The move to Germany on day 30 is a day of its own, with the best that stood then.
  const list = [10, 900, 20, 800, 40, 700];
  assert.deepEqual(rankPoints(person, list, 99), [{ day: 10, value: 900, country: 'Poland' }, { day: 20, value: 800, country: 'Poland' },
    { day: 30, value: 800, country: 'Germany' }, { day: 40, value: 700, country: 'Germany' }]);
  assert.deepEqual(rankPoints(person, list, 29).map((point) => point.day), [10, 20]);
  // A best on the day of the move is one day, and an event that was begun after the move has no day for it.
  assert.deepEqual(rankPoints(person, [10, 900, 30, 800], 99).map((point) => [point.day, point.country]), [[10, 'Poland'], [30, 'Germany']]);
  assert.deepEqual(rankPoints(person, [35, 900], 99), [{ day: 35, value: 900, country: 'Germany' }]);
  assert.deepEqual(rankPoints(person, [35, 900], 34), []);
  assert.deepEqual(rankPoints({ countries: ['Poland'] }, [], 99), []);

  // Ahead of each point: so many people (-1: the country of that day has no such region).
  const ranks = bestRanks(rankPoints(person, list, 99), { world: [4, 2, 2, 5], continent: [1, 1, 0, 0], country: [-1, -1, 3, 3] });
  assert.deepEqual(ranks.world, { rank: 3, day: 20, value: 800, country: 'Poland' });         // the first day of the best place
  assert.deepEqual(ranks.continent, { rank: 1, day: 30, value: 800, country: 'Germany' });
  assert.deepEqual(ranks.country, { rank: 4, day: 30, value: 800, country: 'Germany' });
  assert.deepEqual(bestRanks([], { world: [], continent: [], country: [] }), { world: null, continent: null, country: null });
});

test('record evolution: the result in a place of the ranking, day by day', () => {
  // Persons 0, 1 and 2 start on days 10 to 12. On day 13 person 1 gets ahead of person 0, on day 14 person 3 leads.
  const rows = table([[10, 0, 900], [11, 1, 1000], [12, 2, 1100], [13, 1, 850], [14, 3, 800]]);
  assert.deepEqual(placeHistory(rows, 1, 99), [[10, 900], [13, 850], [14, 800]]);
  assert.deepEqual(placeHistory(rows, 2, 99), [[11, 1000], [13, 900], [14, 850]]);
  assert.deepEqual(placeHistory(rows, 3, 99), [[12, 1100], [14, 900]]);         // day 13 changes nothing in third place
  assert.deepEqual(placeHistory(rows, 2, 13), [[11, 1000], [13, 900]]);
  assert.deepEqual(placeHistory(rows, 5, 99), []);                                // there never were five people
  assert.deepEqual(placeHistory(null, 1, 99), []);                                // an event without averages has no such table
});
