// Cubing Time Machine – the further sections of a profile (person.html): the records somebody set and held,
// the barriers they broke, their sum of ranks, their averages of many solves, their latest personal bests, their
// numbers by event and by year, and their competitions round by round. js/pages/person.js draws the profile and
// calls these; each of them returns markup and touches nothing on the page itself. The yearly recap
// (js/pages/recap.js) names an event, tags a record and lists rounds the same way: eventHtml, recordTag,
// visitsParts and roundsKey.
//
// `ctx` is what person.js hands over:
//   { meta, version, eventsById, load(url, prepare), getEveryone(event, kind) }.
// `regions` are the keys of the regions the person belongs to on the chosen day: ['world', continent, country]
// ('' where the data has none). `visits` is a career as careerFrom (js/core/history.js) gives it.

import { number, plural, nth } from '../core/text.js';
import { formatResult, formatAttempts, describeChange } from '../core/format.js';
import { addMonths, formatMedium, formatRange } from '../core/dates.js';
import { prepareFile, countThrough } from '../core/engine.js';
import { recordsAt, regionKeysOfCountry } from '../core/stats.js';
import { membersOf, crossingDays } from '../core/lookup.js';
import { collectionOf, recordsBeaten, daysHeld, barriersOf, activeEvents, bestsOf, sumOfRanks, numberOf } from '../core/statlib.js';
import { visitsBy, eventsIn, podiumsOf } from '../core/history.js';
import { ROLLING_SIZES, scaleOf, lineOf, rollingOf } from '../core/rolling.js';
import { recapUrl, tallyOf, yearRows, pbsIn } from '../core/recap.js';
import { esc, SHORT_NAMES, ICON_CLASS, ICON_EVENTS } from '../ui/site.js';

const BARRIERS = 8;           // the newest barriers of an event that are listed
const VISITS = 10;            // the newest competitions that are listed before "Show all" is pressed
const LATEST = 10;            // the newest personal bests that are listed
const KEY_DROPPED = '<span class="key-symbol">( )</span> best and worst solve, not counted';
// The tables of the further sections: the look of the personal records, with cells that do not wrap.
const TABLE = '<div class="table-wrap"><table class="data-table sheet-table stat-table profile-table">';

/** The name a region goes by: "World", a continent, or a country. */
function regionLabel(meta, key) {
  if (key === 'world') return 'World';
  if (meta.continents && meta.continents[key]) return meta.continents[key];
  const country = Object.values(meta.countries).find((item) => item[1] === key);
  return country ? country[0] : key;
}

/** Whether a country is one of the countries of meta.json: a competition held in several at once is in none. */
const realIn = (meta) => (id) => Object.hasOwn(meta.countries, id);

/** An event in a table: its icon, its full name, and the short name that a narrow screen shows in its place. */
export function eventHtml(event) {
  const icon = ICON_EVENTS.has(event.id) ? `<span class="cubing-icon ${ICON_CLASS[event.id] || `event-${event.id}`}" aria-hidden="true"></span>` : '';
  // The stylesheet shows one of the two names.
  return `${icon}<span class="event-long">${esc(event.name)}</span><span class="event-short">${esc(SHORT_NAMES[event.id] || event.name)}</span>`;
}

/** The name of a competition as the link to its psych sheet. */
const compHtml = (competition) => `<a href="psych.html?comp=${encodeURIComponent(competition.id)}">${esc(competition.name)}</a>`;

/** The head of a column of ranks: its short name, spelled out for whoever asks. */
const rankHead = (label, words) => `<th scope="col" class="col-num col-wr"><abbr title="${words}">${label}</abbr></th>`;

/** A column heading in two lengths: the short one takes over below 1010 px (css/styles.css). */
const twoHeads = (long, short) => `<span class="h-wide">${long}</span><span class="h-narrow">${short}</span>`;

// ───────────────────────── records ─────────────────────────

/**
 * The records of a person by the end of a day: how many the WCA marked for them, for how long they held world
 * records, and the records they hold on that day. Reads the records file of every event the person has.
 * With `visits` the marks are counted on the rounds of the career, which have every one of them; without, in
 * the records files.
 */
