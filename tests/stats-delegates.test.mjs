// Tests for the statistics about delegates and organizers (js/stats/delegates.js), on a small world of seven
// competitions.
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
//
// Who organized what:       Cube Club  Bob  Cy
//   Alpha2010    USA            x       x
//   Beta2010     Germany                     x
//   Gamma2010    USA            x       x
//   Delta2010    USA            x
//   Epsilon2011  Germany        x            x
//   Zeta2011     USA                                 (the export names nobody)
//   Eta2012      USA            x       x
// Cube Club is an organization; Bob Beta and Cy Cyan are competitors, and Cy Cyan is a delegate from Beta2010 on.
const world = () => fixture({
  competitions: [
    ['Alpha2010', 'USA', '2010-01-09', '2010-01-10', { delegates: ['Dee Legate', 'Ann Alpha'], organizers: ['Cube Club', 'Bob Beta'] }],
    ['Beta2010', 'Germany', '2010-04-10', '2010-04-10', { delegates: ['Dee Legate', 'Cy Cyan'], organizers: ['Cy Cyan'] }],
    ['Gamma2010', 'USA', '2010-07-10', '2010-07-11', { delegates: ['Ann Alpha', 'Dee Legate'], organizers: ['Bob Beta', 'Cube Club'] }],
    ['Delta2010', 'USA', '2010-10-09', '2010-10-09', { delegates: ['Dee Legate', 'Ann Alpha', 'Cy Cyan'], organizers: ['Cube Club'] }],
    ['Epsilon2011', 'Germany', '2011-01-08', '2011-01-09', { delegates: ['Dee Legate', 'Cy Cyan'], organizers: ['Cy Cyan', 'Cube Club'] }],
    ['Zeta2011', 'USA', '2011-07-09', '2011-07-10', { delegates: ['Ann Alpha', 'Zed Zulu'] }],
    ['Eta2012', 'USA', '2012-01-10', '2012-01-10', { delegates: ['Ann Alpha', 'Dee Legate'], organizers: ['Bob Beta', 'Cube Club'] }],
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

test('the organizers have the same four lists, with their own names', async () => {
  const hub = world();
  assert.deepEqual(family.map((statistic) => [statistic.group, statistic.id]), [
    ['Delegates', 'delegated-competitions-per-year'], ['Delegates', 'most-delegated-competitions'],
    ['Delegates', 'most-frequent-delegate-pairs'], ['Delegates', 'most-records-delegated'],
    ['Organizers', 'organized-competitions-per-year'], ['Organizers', 'most-organized-competitions'],
    ['Organizers', 'most-frequent-organizer-pairs'], ['Organizers', 'most-records-organized']]);
  // An organizer who has been a delegate by the day is marked.
  assert.deepEqual((await run(hub, find('most-organized-competitions'))).table, [[1, 'Cube Club', '5'], [2, 'Bob Beta', '3'], [3, 'Cy Cyan (delegate)', '2']]);
  assert.deepEqual((await run(hub, find('most-organized-competitions'), { region: 'DE' })).table, [[1, 'Cy Cyan (delegate)', '2'], [2, 'Cube Club', '1']]);
  assert.deepEqual((await run(hub, find('most-organized-competitions'), { date: '2010-07-10' })).table,
    [[1, 'Bob Beta', '1'], [1, 'Cube Club', '1'], [1, 'Cy Cyan (delegate)', '1']]);
  // Cube Club from 10 January 2010 to 10 January 2012, as Dee Legate above; nobody else has five.
  assert.deepEqual((await run(hub, find('organized-competitions-per-year'))).table, [[1, 'Cube Club', '2.50', '5', '2.00']]);
  assert.deepEqual((await run(hub, find('organized-competitions-per-year'), { region: 'US' })).table, []);
  assert.deepEqual((await run(hub, find('most-frequent-organizer-pairs'))).table, [[1, 'Bob Beta, Cube Club', '3'], [2, 'Cube Club, Cy Cyan (delegate)', '1']]);
  assert.deepEqual((await run(hub, find('most-records-organized'))).table, [
    [1, 'Cube Club', '11', '5', '3', '3'], [2, 'Bob Beta', '7', '5', '2', '0'], [3, 'Cy Cyan (delegate)', '4', '0', '1', '3']]);
  assert.deepEqual((await run(hub, find('most-records-organized'), { event: '222' })).table, [[1, 'Bob Beta', '3', '1', '2', '0'], [1, 'Cube Club', '3', '1', '2', '0']]);
  // A name that one competitor has, and only one, is theirs: the page links it. An organization is nobody's.
  const { d } = await run(hub, find('most-organized-competitions'));
  assert.deepEqual(d.organizers.names.map((name, at) => [name, d.organizers.person[at] < 0 ? null : d.personName(d.organizers.person[at])]),
    [['Cube Club', null], ['Bob Beta', 'Bob Beta'], ['Cy Cyan', 'Cy Cyan']]);
  // Only the delegates have a list of Jonatan Kłosko's to point to.
  assert.deepEqual(family.map((statistic) => Boolean(statistic.sources)), [true, true, true, true, false, false, false, false]);
});

test('most delegated and most organized competitions of one year: those whose last day is in it', async () => {
  const hub = world();
  const delegated = find('most-delegated-competitions');
  const organized = find('most-organized-competitions');
  assert.deepEqual((await run(hub, delegated, { year: '2010' })).table, [[1, 'Dee Legate', '4'], [2, 'Ann Alpha', '3'], [3, 'Cy Cyan', '2']]);
  assert.deepEqual((await run(hub, delegated, { year: '2011' })).table, [[1, 'Ann Alpha', '1'], [1, 'Cy Cyan', '1'], [1, 'Dee Legate', '1'], [1, 'Zed Zulu', '1']]);
  assert.deepEqual((await run(hub, delegated, { year: '2012' })).table, [[1, 'Ann Alpha', '1'], [1, 'Dee Legate', '1']]);
  assert.deepEqual((await run(hub, delegated, { year: '2010', region: 'DE' })).table, [[1, 'Cy Cyan', '1'], [1, 'Dee Legate', '1']]);
  assert.deepEqual((await run(hub, organized, { year: '2010' })).table, [[1, 'Cube Club', '3'], [2, 'Bob Beta', '2'], [3, 'Cy Cyan (delegate)', '1']]);
  assert.deepEqual((await run(hub, organized, { year: '2011' })).table, [[1, 'Cube Club', '1'], [1, 'Cy Cyan (delegate)', '1']]);
  // The year so far, for a day in it: Zeta2011 is not over on 9 January 2011.
  assert.deepEqual((await run(hub, delegated, { year: '2011', date: '2011-01-09' })).table, [[1, 'Cy Cyan', '1'], [1, 'Dee Legate', '1']]);
  // All years unless one is asked for, and for a year that the day has not reached.
  for (const given of [{}, { year: 'all' }, { year: '2009' }, { year: 'soon' }]) assert.equal((await run(hub, delegated, given)).o.year, 'all');
  const early = await run(hub, delegated, { year: '2011', date: '2010-12-31' });
  assert.equal(early.o.year, 'all');
  assert.deepEqual(early.table, [[1, 'Dee Legate', '4'], [2, 'Ann Alpha', '3'], [3, 'Cy Cyan', '2']]);
  assert.deepEqual(delegated.choices[0].values(hub, early.o), [['all', 'All years'], [2010, '2010']]);
  assert.deepEqual(organized.choices[0].values(hub).map(([value]) => value), ['all', 2012, 2011, 2010]);
});

test('a competition over New Year belongs to the year of its last day', async () => {
  const hub = fixture({
    competitions: [
      ['Early2010', 'USA', '2010-05-01', '2010-05-01', { delegates: ['Dee Legate'], organizers: ['Cube Club'] }],
      ['NewYear2011', 'USA', '2010-12-31', '2011-01-01', { delegates: ['Dee Legate', 'Ann Alpha'], organizers: ['Cube Club', 'Bob Beta'] }],
      ['Later2011', 'USA', '2011-06-04', '2011-06-04', { delegates: ['Ann Alpha'], organizers: ['Bob Beta'] }],
    ],
    people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta']],
    results: [
      ['Early2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000],
      ['NewYear2011', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000],
      ['NewYear2011', '333', 'f', 'a', 2, BOB, 'USA', 950, 1100],
      ['Later2011', '333', 'f', 'a', 1, BOB, 'USA', 900, 1000],
    ],
  });
  assert.deepEqual((await run(hub, find('most-delegated-competitions'), { year: '2010' })).table, [[1, 'Dee Legate', '1']]);
  assert.deepEqual((await run(hub, find('most-delegated-competitions'), { year: '2011' })).table, [[1, 'Ann Alpha', '2'], [2, 'Dee Legate', '1']]);
  assert.deepEqual((await run(hub, find('most-organized-competitions'), { year: '2010' })).table, [[1, 'Cube Club', '1']]);
  assert.deepEqual((await run(hub, find('most-organized-competitions'), { year: '2011' })).table, [[1, 'Bob Beta', '2'], [2, 'Cube Club', '1']]);
});

test('the organizers as people or as organizations, and who of them has been a delegate', async () => {
  // Who organized what:     Cube Club  Speed Team  Bob  Pat  Dee     the delegate    records there
  //   Alpha2010   USA           x                   x    x            Dee Legate      2 world
  //   Beta2010    Germany       x          x                  x       Bob Beta        1 national
  //   Gamma2011   USA           x          x        x    x            Dee Legate      1 world
  // Bob Beta is a competitor. Pat Parent and Dee Legate never competed, and the two others are organizations.
  const hub = fixture({
    competitions: [
      ['Alpha2010', 'USA', '2010-01-09', '2010-01-10', { delegates: ['Dee Legate'], organizers: ['Cube Club', 'Bob Beta', 'Pat Parent'] }],
      ['Beta2010', 'Germany', '2010-04-10', '2010-04-10', { delegates: ['Bob Beta'], organizers: ['Cube Club', 'Speed Team', 'Dee Legate'] }],
      ['Gamma2011', 'USA', '2011-07-09', '2011-07-10', { delegates: ['Dee Legate'], organizers: ['Bob Beta', 'Pat Parent', 'Speed Team', 'Cube Club'] }],
    ],
    people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta']],
    organizations: ['Cube Club', 'Speed Team'],
    results: [
      ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000, [], 'WR', 'WR'],
      ['Beta2010', '333', 'f', 'a', 1, BOB, 'USA', 950, 1100, [], 'NR', ''],
      ['Gamma2011', '333', 'f', 'a', 1, ANN, 'USA', 880, 1010, [], 'WR', ''],
    ],
  });
  const most = find('most-organized-competitions');
  const all = await run(hub, most);
  assert.deepEqual(all.table, [[1, 'Cube Club', '3'], [2, 'Bob Beta (delegate)', '2'], [2, 'Pat Parent', '2'], [2, 'Speed Team', '2'], [5, 'Dee Legate (delegate)', '1']]);
  assert.deepEqual(all.d.organizers.names, ['Cube Club', 'Bob Beta', 'Pat Parent', 'Speed Team', 'Dee Legate']);
  assert.deepEqual([[...all.d.organizers.organization], [...all.d.organizers.delegate]], [[1, 0, 0, 1, 0], [0, 1, 0, 0, 1]]);
  assert.deepEqual((await run(hub, most, { organizers: 'people' })).table, [[1, 'Bob Beta (delegate)', '2'], [1, 'Pat Parent', '2'], [3, 'Dee Legate (delegate)', '1']]);
  assert.deepEqual((await run(hub, most, { organizers: 'organizations' })).table, [[1, 'Cube Club', '3'], [2, 'Speed Team', '2']]);
  assert.deepEqual((await run(hub, most, { organizers: 'people', region: 'DE' })).table, [[1, 'Dee Legate (delegate)', '1']]);
  assert.deepEqual((await run(hub, most, { organizers: 'organizations', year: '2010' })).table, [[1, 'Cube Club', '2'], [2, 'Speed Team', '1']]);
  // By 1 February 2010 Bob Beta had not delegated yet, and Dee Legate, who had, had organized nothing.
  const early = await run(hub, most, { organizers: 'people', date: '2010-02-01' });
  assert.deepEqual(early.table, [[1, 'Bob Beta', '1'], [1, 'Pat Parent', '1']]);
  assert.deepEqual([...early.d.organizers.delegate], [0, 0, 0, 0, 1]);
  // Everybody unless the people or the organizations are asked for.
  for (const given of [{}, { organizers: 'all' }, { organizers: 'clubs' }]) assert.equal((await run(hub, most, given)).o.organizers, 'all');
  // A pair is of two people or of two organizations.
  const pairs = find('most-frequent-organizer-pairs');
  assert.deepEqual((await run(hub, pairs, { organizers: 'people' })).table, [[1, 'Bob Beta (delegate), Pat Parent', '2']]);
  assert.deepEqual((await run(hub, pairs, { organizers: 'organizations' })).table, [[1, 'Cube Club, Speed Team', '2']]);
  assert.equal((await run(hub, pairs)).table.length, 8);
  const records = find('most-records-organized');
  assert.deepEqual((await run(hub, records, { organizers: 'people' })).table,
    [[1, 'Bob Beta (delegate)', '3', '3', '0', '0'], [1, 'Pat Parent', '3', '3', '0', '0'], [3, 'Dee Legate (delegate)', '1', '0', '0', '1']]);
  assert.deepEqual((await run(hub, records, { organizers: 'organizations' })).table, [[1, 'Cube Club', '4', '3', '0', '1'], [2, 'Speed Team', '2', '1', '0', '1']]);
  // Every list of the organizers has the choice, and none of the delegates.
  assert.deepEqual(family.map((statistic) => (statistic.choices || []).map((choice) => choice.key)),
    [['min'], ['year'], [], [], ['min', 'organizers'], ['year', 'organizers'], ['organizers'], ['organizers']]);
});
