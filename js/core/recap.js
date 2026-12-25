// Cubing Time Machine – the arithmetic of the yearly recap (recap.html) and of the tables of a profile by event
// and by year: what somebody did in a span of days, worked out from their career. No DOM access;
// tests/recap.test.mjs tests it.
//
// `visits` is always a whole career as careerOf of js/core/history.js gives it: one visit per competition, the
// oldest first, every round with its marks for a personal best and a first result. A span is two days, both
// counted, and a competition lies in it when its last day does; -Infinity and Infinity leave an end open.
// `real(country id)` says whether a country is one of the countries of meta.json: a competition held in several
// countries at once is in none of them, and counts for no country and no city. One held in several cities of a
// country ("Multiple cities") counts for the country and for no city. `kind` is 'single' or 'average'.
// Every list comes in the order of the career, the single of a round before its average.

import { yearOf, startOfYear, addMonths, isoToDay, dayToISO } from './dates.js';
import { markerLevel, barriersOf } from './statlib.js';

export const THIN = 3;             // a year with fewer competitions is shown in the short form
export const HIGHLIGHTS = 8;       // the most highlights of a year

const KINDS = ['single', 'average'];
const MILESTONES = [10, 25, 50];   // the competitions that are a milestone, besides every hundredth

/** The last day of a year. */
const endOfYear = (year) => startOfYear(year + 1) - 1;

/** The first day of the month a day lies in. */
const startOfMonth = (day) => isoToDay(`${dayToISO(day).slice(0, 7)}-01`);

/** The visits of a career that lie in a span. */
const visitsIn = (visits, from, to) => visits.filter((visit) => visit.competition.end >= from && visit.competition.end <= to);

/** The city a competition names: none where it names none, or says that it was held in several ("Multiple cities"). */
const cityOf = (competition) => {
  const city = competition.city.trim();
  return /^multiple cities$/i.test(city) ? '' : city;
};

/** Whether a round is a podium: one of the first three places in a final, with a result (as podiumsOf of js/core/history.js). */
const isPodium = (round) => round.final && round.best > 0 && round.place >= 1 && round.place <= 3;

/**
 * The two results of a round, the single first: { kind, value, pb, first, marker }. A first result is told apart
 * from a personal best: `pb` is a result better than every earlier one, `first` one without an earlier one.
 */
const resultsOf = (round) => [
  { kind: 'single', value: round.best, pb: Boolean(round.singlePb && !round.singleFirst), first: Boolean(round.singleFirst), marker: round.singleRecord },
  { kind: 'average', value: round.average, pb: Boolean(round.averagePb && !round.averageFirst), first: Boolean(round.averageFirst), marker: round.averageRecord },
];

// ───────────────────────── the address and the span ─────────────────────────

/**
 * Read the query string of a recap ("?id=2012PARK03&year=2025&date=2025-06-30&ranks=share") into
 * { id, year, date, share }: the WCA id as the profiles read it, the year (null unless it is written with four
 * digits), the day the year is cut at (null for none) and whether ranks are shown as shares.
 */
export function readRecap(search) {
  const params = new URLSearchParams(search);
  const year = params.get('year') || '';
  return {
    id: (params.get('id') || '').trim().toUpperCase().slice(0, 20),
    year: /^\d{4}$/.test(year) ? Number(year) : null,
    date: isoToDay(params.get('date')),
    share: params.get('ranks') === 'share',
  };
}

/**
 * The address of a recap: of somebody's latest year, of a year, or of a year up to a day. The day is written only
 * where it cuts the year short: before 31 December and before `lastDay`, the last day of the data. `share` asks for
 * ranks as shares. The parts are joined by a plain "&": whoever puts the address into markup escapes it.
 */
export function recapUrl(id, year = null, date = null, lastDay = Infinity, share = false) {
  let url = `recap.html?id=${encodeURIComponent(id)}`;
  if (year !== null) {
    url += `&year=${year}`;
    if (date !== null && date < Math.min(endOfYear(year), lastDay)) url += `&date=${dayToISO(date)}`;
  }
  return share ? `${url}&ranks=share` : url;
}