export async function recordsHtml(ctx, person, day, regions, visits = null) {
  const { meta } = ctx;
  const events = meta.events.filter((event) => event.records && Object.hasOwn(person.bests, event.id));
  const files = await Promise.all(events.map((event) => ctx.load(`data/${event.id}/records.json?v=${ctx.version}`, prepareFile)));
  const set = visits ? tallyOf(visits, -Infinity, day, realIn(meta)).records : { WR: 0, CR: 0, NR: 0 };
  const reigns = [];
  const held = [];
  files.forEach((file, at) => {
    const mine = (table) => (row) => file.persons[table.p[row]][0] === person.id;
    const regionsOf = file.countries.map((id) => regionKeysOfCountry(meta, id));
    for (const kind of ['single', 'average']) {
      const table = file[kind];
      if (!table) continue;
      if (!visits) {
        const collection = collectionOf(file, kind, person.id, day);
        for (const level of ['WR', 'CR', 'NR']) set[level] += collection[level].length;
      }
      const days = daysHeld(recordsBeaten(table, regionsOf, (key) => key === 'world'), mine(table), day);
      if (days > 0) reigns.push({ event: events[at], kind, days });
      // What they hold on the day itself: the widest region counts (a world record is not listed again as a national one).
      const standing = recordsAt(table, regionsOf, day);
      const key = regions.find((region) => region && standing.has(region) && standing.get(region).rows.some(mine(table)));
      if (key) held.push({ event: events[at], kind, key, record: standing.get(key) });
    }
  });
  if (set.WR + set.CR + set.NR === 0 && held.length === 0) return '<p class="notice">No records by this date.</p>';
  reigns.sort((x, y) => y.days - x.days);
  let html = `<p>Set by this date: <strong>${plural(set.WR, 'world record')}</strong>, `
    + `<strong>${plural(set.CR, 'continental record')}</strong> and <strong>${plural(set.NR, 'national record')}</strong>.</p>`;
  if (reigns.length) {
    html += `<p>World record holder for <strong>${number(reigns.reduce((sum, item) => sum + item.days, 0))} days</strong> in all: `
      + `${reigns.map((item) => `${esc(item.event.name)} ${item.kind} ${number(item.days)}`).join(' · ')}.</p>`;
  }
  if (held.length === 0) return `${html}<p class="notice">No record held on this date.</p>`;
  held.sort((x, y) => regions.indexOf(x.key) - regions.indexOf(y.key) || x.record.since - y.record.since);
  return `${html}<div class="table-wrap"><table class="data-table sheet-table stat-table"><thead><tr><th scope="col" class="col-name">Record held on this date</th>`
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
      + `<span class="quiet">· ${nth(place)} person in the world to do so</span></li>`;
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
  progress('Loading…');
  const ids = await ctx.load(`data/persons/ids.json?v=${ctx.version}`, (raw) => raw.ids);
  const personCount = ids.length / 10;
  const whom = numberOf(ids, person.id);
  const wanted = regions.filter(Boolean);
  let rows = '';
  for (const kind of ['single', 'average']) {
    const events = activeEvents(meta, kind, day);
    const files = [];
    for (let at = 0; at < events.length; at++) {
      progress(`Loading ${kind}s: ${at + 1} of ${events.length} events…`);
      const [file, owners] = await Promise.all([ctx.getEveryone(events[at].id, kind),
        ctx.load(`data/${events[at].id}/owners.${kind}.json?v=${ctx.version}`, (raw) => Int32Array.from(raw.owners))]);
      files.push({ file, owners });
    }
    let cells = '';
    for (const region of wanted) {
      progress(`Adding up ${kind}s: ${regionLabel(meta, region)}…`);
      await new Promise((resolve) => { setTimeout(resolve, 10); });       // let the page say so first
      const bests = files.map(({ file, owners }) => {
        if (!file.members.has(region)) file.members.set(region, membersOf(file.everyone, meta, region));
        return bestsOf(file.everyone, owners, file.members.get(region), day, personCount);
      });
      const { mine, total } = sumOfRanks(bests, personCount, 0, whom);
      cells += mine ? `<td class="col-num"><strong>${nth(mine.place)}</strong> <span class="quiet">of ${number(total)} · sum ${number(mine.sum)}</span></td>`
        : '<td class="col-num quiet">no result</td>';
    }
    rows += `<tr><td class="col-name">${kind === 'single' ? 'Singles' : 'Averages'} <span class="quiet">${plural(events.length, 'event')}</span></td>${cells}</tr>`;
  }
  progress('');
  return '<div class="table-wrap"><table class="data-table sheet-table stat-table"><thead><tr><th scope="col" class="col-name">Sum of ranks</th>'
    + wanted.map((region) => `<th scope="col" class="col-num">${esc(regionLabel(meta, region))}</th>`).join('') + '</tr></thead>'
    + `<tbody>${rows}</tbody></table></div>`;
}

