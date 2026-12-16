// The statistics about medals and places (js/stats/medals.js) on a small world of tests/stats-fixture.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import family from '../js/stats/medals.js';
import { fixture, run } from './stats-fixture.mjs';

const find = (id) => family.find((statistic) => statistic.id === id);

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';
const DEE = '2010DEED01';
const EVE = '2010EVEE01';

// Four competitions. Ann wins both events at home; Cy wins at home, where nobody solves the blindfolded cube;
// Bob and Dee share the first place in Canada, where Cy's fourth place is a DNF and Eve, who stood for Germany
// at first, stands for the United States; and Ann wins the one event of the last, in which Cy is second with a DNF.
const world = () => fixture({
  competitions: [
    ['Alpha2010', 'USA', '2010-01-09', '2010-01-10'],
    ['Beta2010', 'Germany', '2010-03-06', '2010-03-06'],
    ['Gamma2011', 'Canada', '2011-05-01', '2011-05-02'],
    ['Delta2011', 'USA', '2011-08-06', '2011-08-06'],
  ],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta'], [EVE, 'Eve Echo']],
  results: [
    ['Alpha2010', '333', '1', 'a', 1, ANN, 'USA', 1000, 1050],
    ['Alpha2010', '333', '1', 'a', 2, CY, 'Germany', 1100, 1150],
    ['Alpha2010', '333', '1', 'a', 3, BOB, 'USA', 1150, 1200],
    ['Alpha2010', '333', '1', 'a', 4, DEE, 'Canada', 1250, 1300],
    ['Alpha2010', '333', '1', 'a', 5, EVE, 'Germany', 1350, 1400],
    ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 950, 1000],
    ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 1050, 1100],
    ['Alpha2010', '333', 'f', 'a', 2, CY, 'Germany', 1050, 1100],
    ['Alpha2010', '333', 'f', 'a', 4, DEE, 'Canada', 1250, 1300],
    ['Alpha2010', '333', 'f', 'a', 5, EVE, 'Germany', 1350, 1400],
    ['Alpha2010', '222', 'f', 'a', 1, ANN, 'USA', 280, 300],
    ['Alpha2010', '222', 'f', 'a', 2, DEE, 'Canada', 380, 400],
    ['Alpha2010', '222', 'f', 'a', 3, EVE, 'Germany', 480, 500],
    ['Alpha2010', '222', 'f', 'a', 4, CY, 'Germany', 530, 550],
    ['Alpha2010', '222', 'f', 'a', 5, BOB, 'USA', 580, 600],

    ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 900, 950],
    ['Beta2010', '333', 'f', 'a', 2, ANN, 'USA', 950, 1000],
    ['Beta2010', '333', 'f', 'a', 3, DEE, 'Canada', 1150, 1200],
    ['Beta2010', '333', 'f', 'a', 4, BOB, 'USA', 1200, 1250],
    ['Beta2010', '333bf', 'f', '3', 1, CY, 'Germany', -1, -1],
    ['Beta2010', '333bf', 'f', '3', 1, ANN, 'USA', -1, -1],

    ['Gamma2011', '333', '1', 'a', 1, BOB, 'USA', 900, 950],
    ['Gamma2011', '333', '1', 'a', 2, ANN, 'USA', 950, 1000],
    ['Gamma2011', '333', '1', 'a', 3, DEE, 'Canada', 1000, 1050],
    ['Gamma2011', '333', '1', 'a', 4, CY, 'Germany', 1050, 1100],
    ['Gamma2011', '333', 'f', 'a', 1, BOB, 'USA', 850, 900],
    ['Gamma2011', '333', 'f', 'a', 1, DEE, 'Canada', 850, 900],
    ['Gamma2011', '333', 'f', 'a', 3, ANN, 'USA', 900, 950],
    ['Gamma2011', '333', 'f', 'a', 4, CY, 'Germany', -1, -1],
    ['Gamma2011', '222', 'f', 'a', 1, BOB, 'USA', 260, 280],
    ['Gamma2011', '222', 'f', 'a', 2, EVE, 'USA', 330, 350],
    ['Gamma2011', '222', 'f', 'a', 3, DEE, 'Canada', 400, 420],
    ['Gamma2011', '222', 'f', 'a', 4, ANN, 'USA', 480, 500],

    ['Delta2011', '333bf', 'f', '3', 1, ANN, 'USA', 5000, -1],
    ['Delta2011', '333bf', 'f', '3', 2, CY, 'Germany', -1, -1],
  ],
});

const table = async (hub, id, options) => (await run(hub, find(id), options)).table;