/**
 * The span of a recap year: { year, from, to, whole, before: { from, to } }, or null for a year that begins after
 * `lastDay`. The year ends on 31 December, on `lastDay` or on `date` (null: no such day), whichever comes first,
 * and `whole` says whether that is 31 December. `before` is the year before it, which ends 12 months earlier.
 */
export function spanOf(year, date, lastDay) {
  const from = startOfYear(year);
  if (from > lastDay) return null;
  const end = endOfYear(year);
  const to = Math.min(end, lastDay, date === null ? end : Math.max(date, from));
  return { year, from, to, whole: to === end, before: { from: startOfYear(year - 1), to: addMonths(to, -12) } };
}

/**
 * The years somebody competed in by the end of a day: [{ year, competitions }], the oldest first. `days` are the
 * last days of their competitions, the oldest first (`competitions` of a profile).
 */
export function yearsOf(days, day) {
  const years = [];
  for (let i = 0; i < days.length && days[i] <= day; i++) {
    const year = yearOf(days[i]);
    const last = years[years.length - 1];
    if (last && last.year === year) last.competitions++;
    else years.push({ year, competitions: 1 });
  }
  return years;
}

/** The year of somebody's latest competition by the end of a day, and the year of that day when they had none by then. */
export function latestYear(days, day) {
  let count = 0;
  while (count < days.length && days[count] <= day) count++;
  return yearOf(count > 0 ? days[count - 1] : day);
}

// ───────────────────────── the numbers of a span ─────────────────────────

/** The numbers that are counted round by round, for a span and for every event in it. */
const counts = () => ({ rounds: 0, finals: 0, podiums: [0, 0, 0], pbs: 0, firsts: 0, records: { WR: 0, CR: 0, NR: 0 }, solved: 0, dnf: 0 });

/** One round, added to such numbers. */
function addRound(part, round) {
  part.rounds++;
  if (round.final) part.finals++;
  if (isPodium(round)) part.podiums[round.place - 1]++;
  for (const result of resultsOf(round)) {
    if (result.pb) part.pbs++;
    if (result.first) part.firsts++;
    if (result.marker) part.records[markerLevel(result.marker)]++;
  }
  if (round.attempts) {
    part.solved += round.solved;
    part.dnf += round.dnf;
  }
}

/**
 * What somebody did in a span, in numbers:
 *   { competitions, rounds, finals, events, countries, cities, podiums, pbs, firsts, records, solved, dnf,
 *     firstDay, lastDay, byEvent }
 *     events, countries, cities   how many different ones; a city counts with its country, and only where the
 *                                 competition names one
 *     podiums                     [first, second, third] places in finals with a result
 *     pbs, firsts                 personal bests and first results, singles and averages together
 *     records                     { WR, CR, NR }: the results the WCA marked as a record, by their level
 *     solved, dnf                 attempts that were solved and that were DNF; null when a round of the span comes
 *                                 without its attempts
 *     firstDay, lastDay           the last day of the first and of the last competition; null without one
 *     byEvent                     Map(event id -> { competitions, rounds, finals, podiums, bestPlace, pbs, firsts,
 *                                 records, solved, dnf }), the same for each event, where `bestPlace` is the best
 *                                 of the places in the last round reached at each competition, among those with
 *                                 a result (0 for none). Of two dual rounds that end with the final, the round
 *                                 the medal is won in counts as the last. Two dual rounds before a final cannot
 *                                 be told from other rounds here: their place is left out where the second of
 *                                 them has no result
 */
