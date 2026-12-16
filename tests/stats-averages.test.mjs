// The statistics about averages of many solves (js/stats/averages.js), on a small world worked out by hand.

import test from 'node:test';
import assert from 'node:assert/strict';
import family from '../js/stats/averages.js';
import { fixture, run } from './stats-fixture.mjs';

const find = (id) => family.find((statistic) => statistic.id === id);

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';
const DEE = '2011DEED01';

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
