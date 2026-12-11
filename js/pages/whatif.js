// Cubing Time Machine – your times in history (whatif.html): until when would a result have been in the top N?

import {
  $, start, loadEveryone, loadPerson, fillSelect, regionOptions, regionName, hasKind, params, writeParams, personPicker, note,
  reasonOf, number, esc,
} from '../ui/kit.js';
import { membersOf, crossingDays } from '../core/lookup.js';
import { readResult, resultHint } from '../core/input.js';
import { formatResult } from '../core/format.js';
import { formatMedium } from '../core/dates.js';
import { bestAt } from '../core/person.js';
import { ranksResults } from '../core/lists.js';

start(async (meta) => {
  const query = params();
  fillSelect($('region'), regionOptions(meta), query.get('region') || 'world');
  if (query.get('top')) $('top').value = query.get('top');
  const topOf = () => Math.max(1, Math.min(100000, Math.floor(Number($('top').value)) || 100));
  let picked = '';

  // One row per event and kind that a result can be ranked in.
  const rows = [];
  for (const event of meta.events) {
    for (const kind of ['single', 'average']) {
      if (hasKind(event, kind) && ranksResults(event, kind) && event.everyone && Object.hasOwn(event.everyone, kind)) rows.push({ event, kind, token: 0 });
    }
  }
  $('table-head').innerHTML = '<tr><th scope="col" class="col-name">Event</th><th scope="col">Your result</th>'
    + '<th scope="col" class="col-num">Rank now</th><th scope="col" id="top-head"></th><th scope="col">No. 1 until</th></tr>';
  $('table-body').innerHTML = rows.map((row, i) => {
    const hint = resultHint(row.event.format, row.kind);
    return `<tr><td class="col-name">${esc(row.event.name)} <span class="quiet">${row.kind}</span></td>`
      + `<td><input type="text" data-row="${i}" maxlength="16" autocomplete="off" spellcheck="false" placeholder="${esc(hint.placeholder)}" `
      + `aria-label="${esc(`${row.event.name} ${row.kind}`)}"></td><td class="col-num"></td><td></td><td></td></tr>`;
  }).join('');
  $('table').hidden = false;
  rows.forEach((row, i) => {
    const cells = $('table-body').rows[i].cells;
    Object.assign(row, { input: cells[1].firstChild, rank: cells[2], top: cells[3], one: cells[4] });
  });

  async function work(row) {
    const token = ++row.token;
    const parsed = readResult(row.input.value, row.event.format, row.kind);
    row.top.textContent = '';
    row.one.textContent = '';
    if (!parsed || parsed.error) {
      row.rank.textContent = parsed ? `Type ${resultHint(row.event.format, row.kind).expected}.` : '';
      return;
    }
    row.rank.textContent = '…';
    try {
      const file = await loadEveryone(row.event.id, row.kind);
      if (token !== row.token) return;
      const region = $('region').value;
      if (!file.members.has(region)) file.members.set(region, membersOf(file.everyone, meta, region));
      const crossing = crossingDays(file.everyone, file.members.get(region), parsed.value);
      const first = row.event[row.kind].firstDay;
      const until = (place) => (crossing.length < place ? 'still today' : crossing[place - 1] <= first ? 'never' : formatMedium(crossing[place - 1]));
      row.rank.textContent = number(crossing.length + 1);
      row.top.textContent = until(topOf());
      row.one.textContent = until(1);
    } catch (error) {
      if (token === row.token) row.rank.textContent = `not loaded (${reasonOf(error)})`;
    }
  }

  function all() {
    $('top-head').textContent = `In the top ${number(topOf())} until`;
    note(`Places in ${regionName(meta, $('region').value)}. A result is in the top ${number(topOf())} until the day that many people had a better one.`);
    writeParams({ region: $('region').value === 'world' ? '' : $('region').value, top: topOf() === 100 ? '' : topOf(), id: picked });
    for (const row of rows) if (row.input.value.trim() !== '') work(row);
  }

  let timer = 0;
  $('table-body').addEventListener('input', (event) => {
    const row = rows[event.target.dataset.row];
    if (!row) return;
    clearTimeout(timer);
    timer = setTimeout(() => work(row), 400);
  });
  $('region').addEventListener('change', all);
  $('top').addEventListener('change', all);

  async function fill(id, name) {
    try {
      const person = await loadPerson(id);
      if (!person) {
        $('wca-picked').textContent = `Nobody has the WCA ID ${id}.`;
        return;
      }
      picked = id;
      $('wca-picked').textContent = `${name || person.name} (${id}): current personal bests`;
      for (const row of rows) {
        const lists = person.bests[row.event.id];
        const best = lists ? bestAt(lists[row.kind === 'single' ? 0 : 1], meta.lastDay) : null;
        row.input.value = best ? formatResult(best.value, row.event.format, row.kind) : '';
        row.rank.textContent = '';
        row.top.textContent = '';
        row.one.textContent = '';
      }
      all();
    } catch (error) {
      $('wca-picked').textContent = `The profile could not be loaded (${reasonOf(error)}).`;
    }
  }
  personPicker($('wca'), $('wca-list'), meta, fill);
  all();
  const asked = (query.get('id') || '').toUpperCase();
  if (asked) await fill(asked, '');
});
