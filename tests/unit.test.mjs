// Unit tests of the pure helper modules. Run with:  node --test tests/unit.test.mjs
//
// This file is plain ASCII on purpose: characters outside ASCII are built from their code points
// (see `ch` below), so no editor or tool can change them by accident.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { formatCentiseconds, formatSeconds, decodeMulti, formatResult, formatAttempts, describeChange } from '../js/core/format.js';
import {
  isoToDay, dayToISO, readTypedDate, addMonths, addStep, startOfYear, yearOf, wholeYears,
  formatLong, formatDate, formatMedium, formatMonth, formatRange,
} from '../js/core/dates.js';
import {
  countThrough, lowerBound, prepareFile, rankingAt, buildTimeline, timelineOf, timelineIndexAt, nextChangeAfter,
} from '../js/core/engine.js';
import {
  recordProgression, reignsOf, daysAtNumberOne, staysInTopN, daysInTopN, sharingTheLead, longestGap, countryBreakdown,
  regionKeysOfCountry, recordsAt,
} from '../js/core/stats.js';
import {
  fold, queryWords, ordinal, splitName, number, plural, people, peopleHave, mostDays, countriesOfLanguages,
  nounFor, keyLinks, countriesTitle, percent, nth, topHint, topCorrected, longerListFailed, sharedLastPlace, shortList, listNote,
} from '../js/core/text.js';
import { secondsLabel, timeTicks, fallbackTimeTicks, linearTicks } from '../js/core/axis.js';
import {
  VIEWS, SORTS, COMPARES, MAX_QUERY, MAX_RESULT, PARAMS, cutQuery, readParams, writeParams, kindFor, saveState, readSaved,
} from '../js/core/url.js';

const ch = (...codePoints) => String.fromCodePoint(...codePoints);

test('times are formatted like on the WCA site', () => {
  assert.equal(formatCentiseconds(349), '3.49');
  assert.equal(formatCentiseconds(49), '0.49');
  assert.equal(formatCentiseconds(5999), '59.99');
  assert.equal(formatCentiseconds(6000), '1:00.00');
  assert.equal(formatCentiseconds(8653), '1:26.53');
  assert.equal(formatCentiseconds(360000), '1:00:00.00');
  assert.equal(formatCentiseconds(372412), '1:02:04.12');
  assert.equal(formatSeconds(3467), '57:47');
  assert.equal(formatSeconds(3600), '1:00:00');
  assert.equal(formatSeconds(59), '0:59');
});

test('multi-blind values decode in both encodings', () => {
  // new style 0DDTTTTTMM: 62/65 in 57:47 -> difference 59 -> DD 40, missed 3
  assert.deepEqual(decodeMulti(400346703), { solved: 62, attempted: 65, missed: 3, points: 59, seconds: 3467 });
  assert.equal(formatResult(400346703, 'multi', 'single'), '62/65 57:47');
  // a clean 2/2 in 1:30 -> difference 2 -> DD 97
  assert.equal(formatResult(970009000, 'multi', 'single'), '2/2 1:30');
  // unknown time
  assert.equal(formatResult(979999900, 'multi', 'single'), '2/2');
  // old style 1SSAATTTTT: 24/24 in 2:15:00 -> SS 75, AA 24
  assert.deepEqual(decodeMulti(1752408100), { solved: 24, attempted: 24, missed: 0, points: 24, seconds: 8100 });
  assert.equal(formatResult(1752408100, 'multi', 'single'), '24/24 2:15:00');
  // old style, 3 of 5
  assert.equal(formatResult(1960501200, 'multi', 'single'), '3/5 20:00');
  // Ten or more cubes missed, and a time of five digits, in both encodings: 33/50 in 6:03:13, 24/24 in 3:25:45.
  assert.deepEqual(decodeMulti(832179317), { solved: 33, attempted: 50, missed: 17, points: 16, seconds: 21793 });
  assert.equal(formatResult(832179317, 'multi', 'single'), '33/50 6:03:13');
  assert.deepEqual(decodeMulti(1752412345), { solved: 24, attempted: 24, missed: 0, points: 24, seconds: 12345 });
});

test('other result formats', () => {
  assert.equal(formatResult(16, 'number', 'single'), '16');
  assert.equal(formatResult(2033, 'number', 'average'), '20.33');
  assert.equal(formatResult(2000, 'number', 'average'), '20.00');
  assert.equal(formatResult(-1, 'time', 'single'), 'DNF');
  assert.equal(formatResult(-2, 'time', 'single'), 'DNS');
  assert.equal(formatResult(0, 'time', 'single'), '');
  assert.equal(formatResult(713, 'time', 'average'), '7.13');
});

test('solves of an average: best and worst of five are marked', () => {
  const ao5 = formatAttempts([598, 447, 611, 503, 592], 'time');
  assert.deepEqual(ao5.map((a) => a.text), ['5.98', '4.47', '6.11', '5.03', '5.92']);
  assert.deepEqual(ao5.map((a) => a.dropped), [false, true, true, false, false]);
  const withDnf = formatAttempts([598, -1, 611, 503, 592], 'time');
  assert.deepEqual(withDnf.map((a) => a.text), ['5.98', 'DNF', '6.11', '5.03', '5.92']);
  assert.deepEqual(withDnf.map((a) => a.dropped), [false, true, false, true, false]);
  const allEqual = formatAttempts([500, 500, 500, 500, 500], 'time');
  assert.deepEqual(allEqual.map((a) => a.dropped), [true, false, false, false, true]);
  const mo3 = formatAttempts([24, 25, 22, 0, 0], 'number');
  assert.deepEqual(mo3, [{ text: '24', dropped: false }, { text: '25', dropped: false }, { text: '22', dropped: false }]);
  assert.deepEqual(formatAttempts(undefined, 'time'), []);
});

test('solves of an average: attempts that were not finished', () => {
  // A solve that was not started is the worst one, like a DNF.
  const withDns = formatAttempts([598, -2, 611, 503, 592], 'time');
  assert.deepEqual(withDns.map((a) => a.text), ['5.98', 'DNS', '6.11', '5.03', '5.92']);
  assert.deepEqual(withDns.map((a) => a.dropped), [false, true, false, true, false]);
  // Two DNFs: only one of them is dropped, the other one counts (and makes the average a DNF).
  const twoDnfs = formatAttempts([598, -1, 611, -1, 592], 'time');
  assert.deepEqual(twoDnfs.map((a) => a.text), ['5.98', 'DNF', '6.11', 'DNF', '5.92']);
  assert.deepEqual(twoDnfs.map((a) => a.dropped), [false, false, false, true, true]);
  // A mean of three has no dropped solves, whatever is in it.
  const mo3 = formatAttempts([24, -1, 22, 0, 0], 'number');
  assert.deepEqual(mo3, [{ text: '24', dropped: false }, { text: 'DNF', dropped: false }, { text: '22', dropped: false }]);
  assert.deepEqual(formatAttempts([], 'time'), []);
});

test('changes between two dates are described in words', () => {
  assert.deepEqual(describeChange(305, 313, 'time', 'single'), { text: '0.08 faster', better: true });
  assert.deepEqual(describeChange(6100, 5900, 'time', 'single'), { text: '2.00 slower', better: false });
  assert.deepEqual(describeChange(305, 305, 'time', 'single'), { text: 'unchanged', better: null });
  assert.deepEqual(describeChange(16, 17, 'number', 'single'), { text: '1 move fewer', better: true });
  assert.deepEqual(describeChange(18, 16, 'number', 'single'), { text: '2 moves more', better: false });
  assert.deepEqual(describeChange(2033, 2100, 'number', 'average'), { text: '0.67 moves fewer', better: true });
  assert.deepEqual(describeChange(2001, 2000, 'number', 'average'), { text: '0.01 moves more', better: false });    // never "0.01 move"
  assert.deepEqual(describeChange(400346703, 410346703, 'multi', 'single'), { text: '1 point more', better: true });
  assert.equal(describeChange(305, 0, 'time', 'single'), null);
  assert.equal(describeChange(0, 305, 'time', 'single'), null);
  assert.equal(describeChange(-1, 305, 'time', 'single'), null);
});

test('multi-blind changes: points, then time, then cubes missed', () => {
  // New style. 62/65 in 57:47 against 61/64 (one point fewer), and the other way round.
  assert.deepEqual(describeChange(410346703, 400346703, 'multi', 'single'), { text: '1 point fewer', better: false });
  assert.deepEqual(describeChange(380346703, 400346703, 'multi', 'single'), { text: '2 points more', better: true });
  // The same points: the time decides (57:47 against 58:20).
  assert.deepEqual(describeChange(400346703, 400350003, 'multi', 'single'), { text: '0:33 faster', better: true });
  assert.deepEqual(describeChange(400350003, 400346703, 'multi', 'single'), { text: '0:33 slower', better: false });
  // The same points and time: fewer cubes missed ranks higher (62/65 against 63/67).
  assert.deepEqual(describeChange(400346703, 400346704, 'multi', 'single'), { text: '1 cube fewer missed', better: true });
  assert.deepEqual(describeChange(400346705, 400346703, 'multi', 'single'), { text: '2 cubes more missed', better: false });
  // Unknown times cannot be compared, the cubes missed still can.
  assert.deepEqual(describeChange(979999900, 979999901, 'multi', 'single'), { text: '1 cube fewer missed', better: true });
  // One time known and one unknown (4/4 without a time against 5/6 in 1:00:00, both 4 points): the WCA ranks the
  // known time higher, so "1 cube fewer missed" would be said of the result that ranks lower. Nothing is said.
  assert.equal(describeChange(959999900, 950360001, 'multi', 'single'), null);
  assert.equal(describeChange(950360001, 959999900, 'multi', 'single'), null);
  assert.deepEqual(describeChange(400346703, 400346703, 'multi', 'single'), { text: 'unchanged', better: null });

  // Old style (until 2008): cubes solved, then fewer cubes attempted, then the time.
  assert.deepEqual(describeChange(1950501200, 1960501200, 'multi', 'single'), { text: '1 cube more', better: true });      // 4/5 against 3/5
  assert.deepEqual(describeChange(1960501200, 1940501200, 'multi', 'single'), { text: '2 cubes fewer', better: false });  // 3/5 against 5/5
  assert.deepEqual(describeChange(1960401200, 1960501200, 'multi', 'single'), { text: '1 cube fewer attempted', better: true });   // 3/4 against 3/5
  assert.deepEqual(describeChange(1960501200, 1960401200, 'multi', 'single'), { text: '1 cube more attempted', better: false });
  assert.deepEqual(describeChange(1960501200, 1960501300, 'multi', 'single'), { text: '1:40 faster', better: true });
  assert.deepEqual(describeChange(1960501200, 1960501200, 'multi', 'single'), { text: 'unchanged', better: null });

  // An old-style and a new-style result have no common measure.
  assert.equal(describeChange(400346703, 1752408100, 'multi', 'single'), null);
  assert.equal(describeChange(1752408100, 400346703, 'multi', 'single'), null);
  assert.equal(describeChange(400346703, 0, 'multi', 'single'), null);
});

test('day numbers and calendar arithmetic', () => {
  assert.equal(isoToDay('1970-01-01'), 0);
  assert.equal(isoToDay('1982-06-05'), 4538);
  assert.equal(dayToISO(4538), '1982-06-05');
  assert.equal(dayToISO(20793), '2026-12-06');
  assert.equal(isoToDay(dayToISO(12345)), 12345);
  assert.equal(isoToDay('2015-02-30'), null);
  assert.equal(isoToDay('2015-2-3'), null);
  assert.equal(isoToDay(''), null);
  assert.equal(isoToDay('0001-01-01'), null);
  assert.equal(isoToDay(null), null);
  assert.equal(dayToISO(addMonths(isoToDay('2015-01-31'), 1)), '2015-02-28');
  assert.equal(dayToISO(addMonths(isoToDay('2016-01-31'), 1)), '2016-02-29');
  assert.equal(dayToISO(addMonths(isoToDay('2016-02-29'), 12)), '2017-02-28');
  assert.equal(dayToISO(addMonths(isoToDay('2015-03-14'), -3)), '2014-12-14');
  assert.equal(dayToISO(addMonths(isoToDay('2015-12-31'), 2)), '2016-02-29');
  assert.equal(dayToISO(addStep(isoToDay('2015-03-14'), 'day', -1)), '2015-03-13');
  assert.equal(dayToISO(addStep(isoToDay('2015-03-14'), 'week', 1)), '2015-03-21');
  assert.equal(dayToISO(addStep(isoToDay('2015-03-14'), 'month', 1)), '2015-04-14');
  assert.equal(dayToISO(addStep(isoToDay('2015-03-14'), 'year', -1)), '2014-03-14');
  assert.equal(dayToISO(startOfYear(2003)), '2003-01-01');
  assert.equal(yearOf(isoToDay('2003-12-31')), 2003);
  assert.equal(yearOf(isoToDay('2004-01-01')), 2004);             // also west of Greenwich, where local time is still in 2003
  assert.equal(isoToDay(' 2015-03-14 '), 16508);                  // spaces around a date do not matter
  assert.equal(dayToISO(addStep(isoToDay('2015-03-31'), 'month', -1)), '2015-02-28');
  assert.equal(dayToISO(addStep(isoToDay('2015-03-14'), 'month', -1)), '2015-02-14');
});

