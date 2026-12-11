// Cubing Time Machine – the further sections of a profile (person.html): the records somebody set and held,
// the barriers they broke, their sum of ranks, and their competitions round by round. js/pages/person.js draws
// the profile and calls these; each of them returns markup and touches nothing on the page itself.
//
// `ctx` is what person.js hands over:
//   { meta, version, eventsById, load(url, prepare), getEveryone(event, kind), eventHtml(event id) }.
// `regions` are the keys of the regions the person belongs to on the chosen day: ['world', continent, country]
// ('' where the data has none).

import { number, plural, nth } from '../core/text.js';
import { formatResult } from '../core/format.js';
import { formatMedium, formatRange } from '../core/dates.js';
import { prepareFile, countThrough } from '../core/engine.js';
import { recordsAt, regionKeysOfCountry } from '../core/stats.js';
import { membersOf, crossingDays } from '../core/lookup.js';
import { collectionOf, recordsBeaten, daysHeld, barriersOf, activeEvents, bestsOf, sumOfRanks, numberOf } from '../core/statlib.js';
import { visitsBy, eventsIn, podiumsOf } from '../core/history.js';
import { esc } from '../ui/site.js';

const BARRIERS = 8;           // the newest barriers of an event that are listed
const VISITS = 10;            // the newest competitions that are listed before "Show all" is pressed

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

// ───────────────────────── results by competition ─────────────────────────

/** The tag of a record next to a result, as the rankings have it. */
function recordTag(marker) {
  if (!marker) return '';
  const words = marker === 'WR' ? 'World record' : marker === 'NR' ? 'National record' : 'Continental record';
  return ` <span class="tag ${marker === 'WR' ? 'tag-wr' : marker === 'NR' ? 'tag-nr' : 'tag-cr'}" title="${words} at the time">${esc(marker)}</span>`;
}

/** One result of a round: bold where it was a personal best, with the record it was. DNF and DNS are spelled out. */
function resultCell(value, format, kind, best, record) {
  const text = esc(formatResult(value, format, kind));
  return `<td class="col-num">${best ? `<strong title="A personal best at the time">${text}</strong>` : text}${recordTag(record)}</td>`;
}

/** One competition: a line that names it, then its rounds - of one event, or of all of them. */
function visitHtml(ctx, visit, event) {
  const { competition } = visit;
  const where = [competition.city, competition.countryName].filter(Boolean).join(', ');
  let html = `<tbody><tr class="past-comp"><th colspan="5" scope="rowgroup"><a href="psych.html?comp=${encodeURIComponent(competition.id)}">${esc(competition.name)}</a>`
    + ` <span class="quiet">· ${esc(formatRange(competition.start, competition.end))}${where ? ` · ${esc(where)}` : ''}</span></th></tr>`;
  const rounds = event ? visit.rounds.filter((round) => round.event === event) : visit.rounds;
  for (let from = 0, to = 0; from < rounds.length; from = to) {
    while (to < rounds.length && rounds[to].event === rounds[from].event) to++;
    const { format } = ctx.eventsById.get(rounds[from].event);
    // The data has the rounds of an event as they were held; here the last one stands on top, as on a WCA profile.
    for (let at = to - 1; at >= from; at--) {
      const round = rounds[at];
      html += `<tr><td class="col-name profile-event">${at === to - 1 ? ctx.eventHtml(round.event) : ''}</td><td>${esc(round.name)}</td>`
        + `<td class="col-num">${round.place ? number(round.place) : ''}</td>`
        + resultCell(round.best, format, 'single', round.singlePb, round.singleRecord)
        + resultCell(round.average, format, 'average', round.averagePb, round.averageRecord) + '</tr>';
    }
  }
  return `${html}</tbody>`;
}

/**
 * The competitions of somebody by the end of a day, the newest first, with every round they had there.
 * `visits` is their career as careerOf (js/core/history.js) gives it. `view` says what of it is wanted:
 *   { event, all }   one event id, or '' for every event; all the competitions, or only the newest few
 * Returns the parts for person.js to put in place:
 *   { events, lead, body, total, left }
 *     events        what there is to choose from: [event id, name] of every event the person had a round in by then
 *     lead          a sentence on top: how many competitions, how many podiums
 *     body          the table
 *     total, left   how many competitions the view has, and how many of them the table leaves out
 */
export function pastParts(ctx, visits, day, view) {
  const { meta, eventsById } = ctx;
  const by = visitsBy(visits, day);
  const events = eventsIn(by, meta.events.map((event) => event.id)).map((id) => [id, eventsById.get(id).name]);
  const event = events.some(([id]) => id === view.event) ? view.event : '';
  const mine = event ? by.filter((visit) => visit.rounds.some((round) => round.event === event)) : by;
  const shown = (view.all ? mine : mine.slice(-VISITS)).slice().reverse();
  const [first, second, third] = podiumsOf(by, event);

  let lead = `<strong>${plural(mine.length, 'competition')}</strong>${event ? ` with ${esc(eventsById.get(event).name)}` : ''} by ${esc(formatMedium(day))}.`;
  if (first + second + third > 0) {
    lead += ` On the podium of a final <strong>${plural(first + second + third, 'time')}</strong>: `
      + `${number(first)} first, ${number(second)} second and ${number(third)} third places.`;
  }
  if (shown.length < mine.length) lead += ` The newest ${number(shown.length)} are listed.`;

  const body = shown.length === 0 ? '' : '<div class="table-wrap"><table class="data-table sheet-table stat-table past-table">'
    + '<thead><tr><th scope="col" class="col-name">Event</th><th scope="col">Round</th><th scope="col" class="col-num">Place</th>'
    + '<th scope="col" class="col-num">Single</th><th scope="col" class="col-num">Average</th></tr></thead>'
    + shown.map((visit) => visitHtml(ctx, visit, event)).join('') + '</table></div>'
    + '<p class="key"><span class="key-item"><strong>Bold</strong>: a personal best at the time</span>'
    + '<span class="key-item">WR, NR and the like: a record at the time</span>'
    + '<span class="key-item">The name of a competition leads to its psych sheet</span></p>';
  return { events, lead: `<p>${lead}</p>`, body, total: mine.length, left: mine.length - shown.length };
}
