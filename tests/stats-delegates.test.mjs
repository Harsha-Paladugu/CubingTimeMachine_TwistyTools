// Tests for the statistics about delegates (js/stats/delegates.js), on a small world of seven competitions.
// Run with: node --test tests/stats-delegates.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, run } from './stats-fixture.mjs';
import family from '../js/stats/delegates.js';

const find = (id) => family.find((statistic) => statistic.id === id);

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';

// Who delegated what:       Dee  Ann  Cy  Zed    records there: world, continental, national
//   Alpha2010    USA         x    x                2 0 0
//   Beta2010     Germany     x         x           0 1 1
//   Gamma2010    USA         x    x                1 1 0     (the continental one in 2x2x2)
//   Delta2010    USA         x    x    x           0 1 1
//   Epsilon2011  Germany     x         x           0 0 2
//   Zeta2011     USA              x        x       2 0 0
//   Eta2012      USA         x    x                2 1 0     (a world and the continental one in 2x2x2)
// Dee Legate and Zed Zulu never competed; Ann Alpha and Cy Cyan are competitors too.
const world = () => fixture({
  competitions: [
    ['Alpha2010', 'USA', '2010-01-09', '2010-01-10', { delegates: ['Dee Legate', 'Ann Alpha'] }],
    ['Beta2010', 'Germany', '2010-04-10', '2010-04-10', { delegates: ['Dee Legate', 'Cy Cyan'] }],
    ['Gamma2010', 'USA', '2010-07-10', '2010-07-11', { delegates: ['Ann Alpha', 'Dee Legate'] }],
    ['Delta2010', 'USA', '2010-10-09', '2010-10-09', { delegates: ['Dee Legate', 'Ann Alpha', 'Cy Cyan'] }],
    ['Epsilon2011', 'Germany', '2011-01-08', '2011-01-09', { delegates: ['Dee Legate', 'Cy Cyan'] }],
    ['Zeta2011', 'USA', '2011-07-09', '2011-07-10', { delegates: ['Ann Alpha', 'Zed Zulu'] }],
    ['Eta2012', 'USA', '2012-01-10', '2012-01-10', { delegates: ['Ann Alpha', 'Dee Legate'] }],
  ],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan']],
  results: [
    ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000, [], 'WR', 'WR'],
    ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 950, 1100],
    ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 1000, 1100, [], 'ER', 'NR'],
    ['Gamma2010', '222', 'f', 'a', 1, ANN, 'USA', 300, 400, [], 'NAR', ''],
    ['Gamma2010', '333', 'f', 'a', 1, BOB, 'USA', 880, 1050, [], 'WR', ''],
    ['Delta2010', '333', 'f', 'a', 1, CY, 'Germany', 990, 1090, [], 'NR', 'ER'],
    ['Delta2010', '333', 'f', 'a', 2, BOB, 'USA', -1, -1],
    ['Epsilon2011', '333', 'f', 'a', 1, CY, 'Germany', 980, 1080, [], 'NR', 'NR'],
    ['Zeta2011', '333', 'f', 'a', 1, BOB, 'USA', 870, 990, [], 'WR', 'WR'],
    ['Eta2012', '333', 'f', 'a', 1, ANN, 'USA', 860, 1010, [], 'WR', ''],
    ['Eta2012', '222', 'f', 'a', 1, BOB, 'USA', 290, 390, [], 'WR', 'NAR'],
  ],
});

test('most delegated competitions: each delegate of a competition, from its last day on, where it was held', async () => {
  const hub = world();
  const statistic = find('most-delegated-competitions');
  assert.deepEqual((await run(hub, statistic)).table, [[1, 'Dee Legate', '6'], [2, 'Ann Alpha', '5'], [3, 'Cy Cyan', '3'], [4, 'Zed Zulu', '1']]);
  // Alpha, Gamma and Delta: those with as many share a place and come by name.
  assert.deepEqual((await run(hub, statistic, { region: 'US', date: '2010-12-31' })).table, [[1, 'Ann Alpha', '3'], [1, 'Dee Legate', '3'], [3, 'Cy Cyan', '1']]);
  assert.deepEqual((await run(hub, statistic, { date: '2010-07-10' })).table, [[1, 'Dee Legate', '2'], [2, 'Ann Alpha', '1'], [2, 'Cy Cyan', '1']]);   // Gamma2010 is not over on its first day
});

test('delegated competitions per year: the competitions over the time from the first to the latest of them', async () => {
  const hub = world();
  const statistic = find('delegated-competitions-per-year');
  // Both from 10 January 2010 to 10 January 2012: 730 days are 1.9986 years.
  assert.deepEqual((await run(hub, statistic)).table, [[1, 'Dee Legate', '3.00', '6', '2.00'], [2, 'Ann Alpha', '2.50', '5', '2.00']]);
  // Five competitions in the 364 days from the last day of Alpha2010 to the last day of Epsilon2011 (365 from its first day would be 5.00).
  assert.deepEqual((await run(hub, statistic, { date: '2011-01-09' })).table, [[1, 'Dee Legate', '5.02', '5', '1.00']]);
  assert.deepEqual((await run(hub, statistic, { date: '2011-01-08' })).table, []);          // four competitions are too few
  assert.deepEqual((await run(hub, statistic, { region: 'US' })).table, [[1, 'Ann Alpha', '2.50', '5', '2.00']]);       // Dee Legate has four there
  assert.deepEqual((await run(hub, statistic, { min: '10' })).table, []);
});

test('most frequent delegate pairs: every two delegates of a competition', async () => {
  const hub = world();
  const statistic = find('most-frequent-delegate-pairs');
  // Delta2010 has three delegates and so three pairs.
  assert.deepEqual((await run(hub, statistic)).table, [
    [1, 'Ann Alpha, Dee Legate', '4'], [2, 'Cy Cyan, Dee Legate', '3'], [3, 'Ann Alpha, Cy Cyan', '1'], [3, 'Ann Alpha, Zed Zulu', '1']]);
  assert.deepEqual((await run(hub, statistic, { region: 'DE' })).table, [[1, 'Cy Cyan, Dee Legate', '2']]);
  assert.deepEqual((await run(hub, statistic, { date: '2010-06-01' })).table, [[1, 'Ann Alpha, Dee Legate', '1'], [1, 'Cy Cyan, Dee Legate', '1']]);
});

test('most records delegated: the records of the competitions somebody delegated', async () => {
  const hub = world();
  const statistic = find('most-records-delegated');
  assert.deepEqual((await run(hub, statistic)).table, [
    [1, 'Dee Legate', '13', '5', '4', '4'], [2, 'Ann Alpha', '11', '7', '3', '1'], [3, 'Cy Cyan', '6', '0', '2', '4'], [4, 'Zed Zulu', '2', '2', '0', '0']]);
  // Alpha, Gamma, Delta and Zeta: two records each for the last two, who share a place; the one with the world records comes first.
  assert.deepEqual((await run(hub, statistic, { region: 'US', date: '2011-07-10' })).table, [
    [1, 'Ann Alpha', '8', '5', '2', '1'], [2, 'Dee Legate', '6', '3', '2', '1'], [3, 'Zed Zulu', '2', '2', '0', '0'], [3, 'Cy Cyan', '2', '0', '1', '1']]);
  assert.deepEqual((await run(hub, statistic, { event: '222' })).table, [[1, 'Ann Alpha', '3', '1', '2', '0'], [1, 'Dee Legate', '3', '1', '2', '0']]);
});
