// The statistics about podiums and near misses (js/stats/podiums.js), on a small world of tests/stats-fixture.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import family from '../js/stats/podiums.js';
import { fixture, run } from './stats-fixture.mjs';

const find = (id) => family.find((statistic) => statistic.id === id);

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';
const DEE = '2010DEED01';
const EVE = '2010EVEE01';
const FAY = '2010FAYF01';

// Four competitions. Alpha ends on a Sunday, Beta is the Saturday after it and Gamma ends on the Monday after that:
// three weeks by their last days. Ann wins at Alpha and Gamma, Cy at home (where Eve and Dee share the second
// place), Bob only at the World Championship. Dee's third place of 2x2x2 at Alpha is a DNF, as is Eve's fourth
// at the Worlds; Eve does not reach the final of Alpha; Fay never gets near a podium.
const world = () => fixture({
  competitions: [
    ['Alpha2010', 'USA', '2010-01-09', '2010-01-10'],
    ['Beta2010', 'Germany', '2010-01-16', '2010-01-16'],
    ['Gamma2010', 'USA', '2010-01-17', '2010-01-18'],
    ['Worlds2011', 'USA', '2011-05-01', '2011-05-02', { championship: 'world' }],
  ],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta'], [EVE, 'Eve Echo'], [FAY, 'Fay Foxtrot']],
  results: [
    ['Alpha2010', '333', '1', 'a', 1, ANN, 'USA', 950, 1050],
    ['Alpha2010', '333', '1', 'a', 2, BOB, 'USA', 1000, 1100],
    ['Alpha2010', '333', '1', 'a', 3, CY, 'Germany', 1100, 1200],
    ['Alpha2010', '333', '1', 'a', 4, DEE, 'Canada', 1200, 1300],
    ['Alpha2010', '333', '1', 'a', 5, EVE, 'Germany', 1300, 1400],
    ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000, [], 'WR', 'WR'],
    ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 990, 1090],
    ['Alpha2010', '333', 'f', 'a', 3, CY, 'Germany', 1090, 1190, [], 'NR', 'ER'],
    ['Alpha2010', '333', 'f', 'a', 4, DEE, 'Canada', 1150, 1250],
    ['Alpha2010', '222', 'f', 'a', 1, ANN, 'USA', 300, 400],
    ['Alpha2010', '222', 'f', 'a', 2, BOB, 'USA', 350, 450],
    ['Alpha2010', '222', 'f', 'a', 3, DEE, 'Canada', -1, -1],
    ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 1000, 1080],
    ['Beta2010', '333', 'f', 'a', 2, EVE, 'Germany', 1010, 1100],
    ['Beta2010', '333', 'f', 'a', 2, DEE, 'Canada', 1010, 1100, [], 'NR'],
    ['Beta2010', '333', 'f', 'a', 4, FAY, 'France', 1150, 1260],
    ['Gamma2010', '333', 'f', 'a', 1, ANN, 'USA', 980, 1065],
    ['Gamma2010', '333', 'f', 'a', 2, BOB, 'USA', 980, 1070],
    ['Gamma2010', '333', 'f', 'a', 3, DEE, 'Canada', 1005, 1095],
    ['Gamma2010', '333', 'f', 'a', 4, EVE, 'Germany', 1250, 1350],
    ['Gamma2010', '222', 'f', 'a', 1, BOB, 'USA', 320, 410],
    ['Gamma2010', '222', 'f', 'a', 2, ANN, 'USA', 330, 420],
    ['Gamma2010', '222', 'f', 'a', 3, EVE, 'Germany', 500, 600],
    ['Worlds2011', '333', 'f', 'a', 1, BOB, 'USA', 880, 980, [], 'WR', 'WR'],
    ['Worlds2011', '333', 'f', 'a', 2, ANN, 'USA', 890, 990],
    ['Worlds2011', '333', 'f', 'a', 3, CY, 'Germany', 1000, 1100],
    ['Worlds2011', '333', 'f', 'a', 4, DEE, 'Canada', 1100, 1190],
    ['Worlds2011', '333', 'f', 'a', 5, EVE, 'Germany', 1200, 1300],
    ['Worlds2011', '333', 'f', 'a', 6, FAY, 'France', 1180, 1240],
    ['Worlds2011', '222', 'f', 'a', 1, ANN, 'USA', 280, 380],
    ['Worlds2011', '222', 'f', 'a', 2, CY, 'Germany', 400, 500],
    ['Worlds2011', '222', 'f', 'a', 3, BOB, 'USA', 420, 520],
    ['Worlds2011', '222', 'f', 'a', 4, EVE, 'Germany', -1, -1],
  ],
});

const table = async (hub, id, options) => (await run(hub, find(id), options)).table;

test('the family: ten statistics, each in its group', () => {
  assert.deepEqual(family.map((statistic) => statistic.id), ['most-podiums-at-a-competition', 'most-podiums-together', 'longest-streak-of-podiums',
    'most-competitions-before-winning', 'weeks-with-a-win', 'world-championship-podiums-by-country', 'world-championship-podiums-by-person',
    'uncrowned-kings', 'podium-missers', 'record-missers']);
  assert.ok(family.every((statistic) => statistic.group === 'Podiums and near misses' && statistic.title && statistic.about && statistic.notes.length));
});

