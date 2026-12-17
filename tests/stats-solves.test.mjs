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

// Four competitions for the results under a barrier, a month apart. The 3x3x3 rows of everybody, in their order
// (a time is in hundredths of a second, -1 a DNF and -2 a DNS):
//   Ann  Jan first round  9.00  9.50  9.90  9.80  9.70   average 9.67
//        Jan final        9.90 11.00  9.00  9.00  9.00           9.30
//        Feb first round  8.00  8.00  8.00  8.00  8.00           8.00
//        Feb final, head to head: 12.00 7.00 8.00 9.00 DNF       none
//        Mar final        8.50  8.60  8.70  8.80  8.90           8.70
//        Apr final        9.00  9.00  9.00  9.00 15.00           9.00
//   Bob  Jan first round  9.50 10.00  9.00  9.00  9.00           9.17
//        Jan final        9.00  9.00  9.00  9.00  9.00           9.00
//        Feb first round  9.00  9.00  DNF   9.00  9.00           9.00
//        Feb final, head to head: 7.50 7.60 7.70                 none
//        Mar final       10.00  9.00  9.00  9.00  9.00           9.00
//        Apr final        9.00  DNF   DNF   9.00  9.00           DNF
//   Cy   Jan first round  8.00  8.50  DNS   8.70  8.60           8.60
//        Mar final        9.90  9.80  9.70  9.60  9.50           9.70
//        Apr final        9.00  9.00  9.00  9.00  9.00           9.00
//   Dee  Feb first round 15.00 16.00                             none
// And in Fewest Moves, means of three: Ann 24 25 26 (25.00) in January and 23 24 24 (23.67) in March, Bob 22 24 26
// (24.00) and 25 25 25 (25.00), Cy 20 DNF 30 (DNF) in January.
const barrierWorld = () => fixture({
  competitions: [
    ['Jan2012', 'USA', '2012-01-07', '2012-01-07'], ['Feb2012', 'USA', '2012-02-04', '2012-02-04'],
    ['Mar2012', 'USA', '2012-03-03', '2012-03-03'], ['Apr2012', 'USA', '2012-04-07', '2012-04-07'],
  ],
  people: PEOPLE,
  results: [
    ['Jan2012', '333', '1', 'a', 1, CY, 'Germany', 800, 860, [800, 850, -2, 870, 860]],
    ['Jan2012', '333', '1', 'a', 2, BOB, 'USA', 900, 917, [950, 1000, 900, 900, 900]],
    ['Jan2012', '333', '1', 'a', 3, ANN, 'USA', 900, 967, [900, 950, 990, 980, 970]],
    ['Jan2012', '333', 'f', 'a', 1, BOB, 'USA', 900, 900, [900, 900, 900, 900, 900]],
    ['Jan2012', '333', 'f', 'a', 2, ANN, 'USA', 900, 930, [990, 1100, 900, 900, 900]],
    ['Feb2012', '333', '1', 'a', 1, ANN, 'USA', 800, 800, [800, 800, 800, 800, 800]],
    ['Feb2012', '333', '1', 'a', 2, BOB, 'USA', 900, 900, [900, 900, -1, 900, 900]],
    ['Feb2012', '333', '1', 'a', 3, DEE, 'Canada', 1500, 0, [1500, 1600]],
    ['Feb2012', '333', 'f', 'h', 1, ANN, 'USA', 700, 0, [1200, 700, 800, 900, -1]],
    ['Feb2012', '333', 'f', 'h', 2, BOB, 'USA', 750, 0, [750, 760, 770]],
    ['Mar2012', '333', 'f', 'a', 1, ANN, 'USA', 850, 870, [850, 860, 870, 880, 890]],
    ['Mar2012', '333', 'f', 'a', 2, BOB, 'USA', 900, 900, [1000, 900, 900, 900, 900]],
    ['Mar2012', '333', 'f', 'a', 3, CY, 'Germany', 950, 970, [990, 980, 970, 960, 950]],
    ['Apr2012', '333', 'f', 'a', 1, ANN, 'USA', 900, 900, [900, 900, 900, 900, 1500]],
    ['Apr2012', '333', 'f', 'a', 2, CY, 'Germany', 900, 900, [900, 900, 900, 900, 900]],
    ['Apr2012', '333', 'f', 'a', 3, BOB, 'USA', 900, -1, [900, -1, -1, 900, 900]],
    ['Jan2012', '333fm', 'f', 'm', 1, BOB, 'USA', 22, 2400, [22, 24, 26]],
    ['Jan2012', '333fm', 'f', 'm', 2, ANN, 'USA', 24, 2500, [24, 25, 26]],
    ['Jan2012', '333fm', 'f', 'm', 3, CY, 'Germany', 20, -1, [20, -1, 30]],
    ['Mar2012', '333fm', 'f', 'm', 1, ANN, 'USA', 23, 2367, [23, 24, 24]],
    ['Mar2012', '333fm', 'f', 'm', 2, BOB, 'USA', 25, 2500, [25, 25, 25]],
    ['Jan2012', '555', 'f', 'a', 1, ANN, 'USA', 4500, 4800, [4500, 4700, 4800, 4900, 5200]],
  ],
});

