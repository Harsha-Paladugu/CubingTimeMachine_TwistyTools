// Cubing Time Machine – {{heading}} ({{name}}.html): say here in one line what the page shows.
//
// A page of the further statistics has three parts:
//   {{name}}.html            the frame: header, menu, the controls and an empty place for the results
//   js/pages/{{name}}.js     this file: reads the controls, loads what it needs and writes the results
//   js/core/statlib.js       the arithmetic, without a document, so that tests/statlib.test.mjs can test it
// js/ui/kit.js has what every such page needs: start(), the loaders (every file is asked for once and kept),
// the controls and the address. js/ui/plot.js draws a line chart into <div id="chart">.
//
// This starter shows the first ten of the world's ranking on the chosen day. Replace run() with your own.

import {
  $, start, loadRanking, fillSelect, eventOptions, KINDS, clampDay, dayField, readDay, params, writeParams, personLink, showTable, note,
  reasonOf, countryName, number, esc,
} from '../ui/kit.js';
import { rankingAt } from '../core/engine.js';
import { formatResult } from '../core/format.js';
import { isoToDay, dayToISO, formatLong } from '../core/dates.js';

const SHOWN = 10;

start(async (meta) => {
  // 1. The controls, set from the address (so that a link opens the same view).
  const query = params();
  fillSelect($('kind'), KINDS, query.get('type') || 'single');
  fillSelect($('event'), eventOptions(meta, $('kind').value), query.get('event') || '333');
  dayField($('date'), meta, clampDay(meta, isoToDay(query.get('date'))));
  let token = 0;

  // 2. Work the answer out and show it. Every run has a number: an answer that arrives late is dropped.
  async function run() {
    const mine = ++token;
    const event = meta.events.find((item) => item.id === $('event').value);
    const kind = $('kind').value;
    const day = clampDay(meta, readDay($('date')));
    writeParams({ event: event.id, type: kind, date: day === meta.lastDay ? '' : dayToISO(day) });
    note('Loading…');
    try {
      const file = await loadRanking(event.id, 'world');
      if (mine !== token) return;
      const table = file[kind];
      const ranking = rankingAt(table, file.persons.length, day, SHOWN);
      $('lead').textContent = `The first ${number(ranking.length)} of the world in ${event.name} ${kind} on ${formatLong(day)}.`;
      note('');
      showTable('<tr><th scope="col" class="col-rank">#</th><th scope="col" class="col-name">Name</th><th scope="col">Country</th>'
        + '<th scope="col" class="col-num">Result</th></tr>',
      ranking.map(({ rank, row }) => `<tr><td class="col-rank">${number(rank)}</td>`
        + `<td class="col-name">${personLink(...file.persons[table.p[row]])}</td><td>${esc(countryName(meta, file.countries[table.k[row]]))}</td>`
        + `<td class="col-num"><strong>${esc(formatResult(table.v[row], event.format, kind))}</strong></td></tr>`).join(''));
    } catch (error) {
      if (mine === token) note(`This could not be loaded (${reasonOf(error)}).`);
    }
  }

  // 3. Run again whenever a control changes.
  $('kind').addEventListener('change', () => {
    fillSelect($('event'), eventOptions(meta, $('kind').value), $('event').value);
    run();
  });
  for (const id of ['event', 'date']) $(id).addEventListener('change', run);
  run();
});
