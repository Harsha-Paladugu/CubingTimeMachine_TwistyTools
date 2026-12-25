// Tests of js/core/recap.js: the arithmetic of the yearly recap and of the tables of a profile by event and by year.
//   node --test tests/recap.test.mjs
// A year begins and ends on the same days wherever the tests run: try TZ=UTC, TZ=Pacific/Kiritimati and
// TZ=America/Los_Angeles.

import test from 'node:test';
import assert from 'node:assert/strict';
import { isoToDay, dayToISO } from '../js/core/dates.js';
import { roundsOf, careerOf } from '../js/core/history.js';
import { recordsBeaten } from '../js/core/statlib.js';
import {
  THIN, HIGHLIGHTS, readRecap, recapUrl, spanOf, yearsOf, latestYear, tallyOf, yearRows, pbsIn, progressOf, recordsIn, fateOf,
  highlightsOf, competitionsIn, rhythmOf, placesIn, timeIn, eventLine, setAt, ownRank, shareText, improved, improvedText,
} from '../js/core/recap.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** What scripts/person_history.py does with one number. */
function pack(number) {
  let text = '';
  let left = number;
  while (left >= 32) {
    text += ALPHABET[32 + (left % 32)];
    left = Math.floor(left / 32);
  }
  return text + ALPHABET[left];
}

const TABLES = {
  events: ['333', '222', '333fm', '333bf'],
  rounds: [['1', 'First round', 0], ['f', 'Final', 1], ['1', 'First round', 1], ['f', 'Final', 0], ['2', 'Second round', 0]],
  markers: ['', 'NR', 'ER', 'WR'],
};
const EVENTS = [
  { id: '333', name: '3x3x3 Cube', format: 'time' }, { id: '222', name: '2x2x2 Cube', format: 'time' },
  { id: '333fm', name: '3x3x3 Fewest Moves', format: 'number' }, { id: '333bf', name: '3x3x3 Blindfolded', format: 'time' },
];
const COUNTRIES = {
  Korea: ['Republic of Korea', 'KR', 'asia'], Portugal: ['Portugal', 'PT', 'europe'], Spain: ['Spain', 'ES', 'europe'],
  USA: ['United States', 'US', 'north-america'],
};
const real = (id) => Object.hasOwn(COUNTRIES, id);
const day = isoToDay;
const EVER = [-Infinity, Infinity];
const year = (number) => [day(`${number}-01-01`), day(`${number}-12-31`)];

/** One round as the file has it: the event, the round and the records by their ids, the results as they are. */
const round = (event, type, place, best, average, marks) => [
  TABLES.events.indexOf(event) * 32 + TABLES.rounds.findIndex((entry) => entry[0] === type) * 2 + (marks ? 1 : 0),
  place, best + 2, average + 2, ...(marks || []).map((marker) => TABLES.markers.indexOf(marker)),
];

/**
 * One of two dual rounds: the round type is named by its position in TABLES.rounds, as round() finds only the first
 * type with an id. Where the two end with the final and the better result is from the first round, the first round is
 * type 2, a round that medals are won in, and the final is type 3, one that they are not (scripts/person_history.py).
 */
const dual = (event, type, place, best, average) => [TABLES.events.indexOf(event) * 32 + type * 2, place, best + 2, average + 2];

/** A competition as prepareIndex (js/core/psych.js) lists it; "XE" stands for several countries of Europe at once. */
const held = (id, start, end, city, country) => ({
  id, name: id, city, country, countryName: real(country) ? COUNTRIES[country][0] : 'Multiple Countries (Europe)',
  start: day(start), end: day(end), people: 20, events: [],
});

/**
 * A career out of [competition, rounds] pairs, made by the functions that read the files: the list of
 * competitions has them by their first day, and the text of the rounds names each by its position there.
 * A round is [what round() gives, its five attempts] and, for a head-to-head final, [solved, DNF] of all its
 * attempts: with `solves` every round gets what withSolves (js/core/history.js) sets.
 */
function career(entries, solves = true) {
  const sorted = entries.slice().sort(([x], [y]) => x.start - y.start || x.end - y.end);
  const numbers = [];
  sorted.forEach(([, rounds], position) => numbers.push(position === 0 ? 0 : 1, rounds.length, ...rounds.flatMap((entry) => entry[0])));
  const visits = careerOf(roundsOf(numbers.map(pack).join(''), TABLES), sorted.map(([competition]) => competition));
  if (!solves) return visits;
  for (const visit of visits) {
    visit.rounds.forEach((item, at) => {
      const [, attempts, all] = sorted[visit.position][1][at];
      item.attempts = attempts;
      item.solved = all ? all[0] : attempts.filter((value) => value > 0).length;
      item.dnf = all ? all[1] : attempts.filter((value) => value === -1).length;
      item.apart = Boolean(all);
    });
  }
  return visits;
}

// Eight competitions in three years. The fourth was held in several countries at once, the fifth spells its city
// with a space in front, the sixth ends in a head-to-head final, and the seventh begins in 2024 and ends in 2025.
const ANA = [
  [held('LisbonOpen2023', '2023-03-04', '2023-03-05', 'Lisbon', 'Portugal'), [
    [round('333', '1', 9, 1500, 1700), [1500, 1700, 1700, 1700, 1800]],                 // the first results
    [round('333', 'f', 5, 1400, -1), [1400, -1, 1600, -1, 1700]],                       // the first final
  ]],
  [held('PortoOpen2023', '2023-06-10', '2023-06-11', 'Porto', 'Portugal'), [
    [round('333', 'f', 2, 1400, 1600), [1400, 1600, 1600, 1600, 1700]],                 // the first podium; the single is a tie
  ]],
  [held('MadridOpen2024', '2024-01-20', '2024-01-21', 'Madrid', 'Spain'), [
    [round('333', '1', 3, 1300, 1500, ['NR', '']), [1300, 1500, 1500, 1500, 1600]],
    [round('333', 'f', 1, 1250, 1450, ['NR', 'ER']), [1250, 1450, 1450, 1450, -1]],      // the first win
    [round('222', 'f', 4, 400, 500), [400, 500, 500, 500, 600]],
  ]],
  [held('FMCEurope2024', '2024-02-10', '2024-02-10', 'Multiple cities', 'XE'), [
    [round('333fm', 'f', 7, 30, 3233), [30, 32, 35, 0, 0]],
  ]],
  [held('LisbonWinter2024', '2024-02-24', '2024-02-25', ' Lisbon', 'Portugal'), [
    [round('333', '1', 2, 1250, 1460), [1250, 1400, 1480, 1500, 1600]],                 // a tie again, and no final
    [round('222', '1', 1, 395, 490), [395, 490, 490, 490, 500]],
    [round('222', 'f', 3, 390, 480), [390, 480, 480, 480, -1]],
  ]],
  [held('SevillaOpen2024', '2024-09-14', '2024-09-15', 'Sevilla', 'Spain'), [
    [round('333', 'f', 1, 990, 1100, ['WR', '']), [1010, -1, 1100, 1200, 1100], [7, 2]],  // nine attempts: five are listed
    [round('333bf', 'f', 2, -1, 0), [-1, -1, -2, 0, 0]],                                 // second without a result
  ]],
  [held('MadridNewYear2025', '2024-12-30', '2025-01-01', 'Madrid', 'Spain'), [
    [round('333', 'f', 1, 1000, 1090), [1000, 1080, 1090, 1100, 1200]],
  ]],
  [held('BostonOpen2025', '2025-07-05', '2025-07-06', 'Boston', 'USA'), [
    [round('333', '1', 1, 980, 1200), [980, 1200, 1200, 1200, 1300]],
    [round('222', 'f', 1, 380, 470), [380, 470, 470, 470, 480]],
    [round('333bf', 'f', 1, 5000, 0), [5000, -1, -1, 0, 0]],
  ]],
];
// The bests of that career as a profile has them: one entry for every day with a better result.
const BESTS = {
  333: [
    [day('2023-03-05'), 1400, day('2024-01-21'), 1250, day('2024-09-15'), 990, day('2025-07-06'), 980],
    [day('2023-03-05'), 1700, day('2023-06-11'), 1600, day('2024-01-21'), 1450, day('2024-09-15'), 1100, day('2025-01-01'), 1090],
  ],
  222: [[day('2024-01-21'), 400, day('2024-02-25'), 390, day('2025-07-06'), 380], [day('2024-01-21'), 500, day('2024-02-25'), 480, day('2025-07-06'), 470]],
  '333fm': [[day('2024-02-10'), 30], [day('2024-02-10'), 3233]],
  '333bf': [[day('2025-07-06'), 5000], []],
};

