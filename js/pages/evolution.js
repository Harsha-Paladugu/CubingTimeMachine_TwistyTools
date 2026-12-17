// Cubing Time Machine – record evolution (evolution.html): the results in places 1, 10 and 100 of a ranking over
// time, singles and averages on one chart, with the values at the end of each year as a table.
//
// The ranking file of a region (data/<event>/<region>.json) holds every result that made its top 100, so it knows
// each of the three places on every day. js/core/statlib.js works them out (placeHistory).

import {
  $, start, loadRanking, fillSelect, regionOptions, regionName, eventOptions, KINDS, clampDay, dayField, readDay, params, writeParams, showTable,
  note, reasonOf, esc,
} from '../ui/kit.js';
import { placeHistory } from '../core/statlib.js';
import { formatResult, decodeMulti } from '../core/format.js';
import { isoToDay, dayToISO, formatLong, formatMedium, yearOf, startOfYear } from '../core/dates.js';
import { fileListed } from '../core/lists.js';
import { drawChart, legendHtml, valueAt } from '../ui/plot.js';

const PLACES = [1, 10, 100];
const OLD_STYLE = 1000000000;       // from here on a Multi-Blind result is one of the old kind: cubes solved, no points
const MODERN = isoToDay('2003-01-01');      // the chart begins with the modern WCA era, as that of the rankings does;
                                            // the lone championship of 1982 is in the table
// Round times for the axis, in seconds: 1, 2 and 5 times a power of ten would name 1:40 and 3:20.
const ROUND_TIMES = [0.5, 1, 2, 3, 5, 7, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 420, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200, 10800, 14400];

/** The round times between two ends of the axis, thinned out to seven at most. */
function timeTicks(lowest, highest) {
  let ticks = ROUND_TIMES.filter((seconds) => seconds >= lowest && seconds <= highest);
  while (ticks.length > 7) ticks = ticks.filter((_tick, at) => at % 2 === 0);
  return ticks;
}

start(async (meta) => {
  const query = params();
  fillSelect($('event'), eventOptions(meta), query.get('event') || '333');
  fillSelect($('region'), regionOptions(meta), query.get('region') || 'world');
  dayField($('date'), meta, clampDay(meta, isoToDay(query.get('date'))));
  let token = 0;

  /** Nothing to chart: one sentence says why. */
  function showNothing(text) {
    $('lead').textContent = text;
    drawChart($('chart'), { series: [] });
    $('legend').innerHTML = '';
    showTable('', '');
    note('');
  }

  async function run() {
    const mine = ++token;
    const event = meta.events.find((item) => item.id === $('event').value);
    const region = $('region').value;
    const day = clampDay(meta, readDay($('date')));
    writeParams({ event: event.id, region: region === 'world' ? '' : region, date: day === meta.lastDay ? '' : dayToISO(day) });
    const where = regionName(meta, region);
    if (!fileListed(event, region)) {
      showNothing(`No ${event.name} results in ${where}.`);
      return;
    }
    note('Loading…');
    try {
      const file = await loadRanking(event.id, region);
      if (mine !== token) return;
      // One line per place and kind, each as [[day, result], ...]; a line that never began has no points. In this
      // order neighbours on the chart are neighbours in the colours, which are chosen to be told apart.
      const lines = PLACES.flatMap((place) => KINDS.map(([kind, label]) => ({
        kind, name: `${label} No. ${place}`, points: placeHistory(file[kind], place, day),
      })));
      const drawn = lines.filter((line) => line.points.length > 0);
      if (drawn.length === 0) {
        showNothing(`No ${event.name} results in ${where} by ${formatLong(day)}.`);
        return;
      }

      // What a result is worth on the axis: seconds, moves, or the points of a Multi-Blind result. Old-style
      // Multi-Blind results count cubes and share no measure with the others: next to those they are left out.
      const results = drawn.flatMap((line) => line.points.map((point) => point[1]));
      const multi = event.format === 'multi';
      const allOld = multi && results.every((value) => value >= OLD_STYLE);
      const mixed = multi && !allOld && results.some((value) => value >= OLD_STYLE);
      const charted = (value) => !(mixed && value >= OLD_STYLE);
      const toAxis = (value, kind) => {
        if (multi) return allOld ? decodeMulti(value).solved : decodeMulti(value).points;
        return event.format === 'number' && kind === 'single' ? value : value / 100;
      };
      const yFormat = event.format === 'time' ? (seconds) => formatResult(Math.round(seconds * 100), 'time', 'single')
        : (amount) => (Number.isInteger(amount) ? String(amount) : amount.toFixed(2));
      // A date before the modern era is charted from the first result on.
      const from = day > MODERN ? MODERN : meta.firstDay;
      const since = (points) => {
        const standing = valueAt(points, from - 1);
        const later = points.filter((point) => point[0] >= from);
        return standing === null ? later : [[from, standing], ...later];
      };
      const series = lines.map((line) => ({
        name: line.name, points: since(line.points.filter((point) => charted(point[1]))).map(([when, value]) => [when, toAxis(value, line.kind)]),
      }));
      drawChart($('chart'), { series, step: true, until: day, yLog: event.format === 'time', yWhole: multi, yPad: 0.04, yFormat,
        ...(event.format === 'time' ? { yTicks: timeTicks } : {}),
        label: `Results in places 1, 10 and 100 in ${event.name} in ${where} over time` });
      $('legend').innerHTML = legendHtml(series.map((item) => (item.points.length ? item.name : '')));

      $('lead').textContent = `Places 1, 10 and 100 in ${event.name} in ${where}, up to ${formatLong(day)}.`;
      note(!multi ? '' : allOld ? 'The chart counts cubes solved.'
        : `The chart counts points: cubes solved minus cubes missed.${mixed ? ' Old-style results are in the table only.' : ''}`);

      // The same as a table: the chosen date, then the end of every year before it, back to the first result.
      // A year that changed nothing is left out.
      const stops = [day];
      for (let year = yearOf(day) - 1; year >= yearOf(Math.min(...drawn.map((line) => line.points[0][0]))); year--) stops.push(startOfYear(year + 1) - 1);
      const cells = stops.map((stop) => drawn.map((line) => {
        const value = valueAt(line.points, stop);
        return `<td class="col-num">${value === null ? '' : esc(formatResult(value, event.format, line.kind))}</td>`;
      }).join(''));
      showTable(`<tr><th scope="col">Date</th>${drawn.map((line) => `<th scope="col" class="col-num">${esc(line.name)}</th>`).join('')}</tr>`,
        stops.map((stop, at) => (at > 0 && cells[at] === cells[at + 1] ? '' : `<tr><th scope="row">${esc(formatMedium(stop))}</th>${cells[at]}</tr>`)).join(''));
    } catch (error) {
      if (mine === token) note(`Could not load this (${reasonOf(error)}).`);
    }
  }

  for (const id of ['event', 'region', 'date']) $(id).addEventListener('change', run);
  run();
});