test('the medal collection, and the medals from abroad by country and by person', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'medal-collection'), [[1, 'Ann Alpha', '3', '1', '1', '5'], [2, 'Bob Beta', '2', '1', '0', '3'],
    [3, 'Dee Delta', '1', '1', '2', '4'], [4, 'Cy Cyan', '1', '1', '0', '2'], [5, 'Eve Echo', '0', '1', '1', '2']]);

  // Eve's bronze in the United States is Germany's, her silver in Canada the United States': the country she stood for there.
  assert.deepEqual(await table(hub, 'medals-from-abroad-by-country'),
    [[1, 'United States', '2', '2', '1', '5'], [2, 'Germany', '0', '1', '1', '2'], [2, 'Canada', '0', '1', '1', '2']]);
  assert.deepEqual(await table(hub, 'medals-from-abroad-by-country', { region: 'europe' }), [[1, 'Germany', '0', '1', '1', '2']]);
  assert.deepEqual(await table(hub, 'medals-from-abroad-by-country', { date: '2010-12-31' }),
    [[1, 'Germany', '0', '1', '1', '2'], [1, 'Canada', '0', '1', '1', '2'], [3, 'United States', '0', '1', '0', '1']]);
  assert.deepEqual(await table(hub, 'medals-from-abroad-by-country', { event: '222', region: 'north-america' }),
    [[1, 'United States', '1', '1', '0', '2'], [2, 'Canada', '0', '1', '0', '1']]);

  assert.deepEqual(await table(hub, 'medals-from-abroad-by-person'), [[1, 'Bob Beta', '2', '0', '0', '2'], [2, 'Ann Alpha', '0', '1', '1', '2'],
    [2, 'Dee Delta', '0', '1', '1', '2'], [2, 'Eve Echo', '0', '1', '1', '2'], [5, 'Cy Cyan', '0', '1', '0', '1']]);
  assert.deepEqual(await table(hub, 'medals-from-abroad-by-person', { region: 'US' }),
    [[1, 'Bob Beta', '2', '0', '0', '2'], [2, 'Ann Alpha', '0', '1', '1', '2'], [2, 'Eve Echo', '0', '1', '1', '2']]);
  // Eve was German then.
  assert.deepEqual(await table(hub, 'medals-from-abroad-by-person', { region: 'US', date: '2010-12-31' }), [[1, 'Ann Alpha', '0', '1', '0', '1']]);
});

test('the most second, third and fourth places: in every round or in the finals, and never with a DNF', async () => {
  const hub = world();
  assert.equal(find('most-second-places').choices[0].default, 'all');
  // Cy's second place with a DNF is none.
  assert.deepEqual(await table(hub, 'most-second-places'),
    [[1, 'Ann Alpha', '2'], [1, 'Cy Cyan', '2'], [3, 'Bob Beta', '1'], [3, 'Dee Delta', '1'], [3, 'Eve Echo', '1']]);
  assert.deepEqual(await table(hub, 'most-second-places', { rounds: 'final' }),
    [[1, 'Ann Alpha', '1'], [1, 'Bob Beta', '1'], [1, 'Cy Cyan', '1'], [1, 'Dee Delta', '1'], [1, 'Eve Echo', '1']]);
  assert.deepEqual(await table(hub, 'most-second-places', { rounds: 'final', event: '333', region: 'US', date: '2010-12-31' }),
    [[1, 'Ann Alpha', '1'], [1, 'Bob Beta', '1']]);

  assert.deepEqual(await table(hub, 'most-third-places'), [[1, 'Dee Delta', '3'], [2, 'Ann Alpha', '1'], [2, 'Bob Beta', '1'], [2, 'Eve Echo', '1']]);
  assert.deepEqual(await table(hub, 'most-third-places', { region: 'CA', date: '2010-12-31' }), [[1, 'Dee Delta', '1']]);

  assert.equal(find('most-fourth-places').choices[0].default, 'final');
  assert.deepEqual(await table(hub, 'most-fourth-places'), [[1, 'Ann Alpha', '1'], [1, 'Bob Beta', '1'], [1, 'Cy Cyan', '1'], [1, 'Dee Delta', '1']]);
  assert.deepEqual(await table(hub, 'most-fourth-places', { rounds: 'all' }),
    [[1, 'Cy Cyan', '2'], [1, 'Dee Delta', '2'], [3, 'Ann Alpha', '1'], [3, 'Bob Beta', '1']]);
  assert.deepEqual(await table(hub, 'most-fourth-places', { rounds: 'all', region: 'DE', event: '222' }), [[1, 'Cy Cyan', '1']]);
});

test('the most finals', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-finals'),
    [[1, 'Ann Alpha', '7'], [2, 'Cy Cyan', '6'], [3, 'Bob Beta', '5'], [3, 'Dee Delta', '5'], [5, 'Eve Echo', '3']]);
  assert.deepEqual(await table(hub, 'most-finals', { event: '333bf', region: 'DE' }), [[1, 'Cy Cyan', '2']]);
  assert.deepEqual(await table(hub, 'most-finals', { region: 'europe', date: '2010-12-31' }), [[1, 'Cy Cyan', '4'], [2, 'Eve Echo', '2']]);
});

test('the complete competition winners: alone in front in every event that somebody won', async () => {
  const hub = world();
  // Beta's blindfolded final has no winner, so Cy won all there was to win; Gamma's first place was shared.
  assert.deepEqual(await table(hub, 'complete-competition-winners'), [[1, '2', 'Ann Alpha', 'Alpha2010', 'Jan 10, 2010'],
    [2, '1', 'Ann Alpha', 'Delta2011', 'Aug 6, 2011'], [2, '1', 'Cy Cyan', 'Beta2010', 'Mar 6, 2010']]);
  assert.deepEqual(await table(hub, 'complete-competition-winners', { region: 'europe' }), [[1, '1', 'Cy Cyan', 'Beta2010', 'Mar 6, 2010']]);
  assert.deepEqual(await table(hub, 'complete-competition-winners', { date: '2010-01-10' }), [[1, '2', 'Ann Alpha', 'Alpha2010', 'Jan 10, 2010']]);
});