export function tallyOf(visits, from, to, real) {
  const tally = { competitions: 0, ...counts(), events: 0, countries: 0, cities: 0, firstDay: null, lastDay: null, byEvent: new Map() };
  const countries = new Set();
  const cities = new Set();
  let solves = true;            // whether every round of the span came with its attempts
  for (const visit of visitsIn(visits, from, to)) {
    const { competition } = visit;
    tally.competitions++;
    if (tally.firstDay === null) tally.firstDay = competition.end;
    tally.lastDay = competition.end;
    if (real(competition.country)) {
      countries.add(competition.country);
      const city = cityOf(competition);
      if (city) cities.add(`${competition.country}\n${city}`);
    }
    const last = new Map();     // event -> the last round of it here; a round that medals are won in stays the last
    for (const round of visit.rounds) {
      if (!tally.byEvent.has(round.event)) tally.byEvent.set(round.event, { competitions: 0, ...counts(), bestPlace: 0 });
      const event = tally.byEvent.get(round.event);
      if (!last.has(round.event)) event.competitions++;
      if (round.final || !last.has(round.event) || !last.get(round.event).final) last.set(round.event, round);
      addRound(tally, round);
      addRound(event, round);
      if (!round.attempts) solves = false;
    }
    for (const round of last.values()) {
      const event = tally.byEvent.get(round.event);
      if (round.best > 0 && round.place > 0 && (event.bestPlace === 0 || round.place < event.bestPlace)) event.bestPlace = round.place;
    }
  }
  tally.events = tally.byEvent.size;
  tally.countries = countries.size;
  tally.cities = cities.size;
  if (!solves) for (const part of [tally, ...tally.byEvent.values()]) Object.assign(part, { solved: null, dnf: null });
  return tally;
}

/**
 * The same numbers year by year, for every year with a competition by the end of a day: [{ year, from, to, tally }],
 * the newest first. The year of that day ends with it.
 */
export function yearRows(visits, day, real) {
  const years = new Set();
  for (const visit of visits) if (visit.competition.end <= day) years.add(yearOf(visit.competition.end));
  return Array.from(years).sort((x, y) => y - x).map((year) => {
    const from = startOfYear(year);
    const to = Math.min(endOfYear(year), day);
    return { year, from, to, tally: tallyOf(visits, from, to, real) };
  });
}

/** The numbers of every competition of a span: [{ visit, rounds, podiums, pbs, firsts, records }], each a count. */
export function competitionsIn(visits, from, to) {
  return visitsIn(visits, from, to).map((visit) => {
    const part = counts();
    for (const round of visit.rounds) addRound(part, round);
    return {
      visit, rounds: part.rounds, podiums: part.podiums[0] + part.podiums[1] + part.podiums[2], pbs: part.pbs, firsts: part.firsts,
      records: part.records.WR + part.records.CR + part.records.NR,
    };
  });
}

/**
 * How the competitions of a span followed each other: { most, month, gap }, each null where there is none.
 *   most    { visit, pbs }: the competition with the most personal bests, the first of equals
 *   month   { day, competitions }: the month with the most competitions (two at least), by its first day; the
 *           earliest of equals
 *   gap     { days, from, to }: the longest time without a competition, from the last day of one to the first day
 *           of the next; none where no day lies between two of them
 */
export function rhythmOf(visits, from, to) {
  const rows = competitionsIn(visits, from, to);
  let most = null;
  for (const { visit, pbs } of rows) if (pbs > (most ? most.pbs : 0)) most = { visit, pbs };
  const months = new Map();     // the first day of a month -> its competitions
  for (const { visit } of rows) {
    const day = startOfMonth(visit.competition.end);
    months.set(day, (months.get(day) || 0) + 1);
  }
  let month = null;
  for (const [day, competitions] of months) {
    if (competitions > 1 && (!month || competitions > month.competitions)) month = { day, competitions };
  }
  let gap = null;
  for (let i = 1; i < rows.length; i++) {
    const previous = rows[i - 1].visit.competition;
    const next = rows[i].visit.competition;
    const days = next.start - previous.end;
    if (days > 0 && (!gap || days > gap.days)) gap = { days, from: previous.end, to: next.start };
  }
  return { most, month, gap };
}

/**
 * Where somebody competed in a span: { before, countries, cities }.
 *   before      whether they had competed before the span
 *   countries   [{ id, name, competitions, isNew }]
 *   cities      [{ city, country, countryName, competitions, isNew }]
 * Both lists have the most competitions first, then go by name; `isNew` says that no competition before the span
 * was there.
 */
