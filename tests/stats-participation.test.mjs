// The statistics about taking part (js/stats/participation.js) and what the file says of one person, on a
// small world worked out by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import family, { metBy, standingIn } from '../js/stats/participation.js';
import { isoToDay } from '../js/core/dates.js';
import { fixture, run } from './stats-fixture.mjs';

const find = (id) => family.find((statistic) => statistic.id === id);
const table = async (hub, id, options) => (await run(hub, find(id), options)).table;

const [ANN, BOB, CY, DEE, EVE] = ['2009ANNA01', '2009BOBB01', '2009CYCY01', '2010DEED01', '2010EVEE01'];

// Eight competitions, all on the equator so that a degree between two of them is 111.19 km. Delta ends on a
// Monday, the first of February; Euro was held in several countries at once; the WCA has no place for Eta.
//   Alpha  USA      9-10 Jan 2010 (Sat, Sun)    100° W    Ann, Bob, Cy
//   Beta   USA      13 Jan 2010 (Wed)            90° W    Ann, Bob, Dee (for Canada)
//   Gamma  Germany  16-17 Jan 2010 (Sat, Sun)    10° E    Ann, Cy, Eve
//   Delta  USA      31 Jan - 1 Feb 2010         100° W    Ann, Bob
//   Euro   several  6 Feb 2010 (Sat)             20° E    Ann, Cy, Eve
//   Zeta   Canada   13 Feb 2010 (Sat)            80° W    Ann, Dee (for Canada)
//   Eta    USA      9 Jan 2011                   nowhere  Bob
//   Theta  USA      5 Mar 2011                   90° W    Ann, Bob, Dee (for the USA now)
function world() {
  const visit = (comp, id, country, best = 1000) => [comp, '333', 'f', 'a', 1, id, country, best, best, [best, best, best, best, best]];
  return fixture({
    competitions: [
      ['Alpha2010', 'USA', '2010-01-09', '2010-01-10', { latitude: 0, longitude: -100 }],
      ['Beta2010', 'USA', '2010-01-13', '2010-01-13', { latitude: 0, longitude: -90 }],
      ['Gamma2010', 'Germany', '2010-01-16', '2010-01-17', { latitude: 0, longitude: 10 }],
      ['Delta2010', 'USA', '2010-01-31', '2010-02-01', { latitude: 0, longitude: -100 }],
      ['Euro2010', 'XE', '2010-02-06', '2010-02-06', { latitude: 0, longitude: 20 }],
      ['Zeta2010', 'Canada', '2010-02-13', '2010-02-13', { latitude: 0, longitude: -80 }],
      ['Eta2011', 'USA', '2011-01-09', '2011-01-09'],
      ['Theta2011', 'USA', '2011-03-05', '2011-03-05', { latitude: 0, longitude: -90 }],
    ],
    people: [[ANN, 'Ann Alpha'], [BOB, 'Bob Beta'], [CY, 'Cy Cyan Castro'], [DEE, 'Dee Delta'], [EVE, 'Eve']],
    results: [
      visit('Alpha2010', ANN, 'USA'), visit('Alpha2010', BOB, 'USA'), visit('Alpha2010', CY, 'Germany'),
      visit('Beta2010', ANN, 'USA'), visit('Beta2010', BOB, 'USA'), visit('Beta2010', DEE, 'Canada'),
      visit('Gamma2010', ANN, 'USA'), visit('Gamma2010', CY, 'Germany'), visit('Gamma2010', EVE, 'Germany'),
      visit('Delta2010', ANN, 'USA'), visit('Delta2010', BOB, 'USA'),
      visit('Euro2010', ANN, 'USA'), visit('Euro2010', CY, 'Germany'), visit('Euro2010', EVE, 'Germany', -1),      // a DNF is taking part too
      visit('Zeta2010', ANN, 'USA'), visit('Zeta2010', DEE, 'Canada'),
      visit('Eta2011', BOB, 'USA'),
      visit('Theta2011', ANN, 'USA'), visit('Theta2011', BOB, 'USA'), visit('Theta2011', DEE, 'USA'),
    ],
  });
}

