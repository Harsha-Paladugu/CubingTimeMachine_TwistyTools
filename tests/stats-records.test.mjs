// The statistics about records (js/stats/records.js) on a small world of tests/stats-fixture.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import family from '../js/stats/records.js';
import { fixture, run } from './stats-fixture.mjs';

const find = (id) => family.find((statistic) => statistic.id === id);
const table = async (hub, id, given) => (await run(hub, find(id), given)).table;

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';
const DEE = '2010DEED01';

// Five competitions, the last day of the data is 31 December 2012. In 3x3x3 Ann sets the first world records,
// Cy equals her single in Germany, and Bob takes both at the World Championship and improves them in Germany;
// Cy has every German and European record on the way. In 2x2x2 Ann's records go to Dee - and the single Ann did
// at a competition that began before Dee's and ended after it was marked a world record, yet never stood here.
// Days: Alpha to Beta 55, Beta to Worlds 422, Worlds to Delta 398, Delta to the end of 2012 211.
const world = () => fixture({
  lastDay: '2012-12-31',
  competitions: [
    ['Alpha2010', 'USA', '2010-01-09', '2010-01-10'],
    ['Beta2010', 'Germany', '2010-03-06', '2010-03-06'],
    ['Worlds2011', 'USA', '2011-05-01', '2011-05-02', { championship: 'world' }],
    ['Long2012', 'Canada', '2012-05-30', '2012-06-05'],
    ['Delta2012', 'Germany', '2012-06-01', '2012-06-03'],
  ],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta']],
  results: [
    ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000, [], 'WR', 'WR'],
    ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 990, 1090],
    ['Alpha2010', '333', 'f', 'a', 3, CY, 'Germany', 1090, 1190, [], 'ER', 'ER'],
    ['Alpha2010', '333', 'f', 'a', 4, DEE, 'Canada', 1200, -1, [], 'NR', ''],
    ['Alpha2010', 'magic', 'f', 'a', 1, CY, 'Germany', 100, 120, [], 'WR', 'WR'],
    ['Beta2010', '333', 'f', 'a', 1, ANN, 'USA', 950, 990, [], '', 'WR'],
    ['Beta2010', '333', 'f', 'a', 2, CY, 'Germany', 900, 1080, [], 'WR', 'ER'],
    ['Worlds2011', '333', 'f', 'a', 1, BOB, 'USA', 880, 980, [], 'WR', 'WR'],
    ['Worlds2011', '333', 'f', 'a', 2, ANN, 'USA', 890, 985],
    ['Worlds2011', '333', 'f', 'a', 3, CY, 'Germany', 895, 1050, [], 'ER', 'ER'],
    ['Worlds2011', '333', 'f', 'a', 4, DEE, 'Canada', -1, -1],
    ['Worlds2011', '222', 'f', 'a', 1, ANN, 'USA', 300, 350, [], 'WR', 'WR'],
    ['Worlds2011', '222', 'f', 'a', 2, DEE, 'Canada', 310, -1, [], 'NR', ''],
    ['Worlds2011', 'magic', 'f', 'a', 1, CY, 'Germany', 110, 130],
    ['Worlds2011', 'magic', 'f', 'a', 2, ANN, 'USA', 110, 140],
    ['Delta2012', '333', 'f', 'a', 1, BOB, 'USA', 870, 970, [], 'WR', 'WR'],
    ['Delta2012', '333', 'f', 'a', 2, CY, 'Germany', 880, 1040, [], 'ER', 'ER'],
    ['Delta2012', '222', 'f', 'a', 1, DEE, 'Canada', 290, 340, [], 'WR', 'WR'],
    ['Long2012', '222', 'f', 'a', 1, ANN, 'USA', 295, 360, [], 'WR', ''],
  ],
});

test('records in most events: of people, countries and competitions, at each level', async () => {
  const hub = world();
  const id = 'world-records-in-most-events';
  assert.deepEqual(await table(hub, id), [[1, 'Ann Alpha', '2', '3x3x3 Cube, 2x2x2 Cube'], [1, 'Cy Cyan', '2', '3x3x3 Cube, Magic'],
    [3, 'Bob Beta', '1', '3x3x3 Cube'], [3, 'Dee Delta', '1', '2x2x2 Cube']]);
  // Dee's national record in 3x3x3 counts for the national list, and her world record in 2x2x2 does too.
  assert.deepEqual(await table(hub, id, { level: 'country', region: 'CA' }), [[1, 'Dee Delta', '2', '3x3x3 Cube, 2x2x2 Cube']]);
  assert.deepEqual(await table(hub, id, { of: 'country', level: 'continent', events: 'current' }),
    [[1, 'United States', '2', '3x3x3 Cube, 2x2x2 Cube'], [2, 'Germany', '1', '3x3x3 Cube'], [2, 'Canada', '1', '2x2x2 Cube']]);
  assert.deepEqual(await table(hub, id, { of: 'competition', level: 'country', region: 'US', date: '2010-12-31' }), [[1, 'Alpha2010', '2', '3x3x3 Cube, Magic']]);
});

