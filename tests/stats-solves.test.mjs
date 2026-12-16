// The statistics about solves and milestones (js/stats/solves.js), on two small worlds whose numbers are
// worked out by hand.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import family from '../js/stats/solves.js';
import { fixture, run } from './stats-fixture.mjs';

const find = (id) => family.find((statistic) => statistic.id === id);
const table = async (hub, id, options) => (await run(hub, find(id), options)).table;

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';
const DEE = '2010DEED01';
const EVE = '2010EVEE01';
const PEOPLE = [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta'], [EVE, 'Eve Echo']];

// Four competitions. From the last day of Alpha (10 January 2010) it is 55 days to Beta, 356 to Gamma, which
// ends on New Year's Day, and 525 to Delta; from Beta to Delta it is 470.
// Solved / attempted per competition:   Alpha      Beta      Gamma     Delta
//   Ann                                 15 / 15    5 / 7     5 / 5     6 / 7
//   Bob                                  9 / 10              9 / 11   10 / 10
//   Cy                                   8 / 10    5 / 5     5 / 5 (the magic, which is retired)
//   Dee                                           10 / 10    4 / 5    10 / 12
const world = () => fixture({
  competitions: [
    ['Alpha2010', 'USA', '2010-01-09', '2010-01-10'],
    ['Beta2010', 'Germany', '2010-03-06', '2010-03-06'],
    ['Gamma2010', 'USA', '2010-12-31', '2011-01-01'],
    ['Delta2011', 'Canada', '2011-06-18', '2011-06-19'],
  ],
  people: PEOPLE,
  results: [
    ['Alpha2010', '333', '1', 'a', 1, ANN, 'USA', 1200, 1300, [1300, 1200, 1400, 1300, 1300]],
    ['Alpha2010', '333', '1', 'a', 2, BOB, 'USA', 1500, 1600, [1500, 1600, 1700, 1600, -1]],
    ['Alpha2010', '333', '1', 'a', 3, CY, 'Germany', 1800, -1, [1800, -1, -1, 1900, 2000]],
    ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 1100, 1250, [1100, 1300, 1300, 1250, 1200]],
    ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 1500, 1550, [1500, 1550, 1600, 1550, 1550]],
    ['Alpha2010', '222', 'f', 'a', 1, ANN, 'USA', 400, 500, [400, 500, 600, 500, 500]],
    ['Alpha2010', '222', 'f', 'a', 2, CY, 'Germany', 450, 550, [450, 550, 650, 550, 550]],

    ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 1700, 1850, [1700, 1800, 1900, 1850, 1900]],
    ['Beta2010', '333', 'f', 'a', 2, ANN, 'USA', 1250, 1350, [1250, 1350, 1450, 1350, 1350]],       // no personal record
    ['Beta2010', '333', 'f', 'a', 3, DEE, 'Canada', 2000, 2200, [2000, 2200, 2400, 2200, 2200]],
    ['Beta2010', '222', 'f', 'a', 1, DEE, 'Canada', 600, 700, [600, 700, 800, 700, 700]],
    ['Beta2010', '222', 'f', 'a', 2, ANN, 'USA', -1, -1, [-1, -1, -2]],

    ['Gamma2010', '333', 'f', 'a', 1, ANN, 'USA', 1100, 1300, [1100, 1300, 1500, 1300, 1300]],      // equals her best single
    ['Gamma2010', '333', 'f', 'a', 2, BOB, 'USA', 1400, 1500, [1400, 1500, 1600, 1500, 1500]],
    ['Gamma2010', '333', 'f', 'a', 3, DEE, 'Canada', 2100, 2300, [2100, 2300, 2300, 2300, -1]],     // no personal record
    ['Gamma2010', '222', 'f', 'a', 1, BOB, 'USA', 500, -1, [500, -1, -1, 600, 700]],                // a single and no average
    ['Gamma2010', '333mbf', 'f', '1', 1, BOB, 'USA', 970360001, 0, [970360001]],
    ['Gamma2010', 'magic', 'f', 'a', 1, CY, 'Germany', 150, 200, [150, 200, 250, 200, 200]],

    ['Delta2011', '333', 'f', 'a', 1, ANN, 'USA', 950, 990, [950, 990, 1000, 980, 1000]],
    ['Delta2011', '333', 'f', 'a', 2, DEE, 'Canada', 980, 995, [980, 995, 1000, 990, 1000]],
    ['Delta2011', '333', 'f', 'a', 3, BOB, 'USA', 1400, 1600, [1400, 1600, 1800, 1600, 1600]],
    ['Delta2011', '222', 'f', 'a', 1, BOB, 'USA', 550, 650, [550, 650, 750, 650, 650]],
    ['Delta2011', '222', 'f', 'a', 2, DEE, 'Canada', 650, 750, [650, 750, 850, 750, 750]],
    ['Delta2011', '333mbf', 'f', '2', 1, ANN, 'USA', 980360000, 0, [980360000, -1]],
    ['Delta2011', '333mbf', 'f', '2', 2, DEE, 'Canada', -1, 0, [-1, -1]],
  ],
});