// ───────────────────────── averages of many solves ─────────────────────────

/** Where a run of attempts was made: its competition, or its first and its last one. */
const runHtml = (run) => (run.from === run.to ? compHtml(run.from.competition) : `${compHtml(run.from.competition)} to ${compHtml(run.to.competition)}`);

/**
 * The averages of many solves of somebody by the end of a day: the best and the latest average of 12, 50 and 100
 * consecutive attempts in every event that has enough attempts for the smallest of them. The rounds of `visits`
 * have to carry their solves (withSolves of js/core/history.js). `chosen` is the id of the event whose chart and
 * ranks are wanted, and `ranked` says whether the ranks can be had: without, their columns are left out.
 * Returns null when no event has that many attempts, else the parts for person.js to put in place:
 *   { events, event, body, series, ranks, sizes }
 *     events   what there is to choose from: [event id, name] of the events with an average, in the order of the
 *              site. An event whose runs all have too many DNFs has its row in the table and nothing more to show
 *     event    the chosen one as meta.json has it - the first of them where `chosen` is none of them, and null
 *              where there is none to choose from: then series and sizes are empty and ranks is ''
 *     body     the table of all the events, with its key
 *     series   the chart of the chosen event: [{ name, points }] with the average of the latest attempts after
 *              every competition, in seconds or in moves; null where those attempts have none
 *     ranks    the table of the best averages of the chosen event, with an empty cell for every rank:
 *              data-rank="12 nr", "12 cr", "12 wr", ...
 *     sizes    the sizes that table has a row for
 */
export function rollingParts(ctx, visits, day, chosen, ranked) {
  const rows = [];
  for (const event of ctx.meta.events) {
    if (event.format === 'multi') continue;           // no average is made of Multi-Blind results
    const line = lineOf(visits, event.id, day);
    if (line.solves.length >= ROLLING_SIZES[0]) rows.push({ event, runs: rollingOf(line, ROLLING_SIZES, scaleOf(event.format)) });
  }
  if (rows.length === 0) return null;
  const text = (value, event) => esc(formatResult(value, event.format, 'average'));       // "DNF" for -1, nothing for 0
  // The key explains an empty cell and a best that is a DNF only where the table has one.
  const bests = rows.flatMap(({ runs }) => runs.map(({ best }) => best.value));
  const body = `${TABLE}<thead><tr><th scope="col" class="col-name">Event</th>`
    + ROLLING_SIZES.map((n) => `<th scope="col" class="col-num">Ao${n}</th>`).join('')
    + `${ROLLING_SIZES.map((n) => `<th scope="col" class="col-num">Last ${n}</th>`).join('')}</tr></thead><tbody>`
    + rows.map(({ event, runs }) => `<tr><td class="col-name profile-event">${eventHtml(event)}</td>`
      + runs.map(({ best }) => `<td class="col-num">${best.value > 0 ? `<strong>${text(best.value, event)}</strong>`
        + `<div class="since c-mid">${esc(formatRange(best.from.competition.end, best.to.competition.end))}</div>` : text(best.value, event)}</td>`).join('')
      + `${runs.map(({ last }) => `<td class="col-num">${text(last.value, event)}</td>`).join('')}</tr>`).join('')
    + '</tbody></table></div><p class="key"><span class="key-item c-mid">Under a best: the dates of its run</span>'
    + (bests.includes(0) ? '<span class="key-item">Empty: fewer attempts than the average takes</span>' : '')
    + (bests.includes(-1) ? '<span class="key-item">DNF: every run has too many DNFs</span>' : '')
    + '<span class="key-item">Last: the latest attempts by this date</span></p>';

  // Under the table stands one event: only an event with an average has something to show there.
  const offered = rows.filter((row) => row.runs.some((run) => run.best.value > 0));
  if (offered.length === 0) return { events: [], event: null, body, series: [], ranks: '', sizes: [] };
  const { event, runs } = offered.find((row) => row.event.id === chosen) || offered[0];
  const series = runs.map((run) => ({ name: `Ao${run.n}`, points: run.series.map(([when, value]) => [when, value === null ? null : value / 100]) }));
  const made = runs.filter((run) => run.best.value > 0);
  const ranks = `${TABLE}<thead><tr><th scope="col">Best</th><th scope="col" class="col-num">Result</th>`
    + '<th scope="col" class="wrap-cell">Run</th>'
    + `${ranked ? rankHead('NR', 'National rank') + rankHead('CR', 'Continental rank') + rankHead('WR', 'World rank') : ''}</tr></thead><tbody>`
    + made.map(({ n, best }) => `<tr><td>Ao${n}</td><td class="col-num"><strong>${text(best.value, event)}</strong></td>`
      + `<td class="wrap-cell">${runHtml(best)}</td>`
      + `${ranked ? ['nr', 'cr', 'wr'].map((level) => `<td class="col-num col-wr" data-rank="${n} ${level}"></td>`).join('') : ''}</tr>`).join('')
    + '</tbody></table></div>';
  return { events: offered.map((row) => [row.event.id, row.event.name]), event, body, series, ranks, sizes: made.map((run) => run.n) };
}