test('world records by country, all of them and those of a day', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'world-records-by-country'), [[1, 'United States', '10'], [2, 'Germany', '3'], [3, 'Canada', '2']]);
  assert.deepEqual(await table(hub, 'world-records-by-country', { event: '333', region: 'europe', date: '2010-12-31' }), [[1, 'Germany', '1']]);
  const id = 'current-world-records-by-country';
  assert.deepEqual(await table(hub, id), [[1, 'Canada', '2', 'Dee Delta'], [1, 'Germany', '2', 'Cy Cyan'], [1, 'United States', '2', 'Bob Beta']]);
  // At the end of 2010 Ann and Cy share the single of 3x3x3: it counts for both countries.
  assert.deepEqual(await table(hub, id, { date: '2010-12-31' }), [[1, 'Germany', '3', 'Cy Cyan'], [2, 'United States', '2', 'Ann Alpha']]);
  assert.deepEqual(await table(hub, id, { region: 'north-america', date: '2011-12-31' }), [[1, 'United States', '4', 'Ann Alpha, Bob Beta']]);
});

test('most records at a competition: of one person at a level, and of everybody by score', async () => {
  const hub = world();
  const id = 'most-records-at-a-competition';
  assert.deepEqual(await table(hub, id, { event: '222' }), [[1, 'Ann Alpha', 'Worlds2011', '2'], [1, 'Dee Delta', 'Delta2012', '2'], [3, 'Ann Alpha', 'Long2012', '1']]);
  // Cy's two world records in Magic are European records too.
  assert.deepEqual(await table(hub, id, { level: 'continent', region: 'DE' }),
    [[1, 'Cy Cyan', 'Alpha2010', '4'], [2, 'Cy Cyan', 'Beta2010', '2'], [2, 'Cy Cyan', 'Worlds2011', '2'], [2, 'Cy Cyan', 'Delta2012', '2']]);
  assert.deepEqual(await table(hub, id, { by: 'competition', level: 'score' }), [[1, 'Alpha2010', '51', '4', '2', '1'], [1, 'Worlds2011', '51', '4', '2', '1'],
    [3, 'Delta2012', '50', '4', '2', '0'], [4, 'Beta2010', '25', '2', '1', '0'], [5, 'Long2012', '10', '1', '0', '0']]);
  assert.deepEqual(await table(hub, id, { by: 'competition', level: 'score', region: 'DE', date: '2010-12-31' }), [[1, 'Beta2010', '25', '2', '1', '0']]);
});

test('longest standing records: equal records stand together, and the newest to the chosen day', async () => {
  const hub = world();
  const id = 'longest-standing-records';
  assert.deepEqual(await table(hub, id, { event: '333', date: '2011-12-31' }), [
    [1, '3x3x3 Cube', 'Single', '477 days', '9.00', 'Ann Alpha', 'Alpha2010', 'May 2, 2011'],
    [2, '3x3x3 Cube', 'Single', '422 days', '9.00', 'Cy Cyan', 'Beta2010', 'May 2, 2011'],
    [2, '3x3x3 Cube', 'Average', '422 days', '9.90', 'Ann Alpha', 'Beta2010', 'May 2, 2011'],
    [4, '3x3x3 Cube', 'Single', '243 days', '8.80', 'Bob Beta', 'Worlds2011', ''],
    [4, '3x3x3 Cube', 'Average', '243 days', '9.80', 'Bob Beta', 'Worlds2011', ''],
    [6, '3x3x3 Cube', 'Average', '55 days', '10.00', 'Ann Alpha', 'Alpha2010', 'Mar 6, 2010']]);
  // Ann's 2.95 came after Dee's 2.90 by the last days of the two competitions: it is not listed.
  assert.deepEqual(await table(hub, id, { event: '222' }), [
    [1, '2x2x2 Cube', 'Single', '398 days', '3.00', 'Ann Alpha', 'Worlds2011', 'Jun 3, 2012'],
    [1, '2x2x2 Cube', 'Average', '398 days', '3.50', 'Ann Alpha', 'Worlds2011', 'Jun 3, 2012'],
    [3, '2x2x2 Cube', 'Single', '211 days', '2.90', 'Dee Delta', 'Delta2012', ''],
    [3, '2x2x2 Cube', 'Average', '211 days', '3.40', 'Dee Delta', 'Delta2012', '']]);
  // The records of a country: its national records, and the world records of its people.
  assert.deepEqual(await table(hub, id, { region: 'CA' }), [
    [1, '3x3x3 Cube', 'Single', '1,086 days', '12.00', 'Dee Delta', 'Alpha2010', ''],
    [2, '2x2x2 Cube', 'Single', '398 days', '3.10', 'Dee Delta', 'Worlds2011', 'Jun 3, 2012'],
    [3, '2x2x2 Cube', 'Single', '211 days', '2.90', 'Dee Delta', 'Delta2012', ''],
    [3, '2x2x2 Cube', 'Average', '211 days', '3.40', 'Dee Delta', 'Delta2012', '']]);
  // An event that is no longer held is not in the list of all events, but can be chosen.
  assert.ok(!(await table(hub, id)).some((row) => row[1] === 'Magic'));
  assert.deepEqual(await table(hub, id, { event: 'magic' }), [[1, 'Magic', 'Single', '1,086 days', '1.00', 'Cy Cyan', 'Alpha2010', ''],
    [1, 'Magic', 'Average', '1,086 days', '1.20', 'Cy Cyan', 'Alpha2010', '']]);
});