test('most competitions, countries, continents and competitions abroad', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-competitions'), [[1, 'Ann Alpha', '7'], [2, 'Bob Beta', '5'], [3, 'Cy Cyan Castro', '3'], [3, 'Dee Delta', '3'], [5, 'Eve', '2']]);
  // Of one year: the competitions whose last day is in it. Delta2010 ends in February and is still one of 2010.
  assert.deepEqual(await table(hub, 'most-competitions', { year: '2010' }), [[1, 'Ann Alpha', '6'], [2, 'Bob Beta', '3'], [2, 'Cy Cyan Castro', '3'], [4, 'Dee Delta', '2'], [4, 'Eve', '2']]);
  assert.deepEqual(await table(hub, 'most-competitions', { year: '2011' }), [[1, 'Bob Beta', '2'], [2, 'Ann Alpha', '1'], [2, 'Dee Delta', '1']]);
  // The region is where somebody is from on the chosen day: Dee stands for the USA now, with all her competitions.
  assert.deepEqual(await table(hub, 'most-competitions', { year: '2010', region: 'CA' }), []);
  assert.deepEqual(await table(hub, 'most-competitions', { year: '2010', region: 'US' }), [[1, 'Ann Alpha', '6'], [2, 'Bob Beta', '3'], [3, 'Dee Delta', '2']]);
  assert.deepEqual(await table(hub, 'most-competitions', { year: '2010', region: 'CA', date: '2010-12-31' }), [[1, 'Dee Delta', '2']]);
  assert.deepEqual(await table(hub, 'most-competitions', { year: '2010', date: '2010-01-17' }), [[1, 'Ann Alpha', '3'], [2, 'Bob Beta', '2'], [2, 'Cy Cyan Castro', '2'], [4, 'Dee Delta', '1'], [4, 'Eve', '1']]);
  assert.deepEqual(await table(hub, 'most-competitions', { year: '2011', date: '2010-12-31' }), await table(hub, 'most-competitions', { date: '2010-12-31' }));       // a year not reached yet: all years
  // Euro adds no country and no continent; the USA and Canada are one continent.
  assert.deepEqual(await table(hub, 'most-countries'), [[1, 'Ann Alpha', '3'], [2, 'Cy Cyan Castro', '2'], [2, 'Dee Delta', '2'], [4, 'Bob Beta', '1'], [4, 'Eve', '1']]);
  assert.deepEqual(await table(hub, 'most-countries', { region: 'DE', date: '2010-01-31' }), [[1, 'Cy Cyan Castro', '2'], [2, 'Eve', '1']]);
  assert.deepEqual(await table(hub, 'most-continents'), [[1, 'Ann Alpha', '2'], [1, 'Cy Cyan Castro', '2'], [3, 'Bob Beta', '1'], [3, 'Dee Delta', '1'], [3, 'Eve', '1']]);
  assert.deepEqual(await table(hub, 'most-continents', { region: 'north-america', date: '2010-01-13' }), [[1, 'Ann Alpha', '1'], [1, 'Bob Beta', '1'], [1, 'Dee Delta', '1']]);
  // Dee stood for Canada at Beta and for the USA at Theta: only Beta was abroad. Euro is nobody's abroad.
  assert.deepEqual(await table(hub, 'most-competitions-abroad'), [[1, 'Ann Alpha', '2'], [2, 'Cy Cyan Castro', '1'], [2, 'Dee Delta', '1']]);
  assert.deepEqual(await table(hub, 'most-competitions-abroad', { region: 'US' }), [[1, 'Ann Alpha', '2'], [2, 'Dee Delta', '1']]);
  assert.deepEqual(await table(hub, 'most-competitions-abroad', { date: '2010-01-31' }), [[1, 'Ann Alpha', '1'], [1, 'Cy Cyan Castro', '1'], [1, 'Dee Delta', '1']]);
});