export function placesIn(visits, from, to, real) {
  const countries = new Map();  // country id -> its row
  const cities = new Map();     // country id and city -> its row
  const earlier = new Set();    // the keys of both maps that a competition before the span has
  let before = false;
  for (const { competition } of visits) {
    if (competition.end > to) continue;
    const early = competition.end < from;
    if (early) before = true;
    if (!real(competition.country)) continue;
    const { country, countryName } = competition;
    const city = cityOf(competition);
    const place = `${country}\n${city}`;
    if (early) {
      earlier.add(country).add(place);
      continue;
    }
    if (!countries.has(country)) countries.set(country, { id: country, name: countryName, competitions: 0, isNew: !earlier.has(country) });
    countries.get(country).competitions++;
    if (!city) continue;
    if (!cities.has(place)) cities.set(place, { city, country, countryName, competitions: 0, isNew: !earlier.has(place) });
    cities.get(place).competitions++;
  }
  const byName = (x, y) => x.localeCompare(y, 'en');
  return {
    before,
    countries: Array.from(countries.values()).sort((x, y) => y.competitions - x.competitions || byName(x.name, y.name)),
    cities: Array.from(cities.values()).sort((x, y) => y.competitions - x.competitions || byName(x.city, y.city) || byName(x.countryName, y.countryName)),
  };
}

/**
 * The time somebody spent solving in a span, per event: Map(event id -> hundredths of a second), every solved
 * attempt added up, for the events that are timed (`events` as meta.json lists them) and that had a round. A
 * head-to-head final adds nothing: its attempts are not all there. null when a round of the span comes without
 * its attempts.
 */
export function timeIn(visits, from, to, events) {
  const timed = new Set(events.filter((event) => event.format === 'time').map((event) => event.id));
  const sums = new Map();
  for (const visit of visitsIn(visits, from, to)) {
    for (const round of visit.rounds) {
      if (!round.attempts) return null;
      if (!timed.has(round.event)) continue;
      let sum = sums.get(round.event) || 0;
      if (!round.apart) for (const value of round.attempts) if (value > 0) sum += value;
      sums.set(round.event, sum);
    }
  }
  return sums;
}

/**
 * One event through a span: [{ day, visit, single, average }], the best single and the best average of every
 * competition with a round of it (null where it had none). A competition without either is left out.
 */
export function eventLine(visits, from, to, event) {
  const line = [];
  for (const visit of visitsIn(visits, from, to)) {
    let single = null;
    let average = null;
    for (const round of visit.rounds) {
      if (round.event !== event) continue;
      if (round.best > 0 && (single === null || round.best < single)) single = round.best;
      if (round.average > 0 && (average === null || round.average < average)) average = round.average;
    }
    if (single !== null || average !== null) line.push({ day: visit.competition.end, visit, single, average });
  }
  return line;
}

/** The competition a result is from: the first visit by the end of a day with a round of the event that has it as its single or average; null for none. */
export function setAt(visits, event, kind, value, day) {
  const has = (round) => round.event === event && (kind === 'single' ? round.best : round.average) === value;
  return visits.find((visit) => visit.competition.end <= day && visit.rounds.some(has)) || null;
}

// ───────────────────────── personal bests and records ─────────────────────────

/**
 * The personal bests of a span, first results aside: [{ day, visit, round, event, kind, value, previous }], where
 * `previous` is the best that stood until then.
 */
export function pbsIn(visits, from, to) {
  const found = [];
  const bests = new Map();      // event -> [the best single so far, the best average so far]; 0: none yet
  for (const visit of visits) {
    const day = visit.competition.end;
    if (day > to) continue;
    for (const round of visit.rounds) {
      if (!bests.has(round.event)) bests.set(round.event, [0, 0]);
      const best = bests.get(round.event);
      resultsOf(round).forEach((result, at) => {
        if (result.pb && day >= from) found.push({ day, visit, round, event: round.event, kind: result.kind, value: result.value, previous: best[at] });
        if (result.value > 0 && (best[at] === 0 || result.value < best[at])) best[at] = result.value;
      });
    }
  }
  return found;
}

