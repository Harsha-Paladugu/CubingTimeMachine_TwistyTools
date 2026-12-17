// The statistics about results (js/stats/results.js), each on a small world whose numbers are worked out by hand.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, run } from './stats-fixture.mjs';
import { dayToISO, isoToDay } from '../js/core/dates.js';
import family from '../js/stats/results.js';

const find = (id) => family.find((statistic) => statistic.id === id);
const table = async (hub, id, options) => (await run(hub, find(id), options)).table;

const [ANN, BOB, CY, DEE, EVE, FAY] = ['2010ALPH01', '2010BETA01', '2010CYAN01', '2010DELT01', '2010ECHO01', '2010FOXX01'];

// Three competitions: Alpha (January 2010, USA), Beta (June 2010, Germany), Gamma (March 2011, USA). Ann, Bob and
// Fay stand for the USA, Cy and Eve for Germany, Dee for Canada; Fay begins at Beta.
const world = () => fixture({
  competitions: [['Alpha2010', 'USA', '2010-01-09', '2010-01-10'], ['Beta2010', 'Germany', '2010-06-05', '2010-06-06'],
    ['Gamma2011', 'USA', '2011-03-12', '2011-03-13']],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta'], [EVE, 'Eve Echo'], [FAY, 'Fay Fox']],
  results: [
    ['Alpha2010', '333', '1', 'a', 1, ANN, 'USA', 900, 1000, [900, 1000, 1100, 1000, 1000]],
    ['Alpha2010', '333', '1', 'a', 2, BOB, 'USA', 950, 1050, [950, 1000, 1100, 1100, -1]],
    ['Alpha2010', '333', '1', 'a', 3, CY, 'Germany', 1000, 1100, [1000, 1100, 1200, -1, -2]],
    ['Alpha2010', '333', '1', 'a', 4, DEE, 'Canada', 1100, 1200],
    ['Alpha2010', '333', '1', 'a', 5, EVE, 'Germany', 1150, 1210],
    ['Alpha2010', '333', 'f', 'a', 1, BOB, 'USA', 880, 990],
    ['Alpha2010', '333', 'f', 'a', 2, ANN, 'USA', 890, 1001],
    ['Alpha2010', '333', 'f', 'a', 3, CY, 'Germany', 1000, 1080],
    ['Alpha2010', '333', 'f', 'a', 4, DEE, 'Canada', 1050, 1090],
    ['Alpha2010', '333', 'f', 'a', 5, EVE, 'Germany', 1100, -1],
    ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 940, 950],
    ['Beta2010', '333', 'f', 'a', 2, EVE, 'Germany', 1020, 1100],
    ['Beta2010', '333', 'f', 'a', 3, FAY, 'USA', 1300, 1500],
    ['Beta2010', '333', 'f', 'a', 4, DEE, 'Canada', 1040, 1085],
    ['Gamma2011', '333', 'f', 'a', 1, ANN, 'USA', 800, 900, [800, 1000, 900, 1000, 900]],
    ['Gamma2011', '333', 'f', 'a', 2, BOB, 'USA', 850, 905],
    ['Gamma2011', '333', 'f', 'a', 3, FAY, 'USA', 1000, 1090],
    ['Gamma2011', '333', 'f', 'a', 4, CY, 'Germany', 1010, 1090],
    ['Gamma2011', '333', 'f', 'a', 5, DEE, 'Canada', 1200, -1],

    ['Alpha2010', '444', 'f', 'a', 1, BOB, 'USA', 4000, 4500],
    ['Alpha2010', '444', 'f', 'a', 2, ANN, 'USA', 4100, 4600],
    ['Alpha2010', '444', 'f', 'a', 3, DEE, 'Canada', 5000, -1],
    ['Gamma2011', '444', 'f', 'a', 1, CY, 'Germany', 3900, 4400],
    ['Gamma2011', '444', 'f', 'a', 2, ANN, 'USA', 4000, 4550],
    ['Beta2010', '555', 'f', 'a', 1, EVE, 'Germany', 9000, 9500],
    ['Beta2010', '555', 'f', 'a', 2, CY, 'Germany', 9100, 9900],
    ['Gamma2011', '555', 'f', 'a', 1, BOB, 'USA', 8000, 8500],

    ['Alpha2010', '444bf', 'f', '3', 1, ANN, 'USA', 30000, 0],
    ['Alpha2010', '444bf', 'f', '3', 2, CY, 'Germany', 40000, 0],
    ['Alpha2010', '444bf', 'f', '3', 3, DEE, 'Canada', -1, 0],
    ['Beta2010', '444bf', 'f', '3', 1, CY, 'Germany', 35000, 0],
    ['Beta2010', '444bf', 'f', '3', 2, DEE, 'Canada', 50000, 0],
    ['Beta2010', '444bf', 'f', '3', 3, EVE, 'Germany', 60000, 0],
    ['Beta2010', '444bf', 'f', '3', 4, FAY, 'USA', 70000, 0],
    ['Gamma2011', '444bf', 'f', '3', 1, ANN, 'USA', 20000, 0],
    ['Gamma2011', '444bf', 'f', '3', 2, BOB, 'USA', 45000, 0],
    ['Alpha2010', '555bf', 'f', '3', 1, DEE, 'Canada', 90000, 0],
    ['Alpha2010', '555bf', 'f', '3', 2, BOB, 'USA', 100000, 0],
    ['Beta2010', '555bf', 'f', '3', 1, CY, 'Germany', 38000, 0],
    ['Beta2010', '555bf', 'f', '3', 2, EVE, 'Germany', 59000, 0],
    ['Gamma2011', '555bf', 'f', '3', 1, ANN, 'USA', 29000, 0],
    ['Gamma2011', '555bf', 'f', '3', 2, DEE, 'Canada', 45000, 0],
    ['Gamma2011', '555bf', 'f', '3', 3, FAY, 'USA', -1, 0],

    // 2/2 in 10:00 twice and a DNF; 3/4 in 20:00 three times.
    ['Alpha2010', '333mbf', 'f', '3', 1, ANN, 'USA', 970060000, 0, [970060000, 970060000, -1]],
    ['Alpha2010', '333mbf', 'f', '3', 2, CY, 'Germany', 970120001, 0, [970120001, 970120001, 970120001]],
  ],
});