test('whole calendar years between two days', () => {
  const years = (from, to) => wholeYears(isoToDay(from), isoToDay(to));
  // As birthdays are counted: the year is full on the same day of the same month.
  assert.equal(years('1982-08-24', '2003-08-24'), 21);            // 7,670 days: a division by 365.25 says 20
  assert.equal(years('1982-08-24', '2003-08-23'), 20);
  assert.equal(years('1982-06-05', '2003-08-24'), 21);
  assert.equal(years('1982-01-01', '1992-01-01'), 10);            // 3,652 days
  assert.equal(years('1982-01-02', '1992-01-01'), 9);             // 3,651 days: more than ten times 365, but not ten years
  assert.equal(years('2012-08-19', '2022-09-25'), 10);
  assert.equal(years('2015-03-14', '2016-03-13'), 0);
  assert.equal(years('2015-03-14', '2016-03-14'), 1);
  // From a leap day the year is full on the last day of February.
  assert.equal(years('2016-02-29', '2017-02-27'), 0);
  assert.equal(years('2016-02-29', '2017-02-28'), 1);
  assert.equal(years('2016-02-29', '2020-02-28'), 3);
  assert.equal(years('2016-02-29', '2020-02-29'), 4);
  // The same day, and a day that is not later: no years.
  assert.equal(years('2015-03-14', '2015-03-14'), 0);
  assert.equal(years('2015-03-14', '2014-03-14'), 0);
  assert.equal(years('2015-03-14', '1982-06-05'), 0);
  // It agrees with the calendar on every pair of days of a few years.
  for (let from = isoToDay('1999-12-25'); from <= isoToDay('2001-03-05'); from += 13) {
    for (let to = from; to <= from + 1500; to++) {
      const [a, b] = [dayToISO(from), dayToISO(to)];
      const expected = Number(b.slice(0, 4)) - Number(a.slice(0, 4)) - (b.slice(5) < a.slice(5) ? 1 : 0);
      assert.equal(wholeYears(from, to), expected, `${a} to ${b}`);
    }
  }
});

test('a date that is being typed is only taken over when it is real and reachable', () => {
  const minDay = isoToDay('1982-01-01');
  const maxDay = isoToDay('2026-12-06');
  assert.deepEqual(readTypedDate('2015-03-14', minDay, maxDay), { day: isoToDay('2015-03-14') });
  assert.deepEqual(readTypedDate('1982-01-01', minDay, maxDay), { day: minDay });
  assert.deepEqual(readTypedDate('2026-12-06', minDay, maxDay), { day: maxDay });
  // On the way to "2015" a date field reports the years 2, 20 and 201: nothing to act on.
  assert.deepEqual(readTypedDate('0002-03-14', minDay, maxDay), {});
  assert.deepEqual(readTypedDate('0201-03-14', minDay, maxDay), {});
  assert.deepEqual(readTypedDate('', minDay, maxDay), {});
  assert.deepEqual(readTypedDate('2015-02-30', minDay, maxDay), {});
  assert.deepEqual(readTypedDate(null, minDay, maxDay), {});
  // A real date that cannot be shown settles on the nearest day that can - but only once the field is left.
  assert.deepEqual(readTypedDate('1950-06-01', minDay, maxDay), { settle: minDay });
  assert.deepEqual(readTypedDate('2026-12-07', minDay, maxDay), { settle: maxDay });
  assert.deepEqual(readTypedDate('9999-12-31', minDay, maxDay), { settle: maxDay });
});

test('dates are written out without the time zone shifting the day', () => {
  // Depending on the reader's language the page writes "Mar 14, 2015" or "14 Mar 2015"; both are fine.
  // Browsers put narrow or non-breaking spaces into dates, so white space is normalised first.
  const tidy = (text) => text.replace(/\s+/g, ' ');
  const day = isoToDay('2015-03-14');
  assert.match(tidy(formatMedium(day)), /^(Mar 14, 2015|14 Mar 2015)$/);
  assert.match(tidy(formatDate(day)), /^(March 14, 2015|14 March 2015)$/);
  assert.match(tidy(formatLong(day)), /^Saturday,? (March 14, 2015|14 March 2015)$/);
  assert.match(tidy(formatMonth(day)), /^Mar 2015$/);
  // Day 0 is 1 January 1970 everywhere, also west of Greenwich where a careless program says 31 December 1969.
  // (Some kinds of English write a day of one digit with a zero in front: "01 Jan 1970" in South Africa.)
  assert.match(tidy(formatMedium(0)), /^(Jan 1, 1970|0?1 Jan 1970)$/);
  assert.match(tidy(formatMedium(isoToDay('2024-02-29'))), /^(Feb 29, 2024|29 Feb 2024)$/);
  assert.match(tidy(formatLong(isoToDay('1982-06-05'))), /^Saturday,? (June 5, 1982|5 June 1982)$/);

  // A competition of several days; one of a single day is just that day.
  assert.equal(formatRange(day, day), formatMedium(day));
  const weekend = tidy(formatRange(day - 1, day + 1));
  assert.match(weekend, /13\D+15/);
  assert.match(weekend, /Mar/);
  assert.match(weekend, /2015/);
  const acrossMonths = tidy(formatRange(isoToDay('2015-02-27'), isoToDay('2015-03-01')));
  assert.match(acrossMonths, /Feb/);
  assert.match(acrossMonths, /Mar/);
  assert.match(acrossMonths, /27/);
});

// A tiny hand-made event: 4 people, top 2.
//   day 10: A 1000, B 1200            -> A, B
//   day 20: C 1100                    -> A, C      (B drops out)
//   day 30: B 1100 (ties C)           -> A, B=C    (three rows: tie at the last place)
//   day 40: D 900                     -> D, A
function tinyEvent() {
  return prepareFile({
    schema: 2,
    event: 'tiny',
    region: 'world',
    markers: ['', 'WR'],
    countries: ['X'],
    persons: [['A', 'Ann'], ['B', 'Bob'], ['C', 'Cat'], ['D', 'Dan']],
    comps: [['c10', 'Ten', 10, 10], ['c20', 'Twenty', 19, 20], ['c30', 'Thirty', 30, 30], ['c40', 'Forty', 40, 40]],
    single: { p: [0, 1, 2, 1, 3], v: [1000, 1200, 1100, 1100, 900], c: [0, 0, 1, 2, 3], k: [0, 0, 0, 0, 0], m: [1, 0, 0, 0, 1] },
    average: null,
  });
}

test('rankings are rebuilt for any day, with shared places', () => {
  const event = tinyEvent();
  const table = event.single;
  const names = (day) => rankingAt(table, 4, day, 2).map(({ rank, row, tied }) => `${rank}${tied ? '=' : ''} ${event.persons[table.p[row]][0]}`);
  assert.deepEqual(names(9), []);
  assert.deepEqual(names(10), ['1 A', '2 B']);
  assert.deepEqual(names(19), ['1 A', '2 B']);
  assert.deepEqual(names(20), ['1 A', '2 C']);
  assert.deepEqual(names(35), ['1 A', '2= C', '2= B']);
  assert.deepEqual(names(40), ['1 D', '2 A']);
  assert.deepEqual(names(99999), ['1 D', '2 A']);
  assert.deepEqual(rankingAt(null, 4, 40, 2), []);
  assert.equal(countThrough(table.d, 9), 0);
  assert.equal(countThrough(table.d, 20), 3);
  assert.equal(countThrough(table.d, 1e9), 5);
});

test('the timeline follows both ends of the ranking', () => {
  const event = tinyEvent();
  const timeline = buildTimeline(event.single, 2);
  assert.deepEqual(timeline.days, [10, 20, 40]);          // day 30 changes nothing visible
  assert.deepEqual(timeline.best, [1000, 1000, 900]);
  assert.deepEqual(timeline.cutoff, [1200, 1100, 1000]);
  assert.deepEqual(timeline.size, [2, 2, 2]);
  assert.equal(timelineIndexAt(timeline, 9), -1);
  assert.equal(timelineIndexAt(timeline, 10), 0);
  assert.equal(timelineIndexAt(timeline, 39), 1);
  assert.equal(timelineIndexAt(timeline, 40), 2);
  const wide = buildTimeline(event.single, 100);
  assert.deepEqual(wide.days, [10, 20, 30, 40]);
  assert.deepEqual(wide.size, [2, 3, 3, 4]);              // places fill up as people appear
  assert.deepEqual(wide.cutoff, [1200, 1200, 1100, 1100]);
  assert.deepEqual(buildTimeline(null, 100), { days: [], best: [], cutoff: [], size: [] });
});

test('playback knows the next day on which one of several tables changes', () => {
  const table = tinyEvent().single;             // rows on days 10, 10, 20, 30, 40
  const other = { n: 3, d: Int32Array.from([5, 25, 60]) };
  assert.equal(nextChangeAfter([table], 0, 100), 10);
  assert.equal(nextChangeAfter([table], 9, 100), 10);
  assert.equal(nextChangeAfter([table], 10, 100), 20);          // the day itself has already happened
  assert.equal(nextChangeAfter([table], 39, 100), 40);
  assert.equal(nextChangeAfter([table], 40, 100), 100);         // nothing more to come: the last day
  assert.equal(nextChangeAfter([table], 1000, 100), 100);
  // Several tables: whichever changes first.
  assert.equal(nextChangeAfter([table, other], 0, 100), 5);
  assert.equal(nextChangeAfter([other, table], 5, 100), 10);
  assert.equal(nextChangeAfter([table, other], 20, 100), 25);
  assert.equal(nextChangeAfter([table, other], 40, 100), 60);
  assert.equal(nextChangeAfter([table, other], 60, 100), 100);
  // A change after the last day does not count, and neither does a table that is missing or empty.
  assert.equal(nextChangeAfter([other], 25, 50), 50);
  assert.equal(nextChangeAfter([null, table, undefined], 20, 100), 30);
  assert.equal(nextChangeAfter([{ n: 0, d: new Int32Array(0) }], 0, 100), 100);
  assert.equal(nextChangeAfter([], 0, 100), 100);
});

// The smallest file there is: one person, one competition, one result.
const smallFile = (changes = {}, single = {}) => ({
  schema: 2,
  event: 'x',
  countries: ['X'],
  markers: [''],
  persons: [['A', 'Ann']],
  comps: [['a', 'A', 5, 5]],
  single: { p: [0], v: [5], c: [0], k: [0], m: [0], ...single },
  average: null,
  ...changes,
});

test('broken data files are rejected', () => {
  assert.throws(() => prepareFile(null));
  assert.throws(() => prepareFile({ schema: 99, persons: [], comps: [] }));
  assert.throws(() => prepareFile({ schema: 1, event: 'x', persons: [], comps: [], single: null, average: null }), /schema/);
  assert.throws(() => prepareFile(smallFile({ comps: [['a', 'A', 5, 5], ['b', 'B', 3, 3]] }, { p: [0, 0], v: [5, 4], c: [0, 1], k: [0, 0], m: [0, 0] })),
    /chronological/);
  assert.throws(() => prepareFile(smallFile({}, { v: [5, 4] })), /malformed/);
  assert.throws(() => prepareFile(smallFile({}, { p: 'none' })), /malformed/);
  assert.throws(() => prepareFile(smallFile({ countries: 'X' })), /layout/);
  assert.throws(() => prepareFile(smallFile({ markers: 7 })), /layout/);
  assert.throws(() => prepareFile(smallFile({ persons: 'A' })), /layout/);
  assert.equal(prepareFile({ schema: 2, event: 'x', region: 'PL', persons: [], comps: [], single: null, average: null }).region, 'PL');
});

test('every row of a data file has to lead somewhere', () => {
  const good = prepareFile(smallFile());
  assert.equal(good.single.n, 1);
  assert.equal(good.single.d[0], 5);
  assert.equal(good.average, null);
  assert.equal(good.region, 'world');
  // An index that points outside its list would make a result vanish from the table but not from the chart.
  assert.throws(() => prepareFile(smallFile({}, { p: [1] })), /unknown person/);
  assert.throws(() => prepareFile(smallFile({}, { p: [-1] })), /unknown person/);
  assert.throws(() => prepareFile(smallFile({}, { k: [3] })), /unknown country/);
  assert.throws(() => prepareFile(smallFile({}, { m: [2] })), /unknown record marker/);
  assert.throws(() => prepareFile(smallFile({}, { c: [7] })), /unknown competition/);
  assert.throws(() => prepareFile(smallFile({}, { c: [0.5] })), /unknown competition/);
  assert.throws(() => prepareFile(smallFile({ comps: [['a', 'A', 5, 'soon']] })), /unknown competition/);
  // Only real results are stored: no DNF, no "no result", nothing that is not a number.
  assert.throws(() => prepareFile(smallFile({}, { v: [0] })), /no valid result/);
  assert.throws(() => prepareFile(smallFile({}, { v: [-1] })), /no valid result/);
  assert.throws(() => prepareFile(smallFile({}, { v: ['5'] })), /no valid result/);
  assert.throws(() => prepareFile(smallFile({}, { v: [null] })), /no valid result/);
  // The solves behind the averages are optional, but when they are there they cover every row.
  assert.throws(() => prepareFile(smallFile({}, { a: [] })), /malformed/);
  assert.throws(() => prepareFile(smallFile({}, { a: 'none' })), /malformed/);
  const withSolves = prepareFile(smallFile({ average: { p: [0], v: [600], c: [0], k: [0], m: [0], a: [[598, 447, 611, 503, 592]] } }));
  assert.deepEqual(withSolves.average.a, [[598, 447, 611, 503, 592]]);
  assert.equal(prepareFile(smallFile()).single.a, null);
});

