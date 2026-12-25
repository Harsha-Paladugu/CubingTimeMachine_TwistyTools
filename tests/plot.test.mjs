// Unit tests of js/ui/plot.js: the line chart of the further statistics, and the days and times its axes name.
// Run with:  node --test tests/plot.test.mjs
//
// The chart is written for the browser, but it asks little of one: a box with a width that takes its markup, and
// something in it to hang the pointer on. A test reads the lines, the dots and the names back from that markup.
// At a width of 700 a chart of up to four series is 518 wide and 284 high: the days run from 54.0 to 572.0, the
// values from 294.0 at the bottom to 10.0 at the top.

import test from 'node:test';
import assert from 'node:assert/strict';

import { drawChart, legendHtml, valueAt, roundTimes, dayTicks } from '../js/ui/plot.js';
import { isoToDay, dayToISO, formatMedium } from '../js/core/dates.js';

const boxOf = (clientWidth) => ({ clientWidth, innerHTML: '', querySelector: () => ({ addEventListener() {}, setAttribute() {}, style: {} }) });

/** The markup of a chart in a box of that width. */
function draw(clientWidth, options) {
  const box = boxOf(clientWidth);
  drawChart(box, options);
  return box.innerHTML;
}

const one = (points, more = {}) => draw(700, { series: [{ name: 'A', points }], ...more });
const lines = (markup) => Array.from(markup.matchAll(/<path class="plot-line (s\d)" d="([^"]*)"\/>/g), (found) => `${found[1]} ${found[2]}`);
const dots = (markup) => Array.from(markup.matchAll(/<circle class="plot-dot (s\d)" cx="([^"]*)" cy="([^"]*)" r="([^"]*)"\/>/g),
  (found) => found.slice(1).join(' '));
const labels = (markup) => Array.from(markup.matchAll(/<text class="plot-label"[^>]*>([^<]*)</g), (found) => found[1]);
const END = '</svg><div class="plot-tip" hidden></div>';

test('a line per series, with a dot at its end', () => {
  const points = [[0, 10], [50, 20], [100, 15]];
  assert.deepEqual(lines(one(points)), ['s1 M54.0 294.0L313.0 10.0L572.0 152.0']);
  assert.deepEqual(dots(one(points)), ['s1 572.0 152.0 3.5']);
  // A step chart keeps a value until the next point, and the last one up to the last day.
  assert.deepEqual(lines(one(points, { step: true })), ['s1 M54.0 294.0H313.0V10.0H572.0V152.0H572.0']);
  assert.deepEqual(lines(one(points, { step: true, until: 200 })), ['s1 M54.0 294.0H183.5V10.0H313.0V152.0H572.0']);
  assert.deepEqual(dots(one(points, { step: true, until: 200 })), ['s1 572.0 152.0 3.5']);
  // One point is a line of no length and its dot.
  assert.deepEqual(lines(one([[7, 3]])), ['s1 M54.0 152.0']);
  assert.deepEqual(dots(one([[7, 3]])), ['s1 54.0 152.0 3.5']);
  // The second series has the second colour, and the names stand at the ends of the lines.
  const two = draw(700, { series: [{ name: 'A', points }, { name: 'B & C', points: [[0, 20], [100, 10]] }] });
  assert.deepEqual(lines(two), ['s1 M54.0 294.0L313.0 10.0L572.0 152.0', 's2 M54.0 10.0L572.0 294.0']);
  assert.deepEqual(labels(two), ['A', 'B &amp; C']);
  assert.ok(two.endsWith(END));
  // Nothing to draw: the box is emptied.
  for (const series of [[], [{ name: 'A', points: [] }], [{ name: 'A', points: [[0, null], [50, null]] }]]) {
    const box = { ...boxOf(700), innerHTML: 'what was there' };
    drawChart(box, { series });
    assert.equal(box.innerHTML, '');
  }
});