test('competitions per year: from the last day of the first competition, for those who began a year ago', async () => {
  const hub = world();
  // The newest day is 5 March 2011: 419 days after Alpha, 416 after Beta and 412 after Gamma.
  assert.deepEqual(await table(hub, 'competitions-per-year'), [[1, 'Ann Alpha', '6.10', '7', '1.15'], [2, 'Bob Beta', '4.36', '5', '1.15'],
    [3, 'Dee Delta', '2.63', '3', '1.14'], [4, 'Cy Cyan Castro', '2.62', '3', '1.15'], [5, 'Eve', '1.77', '2', '1.13']]);
  // 12 January 2011 is 367 days after Alpha and 364 after Beta, Dee's first.
  assert.deepEqual(await table(hub, 'competitions-per-year', { date: '2011-01-12' }),
    [[1, 'Ann Alpha', '5.97', '6', '1.00'], [2, 'Bob Beta', '3.98', '4', '1.00'], [3, 'Cy Cyan Castro', '2.99', '3', '1.00']]);
  assert.deepEqual(await table(hub, 'competitions-per-year', { date: '2011-01-12', region: 'US' }),
    [[1, 'Ann Alpha', '5.97', '6', '1.00'], [2, 'Bob Beta', '3.98', '4', '1.00']]);
  assert.deepEqual(await table(hub, 'competitions-per-year', { date: '2010-12-31' }), []);
});

test('most competitions in a month and in a week: by the last day of a competition', async () => {
  const hub = world();
  // Delta ended on 1 February: it is one of February and of the week of Euro.
  assert.deepEqual((await table(hub, 'most-competitions-in-a-month')).slice(0, 6), [
    [1, 'Ann Alpha', '3', 'Jan 2010', 'Alpha2010, Beta2010, Gamma2010'],
    [1, 'Ann Alpha', '3', 'Feb 2010', 'Delta2010, Euro2010, Zeta2010'],
    [3, 'Bob Beta', '2', 'Jan 2010', 'Alpha2010, Beta2010'],
    [3, 'Cy Cyan Castro', '2', 'Jan 2010', 'Alpha2010, Gamma2010'],
    [5, 'Dee Delta', '1', 'Jan 2010', 'Beta2010'],
    [5, 'Eve', '1', 'Jan 2010', 'Gamma2010']]);
  assert.equal((await table(hub, 'most-competitions-in-a-month')).length, 14);
  assert.deepEqual(await table(hub, 'most-competitions-in-a-month', { region: 'US', date: '2010-01-31' }),
    [[1, 'Ann Alpha', '3', 'Jan 2010', 'Alpha2010, Beta2010, Gamma2010'], [2, 'Bob Beta', '2', 'Jan 2010', 'Alpha2010, Beta2010']]);
  assert.deepEqual((await table(hub, 'most-competitions-in-a-week')).slice(0, 4), [
    [1, 'Ann Alpha', '2', 'Jan 11, 2010 – Jan 17, 2010', 'Beta2010, Gamma2010'],
    [1, 'Ann Alpha', '2', 'Feb 1, 2010 – Feb 7, 2010', 'Delta2010, Euro2010'],
    [3, 'Ann Alpha', '1', 'Jan 4, 2010 – Jan 10, 2010', 'Alpha2010'],
    [3, 'Bob Beta', '1', 'Jan 4, 2010 – Jan 10, 2010', 'Alpha2010']]);
  assert.deepEqual(await table(hub, 'most-competitions-in-a-week', { region: 'europe', date: '2010-02-06' }), [
    [1, 'Cy Cyan Castro', '1', 'Jan 4, 2010 – Jan 10, 2010', 'Alpha2010'],
    [1, 'Cy Cyan Castro', '1', 'Jan 11, 2010 – Jan 17, 2010', 'Gamma2010'],
    [1, 'Eve', '1', 'Jan 11, 2010 – Jan 17, 2010', 'Gamma2010'],
    [1, 'Cy Cyan Castro', '1', 'Feb 1, 2010 – Feb 7, 2010', 'Euro2010'],
    [1, 'Eve', '1', 'Feb 1, 2010 – Feb 7, 2010', 'Euro2010']]);
});

