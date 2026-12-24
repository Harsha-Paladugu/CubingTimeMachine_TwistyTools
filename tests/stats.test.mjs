// What the statistics of stats.html stand on: the files (js/core/columns.js), the view of a day (js/stats/data.js),
// the lists (js/stats/lib.js), the options (js/stats/run.js) - and the first statistics, on the small world of
// tests/stats-fixture.mjs. The statistics of each subject have a file of their own next to this one.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readColumns, countUpTo } from '../js/core/columns.js';
import {
  top, topPeople, smallestRows, groupRows, weekOf, mondayOf, monthOf, recordLevel, eachRecord, recordsByCompetition, championshipsOf,
  personalBests, ranks, firstVisits, eachFinal,
} from '../js/stats/lib.js';
import { STATISTICS, GROUPS, PAGES, groupId, findStatistic, sourceLinks } from '../js/stats/index.js';
import { withIndex, counts, WRITTEN } from '../scripts/front_index.mjs';
import { optionsOf, valuesOf, cellText } from '../js/stats/run.js';
import { PARTS } from '../js/stats/data.js';
import { isoToDay, yearOf } from '../js/core/dates.js';
import { fixture, run } from './stats-fixture.mjs';

const ANN = '2010ANNA01';
const BOB = '2010BOBB01';
const CY = '2010CYCY01';
const DEE = '2010DEED01';

