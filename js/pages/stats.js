// Cubing Time Machine – all statistics (stats.html): the catalogue of every statistic, and any one of them
// (stats.html?id=<id>) worked out in the browser for the day, the region and the event that were chosen.
//
//   js/stats/index.js        the statistics there are; each is one object in a file of that folder
//   js/stats/data.js         the data a statistic is given: the results table up to the chosen day
//   js/stats/run.js          runs a statistic and says what a cell of its table reads
// This file is the page around them: the catalogue, the controls, the address and the table.

import {
  $, start, load, loadBytes, fillSelect, regionOptions, regionName, KINDS, dayField, readDay, params, writeParams, personLink, showTable, note,
  reasonOf, number, esc,
} from '../ui/kit.js';
import { Hub } from '../stats/data.js';
import { STATISTICS, GROUPS, PAGES, groupId, findStatistic, sourceLinks } from '../stats/index.js';
import { optionsOf, runStatistic, cellText, resultText, eventsOf, valuesOf, isMarked, DELEGATE_MARK, LIMITS } from '../stats/run.js';
import { isoToDay, dayToISO, formatLong, formatMedium } from '../core/dates.js';
import { fold } from '../core/text.js';

const NUMERIC = ['number', 'decimal', 'percent', 'days', 'result'];

// ───────────────────────── the catalogue ─────────────────────────

const statisticHref = (statistic) => `stats.html?id=${encodeURIComponent(statistic.id)}`;

function catalogue() {
  document.title = 'Cubing Time Machine – all statistics';
  const tools = PAGES.map((page) => ({ ...page, href: page.page }));
  const statistics = STATISTICS.map((statistic) => ({ ...statistic, href: statisticHref(statistic) }));
  const total = tools.length + statistics.length;
  const row = (entry) => `<li><a href="${esc(entry.href)}">${esc(entry.title)}</a> <span class="quiet">${esc(entry.about)}</span></li>`;
  // A block of the list: a heading with the number of its lines, the lines, and what may follow them.
  const block = (id, title, items, after = '') => (items.length === 0 ? '' : `<section aria-labelledby="${id}">`
    + `<h3 class="group-head" id="${id}">${esc(title)} <span class="group-count">${number(items.length)}</span></h3>`
    + `<ul class="stat-list">${items.map(row).join('')}</ul>${after}</section>`);
  const jump = (id, title, count) => `<li><a href="#${id}">${esc(title)}</a> <span class="group-count">${number(count)}</span></li>`;
  const draw = () => {
    const words = fold($('find').value).split(/\s+/).filter(Boolean);
    const has = (entry, subject) => words.every((word) => fold(`${entry.title} ${entry.about} ${subject}`).includes(word));
    const foundTools = tools.filter((tool) => has(tool, `tools ${tool.group}`));
    const found = statistics.filter((statistic) => has(statistic, statistic.group));
    const count = foundTools.length + found.length;
    // While a word is typed the list is what was found and nothing else.
    $('catalogue-count').textContent = words.length === 0 ? '' : count === 0 ? 'No matches.' : `${number(count)} of ${number(total)}`;
    $('catalogue-jump').hidden = words.length > 0;
    $('catalogue-list').innerHTML = block('group-tools', 'Tools', foundTools) + GROUPS.map((group) => {
      const related = words.length ? [] : tools.filter((tool) => tool.group === group);
      const also = related.length === 0 ? '' : `<p class="see-also">Related tools: ${related.map((tool) => (
        `<a href="${esc(tool.href)}">${esc(tool.title)}</a>`)).join(', ')}.</p>`;
      return block(groupId(group), group, found.filter((statistic) => statistic.group === group), also);
    }).join('');
  };
  $('catalogue-lead').textContent = `${number(statistics.length)} statistics and ${number(tools.length)} tools, each for any date since 1982.`;
  $('catalogue-jump').innerHTML = jump('group-tools', 'Tools', tools.length)
    + GROUPS.map((group) => jump(groupId(group), group, statistics.filter((statistic) => statistic.group === group).length)).join('');
  $('find').addEventListener('input', draw);
  $('catalogue').hidden = false;
  draw();
  // The address may name a subject (stats.html#group-records), which is on the page only now.
  const named = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  if (named) named.scrollIntoView();
}

// ───────────────────────── one statistic ─────────────────────────

const compLink = (d, comp, dated) => `<a href="psych.html?comp=${encodeURIComponent(d.comps.id[comp])}">${esc(d.comps.name[comp])}</a>`
  + (dated ? ` <span class="quiet">${esc(formatMedium(d.comps.end[comp]))}</span>` : '');