test('most distinct dates: every day of a competition, and a day of the year once', async () => {
  const hub = world();
  const none = ['0', '0', '0', '0', '0', '0', '0', '0', '0'];
  // Bob's 9 January is that of Alpha and of Eta, a year later.
  assert.deepEqual(await table(hub, 'most-distinct-dates'), [
    [1, 'Ann Alpha', '10', '6', '3', '1', ...none], [2, 'Bob Beta', '6', '4', '1', '1', ...none], [3, 'Cy Cyan Castro', '5', '4', '1', '0', ...none],
    [4, 'Dee Delta', '3', '1', '1', '1', ...none], [4, 'Eve', '3', '2', '1', '0', ...none]]);
  assert.deepEqual(await table(hub, 'most-distinct-dates', { region: 'US', date: '2010-01-31' }),
    [[1, 'Ann Alpha', '5', '5', '0', '0', ...none], [2, 'Bob Beta', '3', '3', '0', '0', ...none]]);
});

test('the longest streak in the own country: until a competition there is missed', async () => {
  const hub = world();
  // Ann missed Eta; Dee, of the USA by now, was at Beta and at Theta, with competitions missed in between.
  assert.deepEqual(await table(hub, 'longest-streak-in-own-country'), [[1, 'Bob Beta', '5', 'Alpha2010', ''], [2, 'Ann Alpha', '3', 'Alpha2010', 'Eta2011'],
    [3, 'Cy Cyan Castro', '1', 'Gamma2010', ''], [3, 'Dee Delta', '1', 'Theta2011', ''], [3, 'Eve', '1', 'Gamma2010', '']]);
  // At the end of 2010 Dee was of Canada, and Beta not a competition of her country.
  assert.deepEqual(await table(hub, 'longest-streak-in-own-country', { date: '2010-12-31' }), [[1, 'Ann Alpha', '3', 'Alpha2010', ''], [1, 'Bob Beta', '3', 'Alpha2010', ''],
    [3, 'Cy Cyan Castro', '1', 'Gamma2010', ''], [3, 'Dee Delta', '1', 'Zeta2010', ''], [3, 'Eve', '1', 'Gamma2010', '']]);
  assert.deepEqual(await table(hub, 'longest-streak-in-own-country', { date: '2010-12-31', region: 'CA' }), [[1, 'Dee Delta', '1', 'Zeta2010', '']]);
  assert.deepEqual(await table(hub, 'longest-streak-in-own-country', { date: '2011-01-09', region: 'US' }),
    [[1, 'Bob Beta', '4', 'Alpha2010', ''], [2, 'Ann Alpha', '3', 'Alpha2010', 'Eta2011']]);
});

test('the shortest time to a number of competitions: both days counted', async () => {
  const hub = world();
  // Ann's fifth was Euro, 27 days after Alpha's last day; Bob's Theta, 419 days after it.
  assert.deepEqual(await table(hub, 'competitions-milestones', { milestone: '5' }),
    [[1, 'Ann Alpha', '28', 'Euro2010', 'Feb 6, 2010'], [2, 'Bob Beta', '420', 'Theta2011', 'Mar 5, 2011']]);
  assert.deepEqual(await table(hub, 'competitions-milestones', { milestone: '5', date: '2011-03-04' }), [[1, 'Ann Alpha', '28', 'Euro2010', 'Feb 6, 2010']]);
  assert.deepEqual(await table(hub, 'competitions-milestones', { milestone: '5', region: 'DE' }), []);
  assert.deepEqual(await table(hub, 'competitions-milestones'), []);       // nobody has a hundred
  assert.equal((await run(hub, find('competitions-milestones'))).o.milestone, 100);
});