test('best first result: the first round of somebody in the event, by its average or its best single', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'best-first-result'), [
    [1, 'Ann Alpha', '10.00', 'Alpha2010'], [2, 'Bob Beta', '10.50', 'Alpha2010'], [3, 'Cy Cyan', '11.00', 'Alpha2010'],
    [4, 'Dee Delta', '12.00', 'Alpha2010'], [5, 'Eve Echo', '12.10', 'Alpha2010'], [6, 'Fay Fox', '15.00', 'Beta2010']]);
  assert.deepEqual(await table(hub, 'best-first-result', { kind: 'single', region: 'US', date: '2010-03-01' }),
    [[1, 'Ann Alpha', '9.00', 'Alpha2010'], [2, 'Bob Beta', '9.50', 'Alpha2010']]);
  // Dee's first average of the 4x4x4 is a DNF: not listed.
  assert.deepEqual(await table(hub, 'best-first-result', { event: '444' }),
    [[1, 'Cy Cyan', '44.00', 'Gamma2011'], [2, 'Bob Beta', '45.00', 'Alpha2010'], [3, 'Ann Alpha', '46.00', 'Alpha2010']]);
});

test('best first solve: attempt 1 of the first round, whatever came after it', async () => {
  const hub = fixture({
    competitions: [['Alpha2010', 'USA', '2010-01-09', '2010-01-10'], ['Beta2010', 'Germany', '2010-06-05', '2010-06-06']],
    people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta']],
    results: [
      ['Alpha2010', '333', '1', 'a', 1, ANN, 'USA', 900, 1000, [1100, 900, 1000, 1000, 1000]],
      ['Alpha2010', '333', '1', 'a', 2, BOB, 'USA', 950, 1050, [-1, 950, 1000, 1100, 1100]],        // a DNF first: not listed
      ['Alpha2010', '333', '1', 'a', 3, CY, 'Germany', 1000, 1100, [1050, 1000, 1200, 1100, 1150]],
      ['Alpha2010', '333', 'f', 'a', 1, BOB, 'USA', 800, 900, [800, 900, 900, 900, 900]],           // not his first round
      ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 700, 800, [700, 800, 800, 800, 800]],         // nor this one Cy’s
      ['Beta2010', '333', 'f', 'a', 2, DEE, 'Canada', 990, 1090, [990, 1090, 1090, 1090, 1090]],
    ],
  });
  assert.deepEqual(await table(hub, 'best-first-solve'), [[1, 'Dee Delta', '9.90', 'Beta2010'], [2, 'Cy Cyan', '10.50', 'Alpha2010'], [3, 'Ann Alpha', '11.00', 'Alpha2010']]);
  assert.deepEqual(await table(hub, 'best-first-solve', { date: '2010-03-01' }), [[1, 'Cy Cyan', '10.50', 'Alpha2010'], [2, 'Ann Alpha', '11.00', 'Alpha2010']]);
  assert.deepEqual(await table(hub, 'best-first-solve', { region: 'US' }), [[1, 'Ann Alpha', '11.00', 'Alpha2010']]);
});

