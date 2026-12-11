// Cubing Time Machine – sub-X clubs (clubs.html): who was under a barrier by a day - once, or as often as is
// asked for - and how the club grew.
//
// Two kinds of file answer it:
//   once       the everyone file (everybody's personal bests) says how many people there were and how the club
//              grew; the ranking file names its first members
//   N times    the fast file (the fastest results of the event, one by one) says how often each person was
//              under the barrier. It only reaches as far as its `limit`: a barrier beyond that cannot be counted.

import {
  $, start, loadEveryone, loadRanking, loadFast, fillSelect, regionOptions, regionName, eventOptions, KINDS, clampDay, dayField, readDay,
  params, writeParams, personLink, showTable, note, reasonOf, countryName, number, esc,
} from '../ui/kit.js';
import { membersOf, crossingDays } from '../core/lookup.js';
import { countThrough } from '../core/engine.js';
import { readResult, resultHint } from '../core/input.js';
import { formatResult } from '../core/format.js';
import { isoToDay, dayToISO, formatLong, formatMedium } from '../core/dates.js';
import { people, nth } from '../core/text.js';
import { largestTop, listFile, isDeeper, fileListed, ranksResults } from '../core/lists.js';
import { clubMembers, clubGrowth, fastCovers, timesUnder } from '../core/statlib.js';
import { drawChart } from '../ui/plot.js';

const SHOWN = 200;            // members of a list that are on the page