test('pure averages under a barrier: every solve of the average is under it', async () => {
  const hub = barrierWorld();
  const id = 'pure-sub-x-averages';
  // Ann's January final has an 11.00 and her April final a 15.00. Bob's 10.00 is not under 10, and a DNF or a DNS
  // is no solve under anything: Cy's first average does not count, though it is 8.60.
  assert.deepEqual(await table(hub, id, { under: '10' }),
    [[1, 'Ann Alpha', '3', 'Jan2012'], [2, 'Cy Cyan', '2', 'Mar2012'], [3, 'Bob Beta', '1', 'Jan2012']]);
  assert.deepEqual(await table(hub, id, { under: '9' }), [[1, 'Ann Alpha', '2', 'Feb2012']]);
  assert.deepEqual(await table(hub, id, { under: '10', date: '2012-02-04' }), [[1, 'Ann Alpha', '2', 'Jan2012'], [2, 'Bob Beta', '1', 'Jan2012']]);
  assert.deepEqual(await table(hub, id, { under: '10', region: 'DE' }), [[1, 'Cy Cyan', '2', 'Mar2012']]);
  // In Fewest Moves the barrier is a number of moves, and a mean of three counts like an average.
  assert.deepEqual(await table(hub, id, { event: '333fm', under: '26' }),
    [[1, 'Ann Alpha', '1', 'Mar2012'], [1, 'Bob Beta', '1', 'Mar2012']]);
  assert.deepEqual(await table(hub, id, { event: '333fm', under: '27' }),
    [[1, 'Ann Alpha', '2', 'Jan2012'], [1, 'Bob Beta', '2', 'Jan2012']]);
});

test('the longest streak of solves under a barrier', async () => {
  const hub = barrierWorld();
  const id = 'longest-streak-of-sub-x-solves';
  // Ann: six, the 11.00, then seventeen until the 15.00. Bob: one, the 10.00, then ten until the DNF.
  // Cy's DNS is no attempt, and his fourteen go on.
  assert.deepEqual(await table(hub, id, { under: '10' }),
    [[1, 'Ann Alpha', '17', 'Jan2012', 'Apr2012'], [2, 'Cy Cyan', '14', 'Jan2012', ''], [3, 'Bob Beta', '10', 'Jan2012', 'Feb2012']]);
  assert.deepEqual(await table(hub, id, { under: '10', date: '2012-03-03' }),
    [[1, 'Ann Alpha', '13', 'Jan2012', ''], [2, 'Bob Beta', '10', 'Jan2012', 'Feb2012'], [3, 'Cy Cyan', '9', 'Jan2012', '']]);
  // A head-to-head final is left out: its 12.00 does not end Ann's streak under 9, and Bob's three solves under 9
  // there are his only ones.
  assert.deepEqual(await table(hub, id, { under: '9' }), [[1, 'Ann Alpha', '10', 'Feb2012', 'Apr2012'], [2, 'Cy Cyan', '4', 'Jan2012', 'Mar2012']]);
  // A streak can begin and end at one competition.
  assert.deepEqual(await table(hub, id, { event: '333fm', under: '25' }),
    [[1, 'Ann Alpha', '3', 'Mar2012', ''], [2, 'Bob Beta', '2', 'Jan2012', 'Jan2012'], [3, 'Cy Cyan', '1', 'Jan2012', 'Jan2012']]);
});

