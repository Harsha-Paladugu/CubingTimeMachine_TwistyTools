// The statistics about averages of many solves (js/stats/averages.js), on a small world worked out by hand: the
// lists, the lines of attempts they are made of (attemptLines of js/stats/lib.js), and where one person's best
// average stands among everybody's (ranksOf).

import test from 'node:test';
import assert from 'node:assert/strict';
import family, { ranksOf } from '../js/stats/averages.js';
import { attemptLines } from '../js/stats/lib.js';
import { DNF } from '../js/core/rolling.js';
import { isoToDay } from '../js/core/dates.js';
import { fixture, run } from './stats-fixture.mjs';

const find = (id) => family.find((statistic) => statistic.id === id);

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';
const DEE = '2011DEED01';
const NEEDED = ['names', 'visits', 'person', 'best', 'attempts'];      // what a page asks for before it ranks somebody

/** The view of a day (the newest without one) with the table of one event, as ranksOf and attemptLines are given them. */
async function viewOf(hub, event, date = '') {
  await hub.need(NEEDED, [event]);
  const d = hub.at(date ? isoToDay(date) : hub.lastDay, [event]);
  return { d, t: d.table(event) };
}

/** What ranksOf says, in short: [value, [rank, count] of the world, [key, rank, count] of the continent, the same of the country]. */
const short = (found) => found && [found.value, [found.world.rank, found.world.count],
  ...[found.continent, found.country].map((region) => region && [region.key, region.rank, region.count])];

/**
 * Three competitions: Alpha (USA, January 2010), Beta (Germany, March 2010) and Gamma (USA, February 2011).
 * Ann and Bob are from the USA, Cy from Germany and Dee from Canada.
 */