const ZERO = { WR: 0, CR: 0, NR: 0 };
const idOf = (visit) => visit.competition.id;
/** A highlight with its competition by id, its round by event and name and its day as a date. */
const plain = (item) => ({
  ...item,
  ...(item.visit ? { visit: idOf(item.visit) } : {}),
  ...(item.round ? { round: `${item.round.event} ${item.round.name}` } : {}),
  ...(item.day === undefined ? {} : { day: dayToISO(item.day) }),
});

test('the address of a recap is read like that of a profile', () => {
  assert.deepEqual(readRecap('?id=%202012park03%20&year=2025&date=2025-06-30&ranks=share'),
    { id: '2012PARK03', year: 2025, date: day('2025-06-30'), share: true });
  assert.deepEqual(readRecap(''), { id: '', year: null, date: null, share: false });
  assert.deepEqual(readRecap('?id=2012PARK03&ranks=places'), { id: '2012PARK03', year: null, date: null, share: false });
  // A year is four digits and a date a day of the calendar: anything else is left out.
  for (const text of ['25', '02025', '2025x', ' 2025', '-2025', '20.5']) assert.equal(readRecap(`?year=${encodeURIComponent(text)}`).year, null);
  assert.equal(readRecap('?date=2025-02-30').date, null);
  assert.equal(readRecap('?date=tomorrow').date, null);
  assert.equal(readRecap(`?id=${'x'.repeat(30)}`).id, 'X'.repeat(20));
});

test('the address of a recap names the day only where it cuts the year short', () => {
  const lastDay = day('2026-12-16');
  assert.equal(recapUrl('2012PARK03'), 'recap.html?id=2012PARK03');
  assert.equal(recapUrl('2012PARK03', 2025), 'recap.html?id=2012PARK03&year=2025');
  assert.equal(recapUrl('2012PARK03', 2025, day('2025-06-30'), lastDay), 'recap.html?id=2012PARK03&year=2025&date=2025-06-30');
  assert.equal(recapUrl('2012PARK03', 2025, day('2025-12-30'), lastDay), 'recap.html?id=2012PARK03&year=2025&date=2025-12-30');
  assert.equal(recapUrl('2012PARK03', 2025, day('2025-06-30')), 'recap.html?id=2012PARK03&year=2025&date=2025-06-30');
  // The last day of the year and every later one leave the year whole ...
  assert.equal(recapUrl('2012PARK03', 2025, day('2025-12-31'), lastDay), 'recap.html?id=2012PARK03&year=2025');
  assert.equal(recapUrl('2012PARK03', 2025, day('2026-03-01'), lastDay), 'recap.html?id=2012PARK03&year=2025');
  // ... and so does the last day of the data in the year that it ends.
  assert.equal(recapUrl('2012PARK03', 2026, lastDay, lastDay), 'recap.html?id=2012PARK03&year=2026');
  assert.equal(recapUrl('2012PARK03', 2026, day('2026-12-20'), lastDay), 'recap.html?id=2012PARK03&year=2026');
  assert.equal(recapUrl('2012PARK03', 2026, day('2026-12-15'), lastDay), 'recap.html?id=2012PARK03&year=2026&date=2026-12-15');
  // A day belongs to a year: without the year it is left out.
  assert.equal(recapUrl('2012PARK03', null, day('2025-06-30'), lastDay), 'recap.html?id=2012PARK03');
  assert.equal(recapUrl('2012PARK03', 2025, day('2025-06-30'), lastDay, true), 'recap.html?id=2012PARK03&year=2025&date=2025-06-30&ranks=share');
  assert.equal(recapUrl('2012PARK03', null, null, lastDay, true), 'recap.html?id=2012PARK03&ranks=share');
  assert.equal(recapUrl('A B&C'), 'recap.html?id=A%20B%26C');
  // What is written is what is read.
  const url = recapUrl('2012PARK03', 2025, day('2025-06-30'), lastDay, true);
  assert.deepEqual(readRecap(url.slice(url.indexOf('?'))), { id: '2012PARK03', year: 2025, date: day('2025-06-30'), share: true });
});

test('the span of a year: whole, cut by a date, ended by the last day of the data', () => {
  const lastDay = day('2026-12-16');
  const dates = (span) => span && {
    ...span, from: dayToISO(span.from), to: dayToISO(span.to), before: { from: dayToISO(span.before.from), to: dayToISO(span.before.to) },
  };
  assert.deepEqual(dates(spanOf(2025, null, lastDay)),
    { year: 2025, from: '2025-01-01', to: '2025-12-31', whole: true, before: { from: '2024-01-01', to: '2024-12-31' } });
  // With a date the year ends there, and the year before ends 12 months earlier.
  assert.deepEqual(dates(spanOf(2025, day('2025-06-30'), lastDay)),
    { year: 2025, from: '2025-01-01', to: '2025-06-30', whole: false, before: { from: '2024-01-01', to: '2024-06-30' } });
  assert.deepEqual(dates(spanOf(2025, day('2025-12-31'), lastDay)).whole, true);
  assert.deepEqual(dates(spanOf(2025, day('2026-02-01'), lastDay)),
    { year: 2025, from: '2025-01-01', to: '2025-12-31', whole: true, before: { from: '2024-01-01', to: '2024-12-31' } });
  // A date before the year leaves its first day.
  assert.deepEqual(dates(spanOf(2025, day('2024-06-30'), lastDay)),
    { year: 2025, from: '2025-01-01', to: '2025-01-01', whole: false, before: { from: '2024-01-01', to: '2024-01-01' } });
  // The year the data ends in ends with the data, whatever the date says.
  const cut = { year: 2026, from: '2026-01-01', to: '2026-12-16', whole: false, before: { from: '2025-01-01', to: '2025-12-16' } };
  assert.deepEqual(dates(spanOf(2026, null, lastDay)), cut);
  assert.deepEqual(dates(spanOf(2026, day('2026-12-31'), lastDay)), cut);
  assert.deepEqual(dates(spanOf(2026, day('2026-03-01'), lastDay)).to, '2026-03-01');
  assert.deepEqual(dates(spanOf(2026, null, day('2026-12-31'))).whole, true);
  assert.deepEqual(dates(spanOf(2026, null, day('2026-01-01'))),
    { year: 2026, from: '2026-01-01', to: '2026-01-01', whole: false, before: { from: '2025-01-01', to: '2025-01-01' } });
  // 12 months before 29 February is the 28th.
  assert.equal(dayToISO(spanOf(2024, day('2024-02-29'), lastDay).before.to), '2023-02-28');
  assert.equal(dayToISO(spanOf(2025, day('2025-02-28'), lastDay).before.to), '2024-02-28');
  // A year that the data has not reached has no span.
  assert.equal(spanOf(2027, null, lastDay), null);
  assert.equal(spanOf(2027, day('2027-03-01'), lastDay), null);
});

test('the years somebody competed in, and the latest of them', () => {
  const days = career(ANA).map((visit) => visit.competition.end);
  assert.deepEqual(yearsOf(days, Infinity), [{ year: 2023, competitions: 2 }, { year: 2024, competitions: 4 }, { year: 2025, competitions: 2 }]);
  // A competition belongs to the year of its last day, and counts from that day.
  assert.deepEqual(yearsOf(days, day('2024-12-31')), [{ year: 2023, competitions: 2 }, { year: 2024, competitions: 4 }]);
  assert.deepEqual(yearsOf(days, day('2025-01-01')).pop(), { year: 2025, competitions: 1 });
  assert.deepEqual(yearsOf(days, day('2024-02-10')), [{ year: 2023, competitions: 2 }, { year: 2024, competitions: 2 }]);
  assert.deepEqual(yearsOf(days, day('2023-03-04')), []);
  assert.deepEqual(yearsOf([], Infinity), []);
  assert.equal(latestYear(days, day('2026-12-16')), 2025);
  assert.equal(latestYear(days, day('2024-02-10')), 2024);
  assert.equal(latestYear(days, day('2024-01-20')), 2023);
  assert.equal(latestYear(days, day('2024-12-31')), 2024);
  assert.equal(latestYear(days, day('2025-01-01')), 2025);
  // Before the first competition, and without any: the year of the day itself.
  assert.equal(latestYear(days, day('2022-06-01')), 2022);
  assert.equal(latestYear([], day('2019-06-01')), 2019);
  // One competition is the latest one.
  assert.equal(latestYear(days.slice(0, 1), day('2024-06-01')), 2023);
});