test('best result off the podium and worst result on it: finals alone, by what their places went by', async () => {
  const hub = world();
  // Equal averages come by the single; the DNF averages of Eve and Dee are no results.
  assert.deepEqual(await table(hub, 'best-result-off-podium'), [[1, 'Dee Delta', '10.40', '10.85', 'Beta2010', '4'],
    [2, 'Cy Cyan', '10.10', '10.90', 'Gamma2011', '4'], [2, 'Dee Delta', '10.50', '10.90', 'Alpha2010', '4']]);
  assert.deepEqual(await table(hub, 'best-result-off-podium', { region: 'CA', date: '2010-03-01' }),
    [[1, 'Dee Delta', '10.50', '10.90', 'Alpha2010', '4']]);
  assert.deepEqual(await table(hub, 'best-result-off-podium', { event: '444bf' }), [[1, 'Fay Fox', '11:40.00', '', 'Beta2010', '4']]);
  assert.deepEqual(await table(hub, 'best-result-off-podium', { event: '444bf', by: 'average' }), []);
  assert.deepEqual(await table(hub, 'best-result-off-podium', { by: 'single' }), []);

  assert.deepEqual(await table(hub, 'worst-result-on-podium'), [
    [1, 'Fay Fox', '13.00', '15.00', 'Beta2010', '3'], [2, 'Eve Echo', '10.20', '11.00', 'Beta2010', '2'],
    [3, 'Fay Fox', '10.00', '10.90', 'Gamma2011', '3'], [4, 'Cy Cyan', '10.00', '10.80', 'Alpha2010', '3'],
    [5, 'Ann Alpha', '8.90', '10.01', 'Alpha2010', '2'], [6, 'Bob Beta', '8.80', '9.90', 'Alpha2010', '1'],
    [7, 'Cy Cyan', '9.40', '9.50', 'Beta2010', '1'], [8, 'Bob Beta', '8.50', '9.05', 'Gamma2011', '2'],
    [9, 'Ann Alpha', '8.00', '9.00', 'Gamma2011', '1']]);
  assert.deepEqual(await table(hub, 'worst-result-on-podium', { region: 'DE', date: '2010-12-31' }), [
    [1, 'Eve Echo', '10.20', '11.00', 'Beta2010', '2'], [2, 'Cy Cyan', '10.00', '10.80', 'Alpha2010', '3'],
    [3, 'Cy Cyan', '9.40', '9.50', 'Beta2010', '1']]);
  // Blindfolded finals go by the single; Dee's third place with a DNF is no result.
  assert.deepEqual((await table(hub, 'worst-result-on-podium', { event: '444bf' })).slice(0, 3), [
    [1, 'Eve Echo', '10:00.00', '', 'Beta2010', '3'], [2, 'Dee Delta', '8:20.00', '', 'Beta2010', '2'], [3, 'Bob Beta', '7:30.00', '', 'Gamma2011', '2']]);
});

test('5BLD faster than the first 4BLD, and 5BLD before 4BLD', async () => {
  const hub = world();
  // Eve was faster at the very competition of her first 4BLD: no days to count. Dee's first 5BLD was slower.
  assert.deepEqual(await table(hub, '5bld-faster-than-4bld'), [
    [1, '147', 'Cy Cyan', '6:40.00', 'Alpha2010', '6:20.00', 'Beta2010'],
    [2, '280', 'Dee Delta', '8:20.00', 'Beta2010', '7:30.00', 'Gamma2011'],
    [3, '427', 'Ann Alpha', '5:00.00', 'Alpha2010', '4:50.00', 'Gamma2011']]);
  assert.deepEqual(await table(hub, '5bld-faster-than-4bld', { date: '2010-12-31' }), [[1, '147', 'Cy Cyan', '6:40.00', 'Alpha2010', '6:20.00', 'Beta2010']]);
  assert.deepEqual(await table(hub, '5bld-faster-than-4bld', { region: 'CA' }), [[1, '280', 'Dee Delta', '8:20.00', 'Beta2010', '7:30.00', 'Gamma2011']]);

  assert.deepEqual(await table(hub, '5bld-before-4bld'), [
    [1, '427', 'Bob Beta', '16:40.00', 'Alpha2010', '7:30.00', 'Gamma2011'],
    [2, '147', 'Dee Delta', '15:00.00', 'Alpha2010', '8:20.00', 'Beta2010']]);
  assert.deepEqual(await table(hub, '5bld-before-4bld', { date: '2010-12-31' }), [[1, '147', 'Dee Delta', '15:00.00', 'Alpha2010', '8:20.00', 'Beta2010']]);
  assert.deepEqual(await table(hub, '5bld-before-4bld', { region: 'US' }), [[1, '427', 'Bob Beta', '16:40.00', 'Alpha2010', '7:30.00', 'Gamma2011']]);
});