// A slightly longer story for the record statistics (people A-E, countries X, Y and Z):
//   day 10: A 1000 (X), B 1200 (Y)     A is number one
//   day 20: C 1000 (Y)                 C equals the record: A and C share it
//   day 30: B 950 (Y), D 950 (X)       B and D beat it on the same day
//   day 40: B 900 (Y)                  B improves the record: B stays, D is out
//   day 50: E 980 (Z)                  nowhere near the record
//   day 60: A 900 (X)                  A equals the record again
function recordStory() {
  return prepareFile({
    schema: 2,
    event: 'story',
    region: 'world',
    markers: [''],
    countries: ['X', 'Y', 'Z'],
    persons: [['A', 'Ann'], ['B', 'Bob'], ['C', 'Cat'], ['D', 'Dan'], ['E', 'Eve']],
    comps: [['c10', 'Ten', 10, 10], ['c20', 'Twenty', 20, 20], ['c30', 'Thirty', 30, 30], ['c40', 'Forty', 40, 40],
      ['c50', 'Fifty', 50, 50], ['c60', 'Sixty', 60, 60]],
    single: {
      p: [0, 1, 2, 1, 3, 1, 4, 0],
      v: [1000, 1200, 1000, 950, 950, 900, 980, 900],
      c: [0, 0, 1, 2, 2, 3, 4, 5],
      k: [0, 1, 1, 1, 0, 1, 2, 0],
      m: [0, 0, 0, 0, 0, 0, 0, 0],
    },
    average: null,
  });
}

test('record history: records set, shared and equalled', () => {
  const table = recordStory().single;
  assert.deepEqual(recordProgression(table), [
    { day: 10, value: 1000, rows: [0], tie: false },
    { day: 20, value: 1000, rows: [2], tie: true },
    { day: 30, value: 950, rows: [3, 4], tie: false },
    { day: 40, value: 900, rows: [5], tie: false },
    { day: 60, value: 900, rows: [7], tie: true },
  ]);
  assert.deepEqual(recordProgression(table, 29).map((step) => step.day), [10, 20]);
  assert.deepEqual(recordProgression(table, 9), []);
  assert.deepEqual(recordProgression(null), []);
});

test('reigns: who was number one, and for how long', () => {
  const table = recordStory().single;
  assert.deepEqual(reignsOf(table), [
    { person: 0, start: 10, end: 30, row: 0, records: 1 },
    { person: 2, start: 20, end: 30, row: 2, records: 1 },
    { person: 1, start: 30, end: null, row: 5, records: 2 },      // improved his own record on day 40
    { person: 3, start: 30, end: 40, row: 4, records: 1 },
    { person: 0, start: 60, end: null, row: 7, records: 1 },
  ]);

  const board = daysAtNumberOne(table, 70);
  assert.deepEqual(board.map((entry) => [entry.person, entry.days, entry.reigns, entry.longest, entry.first, entry.last, entry.current]), [
    [1, 40, 1, 40, 30, null, true],
    [0, 30, 2, 20, 10, null, true],
    [2, 10, 1, 10, 20, 30, false],
    [3, 10, 1, 10, 30, 40, false],
  ]);
  assert.equal(board[0].row, 5);
  assert.equal(board[1].row, 7);

  // Looking back from day 35: A and C have lost it, B and D share it since day 30.
  assert.deepEqual(daysAtNumberOne(table, 35).map((entry) => [entry.person, entry.days, entry.current]), [
    [0, 20, false], [2, 10, false], [1, 5, true], [3, 5, true],
  ]);
  assert.deepEqual(daysAtNumberOne(table, 9), []);
  assert.deepEqual(daysAtNumberOne(table, 10).map((entry) => [entry.person, entry.days]), [[0, 0]]);

  // People with the same number of days: whoever got there first comes first (here that is not the order of the people).
  const relay = prepareFile({
    schema: 2, event: 'relay', markers: [''], countries: ['X'], persons: [['A', 'Ann'], ['B', 'Bob'], ['C', 'Cat']],
    comps: [['c10', 'Ten', 10, 10], ['c20', 'Twenty', 20, 20], ['c30', 'Thirty', 30, 30]],
    single: { p: [1, 0, 2], v: [1000, 900, 800], c: [0, 1, 2], k: [0, 0, 0], m: [0, 0, 0] },
    average: null,
  }).single;
  assert.deepEqual(daysAtNumberOne(relay, 30).map((entry) => [entry.person, entry.days, entry.first]), [[1, 10, 10], [0, 10, 20], [2, 0, 30]]);
});

test('how many share the most days', () => {
  assert.equal(sharingTheLead([]), 0);
  assert.equal(sharingTheLead([{ days: 5 }]), 1);
  assert.equal(sharingTheLead([{ days: 5 }, { days: 3 }, { days: 3 }]), 1);
  assert.equal(sharingTheLead([{ days: 5 }, { days: 5 }, { days: 3 }, { days: 3 }, { days: 3 }]), 2);
  assert.equal(sharingTheLead([{ days: 0 }, { days: 0 }, { days: 0 }]), 3);
  // On the boards themselves: B alone on day 70 of the record story, and the two who started the top 2 together.
  assert.equal(sharingTheLead(daysAtNumberOne(recordStory().single, 70)), 1);
  assert.equal(sharingTheLead(daysAtNumberOne(recordStory().single, 35)), 1);
  assert.equal(sharingTheLead(daysInTopN(stayStory().single, 10, 2)), 2);
  assert.equal(sharingTheLead(daysInTopN(stayStory().single, 80, 100)), 2);
  assert.equal(sharingTheLead(daysInTopN(stayStory().single, 80, 2)), 1);
});

// A story for the time spent on a list, here a top 2 (people A-E):
//   day 10: A 1000, B 1200    A first, B second
//   day 20: C 1100            C takes second place: B is off the list
//   day 30: D 1100            D equals C: they share second place, so three people are listed
//   day 40: B 900             B is back, as number one: A is second, C and D are off
//   day 50: E 950             E second: A is off
//   day 60: A 900             A is back and shares first place with B: E is off
//   day 70: B 850             B first, A second
function stayStory() {
  return prepareFile({
    schema: 2,
    event: 'stays',
    region: 'world',
    markers: [''],
    countries: ['X'],
    persons: [['A', 'Ann'], ['B', 'Bob'], ['C', 'Cat'], ['D', 'Dan'], ['E', 'Eve']],
    comps: [['c10', 'Ten', 10, 10], ['c20', 'Twenty', 20, 20], ['c30', 'Thirty', 30, 30], ['c40', 'Forty', 40, 40],
      ['c50', 'Fifty', 50, 50], ['c60', 'Sixty', 60, 60], ['c70', 'Seventy', 70, 70]],
    single: {
      p: [0, 1, 2, 3, 1, 4, 0, 1],
      v: [1000, 1200, 1100, 1100, 900, 950, 900, 850],
      c: [0, 0, 1, 2, 3, 4, 5, 6],
      k: [0, 0, 0, 0, 0, 0, 0, 0],
      m: [0, 0, 0, 0, 0, 0, 0, 0],
    },
    average: null,
  });
}

test('stays in the top N: getting onto the list, dropping off it, coming back', () => {
  const table = stayStory().single;
  assert.deepEqual(staysInTopN(table, 2), [
    { person: 0, start: 10, end: 50, rows: [0], ranks: [1] },
    { person: 1, start: 10, end: 20, rows: [1], ranks: [2] },
    { person: 2, start: 20, end: 40, rows: [2], ranks: [2] },
    { person: 3, start: 30, end: 40, rows: [3], ranks: [2] },         // shared second place counts
    { person: 1, start: 40, end: null, rows: [4, 7], ranks: [1, 1] },
    { person: 4, start: 50, end: 60, rows: [5], ranks: [2] },
    { person: 0, start: 60, end: null, rows: [6], ranks: [1] },       // shares first place with B
  ]);
  // With room for everybody nobody ever leaves; the places are those at the end of the day of each result.
  assert.deepEqual(staysInTopN(table, 100), [
    { person: 0, start: 10, end: null, rows: [0, 6], ranks: [1, 1] },
    { person: 1, start: 10, end: null, rows: [1, 4, 7], ranks: [2, 1, 1] },
    { person: 2, start: 20, end: null, rows: [2], ranks: [2] },
    { person: 3, start: 30, end: null, rows: [3], ranks: [2] },
    { person: 4, start: 50, end: null, rows: [5], ranks: [2] },
  ]);
  // A top 1: only the record holders, and a shared record is a shared first place.
  assert.deepEqual(staysInTopN(table, 1).map((stay) => [stay.person, stay.start, stay.end]),
    [[0, 10, 40], [1, 40, null], [0, 60, 70]]);
  assert.deepEqual(staysInTopN(null, 2), []);
  assert.equal(lowerBound([1, 3, 3, 5], 3), 1);
  assert.equal(lowerBound([1, 3, 3, 5], 4), 3);
  assert.equal(lowerBound([1, 3, 3, 5], 9), 4);
  assert.equal(lowerBound([], 1), 0);

  // A result that never made the list (the build script keeps none, but nothing may break on one) begins no stay.
  const odd = prepareFile({
    schema: 2, event: 'odd', markers: [''], countries: ['X'], persons: [['A', 'Ann'], ['B', 'Bob']],
    comps: [['c10', 'Ten', 10, 10], ['c20', 'Twenty', 20, 20], ['c30', 'Thirty', 30, 30]],
    single: { p: [0, 1, 1], v: [1000, 1100, 900], c: [0, 1, 2], k: [0, 0, 0], m: [0, 0, 0] },
    average: null,
  }).single;
  assert.deepEqual(staysInTopN(odd, 1), [
    { person: 0, start: 10, end: 30, rows: [0], ranks: [1] },
    { person: 1, start: 30, end: null, rows: [2], ranks: [1] },
  ]);
  // Such a result does not stand in the way of the rows that follow it on the same day either:
  // a top 1 with A 1000 on day 10, and on day 20 first B 1100 (never listed), then C 900.
  const crowded = prepareFile({
    schema: 2, event: 'crowded', markers: [''], countries: ['X'], persons: [['A', 'Ann'], ['B', 'Bob'], ['C', 'Cat']],
    comps: [['c10', 'Ten', 10, 10], ['c20', 'Twenty', 20, 20]],
    single: { p: [0, 1, 2], v: [1000, 1100, 900], c: [0, 1, 1], k: [0, 0, 0], m: [0, 0, 0] },
    average: null,
  }).single;
  assert.deepEqual(staysInTopN(crowded, 1), [
    { person: 0, start: 10, end: 20, rows: [0], ranks: [1] },
    { person: 2, start: 20, end: null, rows: [2], ranks: [1] },
  ]);
  // Two rows of one person on one day (the later one is the better one) are one entry of that day:
  // the stay holds the row that counts at the end of the day, once.
  const twice = prepareFile({
    schema: 2, event: 'twice', markers: [''], countries: ['X'], persons: [['A', 'Ann'], ['B', 'Bob']],
    comps: [['c10', 'Ten', 10, 10]],
    single: { p: [0, 0, 1], v: [1000, 900, 950], c: [0, 0, 0], k: [0, 0, 0], m: [0, 0, 0] },
    average: null,
  }).single;
  assert.deepEqual(staysInTopN(twice, 2), [
    { person: 0, start: 10, end: null, rows: [1], ranks: [1] },
    { person: 1, start: 10, end: null, rows: [2], ranks: [2] },
  ]);
});

test('days in the top N per person, as of a day', () => {
  const table = stayStory().single;
  const columns = (entry) => [entry.person, entry.days, entry.stays, entry.longest, entry.first, entry.last, entry.current,
    entry.row, entry.bestRank, entry.bestDay];
  assert.deepEqual(daysInTopN(table, 80, 2).map(columns), [
    [0, 60, 2, 40, 10, null, true, 6, 1, 10],
    [1, 50, 2, 40, 10, null, true, 7, 1, 40],
    [2, 20, 1, 20, 20, 40, false, 2, 2, 20],
    [3, 10, 1, 10, 30, 40, false, 3, 2, 30],
    [4, 10, 1, 10, 50, 60, false, 5, 2, 50],
  ]);
  // Looking back from day 45: A is still in his first stay, B has just come back, E has no result yet.
  assert.deepEqual(daysInTopN(table, 45, 2).map(columns), [
    [0, 35, 1, 35, 10, null, true, 0, 1, 10],
    [2, 20, 1, 20, 20, 40, false, 2, 2, 20],
    [1, 15, 2, 10, 10, null, true, 4, 1, 40],
    [3, 10, 1, 10, 30, 40, false, 3, 2, 30],
  ]);
  // On the day somebody drops off they are off; on the day somebody gets on, that stay has lasted 0 days.
  assert.deepEqual(daysInTopN(table, 40, 2).map((entry) => [entry.person, entry.days, entry.current]),
    [[0, 30, true], [2, 20, false], [1, 10, true], [3, 10, false]]);
  assert.deepEqual(daysInTopN(table, 39, 2).map((entry) => [entry.person, entry.days, entry.current]),
    [[0, 29, true], [2, 19, true], [1, 10, false], [3, 9, true]]);
  assert.deepEqual(daysInTopN(table, 10, 2).map((entry) => [entry.person, entry.days, entry.current]), [[0, 0, true], [1, 0, true]]);
  assert.deepEqual(daysInTopN(table, 9, 2), []);
  assert.deepEqual(daysInTopN(null, 80, 2), []);
  // Another list length on the same table is another answer (the stays are remembered per table and length).
  // The best place has the day it was first reached: B is second on day 10 and first on day 40, within one stay.
  assert.deepEqual(daysInTopN(table, 80, 100).map((entry) => [entry.person, entry.days, entry.stays, entry.bestRank, entry.bestDay]),
    [[0, 70, 1, 1, 10], [1, 70, 1, 1, 40], [2, 60, 1, 2, 20], [3, 50, 1, 2, 30], [4, 30, 1, 2, 50]]);
  assert.deepEqual(daysInTopN(table, 80, 2).map((entry) => entry.days), [60, 50, 20, 10, 10]);
  // ... and on day 39 he has not been first yet.
  assert.deepEqual(daysInTopN(table, 39, 100).map((entry) => [entry.person, entry.bestRank, entry.bestDay]),
    [[0, 1, 10], [1, 2, 10], [2, 2, 20], [3, 2, 30]]);
});

