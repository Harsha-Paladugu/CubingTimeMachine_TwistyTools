// Cubing Time Machine – yearly recap (recap.html): one competitor's year in numbers, beside the year before.
//
// The address says whose year it is: recap.html?id=2012PARK03&year=2025, with &date=2025-06-30 for a year that
// ends early and &ranks=share for ranks as shares. Another person, year or date is another address; only the
// choice between places and shares is made in place.
//
// The page fills in steps. The profile says which years there are. The career (loadRounds of js/ui/kit.js) gives
// most of the page, and js/core/recap.js works its numbers out. Three things come after it, each from files of
// its own and each failing alone: the ranks (everybody's bests in an event), how long the records stood (the
// record history of an event) and the people met (the files of the statistics). A year with fewer than THIN
// competitions is shown in a short form.

import {
  $, start, load, loadBytes, loadEveryone, loadRanking, loadPerson, loadRounds, copy, personPicker, fillSelect, clampDay, writeParams, note,
  reasonOf, countryName, number, plural, esc,
} from '../ui/kit.js';
import {
  THIN, readRecap, recapUrl, spanOf, yearsOf, latestYear, tallyOf, competitionsIn, rhythmOf, placesIn, timeIn, eventLine, pbsIn, progressOf,
  recordsIn, fateOf, highlightsOf, shareText, improved, improvedText,
} from '../core/recap.js';
import { WCA_ID, countryAt } from '../core/person.js';
import { yearOf, startOfYear, isoToDay, dayToISO, formatMedium, formatMonth, formatMonthDay, formatRange } from '../core/dates.js';
import { formatResult, describeChange } from '../core/format.js';
import { nth, splitName } from '../core/text.js';
import { membersOf, placeOf } from '../core/lookup.js';
import { recordsBeaten, RECORD_CODES } from '../core/statlib.js';
import { regionKeysOfCountry } from '../core/stats.js';
import { staleError } from '../core/history.js';
import { lineOf, bestIn, scaleOf, ROLLING_SIZES } from '../core/rolling.js';
import { Hub } from '../stats/data.js';
import { metBy, standingIn } from '../stats/participation.js';
import { drawChart, roundTimes } from '../ui/plot.js';
import { pendingCompetitions, onLeave } from '../ui/site.js';
import { eventHtml, recordTag, visitsParts, roundsKey } from './person-extras.js';

const WORKERS = 4;            // the files of everybody's bests that are on their way at a time
const COPIED_MS = 1800;       // for how long "Summary copied." stays
const SECTIONS = ['numbers', 'highlights', 'records', 'bests', 'events', 'competitions', 'places', 'chart', 'people', 'rounds'];
const RECORD_WORDS = { WR: 'world record', CR: 'continental record', NR: 'national record' };

const sum = (list) => list.reduce((total, value) => total + value, 0);
const recordsOf = (tally) => tally.records.WR + tally.records.CR + tally.records.NR;

/** Names as a sentence lists them: "a", "a and b", "a, b and c". */
const listed = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** "1 was", "3 were": a number with the verb that goes with it. */
const were = (n) => `${number(n)} ${n === 1 ? 'was' : 'were'}`;

/** A heading of a column and a cell, with their classes: `col-num` for numbers, `c-mid` for what a phone leaves out. */
const th = (label, classes = '') => `<th scope="col"${classes ? ` class="${classes}"` : ''}>${label}</th>`;
const td = (content, classes = '') => `<td${classes ? ` class="${classes}"` : ''}>${content}</td>`;