test('yearly rankings: the best result of everybody in one year', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'yearly-rankings'), [[1, 'Ann Alpha', '8.00', 'Gamma2011'], [2, 'Bob Beta', '8.50', 'Gamma2011'],
    [3, 'Fay Fox', '10.00', 'Gamma2011'], [4, 'Cy Cyan', '10.10', 'Gamma2011'], [5, 'Dee Delta', '12.00', 'Gamma2011']]);
  assert.deepEqual(await table(hub, 'yearly-rankings', { year: '2010', kind: 'average', region: 'DE' }),
    [[1, 'Cy Cyan', '9.50', 'Beta2010'], [2, 'Eve Echo', '11.00', 'Beta2010']]);
  const early = [[1, 'Bob Beta', '8.80', 'Alpha2010'], [2, 'Ann Alpha', '8.90', 'Alpha2010'], [3, 'Cy Cyan', '10.00', 'Alpha2010'],
    [4, 'Dee Delta', '10.50', 'Alpha2010'], [5, 'Eve Echo', '11.00', 'Alpha2010']];
  assert.deepEqual(await table(hub, 'yearly-rankings', { year: '2010', date: '2010-03-01' }), early);
  // On an earlier day the year is that of the day, and one that had not begun is not offered.
  assert.deepEqual(await table(hub, 'yearly-rankings', { date: '2010-03-01' }), early);
  assert.deepEqual(await table(hub, 'yearly-rankings', { year: '2011', date: '2010-03-01' }), early);
  // The solves of the round each result is from are a column of their own, and are fetched only when it is asked for.
  assert.deepEqual(await table(hub, 'yearly-rankings', { date: '2010-03-01', solves: 'show' }), early.map((row) => [...row,
    row[1] === 'Cy Cyan' ? '10.00, 11.00, 12.00, DNF, DNS' : '']));              // Cy’s first round; the fixture gave the others no solves
  assert.deepEqual((await table(hub, 'yearly-rankings', { solves: 'show' }))[0], [1, 'Ann Alpha', '8.00', 'Gamma2011', '8.00, 10.00, 9.00, 10.00, 9.00']);
  assert.deepEqual((await table(hub, 'yearly-rankings', { kind: 'average', date: '2010-03-01', solves: 'show' }))[1],
    [2, 'Ann Alpha', '10.00', 'Alpha2010', '9.00, 10.00, 11.00, 10.00, 10.00']);
  assert.deepEqual([find('yearly-rankings').also({ solves: 'hide' }), find('yearly-rankings').also({ solves: 'show' })], [[], ['attempts']]);
});

test('smallest difference between a single and an average', async () => {
  const hub = world();
  // The same difference three times: they share a place and come by the single.
  assert.deepEqual(await table(hub, 'smallest-single-average-difference', { region: 'DE' }), [
    [1, '0.10', 'Cy Cyan', '9.40', '9.50', 'Beta2010'], [2, '0.60', 'Eve Echo', '11.50', '12.10', 'Alpha2010'],
    [3, '0.80', 'Cy Cyan', '10.00', '10.80', 'Alpha2010'], [3, '0.80', 'Cy Cyan', '10.10', '10.90', 'Gamma2011'],
    [3, '0.80', 'Eve Echo', '10.20', '11.00', 'Beta2010'], [6, '1.00', 'Cy Cyan', '10.00', '11.00', 'Alpha2010']]);
  assert.deepEqual(await table(hub, 'smallest-single-average-difference', { region: 'CA', date: '2010-12-31' }), [
    [1, '0.40', 'Dee Delta', '10.50', '10.90', 'Alpha2010'], [2, '0.45', 'Dee Delta', '10.40', '10.85', 'Beta2010'],
    [3, '1.00', 'Dee Delta', '11.00', '12.00', 'Alpha2010']]);
  const offered = find('smallest-single-average-difference').event.only;
  assert.deepEqual(hub.events.filter(offered).map((event) => event.id), ['333', '444', '555', '444bf', '555bf']);     // no fewest moves, no multi-blind
});