const world = () => fixture({
  competitions: [['Alpha2010', 'USA', '2010-01-09', '2010-01-10'], ['Beta2010', 'Germany', '2010-03-06', '2010-03-06'],
    ['Gamma2011', 'USA', '2011-02-05', '2011-02-06']],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta']],
  results: [
    // 3x3x3: Ann's attempts in a row are 10 11 12 13 14 | 9 DNF 10 11 10 | 9.5 8 (DNS) 9 8.5
    ['Alpha2010', '333', '1', 'a', 1, BOB, 'USA', 1050, 1050, [1050, 1050, 1050, 1050, 1050]],
    ['Alpha2010', '333', '1', 'a', 2, ANN, 'USA', 1000, 1200, [1000, 1100, 1200, 1300, 1400]],
    ['Alpha2010', '333', '1', 'a', 3, CY, 'Germany', 1250, 1317, [1300, 1250, 1350, 1300, 1400]],
    ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1033, [900, -1, 1000, 1100, 1000]],
    ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 1000, 1097, [1100, 1000, 1200, 1100, 1090]],
    ['Alpha2010', '333', 'f', 'a', 3, CY, 'Germany', 1100, 1200, [1200, 1190, 1210, 1500, 1100]],
    ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 1000, -1, [1000, -1, -1, 1100, 1050]],
    ['Gamma2011', '333', 'f', 'a', 1, BOB, 'USA', 880, 1000, [880, 990, 1000, 1010, 2000]],
    ['Gamma2011', '333', 'f', 'a', 2, DEE, 'Canada', 1150, 1170, [1150, 1160, 1170, 1180, 1190]],
    ['Gamma2011', '333', 'f', 'a', 3, ANN, 'USA', 800, -1, [950, 800, -2, 900, 850]],
    // 2x2x2: only the averages matter here
    ['Alpha2010', '222', '1', 'a', 1, ANN, 'USA', 450, 500],
    ['Alpha2010', '222', '1', 'a', 1, CY, 'Germany', 450, 500],
    ['Alpha2010', '222', '1', 'a', 3, BOB, 'USA', 550, 600],
    ['Alpha2010', '222', '2', 'a', 1, ANN, 'USA', 350, 400],
    ['Alpha2010', '222', '2', 'a', 2, CY, 'Germany', 400, 450],
    ['Alpha2010', '222', '2', 'a', 3, BOB, 'USA', 550, 600],
    ['Alpha2010', '222', '3', 'a', 1, CY, 'Germany', 400, 450],
    ['Alpha2010', '222', '3', 'a', 2, BOB, 'USA', 550, 600],
    ['Alpha2010', '222', '3', 'a', 3, ANN, 'USA', 350, -1],
    ['Alpha2010', '222', 'f', 'a', 1, ANN, 'USA', 250, 300],
    ['Alpha2010', '222', 'f', 'a', 2, CY, 'Germany', 400, 450],
    ['Alpha2010', '222', 'f', 'a', 3, BOB, 'USA', 550, 600],
    ['Beta2010', '222', 'f', 'a', 1, CY, 'Germany', 350, 400],
    ['Beta2010', '222', 'f', 'a', 2, BOB, 'USA', 550, 600],
    ['Gamma2011', '222', '1', 'a', 1, ANN, 'USA', 350, 400],
    ['Gamma2011', '222', '1', 'a', 2, BOB, 'USA', 550, 600],
    ['Gamma2011', '222', 'f', 'a', 1, ANN, 'USA', 150, 200],
    // 4x4x4: a mean of three and an average of five
    ['Alpha2010', '444', 'f', 'm', 1, ANN, 'USA', 4000, 4100, [4000, 4100, 4200]],
    ['Gamma2011', '444', 'f', 'a', 1, ANN, 'USA', 3900, 4100, [3900, 4000, 4100, 4200, 4300]],
    // Fewest moves
    ['Alpha2010', '333fm', 'f', 'm', 1, ANN, 'USA', 28, 3100, [30, 28, 35]],
    ['Alpha2010', '333fm', 'f', 'm', 2, CY, 'Germany', 27, -1, [31, 27, -2]],
    ['Alpha2010', '333fm', 'f', 'm', 3, BOB, 'USA', 29, -1, [29, -1, 33]],
    ['Beta2010', '333fm', 'f', 'm', 1, CY, 'Germany', 26, 2900, [26, 30, 31]],
    ['Gamma2011', '333fm', '1', 'm', 1, ANN, 'USA', 27, 2867, [27, 30, 29]],
    ['Gamma2011', '333fm', '1', 'm', 2, BOB, 'USA', 26, -1, [28, 26, -1]],
    ['Gamma2011', '333fm', 'f', '2', 1, ANN, 'USA', 24, 0, [25, 24]],
    // Blindfolded
    ['Alpha2010', '333bf', 'f', '3', 1, BOB, 'USA', 6000, 0, [6000, -1, -1]],
    ['Alpha2010', '333bf', 'f', '3', 2, CY, 'Germany', 7000, 0, [-1, -1, 7000]],
    ['Alpha2010', '333bf', 'f', '3', 3, ANN, 'USA', -1, 0, [-1, -1, -1]],
    ['Beta2010', '333bf', 'f', '3', 1, CY, 'Germany', -1, 0, [-1, -1, -1]],
    ['Gamma2011', '333bf', 'f', '3', 1, ANN, 'USA', 5000, 0, [-1, -2, 5000]],
    ['Gamma2011', '333bf', 'f', '3', 2, DEE, 'Canada', -1, 0, [-1, -1, -1]],
  ],
});