/**
 * Where somebody's bests stood before a span and at its end: [{ event, kind, before, after, fell, competed }], one
 * row for every event of `eventIds` and kind that has a best by the end of the span, in that order.
 *   before, after   { day, value }: the best on the day before the span (null for none) and on its last day, each
 *                   with the day it was set
 *   fell            whether the best got better in the span; a first result is no such thing
 *   competed        whether the span has a round of the event
 */
export function progressOf(visits, from, to, eventIds) {
  const events = new Map();     // event -> { before, after, competed }, the bests as [single, average]
  for (const visit of visits) {
    const day = visit.competition.end;
    if (day > to) continue;
    for (const round of visit.rounds) {
      if (!events.has(round.event)) events.set(round.event, { before: [null, null], after: [null, null], competed: false });
      const event = events.get(round.event);
      if (day >= from) event.competed = true;
      [round.best, round.average].forEach((value, at) => {
        if (!(value > 0) || (event.after[at] !== null && value >= event.after[at].value)) return;
        event.after[at] = { day, value };
        if (day < from) event.before[at] = { day, value };
      });
    }
  }
  const rows = [];
  for (const id of eventIds) {
    const event = events.get(id);
    if (!event) continue;
    KINDS.forEach((kind, at) => {
      const before = event.before[at];
      const after = event.after[at];
      if (after) rows.push({ event: id, kind, before, after, fell: before !== null && after.value < before.value, competed: event.competed });
    });
  }
  return rows;
}

/**
 * The records of a span: one entry for every result the WCA marked as one,
 * [{ day, visit, round, event, kind, value, marker, level }]; `level` is "WR", "CR" or "NR" (markerLevel).
 */
export function recordsIn(visits, from, to) {
  const found = [];
  for (const visit of visitsIn(visits, from, to)) {
    for (const round of visit.rounds) {
      for (const { kind, value, marker } of resultsOf(round)) {
        if (marker) found.push({ day: visit.competition.end, visit, round, event: round.event, kind, value, marker, level: markerLevel(marker) });
      }
    }
  }
  return found;
}

/**
 * What became of a record that was set on a day with a value, by the end of the day `to`. `beaten` are the times the
 * record of its region was beaten, in order (recordsBeaten of js/core/statlib.js for that region alone).
 *   { state: 'stood', days, until }   it stood for so many days, until the day it was beaten
 *   { state: 'stands', days }         it still stands, after so many days
 *   { state: 'same' }                 a better result of the same day took its place
 *   null                              the list does not have it as the record of that day
 */
export function fateOf(beaten, day, value, to) {
  let at = -1;
  while (at + 1 < beaten.length && beaten[at + 1].day <= day) at++;
  if (at < 0) return null;
  const entry = beaten[at];
  if (entry.value === value) {
    const next = beaten[at + 1];
    return next && next.day <= to ? { state: 'stood', days: next.day - day, until: next.day } : { state: 'stands', days: to - day };
  }
  return entry.day === day && entry.value < value ? { state: 'same' } : null;
}

// ───────────────────────── highlights ─────────────────────────

/**
 * What stands out in a span: the first HIGHLIGHTS of these items, which come in this order.
 *   { what: 'debut', visit }                 the first competition ever
 *   { what: 'win', visit, round }            the first win ever, then the first podium and the first final:
 *   { what: 'podium', visit, round }         a round is named once, as the first of the three that it is
 *   { what: 'final', visit, round }
 *   { what: 'milestone', count, visit }      the highest of the 10th, 25th, 50th and every 100th competition
 *   { what: 'events', events }               the ids of the events with their first round in the span, and
 *   { what: 'countries', countries }         [{ id, name }] of the countries (those of `real`) with their first
 *                                            competition in it, both in the order they came - only for somebody
 *                                            who had competed before the span
 *   { what: 'barrier', event, kind, barrier, day }
 *                                            the lowest round barrier a time went under, for every timed event of
 *                                            `events` (as meta.json lists them), its single before its average
 * `bests` are the bests of the profile: { event id: [singles, averages] }, each as day, value, day, value, ...
 */