test('the numbers of a span', () => {
  const visits = career(ANA);
  const numbers = ({ byEvent, firstDay, lastDay, ...rest }) => ({ ...rest, firstDay: firstDay && dayToISO(firstDay), lastDay: lastDay && dayToISO(lastDay) });
  const tally = tallyOf(visits, ...year(2024), real);
  // The competition in several countries counts as a competition, for no country and for no city; Lisbon is one city
  // however it is spelled; the first place in a first round and the second place without a result are no podiums.
  assert.deepEqual(numbers(tally), {
    competitions: 4, rounds: 9, finals: 6, events: 4, countries: 2, cities: 3, podiums: [2, 0, 1], pbs: 10, firsts: 4,
    records: { WR: 1, CR: 1, NR: 2 }, solved: 38, dnf: 6, firstDay: '2024-01-21', lastDay: '2024-09-15',
  });
  // Per event: the best place is that of the last round reached, so the first place in the first round of 2x2x2
  // does not count, and neither does a last round without a result.
  assert.deepEqual(Array.from(tally.byEvent), [
    ['333', { competitions: 3, rounds: 4, finals: 2, podiums: [2, 0, 0], bestPlace: 1, pbs: 6, firsts: 0, records: { WR: 1, CR: 1, NR: 2 }, solved: 21, dnf: 3 }],
    ['222', { competitions: 2, rounds: 3, finals: 2, podiums: [0, 0, 1], bestPlace: 3, pbs: 4, firsts: 2, records: ZERO, solved: 14, dnf: 1 }],
    ['333fm', { competitions: 1, rounds: 1, finals: 1, podiums: [0, 0, 0], bestPlace: 7, pbs: 0, firsts: 2, records: ZERO, solved: 3, dnf: 0 }],
    ['333bf', { competitions: 1, rounds: 1, finals: 1, podiums: [0, 0, 0], bestPlace: 0, pbs: 0, firsts: 0, records: ZERO, solved: 0, dnf: 2 }],
  ]);
  assert.deepEqual(numbers(tallyOf(visits, ...year(2023), real)), {
    competitions: 2, rounds: 3, finals: 2, events: 1, countries: 1, cities: 2, podiums: [0, 1, 0], pbs: 2, firsts: 2,
    records: ZERO, solved: 13, dnf: 2, firstDay: '2023-03-05', lastDay: '2023-06-11',
  });
  assert.equal(tallyOf(visits, ...year(2023), real).byEvent.get('333').bestPlace, 2);
  // The competition that began in 2024 and ended in 2025 belongs to 2025.
  assert.deepEqual(numbers(tallyOf(visits, ...year(2025), real)), {
    competitions: 2, rounds: 4, finals: 3, events: 3, countries: 2, cities: 2, podiums: [3, 0, 0], pbs: 4, firsts: 1,
    records: ZERO, solved: 16, dnf: 2, firstDay: '2025-01-01', lastDay: '2025-07-06',
  });
  assert.deepEqual(numbers(tallyOf(visits, ...EVER, real)), {
    competitions: 8, rounds: 16, finals: 11, events: 4, countries: 3, cities: 5, podiums: [5, 1, 1], pbs: 16, firsts: 7,
    records: { WR: 1, CR: 1, NR: 2 }, solved: 67, dnf: 10, firstDay: '2023-03-05', lastDay: '2025-07-06',
  });
  // Both ends of a span count.
  assert.equal(tallyOf(visits, day('2024-01-21'), day('2024-02-10'), real).competitions, 2);
  assert.equal(tallyOf(visits, day('2024-01-22'), day('2024-02-09'), real).competitions, 0);
  assert.deepEqual(numbers(tallyOf(visits, ...year(2022), real)), {
    competitions: 0, rounds: 0, finals: 0, events: 0, countries: 0, cities: 0, podiums: [0, 0, 0], pbs: 0, firsts: 0,
    records: ZERO, solved: 0, dnf: 0, firstDay: null, lastDay: null,
  });
  assert.equal(tallyOf(visits, ...year(2022), real).byEvent.size, 0);
  // Where no country is real, there are none to count.
  assert.deepEqual([tallyOf(visits, ...EVER, () => false).countries, tallyOf(visits, ...EVER, () => false).cities], [0, 0]);
});

test('of two dual rounds that end with the final, the one the medal is won in gives the best place', () => {
  const solves = [0, 0, 0, 0, 0];
  // Blindfolded was held as two dual rounds: both have the place of the two together, and the better result is from
  // the first. The two rounds of 3x3x3 are usual ones, and no final was reached.
  const visits = career([[held('PortoOpen2026', '2026-03-07', '2026-03-08', 'Porto', 'Portugal'), [
    [round('333', '1', 9, 1500, 1700), solves], [round('333', '2', 4, 1400, 1600), solves],
    [dual('333bf', 2, 1, 34714, -1), solves], [dual('333bf', 3, 1, -1, -1), solves],
  ]], [held('PortoOpen2027', '2027-03-06', '2027-03-06', 'Porto', 'Portugal'), [
    [round('333', '1', 0, 1300, 1500), solves],           // a result that the export gives no place for
  ]]]);
  assert.deepEqual(visits[0].rounds.map((item) => [item.event, item.name, item.final]),
    [['333', 'First round', false], ['333', 'Second round', false], ['333bf', 'First round', true], ['333bf', 'Final', false]]);
  // The win counts as one final, one podium and the best place, although the round after it has no result. Where no
  // round is one that medals are won in, the later round is the last. A round without a place leaves the best place.
  assert.deepEqual(Array.from(tallyOf(visits, ...EVER, real).byEvent, ([event, part]) => [event, part.finals, part.podiums, part.bestPlace]),
    [['333', 0, [0, 0, 0], 4], ['333bf', 1, [1, 0, 0], 1]]);
});

test('a first result is no personal best, and neither is a tie', () => {
  const visits = career(ANA);
  const rows = pbsIn(visits, ...EVER);
  assert.deepEqual(rows.map((row) => [dayToISO(row.day), idOf(row.visit), row.event, row.kind, row.value, row.previous]), [
    ['2023-03-05', 'LisbonOpen2023', '333', 'single', 1400, 1500],
    ['2023-06-11', 'PortoOpen2023', '333', 'average', 1600, 1700],       // the single of that round is 14.00 once more
    ['2024-01-21', 'MadridOpen2024', '333', 'single', 1300, 1400],
    ['2024-01-21', 'MadridOpen2024', '333', 'average', 1500, 1600],
    ['2024-01-21', 'MadridOpen2024', '333', 'single', 1250, 1300],
    ['2024-01-21', 'MadridOpen2024', '333', 'average', 1450, 1500],
    ['2024-02-25', 'LisbonWinter2024', '222', 'single', 395, 400],
    ['2024-02-25', 'LisbonWinter2024', '222', 'average', 490, 500],
    ['2024-02-25', 'LisbonWinter2024', '222', 'single', 390, 395],
    ['2024-02-25', 'LisbonWinter2024', '222', 'average', 480, 490],
    ['2024-09-15', 'SevillaOpen2024', '333', 'single', 990, 1250],
    ['2024-09-15', 'SevillaOpen2024', '333', 'average', 1100, 1450],
    ['2025-01-01', 'MadridNewYear2025', '333', 'average', 1090, 1100],
    ['2025-07-06', 'BostonOpen2025', '333', 'single', 980, 990],
    ['2025-07-06', 'BostonOpen2025', '222', 'single', 380, 390],
    ['2025-07-06', 'BostonOpen2025', '222', 'average', 470, 480],
  ]);
  // Each of them is the round it was set in, with a result of that kind.
  for (const row of rows) assert.equal(row.kind === 'single' ? row.round.best : row.round.average, row.value);
  // The seven first results are counted, and are in no list of personal bests: two each in three events and the
  // first blindfolded single. The two ties count as nothing.
  const firsts = visits.flatMap((visit) => visit.rounds).filter((item) => item.singleFirst || item.averageFirst);
  assert.deepEqual(firsts.map((item) => [item.event, item.singleFirst, item.averageFirst]),
    [['333', true, true], ['222', true, true], ['333fm', true, true], ['333bf', true, false]]);
  assert.equal(firsts.every((item) => !rows.some((row) => row.round === item)), true);
  assert.deepEqual([tallyOf(visits, ...EVER, real).pbs, tallyOf(visits, ...EVER, real).firsts], [16, 7]);
  // A span lists its own, and still knows the best from before it.
  assert.deepEqual(pbsIn(visits, ...year(2025)).map((row) => [row.event, row.kind, row.value, row.previous]),
    [['333', 'average', 1090, 1100], ['333', 'single', 980, 990], ['222', 'single', 380, 390], ['222', 'average', 470, 480]]);
  assert.deepEqual(pbsIn(visits, ...year(2022)), []);
  // The newest of a profile, as its table reads them.
  assert.deepEqual(pbsIn(visits, -Infinity, day('2024-09-15')).slice(-3).reverse().map((row) => [row.kind, row.value]),
    [['average', 1100], ['single', 990], ['average', 480]]);
});

