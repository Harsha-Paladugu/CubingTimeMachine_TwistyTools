// Cubing Time Machine – the further sections of a profile (person.html): the records somebody set and held,
// the barriers they broke, and their sum of ranks. js/pages/person.js draws the profile and calls these; each of
// them returns markup and touches nothing on the page itself.
//
// `ctx` is what person.js hands over: { meta, version, eventsById, load(url, prepare), getEveryone(event, kind) }.
// `regions` are the keys of the regions the person belongs to on the chosen day: ['world', continent, country]
// ('' where the data has none).

import { number, plural, nth } from '../core/text.js';
import { formatResult } from '../core/format.js';
import { formatMedium } from '../core/dates.js';
import { prepareFile, countThrough } from '../core/engine.js';
import { recordsAt, regionKeysOfCountry } from '../core/stats.js';
import { membersOf, crossingDays } from '../core/lookup.js';
import { collectionOf, recordsBeaten, daysHeld, barriersOf, activeEvents, bestsOf, sumOfRanks, numberOf } from '../core/statlib.js';
import { esc } from '../ui/site.js';

const BARRIERS = 8;           // the newest barriers of an event that are listed

/** The name a region goes by: "World", a continent, or a country. */
function regionLabel(meta, key) {
  if (key === 'world') return 'World';
  if (meta.continents && meta.continents[key]) return meta.continents[key];
  const country = Object.values(meta.countries).find((item) => item[1] === key);
  return country ? country[0] : key;
}

// ───────────────────────── records ─────────────────────────

/**
 * The records of a person by the end of a day: how many the WCA marked for them, for how long they held world
 * records, and the records they hold on that day. Reads the records file of every event the person has.
 */
export async function recordsHtml(ctx, person, day, regions) {
  const { meta } = ctx;
  const events = meta.events.filter((event) => event.records && Object.hasOwn(person.bests, event.id));
  const files = await Promise.all(events.map((event) => ctx.load(`data/${event.id}/records.json?v=${ctx.version}`, prepareFile)));
  const set = { WR: 0, CR: 0, NR: 0 };
  const reigns = [];
  const held = [];
  files.forEach((file, at) => {
    const mine = (table) => (row) => file.persons[table.p[row]][0] === person.id;
    const regionsOf = file.countries.map((id) => regionKeysOfCountry(meta, id));
    for (const kind of ['single', 'average']) {
      const table = file[kind];
      if (!table) continue;
      const collection = collectionOf(file, kind, person.id, day);
      for (const level of ['WR', 'CR', 'NR']) set[level] += collection[level].length;
      const days = daysHeld(recordsBeaten(table, regionsOf, (key) => key === 'world'), mine(table), day);
      if (days > 0) reigns.push({ event: events[at], kind, days });
      // What they hold on the day itself: the widest region counts (a world record is not listed again as a national one).
      const standing = recordsAt(table, regionsOf, day);
      const key = regions.find((region) => region && standing.has(region) && standing.get(region).rows.some(mine(table)));
      if (key) held.push({ event: events[at], kind, key, record: standing.get(key) });
    }
  });
  if (set.WR + set.CR + set.NR === 0 && held.length === 0) return '<p class="notice">No records by this day.</p>';
  reigns.sort((x, y) => y.days - x.days);
  let html = `<p>Set by then, as the WCA marked them: <strong>${plural(set.WR, 'world record')}</strong>, `
    + `<strong>${plural(set.CR, 'continental record')}</strong> and <strong>${plural(set.NR, 'national record')}</strong>.</p>`;
  if (reigns.length) {
    html += `<p>World record holder for <strong>${number(reigns.reduce((sum, item) => sum + item.days, 0))} days</strong> in all: `
      + `${reigns.map((item) => `${esc(item.event.name)} ${item.kind} ${number(item.days)}`).join(' · ')}.</p>`;
  }
  if (held.length === 0) return `${html}<p class="notice">No record held on this day.</p>`;
  held.sort((x, y) => regions.indexOf(x.key) - regions.indexOf(y.key) || x.record.since - y.record.since);
  return `${html}<div class="table-wrap"><table class="data-table sheet-table stat-table"><thead><tr><th scope="col" class="col-name">Record held on this day</th>`
    + '<th scope="col">Of</th><th scope="col" class="col-num">Result</th><th scope="col">Since</th><th scope="col" class="col-num">Stood for</th></tr></thead><tbody>'
    + held.map((item) => `<tr><td class="col-name">${esc(item.event.name)} <span class="quiet">${item.kind}</span></td><td>${esc(regionLabel(meta, item.key))}</td>`
      + `<td class="col-num"><strong>${esc(formatResult(item.record.value, item.event.format, item.kind))}</strong></td>`
      + `<td>${esc(formatMedium(item.record.since))}</td><td class="col-num">${number(day - item.record.since)} days</td></tr>`).join('')
    + '</tbody></table></div>';
}