test('most people met: everybody once', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-people-met'), [[1, 'Ann Alpha', '4', '7'], [2, 'Bob Beta', '3', '5'], [2, 'Cy Cyan Castro', '3', '3'],
    [4, 'Dee Delta', '2', '3'], [4, 'Eve', '2', '2']]);
  assert.deepEqual(await table(hub, 'most-people-met', { region: 'europe', date: '2010-01-31' }), [[1, 'Cy Cyan Castro', '3', '2'], [2, 'Eve', '2', '1']]);
  assert.deepEqual(await table(hub, 'most-people-met', { date: '2010-01-10' }), [[1, 'Ann Alpha', '2', '1'], [1, 'Bob Beta', '2', '1'], [1, 'Cy Cyan Castro', '2', '1']]);
});

test('the longest path: from place to place, without Euro and without the competition that has no place', async () => {
  const hub = world();
  // Ann: 10 + 100 + 110 + 20 + 10 degrees; Cy: 110; Bob: 10 + 10 + 10, Eta left out; Dee: 10 + 10. Eve was at one place.
  assert.deepEqual(await table(hub, 'longest-competitions-path'),
    [[1, 'Ann Alpha', '27,799 km'], [2, 'Cy Cyan Castro', '12,231 km'], [3, 'Bob Beta', '3,336 km'], [4, 'Dee Delta', '2,224 km']]);
  assert.deepEqual(await table(hub, 'longest-competitions-path', { date: '2010-01-31' }),
    [[1, 'Ann Alpha', '12,231 km'], [1, 'Cy Cyan Castro', '12,231 km'], [3, 'Bob Beta', '1,112 km']]);
  assert.deepEqual(await table(hub, 'longest-competitions-path', { region: 'DE' }), [[1, 'Cy Cyan Castro', '12,231 km']]);
});

test('the parts of the names, and where the people are from on the day', async () => {
  const hub = world();
  assert.deepEqual(await table(hub, 'most-name-parts'), [[undefined, '1', '1', 'Germany (100.00%)'], [undefined, '2', '3', 'United States (100.00%)'],
    [undefined, '3', '1', 'Germany (100.00%)']]);
  assert.deepEqual(await table(hub, 'most-name-parts', { date: '2010-12-31' }), [[undefined, '1', '1', 'Germany (100.00%)'],
    [undefined, '2', '3', 'United States (66.67%), Canada (33.33%)'], [undefined, '3', '1', 'Germany (100.00%)']]);
  assert.deepEqual(await table(hub, 'most-name-parts', { date: '2010-01-13', region: 'US' }), [[undefined, '2', '2', 'United States (100.00%)']]);
});

// For what the file says of one person: the view of a day (the newest without a date), the five people as their
// numbers, and spans of days, both counted: a year, some days of 2010, and all days.
async function view(hub, date = null) {
  await hub.need(['names', 'visits']);
  return hub.at(date ? isoToDay(date) : hub.lastDay);
}
const five = (hub) => [ANN, BOB, CY, DEE, EVE].map((id) => hub.person(id));
const year = (number) => [isoToDay(`${number}-01-01`), isoToDay(`${number}-12-31`)];
const days = (first, last) => [isoToDay(`2010-${first}`), isoToDay(`2010-${last}`)];
const EVER = [-Infinity, Infinity];

