// The statistics about competitions and countries (js/stats/competitions.js), on a small world of
// tests/stats-fixture.mjs: every number below is worked out by hand from the rows of world().

import test from 'node:test';
import assert from 'node:assert/strict';
import family from '../js/stats/competitions.js';
import { fixture, run } from './stats-fixture.mjs';

const find = (id) => family.find((statistic) => statistic.id === id);
const table = async (hub, id, options) => (await run(hub, find(id), options)).table;

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';
const DEE = '2010DEED01';
const EVE = '2011EVEE01';

// Four competitions, two in the United States and two in Germany. Alpha and Beta end on the same Sunday; Gamma
// runs from a Sunday to a Monday (two weeks) and Delta from New Year's Eve to New Year's Day (two years).
//   people: Alpha 4, Beta 2, Gamma 4, Delta 2        events: Alpha 2, Beta 1, Gamma 3, Delta 2
//   solved / attempts: Alpha 37 / 43, Beta 10 / 10, Gamma 24 / 31, Delta 20 / 20
const world = () => fixture({
  competitions: [
    ['Alpha2010', 'USA', '2010-01-09', '2010-01-10'],
    ['Beta2010', 'Germany', '2010-01-10', '2010-01-10'],
    ['Gamma2011', 'USA', '2011-05-08', '2011-05-09'],
    ['Delta2011', 'Germany', '2011-12-31', '2012-01-01'],
  ],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta'], [EVE, 'Eve Echo']],
  results: [
    ['Alpha2010', '333', '1', 'a', 1, ANN, 'USA', 900, 1000, [900, 1000, 1100, 1000, 1000]],
    ['Alpha2010', '333', '1', 'a', 2, BOB, 'USA', 1000, 1100, [1000, 1100, 1100, 1100, -1]],
    ['Alpha2010', '333', '1', 'a', 3, CY, 'Germany', 1100, 1200, [1100, 1200, 1200, 1200, 1300]],
    ['Alpha2010', '333', '1', 'a', 4, DEE, 'Canada', 1200, -1, [1200, -1, -1, 1300, 1400]],
    ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 890, 990, [890, 990, 990, 990, 1090]],
    ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 950, 1050, [950, 1050, 1050, 1050, 1150]],
    ['Alpha2010', '333', 'f', 'a', 3, CY, 'Germany', 1090, 1190, [1090, 1190, 1190, 1190, 1290]],
    ['Alpha2010', '222', 'f', 'a', 1, ANN, 'USA', 300, 350, [300, 350, 350, 350, 400]],
    ['Alpha2010', '222', 'f', 'a', 2, DEE, 'Canada', -1, -1, [-1, -1, -1, -2, -2]],
    ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 1000, 1080, [1000, 1080, 1080, 1080, 1180]],
    ['Beta2010', '333', 'f', 'a', 2, ANN, 'USA', 1010, 1100, [1010, 1100, 1100, 1100, 1200]],
    ['Gamma2011', '333', 'f', 'a', 1, BOB, 'USA', 880, 980, [880, 980, 980, 980, 1080]],
    ['Gamma2011', '333', 'f', 'a', 2, CY, 'Germany', 895, 995, [895, 995, 995, 995, 1095]],
    ['Gamma2011', '333', 'f', 'a', 3, ANN, 'USA', 900, 1010, [900, 1010, 1010, 1010, 1110]],
    ['Gamma2011', '222', 'f', 'a', 1, BOB, 'USA', 250, 300, [250, 300, 300, 300, 350]],
    ['Gamma2011', '222', 'f', 'a', 2, CY, 'Germany', 280, -1, [280, -1, -1, 300, 310]],
    ['Gamma2011', '333bf', 'f', '3', 1, DEE, 'Canada', 6000, 0, [6000, -1, -1]],
    ['Gamma2011', '333bf', 'f', '3', 2, BOB, 'USA', -1, 0, [-1, -1, -1]],
    ['Delta2011', '333', 'f', 'a', 1, CY, 'Germany', 870, 970, [870, 970, 970, 970, 1070]],
    ['Delta2011', '333', 'f', 'a', 2, EVE, 'France', 1200, 1600, [1200, 1600, 1600, 1600, 1700]],
    ['Delta2011', '222', 'f', 'a', 1, EVE, 'France', 260, 310, [260, 310, 310, 310, 360]],
    ['Delta2011', '222', 'f', 'a', 2, CY, 'Germany', 270, 320, [270, 320, 320, 320, 370]],
  ],
});

