// Cubing Time Machine – the front page (index.html): the day, the size of the data and two short lists of the day.
// The index of the tools and the statistics is part of the page itself; scripts/front_index.mjs writes it.

import { $, start, loadRanking, personLink, countryName, reasonOf, number, plural, esc } from '../ui/kit.js';
import { pendingCompetitions } from '../ui/site.js';
import { regionKeysOfCountry } from '../core/stats.js';
import { formatResult } from '../core/format.js';
import { MS_PER_DAY, dayToISO, yearOf, formatLong, formatDate, formatMedium, formatMonthDay } from '../core/dates.js';
import { recordsSet, RECORD_CODES } from '../core/statlib.js';

const ROWS = 4;               // the lines of each of the two lists; index.html keeps room for as many

/**
 * One line of a list: when, and what was set. The event leads to the ranking of that day, with the record on top.
 * `tagged` lines say which region the record was one of.
 */
function line(meta, record, when, tagged) {
  const { file, table, row, event, kind } = record;
  const [id, name] = file.persons[table.p[row]];
  const ranking = `rankings.html?${new URLSearchParams({ event: event.id, type: kind, date: dayToISO(record.day) })}`;
  return `<tr><td class="col-date">${esc(when)}</td><td>${tagged ? `<span class="day-tag">${RECORD_CODES[record.key] || esc(record.key)}</span> ` : ''}`
    + `<a href="${esc(ranking)}">${esc(event.name)} ${kind}</a> <strong>${esc(formatResult(record.value, event.format, kind))}</strong> `
    + `by ${personLink(id, name)} <span class="muted">(${esc(countryName(meta, file.countries[table.k[row]]))})</span></td></tr>`;
}

/** Rows for a list that has fewer lines than it has room for, so that the page keeps its height. */
const filler = (lines) => '<tr class="front-filler"><td class="col-date">&nbsp;</td><td></td></tr>'.repeat(Math.max(0, ROWS - lines));

async function lists(meta, today) {
  const events = meta.events.filter((event) => event.records);
  const continents = meta.continents || {};
  const date = new Date(today * MS_PER_DAY);
  const label = formatMonthDay(today);
  $('day-head').textContent = `Record set on ${label}`;
  const files = await Promise.all(events.map((event) => loadRanking(event.id, 'records')));
  const records = recordsSet(events, files, (id) => regionKeysOfCountry(meta, id), (key) => key === 'world' || Object.hasOwn(continents, key));
  const world = (record) => (record.key === 'world' ? 0 : 1);
  const newestFirst = (x, y) => y.day - x.day || x.event.rank - y.event.rank || (x.kind === 'single' ? 0 : 1) - (y.kind === 'single' ? 0 : 1);

  // The records of this day of the year: those of the world before those of a continent, the latest first.
  const sameDay = records.filter((record) => {
    const when = new Date(record.day * MS_PER_DAY);
    return when.getUTCMonth() === date.getUTCMonth() && when.getUTCDate() === date.getUTCDate();
  }).sort((x, y) => world(x) - world(y) || newestFirst(x, y));
  const shown = sameDay.slice(0, ROWS);
  $('day-rows').innerHTML = shown.map((record) => line(meta, record, String(yearOf(record.day)), true)).join('') + filler(shown.length);
  const page = `<a href="today.html?${new URLSearchParams({ month: date.getUTCMonth() + 1, day: date.getUTCDate() })}">On this day</a>`;
  $('day-more').innerHTML = sameDay.length === 0 ? `No record of the world or of a continent was set on ${esc(label)} so far. ${page} has every other day.`
    : `${plural(sameDay.length, 'record')} of the world and the continents ${sameDay.length === 1 ? 'was' : 'were'} set on `
      + `${esc(label)} over the years. ${page} lists them all, for any day of the year.`;

  // The latest records of the world.
  const newest = records.filter((record) => record.key === 'world').sort(newestFirst).slice(0, ROWS);
  $('newest-rows').innerHTML = newest.map((record) => line(meta, record, formatMedium(record.day), false)).join('') + filler(newest.length);
  $('newest-more').innerHTML = 'Each leads to the ranking of its day. The records that have stood the longest are under '
    + '<a href="records.html">Oldest records</a>.';
}

start(async (meta) => {
  // The day of the visitor, counted the way the data counts days.
  const now = new Date();
  const today = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / MS_PER_DAY);
  $('today-title').textContent = formatLong(today);
  const newest = Number.isInteger(meta.lastResultDay) ? meta.lastResultDay : meta.lastDay;
  $('fresh').textContent = `The newest results are from ${formatLong(newest)}. The data is rebuilt every night.`;

  const totals = meta.totals || {};
  const figure = (id, value) => { if (Number.isFinite(value)) $(`figure-${id}`).textContent = number(value); };
  figure('days', meta.lastDay - meta.firstDay + 1);
  $('figure-days-note').textContent = `since ${formatDate(meta.firstDay)}`;
  figure('competitions', totals.competitions);
  const pending = meta.pending && meta.pending.competitions > 0 ? meta.pending.competitions : 0;
  $('figure-competitions-note').textContent = pending ? `${number(pending)} more await results` : 'with their results';
  figure('competitors', meta.persons && Number.isFinite(meta.persons.count) ? meta.persons.count : totals.persons);
  figure('results', totals.results);
  figure('events', meta.events.length);
  const retired = meta.events.filter((event) => event.retired).length;
  $('figure-events-note').textContent = retired ? `${number(retired)} of them retired` : 'all of them current';
  const note = pendingCompetitions(meta.pending, null, '; they will show up here once it has');
  if (note) {
    $('pending').textContent = note;
    $('pending').hidden = false;
  }

  try {
    await lists(meta, today);
  } catch (error) {
    const failed = `<tr><td colspan="2">The records could not be loaded (${esc(reasonOf(error))}).</td></tr>`;
    $('day-rows').innerHTML = failed;
    $('newest-rows').innerHTML = failed;
    $('day-more').textContent = '';
    $('newest-more').textContent = '';
  }
}, false);