test('the people somebody met in a span of days: how many, for how many countries, who was new and who was met again', async () => {
  const hub = world();
  const d = await view(hub);
  const [ann, bob, , dee, eve] = five(hub);
  const numbers = ({ most, ...rest }) => rest;
  const listed = (most) => most.map((row) => [row.rank, d.personName(row.person), row.count, row.fresh]);
  // Ann's six of 2010: Bob was at Alpha, Beta and Delta, Cy at Alpha, Gamma and Euro, Dee at Beta and Zeta, both
  // times for Canada, and Eve at Gamma and Euro. Ann had no competition before them: all four are new.
  const whole = metBy(d, ann, ...year(2010));
  assert.deepEqual(numbers(whole), { competitions: 6, people: 4, countries: 3, fresh: 4, again: 4 });
  assert.deepEqual(listed(whole.most), [[1, 'Bob Beta', 3, true], [1, 'Cy Cyan Castro', 3, true], [3, 'Dee Delta', 2, true], [3, 'Eve', 2, true]]);
  assert.equal(whole.most.tied, 0);
  // Theta is her only one of 2011: Bob and Dee, who stands for the USA by then. She knew both.
  const second = metBy(d, ann, ...year(2011));
  assert.deepEqual(numbers(second), { competitions: 1, people: 2, countries: 1, fresh: 0, again: 0 });
  assert.deepEqual(listed(second.most), [[1, 'Bob Beta', 1, false], [1, 'Dee Delta', 1, false]]);
  // Eve's February is Euro, where her result was a DNF: Ann and Cy, both known from Gamma.
  assert.deepEqual(numbers(metBy(d, eve, ...days('02-01', '02-28'))), { competitions: 1, people: 2, countries: 2, fresh: 0, again: 0 });
  // A span without a competition of hers has nobody.
  const none = metBy(d, eve, ...year(2011));
  assert.deepEqual(numbers(none), { competitions: 0, people: 0, countries: 0, fresh: 0, again: 0 });
  assert.deepEqual([[...none.most], none.most.tied], [[], 0]);
  // A competition is of the day it ends on, and Delta ends on 1 February: Ann met Bob twice in January, and in
  // February all four once, each of them known by then.
  assert.deepEqual(numbers(metBy(d, ann, ...days('01-01', '01-31'))), { competitions: 3, people: 4, countries: 3, fresh: 4, again: 2 });
  assert.deepEqual(numbers(metBy(d, ann, ...days('02-01', '02-28'))), { competitions: 3, people: 4, countries: 3, fresh: 0, again: 0 });
  // Both days of a span count: Alpha ends on 10 January and Beta is on the 13th.
  assert.deepEqual(numbers(metBy(d, ann, ...days('01-10', '01-13'))), { competitions: 2, people: 3, countries: 3, fresh: 3, again: 1 });
  assert.deepEqual(numbers(metBy(d, ann, ...days('01-11', '01-12'))), { competitions: 0, people: 0, countries: 0, fresh: 0, again: 0 });
  // New is who was at none of the competitions before the span: from Beta on, Bob and Cy are known from Alpha.
  const later = metBy(d, ann, ...days('01-13', '02-28'));
  assert.deepEqual(numbers(later), { competitions: 5, people: 4, countries: 3, fresh: 2, again: 4 });
  assert.deepEqual(listed(later.most), [[1, 'Bob Beta', 2, false], [1, 'Cy Cyan Castro', 2, false], [1, 'Dee Delta', 2, true], [1, 'Eve', 2, true]]);
  // Asked for one row: the two who share the first place both stay. Four who share it are over twice the list.
  const one = metBy(d, ann, ...year(2010), 1).most;
  assert.deepEqual([listed(one), one.tied], [[[1, 'Bob Beta', 3, true], [1, 'Cy Cyan Castro', 3, true]], 0]);
  const cut = metBy(d, ann, ...days('01-13', '02-28'), 1).most;
  assert.deepEqual([listed(cut), cut.tied], [[[1, 'Bob Beta', 2, false]], 3]);
  // The countries are those the others stood for there: Bob met Dee for Canada at Beta and for the USA at Theta.
  // Eta, where he was alone, is a competition of his and adds nobody.
  const all = metBy(d, bob, ...EVER);
  assert.deepEqual(numbers(all), { competitions: 5, people: 3, countries: 3, fresh: 3, again: 2 });
  assert.deepEqual(listed(all.most), [[1, 'Ann Alpha', 4, true], [2, 'Dee Delta', 2, true], [3, 'Cy Cyan Castro', 1, true]]);
  assert.deepEqual(numbers(metBy(d, bob, ...year(2011))), { competitions: 2, people: 2, countries: 1, fresh: 0, again: 0 });
  // The own country is not one of them: Dee, for Canada in 2010, met Ann at Beta and Zeta and Bob at Beta.
  assert.deepEqual(numbers(metBy(d, dee, ...year(2010))), { competitions: 2, people: 2, countries: 1, fresh: 2, again: 1 });
  // Over all days these are the numbers of the list of the people met.
  assert.deepEqual(five(hub).map((who) => metBy(d, who, ...EVER).people), [4, 3, 3, 2, 2]);
  for (const row of (await run(hub, find('most-people-met'))).rows) {
    const found = metBy(d, row.person, ...EVER);
    assert.deepEqual([found.people, found.competitions], [row.count, row.comps]);
  }
  // On 10 January 2010 only Alpha was over.
  const early = await view(hub, '2010-01-10');
  assert.deepEqual(five(hub).map((who) => metBy(early, who, ...EVER).people), [2, 2, 2, 0, 0]);
  assert.deepEqual(numbers(metBy(early, ann, ...year(2010))), { competitions: 1, people: 2, countries: 2, fresh: 2, again: 0 });
  // Who was where is all it reads.
  const bare = world();
  await bare.need(['visits']);
  assert.equal(metBy(bare.at(bare.lastDay), bare.person(ANN), ...EVER).people, 4);
});