test('every statistic of the family says what the page needs to know about it', () => {
  const ids = family.map((statistic) => statistic.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const statistic of family) {
    assert.equal(statistic.group, 'Competitions and countries');
    assert.ok(statistic.title && statistic.about && statistic.notes.length && typeof statistic.run === 'function', statistic.id);
    const columns = typeof statistic.columns === 'function' ? statistic.columns({}) : statistic.columns;
    assert.ok(columns.length > 0 && columns.every((column) => column.key && column.label && column.type), `${statistic.id}: columns`);
  }
});

test('the largest and the smallest competitions', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-competitors'), [
    [1, 'Alpha2010', '4', 'United States', 'Jan 10, 2010'], [1, 'Gamma2011', '4', 'United States', 'May 9, 2011'],
    [3, 'Beta2010', '2', 'Germany', 'Jan 10, 2010'], [3, 'Delta2011', '2', 'Germany', 'Jan 1, 2012']]);
  assert.deepEqual(await table(hub, 'most-competitors', { region: 'DE', date: '2010-12-31' }), [[1, 'Beta2010', '2', 'Germany', 'Jan 10, 2010']]);
  assert.deepEqual(await table(hub, 'fewest-competitors'), [
    [1, 'Beta2010', '2', 'Germany', 'Jan 10, 2010'], [1, 'Delta2011', '2', 'Germany', 'Jan 1, 2012'],
    [3, 'Alpha2010', '4', 'United States', 'Jan 10, 2010'], [3, 'Gamma2011', '4', 'United States', 'May 9, 2011']]);
  assert.deepEqual(await table(hub, 'fewest-competitors', { region: 'north-america', date: '2011-05-08' }),
    [[1, 'Alpha2010', '4', 'United States', 'Jan 10, 2010']]);                       // Gamma is not over yet
});

test('competitors by event: everybody once, whatever became of their attempts', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'competitors-by-event'), [[1, '3x3x3 Cube', '5'], [1, '2x2x2 Cube', '5'], [3, '3x3x3 Blindfolded', '2']]);
  assert.deepEqual(await table(hub, 'competitors-by-event', { region: 'US', date: '2010-12-31' }), [[1, '3x3x3 Cube', '2'], [2, '2x2x2 Cube', '1']]);
});

test('competitors by country: everybody once for each country they stood for', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'competitors-by-country'), [[1, 'United States', '2'], [2, 'Canada', '1'], [2, 'France', '1'], [2, 'Germany', '1']]);
  // Delta, the one competition of Eve of France, is not over yet.
  assert.deepEqual(await table(hub, 'competitors-by-country', { region: 'europe', date: '2011-12-31' }), [[1, 'Germany', '1']]);
  // Ann stands for the USA, then for Canada, then for the USA again: she counts once for each of the two.
  const moved = fixture({
    competitions: [['Alpha2010', 'USA', '2010-01-09', '2010-01-10'], ['Beta2010', 'Germany', '2010-06-05', '2010-06-06'],
      ['Gamma2011', 'USA', '2011-03-12', '2011-03-13']],
    results: [
      ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000],
      ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 950, 1050],
      ['Beta2010', '333', 'f', 'a', 1, ANN, 'Canada', 900, 1000],
      ['Gamma2011', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000],
      ['Gamma2011', '333', 'f', 'a', 2, BOB, 'USA', 950, 1050],
    ],
  });
  assert.deepEqual(await table(moved, 'competitors-by-country'), [[1, 'United States', '2'], [2, 'Canada', '1']]);
  assert.deepEqual(await table(moved, 'competitors-by-country', { date: '2010-03-01' }), [[1, 'United States', '2']]);
  assert.deepEqual(await table(moved, 'competitors-by-country', { region: 'CA' }), [[1, 'Canada', '1']]);
});