test('the stays are worked out once per table and list length, whatever days are asked for', () => {
  const table = stayStory().single;
  // A table that counts how often its list of people is read: working out the stays reads it, looking a day up does not.
  let reads = 0;
  const counted = Object.create(table, { p: { get() { reads += 1; return table.p; } } });
  const answer = daysInTopN(counted, 80, 2);
  assert.deepEqual(answer.map((entry) => entry.days), [60, 50, 20, 10, 10]);
  const once = reads;
  assert.ok(once > 0);
  for (let day = 0; day <= 90; day++) daysInTopN(counted, day, 2);
  assert.equal(reads, once);
  assert.deepEqual(daysInTopN(counted, 80, 2), answer);
  // Another list length is worked out anew.
  assert.deepEqual(daysInTopN(counted, 80, 100).map((entry) => entry.days), [70, 70, 60, 50, 30]);
  assert.ok(reads > once);
});

test('the longest spell without a new result', () => {
  const table = stayStory().single;          // rows on days 10, 10, 20, 30, 40, 50, 60, 70
  assert.deepEqual(longestGap(table), { from: 10, to: 20, days: 10 });        // the first of several equal spells
  assert.equal(longestGap(table, 19), null);                                  // one day of results is no spell yet
  assert.equal(longestGap(table, 9), null);
  assert.equal(longestGap(null), null);
  const quiet = prepareFile({
    schema: 2, event: 'quiet', markers: [''], countries: ['X'], persons: [['A', 'Ann'], ['B', 'Bob'], ['C', 'Cat']],
    comps: [['first', 'First', 4538, 4538], ['second', 'Second', 12287, 12288], ['third', 'Third', 12336, 12336]],
    single: { p: [0, 1, 2], v: [2295, 2000, 1900], c: [0, 1, 2], k: [0, 0, 0], m: [0, 0, 0] },
    average: null,
  }).single;
  assert.deepEqual(longestGap(quiet), { from: 4538, to: 12288, days: 7750 });  // 1982 to 2003
  assert.equal(longestGap(quiet, 12287), null);                               // the spell is not over yet on that day
  assert.deepEqual(longestGap(quiet, 12288), { from: 4538, to: 12288, days: 7750 });

  // One result on each of the given days.
  const onDays = (days) => prepareFile({
    schema: 2, event: 'spells', markers: [''], countries: ['X'],
    persons: days.map((day) => [`P${day}`, `Person ${day}`]),
    comps: days.map((day) => [`c${day}`, `Day ${day}`, day, day]),
    single: { p: days.map((_, i) => i), v: days.map((_, i) => 1000 - i), c: days.map((_, i) => i), k: days.map(() => 0), m: days.map(() => 0) },
    average: null,
  }).single;
  // The longest spell, not the first one: 30 days, then 370, then 20.
  const uneven = onDays([100, 130, 500, 520]);
  assert.deepEqual(longestGap(uneven), { from: 130, to: 500, days: 370 });
  assert.deepEqual(longestGap(uneven, 499), { from: 100, to: 130, days: 30 });
  assert.deepEqual(longestGap(uneven, 500), { from: 130, to: 500, days: 370 });
  // A single day between two results is a spell as well.
  const next = onDays([100, 101]);
  assert.deepEqual(longestGap(next), { from: 100, to: 101, days: 1 });
  assert.equal(longestGap(next, 100), null);
});

test('days in the top N agree with a day-by-day count on random histories', () => {
  let seed = 20261206;
  const random = () => {          // a small repeatable generator (mulberry32)
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (limit) => Math.floor(random() * limit);
  const lastDay = 30;
  for (let round = 0; round < 60; round++) {
    const topN = 1 + whole(4);
    const personCount = 2 + whole(9);
    const results = [];             // every result there is: [day, person, value], few values so that ties are common
    for (let i = 0, count = 5 + whole(40); i < count; i++) results.push([1 + whole(lastDay), whole(personCount), 1 + whole(12)]);
    // The true list at the end of a day, from all results: Map(person -> place).
    const listOn = (day) => {
      const best = new Map();
      for (const [d, person, value] of results) {
        if (d <= day && !(best.get(person) <= value)) best.set(person, value);
      }
      const sorted = Array.from(best.values()).sort((a, b) => a - b);
      const last = sorted.length > topN ? sorted[topN - 1] : Infinity;
      return new Map(Array.from(best).filter(([, value]) => value <= last).map(([person, value]) => [person, 1 + sorted.indexOf(value)]));
    };
    // What the build script keeps: every personal best that was on the list at the end of its day.
    const p = [];
    const v = [];
    const c = [];
    const comps = [];
    const personalBest = new Map();
    for (let day = 1; day <= lastDay; day++) {
      const list = listOn(day);
      const improved = new Map();
      for (const [d, person, value] of results) {
        if (d === day && !(personalBest.get(person) <= value) && !(improved.get(person) <= value)) improved.set(person, value);
      }
      for (const [person, value] of improved) {
        personalBest.set(person, value);
        if (!list.has(person)) continue;
        p.push(person);
        v.push(value);
        c.push(comps.length);
      }
      comps.push([`c${day}`, `Day ${day}`, day, day]);
    }
    const file = prepareFile({
      schema: 2, event: 'random', markers: [''], countries: ['X'],
      persons: Array.from({ length: personCount }, (_, person) => [`P${person}`, `Person ${person}`]),
      comps,
      single: { p, v, c, k: p.map(() => 0), m: p.map(() => 0) },
      average: null,
    });
    for (let day = 0; day <= lastDay + 2; day++) {
      const expected = new Map();
      let before = new Map();
      for (let x = 1; x <= day; x++) {
        const list = listOn(x);
        for (const [person, place] of list) {
          let item = expected.get(person);
          if (!item) {
            item = { days: 0, stays: 0, longest: 0, run: 0, first: x, last: null, current: false, bestRank: Infinity, bestDay: null };
            expected.set(person, item);
          }
          if (!before.has(person)) {
            item.stays += 1;
            item.run = 0;
          }
          if (x < day) {                // the day that is looked at has not passed yet
            item.days += 1;
            item.run += 1;
            item.longest = Math.max(item.longest, item.run);
          }
          if (place < item.bestRank) {  // the first day on which they stood that high
            item.bestRank = place;
            item.bestDay = x;
          }
          item.last = null;
          item.current = true;
        }
        for (const person of before.keys()) {
          if (list.has(person)) continue;
          expected.get(person).last = x;
          expected.get(person).current = false;
        }
        before = list;
      }
      // In the order of the board: most days first, then whoever got onto the list first, then the order of the people.
      const want = Array.from(expected, ([person, item]) => [person, item.days, item.stays, item.longest, item.first, item.last, item.current,
        item.bestRank, item.bestDay])
        .sort((a, b) => b[1] - a[1] || a[4] - b[4] || a[0] - b[0]);
      const got = daysInTopN(file.single, day, topN)
        .map((entry) => [entry.person, entry.days, entry.stays, entry.longest, entry.first, entry.last, entry.current, entry.bestRank, entry.bestDay]);
      assert.deepEqual(got, want, `round ${round}, top ${topN}, day ${day}`);
      // The people on the list today are exactly those marked as current.
      const listed = rankingAt(file.single, personCount, day, topN).map((entry) => file.single.p[entry.row]).sort((a, b) => a - b);
      assert.deepEqual(got.filter((entry) => entry[6]).map((entry) => entry[0]).sort((a, b) => a - b), listed,
        `round ${round}, top ${topN}, day ${day}: current`);
    }
  }
});

// Tables as a build could have written them, and tables as no build would: `tidy` ones hold only results that
// improve their owner's best, the others anything at all (worse results, the same one twice, halves).
// The generator is seeded, so every run sees the same tables.
function madeUpTables(count, seed) {
  const random = () => {          // mulberry32, as above
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (limit) => Math.floor(random() * limit);
  const tables = [];
  for (let round = 0; round < count; round++) {
    const tidy = round % 3 !== 0;
    const personCount = 1 + whole(round % 5 === 0 ? 400 : 60);
    const rowCount = 1 + whole(round % 5 === 0 ? 1500 : 300);
    const spread = [5, 30, 400, 100000][whole(4)];        // few different values: many shared places
    const lastDay = 1 + whole(200);
    const days = Array.from({ length: rowCount }, () => 1 + whole(lastDay)).sort((a, b) => a - b);
    const bests = new Map();
    const p = [];
    const v = [];
    const d = [];
    for (const day of days) {
      const person = whole(personCount);
      let value = 1 + whole(spread);
      if (!tidy && whole(10) === 0) value += 0.5;
      if (tidy) {
        if (bests.get(person) <= value) continue;         // no improvement: the build keeps no such row
        bests.set(person, value);
      }
      p.push(person);
      v.push(value);
      d.push(day);
    }
    tables.push({ label: `table ${round} (${tidy ? 'tidy' : 'anything'}, ${p.length} rows)`, table: { n: p.length, p, v, d: Int32Array.from(d) } });
  }
  return tables;
}

test('the ranking comes out the same as from putting everybody in order', () => {
  // rankingAt as it was first written: everybody who has a result is sorted, and the list is read off the top.
  const sortingEverybody = (table, personCount, day, topN) => {
    const end = countThrough(table.d, day);
    const { p, v } = table;
    const latest = new Map();
    for (let i = 0; i < end; i++) latest.set(p[i], i);
    const rows = Array.from(latest.values()).sort((a, b) => v[a] - v[b] || a - b);
    const out = [];
    let rank = 0;
    let previous = null;
    for (let i = 0; i < rows.length; i++) {
      if (v[rows[i]] !== previous) {
        rank = i + 1;
        previous = v[rows[i]];
      }
      if (rank > topN) break;
      out.push({ rank, row: rows[i], tied: false });
    }
    for (let i = 1; i < out.length; i++) {
      if (out[i].rank === out[i - 1].rank) {
        out[i].tied = true;
        out[i - 1].tied = true;
      }
    }
    return out;
  };
  let lists = 0;
  let cut = 0;          // lists that leave somebody out: only there does the choice of rows matter
  let shared = 0;       // ... and those among them that end in a shared place
  for (const { label, table } of madeUpTables(120, 20261211)) {
    const personCount = Math.max(...table.p) + 1;
    const lastDay = table.d[table.n - 1];
    const everybody = new Set(table.p).size;
    for (const topN of [1, 2, 3, 5, 10, 25, 100, 250, 1000]) {
      for (const day of [0, 1, Math.floor(lastDay / 3), Math.floor(lastDay / 2), lastDay - 1, lastDay, lastDay + 5]) {
        const got = rankingAt(table, personCount, day, topN);
        assert.deepEqual(got, sortingEverybody(table, personCount, day, topN), `${label}, top ${topN}, day ${day}`);
        lists++;
        if (day >= lastDay && got.length < everybody) {
          cut++;
          if (got.length > topN) shared++;
        }
      }
    }
  }
  assert.ok(lists > 7000 && cut > 500 && shared > 100, `${lists} lists, ${cut} that leave somebody out, ${shared} of them with a shared last place`);
  // Sizes no page asks for are answered as before: nothing for none, and a broken number like the whole one below it.
  const story = tinyEvent();
  const count = story.persons.length;
  const day = story.single.d[story.single.n - 1];
  for (const topN of [0, -1, 1.5, 2.5, NaN, Infinity]) {
    assert.deepEqual(rankingAt(story.single, count, day, topN), sortingEverybody(story.single, count, day, topN), `top ${topN}`);
  }
});

test('the stays come out the same as from sorting the whole list anew for every day', () => {
  // staysInTopN as it was first written: plain and slow. The list is sorted again at the end of every day.
  const sortingEveryDay = (table, topN) => {
    const out = [];
    const { p, v, d, n } = table;
    const listed = new Map();
    const today = [];
    let i = 0;
    while (i < n) {
      const day = d[i];
      today.length = 0;
      for (; i < n && d[i] === day; i++) {
        let entry = listed.get(p[i]);
        if (!entry) {
          entry = { person: p[i], value: v[i], stay: null, row: i, day: null };
          listed.set(p[i], entry);
        }
        entry.value = v[i];
        entry.row = i;
        if (entry.day !== day) {
          entry.day = day;
          today.push(entry);
        }
      }
      const values = Array.from(listed.values(), (entry) => entry.value).sort((a, b) => a - b);
      const last = values.length > topN ? values[topN - 1] : Infinity;
      if (last !== Infinity) {
        for (const entry of listed.values()) {
          if (entry.value <= last) continue;
          if (entry.stay) entry.stay.end = day;
          listed.delete(entry.person);
        }
      }
      for (const entry of today) {
        if (entry.value > last) continue;
        if (!entry.stay) {
          entry.stay = { person: entry.person, start: day, end: null, rows: [], ranks: [] };
          out.push(entry.stay);
        }
        entry.stay.rows.push(entry.row);
        entry.stay.ranks.push(lowerBound(values, entry.value) + 1);
      }
    }
    return out;
  };
  let stays = 0;
  let ended = 0;
  for (const { label, table } of madeUpTables(120, 20261209)) {
    for (const topN of [1, 2, 3, 5, 10, 25, 100, 250, 1000]) {
      const got = staysInTopN(table, topN);
      assert.deepEqual(got, sortingEveryDay(table, topN), `${label}, top ${topN}`);
      stays += got.length;
      ended += got.filter((stay) => stay.end !== null).length;
    }
  }
  // The tables have to be worth the comparison: plenty of stays, and plenty of people who dropped off a list.
  assert.ok(stays > 20000 && ended > 5000, `${stays} stays, ${ended} of them ended`);
  for (const story of [stayStory().single, tinyEvent().single]) {
    for (const topN of [1, 2, 3, 100]) assert.deepEqual(staysInTopN(story, topN), sortingEveryDay(story, topN));
  }
});

test('the timeline comes out the same as from keeping everybody in order', () => {
  // buildTimeline as it was first written: everybody's best in one sorted list, from which both ends are read.
  const keepingOrder = (table, topN) => {
    const days = [];
    const best = [];
    const cutoff = [];
    const size = [];
    const { p, v, d, n } = table;
    const sorted = [];
    const current = new Map();
    let i = 0;
    while (i < n) {
      const day = d[i];
      while (i < n && d[i] === day) {
        const old = current.get(p[i]);
        if (old !== undefined) sorted.splice(lowerBound(sorted, old), 1);
        sorted.splice(lowerBound(sorted, v[i]), 0, v[i]);
        current.set(p[i], v[i]);
        i++;
      }
      const filled = Math.min(topN, sorted.length);
      const last = days.length - 1;
      if (last >= 0 && best[last] === sorted[0] && cutoff[last] === sorted[filled - 1] && size[last] === filled) continue;
      days.push(day);
      best.push(sorted[0]);
      cutoff.push(sorted[filled - 1]);
      size.push(filled);
    }
    return { days, best, cutoff, size };
  };
  let entries = 0;
  let full = 0;
  for (const { label, table } of madeUpTables(120, 20261210)) {
    for (const topN of [1, 2, 3, 5, 10, 25, 100, 250, 1000]) {
      const got = buildTimeline(table, topN);
      assert.deepEqual(got, keepingOrder(table, topN), `${label}, top ${topN}`);
      entries += got.days.length;
      full += got.size.filter((filled) => filled === topN).length;
    }
  }
  assert.ok(entries > 20000 && full > 5000, `${entries} entries, ${full} of them with a full list`);
  for (const story of [stayStory().single, tinyEvent().single]) {
    for (const topN of [1, 2, 3, 100]) assert.deepEqual(buildTimeline(story, topN), keepingOrder(story, topN));
  }
});

test('the timeline is worked out once per table and list size', () => {
  const table = tinyEvent().single;
  // A table that counts how often its list of people is read: working out a timeline reads it, looking one up does not.
  let reads = 0;
  const counted = Object.create(table, { p: { get() { reads += 1; return table.p; } } });
  const first = timelineOf(counted, 2);
  assert.deepEqual(first, buildTimeline(table, 2));
  const once = reads;
  assert.ok(once > 0);
  assert.equal(timelineOf(counted, 2), first);            // the very same answer, not another one like it
  assert.equal(reads, once);
  // Another size is another timeline; both stay known, and so do a few more.
  const wide = timelineOf(counted, 100);
  assert.deepEqual(wide, buildTimeline(table, 100));
  assert.ok(reads > once);
  const twice = reads;
  for (const size of [3, 4]) timelineOf(counted, size);
  const four = reads;
  assert.ok(four > twice);
  for (const [size, known] of [[2, first], [100, wide]]) assert.equal(timelineOf(counted, size), known);
  assert.equal(reads, four);
  // Only the sizes asked for last are kept: a fifth one takes the place of the one that was not asked for the longest (3).
  timelineOf(counted, 5);
  const five = reads;
  for (const size of [4, 2, 100, 5]) timelineOf(counted, size);
  assert.equal(reads, five);
  timelineOf(counted, 3);
  assert.ok(reads > five);
  // Another table is another timeline, and no table at all has an empty one.
  assert.notEqual(timelineOf(table, 2), first);
  assert.deepEqual(timelineOf(table, 2), first);
  assert.deepEqual(timelineOf(null, 100), { days: [], best: [], cutoff: [], size: [] });
});

test('countries in a ranking', () => {
  const event = recordStory();
  const table = event.single;
  const ranking = rankingAt(table, event.persons.length, 70, 100);
  assert.deepEqual(ranking.map((entry) => [entry.rank, event.persons[table.p[entry.row]][0]]),
    [[1, 'B'], [1, 'A'], [3, 'D'], [4, 'E'], [5, 'C']]);
  const breakdown = countryBreakdown(table, ranking);
  assert.deepEqual(breakdown.map((item) => [event.countries[item.country], item.count, item.best.rank]),
    [['Y', 2, 1], ['X', 2, 1], ['Z', 1, 4]]);
  assert.deepEqual(countryBreakdown(table, []), []);

  // Countries with as many places as each other: the one with the higher best place comes first, wherever its rows
  // stand in the table. Day 10: B 200 (Y), C 300 (Y), D 400 (X); day 20: A 100 (X) - the last row is the best place.
  const even = prepareFile({
    schema: 2, event: 'even', markers: [''], countries: ['X', 'Y'], persons: [['A', 'Ann'], ['B', 'Bob'], ['C', 'Cat'], ['D', 'Dan']],
    comps: [['c10', 'Ten', 10, 10], ['c20', 'Twenty', 20, 20]],
    single: { p: [1, 2, 3, 0], v: [200, 300, 400, 100], c: [0, 0, 0, 1], k: [1, 1, 0, 0], m: [0, 0, 0, 0] },
    average: null,
  });
  const countriesOn = (day) => countryBreakdown(even.single, rankingAt(even.single, even.persons.length, day, 100))
    .map((item) => [even.countries[item.country], item.count, item.best.rank]);
  assert.deepEqual(countriesOn(10), [['Y', 2, 1], ['X', 1, 3]]);
  assert.deepEqual(countriesOn(20), [['X', 2, 1], ['Y', 2, 2]]);
});

test('records of every region on a given day', () => {
  const meta = { countries: { X: ['Xland', 'XX', 'east'], Y: ['Yland', 'YY', 'east'], Z: ['Zland', '', 'west'] } };
  assert.deepEqual(regionKeysOfCountry(meta, 'X'), ['world', 'east', 'XX']);
  assert.deepEqual(regionKeysOfCountry(meta, 'Z'), ['world', 'west']);
  assert.deepEqual(regionKeysOfCountry(meta, 'Nowhere'), ['world']);

  const event = recordStory();
  const table = event.single;
  const regions = event.countries.map((id) => regionKeysOfCountry(meta, id));
  const at = (day) => Array.from(recordsAt(table, regions, day)).sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, record]) => [key, record.value, record.since, record.rows.map((row) => event.persons[table.p[row]][0]).join('+')]);
  assert.deepEqual(at(9), []);
  assert.deepEqual(at(10), [['east', 1000, 10, 'A'], ['world', 1000, 10, 'A'], ['XX', 1000, 10, 'A'], ['YY', 1200, 10, 'B']]);
  assert.deepEqual(at(25), [['east', 1000, 10, 'A+C'], ['world', 1000, 10, 'A+C'], ['XX', 1000, 10, 'A'], ['YY', 1000, 20, 'C']]);
  assert.deepEqual(at(35), [['east', 950, 30, 'B+D'], ['world', 950, 30, 'B+D'], ['XX', 950, 30, 'D'], ['YY', 950, 30, 'B']]);
  assert.deepEqual(at(99), [
    ['east', 900, 40, 'B+A'], ['west', 980, 50, 'E'], ['world', 900, 40, 'B+A'], ['XX', 900, 60, 'A'], ['YY', 900, 40, 'B'],
  ]);
  assert.equal(recordsAt(null, regions, 99).size, 0);

  // Somebody who moves and equals their own record under the second country holds the record of the continent
  // and of the world once, not twice - and the record of the new country from the day they set it there.
  const mover = prepareFile({
    schema: 2, event: 'mover', markers: [''], countries: ['X', 'Y'], persons: [['A', 'Ann']],
    comps: [['c10', 'Ten', 10, 10], ['c20', 'Twenty', 20, 20]],
    single: { p: [0, 0], v: [1000, 1000], c: [0, 1], k: [0, 1], m: [0, 0] },
    average: null,
  });
  const moverRegions = mover.countries.map((id) => regionKeysOfCountry(meta, id));
  const moved = (day) => Array.from(recordsAt(mover.single, moverRegions, day)).sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, record]) => [key, record.value, record.since, record.rows.map((row) => mover.persons[mover.single.p[row]][0]).join('+')]);
  assert.deepEqual(moved(15), [['east', 1000, 10, 'A'], ['world', 1000, 10, 'A'], ['XX', 1000, 10, 'A']]);
  assert.deepEqual(moved(25), [['east', 1000, 10, 'A'], ['world', 1000, 10, 'A'], ['XX', 1000, 10, 'A'], ['YY', 1000, 20, 'A']]);
});

