// Cubing Time Machine – country race (countries.html): how many people each country had in the world's list.

import {
  $, start, loadRanking, fillSelect, eventOptions, KINDS, clampDay, dayField, readDay, params, writeParams, showTable, note, reasonOf,
  countryName, number, esc,
} from '../ui/kit.js';
import { rankingAt } from '../core/engine.js';
import { firstOf } from '../core/statlib.js';
import { isoToDay, dayToISO, formatLong, yearOf } from '../core/dates.js';
import { plural } from '../core/text.js';
import { largestTop, listFile } from '../core/lists.js';
import { drawChart, legendHtml } from '../ui/plot.js';

const EVERY = 91;             // the list is looked at four times a year
const LINES = 8;

start(async (meta) => {
  const query = params();
  fillSelect($('kind'), KINDS, query.get('type') || 'single');
  fillSelect($('event'), eventOptions(meta, $('kind').value), query.get('event') || '333');
  const sizes = [[String(meta.topN), `Top ${number(meta.topN)}`]];
  if (largestTop(meta) > meta.topN) sizes.push([String(largestTop(meta)), `Top ${number(largestTop(meta))}`]);
  fillSelect($('size'), sizes, query.get('top') || String(meta.topN));
  dayField($('date'), meta, clampDay(meta, isoToDay(query.get('date'))));
  let token = 0;

  async function run() {
    const mine = ++token;
    const event = meta.events.find((item) => item.id === $('event').value);
    const kind = $('kind').value;
    const size = Number($('size').value);
    const day = clampDay(meta, readDay($('date')));
    writeParams({ event: event.id, type: kind, top: size === meta.topN ? '' : size, date: day === meta.lastDay ? '' : dayToISO(day) });
    note('Loading…');
    try {
      const file = await loadRanking(event.id, listFile(meta, event, 'world', size));
      if (mine !== token) return;
      const table = file[kind];
      const countOn = (when) => {
        const counts = new Map();
        // Exactly `size` people: of those who share the last place, the ones who got there first.
        for (const { row } of firstOf(rankingAt(table, file.persons.length, when, size), table, size)) counts.set(table.k[row], (counts.get(table.k[row]) || 0) + 1);
        return counts;
      };
      // The race: one look at the list every quarter of a year, and one on the newest day.
      const days = [];
      for (let when = table.d[0]; when < meta.lastDay; when += EVERY) days.push(when);
      days.push(meta.lastDay);
      const history = new Map();    // country -> [[day, people], ...]
      days.forEach((when) => {
        const counts = countOn(when);
        for (const [country, count] of counts) {
          if (!history.has(country)) history.set(country, []);
          history.get(country).push([when, count]);
        }
        for (const [country, points] of history) if (!counts.has(country) && points[points.length - 1][1] !== 0) points.push([when, 0]);
      });
      const peak = (points) => points.reduce((best, point) => (point[1] > best[1] ? point : best));
      const leaders = Array.from(history).sort((x, y) => peak(y[1])[1] - peak(x[1])[1]).slice(0, LINES);
      const nameOf = (country) => countryName(meta, file.countries[country]);
      drawChart($('chart'), { series: leaders.map(([country, points]) => ({ name: nameOf(country), points })), yWhole: true, yFormat: number,
        label: `People of each country in the top ${number(size)}` });
      $('legend').innerHTML = legendHtml(leaders.map(([country]) => nameOf(country)));

      const today = Array.from(countOn(day)).sort((x, y) => y[1] - x[1] || nameOf(x[0]).localeCompare(nameOf(y[0])));
      const listed = today.reduce((sum, item) => sum + item[1], 0);
      $('lead').textContent = today.length === 0 ? `Nobody had a ${event.name} ${kind} yet on ${formatLong(day)}.`
        : `On ${formatLong(day)} the ${number(listed)} people in the world's top ${number(size)} of ${event.name} ${kind} came from `
          + `${plural(today.length, 'country', 'countries')}; ${nameOf(today[0][0])} had the most with ${number(today[0][1])}.`;
      note(history.size > LINES ? `The chart shows the ${LINES} countries with the highest peaks of ${number(history.size)} that ever had somebody in the list.` : '');
      showTable('<tr><th scope="col" class="col-rank">#</th><th scope="col" class="col-name">Country</th><th scope="col" class="col-num">People in the list</th>'
        + '<th scope="col" class="col-num">Share</th><th scope="col" class="col-num">Most ever</th><th scope="col">In</th></tr>',
      today.map(([country, count], i) => {
        const most = peak(history.get(country) || [[day, count]]);
        return `<tr><td class="col-rank">${i + 1}</td><td class="col-name">${esc(nameOf(country))}</td><td class="col-num"><strong>${number(count)}</strong></td>`
          + `<td class="col-num">${Math.round((count / listed) * 100)}%</td><td class="col-num">${number(Math.max(most[1], count))}</td>`
          + `<td>${most[1] > count ? yearOf(most[0]) : yearOf(day)}</td></tr>`;
      }).join(''));
    } catch (error) {
      if (mine === token) note(`This could not be loaded (${reasonOf(error)}).`);
    }
  }

  $('kind').addEventListener('change', () => {
    fillSelect($('event'), eventOptions(meta, $('kind').value), $('event').value);
    run();
  });
  for (const id of ['event', 'size', 'date']) $(id).addEventListener('change', run);
  run();
});
