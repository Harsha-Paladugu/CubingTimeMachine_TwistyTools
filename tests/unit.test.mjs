// Unit tests of the pure helper modules. Run with:  node --test tests/unit.test.mjs
//
// This file is plain ASCII on purpose: characters outside ASCII are built from their code points
// (see `ch` below), so no editor or tool can change them by accident.

import test from 'node:test';
import assert from 'node:assert/strict';

import { formatCentiseconds, formatSeconds, decodeMulti, formatResult, formatAttempts, describeChange } from '../js/format.js';
import {
  isoToDay, dayToISO, readTypedDate, addMonths, addStep, startOfYear, yearOf,
  formatLong, formatDate, formatMedium, formatMonth, formatRange,
} from '../js/dates.js';
import { countThrough, lowerBound, prepareFile, rankingAt, buildTimeline, timelineIndexAt } from '../js/engine.js';
import {
  recordProgression, reignsOf, daysAtNumberOne, staysInTopN, daysInTopN, longestGap, countryBreakdown, regionKeysOfCountry, recordsAt,
} from '../js/stats.js';
import { fold, queryWords, ordinal, splitName, number, plural, people } from '../js/text.js';
import { secondsLabel, timeTicks, linearTicks } from '../js/axis.js';
import { VIEWS, SORTS, COMPARES, MAX_QUERY, readParams, writeParams } from '../js/url.js';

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
  assert.match(tidy(formatMedium(0)), /^(Jan 1, 1970|1 Jan 1970)$/);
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
  assert.deepEqual(daysInTopN(table, 80, 100).map((entry) => [entry.person, entry.days, entry.stays, entry.bestRank]),
    [[0, 70, 1, 1], [1, 70, 1, 1], [2, 60, 1, 2], [3, 50, 1, 2], [4, 30, 1, 2]]);
  assert.deepEqual(daysInTopN(table, 80, 2).map((entry) => entry.days), [60, 50, 20, 10, 10]);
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
            item = { days: 0, stays: 0, longest: 0, run: 0, first: x, last: null, current: false, bestRank: Infinity };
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
          item.bestRank = Math.min(item.bestRank, place);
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
      const want = Array.from(expected, ([person, item]) => [person, item.days, item.stays, item.longest, item.first, item.last, item.current, item.bestRank])
        .sort((a, b) => a[0] - b[0]);
      const got = daysInTopN(file.single, day, topN)
        .map((entry) => [entry.person, entry.days, entry.stays, entry.longest, entry.first, entry.last, entry.current, entry.bestRank])
        .sort((a, b) => a[0] - b[0]);
      assert.deepEqual(got, want, `round ${round}, top ${topN}, day ${day}`);
      // The people on the list today are exactly those marked as current.
      const listed = rankingAt(file.single, personCount, day, topN).map((entry) => file.single.p[entry.row]).sort((a, b) => a - b);
      assert.deepEqual(got.filter((entry) => entry[6]).map((entry) => entry[0]), listed, `round ${round}, top ${topN}, day ${day}: current`);
    }
  }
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
  assert.equal(fold('PLAIN text 123'), 'plain text 123');
  assert.equal(fold(null), '');
  assert.equal(fold(undefined), '');
  // Other scripts are left as they are: a name in Chinese characters is found by typing those characters.
  const chinese = ch(0x675c, 0x5b87, 0x751f);
  assert.equal(fold(chinese), chinese);
  assert.ok(fold(`Yusheng Du (${chinese})`).includes(fold(chinese)));

  assert.deepEqual(queryWords('  Feliks   ZEM '), ['feliks', 'zem']);
  assert.deepEqual(queryWords(`micha${lStroke} pl`), ['michal', 'pl']);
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
});

test('the address of a view is read back into the same view', () => {
  const site = {
    events: new Map([['333', { single: true, average: true }], ['333mbf', { single: true, average: false }], ['x', { single: false, average: true }]]),
    regions: new Set(['world', 'europe', 'PL']),
    minDay: isoToDay('1982-01-01'),
    maxDay: isoToDay('2026-12-06'),
  };
  const defaults = { event: '333', type: 'single', region: 'world', day: site.maxDay, view: 'ranking', compare: 'off', sort: 'record', query: '' };
  assert.deepEqual(readParams('', site), defaults);
  assert.deepEqual(readParams('?event=nope&type=best&region=mars&date=someday&view=all&compare=2y&sort=size', site), defaults);

  assert.deepEqual(readParams('?event=333mbf&type=average&region=pl&date=2015-03-14&view=countries&sort=count&compare=1y&q=abc', site), {
    event: '333mbf', type: 'single', region: 'PL', day: isoToDay('2015-03-14'), view: 'countries', compare: '1y', sort: 'count', query: 'abc',
  });
  assert.equal(readParams('?view=tenure', site).view, 'tenure');
  assert.deepEqual(VIEWS, ['ranking', 'records', 'leaders', 'tenure', 'countries']);
  assert.equal(writeParams({ ...defaults, view: 'tenure' }, site, false), '?view=tenure');
  assert.equal(readParams('?event=x', site).type, 'average');           // an event without singles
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

  for (const view of VIEWS) {
    for (const compare of COMPARES) {
      for (const sort of SORTS) {
        const state = {
          event: '333mbf', type: 'single', region: 'PL', day: isoToDay('2010-07-04'), view,
          compare: view === 'ranking' ? compare : 'off', sort: view === 'countries' ? sort : 'record', query: 'a b&c=d',
        };
        assert.deepEqual(readParams(writeParams(state, site, false), site), state);
        assert.deepEqual(readParams(writeParams(state, site, true), site), state);
      }
    }
  }
});