test('most podiums at a single competition: all events of a competition together, a DNF is no podium', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-podiums-at-a-competition'), [
    [1, 'Ann Alpha', '2', 'Alpha2010'], [1, 'Bob Beta', '2', 'Alpha2010'], [1, 'Ann Alpha', '2', 'Gamma2010'], [1, 'Bob Beta', '2', 'Gamma2010'],
    [1, 'Ann Alpha', '2', 'Worlds2011'], [1, 'Bob Beta', '2', 'Worlds2011'], [1, 'Cy Cyan', '2', 'Worlds2011'],
    [8, 'Cy Cyan', '1', 'Alpha2010'], [8, 'Cy Cyan', '1', 'Beta2010'], [8, 'Dee Delta', '1', 'Beta2010'], [8, 'Eve Echo', '1', 'Beta2010'],
    [8, 'Dee Delta', '1', 'Gamma2010'], [8, 'Eve Echo', '1', 'Gamma2010']]);
  assert.deepEqual(await table(hub, 'most-podiums-at-a-competition', { region: 'north-america', date: '2010-12-31' }), [
    [1, 'Ann Alpha', '2', 'Alpha2010'], [1, 'Bob Beta', '2', 'Alpha2010'], [1, 'Ann Alpha', '2', 'Gamma2010'], [1, 'Bob Beta', '2', 'Gamma2010'],
    [5, 'Dee Delta', '1', 'Beta2010'], [5, 'Dee Delta', '1', 'Gamma2010']]);       // Dee's third place at Alpha was a DNF
});

test('most podiums together: pairs and triples of all events or one, a shared second place makes a podium of three all the same', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-podiums-together'), [
    [1, 'Ann Alpha, Bob Beta', '6'], [2, 'Ann Alpha, Cy Cyan', '3'], [2, 'Bob Beta, Cy Cyan', '3'],
    [4, 'Ann Alpha, Dee Delta', '1'], [4, 'Ann Alpha, Eve Echo', '1'], [4, 'Bob Beta, Dee Delta', '1'], [4, 'Bob Beta, Eve Echo', '1'],
    [4, 'Cy Cyan, Dee Delta', '1'], [4, 'Cy Cyan, Eve Echo', '1'], [4, 'Dee Delta, Eve Echo', '1']]);
  assert.deepEqual(await table(hub, 'most-podiums-together', { size: '3' }), [
    [1, 'Ann Alpha, Bob Beta, Cy Cyan', '3'], [2, 'Ann Alpha, Bob Beta, Dee Delta', '1'], [2, 'Ann Alpha, Bob Beta, Eve Echo', '1'],
    [2, 'Cy Cyan, Dee Delta, Eve Echo', '1']]);
  assert.deepEqual(await table(hub, 'most-podiums-together', { size: '3', event: '333' }), [
    [1, 'Ann Alpha, Bob Beta, Cy Cyan', '2'], [2, 'Ann Alpha, Bob Beta, Dee Delta', '1'], [2, 'Cy Cyan, Dee Delta, Eve Echo', '1']]);
  assert.deepEqual(await table(hub, 'most-podiums-together', { event: '222', region: 'US', date: '2010-12-31' }), [[1, 'Ann Alpha, Bob Beta', '2']]);
  assert.deepEqual(await table(hub, 'most-podiums-together', { size: '3', region: 'europe' }), []);
});

test('longest streak of podiums: a competition somebody was not at is passed over, a place off the podium or a DNF ends it', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'longest-streak-of-podiums'), [
    [1, 'Ann Alpha', '3x3x3 Cube', '3', 'Alpha2010', ''], [1, 'Ann Alpha', '2x2x2 Cube', '3', 'Alpha2010', ''],
    [1, 'Bob Beta', '3x3x3 Cube', '3', 'Alpha2010', ''], [1, 'Bob Beta', '2x2x2 Cube', '3', 'Alpha2010', ''],
    [1, 'Cy Cyan', '3x3x3 Cube', '3', 'Alpha2010', ''],                       // Cy was not at Gamma
    [6, 'Dee Delta', '3x3x3 Cube', '2', 'Beta2010', 'Worlds2011'],
    [7, 'Eve Echo', '3x3x3 Cube', '1', 'Beta2010', 'Gamma2010'],
    [7, 'Eve Echo', '2x2x2 Cube', '1', 'Gamma2010', 'Worlds2011'],            // ended by a DNF
    [7, 'Cy Cyan', '2x2x2 Cube', '1', 'Worlds2011', '']]);
  assert.deepEqual(await table(hub, 'longest-streak-of-podiums', { event: '333', region: 'europe', date: '2010-12-31' }), [
    [1, 'Cy Cyan', '3x3x3 Cube', '2', 'Alpha2010', ''], [2, 'Eve Echo', '3x3x3 Cube', '1', 'Beta2010', 'Gamma2010']]);
});