// ───────────────────────── latest personal bests ─────────────────────────

/**
 * The personal bests of somebody by the end of a day, first results aside: how many there are, and the newest
 * of them as a table. Returns null when there is neither a personal best nor a first result, else
 *   { lead, body, rows }
 *     lead   a sentence on top: how many of both, how many in the last twelve months, the day of the latest
 *     body   the table, '' without a personal best. The cell of the world rank of row i has data-latest="i" and
 *            holds "…" until person.js has worked the rank out; it has no such cell where no file can tell
 *     rows   the personal bests of the table, the newest first (pbsIn of js/core/recap.js)
 */
export function latestParts(ctx, visits, day) {
  const { meta, eventsById } = ctx;
  const firsts = tallyOf(visits, -Infinity, day, realIn(meta)).firsts;
  const all = pbsIn(visits, -Infinity, day);
  if (all.length + firsts === 0) return null;
  let lead = `<strong>${plural(all.length, 'personal best')}</strong> and <strong>${plural(firsts, 'first result')}</strong>.`;
  if (all.length > 0) {
    const since = addMonths(day, -12);
    const recent = all.filter((row) => row.day > since).length;
    lead += ` ${number(recent)} in ${day < meta.lastDay ? 'the 12 months before this date' : 'the last 12 months'}.`
      + ` The latest was on ${esc(formatMedium(all[all.length - 1].day))}.`;
  }
  const rows = all.slice(-LATEST).reverse();
  // The world rank of a result comes from the everyone file of its event: a column for it only where there is one.
  const placed = (row) => Boolean(eventsById.get(row.event).everyone && Object.hasOwn(eventsById.get(row.event).everyone, row.kind));
  const ranked = rows.some(placed);
  const body = rows.length === 0 ? '' : `${TABLE}<thead><tr><th scope="col">Date</th><th scope="col" class="col-name">Event</th>`
    + '<th scope="col" class="col-num c-mid">Before</th><th scope="col" class="col-num">Result</th><th scope="col" class="c-mid">Change</th>'
    + `${ranked ? rankHead('WR', 'World rank') : ''}<th scope="col" class="c-wide">Competition</th></tr></thead><tbody>`
    + rows.map((row, i) => {
      const event = eventsById.get(row.event);
      const change = describeChange(row.value, row.previous, event.format, row.kind);
      return `<tr><td>${esc(formatMedium(row.day))}</td><td class="col-name profile-event">${eventHtml(event)} <span class="quiet">${row.kind}</span></td>`
        + `<td class="col-num c-mid">${esc(formatResult(row.previous, event.format, row.kind))}</td>`
        + `<td class="col-num"><strong>${esc(formatResult(row.value, event.format, row.kind))}</strong></td>`
        + `<td class="c-mid">${change ? esc(change.text) : ''}</td>`
        + (ranked ? `<td class="col-num col-wr"${placed(row) ? ` data-latest="${i}">…` : '>'}</td>` : '')
        + `<td class="c-wide">${compHtml(row.visit.competition)}</td></tr>`;
    }).join('')
    + `</tbody></table></div>${ranked ? '<p class="key"><span class="key-item">WR: world rank on that day</span></p>' : ''}`;
  return { lead: `<p>${lead}</p>`, body, rows };
}