test('where the bests stood before a span and at its end', () => {
  const visits = career(ANA);
  const dates = (rows) => rows.map((row) => [row.event, row.kind, row.before && [dayToISO(row.before.day), row.before.value],
    [dayToISO(row.after.day), row.after.value], row.fell, row.competed]);
  // The day of a best is the day it was first reached: the tie of June 2023 does not move it. Blindfolded has a
  // round and no result by the end of 2024, an event without a round has no row either.
  assert.deepEqual(dates(progressOf(visits, ...year(2024), ['333', '222', '333fm', '333bf', '444'])), [
    ['333', 'single', ['2023-03-05', 1400], ['2024-09-15', 990], true, true],
    ['333', 'average', ['2023-06-11', 1600], ['2024-09-15', 1100], true, true],
    ['222', 'single', null, ['2024-02-25', 390], false, true],
    ['222', 'average', null, ['2024-02-25', 480], false, true],
    ['333fm', 'single', null, ['2024-02-10', 30], false, true],
    ['333fm', 'average', null, ['2024-02-10', 3233], false, true],
  ]);
  // The rows follow the order of the events that is given; an event without a round in the span keeps its result.
  assert.deepEqual(dates(progressOf(visits, ...year(2025), ['333bf', '333fm', '333'])), [
    ['333bf', 'single', null, ['2025-07-06', 5000], false, true],
    ['333fm', 'single', ['2024-02-10', 30], ['2024-02-10', 30], false, false],
    ['333fm', 'average', ['2024-02-10', 3233], ['2024-02-10', 3233], false, false],
    ['333', 'single', ['2024-09-15', 990], ['2025-07-06', 980], true, true],
    ['333', 'average', ['2024-09-15', 1100], ['2025-01-01', 1090], true, true],
  ]);
  // A year cut short: the best by its last day. That day counts, and the results of Fewest Moves are from it.
  assert.deepEqual(dates(progressOf(visits, day('2024-01-01'), day('2024-02-10'), ['333', '222', '333fm'])), [
    ['333', 'single', ['2023-03-05', 1400], ['2024-01-21', 1250], true, true],
    ['333', 'average', ['2023-06-11', 1600], ['2024-01-21', 1450], true, true],
    ['222', 'single', null, ['2024-01-21', 400], false, true],
    ['222', 'average', null, ['2024-01-21', 500], false, true],
    ['333fm', 'single', null, ['2024-02-10', 30], false, true],
    ['333fm', 'average', null, ['2024-02-10', 3233], false, true],
  ]);
  // The first day of a span counts as well: the round of the competition that ended on 1 January 2025 is one of the
  // span, with a better average and no better single.
  assert.deepEqual(dates(progressOf(visits, day('2025-01-01'), day('2025-06-30'), ['333'])), [
    ['333', 'single', ['2024-09-15', 990], ['2024-09-15', 990], false, true],
    ['333', 'average', ['2024-09-15', 1100], ['2025-01-01', 1090], true, true],
  ]);
  assert.deepEqual(progressOf(visits, ...year(2022), ['333', '222']), []);
});

test('records are the marks of the WCA on the rounds', () => {
  const visits = career(ANA);
  const marks = [
    ['2024-01-21', 'MadridOpen2024', '333', 'single', 1300, 'NR', 'NR'],
    ['2024-01-21', 'MadridOpen2024', '333', 'single', 1250, 'NR', 'NR'],
    ['2024-01-21', 'MadridOpen2024', '333', 'average', 1450, 'ER', 'CR'],        // a round can carry two
    ['2024-09-15', 'SevillaOpen2024', '333', 'single', 990, 'WR', 'WR'],
  ];
  const rows = recordsIn(visits, ...year(2024));
  assert.deepEqual(rows.map((row) => [dayToISO(row.day), idOf(row.visit), row.event, row.kind, row.value, row.marker, row.level]), marks);
  assert.equal(rows[2].round, rows[1].round);
  assert.equal(recordsIn(visits, ...EVER).length, 4);
  assert.deepEqual(recordsIn(visits, ...year(2023)), []);
  assert.deepEqual(recordsIn(visits, day('2024-01-22'), day('2024-12-31')).map((row) => row.marker), ['WR']);
});

test('what became of a record: it stood, it stands, it was bettered the same day', () => {
  // The record of one region: 9.00 on day 100, 8.90 and then 8.80 on day 200, 8.80 again on day 250, 8.50 on day 300.
  const rows = [[100, 0, 900], [200, 1, 890], [200, 2, 880], [250, 0, 880], [300, 3, 850]];
  const table = { n: rows.length, d: Int32Array.from(rows.map((row) => row[0])), p: rows.map((row) => row[1]), v: rows.map((row) => row[2]), k: rows.map(() => 0) };
  const beaten = recordsBeaten(table, [['world']], (key) => key === 'world');
  assert.deepEqual(beaten.map((entry) => [entry.day, entry.value]), [[100, 900], [200, 880], [300, 850]]);
  assert.deepEqual(fateOf(beaten, 100, 900, 400), { state: 'stood', days: 100, until: 200 });
  assert.deepEqual(fateOf(beaten, 200, 880, 400), { state: 'stood', days: 100, until: 300 });
  // By a day before it was beaten it still stands; the day it is beaten is the day it stood until.
  assert.deepEqual(fateOf(beaten, 200, 880, 299), { state: 'stands', days: 99 });
  assert.deepEqual(fateOf(beaten, 200, 880, 300), { state: 'stood', days: 100, until: 300 });
  assert.deepEqual(fateOf(beaten, 300, 850, 365), { state: 'stands', days: 65 });
  assert.deepEqual(fateOf(beaten, 300, 850, 300), { state: 'stands', days: 0 });
  // A record that only equalled the one before stood from its own day on.
  assert.deepEqual(fateOf(beaten, 250, 880, 400), { state: 'stood', days: 50, until: 300 });
  assert.deepEqual(fateOf(beaten, 250, 880, 260), { state: 'stands', days: 10 });
  // The 8.90 was a record for a moment: the 8.80 of the same day took its place.
  assert.deepEqual(fateOf(beaten, 200, 890, 400), { state: 'same' });
  // What the list does not have as the record of that day has no fate.
  assert.equal(fateOf(beaten, 250, 890, 400), null);
  assert.equal(fateOf(beaten, 200, 870, 400), null);
  assert.equal(fateOf(beaten, 99, 900, 400), null);
  assert.equal(fateOf([], 100, 900, 400), null);
});