test('the filter finds names typed without accents', () => {
  const lStroke = ch(0x142);            // Polish l with a stroke
  assert.equal(fold(`${ch(0x141)}ukasz Burliga`), 'lukasz burliga');
  assert.equal(fold(`Micha${lStroke}`), 'michal');
  assert.equal(fold(`Zo${ch(0xe9)}`), 'zoe');                       // e acute, one character
  assert.equal(fold(`Zoe${ch(0x301)}`), 'zoe');                     // e followed by a combining accent
  assert.equal(fold(`Stra${ch(0xdf)}e`), 'strasse');                // sharp s
  assert.equal(fold(`S${ch(0xf8)}ren`), 'soren');                   // o with a slash
  assert.equal(fold(`${ch(0xde)}${ch(0xf3)}r`), 'thor');            // Icelandic thorn, o acute
  assert.equal(fold(`${ch(0x110)}or${ch(0x111)}e`), 'dorde');       // d with a stroke
  assert.equal(fold(`${ch(0x130)}stanbul`), 'istanbul');            // dotted capital I
  assert.equal(fold(`K${ch(0x131)}z${ch(0x131)}l`), 'kizil');       // dotless i
  assert.equal(fold(`${ch(0xc6)}r${ch(0xf8)} & C${ch(0x153)}ur`), 'aero & coeur');
  // The schwa of Azerbaijani names is written "a" in Latin letters, the capital one as well.
  assert.equal(fold(`R${ch(0xfc)}st${ch(0x259)}m ${ch(0x18f)}liyev`), 'rustam aliyev');
  assert.equal(fold(`M${ch(0x259)}mm${ch(0x259)}dov`), 'mammadov');
  // The okina and the apostrophe letter are left out, as on a plain keyboard; an ordinary apostrophe stays.
  assert.equal(fold(`Hawai${ch(0x2bb)}i Big Island Winter 2024`), 'hawaii big island winter 2024');
  assert.equal(fold(`Hawai${ch(0x2bc)}i`), 'hawaii');
  assert.equal(fold(`Li${ch(0x2bb)}ili${ch(0x2bb)}i`), 'liilii');
  assert.equal(fold("O'Brien"), "o'brien");
  assert.equal(fold('PLAIN text 123'), 'plain text 123');
  assert.equal(fold(null), '');
  assert.equal(fold(undefined), '');
  // Other scripts are left as they are: a name in Chinese characters is found by typing those characters.
  const chinese = ch(0x675c, 0x5b87, 0x751f);
  assert.equal(fold(chinese), chinese);
  assert.ok(fold(`Yusheng Du (${chinese})`).includes(fold(chinese)));

  assert.deepEqual(queryWords('  Feliks   ZEM '), ['feliks', 'zem']);
  assert.deepEqual(queryWords(`micha${lStroke} pl`), ['michal', 'pl']);
  assert.deepEqual(queryWords(`${ch(0x18f)}liyev  Hawai${ch(0x2bb)}i`), ['aliyev', 'hawaii']);
  assert.deepEqual(queryWords(''), []);
  assert.deepEqual(queryWords('   '), []);
  assert.deepEqual(queryWords(null), []);
});

test('small pieces of text', () => {
  assert.deepEqual([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23, 100, 101, 111, 112, 113, 122].map(ordinal),
    ['1st', '2nd', '3rd', '4th', '10th', '11th', '12th', '13th', '21st', '22nd', '23rd', '100th', '101st', '111th', '112th', '113th', '122nd']);
  assert.deepEqual(splitName('Ann Lee (local spelling)'), ['Ann Lee', '(local spelling)']);
  assert.deepEqual(splitName('Max Park'), ['Max Park', '']);
  assert.deepEqual(splitName('(only brackets)'), ['(only brackets)', '']);
  assert.deepEqual(splitName('Ann (A) Lee'), ['Ann (A) Lee', '']);
  assert.deepEqual(splitName('A (b) (c)'), ['A (b)', '(c)']);                 // two groups of brackets: the last one is the local spelling
  assert.deepEqual(splitName('Ann Lee (local)  '), ['Ann Lee', '(local)']);
  // A few names in the data end in a character that cannot be seen (a zero-width space, a zero-width joiner, a word joiner).
  for (const unseen of [ch(0x200b), ch(0x200c), ch(0x200d), ch(0x2060), ch(0xfeff), `${ch(0x200b)} ${ch(0x200b)}`]) {
    assert.deepEqual(splitName(`Ann Lee (local)${unseen}`), ['Ann Lee', '(local)']);
  }
  assert.deepEqual(splitName(`Ann Lee${ch(0x200b)}`), [`Ann Lee${ch(0x200b)}`, '']);        // nothing to split: left as it is
  assert.equal(number(1234567), '1,234,567');
  assert.equal(number(0), '0');
  assert.equal(number(undefined), '0');
  assert.equal(plural(1, 'day'), '1 day');
  assert.equal(plural(0, 'day'), '0 days');
  assert.equal(plural(1500, 'day'), '1,500 days');
  assert.equal(plural(1, 'country', 'countries'), '1 country');
  assert.equal(plural(3, 'country', 'countries'), '3 countries');
  assert.equal(people(1), '1 person');
  assert.equal(people(100), '100 people');
  assert.equal(people(1234), '1,234 people');
  assert.equal(peopleHave(1), '1 person has');
  assert.equal(peopleHave(2), '2 people have');
  assert.equal(peopleHave(1234), '1,234 people have');
  assert.equal(peopleHave(0), '0 people have');
});

