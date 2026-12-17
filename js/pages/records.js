// Cubing Time Machine – oldest standing records (records.html): the records that had stood the longest on a day.

import {
  $, start, loadRanking, fillSelect, KINDS, clampDay, dayField, readDay, params, writeParams, personLink, showTable, note, reasonOf, number, esc,
} from '../ui/kit.js';
import { recordsAt, regionKeysOfCountry } from '../core/stats.js';
import { formatResult } from '../core/format.js';
import { plural } from '../core/text.js';
import { isoToDay, dayToISO, formatLong, formatMedium, wholeYears } from '../core/dates.js';
import { beatenAfter } from '../core/statlib.js';

const SHOWN = 100;

start(async (meta) => {
  const query = params();
  fillSelect($('level'), [['country', 'National records'], ['continent', 'Continental records'], ['world', 'World records']], query.get('level') || 'country');
  const events = meta.events.filter((event) => event.records);
  fillSelect($('event'), [['all', 'All current events'], ...events.map((event) => [event.id, event.name])], query.get('event') || 'all');
  fillSelect($('kind'), [['both', 'Single and average'], ...KINDS], query.get('type') || 'both');
  dayField($('date'), meta, clampDay(meta, isoToDay(query.get('date'))));
  const continents = meta.continents || {};
  const names = new Map([['world', 'World'], ...Object.entries(continents), ...Object.values(meta.countries).map((country) => [country[1], country[0]])]);
  const levelOf = (key) => (key === 'world' ? 'world' : Object.hasOwn(continents, key) ? 'continent' : 'country');
  let token = 0;

  async function run() {
    const mine = ++token;
    const level = $('level').value;
    const day = clampDay(meta, readDay($('date')));
    // A record of a retired event can no longer fall: those events are only looked at when one of them is asked for.
    const chosen = $('event').value === 'all' ? events.filter((event) => !event.retired) : events.filter((event) => event.id === $('event').value);
    const kinds = $('kind').value === 'both' ? ['single', 'average'] : [$('kind').value];
    writeParams({ level: level === 'country' ? '' : level, event: $('event').value === 'all' ? '' : $('event').value,
      type: $('kind').value === 'both' ? '' : $('kind').value, date: day === meta.lastDay ? '' : dayToISO(day) });
    note('Loading…');
    try {
      const files = await Promise.all(chosen.map((event) => loadRanking(event.id, 'records')));
      if (mine !== token) return;
      const found = [];
      files.forEach((file, at) => {
        const regions = file.countries.map((id) => regionKeysOfCountry(meta, id));
        for (const kind of kinds) {
          const table = file[kind];
          if (!table) continue;
          const standing = recordsAt(table, regions, day);
          const beaten = beatenAfter(table, regions, standing, day);
          for (const [key, record] of standing) {
            if (levelOf(key) === level) found.push({ event: chosen[at], kind, key, file, table, record, beaten: beaten.get(key) });
          }
        }
      });
      found.sort((x, y) => x.record.since - y.record.since || x.event.rank - y.event.rank);
      const what = { country: 'National', continent: 'Continental', world: 'World' }[level];
      $('lead').textContent = found.length === 0 ? `${what} records on ${formatLong(day)}: none.`
        : `${what} records on ${formatLong(day)}: ${number(found.length)}. The oldest had stood for `
          + `${plural(day - found[0].record.since, 'day')}, since ${formatMedium(found[0].record.since)}.`;
      note(found.length > SHOWN ? `Showing the ${SHOWN} oldest.` : '');
      showTable('<tr><th scope="col" class="col-rank">#</th><th scope="col" class="col-name">Record</th><th scope="col">Of</th>'
        + '<th scope="col" class="col-num">Result</th><th scope="col">Held by</th><th scope="col">Since</th><th scope="col" class="col-num">Stood for</th>'
        + '<th scope="col">Beaten</th></tr>',
      found.slice(0, SHOWN).map((item, i) => {
        const { record, table, file } = item;
        const holders = record.rows.map((row) => personLink(...file.persons[table.p[row]])).join(', ');
        const years = wholeYears(record.since, day);
        return `<tr><td class="col-rank">${i + 1}</td><td class="col-name">${esc(item.event.name)} <span class="quiet">${item.kind}</span></td>`
          + `<td>${esc(names.get(item.key) || item.key)}</td><td class="col-num"><strong>${esc(formatResult(record.value, item.event.format, item.kind))}</strong></td>`
          + `<td class="wrap-cell">${holders}</td><td>${esc(formatMedium(record.since))}</td>`
          + `<td class="col-num">${plural(day - record.since, 'day')}${years >= 1 ? ` <span class="quiet">(${years} y)</span>` : ''}</td>`
          + `<td>${item.beaten ? `${esc(formatMedium(item.beaten))} <span class="quiet">after ${plural(item.beaten - record.since, 'day')}</span>` : 'still standing'}</td></tr>`;
      }).join(''));
    } catch (error) {
      if (mine === token) note(`Could not load this (${reasonOf(error)}).`);
    }
  }

  for (const id of ['level', 'event', 'kind', 'date']) $(id).addEventListener('change', run);
  run();
});
