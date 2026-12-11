// Cubing Time Machine – head-to-head (versus.html): the personal bests of two people in one event through time.

import {
  $, start, loadPerson, fillSelect, KINDS, params, writeParams, personPicker, personLink, showTable, note, reasonOf, number, esc,
} from '../ui/kit.js';
import { formatResult } from '../core/format.js';
import { formatMedium, formatLong } from '../core/dates.js';
import { splitName } from '../core/text.js';
import { compareBests } from '../core/statlib.js';
import { drawChart, legendHtml } from '../ui/plot.js';

start(async (meta) => {
  const query = params();
  const people = { a: null, b: null };
  fillSelect($('kind'), KINDS, query.get('type') || 'average');
  fillSelect($('event'), meta.events.map((event) => [event.id, event.name]), query.get('event') || '333');
  const short = (person) => splitName(person.name)[0];

  function run() {
    const { a, b } = people;
    const kind = $('kind').value;
    $('chart').innerHTML = '';
    $('legend').innerHTML = '';
    showTable('', '');
    writeParams({ a: a ? a.id : '', b: b ? b.id : '', event: $('event').value, type: kind });
    if (!a || !b) {
      $('lead').textContent = 'Look up two competitors to compare them.';
      note('');
      return;
    }
    // Only the events both of them have a result of that kind in can be compared.
    const at = kind === 'single' ? 0 : 1;
    const shared = meta.events.filter((event) => a.bests[event.id]?.[at].length && b.bests[event.id]?.[at].length);
    if (shared.length === 0) {
      $('lead').textContent = `${short(a)} and ${short(b)} have no event in common with ${kind === 'single' ? 'a single' : 'an average'}.`;
      return;
    }
    fillSelect($('event'), shared.map((event) => [event.id, event.name]), $('event').value);
    const event = shared.find((item) => item.id === $('event').value);
    const lists = [a.bests[event.id][at], b.bests[event.id][at]];
    const result = compareBests(lists[0], lists[1], meta.lastDay);
    const show = (value) => formatResult(value, event.format, kind);
    const points = (list) => list.reduce((all, value, i) => (i % 2 ? all : [...all, [value, list[i + 1]]]), []);
    drawChart($('chart'), { series: [{ name: short(a), points: points(lists[0]) }, { name: short(b), points: points(lists[1]) }],
      step: true, yFormat: show, until: meta.lastDay, label: `Personal bests of ${short(a)} and ${short(b)}` });
    $('legend').innerHTML = legendHtml([short(a), short(b)]);
    const total = result.a + result.b + result.level;
    const share = (days) => `${number(days)} days (${Math.round((days / total) * 100)}%)`;
    const now = result.changes[result.changes.length - 1];
    $('lead').textContent = `${event.name} ${kind}: since ${formatLong(result.from)}, the first day both had a result, `
      + `${short(a)} was ahead on ${share(result.a)} and ${short(b)} on ${share(result.b)}`
      + (result.level ? `; they were level on ${number(result.level)}` : '') + '. '
      + (now.lead === 'level' ? 'Today they are level.' : `Today ${short(now.lead === 'a' ? a : b)} is ahead.`);
    note(`The lead changed ${number(result.changes.length - 1)} time${result.changes.length === 2 ? '' : 's'}. A lower line is the better result.`);
    showTable(`<tr><th scope="col">Date</th><th scope="col">Ahead from then on</th><th scope="col" class="col-num">${esc(short(a))}</th>`
      + `<th scope="col" class="col-num">${esc(short(b))}</th></tr>`,
    result.changes.map((change) => `<tr><td>${esc(formatMedium(change.day))}</td>`
      + `<td>${change.lead === 'level' ? 'level' : personLink((change.lead === 'a' ? a : b).id, (change.lead === 'a' ? a : b).name)}</td>`
      + `<td class="col-num">${change.lead === 'a' ? '<strong>' : ''}${esc(show(change.a))}${change.lead === 'a' ? '</strong>' : ''}</td>`
      + `<td class="col-num">${change.lead === 'b' ? '<strong>' : ''}${esc(show(change.b))}${change.lead === 'b' ? '</strong>' : ''}</td></tr>`).join(''));
  }

  async function pick(side, id) {
    const label = $(`${side}-picked`);
    try {
      const person = await loadPerson(id);
      people[side] = person;
      label.innerHTML = person ? `${personLink(person.id, person.name)} · ${esc(person.id)}` : `Nobody has the WCA ID ${esc(id)}.`;
    } catch (error) {
      label.textContent = `The profile could not be loaded (${reasonOf(error)}).`;
    }
    run();
  }
  personPicker($('a'), $('a-list'), meta, (id) => pick('a', id));
  personPicker($('b'), $('b-list'), meta, (id) => pick('b', id));
  $('event').addEventListener('change', run);
  $('kind').addEventListener('change', run);
  const asked = [(query.get('a') || '').toUpperCase(), (query.get('b') || '').toUpperCase()];
  if (asked[0]) await pick('a', asked[0]);
  if (asked[1]) await pick('b', asked[1]);
  if (!asked[0] && !asked[1]) run();
});