// Three competitions. Ann wins the first with two world records, Cy wins at home, Bob wins the world championship.
const world = () => fixture({
  competitions: [
    ['Alpha2010', 'USA', '2010-01-09', '2010-01-10', { delegates: ['Dee Legate'], organizers: ['Cube Club', 'Bob Beta'], latitude: 40.5, longitude: -74.25 }],
    ['Beta2010', 'Germany', '2010-03-06', '2010-03-06', { delegates: ['Dee Legate', 'Cy Cyan'] }],
    ['Gamma2011', 'USA', '2011-05-01', '2011-05-02', { championship: 'world', delegates: ['Cy Cyan'], organizers: ['Cube Club'] }],
  ],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta']],
  results: [
    ['Alpha2010', '333', '1', 'a', 1, ANN, 'USA', 950, 1050, [950, 1000, 1100, 1050, 1200]],
    ['Alpha2010', '333', '1', 'a', 2, BOB, 'USA', 1000, 1100, [1000, 1100, 1100, 1100, -1]],
    ['Alpha2010', '333', '1', 'a', 3, CY, 'Germany', 1100, 1200, [1100, 1200, 1200, 1200, 1300]],
    ['Alpha2010', '333', '1', 'a', 4, DEE, 'Canada', 1200, -1, [1200, -1, -1, 1300, 1400]],
    ['Alpha2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000, [900, 1000, 1100, 1000, 1000], 'WR', 'WR'],
    ['Alpha2010', '333', 'f', 'a', 2, BOB, 'USA', 990, 1090, [990, 1090, 1090, 1090, 1190], '', 'NR'],
    ['Alpha2010', '333', 'f', 'a', 3, CY, 'Germany', 1090, 1190, [1090, 1190, 1190, 1190, 1290], 'NR', 'ER'],
    ['Beta2010', '333', 'f', 'a', 1, CY, 'Germany', 1000, 1080, [1000, 1080, 1080, 1080, 1180], 'NR', 'ER'],
    ['Beta2010', '333', 'f', 'a', 2, ANN, 'USA', 1010, 1100, [1010, 1100, 1100, 1100, 1200]],
    ['Beta2010', '333', 'f', 'a', 3, DEE, 'Canada', 1150, -1, [1150, -1, -1, -2, -2]],
    ['Gamma2011', '333', 'f', 'a', 1, BOB, 'USA', 880, 980, [880, 980, 980, 980, 1080], 'WR', 'WR'],
    ['Gamma2011', '333', 'f', 'a', 2, ANN, 'USA', 890, 990, [890, 990, 990, 990, 1090]],
    ['Gamma2011', '333', 'f', 'a', 3, CY, 'Germany', 1000, 1100, [1000, 1100, 1100, 1100, 1200]],
    ['Gamma2011', '222', 'f', 'a', 1, ANN, 'USA', 300, 350, [300, 350, 350, 350, 400], 'NAR', ''],
    ['Gamma2011', '222', 'f', 'a', 2, DEE, 'Canada', -1, -1, [-1, -1, -1, -1, -1]],
  ],
});

// One competition of May 2026. Its two rounds of 3x3x3 are dual rounds: everybody is ranked once, by the better of
// their two averages. Cy's 22.50 of the final is first (his first round was a DNF), Ann's 23.00 of the first round
// second, Bob had 24.00 twice - the single of the final is the better one - and Dee's 25.00 is fourth: she was in
// the first round only. The files have that place on the row of the better result and none on the other.
// The final of 2x2x2 was held head to head: Ann's matches took seven attempts, Bob's three.
const dualWorld = () => fixture({
  competitions: [['Dual2026', 'USA', '2026-05-02', '2026-05-03', { dual: ['333'] }]],
  people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan'], [DEE, 'Dee Delta']],
  results: [
    ['Dual2026', '333', '1', 'a', 2, ANN, 'USA', 2000, 2300, [2000, 2300, 2300, 2300, 2400]],
    ['Dual2026', '333', '1', 'a', 4, DEE, 'USA', 2200, 2500, [2200, 2500, 2500, 2500, 2600]],
    ['Dual2026', '333', '1', 'a', 0, BOB, 'USA', 2100, 2400, [2100, 2400, 2400, 2400, 2500]],
    ['Dual2026', '333', '1', 'a', 0, CY, 'Germany', -1, -1, [-1, -1, -2, -2, -2]],
    ['Dual2026', '333', 'f', 'a', 1, CY, 'Germany', 2050, 2250, [2050, 2250, 2250, 2250, 2300]],
    ['Dual2026', '333', 'f', 'a', 3, BOB, 'USA', 2000, 2400, [2000, 2400, 2400, 2400, 2500]],
    ['Dual2026', '333', 'f', 'a', 0, ANN, 'USA', 2100, 2350, [2100, 2350, 2350, 2350, 2400]],
    ['Dual2026', '222', '1', 'a', 1, ANN, 'USA', 900, 920, [900, 910, 920, 930, 940]],
    ['Dual2026', '222', '1', 'a', 2, BOB, 'USA', 950, 970, [950, 960, 970, 980, 990]],
    ['Dual2026', '222', 'f', 'h', 1, ANN, 'USA', 500, 0, [600, -1, 700, 650, 620, 500, -1]],
    ['Dual2026', '222', 'f', 'h', 2, BOB, 'USA', 610, 0, [610, 620, 630]],
  ],
});

test('a file of the statistics is read back, whatever its columns are written as', async () => {
  const file = await readFile(new URL('./stats-sample.bin', import.meta.url));
  const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const found = await readColumns(buffer, 'sample.rounds');           // made by scripts/stat_columns.py
  assert.deepEqual(found.names, ['Ann', 'Bjørn', '陈']);
  assert.deepEqual([...found.flags], [0, 1, 2, 255]);
  assert.deepEqual([...found.places], [1, 2, 300, 65535]);
  assert.deepEqual([...found.results], [-2, -1, 0, 1234, 999999999, 2 ** 31 - 1, -(2 ** 31)]);
  assert.deepEqual([...found.days], [14618, 14618, 14673, 15095, -5, 2 ** 31 - 1, -(2 ** 31), 0]);
  assert.deepEqual(Object.keys(await readColumns(buffer, 'sample.rounds', ['places'])), ['places']);
  await assert.rejects(readColumns(buffer, 'another.name'), /Unexpected content in the file another\.name\.bin \(not this file\)/);
  await assert.rejects(readColumns(buffer.slice(0, 40), 'sample.rounds'), /Unexpected content/);
});

test('counting the numbers of an ascending list up to a limit', () => {
  const days = Int32Array.from([3, 3, 5, 8]);
  assert.deepEqual([2, 3, 4, 5, 8, 9].map((day) => countUpTo(days, day)), [0, 2, 2, 3, 4, 4]);
  assert.equal(countUpTo(days, 5, 1, 3), 2);
});

test('a list with places: equal rows share one, and the last place is kept whole unless it is far too long', () => {
  const rows = [{ name: 'a', count: 5 }, { name: 'b', count: 7 }, { name: 'c', count: 5 }, { name: 'd', count: 1 }];
  const list = top(rows, { by: ['-count'], then: (x, y) => (x.name < y.name ? -1 : 1) });
  assert.deepEqual(list.map((row) => [row.rank, row.name]), [[1, 'b'], [2, 'a'], [2, 'c'], [4, 'd']]);
  assert.equal(list.tied, 0);
  assert.deepEqual(top(rows, { by: ['count', '-name'] }).map((row) => row.name), ['d', 'c', 'a', 'b']);
  // Asked for one row: the two who share the second place are not in it; asked for two, both are.
  assert.deepEqual(top(rows, { by: ['-count'], limit: 1 }).map((row) => row.name), ['b']);
  assert.deepEqual(top(rows, { by: ['-count'], limit: 2 }).map((row) => row.name), ['b', 'a', 'c']);
  const many = Array.from({ length: 50 }, (_item, at) => ({ at, count: at < 3 ? 9 : 1 }));
  const cut = top(many, { by: ['-count'], limit: 5 });
  assert.equal(cut.length, 5);                    // 47 share the fourth place: far more than twice the list
  assert.equal(cut.tied, 45);
});

test('rows by owner, weeks, months and what a marker stands for', () => {
  const { order, from } = groupRows(Int32Array.from([2, 0, 2, 1, 0]), 5, 3);
  assert.deepEqual([...order], [1, 4, 3, 0, 2]);
  assert.deepEqual([...from], [0, 2, 3, 5]);
  const monday = isoToDay('2026-12-14');
  assert.equal(weekOf(monday), weekOf(monday + 6));
  assert.equal(weekOf(monday - 1) + 1, weekOf(monday));
  assert.equal(mondayOf(weekOf(monday + 3)), monday);
  assert.equal(monthOf(isoToDay('2026-12-31')), 2026 * 12 + 11);
  assert.equal(monthOf(isoToDay('2027-01-01')), 2027 * 12);
  assert.deepEqual(['WR', 'ER', 'NAR', 'NR', ''].map(recordLevel), ['world', 'continent', 'continent', 'country', '']);
});

test('the view of a day has what was over by then, and nothing else', async () => {
  const hub = world();
  await hub.need(PARTS, ['333', '222']);
  const before = hub.at(isoToDay('2010-01-09'), ['333']);       // Alpha is not over yet
  assert.equal(before.held, 0);
  assert.equal(before.table('333').rows, 0);
  assert.equal(before.visits.rows, 0);
  const d = hub.at(isoToDay('2010-03-06'), ['333', '222']);     // Alpha and Beta are
  const t = d.table('333');
  assert.equal(d.held, 2);
  assert.deepEqual([t.rows, t.comps.count, t.rounds.count, t.marks.count], [10, 2, 3, 4]);
  assert.equal(d.table('222').rows, 0);
  assert.deepEqual([...t.pos.subarray(0, t.rows)], [1, 2, 3, 4, 1, 2, 3, 1, 2, 3]);
  assert.deepEqual([...t.person.subarray(0, t.rows)].map((person) => d.personName(person).split(' ')[0]),
    ['Ann', 'Bob', 'Cy', 'Dee', 'Ann', 'Bob', 'Cy', 'Cy', 'Ann', 'Dee']);
  assert.deepEqual([...t.final.subarray(0, t.rows)], [0, 0, 0, 0, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([...t.byAverage.subarray(0, 2)], [1, 1]);
  assert.deepEqual([...t.best.subarray(0, 4)], [950, 1000, 1100, 1200]);
  assert.deepEqual([...t.average.subarray(3, 5)], [-1, 1000]);
  assert.deepEqual(t.attempts.map((slot) => slot[3]), [1200, -1, -1, 1300, 1400]);
  assert.deepEqual(t.attempts.map((slot) => slot[9]), [1150, -1, -1, -2, -2]);
  assert.deepEqual([t.solved[3], t.dnf[3], t.solved[9], t.dnf[9], t.ok[3], t.ok[4]], [3, 2, 1, 2, 1, 3]);
  assert.deepEqual([...t.recordSingle.subarray(4, 8)].map((marker) => d.markers[marker]), ['WR', '', 'NR', 'NR']);
  assert.deepEqual([...t.comp.subarray(6, 8)].map((comp) => d.comps.id[comp]), ['Alpha2010', 'Beta2010']);
  assert.equal(d.visits.rows, 7);
  assert.deepEqual([...d.visits.comps.from.subarray(0, 3)], [0, 4, 7]);
  assert.deepEqual([ANN, BOB, CY, DEE].map((id) => d.countries[d.countryOf[hub.person(id)]].id), ['USA', 'USA', 'Germany', 'Canada']);
  assert.deepEqual([...d.inRegion('north-america')], [1, 1, 0, 1]);
  assert.deepEqual([...d.inRegion('DE')], [0, 0, 1, 0]);
  assert.equal(d.inRegion('world'), null);
  assert.deepEqual([...d.compInRegion('europe')], [0, 1, 0]);
  assert.equal(d.delegates.rows, 3);
  assert.deepEqual([...d.delegates.person].map((person) => (person < 0 ? null : d.personName(person))), [null, 'Cy Cyan']);
  assert.deepEqual([...d.delegates.who.subarray(0, 3)].map((who) => d.delegates.names[who]), ['Dee Legate', 'Dee Legate', 'Cy Cyan']);
  // The organizers in the same way: Gamma is not over, Beta names none, and a club is nobody's name.
  assert.deepEqual([d.organizers.rows, hub.at(hub.lastDay, []).organizers.rows, before.organizers.rows], [2, 3, 0]);
  assert.deepEqual([...d.organizers.comp.subarray(0, 2)].map((comp) => d.comps.id[comp]), ['Alpha2010', 'Alpha2010']);
  assert.deepEqual(d.organizers.names.map((name, at) => [name, d.organizers.person[at] < 0 ? null : d.personName(d.organizers.person[at])]),
    [['Cube Club', null], ['Bob Beta', 'Bob Beta']]);
  // The club is an organization, and neither of the two has delegated a competition.
  assert.deepEqual([[...d.organizers.organization], [...d.organizers.delegate]], [[1, 0], [0, 0]]);
  assert.deepEqual(d.championships, [[2, 'world']]);
  // Without a part that was not asked for, a statistic is told so.
  const bare = world();
  await bare.need(['rounds'], ['333']);
  assert.throws(() => bare.at(bare.lastDay, ['333']).table('333').person, /did not ask for the people of 333/);
  assert.throws(() => bare.at(bare.lastDay, ['333']).visits, /did not ask for who was where/);
  assert.throws(() => bare.at(bare.lastDay, ['333']).delegates, /did not ask for the delegates \('delegates'\)/);
  assert.throws(() => bare.at(bare.lastDay, ['333']).organizers, /did not ask for the organizers \('organizers'\)/);
  await assert.rejects(bare.need(['everything'], []), /asks for everything/);
});

test('somebody is found among the people of the statistics by their WCA id', async () => {
  const hub = world();
  assert.throws(() => hub.numberOf(ANN), /did not ask for the names \('names'\)/);
  await hub.need(['names']);
  const d = hub.at(hub.lastDay, []);
  for (const id of [ANN, BOB, CY, DEE]) {
    assert.equal(hub.numberOf(id), hub.person(id));
    assert.equal(d.personId(hub.numberOf(id)), id);
  }
  // Nobody has an id that is before all of them, after all of them, between two of them or a part of one.
  assert.deepEqual(['2009AAAA01', '2010ZZZZ99', '2010BOBB00', '2010BOBB02', '2010ANNA0', '2010ANNA011', ''].map((id) => hub.numberOf(id)),
    [-1, -1, -1, -1, -1, -1, -1]);
  const alone = fixture({
    competitions: [['Solo2010', 'USA', '2010-01-09', '2010-01-10']],
    results: [['Solo2010', '333', 'f', 'a', 1, ANN, 'USA', 900, 1000, [900, 1000, 1100, 1000, 1000]]],
  });
  await alone.need(['names']);
  assert.deepEqual([alone.numberOf(ANN), alone.numberOf(BOB), alone.numberOf('2009AAAA01'), alone.numberOf('')], [0, -1, -1, -1]);
});

test('what the statistics share: records, championships, personal bests, ranks and first competitions', async () => {
  const hub = world();
  await hub.need(PARTS, ['333', '222']);
  const d = hub.at(hub.lastDay, ['333', '222']);
  const t = d.table('333');
  const records = [];
  eachRecord(d, t, (row, kind, level) => records.push(`${d.comps.id[t.comp[row]]} ${d.personName(t.person[row]).split(' ')[0]} ${kind} ${level}`));
  assert.deepEqual(records, ['Alpha2010 Ann single 3', 'Alpha2010 Ann average 3', 'Alpha2010 Bob average 1', 'Alpha2010 Cy single 1',
    'Alpha2010 Cy average 2', 'Beta2010 Cy single 1', 'Beta2010 Cy average 2', 'Gamma2011 Bob single 3', 'Gamma2011 Bob average 3']);
  const set = recordsByCompetition(d);
  assert.deepEqual([[...set.world], [...set.continent], [...set.country]], [[2, 0, 2], [1, 1, 1], [2, 1, 0]]);
  assert.deepEqual([...championshipsOf(d)], [0, 0, 1]);
  assert.deepEqual([...championshipsOf(d, 'US')], [0, 0, 0]);
  const singles = personalBests(d, t);
  assert.deepEqual([...singles], [890, 880, 1000, 1150]);
  assert.deepEqual([...personalBests(d, t, 'average')], [990, 980, 1080, 0]);
  assert.deepEqual([...personalBests(d, d.table('222'))], [300, 0, 0, 0]);
  assert.deepEqual(ranks(singles), { rank: Int32Array.from([2, 1, 3, 4]), count: 4 });
  assert.deepEqual(ranks(Int32Array.from([5, 0, 5, 3, 9]), Uint8Array.from([1, 1, 1, 1, 0])), { rank: Int32Array.from([2, 0, 2, 1, 0]), count: 3 });
  assert.deepEqual([...firstVisits(d)], [0, 1, 2, 3]);
  assert.deepEqual([...firstVisits(hub.at(isoToDay('2009-12-31'), []))], [-1, -1, -1, -1]);
  assert.deepEqual([d.places.latitude[0], d.places.longitude[0], d.places.latitude[1]], [40.5, -74.25, 0]);
  // What a cell says, for the types that are not plain.
  const says = (type, value, more = {}) => cellText(d, { key: 'x', type, ...more }, { x: value }, { event: '333' });
  assert.equal(says('number', 704981, { unit: 'km' }), '704,981 km');
  assert.equal(says('decimal', 75.449, { digits: 1 }), '75.4');
  assert.equal(says('percent', 0.1234), '12.3%');
  assert.equal(says('days', 1), '1 day');
  assert.equal(says('month', monthOf(isoToDay('2019-07-20'))), 'Jul 2019');
  assert.equal(says('week', weekOf(isoToDay('2026-12-16'))), 'Dec 14, 2026 – Dec 20, 2026');
  assert.equal(says('delegates', [0, 1]), 'Dee Legate, Cy Cyan');
  assert.deepEqual([says('delegate', 1), says('organizer', 0), says('organizers', [1, 0])], ['Cy Cyan', 'Cube Club', 'Bob Beta, Cube Club']);
  assert.equal(says('result', 1234, { kind: 'average' }), '12.34');
  assert.equal(says('country', d.countryOf[hub.person(CY)]), 'Germany');
  assert.equal(says('comps', [0, 2]), 'Alpha2010, Gamma2011');
});

test('two dual rounds are one final with one ranking', async () => {
  const hub = dualWorld();
  await hub.need(PARTS, ['333', '222']);
  const d = hub.at(hub.lastDay, ['333', '222']);
  const t = d.table('333');
  assert.deepEqual([...t.rounds.dual.subarray(0, t.rounds.count)], [1, 2]);
  assert.deepEqual([...t.pos.subarray(0, t.rows)], [2, 4, 0, 0, 1, 3, 0]);
  assert.deepEqual([...t.final.subarray(0, t.rows)], [1, 1, 1, 1, 1, 1, 1]);        // the first round belongs to the final
  const finals = [];
  eachFinal(d, t, (from, to) => finals.push([from, to]));
  assert.deepEqual(finals, [[0, 7]]);
  const table = async (id, options) => (await run(hub, findStatistic(id), options)).table;
  // A medal goes with the better result, wherever it was achieved: Ann's silver is that of her first round.
  assert.deepEqual(await table('medal-collection', { event: '333' }),
    [[1, 'Cy Cyan', '1', '0', '0', '1'], [2, 'Ann Alpha', '0', '1', '0', '1'], [3, 'Bob Beta', '0', '0', '1', '1']]);
  assert.deepEqual(await table('medal-collection'),
    [[1, 'Ann Alpha', '1', '1', '0', '2'], [2, 'Cy Cyan', '1', '0', '0', '1'], [3, 'Bob Beta', '0', '1', '1', '2']]);
  // The two rounds are one final for everybody in either of them, and one round with one place each.
  assert.deepEqual(await table('most-finals'), [[1, 'Ann Alpha', '2'], [1, 'Bob Beta', '2'], [3, 'Cy Cyan', '1'], [3, 'Dee Delta', '1']]);
  assert.deepEqual(await table('most-second-places', { rounds: 'final' }), [[1, 'Ann Alpha', '1'], [1, 'Bob Beta', '1']]);
  assert.deepEqual(await table('most-fourth-places', { rounds: 'all' }), [[1, 'Dee Delta', '1']]);
  // The podium by place, although its rows are in two rounds and not in that order.
  assert.deepEqual(await table('best-podiums', { event: '333' }), [[1, 'Dual2026', '1:09.50', 'Cy Cyan 22.50, Ann Alpha 23.00, Bob Beta 24.00']]);
  assert.deepEqual(await table('most-podiums-at-a-competition'), [[1, 'Ann Alpha', '2', 'Dual2026'], [1, 'Bob Beta', '2', 'Dual2026'], [3, 'Cy Cyan', '1', 'Dual2026']]);
  assert.deepEqual(await table('most-podiums-together'), [[1, 'Ann Alpha, Bob Beta', '2'], [2, 'Ann Alpha, Cy Cyan', '1'], [2, 'Bob Beta, Cy Cyan', '1']]);
  assert.deepEqual(await table('podium-missers', { event: '333' }), [[1, 'Dee Delta', '25.00']]);
  assert.deepEqual(await table('uncrowned-kings', { event: '333' }), [[1, 'Ann Alpha', '23.00'], [2, 'Bob Beta', '24.00'], [3, 'Dee Delta', '25.00']]);
  assert.deepEqual(await table('worst-result-on-podium', { event: '333' }), [[1, 'Bob Beta', '20.00', '24.00', 'Dual2026', '3'],
    [2, 'Ann Alpha', '20.00', '23.00', 'Dual2026', '2'], [3, 'Cy Cyan', '20.50', '22.50', 'Dual2026', '1']]);
  assert.deepEqual(await table('best-result-off-podium', { event: '333' }), [[1, 'Dee Delta', '22.00', '25.00', 'Dual2026', '4']]);
});

test('a head-to-head final: all of its attempts count as solves, and none of them for an average of many', async () => {
  const hub = dualWorld();
  await hub.need(PARTS, ['222']);
  const t = hub.at(hub.lastDay, ['222']).table('222');
  assert.deepEqual([[...t.solved.subarray(0, t.rows)], [...t.dnf.subarray(0, t.rows)]], [[5, 5, 5, 3], [0, 0, 2, 0]]);
  assert.deepEqual([...t.byAverage.subarray(0, t.rows)], [1, 1, 0, 0]);
  const table = async (id, options) => (await run(hub, findStatistic(id), options)).table;
  assert.deepEqual(await table('most-solves', { event: '222' }), [[1, 'Ann Alpha', '10', '12'], [2, 'Bob Beta', '8', '8']]);
  assert.deepEqual(await table('medal-collection', { event: '222' }), [[1, 'Ann Alpha', '1', '0', '0', '1'], [2, 'Bob Beta', '0', '1', '0', '1']]);
  assert.deepEqual(await table('worst-result-on-podium', { event: '222' }), [[1, 'Bob Beta', '6.10', '', 'Dual2026', '2'], [2, 'Ann Alpha', '5.00', '', 'Dual2026', '1']]);
  // With the attempts of the final Ann would have 6.57 (6.00, DNF, 7.00, 6.50, 6.20).
  assert.deepEqual(await table('average-of-n', { event: '222' }), [[1, 'Ann Alpha', '9.20', '9.00, 9.10, 9.20, 9.30, 9.40'],
    [2, 'Bob Beta', '9.70', '9.50, 9.60, 9.70, 9.80, 9.90']]);
});

test('the rows that can make a list of the smallest numbers', () => {
  const values = [50, 0, 20, 40, 20, 10, 30, 0, 20];
  const pick = (limit) => smallestRows(values.length, (i) => (values[i] > 0 ? values[i] : NaN), limit).sort((a, b) => a - b);
  assert.deepEqual(pick(1), [5]);
  assert.deepEqual(pick(2), [2, 4, 5, 8]);                    // everything that shares the last place
  assert.deepEqual(pick(100), [0, 2, 3, 4, 5, 6, 8]);         // what is left out stays out
  // Many more rows than the list is long: what is kept on the way is cut down again and again.
  const many = Array.from({ length: 5000 }, (_value, i) => ((i * 7919) % 5000) + 1);
  assert.deepEqual(smallestRows(many.length, (i) => many[i], 3).map((i) => many[i]).sort((a, b) => a - b), [1, 2, 3]);
});

test('the options of a statistic: what is asked for where it is offered, else what it begins with', () => {
  const hub = world();
  const medals = findStatistic('medal-collection');
  assert.deepEqual(optionsOf(medals, {}, hub), { day: hub.lastDay, region: 'world', limit: 100, event: 'all' });
  assert.deepEqual(optionsOf(medals, { event: '222', region: 'US', limit: '250', day: '1' }, hub),
    { day: hub.firstDay, region: 'US', limit: 250, event: '222' });
  assert.equal(optionsOf(medals, new Map([['event', '777'], ['limit', '7']]), hub).event, 'all');
  assert.equal(optionsOf(findStatistic('most-competitions'), { event: '222' }, hub).event, undefined);
  // A choice of a year offers the years up to that of the day, and begins with the newest of them.
  const yearly = findStatistic('yearly-rankings');
  const early = String(isoToDay('2010-06-01'));
  assert.equal(optionsOf(yearly, {}, hub).year, yearOf(hub.lastDay));
  assert.equal(optionsOf(yearly, { year: '2010' }, hub).year, 2010);
  assert.equal(optionsOf(yearly, { day: early }, hub).year, 2010);
  assert.equal(optionsOf(yearly, { day: early, year: String(yearOf(hub.lastDay)) }, hub).year, 2010);
  assert.deepEqual(valuesOf(yearly.choices[0], hub, { day: Number(early) }), [[2010, '2010']]);
  // What a statistic begins with is only taken where it is offered: the years of this small world end before 2021.
  const since = optionsOf(findStatistic('competitions-per-year-since-2021'), {}, hub);
  assert.deepEqual([since.from, since.to], [yearOf(hub.lastDay), yearOf(hub.lastDay)]);
});

test('every statistic says what the page needs to know about it', () => {
  const ids = new Set();
  for (const statistic of STATISTICS) {
    assert.match(statistic.id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(!ids.has(statistic.id), `two statistics are called ${statistic.id}`);
    ids.add(statistic.id);
    assert.ok(GROUPS.includes(statistic.group), `${statistic.id}: no group "${statistic.group}"`);
    assert.ok(statistic.title && statistic.about && typeof statistic.run === 'function', statistic.id);
    assert.ok(Array.isArray(statistic.needs) && statistic.needs.every((part) => PARTS.includes(part)), `${statistic.id}: needs`);
    assert.ok(!statistic.also || statistic.also({}).every((part) => PARTS.includes(part)), `${statistic.id}: also`);
    const columns = typeof statistic.columns === 'function' ? statistic.columns({}) : statistic.columns;
    assert.ok(columns.length > 0 && columns.every((column) => column.key && column.label && column.type), `${statistic.id}: columns`);
  }
});

test('where a statistic is found elsewhere: a page of the list of a site, or one outside it', () => {
  assert.deepEqual(sourceLinks({ wca: 'most-competitors', klosko: ['best_first_average', 'yearly_rankings'],
    cubing: ['best-first?type=single&eventId=333', '/results/sum-of-ranks'], elsewhere: 'nothing' }), [
    ['WCA Statistics', 'https://statistics.worldcubeassociation.org/statistics-list/most-competitors'],
    ['Jonatan Kłosko’s WCA statistics', 'https://jonatanklosko.github.io/wca_statistics/best_first_average'],
    ['Jonatan Kłosko’s WCA statistics', 'https://jonatanklosko.github.io/wca_statistics/yearly_rankings'],
    ['cubing.com (for China)', 'https://cubing.com/results/statistics/best-first?type=single&eventId=333'],
    ['cubing.com (for China)', 'https://cubing.com/results/sum-of-ranks']]);
  assert.deepEqual(sourceLinks(), []);
});

test('most competitions, medals, records, solves and podiums of the small world', async () => {
  const hub = world();
  assert.deepEqual((await run(hub, findStatistic('most-competitions'))).table, [[1, 'Ann Alpha', '3'], [1, 'Cy Cyan', '3'], [1, 'Dee Delta', '3'], [4, 'Bob Beta', '2']]);
  assert.deepEqual((await run(hub, findStatistic('most-competitions'), { region: 'US', date: '2010-12-31' })).table, [[1, 'Ann Alpha', '2'], [2, 'Bob Beta', '1']]);
  assert.deepEqual((await run(hub, findStatistic('medal-collection'))).table, [
    [1, 'Ann Alpha', '2', '2', '0', '4'], [2, 'Bob Beta', '1', '1', '0', '2'], [3, 'Cy Cyan', '1', '0', '2', '3'], [4, 'Dee Delta', '0', '0', '1', '1']]);
  assert.deepEqual((await run(hub, findStatistic('medal-collection'), { event: '222' })).table, [[1, 'Ann Alpha', '1', '0', '0', '1']]);   // a DNF wins no medal
  assert.deepEqual((await run(hub, findStatistic('records-by-person'))).table, [
    [1, 'Ann Alpha', '2', '1', '0'], [2, 'Bob Beta', '2', '0', '1'], [3, 'Cy Cyan', '0', '2', '2']]);
  assert.deepEqual((await run(hub, findStatistic('most-solves'), { region: 'CA' })).table, [[1, 'Dee Delta', '4', '13']]);        // 4 solved and 9 DNFs; the two DNS are no attempts
  assert.deepEqual((await run(hub, findStatistic('best-podiums'))).table, [
    [1, 'Gamma2011', '30.70', 'Bob Beta 9.80, Ann Alpha 9.90, Cy Cyan 11.00'],
    [2, 'Alpha2010', '32.80', 'Ann Alpha 10.00, Bob Beta 10.90, Cy Cyan 11.90']]);   // Beta's third place has no average
  assert.deepEqual((await run(hub, findStatistic('best-podiums'), { region: 'europe' })).table, []);
});

test('the front page lists every tool and every statistic', async () => {
  // The pages are what scripts/front_index.mjs writes from the lists: a statistic that was added or renamed is not on them until then.
  for (const [name, names] of WRITTEN) {
    const written = await readFile(new URL(`../${name}`, import.meta.url), 'utf8');
    assert.ok(withIndex(written, names) === written, `${name} is out of date: run "node scripts/front_index.mjs"`);
  }
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  // The page about the site names every tool and every subject.
  const about = await readFile(new URL('../about.html', import.meta.url), 'utf8');
  for (const tool of PAGES) assert.ok(about.includes(`<dt><a href="${tool.page}">${tool.title}</a></dt>`), `about.html: ${tool.page}`);
  for (const group of GROUPS) assert.ok(about.includes(`href="stats.html#${groupId(group)}"`), `about.html: ${group}`);
  for (const statistic of STATISTICS) assert.ok(page.includes(`href="stats.html?id=${statistic.id}"`), statistic.id);
  for (const tool of PAGES) assert.ok(page.includes(`<a href="${tool.page}">${tool.title}</a>`), tool.page);
  for (const group of GROUPS) assert.ok(page.includes(`href="stats.html#${groupId(group)}"`), group);
  assert.deepEqual(counts(), { tools: PAGES.length, statistics: STATISTICS.length, groups: GROUPS.length });
  assert.equal(new Set(GROUPS.map(groupId)).size, GROUPS.length);
  // Every tool is a page of its own, and where it names a subject it is one of the subjects.
  for (const tool of PAGES) {
    await readFile(new URL(`../${tool.page}`, import.meta.url), 'utf8');
    assert.ok(tool.title && tool.about && (!tool.group || GROUPS.includes(tool.group)), tool.page);
  }
});