test('where somebody stands by their competitions of a span of days: who had more and who as many', async () => {
  const hub = world();
  const d = await view(hub);
  const [ann, bob, cy, dee, eve] = five(hub);
  // 2010: Ann 6, Bob and Cy 3, Dee and Eve 2.
  assert.deepEqual(standingIn(d, ann, ...year(2010)), { competitions: 6, more: 0, same: 0, people: 5 });
  assert.deepEqual(standingIn(d, bob, ...year(2010)), { competitions: 3, more: 1, same: 1, people: 5 });
  assert.deepEqual(standingIn(d, dee, ...year(2010)), { competitions: 2, more: 3, same: 1, people: 5 });
  // 2011: Bob 2, Ann and Dee 1. Eve had none: everybody who had one had more.
  assert.deepEqual(standingIn(d, bob, ...year(2011)), { competitions: 2, more: 0, same: 0, people: 3 });
  assert.deepEqual(standingIn(d, eve, ...year(2011)), { competitions: 0, more: 3, same: 0, people: 3 });
  // All days: Ann 7, Bob 5, Cy and Dee 3, Eve 2.
  assert.deepEqual(standingIn(d, cy, ...EVER), { competitions: 3, more: 2, same: 1, people: 5 });
  // Both days of a span count: Alpha ends on 10 January and Beta is on the 13th.
  assert.deepEqual(standingIn(d, ann, ...days('01-10', '01-13')), { competitions: 2, more: 0, same: 1, people: 4 });
  assert.deepEqual(standingIn(d, ann, ...days('01-10', '01-12')), { competitions: 1, more: 0, same: 2, people: 3 });
  assert.deepEqual(standingIn(d, ann, ...days('01-11', '01-12')), { competitions: 0, more: 0, same: 0, people: 0 });
  // A place in the list of a year is one more than the people who had more.
  for (const row of (await run(hub, find('most-competitions'), { year: '2010' })).rows) {
    const found = standingIn(d, row.person, ...year(2010));
    assert.deepEqual([found.competitions, found.more + 1], [row.count, row.rank]);
  }
  // By 17 January 2010 there were Alpha, Beta and Gamma: Ann 3, Bob and Cy 2, Dee and Eve 1. Before Alpha, nobody.
  assert.deepEqual(standingIn(await view(hub, '2010-01-17'), bob, ...year(2010)), { competitions: 2, more: 1, same: 1, people: 5 });
  assert.deepEqual(standingIn(await view(hub, '2009-12-31'), bob, ...year(2010)), { competitions: 0, more: 0, same: 0, people: 0 });
});