test('a day without a value leaves a gap in the line', () => {
  const gap = one([[0, 10], [25, 20], [50, null], [75, 20], [100, 10]]);
  assert.deepEqual(lines(gap), ['s1 M54.0 294.0L183.5 10.0M442.5 10.0L572.0 294.0']);
  assert.equal(lines(gap)[0].split('M').length - 1, 2);
  assert.deepEqual(dots(gap), ['s1 572.0 294.0 3.5']);
  assert.doesNotMatch(gap, /NaN|null|undefined|Infinity/);
  // Such a day is a day of the chart all the same: at either end it widens the axis of the days, and the dot of
  // the end stands at the last value. The other axis is made of the values alone.
  const ends = one([[0, null], [50, 10], [75, 20], [100, null]]);
  assert.deepEqual(lines(ends), ['s1 M313.0 294.0L442.5 10.0']);
  assert.deepEqual(dots(ends), ['s1 442.5 10.0 3.5']);
  assert.doesNotMatch(ends, /NaN|null|undefined|Infinity/);
  // Several such days in a row are one gap.
  assert.deepEqual(lines(one([[0, 10], [25, null], [50, null], [75, 20], [100, 10]])), ['s1 M54.0 294.0M442.5 10.0L572.0 294.0']);
});

test('a step chart keeps a value up to the day without one', () => {
  // The value of day 0 stands until day 40; the one of day 60 runs on to the last day, which is `until`.
  const gap = one([[0, 10], [40, null], [60, 20]], { step: true, until: 100 });
  assert.deepEqual(lines(gap), ['s1 M54.0 294.0H261.2M364.8 10.0H572.0']);
  assert.deepEqual(dots(gap), ['s1 572.0 10.0 3.5']);
  // A line that ends on a day without a value does not run on: its dot stands where it ends.
  const over = one([[0, 10], [60, 20], [80, null]], { step: true, until: 100 });
  assert.deepEqual(lines(over), ['s1 M54.0 294.0H364.8V10.0H468.4']);
  assert.deepEqual(dots(over), ['s1 468.4 10.0 3.5']);
  assert.doesNotMatch(gap + over, /NaN|null|undefined|Infinity/);
});

test('a value alone between two gaps gets a dot of its own', () => {
  const alone = one([[0, 10], [25, null], [50, 20], [75, null], [100, 15]]);
  assert.deepEqual(lines(alone), ['s1 M54.0 294.0M313.0 10.0M572.0 152.0']);
  // The last value has the dot of the end, which is the larger one.
  assert.deepEqual(dots(alone), ['s1 54.0 294.0 2', 's1 313.0 10.0 2', 's1 572.0 152.0 3.5']);
  assert.match(alone, /<circle class="plot-dot s1" cx="313\.0" cy="10\.0" r="2"\/>/);
  assert.deepEqual(dots(one([[0, 10], [25, 20], [50, null], [75, 15], [100, null]])), ['s1 442.5 152.0 3.5']);
  // A value with a neighbour has its line, and in a step chart every value has one.
  assert.deepEqual(dots(one([[0, 10], [25, 20], [50, null], [75, 20], [100, 10]])), ['s1 572.0 294.0 3.5']);
  assert.deepEqual(dots(one([[0, 10], [25, null], [50, 20], [75, null], [100, 15]], { step: true })), ['s1 572.0 152.0 3.5']);
  // The dot has the colour of its series.
  const second = draw(700, { series: [{ name: 'A', points: [[0, 10], [100, 20]] }, { name: 'B', points: [[0, 20], [50, null], [100, 10]] }] });
  assert.deepEqual(dots(second), ['s1 572.0 10.0 3.5', 's2 54.0 10.0 2', 's2 572.0 294.0 3.5']);
});