test('the highlights of a year come in one order', () => {
  const visits = career(ANA);
  const of = (from, to) => highlightsOf(visits, BESTS, from, to, real, EVENTS).map(plain);
  // The first year: the podium and the final are the first ever, and neither is a win.
  assert.deepEqual(of(...year(2023)), [
    { what: 'debut', visit: 'LisbonOpen2023' },
    { what: 'podium', visit: 'PortoOpen2023', round: '333 Final' },
    { what: 'final', visit: 'LisbonOpen2023', round: '333 Final' },
    { what: 'barrier', event: '333', kind: 'average', barrier: 1700, day: '2023-06-11' },
  ]);
  // The second: the competition in several countries is no country to have been to for the first time, an event
  // counts from its first round whatever came of it, and of the barriers of a year the lowest is named.
  assert.deepEqual(of(...year(2024)), [
    { what: 'win', visit: 'MadridOpen2024', round: '333 Final' },
    { what: 'events', events: ['222', '333fm', '333bf'] },
    { what: 'countries', countries: [{ id: 'Spain', name: 'Spain' }] },
    { what: 'barrier', event: '333', kind: 'single', barrier: 1000, day: '2024-09-15' },
    { what: 'barrier', event: '333', kind: 'average', barrier: 1200, day: '2024-09-15' },
    { what: 'barrier', event: '222', kind: 'single', barrier: 400, day: '2024-02-25' },
    { what: 'barrier', event: '222', kind: 'average', barrier: 500, day: '2024-02-25' },
  ]);
  assert.deepEqual(of(...year(2025)), [
    { what: 'countries', countries: [{ id: 'USA', name: 'United States' }] },
    { what: 'barrier', event: '333', kind: 'average', barrier: 1100, day: '2025-01-01' },
  ]);
  // A year cut short has what was there by its last day.
  assert.deepEqual(of(day('2024-01-01'), day('2024-02-10')), [
    { what: 'win', visit: 'MadridOpen2024', round: '333 Final' },
    { what: 'events', events: ['222', '333fm'] },
    { what: 'countries', countries: [{ id: 'Spain', name: 'Spain' }] },
    { what: 'barrier', event: '333', kind: 'single', barrier: 1300, day: '2024-01-21' },
    { what: 'barrier', event: '333', kind: 'average', barrier: 1500, day: '2024-01-21' },
  ]);
  // The last day of a span counts: a year cut on the day the competition in Madrid ended has the barriers of that day.
  assert.deepEqual(of(day('2024-01-01'), day('2024-01-21')), [
    { what: 'win', visit: 'MadridOpen2024', round: '333 Final' },
    { what: 'events', events: ['222'] },
    { what: 'countries', countries: [{ id: 'Spain', name: 'Spain' }] },
    { what: 'barrier', event: '333', kind: 'single', barrier: 1300, day: '2024-01-21' },
    { what: 'barrier', event: '333', kind: 'average', barrier: 1500, day: '2024-01-21' },
  ]);
  // The whole career is nobody's year: nothing is an event or a country to have come to after the others.
  assert.deepEqual(of(...EVER).map((item) => item.what), ['debut', 'win', 'podium', 'final', 'barrier', 'barrier', 'barrier', 'barrier']);
  assert.deepEqual(of(...year(2022)), []);
  assert.deepEqual(highlightsOf([], {}, ...EVER, real, EVENTS), []);
});

test('a round is named once among the highlights', () => {
  const once = (entries) => highlightsOf(career(entries), {}, ...EVER, real, EVENTS).map(plain);
  const first = held('First2022', '2022-03-05', '2022-03-05', 'Porto', 'Portugal');
  const second = held('Second2022', '2022-04-02', '2022-04-02', 'Porto', 'Portugal');
  const solves = [0, 0, 0, 0, 0];
  // A final that is won is the first win; it is not named again as the first podium or the first final.
  assert.deepEqual(once([[first, [[round('333', 'f', 1, 1000, 1200), solves]]]]),
    [{ what: 'debut', visit: 'First2022' }, { what: 'win', visit: 'First2022', round: '333 Final' }]);
  assert.deepEqual(once([[first, [[round('333', 'f', 2, 1000, 1200), solves]]]]),
    [{ what: 'debut', visit: 'First2022' }, { what: 'podium', visit: 'First2022', round: '333 Final' }]);
  assert.deepEqual(once([[first, [[round('333', 'f', 5, 1000, 1200), solves]]]]),
    [{ what: 'debut', visit: 'First2022' }, { what: 'final', visit: 'First2022', round: '333 Final' }]);
  // The first place without a result is a final and nothing more.
  assert.deepEqual(once([[first, [[round('333', 'f', 1, -1, -1), solves]]]]),
    [{ what: 'debut', visit: 'First2022' }, { what: 'final', visit: 'First2022', round: '333 Final' }]);
  assert.deepEqual(once([[first, [[round('333', '1', 1, 1000, 1200), solves]]]]), [{ what: 'debut', visit: 'First2022' }]);
  // A first competition over New Year is a first of the year of its last day, and nothing of the year before.
  const turn = career([[held('NewYear2022', '2021-12-31', '2022-01-01', 'Porto', 'Portugal'), [[round('333', 'f', 1, 1000, 1200), solves]]]]);
  assert.deepEqual(highlightsOf(turn, {}, ...year(2022), real, EVENTS).map(plain),
    [{ what: 'debut', visit: 'NewYear2022' }, { what: 'win', visit: 'NewYear2022', round: '333 Final' }]);
  assert.deepEqual(highlightsOf(turn, {}, ...year(2021), real, EVENTS), []);
  // Second in the first final and first in the next one: the win comes first, and the final is the round of the podium.
  assert.deepEqual(once([[first, [[round('333', 'f', 2, 1000, 1200), solves]]], [second, [[round('333', 'f', 1, 900, 1100), solves]]]]), [
    { what: 'debut', visit: 'First2022' },
    { what: 'win', visit: 'Second2022', round: '333 Final' },
    { what: 'podium', visit: 'First2022', round: '333 Final' },
  ]);
  // Fifth in one final and first in another at the same competition: the podium is the round of the win.
  assert.deepEqual(once([[first, [[round('333', 'f', 5, 1000, 1200), solves], [round('222', 'f', 1, 300, 400), solves]]]]), [
    { what: 'debut', visit: 'First2022' },
    { what: 'win', visit: 'First2022', round: '222 Final' },
    { what: 'final', visit: 'First2022', round: '333 Final' },
  ]);
});