test('who has the most days, for the status line of the "days ..." views', () => {
  // somebody leads alone: named, with the days
  assert.equal(mostDays(8926, 1, 'Lars Petrus'), ' Longest: Lars Petrus, 8,926 days.');
  assert.equal(mostDays(1, 1, 'Ann Lee (local)'), ' Longest: Ann Lee (local), 1 day.');
  // several share the most days: nobody is named
  assert.equal(mostDays(4481, 3, 'Ann Lee'), ' Most days: 4,481, shared by 3 people.');
  assert.equal(mostDays(2288, 2, 'Ann Lee'), ' Most days: 2,288, shared by 2 people.');
  assert.equal(mostDays(1, 1200, 'Ann Lee'), ' Most days: 1, shared by 1,200 people.');
  // on the first day of a list everybody has 0 days: nothing is "longest"
  assert.equal(mostDays(0, 1, 'Ann Lee'), '');
  assert.equal(mostDays(0, 19, 'Ann Lee'), '');
  // with the boards of the two views (see the tests of daysAtNumberOne and daysInTopN for the stories)
  const name = (file, board) => file.persons[board[0].person][1];
  const leaders = daysAtNumberOne(recordStory().single, 70);
  assert.equal(mostDays(leaders[0].days, sharingTheLead(leaders), name(recordStory(), leaders)), ` Longest: ${name(recordStory(), leaders)}, ${leaders[0].days} days.`);
  const tied = daysInTopN(stayStory().single, 80, 100);
  assert.equal(sharingTheLead(tied), 2);
  assert.equal(mostDays(tied[0].days, sharingTheLead(tied), name(stayStory(), tied)), ` Most days: ${tied[0].days}, shared by 2 people.`);
  const firstDay = daysInTopN(stayStory().single, stayStory().single.d[0], 100);
  assert.equal(firstDay[0].days, 0);
  assert.equal(mostDays(firstDay[0].days, sharingTheLead(firstDay), name(stayStory(), firstDay)), '');
});

test('small words of the lists: their noun, their key, the name of the countries list, the figure of a bar', () => {
  // A list of one names its thing in the singular ("Showing 1 of 1 record."); every other count keeps the plural.
  assert.equal(nounFor('people', 1), 'person');
  assert.equal(nounFor('records', 1), 'record');
  assert.equal(nounFor('regions', 1), 'region');
  assert.equal(nounFor('people', 2), 'people');
  assert.equal(nounFor('records', 0), 'records');
  assert.equal(nounFor('regions', 173), 'regions');
  // a noun that has no singular here is left as it is
  assert.equal(nounFor('matches', 1), 'matches');

  // Only a list that names competitions says that they are links as well.
  assert.equal(keyLinks(true), 'Names and competitions link to the WCA website and open in a new tab');
  assert.equal(keyLinks(false), 'Names link to the WCA website and open in a new tab');
  assert.equal(keyLinks(undefined), 'Names link to the WCA website and open in a new tab');

  // The countries of the world are listed together with the continents, those of a continent under its name.
  assert.equal(countriesTitle({ key: 'world', level: 'world', name: 'World' }), 'Continents and countries');
  assert.equal(countriesTitle({ key: 'europe', level: 'continent', name: 'Europe' }), 'Countries of Europe');
  assert.equal(countriesTitle({ key: 'north-america', level: 'continent', name: 'North America' }), 'Countries of North America');

  // What a bar draws, as a figure: the nearest whole per cent of the longest bar.
  assert.equal(percent(1), '100%');
  assert.equal(percent(8877 / 8926), '99%');
  assert.equal(percent(1659 / 7750), '21%');
  assert.equal(percent(0.494), '49%');
  assert.equal(percent(0.506), '51%');
  assert.equal(percent(1 / 8926), '0%');
  assert.equal(percent(0), '0%');
});

test('numbers are written with one formatter that is kept, exactly as toLocaleString writes them', () => {
  const plain = (n) => Number(n || 0).toLocaleString('en-US');
  for (let n = 0; n <= 12000; n++) assert.equal(number(n), plain(n), String(n));
  for (const n of [99999, 100000, 999999, 1000000, 1234567, 123456789, 2 ** 31, 2 ** 53, 1e21, -1, -999, -1000, -1234567,
    0.5, 0.25, 1234.5, 1234.5678, 0.0004, 999.9996, -0, NaN, Infinity, -Infinity]) {
    assert.equal(number(n), plain(n), String(n));
  }
  // What is no number is written as before as well: nothing counts as 0, a text of digits as its number.
  for (const n of [undefined, null, '', false, true, '12', '1234', ' 7 ', 'x', '1,234', [], [5], {}]) {
    assert.equal(number(n), plain(n), JSON.stringify(n) ?? 'undefined');
  }
  assert.equal(number(1000), '1,000');
  assert.equal(number(999), '999');
});

test('places are written like every other number', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 100, 101, 111, 250, 500, 999].map(nth),
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '100th', '101st', '111th', '250th', '500th', '999th']);
  assert.deepEqual([1000, 1001, 1002, 1003, 1011, 1012, 1013, 1021, 1111, 2500, 12345].map(nth),
    ['1,000th', '1,001st', '1,002nd', '1,003rd', '1,011th', '1,012th', '1,013th', '1,021st', '1,111th', '2,500th', '12,345th']);
  // Below 1,000 it is the ordinal there has always been.
  for (let n = 1; n < 1000; n++) assert.equal(nth(n), ordinal(n));
});

test('what the "Top" field says: its hint, a size that was put right, a longer list that failed', () => {
  assert.equal(topHint(1000, 100), 'How many places the lists have: a whole number from 1 to 1,000. Empty means 100.');
  assert.equal(topHint(100, 100), 'How many places the lists have: a whole number from 1 to 100. Empty means 100.');
  assert.equal(topHint(2500, 100), 'How many places the lists have: a whole number from 1 to 2,500. Empty means 100.');

  assert.equal(topCorrected(1000, 1000, true), 'The lists can have 1 to 1,000 places. Showing the top 1,000.');
  assert.equal(topCorrected(1000, 1000, false), 'The lists can have 1 to 1,000 places. Still showing the top 1,000.');
  assert.equal(topCorrected(1000, 1, true), 'The lists can have 1 to 1,000 places. Showing the top 1.');
  assert.equal(topCorrected(100, 100, false), 'The lists can have 1 to 100 places. Still showing the top 100.');

  assert.equal(longerListFailed(250, 'HTTP 503 for data/333/PL.deep.json', 100),
    'The top 250 could not be loaded (HTTP 503 for data/333/PL.deep.json). The top 100 is shown instead.');
  assert.equal(longerListFailed(1000, 'Failed to fetch', 100), 'The top 1,000 could not be loaded (Failed to fetch). The top 100 is shown instead.');
});

test('what stands under a list that has more rows than places, or fewer', () => {
  assert.equal(sharedLastPlace(101, 100), '101 people listed: 100th place is shared');
  assert.equal(sharedLastPlace(1004, 1000), '1,004 people listed: 1,000th place is shared');
  assert.equal(sharedLastPlace(3, 1), '3 people listed: 1st place is shared');
  assert.equal(sharedLastPlace(24, 22), '24 people listed: 22nd place is shared');
  assert.equal(shortList(18), '18 people listed: nobody else had a result by this date');
  assert.equal(shortList(1), '1 person listed: nobody else had a result by this date');
  assert.equal(shortList(1234), '1,234 people listed: nobody else had a result by this date');
});

test('the note above a list says how much of it is on screen, and names the button beside it', () => {
  const note = (options) => listNote({ noun: 'people', filtered: false, cut: false, long: false, limit: 100, ...options });
  const sentence = (parts) => parts.lead + parts.aside + parts.tail;
  // a short list, all of it on screen: nothing to say
  assert.deepEqual(note({ total: 100, matched: 100, shown: 100 }), { lead: '', aside: '', tail: '', button: '' });
  assert.deepEqual(note({ total: 120, matched: 120, shown: 120 }), { lead: '', aside: '', tail: '', button: '' });
  // a long list, cut short: the part about the filter is of no use on paper and stands apart
  const cut = note({ total: 1000, matched: 1000, shown: 100, cut: true, long: true });
  assert.deepEqual(cut, { lead: 'The first 100 of 1,000 people are shown', aside: '; the filter looks through all of them', tail: '.', button: 'Show all 1,000 people' });
  assert.equal(sentence(cut), 'The first 100 of 1,000 people are shown; the filter looks through all of them.');
  // ... and shown in full: the way back
  assert.deepEqual(note({ total: 1000, matched: 1000, shown: 1000, long: true }),
    { lead: 'All 1,000 people are shown.', aside: '', tail: '', button: 'Show only the first 100' });
  // with a filter: many matches are cut short as well, few are simply counted
  assert.deepEqual(note({ total: 1000, matched: 214, shown: 100, filtered: true, cut: true, long: true }),
    { lead: '214 of 1,000 people match; the first 100 are shown.', aside: '', tail: '', button: 'Show all 214 matches' });
  assert.deepEqual(note({ total: 1000, matched: 214, shown: 214, filtered: true, long: true }),
    { lead: 'Showing 214 of 1,000 people.', aside: '', tail: '', button: 'Show only the first 100' });
  assert.deepEqual(note({ total: 1000, matched: 37, shown: 37, filtered: true }), { lead: 'Showing 37 of 1,000 people.', aside: '', tail: '', button: '' });
  assert.deepEqual(note({ total: 1234, matched: 1100, shown: 100, filtered: true, cut: true, long: true }).lead, '1,100 of 1,234 people match; the first 100 are shown.');
  // nothing matches: the list says so itself, the note stays silent
  assert.deepEqual(note({ total: 1000, matched: 0, shown: 0, filtered: true }), { lead: '', aside: '', tail: '', button: '' });
  // the views that are never cut short only ever count what the filter left
  assert.equal(note({ total: 58, matched: 3, shown: 3, filtered: true, noun: 'records', limit: 0 }).lead, 'Showing 3 of 58 records.');
  assert.equal(note({ total: 1, matched: 1, shown: 1, filtered: true, noun: 'records', limit: 0 }).lead, 'Showing 1 of 1 record.');
  assert.equal(note({ total: 173, matched: 12, shown: 12, filtered: true, noun: 'regions', limit: 0 }).lead, 'Showing 12 of 173 regions.');
  // another limit
  assert.equal(note({ total: 5000, matched: 5000, shown: 5000, long: true, limit: 250 }).button, 'Show only the first 250');
  // The sentence must not change its length from one day to the next while only the counts stay in their thousands.
  assert.equal(sentence(note({ total: 1007, matched: 1007, shown: 100, cut: true, long: true })).length,
    sentence(note({ total: 1004, matched: 1004, shown: 100, cut: true, long: true })).length);
});

test('the countries that a list of languages names', () => {
  assert.deepEqual(countriesOfLanguages(['pl-PL', 'pl', 'en-US', 'en']), ['PL', 'US']);
  assert.deepEqual(countriesOfLanguages(['ja-JP']), ['JP']);
  assert.deepEqual(countriesOfLanguages(['en-us', 'EN-gb']), ['US', 'GB']);                 // case is not significant in a tag
  assert.deepEqual(countriesOfLanguages(['zh-Hant-TW', 'sr-Latn-RS']), ['TW', 'RS']);       // a script in between
  assert.deepEqual(countriesOfLanguages(['de-DE', 'de-AT', 'de-DE']), ['DE', 'AT']);        // each one once, in order
  assert.deepEqual(countriesOfLanguages(['en', 'fr', 'eo']), []);                           // languages without a country
  assert.deepEqual(countriesOfLanguages(['es-419', 'en-001']), []);                         // "Latin America", "the world": no country
  assert.deepEqual(countriesOfLanguages(['', 'not a tag', '*', null, undefined, 42, 'en-GB']), ['GB']);
  assert.deepEqual(countriesOfLanguages([]), []);
  assert.deepEqual(countriesOfLanguages(undefined), []);
  assert.deepEqual(countriesOfLanguages(null), []);
});