test('longest streak of records: two or more in a row, ended by somebody else', async () => {
  const hub = world();
  const id = 'longest-streak-of-world-records';
  assert.deepEqual(await table(hub, id), [
    [1, '2', '3x3x3 Cube', 'Single', 'Bob Beta', 'Worlds2011', '', '1.67'],
    [1, '2', '3x3x3 Cube', 'Average', 'Bob Beta', 'Worlds2011', '', '1.67'],
    [1, '2', '3x3x3 Cube', 'Average', 'Ann Alpha', 'Alpha2010', 'Worlds2011', '1.31']]);
  assert.deepEqual(await table(hub, id, { date: '2011-12-31' }), [[1, '2', '3x3x3 Cube', 'Average', 'Ann Alpha', 'Alpha2010', 'Worlds2011', '1.31']]);
  assert.deepEqual(await table(hub, id, { region: 'DE' }), [[1, '4', '3x3x3 Cube', 'Single', 'Cy Cyan', 'Alpha2010', '', '2.97'],
    [1, '4', '3x3x3 Cube', 'Average', 'Cy Cyan', 'Alpha2010', '', '2.97']]);
});

test('potentially seen world records: those of the competitions somebody was at, their own too', async () => {
  const hub = world();
  const id = 'potentially-seen-world-records';
  assert.deepEqual(await table(hub, id), [[1, 'Cy Cyan', '14'], [2, 'Bob Beta', '12'], [2, 'Dee Delta', '12'], [4, 'Ann Alpha', '11']]);
  assert.deepEqual(await table(hub, id, { region: 'US', date: '2010-12-31' }), [[1, 'Ann Alpha', '6'], [2, 'Bob Beta', '4']]);
});

test('World Championship records: the best of each event there, whatever was done elsewhere', async () => {
  const hub = world();
  const id = 'world-championship-records';
  assert.deepEqual(await table(hub, id), [[undefined, '3x3x3 Cube', '8.80', 'Bob Beta', 'Worlds2011'], [undefined, '2x2x2 Cube', '3.00', 'Ann Alpha', 'Worlds2011']]);
  assert.deepEqual(await table(hub, id, { events: 'all' }), [[undefined, '3x3x3 Cube', '8.80', 'Bob Beta', 'Worlds2011'],
    [undefined, '2x2x2 Cube', '3.00', 'Ann Alpha', 'Worlds2011'], [undefined, 'Magic', '1.10', 'Cy Cyan', 'Worlds2011'], [undefined, 'Magic', '1.10', 'Ann Alpha', 'Worlds2011']]);
  assert.deepEqual(await table(hub, id, { kind: 'average', events: 'all' }), [[undefined, '3x3x3 Cube', '9.80', 'Bob Beta', 'Worlds2011'],
    [undefined, '2x2x2 Cube', '3.50', 'Ann Alpha', 'Worlds2011'], [undefined, 'Magic', '1.30', 'Cy Cyan', 'Worlds2011']]);
  assert.deepEqual(await table(hub, id, { region: 'CA' }), [[undefined, '2x2x2 Cube', '3.10', 'Dee Delta', 'Worlds2011']]);      // her DNF in 3x3x3 is no result
  assert.deepEqual(await table(hub, id, { date: '2010-12-31' }), []);
});