// ───────────────────────── by event and year by year ─────────────────────────

/**
 * The numbers of a career by the end of a day, event by event in the order of the site, and for all events
 * together in a last row: competitions, rounds, finals, places on the podium, personal bests and - where the
 * rounds carry their solves - the attempts that were solved, of those that were made. '' without a round.
 */
export function byEventHtml(ctx, visits, day) {
  const tally = tallyOf(visits, -Infinity, day, realIn(ctx.meta));
  if (tally.rounds === 0) return '';
  const solves = tally.solved !== null;
  const cells = (part, competitions) => `<td class="col-num">${number(competitions)}</td><td class="col-num">${number(part.rounds)}</td>`
    + `<td class="col-num c-mid">${number(part.finals)}</td>${part.podiums.map((count) => `<td class="col-num">${number(count)}</td>`).join('')}`
    + `<td class="col-num">${number(part.pbs)}</td>`
    + (solves ? `<td class="col-num">${number(part.solved)}<span class="c-mid"> of ${number(part.solved + part.dnf)}</span></td>` : '');
  return `${TABLE}<thead><tr><th scope="col" class="col-name">Event</th><th scope="col" class="col-num">${twoHeads('Competitions', 'Comps')}</th>`
    + '<th scope="col" class="col-num">Rounds</th><th scope="col" class="col-num c-mid">Finals</th><th scope="col" class="col-num">1st</th>'
    + `<th scope="col" class="col-num">2nd</th><th scope="col" class="col-num">3rd</th><th scope="col" class="col-num">${twoHeads('Personal bests', 'PBs')}</th>`
    + `${solves ? '<th scope="col" class="col-num">Solves</th>' : ''}</tr></thead><tbody>`
    + ctx.meta.events.filter((event) => tally.byEvent.has(event.id)).map((event) => `<tr><td class="col-name profile-event">${eventHtml(event)}</td>`
      + `${cells(tally.byEvent.get(event.id), tally.byEvent.get(event.id).competitions)}</tr>`).join('')
    + `<tr><td class="col-name">All events</td>${cells(tally, tally.competitions)}</tr></tbody></table></div>`
    + '<p class="key"><span class="key-item">1st, 2nd, 3rd: places in finals with a result</span>'
    + `${solves ? '<span class="key-item">Solves: solved attempts of all attempts, DNS not counted</span>' : ''}</p>`;
}

/**
 * The same numbers year by year, the newest year first, each year as the link to its recap: `share` goes into
 * that address (ranks as shares). The year of the day ends with it. '' without a competition by the day.
 */