test('most competitions before winning: those of the event before the first win, and nobody who has not won', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-competitions-before-winning'), [
    [1, 'Bob Beta', '2', 'Worlds2011'], [2, 'Cy Cyan', '1', 'Beta2010'], [3, 'Ann Alpha', '0', 'Alpha2010']]);
  assert.deepEqual(await table(hub, 'most-competitions-before-winning', { date: '2010-12-31' }), [
    [1, 'Cy Cyan', '1', 'Beta2010'], [2, 'Ann Alpha', '0', 'Alpha2010']]);
  assert.deepEqual(await table(hub, 'most-competitions-before-winning', { event: '222', region: 'US', date: '2010-12-31' }), [
    [1, 'Bob Beta', '1', 'Gamma2010'], [2, 'Ann Alpha', '0', 'Alpha2010']]);
});

test('weeks with a win: by the last day of a competition, a shared best counts for both, a region has its own best', async () => {
  const hub = world();
  // Alpha: Ann 9.00. Beta: Cy 10.00. Gamma, a week later by its last day: Ann and Bob 9.80. The Worlds: Bob 8.80.
  assert.deepEqual(await table(hub, 'weeks-with-a-win'), [[1, 'Ann Alpha', '2'], [1, 'Bob Beta', '2'], [3, 'Cy Cyan', '1']]);
  assert.deepEqual(await table(hub, 'weeks-with-a-win', { kind: 'average' }), [[1, 'Ann Alpha', '2'], [2, 'Bob Beta', '1'], [2, 'Cy Cyan', '1']]);
  assert.deepEqual(await table(hub, 'weeks-with-a-win', { kind: 'average', region: 'europe', date: '2010-12-31' }), [
    [1, 'Cy Cyan', '2'], [2, 'Eve Echo', '1']]);
});

test('World Championship podiums by country and by person', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'world-championship-podiums-by-country'), [
    [1, 'United States', '2', '1', '1', '4'], [2, 'Germany', '0', '1', '1', '2']]);
  assert.deepEqual(await table(hub, 'world-championship-podiums-by-country', { event: '333' }), [
    [1, 'United States', '1', '1', '0', '2'], [2, 'Germany', '0', '0', '1', '1']]);
  assert.deepEqual(await table(hub, 'world-championship-podiums-by-country', { region: 'europe' }), [[1, 'Germany', '0', '1', '1', '2']]);
  assert.deepEqual(await table(hub, 'world-championship-podiums-by-country', { date: '2010-12-31' }), []);
  assert.deepEqual(await table(hub, 'world-championship-podiums-by-person'), [
    [1, 'Ann Alpha', '1', '1', '0', '2'], [2, 'Bob Beta', '1', '0', '1', '2'], [3, 'Cy Cyan', '0', '1', '1', '2']]);
  assert.deepEqual(await table(hub, 'world-championship-podiums-by-person', { event: '222', region: 'DE' }), [[1, 'Cy Cyan', '0', '1', '0', '1']]);
  assert.deepEqual(await table(hub, 'world-championship-podiums-by-person', { date: '2010-12-31' }), []);
});

test('uncrowned kings, podium missers and record missers: the best who never won, stood on a podium or held the record', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'uncrowned-kings'), [[1, 'Dee Delta', '10.95'], [2, 'Eve Echo', '11.00'], [3, 'Fay Foxtrot', '12.40']]);
  assert.deepEqual(await table(hub, 'uncrowned-kings', { date: '2010-12-31' }), [
    [1, 'Bob Beta', '10.70'], [2, 'Dee Delta', '10.95'], [3, 'Eve Echo', '11.00'], [4, 'Fay Foxtrot', '12.60']]);       // Bob first won in 2011
  assert.deepEqual(await table(hub, 'uncrowned-kings', { kind: 'single', region: 'europe' }), [[1, 'Eve Echo', '10.10'], [2, 'Fay Foxtrot', '11.50']]);
  assert.deepEqual(await table(hub, 'podium-missers'), [[1, 'Fay Foxtrot', '12.40']]);
  assert.deepEqual(await table(hub, 'podium-missers', { kind: 'single', date: '2010-01-10' }), [[1, 'Dee Delta', '11.50'], [2, 'Eve Echo', '13.00']]);
  assert.deepEqual(await table(hub, 'podium-missers', { event: '222' }), []);       // Dee's third place was a DNF: no podium, but no result either
  // The world's list leaves out who held a world record, a continent's who held a continental one, a country's any record.
  assert.deepEqual(await table(hub, 'record-missers'), [
    [1, 'Cy Cyan', '10.80'], [2, 'Dee Delta', '10.95'], [3, 'Eve Echo', '11.00'], [4, 'Fay Foxtrot', '12.40']]);
  assert.deepEqual(await table(hub, 'record-missers', { region: 'europe' }), [[1, 'Eve Echo', '11.00'], [2, 'Fay Foxtrot', '12.40']]);
  assert.deepEqual(await table(hub, 'record-missers', { region: 'north-america', date: '2010-12-31' }), [[1, 'Bob Beta', '10.70'], [2, 'Dee Delta', '10.95']]);
  assert.deepEqual(await table(hub, 'record-missers', { region: 'CA' }), []);
});