test('most frequent results: every solved attempt', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-frequent-results'),
    [[1, '7', '10.00'], [2, '4', '11.00'], [3, '3', '9.00'], [4, '1', '8.00'], [4, '1', '9.50'], [4, '1', '12.00']]);
  assert.deepEqual(await table(hub, 'most-frequent-results', { date: '2010-12-31' }),
    [[1, '5', '10.00'], [2, '4', '11.00'], [3, '1', '9.00'], [3, '1', '9.50'], [3, '1', '12.00']]);
  assert.deepEqual(await table(hub, 'most-frequent-results', { event: '333mbf' }), [[1, '3', '3/4 20:00'], [2, '2', '2/2 10:00']]);
});

test('appearances in the top 100 results', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'top-100-appearances'), [[1, 'Cy Cyan', '4', '9.40'], [1, 'Dee Delta', '4', '10.40'],
    [3, 'Ann Alpha', '3', '8.00'], [3, 'Bob Beta', '3', '8.50'], [3, 'Eve Echo', '3', '10.20'], [6, 'Fay Fox', '2', '10.00']]);
  assert.deepEqual(await table(hub, 'top-100-appearances', { kind: 'average', region: 'US', date: '2010-12-31' }),
    [[1, 'Bob Beta', '2', '9.90'], [1, 'Ann Alpha', '2', '10.00'], [3, 'Fay Fox', '1', '15.00']]);

  // 110 finals of four people, each faster than the one before: the best 100 results are those of the last 25
  // finals, and one of the final before them that equals the last of the hundred.
  const day = isoToDay('2012-01-01');
  const ids = ['2012AAAA01', '2012BBBB01', '2012CCCC01', '2012DDDD01'];
  const finals = Array.from({ length: 110 }, (_, c) => c);
  const many = fixture({
    competitions: finals.map((c) => [`Final${String(c).padStart(3, '0')}`, 'USA', dayToISO(day + c), dayToISO(day + c)]),
    results: finals.flatMap((c) => ids.map((id, k) => [`Final${String(c).padStart(3, '0')}`, '333', 'f', '3', k + 1, id, 'USA',
      c === 84 && k === 0 ? 1303 : 3000 - 20 * c + k, 0])),
  });
  assert.deepEqual(await table(many, 'top-100-appearances'),
    [[1, '2012AAAA01', '26', '8.20'], [2, '2012BBBB01', '25', '8.21'], [2, '2012CCCC01', '25', '8.22'], [2, '2012DDDD01', '25', '8.23']]);
  assert.deepEqual(await table(many, 'top-100-appearances', { date: '2012-02-19' }),
    [[1, '2012AAAA01', '25', '20.20'], [1, '2012BBBB01', '25', '20.21'], [1, '2012CCCC01', '25', '20.22'], [1, '2012DDDD01', '25', '20.23']]);
  assert.deepEqual((await table(many, 'top-100-appearances', { size: '1000' })).map((row) => row[2]), ['110', '110', '110', '110']);
  assert.deepEqual(await table(many, 'top-100-appearances', { kind: 'average' }), []);
});

test('sum of ranks of a set of events: the places of the region, and the place after the last without a result', async () => {
  const hub = world();
  // Ann and Bob share second place in the 4x4x4; Fay has no 4x4x4 (fifth of four) and no 5x5x5 (fourth of three).
  assert.deepEqual(await table(hub, 'sum-of-ranks'), [
    [1, 'Bob Beta', '5', '2', '2', '1'], [2, 'Ann Alpha', '7', '1', '2', '4'], [2, 'Cy Cyan', '7', '3', '1', '3'],
    [4, 'Eve Echo', '12', '5', '5', '2'], [5, 'Fay Fox', '13', '4', '5', '4'], [6, 'Dee Delta', '14', '6', '4', '4']]);
  // Nobody of the USA had a 5x5x5 average in 2010: everybody is first there.
  assert.deepEqual(await table(hub, 'sum-of-ranks', { kind: 'average', region: 'US', date: '2010-12-31' }),
    [[1, 'Bob Beta', '3', '1', '1', '1'], [2, 'Ann Alpha', '5', '2', '2', '1'], [3, 'Fay Fox', '7', '3', '3', '1']]);
  const columns = (set) => find('sum-of-ranks').columns({ set }).map((column) => column.label);
  assert.deepEqual(columns(undefined), ['Person', 'Sum', '3x3', '4x4', '5x5']);
  assert.deepEqual(columns('222-555'), ['Person', 'Sum', '3x3', '2x2', '4x4', '5x5']);
  assert.deepEqual(find('sum-of-ranks').tables({ set: 'blind' }), ['333bf', '444bf', '555bf']);
});