test('a series without a value is left out, and the others keep their colours', () => {
  const series = [{ name: 'Ao100', points: [[0, null], [100, null]] }, { name: 'Ao12', points: [[20, 10], [60, 20]] }];
  const wide = draw(700, { series, legend: true });
  // The days of the chart are those of the series that are drawn.
  assert.deepEqual(lines(wide), ['s2 M54.0 294.0L572.0 10.0']);
  assert.deepEqual(dots(wide), ['s2 572.0 10.0 3.5']);
  assert.deepEqual(labels(wide), ['Ao12']);
  assert.doesNotMatch(wide, /\bs1\b|Ao100|NaN/);
  const narrow = draw(375, { series, legend: true });
  assert.ok(narrow.endsWith('</svg><div class="stat-legend"><span class="legend-item"><i class="swatch s2"></i>Ao12</span></div><div class="plot-tip" hidden></div>'));
  assert.doesNotMatch(narrow, /\bs1\b|Ao100|NaN/);
  // A series without points is one of them, and only the first eight that were given can be drawn.
  const ten = Array.from({ length: 10 }, (_, at) => ({ name: `N${at + 1}`, points: at === 2 ? [] : [[0, at], [100, at + 1]] }));
  assert.deepEqual(lines(draw(700, { series: ten })).map((line) => line.slice(0, 2)), ['s1', 's2', 's4', 's5', 's6', 's7', 's8']);
});

test('the axis of the days begins with `from` where the first point is later', () => {
  const points = [[100, 10], [200, 20]];
  assert.deepEqual(lines(one(points)), ['s1 M54.0 294.0L572.0 10.0']);
  assert.deepEqual(lines(one(points, { from: 50 })), ['s1 M226.7 294.0L572.0 10.0']);
  assert.deepEqual(lines(one(points, { from: 0 })), ['s1 M313.0 294.0L572.0 10.0']);
  // A day after the first point changes nothing: no point is cut off.
  assert.deepEqual(lines(one(points, { from: 150 })), ['s1 M54.0 294.0L572.0 10.0']);
  assert.deepEqual(lines(one(points, { from: 100 })), ['s1 M54.0 294.0L572.0 10.0']);
  // Together with `until` it makes the axis a span of its own: a year, whatever its first and last result.
  const year = one([[isoToDay('2025-03-08'), 10], [isoToDay('2025-10-18'), 20]], { from: isoToDay('2025-01-01'), until: isoToDay('2025-12-31') });
  assert.deepEqual(Array.from(year.matchAll(/text-anchor="middle">([^<]*)</g), (found) => found[1]).slice(0, 2), ['2025', 'Feb']);
  assert.match(year, /<line class="plot-axis" x1="54\.0" x2="54\.0" y1="294" y2="298"\/><text class="plot-tick" x="54\.0" y="312" text-anchor="middle">2025</);
});

test('the names stand under the chart when it is asked to, where they do not stand at the lines', () => {
  const series = [{ name: 'Average', points: [[0, 10], [100, 20]] }, { name: 'Single <1>', points: [[0, 5], [100, 8]] }];
  const legend = '<div class="stat-legend"><span class="legend-item"><i class="swatch s1"></i>Average</span>'
    + '<span class="legend-item"><i class="swatch s2"></i>Single &lt;1&gt;</span></div>';
  // A narrow chart has no room beside its lines.
  const narrow = draw(375, { series, legend: true });
  assert.ok(narrow.endsWith(`</svg>${legend}<div class="plot-tip" hidden></div>`));
  assert.deepEqual(labels(narrow), []);
  assert.match(narrow, /^<svg class="plot-svg" width="375" height="230" /);
  // A wide one names its lines at their ends, and needs no legend.
  const wide = draw(700, { series, legend: true });
  assert.ok(wide.endsWith(END));
  assert.doesNotMatch(wide, /stat-legend/);
  assert.deepEqual(labels(wide), ['Average', 'Single &lt;1&gt;']);
  // More than four lines are not named at their ends, however wide the chart is.
  const five = Array.from({ length: 5 }, (_, at) => ({ name: `N${at + 1}`, points: [[0, at], [100, at + 1]] }));
  assert.ok(draw(1000, { series: five, legend: true }).endsWith(`</svg><div class="stat-legend">${legendHtml(['N1', 'N2', 'N3', 'N4', 'N5'])}</div><div class="plot-tip" hidden></div>`));
  assert.deepEqual(labels(draw(1000, { series: five, legend: true })), []);
  // A chart whose lines end close together asks for the names under it alone, and its lines get the room.
  const under = draw(700, { series, legend: 'only' });
  assert.ok(under.endsWith(`</svg>${legend}<div class="plot-tip" hidden></div>`));
  assert.deepEqual(labels(under), []);
  assert.deepEqual(lines(under).map((line) => /L(\S+) \S+$/.exec(line)[1]), ['688.0', '688.0']);
  assert.deepEqual(lines(wide).map((line) => /L(\S+) \S+$/.exec(line)[1]), ['572.0', '572.0']);
  assert.ok(draw(375, { series, legend: 'only' }).endsWith(`</svg>${legend}<div class="plot-tip" hidden></div>`));
  // A chart that was not asked to leaves the legend to its page.
  for (const width of [375, 700]) assert.ok(draw(width, { series }).endsWith(END));
  assert.ok(draw(1000, { series: five }).endsWith(END));
  assert.ok(draw(375, { series, legend: false }).endsWith(END));
});