start(async (meta) => {
  // ── the controls, set from the address ──
  const query = params();
  fillSelect($('kind'), KINDS, query.get('type') || 'average');
  fillSelect($('region'), regionOptions(meta), query.get('region') || 'world');
  const events = () => eventOptions(meta, $('kind').value).filter(([id]) => ranksResults(meta.events.find((event) => event.id === id), $('kind').value));
  fillSelect($('event'), events(), query.get('event') || '333');
  $('barrier').value = query.get('under') || '10.00';
  $('times').value = query.get('times') || '1';
  dayField($('date'), meta, clampDay(meta, isoToDay(query.get('date'))));
  const counted = Boolean(meta.persons && meta.persons.fast > 0);       // this copy of the data has fast files
  let token = 0;

  /** Whether a country (by its id) belongs to the chosen region. */
  const belongs = (region) => (id) => region === 'world' || (Object.hasOwn(meta.countries, id) && (meta.countries[id][1] === region || meta.countries[id][2] === region));

  // ── at least N times: everybody who was under the barrier that often, the most first ──
  function drawOften(fast, { event, kind, region, day, barrier, times }) {
    const show = (value) => formatResult(value, event.format, kind);
    const inRegion = belongs(region);
    const rows = timesUnder(fast, barrier.value, day, times, (person) => inRegion(fast.persons[person][2]));
    $('lead').textContent = `On ${formatLong(day)}, ${people(rows.length)} in ${regionName(meta, region)} had at least ${number(times)} `
      + `${event.name} ${kind}s under ${barrier.text}.`
      + (rows.length ? ` ${fast.persons[rows[0].person][1].split(' (')[0]} had the most: ${number(rows[0].count)}.` : '');
    note((kind === 'single' ? 'Every solve counts, not only the best of a round. ' : 'Every average of a round counts. ')
      + (rows.length > SHOWN ? `The ${number(SHOWN)} with the most are listed.` : ''));
    const reached = Int32Array.from(rows.map((row) => row.reached)).sort();
    drawChart($('chart'), { series: [{ name: `${number(times)} under ${barrier.text}`, points: clubGrowth(reached, day) }], step: true, yWhole: true,
      yFormat: number, until: day, label: `People with ${number(times)} results under ${barrier.text} through time` });
    showTable('<tr><th scope="col" class="col-rank">#</th><th scope="col" class="col-name">Name</th><th scope="col">Country</th>'
      + `<th scope="col" class="col-num">Under ${esc(barrier.text)}</th><th scope="col" class="col-num">Best</th><th scope="col">The ${nth(times)} on</th></tr>`,
    rows.slice(0, SHOWN).map((row, i) => {
      const [id, name, country] = fast.persons[row.person];
      return `<tr><td class="col-rank">${number(i + 1)}</td><td class="col-name">${personLink(id, name)}</td><td>${esc(countryName(meta, country))}</td>`
        + `<td class="col-num"><strong>${number(row.count)}</strong></td><td class="col-num">${esc(show(row.best))}</td><td>${esc(formatMedium(row.reached))}</td></tr>`;
    }).join(''));
  }

  // ── once: how many people, how the club grew, and its first members in the order they got in ──
  async function drawOnce(fast, mine, { event, kind, region, day, barrier }) {
    const file = await loadEveryone(event.id, kind);
    if (mine !== token) return;
    if (!file.members.has(region)) file.members.set(region, membersOf(file.everyone, meta, region));
    const crossing = crossingDays(file.everyone, file.members.get(region), barrier.value);
    const count = countThrough(crossing, day);
    const marks = [1, 10, 100, 1000, 10000].filter((place) => place <= count).map((place) => `the ${nth(place)} on ${formatMedium(crossing[place - 1])}`);
    $('lead').textContent = `On ${formatLong(day)}, ${people(count)} in ${regionName(meta, region)} had a ${event.name} ${kind} under ${barrier.text}.`
      + (marks.length ? ` The club got its members like this: ${marks.join(', ')}.` : '');
    drawChart($('chart'), { series: [{ name: `Under ${barrier.text}`, points: clubGrowth(crossing, day) }], step: true, yWhole: true,
      yFormat: number, until: day, label: `People under ${barrier.text} through time` });

    // The first members by name, from the longest ranking the site has for the region.
    const name = listFile(meta, event, region, largestTop(meta));
    if (!fileListed(event, name)) {
      note(`${regionName(meta, region)} has no ranking of its own in this event, so the members cannot be named.`);
      return;
    }
    const ranking = await loadRanking(event.id, name);
    if (mine !== token) return;
    const table = ranking[kind];
    const rows = table ? clubMembers(table, barrier.value, day, isDeeper(name) ? largestTop(meta) : meta.topN) : [];
    // How often each of them was under the barrier, where the fast file reaches that far.
    const often = fast && fastCovers(fast, barrier.value)
      ? new Map(timesUnder(fast, barrier.value, day, 1).map((item) => [fast.persons[item.person][0], item.count])) : null;
    note(rows.length < count ? `The first ${number(Math.min(rows.length, SHOWN))} of ${number(count)} members are listed.`
      : rows.length > SHOWN ? `The first ${number(SHOWN)} of ${number(count)} members are listed.` : '');
    showTable('<tr><th scope="col" class="col-rank">#</th><th scope="col" class="col-name">Name</th><th scope="col">Country</th>'
      + '<th scope="col" class="col-num">Got in with</th><th scope="col">Date</th><th scope="col">Competition</th>'
      + (often ? `<th scope="col" class="col-num">Times under ${esc(barrier.text)}</th>` : '') + '</tr>',
    rows.slice(0, SHOWN).map((row, i) => {
      const [id, personName] = ranking.persons[table.p[row]];
      const comp = ranking.comps[table.c[row]];
      return `<tr><td class="col-rank">${number(i + 1)}</td><td class="col-name">${personLink(id, personName)}</td>`
        + `<td>${esc(countryName(meta, ranking.countries[table.k[row]]))}</td>`
        + `<td class="col-num"><strong>${esc(formatResult(table.v[row], event.format, kind))}</strong></td><td>${esc(formatMedium(table.d[row]))}</td>`
        + `<td class="wrap-cell"><a href="psych.html?comp=${encodeURIComponent(comp[0])}">${esc(comp[1])}</a></td>`
        + (often ? `<td class="col-num">${often.has(id) ? number(often.get(id)) : ''}</td>` : '') + '</tr>';
    }).join(''));
  }

  // ── read the controls and show the answer ──
  async function run() {
    const mine = ++token;
    const event = meta.events.find((item) => item.id === $('event').value);
    const kind = $('kind').value;
    const region = $('region').value;
    const day = clampDay(meta, readDay($('date')));
    const times = Math.max(1, Math.min(9999, Math.floor(Number($('times').value)) || 1));
    const hint = resultHint(event.format, kind);
    $('barrier').placeholder = hint.placeholder;
    const barrier = readResult($('barrier').value, event.format, kind);
    writeParams({ event: event.id, type: kind, region: region === 'world' ? '' : region, under: barrier && !barrier.error ? barrier.text : '',
      times: times === 1 ? '' : times, date: day === meta.lastDay ? '' : dayToISO(day) });
    $('chart').innerHTML = '';
    showTable('', '');
    if (!barrier || barrier.error) {
      $('lead').textContent = `Type a barrier: ${hint.expected}.`;
      note('');
      return;
    }
    note('Loading…');
    try {
      let fast = null;
      if (counted) fast = await loadFast(event.id, kind).catch((error) => (error.status === 404 ? null : Promise.reject(error)));
      if (mine !== token) return;
      const asked = { event, kind, region, day, barrier, times };
      if (times === 1) {
        await drawOnce(fast, mine, asked);
      } else if (fast && fastCovers(fast, barrier.value)) {
        drawOften(fast, asked);
      } else {
        // Counting needs every result under the barrier, and the data only keeps the fastest of each event.
        $('lead').textContent = fast
          ? `How often somebody was under a barrier can only be counted among the fastest results of an event: for ${event.name} ${kind}s `
            + `that is up to ${formatResult(fast.limit, event.format, kind)}. Pick a barrier there, or ask for once.`
          : 'This copy of the data cannot count how often somebody was under a barrier.';
        note('');
      }
    } catch (error) {
      if (mine === token) note(`This could not be loaded (${reasonOf(error)}).`);
    }
  }

  // ── run again whenever a control changes ──
  $('kind').addEventListener('change', () => {
    fillSelect($('event'), events(), $('event').value);
    run();
  });
  for (const id of ['event', 'region', 'barrier', 'times', 'date']) $(id).addEventListener('change', run);
  run();
});