export function yearsHtml(ctx, person, visits, day, share) {
  const rows = yearRows(visits, day, realIn(ctx.meta));
  if (rows.length === 0) return '';
  const solves = rows.every(({ tally }) => tally.solved !== null);
  const sum = (counts) => Object.values(counts).reduce((total, count) => total + count, 0);
  return `${TABLE}<thead><tr><th scope="col">Year</th><th scope="col" class="col-num">${twoHeads('Competitions', 'Comps')}</th>`
    + '<th scope="col" class="col-num c-mid">Countries</th><th scope="col" class="col-num c-mid">Events</th><th scope="col" class="col-num">Rounds</th>'
    + `${solves ? '<th scope="col" class="col-num c-mid">Solves</th>' : ''}<th scope="col" class="col-num">${twoHeads('Personal bests', 'PBs')}</th>`
    + '<th scope="col" class="col-num">Podiums</th><th scope="col" class="col-num">Records</th></tr></thead><tbody>'
    + rows.map(({ year, tally }) => `<tr><td><a href="${esc(recapUrl(person.id, year, day, ctx.meta.lastDay, share))}">${year}</a></td>`
      + `<td class="col-num">${number(tally.competitions)}</td><td class="col-num c-mid">${number(tally.countries)}</td>`
      + `<td class="col-num c-mid">${number(tally.events)}</td><td class="col-num">${number(tally.rounds)}</td>`
      + `${solves ? `<td class="col-num c-mid">${number(tally.solved)}</td>` : ''}<td class="col-num">${number(tally.pbs)}</td>`
      + `<td class="col-num">${number(sum(tally.podiums))}</td><td class="col-num">${number(sum(tally.records))}</td></tr>`).join('')
    + '</tbody></table></div><p class="key"><span class="key-item">A year opens its recap</span>'
    + '<span class="key-item">A competition belongs to the year of its last day</span></p>';
}

// ───────────────────────── results by competition ─────────────────────────

/** The tag of a record next to a result, as the rankings have it. */
export function recordTag(marker) {
  if (!marker) return '';
  const words = marker === 'WR' ? 'World record' : marker === 'NR' ? 'National record' : 'Continental record';
  return ` <span class="tag ${marker === 'WR' ? 'tag-wr' : marker === 'NR' ? 'tag-nr' : 'tag-cr'}" title="${words} at the time">${esc(marker)}</span>`;
}

/**
 * One result of a round: bold where it was the first one of the event or a personal best, with the record it was.
 * DNF and DNS are spelled out.
 */
function resultCell(value, format, kind, best, first, record) {
  const text = esc(formatResult(value, format, kind));
  const bold = best ? `<strong title="${first ? 'First result' : 'Personal best at the time'}">${text}</strong>` : text;
  return `<td class="col-num">${bold}${recordTag(record)}</td>`;
}

/**
 * The solves of a round, one box each so that they line up as columns, as the rankings have them. The best and
 * the worst of five are bracketed where the round has an average, which is what leaves them out.
 * `measure` collects what the table needs to know: the longest text, of Multi-Blind (multi) and of every other
 * event (chars), and whether a solve is bracketed. A head-to-head final can have more solves than the five the
 * data keeps of it: a line under them says how many more, so that the column stays as wide as five solves.
 */
function solvesCell(round, format, measure) {
  const length = format === 'multi' ? 'multi' : 'chars';
  const boxes = formatAttempts(round.attempts, format).map((attempt) => {
    if (attempt.text.length > measure[length]) measure[length] = attempt.text.length;
    if (!attempt.dropped || round.average === 0) return `<span class="solve">${esc(attempt.text)}</span>`;
    measure.dropped = true;
    return `<span class="solve dropped">(${esc(attempt.text)}<span class="paren">)</span></span>`;
  });
  const more = round.solved + round.dnf - round.attempts.filter((value) => value > 0 || value === -1).length;
  return `<td class="col-solves c-wide solves">${boxes.join(' ')}${more > 0 ? `<div class="quiet">and ${number(more)} more</div>` : ''}</td>`;
}

