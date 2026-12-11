// Cubing Time Machine – on this day (today.html): the records that were set on a day of the year, year by year.

import { $, start, load, loadRanking, fillSelect, params, writeParams, personLink, note, reasonOf, countryName, number, esc } from '../ui/kit.js';
import { regionKeysOfCountry } from '../core/stats.js';
import { formatResult } from '../core/format.js';
import { MS_PER_DAY } from '../core/dates.js';
import { prepareIndex } from '../core/psych.js';
import { recordsBeaten, barrierBroken } from '../core/statlib.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CODES = { world: 'WR', africa: 'AfR', asia: 'AsR', europe: 'ER', 'north-america': 'NAR', oceania: 'OcR', 'south-america': 'SAR' };
const BIG = 200;              // a competition with more people than this is worth a line

start(async (meta) => {
  const query = params();
  const now = new Date();
  fillSelect($('month'), MONTHS.map((name, i) => [String(i + 1), name]), query.get('month') || String(now.getMonth() + 1));
  fillSelect($('dom'), Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1)]), query.get('day') || String(now.getDate()));
  fillSelect($('level'), [['world', 'World records'], ['continent', 'World and continental records']], query.get('level') || 'continent');
  const events = meta.events.filter((event) => event.records);
  const continents = meta.continents || {};
  $('table').hidden = true;
  let token = 0;

  async function run() {
    const mine = ++token;
    const month = Number($('month').value);
    const dom = Number($('dom').value);
    const level = $('level').value;
    writeParams({ month, day: dom, level: level === 'continent' ? '' : level });
    const onDay = (day) => {
      const date = new Date(day * MS_PER_DAY);
      return date.getUTCMonth() + 1 === month && date.getUTCDate() === dom;
    };
    const wanted = (key) => key === 'world' || (level === 'continent' && Object.hasOwn(continents, key));
    note('Loading…');
    try {
      const files = await Promise.all(events.map((event) => loadRanking(event.id, 'records')));
      let index = null;
      if (meta.competitions) index = await load('competitions/index', prepareIndex).catch(() => null);
      if (mine !== token) return;
      const years = new Map();      // year -> { records: [], competition }
      const yearOf = (day) => new Date(day * MS_PER_DAY).getUTCFullYear();
      const slot = (day) => {
        if (!years.has(yearOf(day))) years.set(yearOf(day), { records: [], competition: null });
        return years.get(yearOf(day));
      };
      files.forEach((file, at) => {
        const regions = file.countries.map((id) => regionKeysOfCountry(meta, id));
        for (const kind of ['single', 'average']) {
          const table = file[kind];
          if (!table) continue;
          const taken = new Set();  // a world record is not listed again as the record of its continent
          for (const hit of recordsBeaten(table, regions, wanted).filter((item) => onDay(item.day)).sort((x, y) => (x.key === 'world' ? -1 : 1) - (y.key === 'world' ? -1 : 1))) {
            if (taken.has(hit.row)) continue;
            taken.add(hit.row);
            slot(hit.day).records.push({ ...hit, event: events[at], kind, file, table });
          }
        }
      });
      for (const competition of index ? index.competitions : []) {
        if (competition.people > BIG && onDay(competition.end)) {
          const year = slot(competition.end);
          if (!year.competition || competition.people > year.competition.people) year.competition = competition;
        }
      }
      const label = `${MONTHS[month - 1]} ${dom}`;
      const total = Array.from(years.values()).reduce((sum, year) => sum + year.records.length, 0);
      $('lead').textContent = total === 0 ? `No ${level === 'world' ? 'world' : 'world or continental'} record was set on ${label} so far.`
        : `${number(total)} ${level === 'world' ? 'world' : 'world and continental'} record${total === 1 ? ' was' : 's were'} set on ${label} over the years.`;
      note('');
      $('extra').innerHTML = Array.from(years).sort((x, y) => y[0] - x[0]).filter(([, year]) => year.records.length || year.competition).map(([year, item]) => {
        const lines = item.records.sort((x, y) => (x.key === 'world' ? 0 : 1) - (y.key === 'world' ? 0 : 1) || x.event.rank - y.event.rank).map((record) => {
          const { file, table, row, event, kind } = record;
          const [id, name] = file.persons[table.p[row]];
          const comp = file.comps[table.c[row]];
          const barrier = record.key === 'world' && event.format === 'time' && record.previous ? barrierBroken(record.previous, record.value) : 0;
          return `<li><span class="day-tag">${CODES[record.key] || esc(record.key)}</span> ${esc(event.name)} ${kind} `
            + `<strong>${esc(formatResult(record.value, event.format, kind))}</strong> by ${personLink(id, name)} `
            + `<span class="quiet">(${esc(countryName(meta, file.countries[table.k[row]]))})</span> at `
            + `<a href="psych.html?comp=${encodeURIComponent(comp[0])}">${esc(comp[1])}</a>`
            + (barrier ? ` · <strong>first under ${esc(formatResult(barrier, event.format, kind))}</strong>` : '') + '</li>';
        });
        if (item.competition) {
          lines.push(`<li><span class="quiet">Largest competition that ended on this day:</span> `
            + `<a href="psych.html?comp=${encodeURIComponent(item.competition.id)}">${esc(item.competition.name)}</a> `
            + `<span class="quiet">(${number(item.competition.people)} people)</span></li>`);
        }
        return `<h3 class="day-year">${year}</h3><ul class="day-list">${lines.join('')}</ul>`;
      }).join('');
    } catch (error) {
      if (mine === token) note(`This could not be loaded (${reasonOf(error)}).`);
    }
  }

  for (const id of ['month', 'dom', 'level']) $(id).addEventListener('change', run);
  run();
});