test('the note that follows the pointer leaves out a series without a value on that day', () => {
  // A box that keeps what the chart hangs on it, so that the pointer can be moved.
  const tip = { hidden: true, innerHTML: '', style: {} };
  const heard = {};
  const svg = { addEventListener(type, listener) { heard[type] = listener; }, getBoundingClientRect: () => ({ left: 0 }) };
  const box = { clientWidth: 700, innerHTML: '', querySelector: (selector) => (selector === '.plot-tip' ? tip : selector === 'svg' ? svg : { setAttribute() {} }) };
  drawChart(box, { series: [{ name: 'A', points: [[0, 10], [50, null], [100, 20]] }, { name: 'B', points: [[0, 5], [100, 7]] }] });
  heard.pointermove({ clientX: 183.5 });          // day 25
  assert.equal(tip.innerHTML, `<strong>${formatMedium(25)}</strong><span><i class="swatch s1"></i>A: 10</span><span><i class="swatch s2"></i>B: 5</span>`);
  assert.equal(tip.hidden, false);
  heard.pointermove({ clientX: 442.5 });          // day 75
  assert.equal(tip.innerHTML, `<strong>${formatMedium(75)}</strong><span><i class="swatch s2"></i>B: 5</span>`);
  heard.pointermove({ clientX: 572 });            // day 100
  assert.equal(tip.innerHTML, `<strong>${formatMedium(100)}</strong><span><i class="swatch s1"></i>A: 20</span><span><i class="swatch s2"></i>B: 7</span>`);
  heard.pointerleave();
  assert.equal(tip.hidden, true);
});

test('the value of a series on a day', () => {
  const points = [[1, 5], [3, null], [5, 4]];
  assert.equal(valueAt(points, 0), null);
  assert.equal(valueAt(points, 1), 5);
  assert.equal(valueAt(points, 2), 5);
  assert.equal(valueAt(points, 3), null);
  assert.equal(valueAt(points, 4), null);
  assert.equal(valueAt(points, 5), 4);
  assert.equal(valueAt(points, 99), 4);
  assert.equal(valueAt([], 5), null);
});

test('round times for an axis of times', () => {
  assert.deepEqual(roundTimes(4, 70), [5, 10, 20, 45]);              // eight of them lie in between: every second one
  assert.deepEqual(roundTimes(5, 60), [5, 10, 20, 45]);              // both ends count
  assert.deepEqual(roundTimes(4, 50), [5, 7, 10, 15, 20, 30, 45]);
  assert.deepEqual(roundTimes(0.4, 20000), [0.5, 5, 20, 90, 420, 1800, 7200]);       // all 27 of them, halved twice
  assert.deepEqual(roundTimes(5.2, 6.4), []);                        // nothing round in so short a stretch
  assert.deepEqual(roundTimes(70, 4), []);
});

test('the axis of the values names two of them or more', () => {
  const named = (markup) => Array.from(markup.matchAll(/text-anchor="end">([^<]*)</g), (found) => Number(found[1]));
  // One round time lies between 11.3 and 19.9 seconds: the plain steps take over, and steps of 5 would name 15 alone.
  assert.deepEqual(roundTimes(11.3, 19.9), [15]);
  assert.deepEqual(named(one([[0, 11.3], [100, 19.9]], { yTicks: roundTimes })), [12, 14, 16, 18]);
  assert.deepEqual(named(one([[0, 11.3], [100, 19.9]])), [12, 14, 16, 18]);
  // Whatever the two ends: from two to six values between them, in their order.
  let charts = 0;
  for (const lowest of [0.03, 1, 4.2, 11.3, 96, 1234.5]) {
    for (let span = 0.1; span < 5000; span *= 1.07) {
      const found = named(one([[0, lowest], [100, lowest + span]]));
      const where = `${lowest} to ${lowest + span}: ${found.join(' ')}`;
      assert.ok(found.length >= 2 && found.length <= 6, where);
      found.forEach((value, at) => {
        assert.ok(value >= lowest - 1e-6 && value <= lowest + span + 1e-6, where);
        assert.ok(at === 0 || value > found[at - 1], where);
      });
      charts += 1;
    }
  }
  assert.ok(charts > 900, `${charts} charts`);
});