// ───────────────────────── barriers ─────────────────────────

/**
 * The round barriers somebody went under in one event, with the number they were the how-manieth person in the
 * world to do so. `file` is the everyone file of the event as getEveryone gives it. Times only: '' for other events.
 */
export function barriersHtml(ctx, file, person, event, kind) {
  if (event.format !== 'time') return '';
  const barriers = barriersOf(person.bests[event.id][kind === 'single' ? 0 : 1]).slice(-BARRIERS);
  if (barriers.length === 0) return '';
  if (!file.members.has('world')) file.members.set('world', membersOf(file.everyone, ctx.meta, 'world'));
  return barriers.reverse().map(({ barrier, day }) => {
    // Everybody who was under it before that day came first.
    const place = countThrough(crossingDays(file.everyone, file.members.get('world'), barrier), day - 1) + 1;
    return `<li>Under <strong>${esc(formatResult(barrier, event.format, kind))}</strong> on ${esc(formatMedium(day))} `
      + `<span class="quiet">· the ${nth(place)} person in the world</span></li>`;
  }).join('');
}

// ───────────────────────── sum of ranks ─────────────────────────

/**
 * Where somebody stands in the sum of ranks of the world, their continent and their country on a day, for
 * singles and for averages. This is the whole calculation of sor.html, six times over: it loads the personal
 * bests of every event, and `progress(text)` is told how far it is.
 */
export async function sumOfRanksHtml(ctx, person, day, regions, progress) {
  const { meta } = ctx;
  progress('Loading the list of people…');
  const ids = await ctx.load(`data/persons/ids.json?v=${ctx.version}`, (raw) => raw.ids);
  const personCount = ids.length / 10;
  const whom = numberOf(ids, person.id);
  const wanted = regions.filter(Boolean);
  let rows = '';
  for (const kind of ['single', 'average']) {
    const events = activeEvents(meta, kind, day);
    const files = [];
    for (let at = 0; at < events.length; at++) {
      progress(`Loading the ${kind}s: ${at + 1} of ${events.length} events…`);
      const [file, owners] = await Promise.all([ctx.getEveryone(events[at].id, kind),
        ctx.load(`data/${events[at].id}/owners.${kind}.json?v=${ctx.version}`, (raw) => Int32Array.from(raw.owners))]);
      files.push({ file, owners });
    }
    let cells = '';
    for (const region of wanted) {
      progress(`Adding up the ${kind}s of ${regionLabel(meta, region)}…`);
      await new Promise((resolve) => { setTimeout(resolve, 10); });       // let the page say so first
      const bests = files.map(({ file, owners }) => {
        if (!file.members.has(region)) file.members.set(region, membersOf(file.everyone, meta, region));
        return bestsOf(file.everyone, owners, file.members.get(region), day, personCount);
      });
      const { mine, total } = sumOfRanks(bests, personCount, 0, whom);
      cells += mine ? `<td class="col-num"><strong>${nth(mine.place)}</strong> <span class="quiet">of ${number(total)} · sum ${number(mine.sum)}</span></td>`
        : '<td class="col-num quiet">no result yet</td>';
    }
    rows += `<tr><td class="col-name">${kind === 'single' ? 'Singles' : 'Averages'} <span class="quiet">${plural(events.length, 'event')}</span></td>${cells}</tr>`;
  }
  progress('');
  return '<div class="table-wrap"><table class="data-table sheet-table stat-table"><thead><tr><th scope="col" class="col-name">Sum of ranks</th>'
    + wanted.map((region) => `<th scope="col" class="col-num">${esc(regionLabel(meta, region))}</th>`).join('') + '</tr></thead>'
    + `<tbody>${rows}</tbody></table></div>`;
}