test('gridlines of the chart', () => {
  assert.equal(secondsLabel(7), '7s');
  assert.equal(secondsLabel(0.5), '0.5s');
  assert.equal(secondsLabel(1.5), '1.5s');
  assert.equal(secondsLabel(60), '1:00');
  assert.equal(secondsLabel(90), '1:30');
  assert.equal(secondsLabel(600), '10:00');
  assert.equal(secondsLabel(3600), '1:00:00');
  assert.equal(secondsLabel(5400), '1:30:00');
  // Hundredths below a minute, whole seconds from there on - and the total is rounded before it is split,
  // so that no label reads "60s", "1:60" or "59:60".
  assert.equal(secondsLabel(59.994), '59.99s');
  assert.equal(secondsLabel(12.345), '12.35s');
  assert.equal(secondsLabel(59.999), '1:00');
  assert.equal(secondsLabel(60.4), '1:00');
  assert.equal(secondsLabel(61.5), '1:02');
  assert.equal(secondsLabel(119.6), '2:00');
  assert.equal(secondsLabel(3599.4), '59:59');
  assert.equal(secondsLabel(3599.6), '1:00:00');
  // Above an hour the seconds are printed as well, not rounded away.
  assert.equal(secondsLabel(3700), '1:01:40');
  assert.equal(secondsLabel(4600), '1:16:40');
  assert.equal(secondsLabel(7170), '1:59:30');

  // Time axes are logarithmic: the arguments are powers of ten, the answers seconds.
  assert.deepEqual(timeTicks(Math.log10(2.5), Math.log10(35)), [3, 5, 10, 20]);
  assert.deepEqual(timeTicks(Math.log10(45), Math.log10(700)), [60, 120, 300, 600]);
  for (const [lo, hi] of [[-0.4, 0.3], [0.5, 0.9], [1.2, 3.9], [2, 2.05]]) {
    const ticks = timeTicks(lo, hi);
    assert.deepEqual(ticks, [...ticks].sort((a, b) => a - b));
    for (const seconds of ticks) assert.ok(Math.log10(seconds) >= lo && Math.log10(seconds) <= hi);
    for (let i = 1; i < ticks.length; i++) assert.ok(Math.log10(ticks[i]) - Math.log10(ticks[i - 1]) >= (hi - lo) / 6 - 1e-9);
  }
  assert.deepEqual(timeTicks(0.31, 0.32), []);          // nothing round in so short a stretch: the page falls back to plain values

  assert.deepEqual(linearTicks(0, 10, false), [0, 2, 4, 6, 8, 10]);
  assert.deepEqual(linearTicks(20.1, 24.3, false), [21, 22, 23, 24]);
  assert.deepEqual(linearTicks(0.4, 3.2, true), [1, 2, 3]);
  assert.deepEqual(linearTicks(0, 1, false), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.deepEqual(linearTicks(5, 5, false), []);
  assert.deepEqual(linearTicks(7, 3, false), []);
  assert.deepEqual(linearTicks(5, 5, true), []);
  assert.deepEqual(linearTicks(0, 40, true), [0, 10, 20, 30, 40]);     // whole numbers with a step above 1
  assert.deepEqual(linearTicks(16, 30, true), [20, 25, 30]);
});

test('gridlines of a time axis that is too short for round values', () => {
  const log = Math.log10;
  // What a label says, read back as seconds: "59.99s", "1:44", "1:06:40".
  const readBack = (label) => (label.endsWith('s') ? Number(label.slice(0, -1)) : label.split(':').reduce((sum, part) => sum * 60 + Number(part), 0));
  assert.equal(readBack('59.99s'), 59.99);
  assert.equal(readBack('1:44'), 104);
  assert.equal(readBack('1:06:40'), 4000);

  // 1:42.29 to 1:57.45 (Square-1, Africa): nothing round in between, so three plain values - whole seconds
  // from a minute on, because that is what a label can say.
  assert.deepEqual(timeTicks(log(102.29), log(117.45)), []);
  assert.deepEqual(fallbackTimeTicks(log(102.29), log(117.45)), [104, 110, 115]);
  assert.deepEqual(fallbackTimeTicks(log(102.29), log(117.45)).map(secondsLabel), ['1:44', '1:50', '1:55']);
  // Two significant digits leave one line in so short a stretch (2.1 is outside of it): three digits are used.
  assert.deepEqual(fallbackTimeTicks(0.31, 0.32), [2.05, 2.07, 2.08]);
  assert.deepEqual(fallbackTimeTicks(log(7.31), log(7.34)), [7.31, 7.32, 7.34]);
  // Above an hour as well.
  assert.deepEqual(fallbackTimeTicks(log(3900), log(4700)), [4000, 4300, 4600]);
  assert.deepEqual(fallbackTimeTicks(log(3900), log(4700)).map(secondsLabel), ['1:06:40', '1:11:40', '1:16:40']);
  // Rounding to whole seconds pushes lines together: 1:00.2 to 1:02.9 has room for two of them ...
  assert.deepEqual(fallbackTimeTicks(log(100.2), log(102.9)), [101, 102]);
  // ... and a stretch without a single value that a label could say gets no line at all, rather than a wrong one.
  assert.deepEqual(fallbackTimeTicks(log(100.2), log(100.9)), []);
  assert.deepEqual(fallbackTimeTicks(log(7.312), log(7.318)), []);
  // No axis, no lines.
  assert.deepEqual(fallbackTimeTicks(1, 1), []);
  assert.deepEqual(fallbackTimeTicks(2, 1), []);
  assert.deepEqual(fallbackTimeTicks(NaN, 1), []);

  // Whatever the stretch: at most three values, ascending, inside the axis, a sixth of it apart,
  // and each one exactly the value its label says.
  let seed = 4538;
  const random = () => {          // the same small repeatable generator as above
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let withLines = 0;
  for (let round = 0; round < 3000; round++) {
    const lo = -0.5 + random() * 4.6;                           // from a third of a second to more than three hours
    const hi = lo + 10 ** (-3.5 + random() * 3) * (1 + random());
    const ticks = fallbackTimeTicks(lo, hi);
    const where = `10^${lo} to 10^${hi}: ${ticks}`;
    assert.ok(ticks.length <= 3, where);
    if (ticks.length >= 2) withLines += 1;
    for (let i = 0; i < ticks.length; i++) {
      assert.ok(log(ticks[i]) >= lo && log(ticks[i]) <= hi, where);
      assert.equal(readBack(secondsLabel(ticks[i])), ticks[i], where);
      if (i > 0) {
        assert.ok(ticks[i] > ticks[i - 1], where);
        assert.ok(log(ticks[i]) - log(ticks[i - 1]) >= (hi - lo) / 6 - 1e-12, where);
      }
    }
  }
  assert.ok(withLines > 1500, `only ${withLines} of 3000 axes got two lines or more`);
});

test('the address of a view is read back into the same view', () => {
  const site = {
    events: new Map([['333', { single: true, average: true }], ['333mbf', { single: true, average: false }], ['x', { single: false, average: true }]]),
    regions: new Set(['world', 'europe', 'PL']),
    minDay: isoToDay('1982-01-01'),
    maxDay: isoToDay('2026-12-06'),
    maxTop: 1000,
  };
  const defaults = {
    event: '333', type: 'single', wanted: 'single', region: 'world', day: site.maxDay, view: 'ranking', compare: 'off', sort: 'record',
    only: false, query: '', top: 100, result: '',
  };
  assert.deepEqual(readParams('', site), defaults);
  assert.deepEqual(readParams('?event=nope&type=best&region=mars&date=someday&view=all&compare=2y&sort=size&only=some', site), defaults);

  assert.deepEqual(readParams('?event=333mbf&type=average&region=pl&date=2015-03-14&view=countries&sort=count&compare=1y&q=abc', site), {
    event: '333mbf', type: 'single', wanted: 'average', region: 'PL', day: isoToDay('2015-03-14'), view: 'countries', compare: '1y', sort: 'count',
    only: false, query: 'abc', top: 100, result: '',
  });
  assert.equal(readParams('?view=tenure', site).view, 'tenure');
  assert.deepEqual(VIEWS, ['ranking', 'records', 'leaders', 'tenure', 'countries']);
  assert.equal(writeParams({ ...defaults, view: 'tenure' }, site, false), '?view=tenure');
  // The switch of the "days in the top N" view: one spelling switches it on, and it is written in that view only.
  assert.equal(readParams('?view=tenure&only=current', site).only, true);
  assert.equal(readParams('?only=current', site).only, true);            // read in every view, like the comparison
  for (const odd of ['?only=yes', '?only=', '?only', '?only=CURRENT', '?only=current+', '?view=tenure']) {
    assert.equal(readParams(odd, site).only, false, odd);
  }
  assert.equal(writeParams({ ...defaults, view: 'tenure', only: true }, site, false), '?view=tenure&only=current');
  assert.equal(writeParams({ ...defaults, view: 'tenure', only: true }, site, true), '?event=333&type=single&date=2026-12-06&view=tenure&only=current');
  assert.equal(writeParams({ ...defaults, view: 'tenure', only: false }, site, false), '?view=tenure');
  assert.equal(writeParams({ ...defaults, only: true }, site, false), '');
  assert.equal(writeParams({ ...defaults, view: 'leaders', only: true }, site, false), '?view=leaders');
  assert.equal(readParams('?event=x', site).type, 'average');           // an event without singles
  assert.equal(readParams('?type=constructor', site).type, 'single');   // not a kind of result, whatever an object may have by that name
  assert.equal(readParams('?type=constructor', site).wanted, 'single');
  assert.equal(readParams('?region=EUROPE', site).region, 'europe');
  assert.equal(readParams('?region=World', site).region, 'world');
  assert.equal(readParams('?date=1900-01-01', site).day, site.minDay);
  assert.equal(readParams('?date=2999-01-01', site).day, site.maxDay);
  assert.equal(readParams('?date=2015-02-30', site).day, site.maxDay);
  assert.equal(readParams(`?q=${'a'.repeat(200)}`, site).query.length, MAX_QUERY);
  assert.equal(readParams('?q=Feliks+Zemdegs', site).query, 'Feliks Zemdegs');
  // An address without a 3x3 event still shows something.
  assert.equal(readParams('', { ...site, events: new Map([['pyram', { single: true, average: true }]]) }).event, 'pyram');

  assert.equal(writeParams(defaults, site, false), '');
  assert.equal(writeParams(defaults, site, true), '?event=333&type=single&date=2026-12-06');
  assert.equal(writeParams({ ...defaults, compare: '1y' }, site, false), '?compare=1y');
  assert.equal(writeParams({ ...defaults, compare: '1y', view: 'records' }, site, false), '?view=records');     // movement belongs to the ranking
  assert.equal(writeParams({ ...defaults, sort: 'count' }, site, false), '');                                    // the order belongs to the countries
  assert.equal(writeParams({ ...defaults, sort: 'count', view: 'countries' }, site, false), '?view=countries&sort=count');
  assert.equal(writeParams({ ...defaults, query: '  Max Park ' }, site, false), '?q=Max+Park');
  assert.equal(writeParams({ ...defaults, query: '   ' }, site, false), '');
  // A filter that is longer than the filter box takes is cut when it is written, too.
  assert.equal(writeParams({ ...defaults, query: 'a'.repeat(200) }, site, false), `?q=${'a'.repeat(MAX_QUERY)}`);
  // What a filter text needs escaped stays escaped, as it always was (only a result to rank is written plainer, see below).
  assert.equal(writeParams({ ...defaults, query: 'a/b: c' }, site, false), '?q=a%2Fb%3A+c');

  for (const view of VIEWS) {
    for (const compare of COMPARES) {
      for (const sort of SORTS) {
        for (const only of [false, true]) {
          for (const [top, result] of [[100, ''], [250, '12/13 58:21'], [1, '7.50']]) {
            const state = {
              event: '333mbf', type: 'single', wanted: 'single', region: 'PL', day: isoToDay('2010-07-04'), view,
              compare: view === 'ranking' ? compare : 'off', sort: view === 'countries' ? sort : 'record',
              only: view === 'tenure' ? only : false, query: 'a b&c=d', top, result,
            };
            assert.deepEqual(readParams(writeParams(state, site, false), site), state);
            assert.deepEqual(readParams(writeParams(state, site, true), site), state);
          }
        }
      }
    }
  }
});

test('the list size and a result to rank are part of the address', () => {
  const site = {
    events: new Map([['333', { single: true, average: true }], ['333mbf', { single: true, average: false }]]),
    regions: new Set(['world', 'europe', 'PL']),
    minDay: isoToDay('1982-01-01'),
    maxDay: isoToDay('2026-12-06'),
    maxTop: 1000,
  };
  const defaults = readParams('', site);
  assert.equal(defaults.top, 100);
  assert.equal(defaults.result, '');

  // The list size: left out at 100, and in every view; a link that is meant to be shared says no more about it.
  assert.equal(writeParams({ ...defaults, top: 100 }, site, false), '');
  assert.equal(writeParams({ ...defaults, top: 250 }, site, false), '?top=250');
  assert.equal(writeParams({ ...defaults, top: 1000 }, site, false), '?top=1000');
  assert.equal(writeParams({ ...defaults, top: 1 }, site, false), '?top=1');
  assert.equal(writeParams({ ...defaults, top: 100 }, site, true), '?event=333&type=single&date=2026-12-06');
  assert.equal(writeParams({ ...defaults, top: 250 }, site, true), '?event=333&type=single&date=2026-12-06&top=250');
  for (const view of VIEWS) {
    assert.ok(writeParams({ ...defaults, view, top: 250 }, site, false).endsWith('top=250'), view);
  }
  // A state that has no list size (one of another page) is written as before.
  const { top: _top, result: _result, ...bare } = defaults;
  assert.equal(writeParams(bare, site, false), '');
  assert.equal(writeParams({ ...bare, view: 'tenure', query: 'park' }, site, false), '?view=tenure&q=park');
  // It is read like the field that holds it: a number outside the range becomes the nearest end, anything else 100.
  assert.equal(readParams('?top=250', site).top, 250);
  assert.equal(readParams('?top=1,000', site).top, 1000);
  assert.equal(readParams('?top=1%20000', site).top, 1000);
  assert.equal(readParams('?top=01000', site).top, 1000);
  assert.equal(readParams('?top=5000', site).top, 1000);
  assert.equal(readParams('?top=0', site).top, 1);
  for (const odd of ['?top=abc', '?top=2.5', '?top=-5', '?top=1e3', '?top=', '?top', '?top=100', '?date=2015-03-14']) {
    assert.equal(readParams(odd, site).top, 100, odd);
  }
  // Data that only holds the standard lists: every size above reads as that size, and none is written.
  for (const old of [{ ...site, maxTop: undefined }, { ...site, maxTop: 100 }]) {
    assert.equal(readParams('?top=250', old).top, 100);
    assert.equal(readParams('?top=40', old).top, 40);
    assert.equal(writeParams(readParams('?top=250', old), old, false), '');
  }
  // Lists that are shorter than 100 places: the longest of them needs no asking.
  assert.equal(readParams('', { ...site, maxTop: 50 }).top, 50);
  assert.equal(readParams('?top=100', { ...site, maxTop: 50 }).top, 50);
  assert.equal(writeParams(readParams('', { ...site, maxTop: 50 }), { ...site, maxTop: 50 }, false), '');
  assert.equal(writeParams(readParams('?top=20', { ...site, maxTop: 50 }), { ...site, maxTop: 50 }, false), '?top=20');

  // A result to rank is kept in every view and comes last; the colon and the slash stay readable, a space is "+".
  assert.equal(writeParams({ ...defaults, result: '7.50' }, site, false), '?result=7.50');
  assert.equal(writeParams({ ...defaults, result: '1:23.45' }, site, false), '?result=1:23.45');
  assert.equal(writeParams({ ...defaults, result: '1:02:03.00' }, site, false), '?result=1:02:03.00');
  assert.equal(writeParams({ ...defaults, event: '333mbf', result: '12/13 58:21' }, site, false), '?event=333mbf&result=12/13+58:21');
  assert.equal(writeParams({ ...defaults, top: 250, result: '7.50', query: 'park' }, site, false), '?q=park&top=250&result=7.50');
  assert.equal(writeParams({ ...defaults, top: 250, result: '7.50', query: 'a/b' }, site, false), '?q=a%2Fb&top=250&result=7.50');
  assert.equal(writeParams({ ...defaults, result: '7.50' }, site, true), '?event=333&type=single&date=2026-12-06&result=7.50');
  for (const view of VIEWS) {
    assert.ok(writeParams({ ...defaults, view, top: 500, result: '7.50' }, site, false).endsWith('top=500&result=7.50'), view);
  }
  assert.equal(writeParams({ ...defaults, result: '   ' }, site, false), '');
  assert.equal(writeParams({ ...defaults, result: ' 7.50 ' }, site, false), '?result=7.50');
  assert.equal(writeParams({ ...defaults, result: 'a&b=c#d' }, site, false), '?result=a%26b%3Dc%23d');         // whatever it holds, it stays one parameter
  assert.equal(readParams('?result=7.50', site).result, '7.50');
  assert.equal(readParams('?result=1:23.45', site).result, '1:23.45');
  assert.equal(readParams('?result=1%3A23.45', site).result, '1:23.45');
  assert.equal(readParams('?result=12/13+58:21', site).result, '12/13 58:21');
  assert.equal(readParams('?result=12/13%2058:21', site).result, '12/13 58:21');
  assert.equal(readParams('?result=%20%207.50%20', site).result, '7.50');
  assert.equal(readParams('?result=', site).result, '');
  // No longer than the field takes, and never half a character.
  assert.equal(MAX_RESULT, 16);
  assert.equal(readParams(`?result=${'9'.repeat(40)}`, site).result, '9'.repeat(16));
  assert.equal(writeParams({ ...defaults, result: '9'.repeat(40) }, site, false), `?result=${'9'.repeat(16)}`);
  const emoji = ch(0x1f600);
  assert.equal(readParams(`?result=${encodeURIComponent(`${'9'.repeat(15)}${emoji}`)}`, site).result, '9'.repeat(15));
});

test('a filter text is cut between characters, never inside one', () => {
  const site = {
    events: new Map([['333', { single: true, average: true }]]),
    regions: new Set(['world']),
    minDay: isoToDay('1982-01-01'),
    maxDay: isoToDay('2026-12-06'),
  };
  const state = { event: '333', type: 'single', wanted: 'single', region: 'world', day: site.maxDay, view: 'ranking', compare: 'off', sort: 'record', query: '' };
  const emoji = ch(0x1f600);                // one character that takes two units of the length the filter box counts
  assert.equal(emoji.length, 2);
  assert.equal(MAX_QUERY, 80);
  assert.equal(cutQuery('Max Park'), 'Max Park');
  assert.equal(cutQuery(''), '');
  assert.equal(cutQuery(null), '');
  assert.equal(cutQuery(undefined), '');
  assert.equal(cutQuery('a'.repeat(80)), 'a'.repeat(80));
  assert.equal(cutQuery('a'.repeat(81)), 'a'.repeat(80));
  assert.equal(cutQuery('a'.repeat(200)), 'a'.repeat(80));
  // The emoji fits whole after 78 letters; after 79 only half of it would, so it is left out.
  assert.equal(cutQuery(`${'a'.repeat(78)}${emoji}`), `${'a'.repeat(78)}${emoji}`);
  assert.equal(cutQuery(`${'a'.repeat(79)}${emoji}`), 'a'.repeat(79));
  assert.equal(cutQuery(`${'a'.repeat(79)}${emoji}b`), 'a'.repeat(79));          // nothing is taken from behind what did not fit
  assert.equal(cutQuery(emoji.repeat(50)), emoji.repeat(40));
  // Written into an address and read back, no half character (U+FFFD when it is decoded) comes out.
  const long = `${'a'.repeat(79)}${emoji}${'b'.repeat(30)}`;
  const written = writeParams({ ...state, query: long }, site, false);
  assert.equal(written, `?q=${'a'.repeat(79)}`);
  assert.equal(readParams(written, site).query, 'a'.repeat(79));
  assert.equal(readParams(`?q=${encodeURIComponent(long)}`, site).query, 'a'.repeat(79));
  assert.equal(readParams(`?q=${encodeURIComponent(`${'a'.repeat(78)}${emoji}`)}`, site).query, `${'a'.repeat(78)}${emoji}`);
  assert.equal(readSaved({ ...state, query: long }, site).query, 'a'.repeat(79));
  for (const text of [long, emoji.repeat(50), `${'a'.repeat(78)}${emoji}`]) {
    const back = readParams(writeParams({ ...state, query: text }, site, false), site).query;
    assert.ok(back.length <= MAX_QUERY);
    assert.ok(!back.includes(ch(0xfffd)));
    assert.equal(back, cutQuery(text));
  }
});

test('the kind of result that was asked for is remembered while an event does not have it', () => {
  const both = { single: true, average: true };
  const singles = { single: true, average: false };
  const averages = { single: false, average: true };
  assert.equal(kindFor(both, 'single'), 'single');
  assert.equal(kindFor(both, 'average'), 'average');
  assert.equal(kindFor(singles, 'average'), 'single');
  assert.equal(kindFor(singles, 'single'), 'single');
  assert.equal(kindFor(averages, 'single'), 'average');
  assert.equal(kindFor(averages, 'average'), 'average');
  for (const odd of [undefined, null, '', 'best', 'constructor', 'toString']) {
    assert.equal(kindFor(both, odd), 'single');
    assert.equal(kindFor(averages, odd), 'average');
  }

  const site = {
    events: new Map([['333', both], ['333mbf', singles], ['x', averages]]),
    regions: new Set(['world', 'europe', 'PL']),
    minDay: isoToDay('1982-01-01'),
    maxDay: isoToDay('2026-12-06'),
  };
  // The address says what was asked for; an event without it shows what it has and keeps the wish.
  assert.deepEqual([readParams('?type=average', site).type, readParams('?type=average', site).wanted], ['average', 'average']);
  assert.deepEqual([readParams('?event=333mbf&type=average', site).type, readParams('?event=333mbf&type=average', site).wanted], ['single', 'average']);
  assert.deepEqual([readParams('?event=x', site).type, readParams('?event=x', site).wanted], ['average', 'single']);
  assert.deepEqual([readParams('?event=x&type=single', site).type, readParams('?event=x&type=single', site).wanted], ['average', 'single']);
  // The address that is written always carries the kind that is shown, never the one that is only wished for.
  const shown = { ...readParams('?event=333mbf&type=average', site) };
  assert.equal(writeParams(shown, site, false), '?event=333mbf');
  assert.equal(writeParams(shown, site, true), '?event=333mbf&type=single&date=2026-12-06');
  assert.equal(writeParams({ ...readParams('?event=x', site) }, site, false), '?event=x&type=average');
});

test('an entry of the browser history brings a view back whole', () => {
  const site = {
    events: new Map([['333', { single: true, average: true }], ['333mbf', { single: true, average: false }]]),
    regions: new Map([['world', {}], ['europe', {}], ['PL', {}]]),
    minDay: isoToDay('1982-01-01'),
    maxDay: isoToDay('2026-12-06'),
  };
  const state = {
    event: '333', type: 'average', wanted: 'average', region: 'PL', day: isoToDay('2015-03-14'), view: 'records',
    compare: '1y', sort: 'count', query: 'max park', stepUnit: 'year', somethingElse: () => 1,
  };
  const saved = saveState(state);
  // Only what makes up the view; unlike the address it keeps the comparison and the order in every view.
  assert.deepEqual(saved, {
    event: '333', type: 'average', wanted: 'average', region: 'PL', day: isoToDay('2015-03-14'), view: 'records',
    compare: '1y', sort: 'count', query: 'max park',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), saved);          // plain data: the browser has to be able to copy it
  assert.deepEqual(readSaved(saved, site), saved);
  for (const view of VIEWS) {
    for (const compare of COMPARES) {
      for (const sort of SORTS) {
        const full = { ...saved, view, compare, sort };
        assert.deepEqual(readSaved(saveState(full), site), full);
        // The switch of the "days in the top N" view is kept in every view, like the comparison and the order.
        for (const only of [false, true]) assert.deepEqual(readSaved(saveState({ ...full, only }), site), { ...full, only });
      }
    }
  }
  // The list size and a result to rank are kept in the same way: when the state has them.
  assert.deepEqual(saveState({ ...state, top: 250, result: '7.50' }), { ...saved, top: 250, result: '7.50' });
  assert.deepEqual(readSaved({ ...saved, top: 250, result: '7.50' }, { ...site, maxTop: 1000 }), { ...saved, top: 250, result: '7.50' });
  assert.deepEqual(readSaved({ ...saved, top: 1, result: '' }, { ...site, maxTop: 1000 }), { ...saved, top: 1, result: '' });
  assert.equal('top' in saveState(state), false);
  assert.equal('result' in saveState(state), false);
  // An entry is not trusted here either: a size the data does not hold (any more) becomes 100, a result is a short text.
  for (const odd of [0, -5, 1001, 2.5, '250', null, NaN]) {
    assert.equal(readSaved({ ...saved, top: odd }, { ...site, maxTop: 1000 }).top, 100, String(odd));
  }
  assert.equal(readSaved({ ...saved, top: 250 }, site).top, 100);            // data that only holds the standard lists
  assert.equal(readSaved({ ...saved, top: 60 }, site).top, 60);
  assert.equal(readSaved({ ...saved, result: 7.5 }, site).result, '');
  assert.equal(readSaved({ ...saved, result: ` ${'9'.repeat(40)}` }, site).result, '9'.repeat(16));
  // A flag of a view is kept when the state has one, and left out when it has none.
  assert.equal('only' in saveState(state), false);
  assert.deepEqual(saveState({ ...state, only: true }), { ...saved, only: true });
  assert.deepEqual(readSaved({ ...saved, only: true }, site), { ...saved, only: true });
  assert.deepEqual(readSaved({ ...saved, only: false }, site), { ...saved, only: false });
  assert.deepEqual(readSaved({ ...saved, only: 'yes' }, site), saved);
  // The wish for averages survives an event without them.
  const multi = saveState({ ...state, event: '333mbf', type: 'single', wanted: 'average' });
  assert.deepEqual([readSaved(multi, site).type, readSaved(multi, site).wanted], ['single', 'average']);

  // Not an entry of this page (or of a version of it that knew other events): the address has to do.
  for (const odd of [null, undefined, 0, '', 'text', 42, true, [], {}, { event: 'nope' }, { ...saved, event: 'gone' }]) {
    assert.equal(readSaved(odd, site), null);
  }
  // Nothing in an entry is trusted: every part falls back to something valid.
  assert.deepEqual(readSaved({ event: '333' }, site), {
    event: '333', type: 'single', wanted: 'single', region: 'world', day: site.maxDay, view: 'ranking', compare: 'off', sort: 'record', query: '',
  });
  assert.deepEqual(readSaved({
    event: '333mbf', type: 'average', wanted: 'best', region: 'mars', day: 1e9, view: 'all', compare: '2y', sort: 'size', query: 7,
  }, site), {
    event: '333mbf', type: 'single', wanted: 'single', region: 'world', day: site.maxDay, view: 'ranking', compare: 'off', sort: 'record', query: '',
  });
  assert.equal(readSaved({ ...saved, day: -5 }, site).day, site.minDay);
  assert.equal(readSaved({ ...saved, day: 16000.5 }, site).day, site.maxDay);
  assert.equal(readSaved({ ...saved, day: '16000' }, site).day, site.maxDay);
  assert.equal(readSaved({ ...saved, query: 'a'.repeat(200) }, site).query.length, MAX_QUERY);
  assert.equal(readSaved({ ...saved, region: 'europe' }, site).region, 'europe');
});

test('the front page sends every old address of the rankings on', () => {
  // The names that an address of the rankings can have: all that writeParams writes ...
  const site = { events: new Map([['333', { single: true, average: true }]]), regions: new Set(['world', 'PL']), minDay: 0, maxDay: 20000, maxTop: 1000 };
  const base = { event: '333', type: 'average', region: 'PL', day: 15000, query: 'abc', top: 500, result: '7.50' };
  const written = new Set();
  for (const more of [{ view: 'ranking', compare: '1y' }, { view: 'countries', sort: 'count' }, { view: 'tenure', only: true }]) {
    for (const name of new URLSearchParams(writeParams({ ...base, ...more }, site, true)).keys()) written.add(name);
  }
  assert.deepEqual([...written].sort(), [...PARAMS].sort());
  // ... and the list of the script that sends them on, which is no module and cannot import it.
  const script = readFileSync(new URL('../js/ui/moved.js', import.meta.url), 'utf8');
  const names = JSON.parse(script.match(/var NAMES = (\[[^\]]*\]);/)[1].replaceAll("'", '"'));
  assert.deepEqual(names, PARAMS);
});