test('competitions by week: a competition belongs to the week of its last day', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'competitions-by-week'), [
    [1, 'Jan 4, 2010 – Jan 10, 2010', '2'], [2, 'Dec 26, 2011 – Jan 1, 2012', '1'], [2, 'May 9, 2011 – May 15, 2011', '1']]);
  assert.deepEqual(await table(hub, 'competitions-by-week', { region: 'US' }), [[1, 'May 9, 2011 – May 15, 2011', '1'], [1, 'Jan 4, 2010 – Jan 10, 2010', '1']]);
  assert.deepEqual(await table(hub, 'competitions-by-week', { region: 'DE', date: '2011-12-31' }), [[1, 'Jan 4, 2010 – Jan 10, 2010', '1']]);
});

test('competition days by country and by continent', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'competition-days-by-region'), [[1, 'United States', '2.00', '2'], [2, 'Germany', '1.50', '2']]);
  assert.deepEqual(await table(hub, 'competition-days-by-region', { region: 'europe', date: '2010-12-31' }), [[1, 'Germany', '1.00', '1']]);
  assert.deepEqual(await table(hub, 'competition-days-by-region', { by: 'continent' }), [
    [undefined, 'World', '1.75', '4'], [1, 'North America', '2.00', '2'], [2, 'Europe', '1.50', '2']]);
  // The continent a country lies in is listed as a whole, and the world only when it is asked for.
  assert.deepEqual(await table(hub, 'competition-days-by-region', { by: 'continent', region: 'DE', date: '2010-12-31' }), [[1, 'Europe', '1.00', '1']]);
});

test('competitions per year by country: since the first one, and year by year', async () => {
  const hub = world();
  // 721 days from 10 January 2010 to 1 January 2012 are 1.97 years; 484 days to 9 May 2011 are 1.33.
  assert.deepEqual(await table(hub, 'competitions-per-year-by-country'), [[1, 'Germany', '1.01', '2', '1.97'], [1, 'United States', '1.01', '2', '1.97']]);
  assert.deepEqual(await table(hub, 'competitions-per-year-by-country', { date: '2011-05-09' }),
    [[1, 'United States', '1.51', '2', '1.33'], [2, 'Germany', '0.75', '1', '1.33']]);
  assert.deepEqual(await table(hub, 'competitions-per-year-by-country', { region: 'DE', date: '2011-05-09' }), [[1, 'Germany', '0.75', '1', '1.33']]);
  assert.deepEqual(await table(hub, 'competitions-per-year-by-country', { date: '2010-01-10' }), []);      // no time has passed yet

  const years = find('competitions-per-year-since-2021');
  assert.deepEqual(await table(hub, years.id), [[1, 'Germany', '1.00', '1']]);       // 2021 to 2025 are not offered here: the newest year, 2012
  const all = await run(hub, years, { from: '2010', to: '2012' });
  assert.deepEqual(all.columns.map((column) => column.label), ['Country', 'Average', '2010', '2011', '2012']);
  assert.deepEqual(all.table, [[1, 'Germany', '0.67', '1', '0', '1'], [1, 'United States', '0.67', '1', '1', '0']]);     // Delta belongs to 2012
  const early = await run(hub, years, { from: '2012', to: '2010', date: '2011-06-30' });      // the years the wrong way round, and 2012 has not begun
  assert.deepEqual(early.columns.map((column) => column.label), ['Country', 'Average', '2010', '2011']);
  assert.deepEqual(early.table, [[1, 'United States', '1.00', '1', '1'], [2, 'Germany', '0.50', '1', '0']]);
  assert.deepEqual(await table(hub, years.id, { from: '2011', to: '2012', region: 'europe' }), [[1, 'Germany', '0.50', '0', '1']]);
});