test('the longest streak of averages under a barrier', async () => {
  const hub = barrierWorld();
  const id = 'longest-streak-of-sub-x-averages';
  // A round without an average is left out, a DNF average ends a streak, and the average need not be a pure one.
  assert.deepEqual(await table(hub, id, { under: '10' }),
    [[1, 'Ann Alpha', '5', 'Jan2012', ''], [2, 'Bob Beta', '4', 'Jan2012', 'Apr2012'], [3, 'Cy Cyan', '3', 'Jan2012', '']]);
  assert.deepEqual(await table(hub, id, { under: '9' }), [[1, 'Ann Alpha', '2', 'Feb2012', 'Apr2012'], [2, 'Cy Cyan', '1', 'Jan2012', 'Mar2012']]);
  assert.deepEqual(await table(hub, id, { event: '333fm', under: '25' }), [[1, 'Ann Alpha', '1', 'Mar2012', ''], [1, 'Bob Beta', '1', 'Jan2012', 'Mar2012']]);
  // Pure averages only: Ann's January final (an 11.00) ends her first streak, and her April final (a 15.00) the
  // one of two that follows. Cy's first average has a DNS, and Bob's only pure one is his January final.
  assert.deepEqual(await table(hub, id, { under: '10', averages: 'pure' }),
    [[1, 'Ann Alpha', '2', 'Feb2012', 'Apr2012'], [1, 'Cy Cyan', '2', 'Mar2012', ''], [3, 'Bob Beta', '1', 'Jan2012', 'Feb2012']]);
  assert.deepEqual(await table(hub, id, { event: '333fm', under: '26', averages: 'pure' }), [[1, 'Ann Alpha', '1', 'Mar2012', ''], [1, 'Bob Beta', '1', 'Mar2012', '']]);
  // The solves are read for the pure streaks alone.
  assert.deepEqual([find(id).also({}), find(id).also({ averages: 'pure' })], [[], ['attempts']]);
  assert.equal((await run(hub, find(id), { averages: 'no' })).o.averages, 'all');
});

test('the barriers an event offers, and the one a list begins with', async () => {
  const hub = barrierWorld();
  const pure = find('pure-sub-x-averages');
  const [barrier] = pure.choices;
  const labels = (event) => barrier.values(hub, { event }).map(([, label]) => label);
  assert.deepEqual(labels('333'), ['3', '3.5', '4', '4.5', '5', '5.5', '6', '6.5', '7', '7.5', '8', '9', '10', '11', '12', '13', '14', '15', '16', '18', '20', '22',
    '25', '28', '30']);
  assert.deepEqual(labels('555'), ['28', '30', '35', '40', '45', '50', '55', '1:00', '1:10', '1:20', '1:30', '1:40', '1:50', '2:00', '2:15', '2:30', '2:45', '3:00']);
  assert.deepEqual(labels('333fm'), ['16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '32', '35', '40', '45', '50', '60', '80']);
  assert.deepEqual(barrier.values(hub, { event: '555' }).find(([, label]) => label === '2:15'), [135, '2:15']);
  // Each event begins with a barrier of its own, and one that is not offered gives way to it.
  for (const [given, under] of [[{}, 6], [{ under: '10' }, 10], [{ under: '9.5' }, 6], [{ event: '555' }, 50], [{ event: '555', under: '10' }, 50],
    [{ event: '333fm' }, 25], [{ event: '333fm', under: '60' }, 60]]) {
    assert.equal((await run(hub, pure, given)).o.under, under, JSON.stringify(given));
  }
  assert.deepEqual(await table(hub, pure.id, { event: '555' }), []);                                      // a 52.00 is not under 50
  assert.deepEqual(await table(hub, pure.id, { event: '555', under: '60' }), [[1, 'Ann Alpha', '1', 'Jan2012']]);
  // An event that is new to the list offers every barrier in seconds and begins with 10. Multi-Blind has no time to be under.
  assert.equal(barrier.values(hub, { event: 'new' }).length, 59);
  assert.equal(barrier.default({ event: 'new' }), 10);
  assert.deepEqual([{ format: 'time' }, { format: 'number' }, { format: 'multi' }].map(pure.event.only), [true, true, false]);
  // The three lists share the events and the barriers.
  for (const id of ['longest-streak-of-sub-x-solves', 'longest-streak-of-sub-x-averages']) {
    assert.deepEqual([find(id).choices[0], find(id).event, find(id).options], [barrier, pure.event, pure.options]);
  }
});