test('the highlights stop at eight, and a year names its highest milestone', () => {
  assert.equal(HIGHLIGHTS, 8);
  assert.equal(THIN, 3);
  // Twelve competitions in 2022, one a month: fifth in a final, then second, then first, and a tenth competition.
  const month = (number) => `2022-${String(number).padStart(2, '0')}-10`;
  const solves = [0, 0, 0, 0, 0];
  const rounds = {
    1: [[round('333', 'f', 5, 2150, 2500), solves]],
    2: [[round('333', 'f', 2, 1890, 2600), solves]],
    3: [[round('333', 'f', 1, 985, 2700), solves], [round('222', 'f', 4, 600, 700), solves]],
    4: [[round('222', '1', 9, 480, 720), solves]],
    5: [[round('333', '1', 9, 1000, 1990), solves]],
    6: [[round('222', '1', 9, 500, 650), solves]],
    7: [[round('333fm', 'f', 9, 40, 4500), solves]],
    8: [[round('333fm', 'f', 9, 28, 2900), solves]],
  };
  const leo = career(Array.from({ length: 12 }, (_, at) => [
    held(`Open${at + 1}`, month(at + 1), month(at + 1), at === 1 ? 'Madrid' : 'Porto', at === 1 ? 'Spain' : 'Portugal'),
    rounds[at + 1] || [[round('333', '1', 9, 1100, 2100), solves]],
  ]));
  // A mean of 29.00 moves after one of 45.00 is written like a time that went under 40 and 30 seconds, and is none.
  const bests = {
    333: [[day(month(1)), 2150, day(month(2)), 1890, day(month(3)), 985], [day(month(1)), 2500, day(month(5)), 1990]],
    222: [[day(month(3)), 600, day(month(4)), 480], [day(month(3)), 700, day(month(6)), 650]],
    '333fm': [[day(month(7)), 40, day(month(8)), 28], [day(month(7)), 4500, day(month(8)), 2900]],
  };
  const of = (from, to) => highlightsOf(leo, bests, day(from), day(to), real, EVENTS).map(plain);
  const barriers = [
    { what: 'barrier', event: '333', kind: 'single', barrier: 1000, day: month(3) },
    { what: 'barrier', event: '333', kind: 'average', barrier: 2000, day: month(5) },
    { what: 'barrier', event: '222', kind: 'single', barrier: 500, day: month(4) },
    { what: 'barrier', event: '222', kind: 'average', barrier: 700, day: month(6) },
  ];
  // Nine there are in the year: the last barrier is left out.
  assert.deepEqual(of('2022-01-01', '2022-12-31'), [
    { what: 'debut', visit: 'Open1' },
    { what: 'win', visit: 'Open3', round: '333 Final' },
    { what: 'podium', visit: 'Open2', round: '333 Final' },
    { what: 'final', visit: 'Open1', round: '333 Final' },
    { what: 'milestone', count: 10, visit: 'Open10' },
    ...barriers.slice(0, 3),
  ]);
  // From February on the first events and countries have their place, between the milestone and the barriers.
  assert.deepEqual(of('2022-02-01', '2022-12-31'), [
    { what: 'win', visit: 'Open3', round: '333 Final' },
    { what: 'podium', visit: 'Open2', round: '333 Final' },
    { what: 'milestone', count: 10, visit: 'Open10' },
    { what: 'events', events: ['222', '333fm'] },
    { what: 'countries', countries: [{ id: 'Spain', name: 'Spain' }] },
    ...barriers.slice(0, 3),
  ]);
  assert.deepEqual(of('2022-03-01', '2022-12-31'), [
    { what: 'win', visit: 'Open3', round: '333 Final' },
    { what: 'milestone', count: 10, visit: 'Open10' },
    { what: 'events', events: ['222', '333fm'] },
    ...barriers,
  ]);
  assert.deepEqual(of('2022-02-01', '2022-04-30'), [
    { what: 'win', visit: 'Open3', round: '333 Final' },
    { what: 'podium', visit: 'Open2', round: '333 Final' },
    { what: 'events', events: ['222'] },
    { what: 'countries', countries: [{ id: 'Spain', name: 'Spain' }] },
    barriers[0], barriers[2],
  ]);

  // 205 competitions, one a week: the 10th, the 25th, the 50th and every 100th are milestones.
  const first = day('2015-01-03');
  const many = career(Array.from({ length: 205 }, (_, at) => [
    { id: `Week${at + 1}`, name: `Week ${at + 1}`, city: 'Porto', country: 'Portugal', countryName: 'Portugal', start: first + 7 * at, end: first + 7 * at, people: 20, events: [] },
    [[round('333', '1', 9, 2000, 2200), solves]],
  ]));
  const milestone = (from, to) => highlightsOf(many, {}, first + 7 * (from - 1), first + 7 * (to - 1), real, EVENTS).map(plain);
  assert.deepEqual(milestone(1, 9), [{ what: 'debut', visit: 'Week1' }]);
  assert.deepEqual(milestone(1, 10), [{ what: 'debut', visit: 'Week1' }, { what: 'milestone', count: 10, visit: 'Week10' }]);
  assert.deepEqual(milestone(8, 30), [{ what: 'milestone', count: 25, visit: 'Week25' }]);
  assert.deepEqual(milestone(26, 49), []);
  assert.deepEqual(milestone(50, 99), [{ what: 'milestone', count: 50, visit: 'Week50' }]);
  assert.deepEqual(milestone(100, 199), [{ what: 'milestone', count: 100, visit: 'Week100' }]);
  assert.deepEqual(milestone(51, 205), [{ what: 'milestone', count: 200, visit: 'Week200' }]);
  assert.deepEqual(milestone(201, 205), []);
});

test('the competitions of a span one by one, and how they followed each other', () => {
  const visits = career(ANA);
  assert.deepEqual(competitionsIn(visits, ...year(2024)).map((row) => [idOf(row.visit), row.rounds, row.podiums, row.pbs, row.firsts, row.records]), [
    ['MadridOpen2024', 3, 1, 4, 2, 3],
    ['FMCEurope2024', 1, 0, 0, 2, 0],
    ['LisbonWinter2024', 3, 1, 4, 0, 0],
    ['SevillaOpen2024', 2, 1, 2, 0, 1],
  ]);
  assert.deepEqual(competitionsIn(visits, ...year(2022)), []);
  const dates = ({ most, month, gap }) => ({
    most: most && [idOf(most.visit), most.pbs],
    month: month && [dayToISO(month.day), month.competitions],
    gap: gap && [gap.days, dayToISO(gap.from), dayToISO(gap.to)],
  });
  // Madrid and Lisbon have four personal bests each: the first of them is named. February has two competitions.
  assert.deepEqual(dates(rhythmOf(visits, ...year(2024))),
    { most: ['MadridOpen2024', 4], month: ['2024-02-01', 2], gap: [202, '2024-02-25', '2024-09-14'] });
  // A month with one competition is no busiest month.
  assert.deepEqual(dates(rhythmOf(visits, ...year(2025))), { most: ['BostonOpen2025', 3], month: null, gap: [185, '2025-01-01', '2025-07-05'] });
  assert.deepEqual(dates(rhythmOf(visits, ...year(2023))), { most: ['LisbonOpen2023', 1], month: null, gap: [97, '2023-03-05', '2023-06-10'] });
  assert.deepEqual(dates(rhythmOf(visits, ...EVER)), { most: ['MadridOpen2024', 4], month: ['2024-02-01', 2], gap: [223, '2023-06-11', '2024-01-20'] });
  // One competition has nothing to follow, and one without a personal best is not the one with the most.
  assert.deepEqual(dates(rhythmOf(visits, day('2024-02-01'), day('2024-02-10'))), { most: null, month: null, gap: null });
  assert.deepEqual(rhythmOf(visits, ...year(2022)), { most: null, month: null, gap: null });
});

// Four competitions in two countries: the first two share a day, and the last names no city.
const KIM = [
  [held('SeoulSpring2022', '2022-03-05', '2022-03-05', 'Seoul', 'Korea'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]]],
  [held('PortoSpring2022', '2022-03-05', '2022-03-06', 'Porto', 'Portugal'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]]],
  [held('SeoulMay2022', '2022-05-07', '2022-05-07', 'Seoul', 'Korea'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]]],
  [held('PortoMay2022', '2022-05-08', '2022-05-08', '  ', 'Portugal'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]]],
];

test('of equal months the earliest is the busiest, and competitions that share a day leave no gap', () => {
  const visits = career(KIM);
  const { most, month, gap } = rhythmOf(visits, ...year(2022));
  assert.equal(most, null);
  assert.deepEqual([dayToISO(month.day), month.competitions], ['2022-03-01', 2]);
  assert.deepEqual([gap.days, dayToISO(gap.from), dayToISO(gap.to)], [62, '2022-03-06', '2022-05-07']);
  assert.equal(rhythmOf(visits, day('2022-03-01'), day('2022-03-31')).gap, null);
  assert.deepEqual(rhythmOf(visits, day('2022-05-01'), day('2022-05-31')).gap, { days: 1, from: day('2022-05-07'), to: day('2022-05-08') });
  // Of equal gaps the first is the longest.
  const weekly = (dates) => career(dates.map((date, at) => [
    held(`Week${at + 1}`, date, date, 'Porto', 'Portugal'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]],
  ]));
  assert.deepEqual(rhythmOf(weekly(['2022-03-05', '2022-03-12', '2022-03-19']), ...EVER),
    { most: null, month: { day: day('2022-03-01'), competitions: 3 }, gap: { days: 7, from: day('2022-03-05'), to: day('2022-03-12') } });
  // A later month with more competitions is the busiest.
  assert.deepEqual(rhythmOf(weekly(['2022-03-05', '2022-03-12', '2022-05-07', '2022-05-14', '2022-05-21', '2022-06-04', '2022-06-11']), ...EVER),
    { most: null, month: { day: day('2022-05-01'), competitions: 3 }, gap: { days: 56, from: day('2022-03-12'), to: day('2022-05-07') } });
  // A competition counts for the month of its last day: one from 31 January to 1 February makes February the busiest.
  // The gap before it still ends on its first day.
  const winter = career([['2022-01-08', '2022-01-08'], ['2022-01-31', '2022-02-01'], ['2022-02-12', '2022-02-12']].map(([start, end], at) => [
    held(`Winter${at + 1}`, start, end, 'Porto', 'Portugal'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]],
  ]));
  assert.deepEqual(rhythmOf(winter, ...EVER),
    { most: null, month: { day: day('2022-02-01'), competitions: 2 }, gap: { days: 23, from: day('2022-01-08'), to: day('2022-01-31') } });
});