test('the events of a competition: per competitor, and per country over some years', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'average-event-count'), [
    [1, 'Delta2011', '2.00', '2', 'Germany', 'Jan 1, 2012'], [2, 'Gamma2011', '1.75', '4', 'United States', 'May 9, 2011'],
    [3, 'Alpha2010', '1.50', '4', 'United States', 'Jan 10, 2010'], [4, 'Beta2010', '1.00', '2', 'Germany', 'Jan 10, 2010']]);
  assert.deepEqual(await table(hub, 'average-event-count', { region: 'US', date: '2010-12-31' }), [[1, 'Alpha2010', '1.50', '4', 'United States', 'Jan 10, 2010']]);
  assert.deepEqual(await table(hub, 'average-events-by-country'), [[1, 'Germany', '2.00', '1']]);         // the newest year, 2012, as above
  assert.deepEqual(await table(hub, 'average-events-by-country', { from: '2010', to: '2012' }), [[1, 'United States', '2.50', '2'], [2, 'Germany', '1.50', '2']]);
  assert.deepEqual(await table(hub, 'average-events-by-country', { from: '2011', to: '2011' }), [[1, 'United States', '3.00', '1']]);
  assert.deepEqual(await table(hub, 'average-events-by-country', { from: '2010', to: '2012', region: 'DE', date: '2011-12-31' }), [[1, 'Germany', '1.00', '1']]);
});

test('sum of country ranks: the place of the best of each country among everybody', async () => {
  const hub = world();
  const single = await run(hub, find('sum-of-country-ranks'));
  assert.deepEqual(single.columns.map((column) => column.label), ['Country', 'Sum', '333', '222', '333bf']);
  assert.equal(single.columns[4].title, '3x3x3 Blindfolded');
  // 333: Cy 8.70, Bob 8.80, Ann 8.90, Dee and Eve 12.00. 222: Bob, Eve, Cy, Ann and nobody of Canada: place 5.
  assert.deepEqual(single.table, [[1, 'United States', '5', '2', '1', '2'], [2, 'Germany', '6', '1', '3', '2'],
    [3, 'France', '8', '4', '2', '2'], [4, 'Canada', '10', '4', '5', '1']]);
  const average = await run(hub, find('sum-of-country-ranks'), { kind: 'average' });
  assert.deepEqual(average.columns.map((column) => column.label), ['Country', 'Sum', '333', '222']);        // nobody has a mean blindfolded
  assert.deepEqual(average.table, [[1, 'United States', '3', '2', '1'], [2, 'Germany', '4', '1', '3'], [3, 'France', '6', '4', '2']]);
  assert.deepEqual(await table(hub, 'sum-of-country-ranks', { region: 'north-america', date: '2010-12-31' }),
    [[1, 'United States', '2', '1', '1'], [2, 'Canada', '5', '3', '2']]);
});

test('DNF rate by event', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'dnf-rate-by-event'), [
    [1, '3x3x3 Blindfolded', '83.33%', '5', '6'], [2, '2x2x2 Cube', '17.86%', '5', '28'], [3, '3x3x3 Cube', '4.29%', '3', '70']]);
  assert.deepEqual(await table(hub, 'dnf-rate-by-event', { region: 'CA' }), [
    [1, '2x2x2 Cube', '100.00%', '3', '3'], [2, '3x3x3 Blindfolded', '66.67%', '2', '3'], [3, '3x3x3 Cube', '40.00%', '2', '5']]);      // a DNS is no attempt
  assert.deepEqual(await table(hub, 'dnf-rate-by-event', { date: '2010-12-31' }), [[1, '2x2x2 Cube', '37.50%', '3', '8'], [2, '3x3x3 Cube', '6.67%', '3', '45']]);
});

test('most solves at a competition', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-solves-at-a-competition'), [
    [1, 'Alpha2010', '37', '43', 'United States', 'Jan 10, 2010'], [2, 'Gamma2011', '24', '31', 'United States', 'May 9, 2011'],
    [3, 'Delta2011', '20', '20', 'Germany', 'Jan 1, 2012'], [4, 'Beta2010', '10', '10', 'Germany', 'Jan 10, 2010']]);
  assert.deepEqual(await table(hub, 'most-solves-at-a-competition', { event: '222', region: 'US' }), [
    [1, 'Gamma2011', '8', '10', 'United States', 'May 9, 2011'], [2, 'Alpha2010', '5', '8', 'United States', 'Jan 10, 2010']]);
  assert.deepEqual(await table(hub, 'most-solves-at-a-competition', { region: 'europe', date: '2011-12-31' }),
    [[1, 'Beta2010', '10', '10', 'Germany', 'Jan 10, 2010']]);
});