export function highlightsOf(visits, bests, from, to, real, events) {
  const found = [];
  const inSpan = (visit) => visit.competition.end >= from && visit.competition.end <= to;
  if (visits.length > 0 && inSpan(visits[0])) found.push({ what: 'debut', visit: visits[0] });

  const first = { win: null, podium: null, final: null };       // the first round ever of each, with its visit
  for (const visit of visits) {
    for (const round of visit.rounds) {
      if (!first.final && round.final) first.final = { visit, round };
      if (!first.podium && isPodium(round)) first.podium = { visit, round };
      if (!first.win && isPodium(round) && round.place === 1) first.win = { visit, round };
    }
    if (first.win) break;       // a win is a podium and a final as well
  }
  const named = new Set();
  for (const what of ['win', 'podium', 'final']) {
    const hit = first[what];
    if (!hit || !inSpan(hit.visit) || named.has(hit.round)) continue;
    named.add(hit.round);
    found.push({ what, visit: hit.visit, round: hit.round });
  }

  let milestone = null;
  visits.forEach((visit, at) => {
    const count = at + 1;
    if (inSpan(visit) && (MILESTONES.includes(count) || count % 100 === 0)) milestone = { what: 'milestone', count, visit };
  });
  if (milestone) found.push(milestone);

  if (visits.length > 0 && visits[0].competition.end < from) {
    const held = new Set();     // the events somebody has had a round in
    const visited = new Set();  // the countries they have competed in
    const eventIds = [];
    const countries = [];
    for (const visit of visits) {
      const { competition } = visit;
      for (const round of visit.rounds) {
        if (held.has(round.event)) continue;
        held.add(round.event);
        if (inSpan(visit)) eventIds.push(round.event);
      }
      if (!real(competition.country) || visited.has(competition.country)) continue;
      visited.add(competition.country);
      if (inSpan(visit)) countries.push({ id: competition.country, name: competition.countryName });
    }
    if (eventIds.length > 0) found.push({ what: 'events', events: eventIds });
    if (countries.length > 0) found.push({ what: 'countries', countries });
  }

  for (const event of events) {
    if (event.format !== 'time' || !Object.hasOwn(bests, event.id)) continue;
    KINDS.forEach((kind, at) => {
      let lowest = null;
      for (const entry of barriersOf(bests[event.id][at])) {
        if (entry.day >= from && entry.day <= to && (!lowest || entry.barrier < lowest.barrier)) lowest = entry;
      }
      if (lowest) found.push({ what: 'barrier', event: event.id, kind, barrier: lowest.barrier, day: lowest.day });
    });
  }
  return found.slice(0, HIGHLIGHTS);
}

// ───────────────────────── ranks and shares ─────────────────────────

/**
 * The rank a result had on the day it was set. `place` is what placeOf (js/core/lookup.js) says of it at the end of
 * that day, `held` the person's own best by then: a better result of their own from the same day is not ahead of it.
 */
export const ownRank = (place, value, held) => place.better + 1 - (held > 0 && held < value ? 1 : 0);

/**
 * A rank as a share of everybody ranked, rounded up: "2.4%" for the top 2.4 percent, in tenths below ten percent
 * and in whole percent from there on.
 */
export function shareText(rank, total) {
  if (!(rank > 0 && total > 0)) return '';
  const share = (100 * rank) / total;
  const tenths = Math.ceil(10 * share - 1e-9);
  return tenths < 100 ? `${(tenths / 10).toFixed(1)}%` : `${Math.min(100, Math.ceil(share - 1e-9))}%`;
}

/** By how much a result got better, as a part of the old one; null when one of the two is no result. */
export const improved = (before, after) => (before > 0 && after > 0 ? (before - after) / before : null);

/** Such a part as text: "23.2%", "under 0.1%" for one that small, '' for none. */
export function improvedText(fraction) {
  if (!Number.isFinite(fraction)) return '';
  const text = (100 * fraction).toFixed(1);
  return text === '0.0' || text === '-0.0' ? 'under 0.1%' : `${text}%`;
}