test('where somebody competed: countries and cities, and which of them for the first time', () => {
  const visits = career(ANA);
  // Nothing of the competition in several countries: no country, no city.
  assert.deepEqual(placesIn(visits, ...year(2024), real), {
    before: true,
    countries: [
      { id: 'Spain', name: 'Spain', competitions: 2, isNew: true },
      { id: 'Portugal', name: 'Portugal', competitions: 1, isNew: false },
    ],
    cities: [
      { city: 'Lisbon', country: 'Portugal', countryName: 'Portugal', competitions: 1, isNew: false },
      { city: 'Madrid', country: 'Spain', countryName: 'Spain', competitions: 1, isNew: true },
      { city: 'Sevilla', country: 'Spain', countryName: 'Spain', competitions: 1, isNew: true },
    ],
  });
  assert.deepEqual(placesIn(visits, ...year(2025), real), {
    before: true,
    countries: [
      { id: 'Spain', name: 'Spain', competitions: 1, isNew: false },
      { id: 'USA', name: 'United States', competitions: 1, isNew: true },
    ],
    cities: [
      { city: 'Boston', country: 'USA', countryName: 'United States', competitions: 1, isNew: true },
      { city: 'Madrid', country: 'Spain', countryName: 'Spain', competitions: 1, isNew: false },
    ],
  });
  // In a first year everything is for the first time, and `before` says that it is one.
  assert.deepEqual(placesIn(visits, ...year(2023), real), {
    before: false,
    countries: [{ id: 'Portugal', name: 'Portugal', competitions: 2, isNew: true }],
    cities: [
      { city: 'Lisbon', country: 'Portugal', countryName: 'Portugal', competitions: 1, isNew: true },
      { city: 'Porto', country: 'Portugal', countryName: 'Portugal', competitions: 1, isNew: true },
    ],
  });
  // The last day of a span counts: a year cut on the day the competition in Madrid ended has that competition.
  assert.deepEqual(placesIn(visits, day('2024-01-01'), day('2024-01-21'), real), {
    before: true,
    countries: [{ id: 'Spain', name: 'Spain', competitions: 1, isNew: true }],
    cities: [{ city: 'Madrid', country: 'Spain', countryName: 'Spain', competitions: 1, isNew: true }],
  });
  assert.deepEqual(placesIn(visits, ...year(2022), real), { before: false, countries: [], cities: [] });
  assert.deepEqual(placesIn(visits, ...year(2026), real), { before: true, countries: [], cities: [] });
  assert.deepEqual(placesIn(visits, ...EVER, () => false), { before: false, countries: [], cities: [] });
  // Equal numbers go by name - "Republic of Korea", not the id "Korea" - and a competition without a city counts
  // for its country alone.
  const kim = career(KIM);
  assert.deepEqual(placesIn(kim, ...year(2022), real), {
    before: false,
    countries: [
      { id: 'Portugal', name: 'Portugal', competitions: 2, isNew: true },
      { id: 'Korea', name: 'Republic of Korea', competitions: 2, isNew: true },
    ],
    cities: [
      { city: 'Seoul', country: 'Korea', countryName: 'Republic of Korea', competitions: 2, isNew: true },
      { city: 'Porto', country: 'Portugal', countryName: 'Portugal', competitions: 1, isNew: true },
    ],
  });
  assert.deepEqual([tallyOf(kim, ...EVER, real).countries, tallyOf(kim, ...EVER, real).cities], [2, 2]);
  // So does one that was held in several cities of its country, however that is spelled.
  const spread = career([
    [held('FMCSpain2022', '2022-03-05', '2022-03-05', 'Multiple cities', 'Spain'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]]],
    [held('FMCSpain2023', '2023-03-04', '2023-03-04', ' Multiple Cities ', 'Spain'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]]],
    [held('MadridOpen2023', '2023-04-01', '2023-04-01', 'Madrid', 'Spain'), [[round('333', '1', 9, 2000, 2200), [0, 0, 0, 0, 0]]]],
  ]);
  assert.deepEqual(placesIn(spread, ...year(2023), real), {
    before: true,
    countries: [{ id: 'Spain', name: 'Spain', competitions: 2, isNew: false }],
    cities: [{ city: 'Madrid', country: 'Spain', countryName: 'Spain', competitions: 1, isNew: true }],
  });
  assert.deepEqual([tallyOf(spread, ...EVER, real).countries, tallyOf(spread, ...EVER, real).cities], [1, 1]);
  // A city goes with its country: Toledo in Spain is not Toledo in the United States, and Madrid can be a first
  // time in a country that is none.
  const solves = [0, 0, 0, 0, 0];
  const toledo = career([
    [held('ToledoOpen2022', '2022-03-05', '2022-03-05', 'Toledo', 'Spain'), [[round('333', '1', 9, 2000, 2200), solves]]],
    [held('ToledoOhio2023', '2023-03-04', '2023-03-04', 'Toledo', 'USA'), [[round('333', '1', 9, 2000, 2200), solves]]],
    [held('MadridOpen2023', '2023-04-01', '2023-04-01', 'Madrid', 'Spain'), [[round('333', '1', 9, 2000, 2200), solves]]],
  ]);
  assert.deepEqual(placesIn(toledo, ...year(2023), real), {
    before: true,
    countries: [
      { id: 'Spain', name: 'Spain', competitions: 1, isNew: false },
      { id: 'USA', name: 'United States', competitions: 1, isNew: true },
    ],
    cities: [
      { city: 'Madrid', country: 'Spain', countryName: 'Spain', competitions: 1, isNew: true },
      { city: 'Toledo', country: 'USA', countryName: 'United States', competitions: 1, isNew: true },
    ],
  });
  assert.deepEqual(placesIn(toledo, ...EVER, real).cities.map((row) => [row.city, row.country]), [['Madrid', 'Spain'], ['Toledo', 'Spain'], ['Toledo', 'USA']]);
  assert.deepEqual([tallyOf(toledo, ...EVER, real).countries, tallyOf(toledo, ...EVER, real).cities], [2, 3]);
});

test('rounds without solves give no numbers of solves and no time', () => {
  const bare = career(ANA, false);
  for (const span of [year(2024), EVER]) {
    const tally = tallyOf(bare, ...span, real);
    assert.deepEqual([tally.solved, tally.dnf], [null, null]);
    assert.deepEqual(Array.from(tally.byEvent.values(), (part) => [part.solved, part.dnf]), Array.from(tally.byEvent, () => [null, null]));
    assert.equal(timeIn(bare, ...span, EVENTS), null);
    // Everything else is counted as ever.
    assert.equal(tally.rounds, tallyOf(career(ANA), ...span, real).rounds);
  }
  // One round without them is enough, in its span ...
  const visits = career(ANA);
  for (const name of ['attempts', 'solved', 'dnf', 'apart']) delete visits[visits.length - 1].rounds[1][name];
  const tally = tallyOf(visits, ...year(2025), real);
  assert.deepEqual([tally.solved, tally.dnf], [null, null]);
  assert.deepEqual(Array.from(tally.byEvent.values(), (part) => part.solved), [null, null, null]);
  assert.equal(timeIn(visits, ...year(2025), EVENTS), null);
  // ... and no other span knows of it.
  assert.deepEqual([tallyOf(visits, ...year(2024), real).solved, tallyOf(visits, ...year(2024), real).dnf], [38, 6]);
  assert.notEqual(timeIn(visits, ...year(2024), EVENTS), null);
  // It need not be a round of a timed event: Fewest Moves has no time, and its round is one of the span.
  delete visits[3].rounds[0].attempts;
  assert.equal(timeIn(visits, ...year(2024), EVENTS), null);
  // A span without a round has nothing missing.
  assert.deepEqual([tallyOf(bare, ...year(2022), real).solved, timeIn(bare, ...year(2022), EVENTS)], [0, new Map()]);
});