// A world with enough solves for a milestone: `count` rows of five solves each for somebody at a competition.
const many = (comp, person, country, count) => Array.from({ length: count },
  (_row, at) => [comp, '333', '1', 'a', at + 1, person, country, 900, 1000, [900, 1000, 1100, 1000, 1000]]);
const bigWorld = () => fixture({
  competitions: [
    ['Mile1', 'USA', '2012-01-07', '2012-01-07'],
    ['Mile2', 'Germany', '2012-02-04', '2012-02-05'],
    ['Mile3', 'USA', '2012-03-03', '2012-03-03'],
    ['Mile4', 'Canada', '2012-04-07', '2012-04-07'],
  ],
  people: PEOPLE,
  results: [
    ...many('Mile1', ANN, 'USA', 100), ...many('Mile2', ANN, 'USA', 100),                 // 500 and 500: there after 29 days
    ['Mile1', '333', 'f', 'a', 1, BOB, 'USA', 900, 1000, [900, 1000, 1100, 1000, -1]],    // 4, then 995, and the last one at Mile4
    ...many('Mile3', BOB, 'USA', 199),
    ['Mile4', '333', 'f', 'a', 1, BOB, 'USA', 900, -1, [900, -1, -1]],
    ...many('Mile2', CY, 'Germany', 200),                                                 // all of them at a first competition
    ...many('Mile1', DEE, 'Canada', 100), ...many('Mile3', DEE, 'Canada', 100),
    ...many('Mile1', EVE, 'France', 199),                                                 // 995: not there
  ],
});

test('most solves by one person at a competition: everybody once, with their best competition', async () => {
  const hub = world();
  const id = 'most-solves-by-a-person-at-a-competition';
  assert.deepEqual(await table(hub, id), [[1, 'Ann Alpha', '15', '15', 'Alpha2010'], [2, 'Bob Beta', '10', '10', 'Delta2011'],
    [2, 'Dee Delta', '10', '10', 'Beta2010'], [4, 'Cy Cyan', '8', '10', 'Alpha2010']]);        // Dee: the earlier of her two tens
  assert.deepEqual(await table(hub, id, { region: 'US', date: '2010-06-01' }), [[1, 'Ann Alpha', '15', '15', 'Alpha2010'], [2, 'Bob Beta', '9', '10', 'Alpha2010']]);
  assert.deepEqual(await table(hub, id, { event: '222', region: 'north-america' }),
    [[1, 'Ann Alpha', '5', '5', 'Alpha2010'], [1, 'Bob Beta', '5', '5', 'Delta2011'], [1, 'Dee Delta', '5', '5', 'Beta2010']]);
});

test('most solves in a year: a competition belongs to the year of its last day', async () => {
  const hub = world();
  const id = 'most-solves-in-a-year';
  assert.deepEqual(await table(hub, id), [[1, 'Bob Beta', '19', '21'], [2, 'Dee Delta', '14', '17'], [3, 'Ann Alpha', '11', '12'], [4, 'Cy Cyan', '5', '5']]);
  const of2010 = [[1, 'Ann Alpha', '20', '22'], [2, 'Cy Cyan', '13', '15'], [3, 'Dee Delta', '10', '10'], [4, 'Bob Beta', '9', '10']];
  assert.deepEqual(await table(hub, id, { year: '2010' }), of2010);
  assert.deepEqual(await table(hub, id, { region: 'US', date: '2011-01-01' }), [[1, 'Bob Beta', '9', '11'], [2, 'Ann Alpha', '5', '5']]);
  // On an earlier day the year is that of the day - Alpha and Beta were over by June - and a later one is not offered.
  assert.deepEqual(await table(hub, id, { date: '2010-06-01' }), of2010);
  assert.deepEqual(await table(hub, id, { year: '2011', date: '2010-06-01' }), of2010);
  assert.deepEqual(await table(hub, id, { date: '2010-02-01' }), [[1, 'Ann Alpha', '15', '15'], [2, 'Bob Beta', '9', '10'], [3, 'Cy Cyan', '8', '10']]);
});

test('the shortest time to a number of solves', async () => {
  const hub = bigWorld();
  const id = 'solves-milestones';
  assert.deepEqual(await table(hub, id), [[1, 'Cy Cyan', '0', 'Mile2', 'Feb 5, 2012'], [2, 'Ann Alpha', '29', 'Mile2', 'Feb 5, 2012'],
    [3, 'Dee Delta', '56', 'Mile3', 'Mar 3, 2012'], [4, 'Bob Beta', '91', 'Mile4', 'Apr 7, 2012']]);
  assert.deepEqual(await table(hub, id, { region: 'US', date: '2012-03-10' }), [[1, 'Ann Alpha', '29', 'Mile2', 'Feb 5, 2012']]);
  assert.deepEqual(await table(hub, id, { milestone: '5000' }), []);
});