/** One competition: a line that names it, then its rounds - of one event, or of all of them. */
function visitHtml(ctx, visit, event, solves, measure) {
  const { competition } = visit;
  const where = [competition.city, competition.countryName].filter(Boolean).join(', ');
  let html = `<tbody><tr class="past-comp"><th colspan="${solves ? 6 : 5}" scope="rowgroup">${compHtml(competition)}`
    + ` <span class="quiet">· ${esc(formatRange(competition.start, competition.end))}${where ? ` · ${esc(where)}` : ''}</span></th></tr>`;
  const rounds = event ? visit.rounds.filter((round) => round.event === event) : visit.rounds;
  for (let from = 0, to = 0; from < rounds.length; from = to) {
    while (to < rounds.length && rounds[to].event === rounds[from].event) to++;
    const info = ctx.eventsById.get(rounds[from].event);
    // The data has the rounds of an event as they were held; here the last one stands on top, as on a WCA profile.
    for (let at = to - 1; at >= from; at--) {
      const round = rounds[at];
      html += `<tr><td class="col-name profile-event">${at === to - 1 ? eventHtml(info) : ''}</td><td>${esc(round.name)}</td>`
        + `<td class="col-num">${round.place ? number(round.place) : ''}</td>`
        + resultCell(round.best, info.format, 'single', round.singlePb, round.singleFirst, round.singleRecord)
        + resultCell(round.average, info.format, 'average', round.averagePb, round.averageFirst, round.averageRecord)
        + (solves ? solvesCell(round, info.format, measure) : '') + '</tr>';
    }
  }
  return `${html}</tbody>`;
}

/**
 * Competitions as one table, in the order given: a block each, with every round somebody had there - of one
 * event, or of all of them (''), and a competition without a round of that event is left out. `visits` are
 * visits of a career. With `solves` a last column holds the solves of every round, which the rounds then have
 * to carry (withSolves of js/core/history.js). Reads only ctx.eventsById.
 * Returns { table, chars, dropped }: the markup, '' when no competition is left; the length of the longest
 * solve, which the caller sets on the table: table.style.setProperty('--solve-ch', String(chars)) - 0 without
 * solves; and whether a solve is bracketed, for the key. A result of Multi-Blind is twice as long as a time and
 * a round has three of them at most: they only count for `chars` where the table has no other event.
 */
export function visitsParts(ctx, visits, event = '', solves = false) {
  const mine = event ? visits.filter((visit) => visit.rounds.some((round) => round.event === event)) : visits;
  if (mine.length === 0) return { table: '', chars: 0, dropped: false };
  const measure = { chars: 0, multi: 0, dropped: false };
  const table = '<div class="table-wrap"><table class="data-table sheet-table stat-table past-table">'
    + '<thead><tr><th scope="col" class="col-name">Event</th><th scope="col">Round</th><th scope="col" class="col-num">Place</th>'
    + '<th scope="col" class="col-num">Single</th><th scope="col" class="col-num">Average</th>'
    + `${solves ? '<th scope="col" class="col-solves c-wide">Solves</th>' : ''}</tr></thead>`
    + mine.map((visit) => visitHtml(ctx, visit, event, solves, measure)).join('') + '</table></div>';
  return { table, chars: measure.chars || measure.multi, dropped: measure.dropped };
}

/** The key under such a table. `dropped` is whether a solve in it is bracketed. */
export function roundsKey(dropped) {
  return '<p class="key"><span class="key-item"><strong>Bold</strong>: first result or personal best at the time</span>'
    + (dropped ? `<span class="key-item key-solves">${KEY_DROPPED}</span>` : '')
    + '<span class="key-item">WR, NR and other tags: record at the time</span>'
    + '<span class="key-item">Competition names link to their psych sheets</span></p>';
}

/**
 * The competitions of somebody by the end of a day, the newest first, with every round they had there.
 * `view` says what of the career is wanted:
 *   { event, all, solves }   one event id, or '' for every event; all the competitions, or only the newest few;
 *                            whether the rounds carry their solves, which then get a column
 * Returns the parts for person.js to put in place:
 *   { events, lead, body, chars, total, left }
 *     events        what there is to choose from: [event id, name] of every event the person had a round in by then
 *     lead          a sentence on top: how many competitions, how many podiums
 *     body          the table and its key
 *     chars         the length of the longest solve in it (see visitsParts)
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
    lead += ` <strong>${plural(first + second + third, 'podium')}</strong> in finals: `
      + `${number(first)} first, ${number(second)} second and ${number(third)} third.`;
  }
  if (shown.length < mine.length) lead += ` Showing the newest ${number(shown.length)}.`;

  const { table, chars, dropped } = visitsParts(ctx, shown, event, Boolean(view.solves));
  const body = table === '' ? '' : `${table}${roundsKey(dropped)}`;
  return { events, lead: `<p>${lead}</p>`, body, chars, total: mine.length, left: mine.length - shown.length };
}