const who = (d, person) => personLink(d.personId(person), d.personName(person));
/** A delegate or an organizer, by the position of the name in their list: a link where the name is one competitor's and nobody else's. */
const named = (d, list, at) => (list.person[at] >= 0 ? who(d, list.person[at]) : esc(list.names[at]))
  + (isMarked(list, at) ? ` <span class="quiet" title="Has been the delegate of a competition">${DELEGATE_MARK}</span>` : '');

/** What a cell shows: names and competitions as links, the rest as run.js words it. `dated` adds its last day to a competition. */
function cell(d, column, row, o, dated) {
  const value = row[column.key];
  if (value === null || value === undefined) return '';
  switch (column.type) {
    case 'person': return who(d, value);
    case 'people': return value.map((person) => who(d, person)).join(', ');
    case 'comp': return compLink(d, value, dated);
    case 'comps': return value.map((comp) => compLink(d, comp, false)).join(', ');
    case 'result': return `<strong>${esc(cellText(d, column, row, o))}</strong>`;
    case 'delegate': case 'organizer': return named(d, d[`${column.type}s`], value);
    case 'delegates': case 'organizers': return value.map((at) => named(d, d[column.type], at)).join(', ');
    case 'results': return value.map((item) => `${who(d, item.person)} <span class="quiet">${esc(resultText(d, column, row, o, item.value))}</span>`).join(', ');
    default: return esc(cellText(d, column, row, o));
  }
}

function showRows({ d, rows, tied, columns }, o) {
  // Next to a person stands the country they stood for at their latest competition by the day.
  const shown = columns.flatMap((column) => (column.type === 'person' && column.country !== false
    ? [column, { key: column.key, label: 'Country', type: 'country of' }] : [column]));
  const ranked = rows.length > 0 && rows[0].rank !== undefined;
  const dated = !columns.some((column) => column.key === 'date');      // a list with a column for the date does not say it twice
  const pair = columns.filter((column) => column.type === 'comp').length > 1;     // two competitions side by side are wider than the page
  const css = (column) => (NUMERIC.includes(column.type) ? ' class="col-num"' : column.type === 'person' ? ' class="col-name"'
    : column.type === 'comp' && pair ? ' class="wrap-comp"'
    : ['people', 'results', 'comps', 'list', 'delegates', 'organizers'].includes(column.type) ? ' class="wrap-cell"' : '');
  const head = `<tr>${ranked ? '<th scope="col" class="col-rank">#</th>' : ''}${shown.map((column) => `<th scope="col"${css(column)}${column.title ? ` title="${esc(column.title)}"` : ''}>${esc(column.label)}</th>`).join('')}</tr>`;
  const body = rows.map((row) => `<tr>${ranked ? `<td class="col-rank">${number(row.rank)}</td>` : ''}${shown.map((column) => {
    if (column.type !== 'country of') return `<td${css(column)}>${cell(d, column, row, o, dated)}</td>`;
    const country = d.countryOf[row[column.key]];
    return `<td>${country >= 0 ? esc(d.countries[country].name) : ''}</td>`;
  }).join('')}</tr>`).join('');
  showTable(head, body);
  $('more').textContent = rows.length === 0 ? 'Nothing to list on this date.'
    : tied ? `${number(tied)} more are tied for the last place.` : '';
}