test('the longest time to a result under a barrier', async () => {
  const hub = world();
  const id = 'longest-time-to-sub-10';
  assert.deepEqual(await table(hub, id), [[1, 'Ann Alpha', '1.44', '525', 'Delta2011', '9.90'], [2, 'Dee Delta', '1.29', '470', 'Delta2011', '9.95']]);
  assert.deepEqual(await table(hub, id, { under: '20' }), [[1, 'Dee Delta', '1.29', '470', 'Delta2011', '9.95'], [2, 'Cy Cyan', '0.15', '55', 'Beta2010', '18.50'],
    [3, 'Ann Alpha', '0.00', '0', 'Alpha2010', '13.00'], [3, 'Bob Beta', '0.00', '0', 'Alpha2010', '16.00']]);
  // Bob's 15.00 is not under 15, and Ann's first single was 12.00 itself.
  assert.deepEqual(await table(hub, id, { under: '15', region: 'US', date: '2011-01-01' }), [[1, 'Ann Alpha', '0.00', '0', 'Alpha2010', '13.00']]);
  assert.deepEqual(await table(hub, id, { under: '12', kind: 'single' }),
    [[1, 'Dee Delta', '1.29', '470', 'Delta2011', '9.80'], [2, 'Ann Alpha', '0.00', '0', 'Alpha2010', '11.00']]);
});

test('the shortest time to all singles, and to all singles and averages', async () => {
  const hub = world();
  // The magic is retired and asks for nothing. Bob had his three singles at Gamma, his 2x2x2 average only at Delta.
  assert.deepEqual(await table(hub, 'shortest-time-to-all-singles'), [[1, 'Bob Beta', '356', 'Gamma2010'], [2, 'Ann Alpha', '525', 'Delta2011']]);
  assert.deepEqual(await table(hub, 'shortest-time-to-all-singles-and-averages'), [[1, 'Ann Alpha', '525', 'Delta2011'], [1, 'Bob Beta', '525', 'Delta2011']]);
  assert.deepEqual(await table(hub, 'all-events-achievers'), [[1, 'Ann Alpha', '525', 'Jun 19, 2011'], [1, 'Bob Beta', '525', 'Jun 19, 2011']]);
  assert.deepEqual(await table(hub, 'shortest-time-to-all-singles', { date: '2011-01-01' }), [[1, 'Bob Beta', '356', 'Gamma2010']]);
  // Before the first multi-blind there were two events to have, and all of them could be had at a first competition.
  assert.deepEqual(await table(hub, 'shortest-time-to-all-singles', { date: '2010-06-01' }),
    [[1, 'Ann Alpha', '0', 'Alpha2010'], [1, 'Cy Cyan', '0', 'Alpha2010'], [1, 'Dee Delta', '0', 'Beta2010']]);
  assert.deepEqual(await table(hub, 'shortest-time-to-all-singles-and-averages', { date: '2010-06-01' }),
    [[1, 'Ann Alpha', '0', 'Alpha2010'], [1, 'Dee Delta', '0', 'Beta2010'], [3, 'Cy Cyan', '55', 'Beta2010']]);      // Cy's first average was a DNF
  assert.deepEqual(await table(hub, 'all-events-achievers', { region: 'DE', date: '2010-06-01' }), [[1, 'Cy Cyan', '55', 'Mar 6, 2010']]);
  assert.deepEqual(await table(hub, 'shortest-time-to-all-singles', { region: 'CA' }), []);                           // Dee's multi-blind was a DNF
});

test('the longest streak of competitions with a personal record', async () => {
  const hub = world();
  const id = 'longest-streak-of-personal-records';
  // Ann set none at Beta, and equalled her best single at Gamma: that counts. Dee has two streaks of one.
  assert.deepEqual(await table(hub, id), [[1, 'Bob Beta', '3', 'Alpha2010', ''], [1, 'Cy Cyan', '3', 'Alpha2010', ''],
    [3, 'Ann Alpha', '2', 'Gamma2010', ''], [4, 'Dee Delta', '1', 'Beta2010', 'Gamma2010']]);
  assert.deepEqual(await table(hub, id, { date: '2010-06-01' }), [[1, 'Cy Cyan', '2', 'Alpha2010', ''], [2, 'Ann Alpha', '1', 'Alpha2010', 'Beta2010'],
    [2, 'Bob Beta', '1', 'Alpha2010', ''], [2, 'Dee Delta', '1', 'Beta2010', '']]);
  assert.deepEqual(await table(hub, id, { region: 'US', date: '2010-06-01' }), [[1, 'Ann Alpha', '1', 'Alpha2010', 'Beta2010'], [1, 'Bob Beta', '1', 'Alpha2010', '']]);
});
