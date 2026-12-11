// Cubing Time Machine – sum of ranks (sor.html): the all-round ranking of a region on any day.
// Everybody's rank in every event is worked out here, from the everyone files (everybody's personal bests,
// without names) and the files that say whose each part of them is (see scripts/person_profiles.py).

import {
  $, start, load, loadEveryone, loadPerson, fillSelect, regionOptions, regionName, KINDS, clampDay, dayField, readDay, params, writeParams,
  personLink, showTable, note, reasonOf, countryName, number, esc,
} from '../ui/kit.js';
import { membersOf } from '../core/lookup.js';
import { countryAt } from '../core/person.js';
import { isoToDay, dayToISO, formatLong } from '../core/dates.js';
import { SHORT_NAMES } from '../ui/site.js';
import { activeEvents, bestsOf, sumOfRanks } from '../core/statlib.js';

const TOP = 100;
const AT_ONCE = 4;            // events whose files are loaded at the same time

start(async (meta) => {
  const query = params();
  fillSelect($('kind'), KINDS, query.get('type') || 'average');
  fillSelect($('region'), regionOptions(meta), query.get('region') || 'world');
  dayField($('date'), meta, clampDay(meta, isoToDay(query.get('date'))));
  if (!meta.persons || !(meta.persons.identities > 0)) {
    $('lead').textContent = 'This copy of the data was built without the files the sum of ranks is made from.';
    return;
  }
  let token = 0;

  async function run() {
    const mine = ++token;
    const kind = $('kind').value;
    const region = $('region').value;
    const day = clampDay(meta, readDay($('date')));
    writeParams({ type: kind, region: region === 'world' ? '' : region, date: day === meta.lastDay ? '' : dayToISO(day) });
    const events = activeEvents(meta, kind, day);
    if (events.length === 0) {
      $('lead').textContent = `No event had ${kind === 'single' ? 'a single' : 'an average'} yet on ${formatLong(day)}.`;
      showTable('', '');
      return;
    }
    try {
      note('Loading the list of people…');
      const ids = await load('persons/ids', (raw) => raw.ids);
      const personCount = ids.length / 10;
      // The files of the events, a few at a time.
      const files = new Array(events.length);
      let next = 0;
      let done = 0;
      const work = async () => {
        while (next < events.length) {
          const at = next++;
          const [file, owners] = await Promise.all([loadEveryone(events[at].id, kind),
            load(`${events[at].id}/owners.${kind}`, (raw) => Int32Array.from(raw.owners))]);
          files[at] = { file, owners };
          if (mine === token) note(`Loading the personal bests: ${++done} of ${events.length} events…`);
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, work));
      if (mine !== token) return;
      note('Adding up…');
      await new Promise((resolve) => { setTimeout(resolve, 20); });        // let the note be seen first
      if (mine !== token) return;
      const bests = files.map(({ file, owners }) => {
        if (!file.members.has(region)) file.members.set(region, membersOf(file.everyone, meta, region));
        return bestsOf(file.everyone, owners, file.members.get(region), day, personCount);
      });
      const { rows, total, worst } = sumOfRanks(bests, personCount, TOP);
      $('lead').textContent = `The sum of ranks of ${regionName(meta, region)} on ${formatLong(day)}, ${kind === 'single' ? 'singles' : 'averages'}: `
        + `${number(total)} people in ${events.length} events.`;
      note(rows.length < total ? `The first ${number(rows.length)} are listed.` : '');
      const idOf = (who) => ids.substr(who * 10, 10);
      showTable('<tr><th scope="col" class="col-rank">#</th><th scope="col" class="col-name">Name</th><th scope="col">Country</th>'
        + '<th scope="col" class="col-num">Sum</th>'
        + events.map((event) => `<th scope="col" class="col-num" title="${esc(event.name)}">${esc(SHORT_NAMES[event.id] || event.name)}</th>`).join('') + '</tr>',
      rows.map((row) => `<tr><td class="col-rank">${number(row.place)}</td>`
        + `<td class="col-name" data-id="${idOf(row.who)}">${personLink(idOf(row.who), idOf(row.who))}</td><td data-country></td>`
        + `<td class="col-num"><strong>${number(row.sum)}</strong></td>`
        + row.ranks.map((rank, e) => (rank === null ? `<td class="col-num quiet">${number(worst[e])}</td>` : `<td class="col-num">${number(rank)}</td>`)).join('')
        + '</tr>').join(''));
      // The names come from the profiles, one file per person on the list.
      const cells = Array.from($('table-body').querySelectorAll('[data-id]'));
      let at = 0;
      const name = async () => {
        while (at < cells.length && mine === token) {
          const cell = cells[at++];
          try {
            const person = await loadPerson(cell.dataset.id);
            if (person && mine === token) {
              cell.innerHTML = personLink(person.id, person.name);
              cell.nextElementSibling.textContent = countryName(meta, countryAt(person, day));
            }
          } catch { /* the id stays in the place of the name */ }
        }
      };
      await Promise.all(Array.from({ length: 6 }, name));
    } catch (error) {
      if (mine === token) note(`This could not be loaded (${reasonOf(error)}).`);
    }
  }

  for (const id of ['kind', 'region', 'date']) $(id).addEventListener('change', run);
  run();
});