test('average of n: the best run of consecutive attempts, across rounds, a DNF the worst and a DNS passed over', async () => {
  const hub = world();
  const statistic = find('average-of-n');
  // Ann: 10.00 9.50 8.00 (DNS) 9.00 8.50 goes from the final of Alpha into Gamma. Cy's two DNFs at Beta leave nothing after 10.00.
  assert.deepEqual((await run(hub, statistic)).table, [
    [1, 'Ann Alpha', '9.00', '10.00, 9.50, 8.00, 9.00, 8.50'],
    [2, 'Bob Beta', '10.00', '10.90, 8.80, 9.90, 10.00, 10.10'],
    [3, 'Cy Cyan', '11.67', '11.90, 12.10, 15.00, 11.00, 10.00'],
    [4, 'Dee Delta', '11.70', '11.50, 11.60, 11.70, 11.80, 11.90']]);
  assert.deepEqual((await run(hub, statistic, { region: 'US', date: '2010-06-01' })).table, [
    [1, 'Ann Alpha', '10.33', '9.00, DNF, 10.00, 11.00, 10.00'],
    [2, 'Bob Beta', '10.50', '10.50, 10.50, 10.50, 10.50, 10.50']]);
  // Of twelve one best and one worst are left out; Cy has one run with a single DNF, Dee has too few attempts.
  const twelve = await run(hub, statistic, { n: '12' });
  assert.deepEqual(twelve.columns[1].label, 'Ao12');
  assert.deepEqual(twelve.table.map((row) => row.slice(0, 3)), [[1, 'Bob Beta', '10.44'], [2, 'Ann Alpha', '10.60'], [3, 'Cy Cyan', '12.80']]);
  assert.equal(twelve.table[1][3], '12.00, 13.00, 14.00, 9.00, DNF, 10.00, 11.00, 10.00, 9.50, 8.00, 9.00, 8.50');
  // Moves: the average is written in hundredths. Cy's DNS is passed over, so his five go from Alpha into Beta.
  assert.deepEqual((await run(hub, statistic, { event: '333fm' })).table, [
    [1, 'Ann Alpha', '27.00', '27, 30, 29, 25, 24'],
    [2, 'Cy Cyan', '29.33', '31, 27, 26, 30, 31'],
    [3, 'Bob Beta', '30.00', '29, DNF, 33, 28, 26']]);
  // A list of one: the search ends at Cy, whose best single (10.00) is behind the 9.00 that leads.
  const d = twelve.d;
  const one = statistic.run(d, { ...twelve.o, n: 5, limit: 1 });
  assert.deepEqual(one.map((row) => [row.rank, d.personName(row.person), row.value]), [[1, 'Ann Alpha', 900]]);
  // A list of two is cut during the search, at the 10.00 in its second place. A list of three is cut when the search is over.
  const names = (limit) => statistic.run(d, { ...twelve.o, n: 5, limit }).map((row) => d.personName(row.person));
  assert.deepEqual([names(2), names(3)], [['Ann Alpha', 'Bob Beta'], ['Ann Alpha', 'Bob Beta', 'Cy Cyan']]);
});

// One competition whose final of 2x2x2 was held head to head: Ann's matches took seven attempts, Bob's three.
const duelWorld = () => fixture({
  competitions: [['Duel2026', 'USA', '2026-05-02', '2026-05-03']],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta']],
  results: [
    ['Duel2026', '222', '1', 'a', 1, ANN, 'USA', 900, 920, [900, 910, 920, 930, 940]],
    ['Duel2026', '222', '1', 'a', 2, BOB, 'USA', 950, 970, [950, 960, 970, 980, 990]],
    ['Duel2026', '222', 'f', 'h', 1, ANN, 'USA', 500, 0, [600, -1, 700, 650, 620, 500, -1]],
    ['Duel2026', '222', 'f', 'h', 2, BOB, 'USA', 610, 0, [610, 620, 630]],
  ],
});

