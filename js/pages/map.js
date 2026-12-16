// Cubing Time Machine – world map (map.html): the countries shaded by their national record or by how many
// people they have in the world's list, on any day. The outlines come from js/ui/worldmap.js.

import {
  $, start, loadRanking, fillSelect, eventOptions, KINDS, clampDay, dayField, readDay, params, writeParams, showTable, note, reasonOf, number, esc,
} from '../ui/kit.js';
import { rankingAt } from '../core/engine.js';
import { firstOf } from '../core/statlib.js';
import { recordsAt, regionKeysOfCountry } from '../core/stats.js';
import { formatResult } from '../core/format.js';
import { isoToDay, dayToISO, formatLong } from '../core/dates.js';
import { plural, nth } from '../core/text.js';
import { largestTop, listFile } from '../core/lists.js';
import { VIEW, SHAPES, POINTS, NAMES } from '../ui/worldmap.js';

const SQUARE = 80;            // the side of the square of a country that is too small for the map
const RECORD_STEPS = [5, 15, 30, 60];                 // the best five countries are the darkest, and so on
const RECORD_LABELS = ['1st to 5th', '6th to 15th', '16th to 30th', '31st to 60th', 'further back'];

start(async (meta) => {
  const query = params();
  fillSelect($('kind'), KINDS, query.get('type') || 'single');
  fillSelect($('event'), eventOptions(meta, $('kind').value), query.get('event') || '333');
  const shades = [['record', 'The national record'], ['top', `People in the world's top ${number(meta.topN)}`]];
  if (largestTop(meta) > meta.topN) shades.push(['deep', `People in the world's top ${number(largestTop(meta))}`]);
  fillSelect($('shade'), shades, query.get('shade') || 'record');
  dayField($('date'), meta, clampDay(meta, isoToDay(query.get('date'))));
  const nameOf = new Map(Object.entries(NAMES));
  for (const country of Object.values(meta.countries)) if (country[1]) nameOf.set(country[1], country[0]);

  // The map is drawn once; a new day only changes the classes of its lands.
  $('chart').innerHTML = `<svg class="map-svg" viewBox="0 0 ${VIEW[0]} ${VIEW[1]}" role="img" aria-label="Map of the world">`
    + Object.entries(SHAPES).map(([key, path]) => `<path class="map-land" data-key="${esc(key)}" d="${path}"/>`).join('')
    + Object.entries(POINTS).map(([key, [x, y]]) => `<rect class="map-land map-dot" data-key="${esc(key)}" x="${x - SQUARE / 2}" y="${y - SQUARE / 2}" `
      + `width="${SQUARE}" height="${SQUARE}"/>`).join('')
    + '</svg><div class="plot-tip" hidden></div>';
  const lands = Array.from($('chart').querySelectorAll('[data-key]'));
  let shown = new Map();        // code of a country -> { amount, text, step }
  let token = 0;

  async function run(whole) {
    const mine = ++token;
    const event = meta.events.find((item) => item.id === $('event').value);
    const kind = $('kind').value;
    const shade = $('shade').value;
    const first = event[kind].firstDay;
    const day = Math.max(first, clampDay(meta, readDay($('date'))));
    $('slider').min = first;
    $('slider').max = meta.lastDay;
    $('slider').value = day;
    $('date').value = dayToISO(day);
    try {
      const values = new Map();
      let labels = RECORD_LABELS;
      if (shade === 'record') {
        const file = await loadRanking(event.id, 'records');
        if (mine !== token) return;
        const table = file[kind];
        const regions = file.countries.map((id) => regionKeysOfCountry(meta, id));
        const records = Array.from(recordsAt(table, regions, day)).filter(([key]) => /^[A-Z]{2}$/.test(key)).sort((x, y) => x[1].value - y[1].value);
        records.forEach(([key, record], i) => {
          const place = i > 0 && record.value === records[i - 1][1].value ? values.get(records[i - 1][0]).place : i + 1;
          values.set(key, { place, amount: record.value, text: formatResult(record.value, event.format, kind),
            step: 5 - RECORD_STEPS.filter((limit) => place > limit).length });
        });
      } else {
        const size = shade === 'deep' ? largestTop(meta) : meta.topN;
        const file = await loadRanking(event.id, listFile(meta, event, 'world', size));
        if (mine !== token) return;
        const table = file[kind];
        const counts = new Map();
        for (const { row } of firstOf(rankingAt(table, file.persons.length, day, size), table, size)) counts.set(table.k[row], (counts.get(table.k[row]) || 0) + 1);
        const limits = [2, 5, 10, 20].map((limit) => (limit * size) / 100);
        labels = [`${number(limits[3])} or more`, ...[3, 2, 1].map((i) => `${number(limits[i - 1])} to ${number(limits[i] - 1)}`), `1 to ${number(limits[0] - 1)}`];
        if (limits[0] === 2) labels[4] = '1';
        const ordered = Array.from(counts, ([country, count]) => [(meta.countries[file.countries[country]] || [])[1], count])
          .filter(([key]) => key).sort((x, y) => y[1] - x[1]);
        ordered.forEach(([key, count], i) => {
          const place = i > 0 && count === ordered[i - 1][1] ? values.get(ordered[i - 1][0]).place : i + 1;
          values.set(key, { place, amount: count, text: plural(count, 'person', 'people'), step: 1 + limits.filter((limit) => count >= limit).length });
        });
      }
      shown = values;
      for (const land of lands) {
        const value = values.get(land.dataset.key);
        land.setAttribute('class', `map-land${land.tagName === 'rect' ? ' map-dot' : ''}${value ? ` q${value.step}` : ''}`);
      }
      const what = shade === 'record' ? `a national record in ${event.name} ${kind}` : `somebody in the world's top ${number(shade === 'deep' ? largestTop(meta) : meta.topN)} of ${event.name} ${kind}`;
      const best = Array.from(values).sort((x, y) => x[1].place - y[1].place)[0];
      $('lead').textContent = values.size === 0 ? `On ${formatLong(day)} no country had ${what} yet.`
        : `On ${formatLong(day)}, ${plural(values.size, 'country', 'countries')} had ${what}; ${nameOf.get(best[0]) || best[0]} led with ${best[1].text}.`;
      $('legend').innerHTML = `<span>${shade === 'record' ? 'Place among the national records:' : 'People in the list:'}</span>`
        + labels.map((label, i) => `<span class="legend-item"><i class="map-key q${5 - i}"></i>${esc(label)}</span>`).join('')
        + '<span class="legend-item"><i class="map-key"></i>none</span>';
      note('');
      if (!whole) return;
      writeParams({ event: event.id, type: kind, shade: shade === 'record' ? '' : shade, date: day === meta.lastDay ? '' : dayToISO(day) });
      const link = (key) => (event.regions && Object.hasOwn(event.regions, key)
        ? `<a href="rankings.html?event=${encodeURIComponent(event.id)}&amp;type=${kind}&amp;region=${key}&amp;date=${dayToISO(day)}">${esc(nameOf.get(key) || key)}</a>`
        : esc(nameOf.get(key) || key));
      showTable(`<tr><th scope="col" class="col-rank">#</th><th scope="col" class="col-name">Country</th>`
        + `<th scope="col" class="col-num">${shade === 'record' ? 'National record' : 'People in the list'}</th></tr>`,
      Array.from(values).sort((x, y) => x[1].place - y[1].place || (nameOf.get(x[0]) || '').localeCompare(nameOf.get(y[0]) || ''))
        .map(([key, value]) => `<tr><td class="col-rank">${number(value.place)}</td><td class="col-name">${link(key)}</td>`
          + `<td class="col-num"><strong>${esc(shade === 'record' ? value.text : number(value.amount))}</strong></td></tr>`).join(''));
    } catch (error) {
      if (mine === token) note(`This could not be loaded (${reasonOf(error)}).`);
    }
  }

  // The note that follows the pointer: the name of the land and what it has.
  const tip = $('chart').querySelector('.plot-tip');
  const svg = $('chart').querySelector('svg');
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });
  svg.addEventListener('pointermove', (event) => {
    const land = event.target.closest('[data-key]');
    if (!land) {
      tip.hidden = true;
      return;
    }
    const value = shown.get(land.dataset.key);
    tip.innerHTML = `<strong>${esc(nameOf.get(land.dataset.key) || '')}</strong><span>${value ? `${esc(value.text)} · ${nth(value.place)}` : 'nothing yet'}</span>`;
    tip.hidden = false;
    const box = $('chart').getBoundingClientRect();
    tip.style.left = `${Math.min(event.clientX - box.left + 14, box.width - 170)}px`;
    tip.style.top = `${event.clientY - box.top + 14}px`;
  });

  $('kind').addEventListener('change', () => {
    fillSelect($('event'), eventOptions(meta, $('kind').value), $('event').value);
    run(true);
  });
  for (const id of ['event', 'shade', 'date']) $(id).addEventListener('change', () => run(true));
  // Dragging moves the map through time; the table and the address follow when the slider is let go.
  $('slider').addEventListener('input', () => {
    $('date').value = dayToISO(Number($('slider').value));
    run(false);
  });
  $('slider').addEventListener('change', () => {
    $('date').value = dayToISO(Number($('slider').value));
    run(true);
  });
  run(true);
});