test('the days that the axis names: years, or the months of a chart of less than two years', () => {
  const ticks = (first, last, room) => dayTicks(isoToDay(first), isoToDay(last), room);
  const names = (first, last, room) => ticks(first, last, room).map((tick) => tick.text).join(' ');
  const days = (first, last, room) => ticks(first, last, room).map((tick) => dayToISO(tick.day)).join(' ');
  // A year: every second month where there is room for eight names, every month where there is room for twelve.
  // A January is named by its year. (Some kinds of English write a month of four or five letters in full.)
  assert.match(names('2025-01-01', '2025-12-31', 8), /^2025 Mar May July? Sept? Nov$/);
  assert.equal(days('2025-01-01', '2025-12-31', 8), '2025-01-01 2025-03-01 2025-05-01 2025-07-01 2025-09-01 2025-11-01');
  assert.match(names('2025-01-01', '2025-12-31', 12), /^2025 Feb Mar Apr May June? July? Aug Sept? Oct Nov Dec$/);
  assert.equal(ticks('2025-01-01', '2025-12-31', 12).length, 12);
  assert.match(names('2025-01-01', '2025-12-31', 4), /^2025 Apr July? Oct$/);
  assert.match(names('2025-01-01', '2025-12-31', 2), /^2025 July?$/);
  // Only a month that begins within the chart is named.
  assert.deepEqual(ticks('2025-03-10', '2025-03-25', 8), []);
  assert.match(names('2025-03-01', '2025-03-25', 8), /^Mar$/);
  assert.match(names('2025-03-02', '2025-04-01', 8), /^Apr$/);
  assert.equal(days('2025-11-20', '2026-02-10', 8), '2025-12-01 2026-01-01 2026-02-01');
  assert.match(names('2025-11-20', '2026-02-10', 8), /^Dec 2026 Feb$/);
  assert.equal(days('2024-02-29', '2024-02-29', 8), '');
  assert.equal(days('2024-03-01', '2024-03-01', 8), '2024-03-01');
  // Nearly two years: every third month, or the Januaries alone where there is room for two names.
  assert.match(names('2024-01-02', '2025-12-31', 8), /^Apr July? Oct 2025 Apr July? Oct$/);
  assert.equal(names('2024-01-02', '2025-12-31', 2), '2025');
  assert.equal(days('2024-01-02', '2025-12-31', 2), '2025-01-01');

  // From two years (730 days) on the years are named: every one, every second from eleven years on, every fifth
  // from twenty-five on, or fewer where they have no room. The year the chart begins in is not named.
  assert.equal(names('2024-01-01', '2025-12-31', 8), '2025');
  assert.equal(names('2003-01-01', '2026-12-16', 14), '2004 2006 2008 2010 2012 2014 2016 2018 2020 2022 2024 2026');
  assert.equal(days('2003-01-01', '2026-12-16', 14).slice(0, 21), '2004-01-01 2006-01-01');
  assert.equal(names('2003-01-01', '2026-12-16', 6), '2005 2010 2015 2020 2025');
  assert.equal(names('2003-01-01', '2026-12-16', 2), '2020');
  assert.equal(names('2016-06-01', '2026-12-16', 14), '2017 2018 2019 2020 2021 2022 2023 2024 2025 2026');
  assert.equal(names('2016-06-01', '2026-12-16', 5), '2018 2020 2022 2024 2026');
  assert.equal(names('1982-06-05', '2026-12-16', 14), '1985 1990 1995 2000 2005 2010 2015 2020 2025');
  assert.equal(names('1982-06-05', '2026-12-16', 4), '2000 2020');

  // Whatever the chart: the first days of months within it, in their order, and no more than fit side by side.
  let months = 0;
  let years = 0;
  for (let first = isoToDay('2019-11-03'); first < isoToDay('2021-03-01'); first += 37) {
    for (const length of [0, 1, 27, 28, 31, 59, 200, 365, 366, 700, 729, 730, 731, 1500, 4000, 9000, 16000]) {
      for (const room of [2, 3, 6, 8, 13, 26]) {
        const found = dayTicks(first, first + length, room);
        const where = `${dayToISO(first)} and ${length} days, room for ${room}`;
        assert.ok(found.length <= room + 1, where);
        found.forEach((tick, at) => {
          assert.ok(tick.day >= first && tick.day <= first + length, where);
          assert.ok(dayToISO(tick.day).endsWith('-01'), where);
          assert.ok(at === 0 || tick.day > found[at - 1].day, where);
          assert.ok(tick.text.length > 0 && tick.text.length <= 5, where);
          assert.equal(/^\d{4}$/.test(tick.text), dayToISO(tick.day).endsWith('-01-01'), where);
          if (/^\d{4}$/.test(tick.text)) assert.equal(tick.text, dayToISO(tick.day).slice(0, 4), where);
        });
        if (length >= 730) years += found.length;
        else months += found.length;
        if (length >= 730) assert.ok(found.every((tick) => /^\d{4}$/.test(tick.text)), where);
      }
    }
  }
  assert.ok(months > 1000 && years > 1000, `${months} names of months, ${years} of years`);
});