async function statisticPage(meta, statistic) {
  document.title = `Cubing Time Machine – ${statistic.title}`;
  $('results-title').textContent = statistic.title;
  $('lead').textContent = statistic.about;
  // The way back names the subject, and the others of the subject follow the list.
  $('trail-group').textContent = statistic.group;
  $('trail-group').href = `stats.html#${groupId(statistic.group)}`;
  const others = STATISTICS.filter((other) => other.group === statistic.group && other !== statistic);
  $('siblings').innerHTML = others.length === 0 ? '' : `More in <a href="stats.html#${groupId(statistic.group)}">${esc(statistic.group)}</a>: `
    + `${others.map((other) => `<a href="${esc(statisticHref(other))}">${esc(other.title)}</a>`).join(', ')}.`;
  $('about-list').innerHTML = (statistic.notes || []).map((line) => `<li>${esc(line)}</li>`).join('')
    + '<li>More on dates, regions and ties: <a href="about.html#counting">how results are counted</a>.</li>';
  // A site that has the statistic on several pages is named once, with a link to each of them.
  const sites = new Map();
  for (const [name, href] of sourceLinks(statistic.sources)) sites.set(name, [...(sites.get(name) || []), href]);
  const link = (href, label) => `<a href="${esc(href)}" rel="noopener">${esc(label)}</a>`;
  const pageName = (href) => href.slice(href.lastIndexOf('/') + 1).split('?')[0].replace(/[_-]+/g, ' ');
  const distinct = (names) => new Set(names).size === names.length;
  // Pages of one name are told apart by what differs in their addresses: "?type=single" and "?type=average".
  const queryNames = (hrefs) => {
    const queries = hrefs.map((href) => new URLSearchParams(href.split('?')[1] || ''));
    const key = [...queries[0].keys()].find((name) => queries.every((query) => query.get(name)) && distinct(queries.map((query) => query.get(name))));
    return key ? queries.map((query) => query.get(key)) : null;
  };
  const named = [...sites].map(([name, hrefs]) => {
    if (hrefs.length === 1) return link(hrefs[0], name);
    const names = hrefs.map(pageName);
    const labels = distinct(names) ? names : queryNames(hrefs) || hrefs.map((href, at) => String(at + 1));
    const pages = hrefs.map((href, at) => link(href, labels[at])).join(' / ');
    // A name that ends in brackets takes the pages into them: "cubing.com (for China: a / b)", not two pairs in a row.
    return name.endsWith(')') ? `${esc(name.slice(0, -1))}: ${pages})` : `${esc(name)} (${pages})`;
  });
  const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
  $('sources').innerHTML = sites.size === 0 ? '' : `Also on ${list}, for today’s results.`;
  $('statistic').hidden = false;

  let hub;
  try {
    const [index, competitions] = await Promise.all([load('stats/index'), load('competitions/index')]);
    hub = new Hub({ meta, index, competitions, fetchBytes: loadBytes });
  } catch (error) {
    note(`Could not load the statistics (${reasonOf(error)}).`);
    return;
  }

  // The controls this statistic has, set from the address so that a link opens the same view.
  const query = params();
  const asked = new Map(query);
  if (query.get('date')) asked.set('day', String(isoToDay(query.get('date'))));
  if (query.get('type')) asked.set('kind', query.get('type'));
  if (query.get('top')) asked.set('limit', query.get('top'));
  const first = optionsOf(statistic, asked, hub);
  const fields = [];              // [key of the option, id of its control]
  const field = (key, label, html) => {
    $('controls').insertAdjacentHTML('beforeend', `<div class="field"><label class="field-label" for="pick-${key}">${esc(label)}</label>${html}</div>`);
    fields.push(key);
    return $(`pick-${key}`);
  };
  const select = (key, label, options, value) => fillSelect(field(key, label, `<select id="pick-${key}"></select>`), options, String(value));
  const has = (name) => (statistic.options || []).includes(name);
  if (has('event')) {
    const events = eventsOf(statistic, hub.events).map((event) => [event.id, event.name]);
    select('event', 'Event', statistic.event && statistic.event.all ? [['all', statistic.event.all], ...events] : events, first.event);
  }
  if (has('kind')) select('kind', 'Result', KINDS, first.kind);
  const offered = (choice, o) => valuesOf(choice, hub, o).map(([value, label]) => [String(value), label]);
  for (const choice of statistic.choices || []) select(choice.key, choice.label, offered(choice, first), first[choice.key]);
  if (has('region')) select('region', 'Region', regionOptions(meta), first.region);
  dayField(field('day', 'Date', '<input id="pick-day" class="date-input" type="date" required>'), meta, first.day);
  select('limit', 'Rows', LIMITS.map((limit) => [String(limit), number(limit)]), first.limit);

  let token = 0;
  async function run() {
    const mine = ++token;
    const picked = new Map(fields.map((key) => [key, key === 'day' ? String(readDay($('pick-day')) ?? '') : $(`pick-${key}`).value]));
    const o = optionsOf(statistic, picked, hub);
    // What a choice offers may depend on the day: the years end with the year of the day.
    for (const choice of statistic.choices || []) {
      if (typeof choice.values === 'function') fillSelect($(`pick-${choice.key}`), offered(choice, o), String(o[choice.key]));
    }
    const { day, limit, region, kind, ...rest } = o;
    writeParams({ id: statistic.id, ...rest, type: kind, region: region === 'world' ? '' : region, date: day === hub.lastDay ? '' : dayToISO(day),
      top: limit === LIMITS[0] ? '' : limit });
    note('Loading…');
    try {
      const outcome = await runStatistic(hub, statistic, o);
      if (mine !== token) return;
      showRows(outcome, o);
      note(`${formatLong(day)}${has('region') && region !== 'world' ? `, ${regionName(meta, region)}` : ''}`);
    } catch (error) {
      if (mine !== token) return;
      showTable('', '');
      $('more').textContent = '';
      note(`Could not build this list (${reasonOf(error)}).`);
    }
  }
  for (const key of fields) {
    $(`pick-${key}`).addEventListener('change', () => {
      // A choice that follows another option starts over when that one changes: a barrier belongs to its event.
      for (const choice of statistic.choices || []) if (choice.follows === key) $(`pick-${choice.key}`).value = '';
      run();
    });
  }
  run();
}

start(async (meta) => {
  const statistic = findStatistic(params().get('id') || '');
  if (statistic) await statisticPage(meta, statistic);
  else catalogue();
});