test('the lines of attempts: everybody\'s rows in their order, a DNF kept, a DNS and a head-to-head final passed over', async () => {
  const hub = world();
  const { d, t } = await viewOf(hub, '333');
  const lines = attemptLines(d, t);
  const ann = hub.person(ANN);
  // The table has the first round of Alpha, its final, the final of Beta and that of Gamma, each by place.
  assert.deepEqual([...lines.from], [0, 3, 6, 9, 10]);
  assert.deepEqual([...lines.order.subarray(lines.from[ann], lines.from[ann + 1])], [1, 3, 9]);
  assert.deepEqual([...lines.apart], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  // A line that is too short for five attempts in each of her three rows gives way to one with room for ten.
  const line = { solves: new Int32Array(4), count: 0 };
  lines.fill(ann, line);
  assert.equal(line.solves.length, 30);
  assert.deepEqual([...line.solves.subarray(0, line.count)], [1000, 1100, 1200, 1300, 1400, 900, DNF, 1000, 1100, 1000, 950, 800, 900, 850]);
  const tight = { solves: new Int32Array(15), count: 0 };
  lines.fill(ann, tight);
  assert.deepEqual([tight.solves.length, tight.count], [15, 14]);
  // The same line serves the next person, and what it held of the one before is not theirs.
  const { solves } = line;
  lines.fill(hub.person(DEE), line);
  assert.equal(line.solves, solves);
  assert.deepEqual([...line.solves.subarray(0, line.count)], [1150, 1160, 1170, 1180, 1190]);
  // By an earlier day Gamma is not in it.
  const before = await viewOf(hub, '333', '2010-06-01');
  const earlier = attemptLines(before.d, before.t);
  assert.equal(earlier.apart.length, 7);
  earlier.fill(ann, line);
  assert.deepEqual([...line.solves.subarray(0, line.count)], [1000, 1100, 1200, 1300, 1400, 900, DNF, 1000, 1100, 1000]);
  earlier.fill(hub.person(DEE), line);
  assert.equal(line.count, 0);
  // Blindfolded: three DNFs at Alpha, then DNF, DNS and a success at Gamma.
  const blind = await viewOf(hub, '333bf');
  attemptLines(blind.d, blind.t).fill(ann, line);
  assert.deepEqual([...line.solves.subarray(0, line.count)], [DNF, DNF, DNF, DNF, 5000]);
  // A head-to-head final is in no line: Ann's 2x2x2 line is the five attempts of her first round.
  const duel = duelWorld();
  const held = await viewOf(duel, '222');
  const apart = attemptLines(held.d, held.t);
  assert.deepEqual([...apart.apart], [0, 0, 1, 1]);
  apart.fill(duel.person(ANN), line);
  assert.deepEqual([...line.solves.subarray(0, line.count)], [900, 910, 920, 930, 940]);
  assert.deepEqual(short(ranksOf(held.d, held.t, duel.person(BOB), 5)), [970, [2, 2], ['north-america', 2, 2], ['US', 2, 2]]);
});

test('where a best average of n stands: in the world, the continent and the country', async () => {
  const hub = world();
  const [ann, bob, cy, dee] = [ANN, BOB, CY, DEE].map((id) => hub.person(id));
  const { d, t } = await viewOf(hub, '333');
  // Twelve: Bob 10.44, Ann 10.60, Cy 12.80; Dee has five attempts.
  assert.deepEqual(ranksOf(d, t, ann, 12), {
    value: 1060, world: { rank: 2, count: 3 }, continent: { key: 'north-america', rank: 2, count: 2 }, country: { key: 'US', rank: 2, count: 2 },
  });
  assert.deepEqual(short(ranksOf(d, t, cy, 12)), [1280, [3, 3], ['europe', 1, 1], ['DE', 1, 1]]);
  assert.equal(ranksOf(d, t, dee, 12), null);
  // Five: Ann 9.00, Bob 10.00, Cy 11.67, Dee 11.70.
  assert.deepEqual(short(ranksOf(d, t, dee, 5)), [1170, [4, 4], ['north-america', 3, 3], ['CA', 1, 1]]);
  assert.deepEqual(short(ranksOf(d, t, ann, 5)), [900, [1, 4], ['north-america', 1, 3], ['US', 1, 2]]);
  assert.deepEqual(short(ranksOf(d, t, bob, 12)), [1044, [1, 3], ['north-america', 1, 2], ['US', 1, 2]]);      // a size that was asked for before
  // Moves: Ann 27.00, Cy 29.33, Bob 30.00; Dee has no round.
  const moves = await viewOf(hub, '333fm');
  assert.deepEqual(short(ranksOf(moves.d, moves.t, bob, 5)), [3000, [3, 3], ['north-america', 2, 2], ['US', 2, 2]]);
  assert.equal(ranksOf(moves.d, moves.t, dee, 5), null);
  // Blindfolded: Ann's five attempts are four DNFs and a success.
  const blind = await viewOf(hub, '333bf');
  assert.equal(ranksOf(blind.d, blind.t, ann, 5), null);
  // By an earlier day: Ann 10.33, Bob 10.50, Cy 11.67, and Dee has not competed yet.
  const before = await viewOf(hub, '333', '2010-06-01');
  assert.deepEqual(short(ranksOf(before.d, before.t, bob, 5)), [1050, [2, 3], ['north-america', 2, 2], ['US', 2, 2]]);
  assert.equal(ranksOf(before.d, before.t, dee, 5), null);
  const nothing = await viewOf(hub, '333', '2009-12-31');
  assert.deepEqual([ann, bob, cy, dee].map((person) => ranksOf(nothing.d, nothing.t, person, 5)), [null, null, null, null]);
});

test('what the sizes of one view share is worked out once, and a size once for everybody', async () => {
  const hub = world();
  const { d, t } = await viewOf(hub, '333');
  const made = [];
  const once = d.once.bind(d);
  d.once = (name, make) => once(name, () => {
    made.push(name);
    return make();
  });
  const first = [5, 12, 5, 12].map((n) => short(ranksOf(d, t, hub.person(CY), n)));
  assert.deepEqual(first, [[1167, [3, 4], ['europe', 1, 1], ['DE', 1, 1]], [1280, [3, 3], ['europe', 1, 1], ['DE', 1, 1]],
    [1167, [3, 4], ['europe', 1, 1], ['DE', 1, 1]], [1280, [3, 3], ['europe', 1, 1], ['DE', 1, 1]]]);
  assert.deepEqual(made.filter((name) => name.startsWith('average ranks')), ['average ranks 333']);
  // Another view begins anew, and has its own day.
  const before = await viewOf(hub, '333', '2010-01-10');
  assert.deepEqual(short(ranksOf(before.d, before.t, hub.person(CY), 5)), [1200, [3, 3], ['europe', 1, 1], ['DE', 1, 1]]);
  assert.deepEqual(short(ranksOf(d, t, hub.person(CY), 5)), first[0]);
});

test('every row of the list average-of-n has the place, the number of people and the average that ranksOf gives', async () => {
  const hub = world();
  const statistic = find('average-of-n');
  let rows = 0;
  for (const event of ['333', '333fm']) {
    for (const n of [5, 12]) {
      for (const region of ['world', 'north-america', 'europe', 'US', 'DE', 'CA']) {
        const list = await run(hub, statistic, { event, n: String(n), region });
        for (const row of list.rows) {
          const found = ranksOf(list.d, list.d.table(event), row.person, n);
          const place = region === 'world' ? found.world : [found.continent, found.country].find((one) => one.key === region);
          assert.deepEqual([place.rank, place.count, found.value], [row.rank, list.rows.length, row.value], `${event}, ${n}, ${region}`);
          rows++;
        }
      }
    }
  }
  assert.equal(rows, 12 + 9 + 9);                // 3x3x3 of five and of twelve, and moves of five: nobody has twelve attempts there
});

const P = '2012PPPP01';
const Q = '2012QQQQ01';
const R = '2012RRRR01';
const S = '2012SSSS01';
const T = '2012TTTT01';
const U = '2012UUUU01';

test('equal averages share a place, whatever they add up to, and who has no average is not counted', async () => {
  // Q: 10.00 10.00 10.00 make 10.00. P: 10.00 10.00 10.01 make 10.00 as well. R: 10.02. S has two DNFs, T two attempts.
  const hub = fixture({
    competitions: [['Tie2012', 'USA', '2012-01-07', '2012-01-07']],
    results: [
      ['Tie2012', '333', 'f', 'a', 1, Q, 'USA', 1000, 1000, [1000, 1000, 1000, 1001, 1000]],
      ['Tie2012', '333', 'f', 'a', 2, P, 'USA', 999, 1000, [1000, 1000, 1001, 1001, 999]],
      ['Tie2012', '333', 'f', 'a', 3, R, 'Canada', 1002, 1002, [1002, 1002, 1002, 1002, 1002]],
      ['Tie2012', '333', 'f', 'a', 4, S, 'USA', 900, -1, [900, -1, -1, 1000, 1000]],
      ['Tie2012', '333', 'f', 'a', 5, T, 'Canada', 800, -1, [800, 900, -2, -2, -2]],
      // 2x2x2: 10.00 10.00 10.00 make 10.00 for both, and Q has the better single
      ['Tie2012', '222', 'f', 'a', 1, Q, 'USA', 999, 1000, [999, 1000, 1000, 1000, 1002]],
      ['Tie2012', '222', 'f', 'a', 2, P, 'USA', 1000, 1000, [1000, 1000, 1000, 1000, 1001]],
    ],
  });
  const { d, t } = await viewOf(hub, '333');
  const of = (id) => short(ranksOf(d, t, hub.person(id), 5));
  assert.deepEqual(of(P), [1000, [1, 3], ['north-america', 1, 3], ['US', 1, 2]]);
  assert.deepEqual(of(Q), [1000, [1, 3], ['north-america', 1, 3], ['US', 1, 2]]);
  assert.deepEqual(of(R), [1002, [3, 3], ['north-america', 3, 3], ['CA', 1, 1]]);
  assert.deepEqual([of(S), of(T)], [null, null]);
  // In the list those who share a place come by what their attempts add up to: Q with 30.00, then P with 30.01.
  const statistic = find('average-of-n');
  assert.deepEqual((await run(hub, statistic)).table.map((row) => row.slice(0, 3)),
    [[1, Q, '10.00'], [1, P, '10.00'], [3, R, '10.02']]);
  // With the same sum they come by their numbers: in 2x2x2 P comes before Q, though the search finds Q first.
  assert.deepEqual((await run(hub, statistic, { event: '222' })).table.map((row) => row.slice(0, 3)),
    [[1, P, '10.00'], [1, Q, '10.00']]);
});

test('a list at its limit has everybody who shares its last place, also somebody whose best single equals that average', async () => {
  // P: 9.00 10.00 10.00 10.00 11.00 make 10.00. R: 9.50 11.00 11.00 11.00 12.00 make 11.00. Q: five times 10.00.
  const hub = fixture({
    competitions: [['Cut2012', 'USA', '2012-01-07', '2012-01-07']],
    results: [
      ['Cut2012', '333', 'f', 'a', 1, P, 'USA', 900, 1000, [900, 1000, 1000, 1000, 1100]],
      ['Cut2012', '333', 'f', 'a', 2, Q, 'USA', 1000, 1000, [1000, 1000, 1000, 1000, 1000]],
      ['Cut2012', '333', 'f', 'a', 3, R, 'USA', 950, 1100, [950, 1100, 1100, 1100, 1200]],
    ],
  });
  const statistic = find('average-of-n');
  const { d, o } = await run(hub, statistic);
  // A list of one. The search goes by the best single: P, R, then Q. After P and R the list ends at P's 10.00.
  // Q's best single is 10.00 as well: that does not end the search, and Q's average of 10.00 shares the place.
  const one = statistic.run(d, { ...o, limit: 1 });
  assert.deepEqual(one.map((row) => [row.rank, d.personName(row.person), row.value]), [[1, P, 1000], [1, Q, 1000]]);
});

test('somebody whose country belongs to no region has a place in the world alone', async () => {
  const hub = fixture({
    competitions: [['Sea2012', 'USA', '2012-01-07', '2012-01-07']],
    results: [
      ['Sea2012', '333', 'f', 'a', 1, U, 'Atlantis', 1000, 1100, [1000, 1100, 1100, 1100, 1200]],
      ['Sea2012', '333', 'f', 'a', 2, P, 'USA', 1200, 1300, [1200, 1300, 1300, 1300, 1400]],
    ],
  });
  const { d, t } = await viewOf(hub, '333');
  assert.deepEqual(ranksOf(d, t, hub.person(U), 5), { value: 1100, world: { rank: 1, count: 2 }, continent: null, country: null });
  assert.deepEqual(short(ranksOf(d, t, hub.person(P), 5)), [1300, [2, 2], ['north-america', 1, 1], ['US', 1, 1]]);
});

test('moving average: the newer an average the heavier, for who has five of them', async () => {
  const hub = world();
  const statistic = find('moving-average');
  // Ann: (200 + 0.8 * 400 + 0.64 * 300 + 0.512 * 400 + 0.4096 * 500) / 3.3616 = 333.65; her DNF average is passed over.
  // Cy: (400 + (0.8 + 0.64 + 0.512) * 450 + 0.4096 * 500) / 3.3616 = 441.22
  assert.deepEqual((await run(hub, statistic, { event: '222' })).table, [
    [1, 'Ann Alpha', '3.34', '5'], [2, 'Cy Cyan', '4.41', '5'], [3, 'Bob Beta', '6.00', '6']]);
  assert.deepEqual((await run(hub, statistic, { event: '222', date: '2010-06-01' })).table, [[1, 'Cy Cyan', '4.41', '5'], [2, 'Bob Beta', '6.00', '5']]);
  assert.deepEqual((await run(hub, statistic, { event: '222', date: '2010-06-01', region: 'US' })).table, [[1, 'Bob Beta', '6.00', '5']]);
  assert.deepEqual((await run(hub, statistic, { event: '222', date: '2010-02-01' })).table, []);
  assert.deepEqual((await run(hub, statistic)).table, []);                      // nobody has five averages of 3x3x3
});

test('best single counting into an average of 5: the three in the middle, each on its own', async () => {
  const hub = world();
  const statistic = find('best-counting-single');
  assert.deepEqual((await run(hub, statistic, { region: 'CA' })).table, [
    [1, 'Dee Delta', '11.60', '11.70', 'Gamma2011'], [2, 'Dee Delta', '11.70', '11.70', 'Gamma2011'], [3, 'Dee Delta', '11.80', '11.70', 'Gamma2011']]);
  // Ann's 9.00 was her best and does not count, one of her two 10.00 does; of Bob's five 10.50 three count.
  assert.deepEqual((await run(hub, statistic, { region: 'US', date: '2010-06-01' })).table.slice(0, 7), [
    [1, 'Ann Alpha', '10.00', '10.33', 'Alpha2010'], [1, 'Ann Alpha', '10.00', '10.33', 'Alpha2010'],
    [3, 'Bob Beta', '10.50', '10.50', 'Alpha2010'], [3, 'Bob Beta', '10.50', '10.50', 'Alpha2010'], [3, 'Bob Beta', '10.50', '10.50', 'Alpha2010'],
    [6, 'Bob Beta', '10.90', '10.97', 'Alpha2010'], [7, 'Ann Alpha', '11.00', '12.00', 'Alpha2010']]);
  // Results without an average count nothing: of the ten results eight have one, three attempts each.
  assert.equal((await run(hub, statistic)).table.length, 24);
  // A mean of three is no average of five.
  assert.deepEqual((await run(hub, statistic, { event: '444' })).table, [
    [1, 'Ann Alpha', '40.00', '41.00', 'Gamma2011'], [2, 'Ann Alpha', '41.00', '41.00', 'Gamma2011'], [3, 'Ann Alpha', '42.00', '41.00', 'Gamma2011']]);
  // A list of one: Bob's 9.90 at Gamma, found after the list was cut for the first time.
  const { d, o } = await run(hub, statistic);
  assert.deepEqual(statistic.run(d, { ...o, limit: 1 }).map((row) => [row.rank, d.personName(row.person), row.value, d.comps.id[row.comp]]),
    [[1, 'Bob Beta', 990, 'Gamma2011']]);
});

test('best potential FMC mean: the best result of every attempt of a round', async () => {
  const hub = world();
  const statistic = find('best-potential-fmc-mean');
  // Gamma's first round: 27 (Ann), 26 (Bob), 29 (Ann). Its final had two attempts only.
  assert.deepEqual((await run(hub, statistic)).table, [
    [1, 'Gamma2011', '27.33', '27', '26', '29'], [2, 'Beta2010', '29.00', '26', '30', '31'], [3, 'Alpha2010', '29.67', '29', '27', '33']]);
  assert.deepEqual((await run(hub, statistic, { region: 'US', date: '2010-06-01' })).table, [[1, 'Alpha2010', '29.67', '29', '27', '33']]);
  assert.deepEqual((await run(hub, statistic, { region: 'DE' })).table, [[1, 'Beta2010', '29.00', '26', '30', '31']]);
});

test('most solves before a successful BLD attempt: the DNFs before the first success', async () => {
  const hub = world();
  const statistic = find('most-solves-before-bld-success');
  // Ann: three DNFs at Alpha, then DNF, DNS, success at Gamma. Bob's first attempt was a success, Dee has none.
  assert.deepEqual((await run(hub, statistic)).table, [[1, 'Ann Alpha', '4', 'Gamma2011'], [2, 'Cy Cyan', '2', 'Alpha2010']]);
  assert.deepEqual((await run(hub, statistic, { date: '2010-06-01' })).table, [[1, 'Cy Cyan', '2', 'Alpha2010']]);
  assert.deepEqual((await run(hub, statistic, { region: 'US' })).table, [[1, 'Ann Alpha', '4', 'Gamma2011']]);
});