test('the time spent solving: timed events, head-to-head finals aside', () => {
  const visits = career(ANA);
  // 3x3x3 in 2024: 74.00, 56.00 and 72.30 from three rounds; the head-to-head final in Sevilla adds nothing, although
  // five of its attempts are listed. The moves of Fewest Moves are no time; blindfolded has a round and no solve.
  assert.deepEqual(Array.from(timeIn(visits, ...year(2024), EVENTS)), [['333', 20230], ['222', 6695], ['333bf', 0]]);
  assert.deepEqual(Array.from(timeIn(visits, ...year(2025), EVENTS)), [['333', 11350], ['222', 2270], ['333bf', 5000]]);
  assert.deepEqual(Array.from(timeIn(visits, day('2024-09-01'), day('2024-09-30'), EVENTS)), [['333', 0], ['333bf', 0]]);
  // The solves of that final are counted all the same: seven of its nine attempts were solved.
  const final = visits[5].rounds[0];
  assert.deepEqual([final.apart, final.attempts.length, final.solved, final.dnf], [true, 5, 7, 2]);
  assert.deepEqual([tallyOf(visits, day('2024-09-01'), day('2024-09-30'), real).solved, tallyOf(visits, day('2024-09-01'), day('2024-09-30'), real).dnf], [7, 4]);
});

test('one event through a span, and the competition a result is from', () => {
  const visits = career(ANA);
  const points = (line) => line.map((point) => [dayToISO(point.day), idOf(point.visit), point.single, point.average]);
  assert.deepEqual(points(eventLine(visits, ...year(2024), '333')), [
    ['2024-01-21', 'MadridOpen2024', 1250, 1450],
    ['2024-02-25', 'LisbonWinter2024', 1250, 1460],
    ['2024-09-15', 'SevillaOpen2024', 990, 1100],
  ]);
  // The best of several rounds; a DNF is no value.
  assert.deepEqual(points(eventLine(visits, ...year(2023), '333')), [['2023-03-05', 'LisbonOpen2023', 1400, 1700], ['2023-06-11', 'PortoOpen2023', 1400, 1600]]);
  assert.deepEqual(points(eventLine(visits, ...year(2024), '222')), [['2024-01-21', 'MadridOpen2024', 400, 500], ['2024-02-25', 'LisbonWinter2024', 390, 480]]);
  // The competition with nothing but DNFs is left out, and a single without an average stands alone.
  assert.deepEqual(points(eventLine(visits, ...EVER, '333bf')), [['2025-07-06', 'BostonOpen2025', 5000, null]]);
  assert.deepEqual(eventLine(visits, ...year(2024), '333bf'), []);
  assert.deepEqual(eventLine(visits, ...EVER, '444'), []);
  // The best need not be from the last round: 9.00 and 10.00 in the first round, 9.50 and 11.00 in the final.
  const slower = career([[held('PortoOpen2022', '2022-03-05', '2022-03-05', 'Porto', 'Portugal'), [
    [round('333', '1', 1, 900, 1000), [0, 0, 0, 0, 0]], [round('333', 'f', 2, 950, 1100), [0, 0, 0, 0, 0]],
  ]]]);
  assert.deepEqual(points(eventLine(slower, ...EVER, '333')), [['2022-03-05', 'PortoOpen2022', 900, 1000]]);

  // 14.00 was a single twice: the first competition that had it by the day is the one.
  assert.equal(idOf(setAt(visits, '333', 'single', 1400, Infinity)), 'LisbonOpen2023');
  assert.equal(idOf(setAt(visits, '333', 'single', 1400, day('2023-03-05'))), 'LisbonOpen2023');
  assert.equal(setAt(visits, '333', 'single', 1400, day('2023-03-04')), null);
  assert.equal(idOf(setAt(visits, '333', 'average', 1450, Infinity)), 'MadridOpen2024');
  assert.equal(setAt(visits, '333', 'single', 1450, Infinity), null);
  assert.equal(setAt(visits, '222', 'single', 1400, Infinity), null);
  assert.equal(idOf(setAt(visits, '222', 'average', 480, Infinity)), 'LisbonWinter2024');
});

test('year by year, the newest first', () => {
  const visits = career(ANA);
  const rows = yearRows(visits, day('2026-12-16'), real);
  assert.deepEqual(rows.map((row) => [row.year, dayToISO(row.from), dayToISO(row.to), row.tally.competitions, row.tally.rounds, row.tally.pbs]), [
    [2025, '2025-01-01', '2025-12-31', 2, 4, 4],
    [2024, '2024-01-01', '2024-12-31', 4, 9, 10],
    [2023, '2023-01-01', '2023-12-31', 2, 3, 2],
  ]);
  assert.deepEqual(rows[1].tally, tallyOf(visits, ...year(2024), real));
  // On a day in the past its year ends with it, and later years are not there.
  const cut = yearRows(visits, day('2024-02-10'), real);
  assert.deepEqual(cut.map((row) => [row.year, dayToISO(row.from), dayToISO(row.to), row.tally.competitions, row.tally.solved]), [
    [2024, '2024-01-01', '2024-02-10', 2, 17],
    [2023, '2023-01-01', '2023-12-31', 2, 13],
  ]);
  // A competition counts for the year of its last day, and from that day on: on 1 January 2025 that year has a row,
  // with the competition that began in 2024 and ended that day.
  assert.deepEqual(yearRows(visits, day('2025-01-01'), real).map((row) => [row.year, dayToISO(row.from), dayToISO(row.to), row.tally.competitions]), [
    [2025, '2025-01-01', '2025-01-01', 1],
    [2024, '2024-01-01', '2024-12-31', 4],
    [2023, '2023-01-01', '2023-12-31', 2],
  ]);
  assert.deepEqual(yearRows(visits, day('2023-03-04'), real), []);
  assert.deepEqual(yearRows([], Infinity, real), []);
});

test('a rank on the day a result was set leaves the own better result of that day out', () => {
  // 17.18 with one person ahead - who is the competitor, with the 16.86 of a later round that day.
  assert.equal(ownRank({ better: 1 }, 1718, 1686), 1);
  assert.equal(ownRank({ better: 1 }, 1718, 1718), 2);
  assert.equal(ownRank({ better: 0 }, 1718, 1718), 1);
  assert.equal(ownRank({ better: 41 }, 1718, 0), 42);
});

test('a rank as a share is rounded up', () => {
  assert.equal(shareText(7041, 293383), '2.4%');
  assert.equal(shareText(1, 293383), '0.1%');
  assert.equal(shareText(29338, 293383), '10%');
  assert.equal(shareText(29339, 293383), '11%');
  // Exact tenths and whole percents stay what they are.
  assert.equal(shareText(11, 1000), '1.1%');
  assert.equal(shareText(3, 1000), '0.3%');
  assert.equal(shareText(99, 1000), '9.9%');
  assert.equal(shareText(100, 1000), '10%');
  assert.equal(shareText(7, 100), '7.0%');
  assert.equal(shareText(1, 2), '50%');
  assert.equal(shareText(1, 3), '34%');
  assert.equal(shareText(1, 1), '100%');
  assert.equal(shareText(293383, 293383), '100%');
  assert.equal(shareText(5, 4), '100%');
  assert.equal(shareText(1, 0), '');
  assert.equal(shareText(0, 1000), '');
});

test('an improvement as a part of the old result', () => {
  assert.equal(improvedText(improved(3154, 3063)), '2.9%');
  assert.equal(improvedText(improved(1000, 768)), '23.2%');
  assert.equal(improved(1000, 750), 0.25);
  assert.equal(improvedText(0.5), '50.0%');
  // Too small to print as a tenth of a percent.
  assert.equal(improvedText(improved(100000, 99999)), 'under 0.1%');
  assert.equal(improvedText(improved(100000, 99951)), 'under 0.1%');
  assert.equal(improvedText(improved(100000, 99949)), '0.1%');
  // No result on one side: nothing to compare.
  assert.equal(improved(0, 500), null);
  assert.equal(improved(500, -1), null);
  assert.equal(improved(500, 0), null);
  assert.equal(improvedText(null), '');
});
