// Cubing Time Machine – sub-X clubs (clubs.html): who had broken a barrier by a day, and how the club grew.

import {
  $, start, loadEveryone, loadRanking, fillSelect, regionOptions, regionName, eventOptions, KINDS, clampDay, dayField, readDay,
  params, writeParams, personLink, showTable, note, reasonOf, countryName, number, esc,
} from '../ui/kit.js';
import { membersOf, crossingDays } from '../core/lookup.js';
import { countThrough } from '../core/engine.js';
import { readResult, resultHint } from '../core/input.js';
import { formatResult } from '../core/format.js';
import { isoToDay, dayToISO, formatLong, formatMedium } from '../core/dates.js';
import { people, nth } from '../core/text.js';
import { largestTop, listFile, isDeeper, fileListed, ranksResults } from '../core/lists.js';
import { clubMembers, clubGrowth } from '../core/statlib.js';
import { drawChart } from '../ui/plot.js';

const SHOWN = 200;            // members of the list that are on the page

start(async (meta) => {
  const query = params();
  fillSelect($('kind'), KINDS, query.get('type') || 'average');
  fillSelect($('region'), regionOptions(meta), query.get('region') || 'world');
  const events = () => eventOptions(meta, $('kind').value).filter(([id]) => ranksResults(meta.events.find((event) => event.id === id), $('kind').value));
  fillSelect($('event'), events(), query.get('event') || '333');
  $('barrier').value = query.get('under') || '10.00';
  dayField($('date'), meta, clampDay(meta, isoToDay(query.get('date'))));
  let token = 0;

  async function run() {
    const mine = ++token;
    const event = meta.events.find((item) => item.id === $('event').value);
    const kind = $('kind').value;
    const region = $('region').value;
    const day = clampDay(meta, readDay($('date')));
    const hint = resultHint(event.format, kind);
    $('barrier').placeholder = hint.placeholder;
    const parsed = readResult($('barrier').value, event.format, kind);
    writeParams({ event: event.id, type: kind, region: region === 'world' ? '' : region, under: parsed && !parsed.error ? parsed.text : '',
      date: day === meta.lastDay ? '' : dayToISO(day) });
    $('chart').innerHTML = '';
    showTable('', '');
    if (!parsed || parsed.error) {
      $('lead').textContent = `Type a barrier: ${hint.expected}.`;
      note('');
      return;
    }
    note('Loading…');
    try {
      const file = await loadEveryone(event.id, kind);
      if (mine !== token) return;
      if (!file.members.has(region)) file.members.set(region, membersOf(file.everyone, meta, region));
      const crossing = crossingDays(file.everyone, file.members.get(region), parsed.value);
      const count = countThrough(crossing, day);
      const marks = [1, 10, 100, 1000, 10000].filter((place) => place <= count)
        .map((place) => `the ${nth(place)} on ${formatMedium(crossing[place - 1])}`);
      $('lead').textContent = `On ${formatLong(day)}, ${people(count)} in ${regionName(meta, region)} had a ${event.name} ${kind} under ${parsed.text}.`
        + (marks.length ? ` The club got its members like this: ${marks.join(', ')}.` : '');
      drawChart($('chart'), { series: [{ name: `Under ${parsed.text}`, points: clubGrowth(crossing, day) }], step: true, yWhole: true,
        yFormat: number, until: day, label: `People under ${parsed.text} through time` });

      // The first members by name, from the longest ranking the site has for the region.
      const name = listFile(meta, event, region, largestTop(meta));
      if (!fileListed(event, name)) {
        note(`${regionName(meta, region)} has no ranking of its own in this event, so the members cannot be named.`);
        return;
      }
      const ranking = await loadRanking(event.id, name);
      if (mine !== token) return;
      const size = isDeeper(name) ? largestTop(meta) : meta.topN;
      const table = ranking[kind];
      const rows = table ? clubMembers(table, parsed.value, day, size) : [];
      note(rows.length < count ? `The first ${number(Math.min(rows.length, SHOWN))} of ${number(count)} members are listed.`
        : rows.length > SHOWN ? `The first ${number(SHOWN)} of ${number(count)} members are listed.` : '');
      showTable('<tr><th scope="col" class="col-rank">#</th><th scope="col" class="col-name">Name</th><th scope="col">Country</th>'
        + '<th scope="col" class="col-num">Result</th><th scope="col">Date</th><th scope="col">Competition</th></tr>',
      rows.slice(0, SHOWN).map((row, i) => {
        const [id, personName] = ranking.persons[table.p[row]];
        const comp = ranking.comps[table.c[row]];
        return `<tr><td class="col-rank">${number(i + 1)}</td><td class="col-name">${personLink(id, personName)}</td>`
          + `<td>${esc(countryName(meta, ranking.countries[table.k[row]]))}</td>`
          + `<td class="col-num"><strong>${esc(formatResult(table.v[row], event.format, kind))}</strong></td><td>${esc(formatMedium(table.d[row]))}</td>`
          + `<td class="wrap-cell"><a href="psych.html?comp=${encodeURIComponent(comp[0])}">${esc(comp[1])}</a></td></tr>`;
      }).join(''));
    } catch (error) {
      if (mine === token) note(`This could not be loaded (${reasonOf(error)}).`);
    }
  }

  $('kind').addEventListener('change', () => {
    fillSelect($('event'), events(), $('event').value);
    run();
  });
  for (const id of ['event', 'region', 'barrier', 'date']) $(id).addEventListener('change', run);
  run();
});