/** A table of the page; `head` and `rows` are markup, `classes` what the table is besides a table of a statistic. */
const tableHtml = (head, rows, classes = '') => `<div class="table-wrap"><table class="data-table sheet-table stat-table${classes ? ` ${classes}` : ''}">`
  + `<thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;

/** The key under a table: what its headings mean, one item each. An item in a list of its own is about a column a phone leaves out. */
const keyHtml = (items) => `<p class="key">${items.map((item) => (Array.isArray(item) ? `<span class="key-item c-mid">${esc(item[0])}</span>`
  : `<span class="key-item">${esc(item)}</span>`)).join('')}</p>`;

/** A sentence of a section, over or under its table. */
const lineHtml = (html) => `<p class="year-line">${html}</p>`;

/** A competition by its name, which opens its psych sheet. */
const compHtml = (competition) => `<a href="psych.html?comp=${encodeURIComponent(competition.id)}">${esc(competition.name)}</a>`;

/** The cell of an event, with the kind of result where a row is about one. */
const eventCell = (event, kind = '') => td(`${eventHtml(event)}${kind ? ` <span class="quiet">${kind}</span>` : ''}`, 'col-name profile-event');

/** Put a sentence about something that failed into `place`, with a button that tries again. */
function showFailure(place, text, retry) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'plain-button';
  button.textContent = 'Try again';
  button.addEventListener('click', retry);
  place.replaceChildren(`${text} `, button);
  place.hidden = false;
}

/** An empty line for such a sentence. */
function noticeLine() {
  const line = document.createElement('p');
  line.className = 'notice';
  return line;
}

start(async (meta) => {
  const query = readRecap(location.search);
  const eventsById = new Map(meta.events.map((event) => [event.id, event]));
  const real = (id) => Object.hasOwn(meta.countries, id);
  const lead = (text) => {
    $('year-lead').textContent = text;
  };
  personPicker($('year-who'), $('year-who-list'), meta, (id) => location.assign(recapUrl(id)));

  // 1. The person.
  if (!query.id) {
    lead('Pick a competitor to see one of their years.');
    return;
  }
  let person = null;
  if (WCA_ID.test(query.id)) {
    try {
      person = await loadPerson(query.id);
    } catch (error) {
      note(`Could not load the profile (${reasonOf(error)}).`);
      return;
    }
  }
  if (!person) {
    $('results-title').textContent = 'Competitor not found';
    lead(`No one has the WCA ID “${query.id}”. Search by name above.`);
    return;
  }

  // 2. The year: its span, and what leads to other years, other dates and the profile.
  const [name] = splitName(person.name);
  const year = query.year ?? latestYear(person.competitions, clampDay(meta, query.date));
  const span = spanOf(year, query.date, meta.lastDay);
  const yearEnd = Math.min(startOfYear(year + 1) - 1, meta.lastDay);      // the last day the year can have
  const cut = span !== null && !span.whole;
  const upTo = cut ? ` up to ${formatMedium(span.to)}` : '';
  let share = query.share;
  // The profile on the last day of the span, with the ranks as they are shown here.
  const profileUrl = () => `person.html?id=${encodeURIComponent(person.id)}${span !== null && span.to < meta.lastDay ? `&date=${dayToISO(span.to)}` : ''}`
    + (share ? '&ranks=share' : '');
  let summary = '';             // what "Copy summary" copies, once the career is there
  let run = 0;                  // every drawing of the year has a number: what arrives for an earlier one is dropped
  const ranks = new Map();      // "event kind column" -> { rank, total }, for the cells of the personal bests

  const writeAddress = () => writeParams({
    id: person.id, year, date: span !== null && span.to < yearEnd ? dayToISO(span.to) : '', ranks: share ? 'share' : '',
  });
  const drawNav = () => {
    $('year-nav').innerHTML = yearsOf(person.competitions, meta.lastDay).map((item) => {
      const label = item.year === year ? `<strong>${item.year}</strong>`
        : `<a href="${esc(recapUrl(person.id, item.year, null, meta.lastDay, share))}">${item.year}</a>`;
      return `<li>${label} <span class="group-count">${number(item.competitions)}</span></li>`;
    }).join('');
  };
  const drawLinks = (rest = '') => {
    $('year-links').innerHTML = `<a id="year-profile" href="${esc(profileUrl())}">Profile</a>${rest}`;
    $('year-links').hidden = false;
  };
  const writeRanks = () => {
    for (const cell of $('year-bests-body').querySelectorAll('[data-rank]')) {
      const found = ranks.get(cell.dataset.rank);
      cell.textContent = !found ? '' : share ? shareText(found.rank, found.total) : number(found.rank);
    }
  };

  $('results-title').textContent = `${name} in ${year}`;
  document.title = `${name} in ${year} – yearly recap · Cubing Time Machine`;
  drawLinks();
  drawNav();
  writeAddress();
  if (span !== null) {
    const input = $('year-date');
    input.min = dayToISO(span.from);
    input.max = dayToISO(yearEnd);
    input.value = dayToISO(span.to);
    $('year-date-field').hidden = false;
    // Another day opens the year again, cut at that day. A browser reports every key press in a date field, and
    // a value written back into it throws away the digits typed so far: so while keys are pressed the field is
    // left alone, and leaving it or Enter settles it. A day picked in the calendar goes at once.
    let typing = false;
    const settle = () => {
      typing = false;
      const typed = isoToDay(input.value);
      const day = typed === null ? span.to : Math.min(yearEnd, Math.max(span.from, typed));
      if (day !== span.to) location.assign(recapUrl(person.id, year, day, meta.lastDay, share));
      else if (input.value !== dayToISO(span.to)) input.value = dayToISO(span.to);
    };
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') settle();
      // Every key is typing, but for the three that open the calendar.
      else typing = !(event.key === ' ' || event.key === 'F4' || (event.altKey && event.key === 'ArrowDown'));
    });
    input.addEventListener('pointerdown', () => {
      typing = false;
    });
    input.addEventListener('change', () => {
      if (!typing) settle();
    });
    // Left by a press on a button or a link of the page: that press acts first. Places or shares are then
    // chosen before the address is put together, and a link that was pressed is the page that opens.
    onLeave(input, settle);
    // A page that Back takes out of the browser's cache has the field as it was left: it names the day of the page again.
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      typing = false;
      input.value = dayToISO(span.to);
    });
    const pending = pendingCompetitions(meta.pending, span.to, '. This recap can still change');
    $('year-pending').textContent = pending || '';
    $('year-pending').hidden = !pending;
  }
  if (span === null || !person.competitions.some((day) => day >= span.from && day <= span.to)) {
    lead(`No competitions in ${year}${upTo}.`);
    return;
  }

  const section = (id, html) => {
    $(`year-${id}-body`).innerHTML = html;
    $(`year-${id}`).hidden = html === '';
  };

  // ───────────────────────── 4. what the career alone says ─────────────────────────

  function draw({ visits, solves }, mine) {
    const tally = tallyOf(visits, span.from, span.to, real);
    const before = tallyOf(visits, span.before.from, span.before.to, real);
    const held = visits.filter((visit) => visit.competition.end >= span.from && visit.competition.end <= span.to);
    const thin = tally.competitions < THIN;
    const places = placesIn(visits, span.from, span.to, real);
    const eventName = (id) => esc(eventsById.get(id).name);
    const yearWords = `${year}${upTo}`;

    lead([
      cut ? `Up to ${formatMedium(span.to)}.` : '',
      `${plural(tally.competitions, 'competition')}${tally.countries > 0 ? ` in ${plural(tally.countries, 'country', 'countries')}` : ''}.`,
      `${plural(tally.rounds, 'round')} in ${plural(tally.events, 'event')}.`,
      tally.firstDay === tally.lastDay ? `On ${formatMonthDay(tally.firstDay)}.` : `From ${formatMonthDay(tally.firstDay)} to ${formatMonthDay(tally.lastDay)}.`,
    ].filter(Boolean).join(' '));

    // The links under the name: cubing.com puts a competition in the year of its first day, and has a page only
    // for a year with one.
    const cubing = visits.some((visit) => yearOf(visit.competition.start) === year);
    drawLinks((cubing ? ` · <a href="https://cubing.com/summary/${year}/${encodeURIComponent(person.id)}?lang=en" target="_blank" rel="noopener">The same year on cubing.com</a>` : '')
      + ' · <button type="button" id="year-copy" class="plain-button">Copy summary</button> <span id="year-copy-note" aria-live="polite"></span>');
    summary = `${name} in ${yearWords}: ${[[tally.competitions, 'competition'], [tally.rounds, 'round'], [sum(tally.podiums), 'podium'],
      [tally.pbs, 'personal best'], [recordsOf(tally), 'record']].filter(([count]) => count > 0).map(([count, word]) => plural(count, word)).join(', ')}.`;

    if (meta.history.solves && !solves) showFailure($('year-solves'), 'Could not load the solves.', show);

    // The year in numbers, beside the year before where that has a competition.
    const both = before.competitions > 0;
    const met = Boolean(meta.stats);
    if (!thin || both) {
      const heads = cut ? [`${year} to ${formatMonthDay(span.to)}`, `${year - 1} to ${formatMonthDay(span.before.to)}`] : [String(year), String(year - 1)];
      const row = (label, now, then, id = '') => `<tr${id ? ` id="${id}"` : ''}><th scope="row">${label}</th>${td(now, 'col-num')}${both ? td(then, 'col-num') : ''}</tr>`;
      const count = (pick) => [number(pick(tally)), number(pick(before))];
      section('numbers', tableHtml(`<th></th>${th(esc(heads[0]), 'col-num')}${both ? th(esc(heads[1]), 'col-num') : ''}`,
        row('Competitions', ...count((part) => part.competitions))
        + row('Rounds', ...count((part) => part.rounds))
        + (tally.solved === null ? '' : row('Solves', number(tally.solved), before.solved === null ? '' : number(before.solved)))
        + row('Podiums', ...count((part) => sum(part.podiums)))
        + row('Wins', ...count((part) => part.podiums[0]))
        + row('Personal bests', ...count((part) => part.pbs))
        + row('Records', ...count(recordsOf))
        + (met ? row('People met', '…', '…', 'year-met') : ''), 'mini-table'));
    }

    // Highlights.
    const on = (day) => `on ${esc(formatMedium(day))}`;
    const at = (visit) => `${compHtml(visit.competition)} ${on(visit.competition.end)}`;
    const highlight = (item) => {
      switch (item.what) {
        case 'debut': return `First competition: ${at(item.visit)}.`;
        case 'win': return `First win: ${eventName(item.round.event)} at ${at(item.visit)}.`;
        case 'podium': return `First podium: ${nth(item.round.place)} in ${eventName(item.round.event)} at ${at(item.visit)}.`;
        case 'final': return `First final: ${eventName(item.round.event)} at ${at(item.visit)}.`;
        case 'milestone': return `${nth(item.count)} competition: ${at(item.visit)}.`;
        case 'events': return `New ${item.events.length === 1 ? 'event' : 'events'}: ${item.events.map(eventName).join(', ')}.`;
        case 'countries': return `New ${item.countries.length === 1 ? 'country' : 'countries'}: ${item.countries.map((country) => esc(country.name)).join(', ')}.`;
        default: return `${eventName(item.event)} ${item.kind} under ${esc(formatResult(item.barrier, 'time', item.kind))} ${on(item.day)}.`;
      }
    };
    const highlights = highlightsOf(visits, person.bests, span.from, span.to, real, meta.events);
    section('highlights', highlights.length ? `<ul class="day-list">${highlights.map((item) => `<li>${highlight(item)}</li>`).join('')}</ul>` : '');

    // Records: every result the WCA marked as one. How long each stood comes with the record histories.
    const records = recordsIn(visits, span.from, span.to);
    if (records.length) {
      const levels = ['WR', 'CR', 'NR'].filter((level) => tally.records[level] > 0).map((level) => plural(tally.records[level], RECORD_WORDS[level]));
      section('records', lineHtml(`${listed(levels)}.`)
        + tableHtml(th('Date') + th('Event') + th('Result', 'col-num') + th('Stood') + th('Competition', 'c-mid'),
          records.map((record, i) => {
            const event = eventsById.get(record.event);
            return `<tr>${td(esc(formatMedium(record.day)))}${eventCell(event, record.kind)}`
              + td(`${esc(formatResult(record.value, event.format, record.kind))}${recordTag(record.marker)}`, 'col-num')
              + `<td class="wrap-cell" data-stood="${i}">…</td>${td(compHtml(record.visit.competition), 'c-mid wrap-cell')}</tr>`;
          }).join(''))
        + keyHtml(['Stood: days until the record was beaten', `Still stands: not beaten by ${formatMedium(span.to)}`])
        + '<div id="year-stood-note"></div>');
    }

    // Personal bests: where every best stood before the year and at its end. The ranks come with everybody's bests.
    const progress = progressOf(visits, span.from, span.to, meta.events.map((event) => event.id));
    const shown = thin ? progress.filter((row) => row.before !== null) : progress;
    const firsts = new Set(progress.filter((row) => row.before === null).map((row) => row.event)).size;
    const jobs = shown.filter((row) => eventsById.get(row.event).everyone && eventsById.get(row.event).everyone[row.kind]);
    const bytes = sum(jobs.map((row) => eventsById.get(row.event).everyone[row.kind].bytes || 0));
    const countries = [countryAt(person, span.from - 1), countryAt(person, span.to)];
    let bests = '';
    if (shown.length) {
      const counts = new Map();
      for (const pb of pbsIn(visits, span.from, span.to)) counts.set(`${pb.event} ${pb.kind}`, (counts.get(`${pb.event} ${pb.kind}`) || 0) + 1);
      const rank = (row, column, classes) => `<td class="${classes}" data-rank="${esc(row.event)} ${row.kind} ${column}"></td>`;
      bests = `<p id="year-rank-mode" class="rank-mode">Ranks: <button type="button" class="plain-button" data-ranks="places" aria-pressed="${!share}">Places</button>`
        + ` · <button type="button" class="plain-button" data-ranks="share" aria-pressed="${share}">Share</button></p>`
        + tableHtml(th('Event', 'col-name') + th('Before', 'col-num') + th(esc(cut ? `On ${formatMedium(span.to)}` : `End of ${year}`), 'col-num wrap-cell')
          + th('Change', 'c-mid') + th('%', 'col-num') + th('Personal bests', 'col-num c-mid') + th('WR before', 'col-num c-mid') + th('WR after', 'col-num')
          + th('NR before', 'col-num c-mid') + th('NR after', 'col-num c-mid'),
        shown.map((row) => {
          const event = eventsById.get(row.event);
          const result = (entry) => (entry ? esc(formatResult(entry.value, event.format, row.kind)) : '');
          const moved = row.fell && event.format !== 'multi';
          const change = moved ? describeChange(row.after.value, row.before.value, event.format, row.kind) : null;
          return `<tr>${eventCell(event, row.kind)}${td(result(row.before), 'col-num')}${td(result(row.after), 'col-num')}`
            + td(change ? esc(change.text) : '', 'c-mid')
            + td(moved ? esc(improvedText(improved(row.before.value, row.after.value))) : '', 'col-num')
            + td(number(counts.get(`${row.event} ${row.kind}`) || 0), 'col-num c-mid')
            + rank(row, 'wb', 'col-num c-mid') + rank(row, 'wa', 'col-num') + rank(row, 'nb', 'col-num c-mid') + rank(row, 'na', 'col-num c-mid') + '</tr>';
        }).join(''))
        + keyHtml(['Before: the best before the year', '%: the improvement as a part of the old result',
          ...(shown.some((row) => !row.competed) ? ['Events without a round this year keep their result and can lose places'] : [])])
        + (countries[0] !== countries[1] && shown.some((row) => row.before !== null)
          ? `<p class="notice">NR before: ${esc(countryName(meta, countries[0]))}. NR after: ${esc(countryName(meta, countries[1]))}.</p>` : '')
        + '<div id="year-ranks-notes"></div>'
        + (thin && jobs.length ? '<p id="year-ranks-line"><button type="button" id="year-ranks-go" class="btn">Show ranks</button> '
          + `<span class="notice">Downloads ${(bytes / 1e6).toFixed(1)} MB.</span></p>` : '');
    }
    if (thin && firsts > 0) bests += lineHtml(`First results in ${plural(firsts, 'event')}.`);
    section('bests', bests);

    if (thin) {
      // The short form: every round of the year with the key the profile has for them, and where it was held in one sentence.
      const { table, chars, dropped } = visitsParts({ eventsById }, held, '', solves);
      section('rounds', table ? `${table}${roundsKey(dropped)}` : '');
      if (table) $('year-rounds-body').querySelector('table').style.setProperty('--solve-ch', String(chars));
      const where = [...places.cities.map((city) => `${city.city}, ${city.countryName}`),
        ...places.countries.filter((country) => !places.cities.some((city) => city.country === country.id)).map((country) => country.name)];
      section('places', where.length ? lineHtml(`Competed in ${esc(listed(where))}.`) : '');
    } else {
      drawEvents(visits, solves, tally);
      drawCompetitions(visits);
      drawPlaces(places, held);
      drawChartOf(visits, tally);
    }

    // 5. What comes with further files, each on its own.
    if (!thin) {
      loadRanks(jobs, countries, mine);
    } else if (shown.length && jobs.length) {
      $('year-ranks-go').addEventListener('click', () => {
        $('year-ranks-line').remove();
        loadRanks(jobs, countries, mine);
      });
    }
    if (records.length) loadStood(records, mine);
    if (met) loadPeople({ thin, both, isNew: places.before, yearWords }, mine);
  }

  /** By event: what the year was in each of them. Without the solves their columns are left out. */
  function drawEvents(visits, solves, tally) {
    const times = solves ? timeIn(visits, span.from, span.to, meta.events) : null;
    const sizes = solves ? ROLLING_SIZES : [];
    const rows = meta.events.filter((event) => tally.byEvent.has(event.id)).map((event) => {
      const part = tally.byEvent.get(event.id);
      const line = solves && event.format !== 'multi' ? lineOf(visits, event.id, span.to) : null;
      return `<tr>${eventCell(event)}${td(number(part.competitions), 'col-num')}${td(number(part.rounds), 'col-num')}${td(number(part.finals), 'col-num c-mid')}`
        + td(number(sum(part.podiums)), 'col-num') + td(part.bestPlace > 0 ? nth(part.bestPlace) : '', 'col-num c-mid')
        + (solves ? td(number(part.solved), 'col-num') + td(number(part.dnf), 'col-num c-mid')
          + td(times && times.has(event.id) ? esc(formatResult(times.get(event.id), 'time', 'single')) : '', 'col-num') : '')
        + sizes.map((n) => td(line ? esc(formatResult(bestIn(line, n, span.from, span.to, scaleOf(event.format)).value, event.format, 'average')) : '', 'col-num c-mid')).join('')
        + '</tr>';
    }).join('');
    // "Competitions" in two lengths: with the short one the columns that a phone keeps fit it from 375 px on.
    section('events', tableHtml(th('Event', 'col-name') + th('<span class="h-wide">Competitions</span><span class="h-narrow">Comps</span>', 'col-num')
      + th('Rounds', 'col-num') + th('Finals', 'col-num c-mid')
      + th('Podiums', 'col-num') + th('Best place', 'col-num c-mid')
      + (solves ? th('Solves', 'col-num') + th('DNF', 'col-num c-mid') + th('Time', 'col-num') : '')
      + sizes.map((n) => th(`Ao${n}`, 'col-num c-mid')).join(''), rows)
      + keyHtml([['Best place: the place in the last round reached'],
        ...(solves ? ['Time: all solved attempts added up, head-to-head finals aside', ['Ao12, Ao50, Ao100: the best run that ended in the year']] : [])]));
  }

  /** Competitions: one row each, and how they followed each other. */
  function drawCompetitions(visits) {
    const rhythm = rhythmOf(visits, span.from, span.to);
    const said = [
      rhythm.most ? `Most personal bests: ${compHtml(rhythm.most.visit.competition)} with ${number(rhythm.most.pbs)}.` : '',
      rhythm.month ? `Busiest month: ${esc(formatMonth(rhythm.month.day))} with ${plural(rhythm.month.competitions, 'competition')}.` : '',
      rhythm.gap ? `Longest gap: ${plural(rhythm.gap.days, 'day')}, from ${esc(formatMonthDay(rhythm.gap.from))} to ${esc(formatMonthDay(rhythm.gap.to))}.` : '',
    ].filter(Boolean);
    section('competitions', tableHtml(th('Date') + th('Competition') + th('City', 'c-mid') + th('Rounds', 'col-num') + th('Podiums', 'col-num c-mid')
      + th('Personal bests', 'col-num wrap-cell') + th('Records', 'col-num c-mid'),
    competitionsIn(visits, span.from, span.to).map((row) => {
      const { competition } = row.visit;
      return `<tr>${td(esc(formatRange(competition.start, competition.end)))}${td(compHtml(competition), 'wrap-cell')}${td(esc(competition.city), 'c-mid wrap-cell')}`
        + `${td(number(row.rounds), 'col-num')}${td(number(row.podiums), 'col-num c-mid')}${td(number(row.pbs), 'col-num')}${td(number(row.records), 'col-num c-mid')}</tr>`;
    }).join('')) + (said.length ? lineHtml(said.join(' ')) : ''));
  }

  /** Places: the countries and the cities of the year. `held` are its competitions. */
  function drawPlaces(places, held) {
    const fresh = (row) => (places.before ? td(row.isNew ? 'Yes' : '') : '');
    const head = places.before ? th('New') : '';
    section('places', (places.countries.length ? tableHtml(th('Country') + th('Competitions', 'col-num') + head,
      places.countries.map((row) => `<tr>${td(esc(row.name))}${td(number(row.competitions), 'col-num')}${fresh(row)}</tr>`).join(''), 'mini-table') : '')
      + (places.cities.length ? tableHtml(th('City') + th('Country', 'c-mid') + th('Competitions', 'col-num') + head,
        places.cities.map((row) => `<tr>${td(esc(row.city))}${td(esc(row.countryName), 'c-mid')}${td(number(row.competitions), 'col-num')}${fresh(row)}</tr>`).join(''),
        'mini-table') : '')
      + (held.some((visit) => !real(visit.competition.country)) ? '<p class="notice year-under">Competitions held in several countries at once are not counted here.</p>' : ''));
  }

  /**
   * One event through the year: the best average and the best single of each competition. Only for an event with
   * a successful result at three competitions or more: fewer make no line. Not for Multi-Blind: a result there
   * is cubes and a time, not one value on an axis.
   */
  function drawChartOf(visits, tally) {
    const lines = meta.events.filter((event) => event.format !== 'multi' && tally.byEvent.has(event.id))
      .map((event) => ({ event, line: eventLine(visits, span.from, span.to, event.id) })).filter((item) => item.line.length >= 3);
    if (lines.length === 0) return;
    section('chart', '<div class="stat-controls"><div class="field"><label class="field-label" for="year-chart-event">Event</label>'
      + '<select id="year-chart-event"></select></div></div><div id="year-plot" class="plot"></div>'
      + '<p class="notice">Each competition’s best average and best single. Only events with a successful result at three or more competitions are listed. '
      + 'Multi-Blind is not listed.</p>');
    const select = $('year-chart-event');
    const most = lines.reduce((best, item) => (tally.byEvent.get(item.event.id).rounds > tally.byEvent.get(best.event.id).rounds ? item : best));
    fillSelect(select, lines.map((item) => [item.event.id, item.event.name]), most.event.id);
    const plot = () => {
      const { event, line } = lines.find((item) => item.event.id === select.value);
      const time = event.format === 'time';
      // Seconds, or moves: a single of Fewest Moves is a whole number of them, an average has two decimals.
      const points = (kind) => line.map((point) => [point.day, point[kind] === null ? null : time || kind === 'average' ? point[kind] / 100 : point[kind]]);
      drawChart($('year-plot'), {
        series: [{ name: 'Average', points: points('average') }, { name: 'Single', points: points('single') }],
        from: span.from, until: span.to, legend: true, yPad: 0.04,
        yFormat: time ? (seconds) => formatResult(Math.round(seconds * 100), 'time', 'single') : (moves) => (Number.isInteger(moves) ? String(moves) : moves.toFixed(2)),
        ...(time ? { yTicks: roundTimes } : {}),
        label: `${event.name} in ${year}${upTo}: each competition’s best average and best single`,
      });
    };
    select.addEventListener('change', plot);
    plot();
  }

  // ───────────────────────── 5. what further files say ─────────────────────────

  /**
   * The ranks of the personal bests: in the world and in the country represented, on the last day before the year
   * and on its last day. `rows` are the rows of the table whose event has such a file, `countries` the two countries.
   */
  async function loadRanks(rows, countries, mine) {
    const regions = countries.map((id) => (meta.countries[id] ? meta.countries[id][1] : ''));
    const days = [span.from - 1, span.to];
    const failed = new Set();   // the events with a file that did not come
    let next = 0;
    const work = async () => {
      while (next < rows.length) {
        const row = rows[next++];
        let file;
        try {
          file = await loadEveryone(row.event, row.kind);
        } catch {
          failed.add(row.event);
          continue;
        }
        if (mine !== run) return;
        const rankIn = (key, day, entry) => {
          if (!key || !entry) return null;
          if (!file.members.has(key)) file.members.set(key, membersOf(file.everyone, meta, key));
          const place = placeOf(file.everyone, file.members.get(key), day, entry.value);
          return { rank: place.better + 1, total: place.total };
        };
        [['wb', 'world', 0, row.before], ['wa', 'world', 1, row.after], ['nb', regions[0], 0, row.before], ['na', regions[1], 1, row.after]]
          .forEach(([column, key, at, entry]) => ranks.set(`${row.event} ${row.kind} ${column}`, rankIn(key, days[at], entry)));
        writeRanks();
      }
    };
    await Promise.all(Array.from({ length: WORKERS }, work));
    if (mine !== run) return;
    for (const id of failed) {
      const line = noticeLine();
      showFailure(line, `Could not load the ranks of ${eventsById.get(id).name}.`, () => {
        line.remove();
        loadRanks(rows.filter((row) => row.event === id), countries, mine);
      });
      $('year-ranks-notes').append(line);
    }
  }

  /** How long each record of the year stood, from the record history of its event. */
  async function loadStood(records, mine) {
    const cells = () => Array.from($('year-records-body').querySelectorAll('[data-stood]'));
    try {
      const ids = Array.from(new Set(records.map((record) => record.event))).filter((id) => eventsById.get(id).records);
      const files = new Map(await Promise.all(ids.map(async (id) => [id, await loadRanking(id, 'records')])));
      if (mine !== run) return;
      const beaten = new Map();     // "event kind region" -> the times the record of the region was beaten
      const texts = records.map((record) => {
        const file = files.get(record.event);
        const country = meta.countries[countryAt(person, record.day)];
        const region = record.level === 'WR' ? 'world' : record.level === 'NR' ? (country ? country[1] : '')
          : Object.keys(RECORD_CODES).find((key) => RECORD_CODES[key] === record.marker);
        if (!file || !file[record.kind] || !region) return '';
        const key = `${record.event} ${record.kind} ${region}`;
        if (!beaten.has(key)) {
          const regionsOf = file.countries.map((id) => regionKeysOfCountry(meta, id));
          beaten.set(key, recordsBeaten(file[record.kind], regionsOf, (one) => one === region));
        }
        const fate = fateOf(beaten.get(key), record.day, record.value, span.to);
        return !fate ? '' : fate.state === 'stood' ? plural(fate.days, 'day') : fate.state === 'stands' ? 'Still stands' : 'Bettered the same day';
      });
      cells().forEach((cell, i) => {
        cell.textContent = texts[i];
      });
    } catch {
      if (mine !== run) return;
      for (const cell of cells()) cell.textContent = '';
      $('year-stood-note').innerHTML = '<p class="notice">Could not load how long the records stood.</p>';
    }
  }

  /**
   * The people met in the year, from the files of the statistics. `view` says what the page shows of them:
   * { thin, both, isNew, yearWords } - the short form, whether the numbers have the year before beside them, whether
   * somebody can be new (the person competed before the year), and the year as a sentence names it.
   */
  async function loadPeople(view, mine) {
    const row = () => $('year-met');
    try {
      const [index, competitions] = await Promise.all([load('stats/index'), load('competitions/index')]);
      if (index.rows !== meta.stats.rows) throw staleError();
      const hub = new Hub({ meta, index, competitions, fetchBytes: loadBytes });
      await hub.need(['names', 'visits']);
      if (mine !== run) return;
      const d = hub.at(span.to);
      const who = hub.numberOf(person.id);
      if (who < 0) {
        row()?.remove();
        return;
      }
      const met = metBy(d, who, span.from, span.to);
      if (row()) {
        row().children[1].textContent = number(met.people);
        if (view.both) row().children[2].textContent = number(metBy(d, who, span.before.from, span.before.to).people);
      }
      const sentence = `Met ${plural(met.people, 'person', 'people')} from ${plural(met.countries, 'country', 'countries')}.`;
      if (view.thin) {
        section('people', lineHtml(sentence));
        return;
      }
      const standing = standingIn(d, who, span.from, span.to);
      const others = `the ${number(standing.people)} people who competed in ${view.yearWords}`;
      section('people', lineHtml(`${sentence}${view.isNew ? ` ${were(met.fresh)} new.` : ''} ${were(met.again)} met more than once.`)
        + (met.most.length ? '<p class="notice">Met most often</p>'
          + tableHtml(th('Person', 'col-name') + th('Country') + th('Competitions', 'col-num') + (view.isNew ? th('New') : ''),
            met.most.map((item) => {
              const id = d.personId(item.person);
              return `<tr>${td(`<a class="person" data-id="${esc(id)}" href="${esc(recapUrl(id, year, span.to, meta.lastDay, share))}">${esc(splitName(d.personName(item.person))[0])}</a>`, 'col-name')}`
                + `${td(esc(d.countries[d.countryOf[item.person]].name))}${td(number(item.count), 'col-num')}${view.isNew ? td(item.fresh ? 'Yes' : '') : ''}</tr>`;
            }).join(''), 'mini-table')
          + (met.most.tied ? `<p class="notice year-under">${number(met.most.tied)} more are tied for the last place.</p>` : '') : '')
        + lineHtml(`${plural(standing.competitions, 'competition')}. ${standing.more > 0 ? `${number(standing.more)} of ${esc(others)}` : `Nobody of ${esc(others)}`} had more.`));
    } catch (error) {
      if (mine !== run) return;
      row()?.remove();
      section('people', `<p class="notice">${esc(error && error.stale ? error.message : `Could not load the people met (${reasonOf(error)}).`)}</p>`);
    }
  }

  // ───────────────────────── 3. the career ─────────────────────────

  const failure = noticeLine();     // where a career that did not come is told, with the button that asks again
  async function show() {
    const mine = ++run;
    failure.remove();
    $('year-solves').hidden = true;
    ranks.clear();
    for (const id of SECTIONS) section(id, '');
    note('Loading…');
    let career;
    try {
      career = await loadRounds(person.id, meta);
    } catch (error) {
      if (mine !== run) return;
      if (error && error.stale) {
        note(error.message);
        return;
      }
      note('');
      showFailure(failure, `Could not load the competitions (${reasonOf(error)}).`, show);
      $('year-solves').before(failure);
      return;
    }
    if (mine !== run) return;
    if (!career) {
      note('This copy of the data has no round lists.');
      return;
    }
    note('');
    draw(career, mine);
  }

  $('year-bests').addEventListener('click', (event) => {
    const button = event.target.closest('[data-ranks]');
    if (!button || (button.dataset.ranks === 'share') === share) return;
    share = !share;
    writeAddress();
    drawNav();
    $('year-profile').href = profileUrl();
    for (const one of $('year-bests').querySelectorAll('[data-ranks]')) one.setAttribute('aria-pressed', String((one.dataset.ranks === 'share') === share));
    writeRanks();
    for (const link of $('year-people-body').querySelectorAll('a[data-id]')) link.href = recapUrl(link.dataset.id, year, span.to, meta.lastDay, share);
  });
  let copied = 0;
  $('year-links').addEventListener('click', async (event) => {
    if (!event.target.closest('#year-copy')) return;
    const done = await copy(`${summary}\n${location.href}`, 'Copy this summary:');
    const line = $('year-copy-note');
    if (!line) return;
    clearTimeout(copied);
    line.textContent = done ? 'Summary copied.' : '';
    copied = setTimeout(() => {
      line.textContent = '';
    }, COPIED_MS);
  });

  await show();
});