test('a chart names the days its axis has room for', () => {
  const texts = (markup) => Array.from(markup.matchAll(/text-anchor="middle">([^<]*)</g), (found) => found[1]);
  const year = [{ name: 'A', points: [[isoToDay('2025-01-01'), 10], [isoToDay('2025-12-31'), 20]] }];
  // 700 wide, with the name beside the line: 518 for the days, room for fourteen names.
  assert.equal(texts(draw(700, { series: year })).length, 12);
  // 375 wide: 309 for the days, room for eight names.
  assert.match(texts(draw(375, { series: year })).join(' '), /^2025 Mar May July? Sept? Nov$/);
  // Each name stands under its day, with a mark on the axis: 1 March 2025 is day 59 of 364.
  assert.match(draw(375, { series: year }), /<line class="plot-axis" x1="104\.1" x2="104\.1" y1="204" y2="208"\/><text class="plot-tick" x="104\.1" y="222" text-anchor="middle">Mar</);
  // Many years: every second one, or every fifth where the chart is narrow.
  const long = [{ name: 'A', points: [[isoToDay('2003-01-01'), 10], [isoToDay('2026-12-16'), 20]] }];
  assert.deepEqual(texts(draw(700, { series: long })), ['2004', '2006', '2008', '2010', '2012', '2014', '2016', '2018', '2020', '2022', '2024', '2026']);
  assert.deepEqual(texts(draw(375, { series: long })), ['2005', '2010', '2015', '2020', '2025']);
  // Less than a month, with no first day of a month in it: the day the chart begins with is named in full,
  // under the left end of the axis. One value alone is such a chart too.
  const weeks = [{ name: 'A', points: [[isoToDay('2025-03-10'), 10], [isoToDay('2025-03-25'), 20]] }];
  assert.deepEqual(texts(draw(375, { series: weeks })), ['Mar 10, 2025']);
  assert.match(draw(375, { series: weeks }), /<text class="plot-tick" x="54\.0" y="222" text-anchor="middle">Mar 10, 2025</);
  assert.deepEqual(texts(draw(700, { series: [{ name: 'A', points: [[isoToDay('2019-12-14'), 25.27]] }] })), ['Dec 14, 2019']);
  // A month that begins within the chart is still named alone.
  assert.match(texts(draw(375, { series: [{ name: 'A', points: [[isoToDay('2025-03-01'), 10], [isoToDay('2025-03-25'), 20]] }] })).join(' '), /^Mar$/);
});
