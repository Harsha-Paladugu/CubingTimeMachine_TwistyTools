// Psych sheets as they were: who took part in a competition, and where each of them stood before it began.
//
// Pure functions, no DOM access, so the same module runs in the browser and in
// Node (see tests/psych.test.mjs).
//
// The official site prints a psych sheet for an upcoming competition: the people
// who have registered, ordered by their personal bests of today. The files read
// here hold the same for every competition of the past, the way it would have
// looked on the morning of its first day. On the sheet of an event are the
// people who took part in that event at that competition. Next to each of them
// stand the best single and the best average they had before the competition
// began, and the world rank each of the two had at that moment. "Before" means
// set at a competition that was over by the day before this one began: a result
// counts from the last day of its competition, as everywhere else on the site.
//
// data/competitions/index.json lists the competitions that have such a file:
//
//   { "schema": 2,
//     "events":       ["333", "222", ...],
//     "countries":    ["Argentina", "Brazil", ...],
//     "countryNames": ["Argentina", "Brazil", ...],
//     "ids": [...], "names": [...], "cities": [...], "country": [...],
//     "start": [...], "end": [...], "ev": [...], "people": [...] }
//
//   events        every event id of the site, in the site's order
//   countries     WCA country ids in ascending order (by code point); only countries a competition took place in
//   countryNames  parallel to "countries": the name of each, which is not always what the id says ("USA" is
//                 the United States). A competition can also take place in several countries at once, and the
//                 WCA has ids for that ("XE": several countries of Europe). Nobody represents such a country,
//                 so the countries of data/meta.json do not include it.
//   ids           the id of every competition, which is also the name of its file
//   names, cities, country, start, end, ev, people
//                 parallel to "ids": the name, the city, the country (a position in "countries"), the first and
//                 the last day (days since 1970-01-01), the events that have a sheet (a sum of powers of two:
//                 2^i stands for events[i]) and the number of people in the file
//   The competitions are ordered by first day, then by last day, then by id.
//
// data/competitions/<id>.json holds one competition:
//
//   { "schema": 2, "id": "WC2015", "name": "World Championship 2015", "city": "Sao Paulo",
//     "country": "Brazil", "countryName": "Brazil", "start": 16633, "end": 16635,
//     "countries": ["Australia", "Brazil", ...],
//     "persons": [["2009DOEJ01", "Jane Doe", 0], ...],
//     "events": [{ "id": "333", "p": [...], "s": [...], "sr": [...], "a": [...], "ar": [...], "f": [...] }, ...] }
//
//   country    the WCA id of the country the competition took place in; "countryName" is the name of that
//              country, so that a sheet can say where it was without the index
//   countries  the countries the people of the file represented at this competition, in ascending order
//   persons    everybody who took part, in ascending order of the WCA ids: [WCA id, name, position in "countries"]
//   events     one block per event that was held, with six lists of one number per person who took part in it:
//     p        the person, as a position in "persons"; in ascending order
//     s, sr    the best single before the competition and its world rank at that moment; both 0 without one
//     a, ar    the same for the best average
//     f        the place the person took at this competition; 0 when it is not known
//
// A result is the raw WCA value (centiseconds, moves, moves x 100 or the multi-blind code; formatResult in
// format.js prints it). A world rank is one more than the number of people who had a smaller best in that
// event at that moment, so people with equal bests share a rank.
//
// What is in here:
//   prepareIndex(raw)                         a parsed index.json, checked and ready for the functions below
//   prepareCompetition(raw)                   the same for a parsed competition file
//   sheetOf(competition, eventId, by)         the psych sheet of one event, ordered by "average" or by "single"
//   defaultOrder(eventId)                     the order a sheet starts in: "single" where the WCA ranks by single
//   searchCompetitions(index, query, limit)   the competitions that match what somebody typed, the best match first
//   positionOf(index, id)                     where a competition stands in the index; -1 when it is not there
//   isCompetitionId(text)                     whether a text can be a competition id, and with that a file name
//   referenceDay(competition)                 the day the sheets of a competition look back from
//   summaryOf(rows)                           the numbers for a line above a sheet: people, countries, people without a result

import { SUPPORTED_SCHEMA } from './engine.js';

// Results, ranks and places are kept in 32-bit arrays. The largest value there is, an old-style
// multi-blind result, stays below 2,000,000,000.
const LIMIT = 2 ** 31 - 1;
// Stands in for a result that is not there when two people are compared: larger than any result.
const NONE = LIMIT + 1;
// A Date reaches 100,000,000 days to either side of 1970-01-01. Every day of a file has to lie in
// between, so that the page can print it - and so does the day before a competition, which is
// the day its sheets look back from.
const MAX_DAY = 100000000;

// An id is used as a file name as it is. The build script therefore writes no file for an id with
// anything but ASCII letters and digits in it, nor for one that Windows reserves for a device.
const FILE_NAME = /^[A-Za-z0-9]+$/;
const DEVICE_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

const EVENTS_RANKED_BY_SINGLE = new Set(['333bf', '444bf', '555bf', '333mbf', '333mbo']);

/** A value from a file as it may appear in an error message: short, and without running any code of the value. */
function show(value) {
  if (typeof value === 'string') return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}...` : value);
  if (typeof value === 'number' || typeof value === 'boolean' || value == null) return String(value);
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

/**
 * Compares two texts by code point: negative when `a` sorts first, 0 when they are equal.
 * That is the order the build script sorts in. JavaScript's own < compares UTF-16 units, which
 * puts the characters beyond U+FFFF before those from U+E000 to U+FFFF.
 */
function compareCodePoints(a, b) {
  for (let i = 0; i < a.length && i < b.length; i++) {
    // Up to here the texts are the same, so a character begins here in both of them (or in neither,
    // and then they agree here as well): where they first differ, the two characters decide.
    const x = a.codePointAt(i);
    const y = b.codePointAt(i);
    if (x !== y) return x - y;
  }
  return a.length - b.length;
}

/** Whether a number of a file is a result, a rank or a place: a whole number from 0 on that fits into 32 bits. */
const isCount = (value) => Number.isInteger(value) && value >= 0 && value <= LIMIT;

/** Whether a number of a file is a day that the page can print. */
const isDay = (value) => Number.isInteger(value) && value >= -MAX_DAY && value <= MAX_DAY;

/**
 * Whether a text can be the id of a competition. An id is the name of a file, so this is the check
 * for an id that comes out of an address or from anywhere else outside the data, before it is put
 * into the path of a file: ASCII letters and digits only, and not a name that Windows reserves.
 */
export function isCompetitionId(text) {
  return typeof text === 'string' && FILE_NAME.test(text) && !DEVICE_NAME.test(text);
}

/** The country ids of a file: texts in ascending order, none of them twice. `wrong` makes the error. */
function readCountries(countries, wrong) {
  const ids = [];
  const count = countries.length;
  for (let c = 0; c < count; c++) {
    const id = countries[c];
    if (typeof id !== 'string') throw wrong(`country ${c} has no id`);
    if (c > 0) {
      const order = compareCodePoints(ids[c - 1], id);
      if (order === 0) throw wrong(`country ${show(id)} is listed twice`);
      if (order > 0) throw wrong(`the countries are not in ascending order: ${show(id)} follows ${show(ids[c - 1])}`);
    }
    ids.push(id);
  }
  return ids;
}

// ---------- the index of competitions ----------

/**
 * The event ids that a sum of powers of two stands for, 2^i for events[i]; null when the number is
 * no such sum. Done with plain arithmetic: the operators for bits stop at 32 of them.
 */
function eventsOf(sum, events) {
  if (!Number.isSafeInteger(sum) || sum < 1) return null;
  const held = [];
  let rest = sum;
  for (let e = 0; rest > 0; e++) {
    if (e === events.length) return null;       // a power of two that no event stands behind
    if (rest % 2 === 1) held.push(events[e]);
    rest = Math.floor(rest / 2);
  }
  return held;
}

// Letters that carry no separate accent mark and therefore survive Unicode decomposition. Written
// as escapes on purpose: sharp s, ae, oe, o-slash, l-stroke, d-stroke, eth, thorn, h-stroke,
// dotless i, schwa, and the raised o and a of "1st" in Portuguese and Spanish.
const SPECIAL_LETTERS = {
  '\u00df': 'ss', '\u00e6': 'ae', '\u0153': 'oe', '\u00f8': 'o', '\u0142': 'l', '\u0111': 'd', '\u00f0': 'd',
  '\u00fe': 'th', '\u0127': 'h', '\u0131': 'i', '\u0259': 'e', '\u00ba': 'o', '\u00aa': 'a',
};
const SPECIAL_PATTERN = /[\u00df\u00e6\u0153\u00f8\u0142\u0111\u00f0\u00fe\u0127\u0131\u0259\u00ba\u00aa]/g;
const ACCENTS = /[\u0300-\u036f]/g;       // combining marks left over after decomposition
// What people leave out, put in or type in another shape: "Rubik's" and "Rubiks", "Xi'an" and
// "Xian", "O'ahu" with any of the marks that pass for an apostrophe (U+2019 and U+2018, the
// letters U+02BC and U+02BB, the grave and the acute accent), and the underscore that stands for
// an apostrophe in the country id "Cote d_Ivoire".
const APOSTROPHES = /['\u2019\u2018\u02bc\u02bb`\u00b4_]/g;
// Whatever is neither a letter nor a digit (nor a mark that belongs to a letter) stands between words.
const BETWEEN_WORDS = /[^\p{L}\p{N}\p{M}]+/gu;
// What a folded text looks like when nothing but ASCII is in it. Four names in five are in that
// form once they are in lower case and need none of the other steps. prepareIndex folds two texts
// for every competition, and looking for this form first makes it measurably quicker.
const FOLDED = /^[a-z0-9]+(?: [a-z0-9]+)*$/;

const MAX_QUERY = 200;            // four times the longest name there is; nobody types that much to find a competition

/**
 * A text as the search compares it, a name as much as what somebody typed: in lower case, without
 * accents and apostrophes, special letters spelled out (an l with a stroke becomes "l", a sharp s
 * "ss"), and its words separated by one space each, whatever stood between them.
 * Nothing in here asks for the language of the machine: the result is the same everywhere.
 */
function fold(text) {
  const lower = text.toLowerCase();
  if (FOLDED.test(lower)) return lower;
  return lower
    .normalize('NFD')
    .replace(ACCENTS, '')
    .replace(SPECIAL_PATTERN, (letter) => SPECIAL_LETTERS[letter])
    .replace(APOSTROPHES, '')
    .replace(BETWEEN_WORDS, ' ')
    .trim();
}

/**
 * The number of the first day of a year: 365 days for every year since 1970, and one more for
 * every leap year among them. A leap year is every fourth year, but of the years that end a
 * century only every fourth one; counted that way from the year 1, 477 of them lie before 1970.
 */
function firstDayOf(year) {
  const before = year - 1;
  return 365 * (year - 1970) + Math.floor(before / 4) - Math.floor(before / 100) + Math.floor(before / 400) - 477;
}

/**
 * The year a day lies in, by counting alone. No Date is asked, so no time zone can shift the
 * answer - and prepareIndex wants it for every competition, where a Date each would be felt.
 */
function yearOf(day) {
  // A year has 365.2425 days on average. Counting with that ends in the right year or in the one next to it.
  let year = 1970 + Math.floor(day / 365.2425);
  if (firstDayOf(year) > day) year -= 1;
  else if (firstDayOf(year + 1) <= day) year += 1;
  return year;
}

/**
 * Turn a parsed data/competitions/index.json into the list of competitions.
 * Throws when anything in the file is not as described at the top of this module; the message
 * says what. Keys it does not know are ignored, so that a later build may add some.
 * Returns
 *   count          how many competitions there are
 *   events         every event id of the site, in the site's order
 *   countries      the ids of the countries the competitions took place in, in ascending order
 *   countryNames   the names of those countries, in the same order
 *   competitions   one object per competition, in the order of the file (by first day, last day, id):
 *                  { id, name, city, country, countryName, start, end, people, events }
 *                    country      the WCA country id
 *                    countryName  the name of that country
 *                    start, end   the first and the last day (days since 1970-01-01)
 *                    people       how many people took part
 *                    events       the ids of the events that have a sheet, in the site's order
 *                  The list cannot be changed: searchCompetitions and positionOf return positions in it.
 *   positions      for positionOf: a Map from the id of a competition, in lower case, to its position
 *   texts          for searchCompetitions: per competition, the text that a query is compared with
 */
export function prepareIndex(raw) {
  const wrong = (problem) => new Error(`Competition index: ${problem}`);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw wrong('unexpected data file layout');
  // Every property is read once and every element once: whatever the checks below have seen is what is used.
  const { schema, events, countries, countryNames, ids, names, cities, country, start, end, ev, people } = raw;
  if (schema !== SUPPORTED_SCHEMA) throw wrong(`data schema ${show(schema)} is not supported (expected ${SUPPORTED_SCHEMA})`);
  const perCompetition = [['names', names], ['cities', cities], ['country', country], ['start', start], ['end', end],
    ['ev', ev], ['people', people]];
  const columns = [['events', events], ['countries', countries], ['countryNames', countryNames], ['ids', ids], ...perCompetition];
  for (const [name, column] of columns) {
    if (!Array.isArray(column)) throw wrong(`column ${name} is missing or not a list`);
  }
  const count = ids.length;
  for (const [name, column] of perCompetition) {
    const length = column.length;
    if (length !== count) throw wrong(`column ${name} has ${length} entries for ${count} competitions`);
  }

  const eventIds = [];
  const known = new Set();
  const eventCount = events.length;
  for (let e = 0; e < eventCount; e++) {
    const id = events[e];
    if (typeof id !== 'string' || id === '') throw wrong(`event ${e} has no id`);
    if (known.has(id)) throw wrong(`event ${show(id)} is listed twice`);
    known.add(id);
    eventIds.push(id);
  }
  const countryIds = readCountries(countries, wrong);
  const countryCount = countryIds.length;
  const nameCount = countryNames.length;
  if (nameCount !== countryCount) throw wrong(`column countryNames has ${nameCount} entries for ${countryCount} countries`);
  const namesOfCountries = [];
  for (let c = 0; c < countryCount; c++) {
    const name = countryNames[c];
    if (typeof name !== 'string' || name === '') throw wrong(`country ${show(countryIds[c])} has no name`);
    namesOfCountries.push(name);
  }
  // What the search knows of a country: its id and, where that says something else, its name on a
  // line of its own - "USA" and "United States", "Korea" and "Republic of Korea".
  const countryTexts = countryIds.map((id, c) => {
    const text = fold(id);
    const name = fold(namesOfCountries[c]);
    return name === text ? text : `${text}\n${name}`;
  });
  const hosts = new Uint8Array(countryCount);         // 1 for a country that some competition took place in

  const competitions = [];
  const positions = new Map();
  const texts = [];
  for (let i = 0; i < count; i++) {
    const id = ids[i];
    if (!isCompetitionId(id)) throw wrong(`entry ${i} has no usable competition id (${show(id)})`);
    // Two ids that differ in nothing but the case of their letters cannot both be a file on every system.
    const lower = id.toLowerCase();
    const twin = positions.get(lower);
    if (twin !== undefined) {
      const other = competitions[twin].id;
      if (other === id) throw wrong(`competition ${show(id)} is listed twice`);
      throw wrong(`competitions ${show(other)} and ${show(id)} differ only in the case of their letters`);
    }
    const name = names[i];
    if (typeof name !== 'string') throw wrong(`competition ${show(id)} has no name`);
    const city = cities[i];
    if (typeof city !== 'string') throw wrong(`competition ${show(id)} has no city`);
    const c = country[i];
    if (!Number.isInteger(c) || c < 0 || c >= countryCount) throw wrong(`competition ${show(id)} points at an unknown country`);
    const first = start[i];
    if (!isDay(first) || first === -MAX_DAY) throw wrong(`competition ${show(id)} has no valid first day`);
    const last = end[i];
    if (!isDay(last)) throw wrong(`competition ${show(id)} has no valid last day`);
    if (last < first) throw wrong(`competition ${show(id)} ends before it begins`);
    if (i > 0) {
      // By first day, then by last day, then by id. An id is made of ASCII characters, which < compares by code point.
      const above = competitions[i - 1];
      if ((first - above.start || last - above.end || (id < above.id ? -1 : 1)) < 0) {
        throw wrong(`the competitions are not in order: ${show(id)} follows ${show(above.id)}`);
      }
    }
    const held = eventsOf(ev[i], eventIds);
    if (held === null) throw wrong(`competition ${show(id)} has no valid list of events`);
    const size = people[i];
    if (!Number.isSafeInteger(size) || size < 1) throw wrong(`competition ${show(id)} has an invalid number of people`);

    hosts[c] = 1;
    positions.set(lower, i);
    competitions.push({
      id, name, city, country: countryIds[c], countryName: namesOfCountries[c], start: first, end: last, people: size, events: held,
    });
    // What a query is compared with, one line each: the id, the name, the city, the country, the years.
    // Joined in one go, which leaves a plain text behind that is quick to look through.
    const firstYear = yearOf(first);
    const lastYear = yearOf(last);
    const years = firstYear === lastYear ? `${firstYear}` : `${firstYear} ${lastYear}`;
    texts.push([lower, fold(name), fold(city), countryTexts[c], years].join('\n'));
  }
  for (let c = 0; c < countryCount; c++) {
    if (hosts[c] === 0) throw wrong(`country ${show(countryIds[c])} has no competition`);
  }
  return {
    count,
    events: eventIds,
    countries: countryIds,
    countryNames: namesOfCountries,
    competitions: Object.freeze(competitions),
    positions,
    texts,
  };
}

/** The index, after making sure that it is one that prepareIndex returned. */
function preparedIndex(index) {
  if (!index || !(index.positions instanceof Map) || !Array.isArray(index.texts) || !Array.isArray(index.competitions)) {
    throw new Error('This is not an index that prepareIndex returned');
  }
  return index;
}

/**
 * Where a competition stands in the index: its position in index.competitions, or -1 when the
 * index does not list that id. Ids are compared as they are spelled, capitals included.
 */
export function positionOf(index, id) {
  const { competitions, positions } = preparedIndex(index);
  if (typeof id !== 'string') return -1;
  const position = positions.get(id.toLowerCase());
  return position !== undefined && competitions[position].id === id ? position : -1;
}

/**
 * The words of what somebody typed, folded, each of them once; null when it is too long to be
 * looked at. Anything but a text has no words.
 */
function wordsOf(query) {
  if (typeof query !== 'string') return [];
  if (query.length > MAX_QUERY) return null;
  const folded = fold(query);
  return folded === '' ? [] : Array.from(new Set(folded.split(' ')));
}

const NEWLINE = 10;
const SPACE = 32;

/**
 * How well a word matches a competition, given the text that prepareIndex put together for it:
 *   0  the word is the whole id
 *   1  the id or the name begins with it
 *   2  another word of the name begins with it, or a word of the city, of the id or the name of the country, or a year
 *   3  it stands inside a word
 *  -1  it does not occur at all
 */
function matchOf(text, word) {
  let at = text.indexOf(word);
  if (at === -1) return -1;
  // The id is the first line of the text, the name the second.
  if (at === 0) return text.charCodeAt(word.length) === NEWLINE ? 0 : 1;
  for (; at !== -1; at = text.indexOf(word, at + 1)) {
    // The first place where the word begins a word decides. An id is one word, so the earliest such
    // place there is is the beginning of the name: when it is not this one, it is none after it either.
    const before = text.charCodeAt(at - 1);
    if (before === NEWLINE) return text.indexOf('\n') === at - 1 ? 1 : 2;
    if (before === SPACE) return 2;
  }
  return 3;
}

/**
 * The competitions that match what somebody typed.
 * Returns positions in index.competitions, the best match first, at most `limit` of them (all of
 * them when `limit` is left out).
 *
 * Capitals, accents and apostrophes make no difference, and words are whatever stands between
 * white space or punctuation. Every word of the query has to occur in the competition's name, id
 * or city, in the WCA id or the name of its country ("usa" and "united states" find the same
 * competitions), or in the year of its first or last day; it may be the beginning or the inside
 * of a word there. The order: a word that is the whole id counts most, then one that the id or
 * the name begins with, then one that another word begins with, then one inside a word - the
 * competition with the best matches over all words of the query comes first, and among equals
 * the newer one. A query without any word returns the newest competitions; one of more than 200
 * characters returns nothing.
 */
export function searchCompetitions(index, query, limit) {
  const { count, texts } = preparedIndex(index);
  let most = Infinity;
  if (limit !== undefined) most = typeof limit === 'number' ? Math.floor(limit) : 0;
  const found = [];
  const words = wordsOf(query);
  if (!(most >= 1) || words === null) return found;
  if (words.length === 0) {
    for (let position = count - 1; position >= 0 && found.length < most; position--) found.push(position);
    return found;
  }
  // One list per sum of what matchOf says for every word: the smaller the sum, the better the match.
  // The competitions are gone through from the newest to the oldest, which is the order inside each list.
  const lists = [];
  for (let sum = 0; sum <= 3 * words.length; sum++) lists.push([]);
  for (let position = count - 1; position >= 0; position--) {
    const text = texts[position];
    let sum = 0;
    for (const word of words) {
      const match = matchOf(text, word);
      if (match === -1) {
        sum = -1;
        break;
      }
      sum += match;
    }
    if (sum !== -1) lists[sum].push(position);
  }
  for (const list of lists) {
    for (const position of list) {
      if (found.length === most) return found;
      found.push(position);
    }
  }
  return found;
}

// ---------- one competition ----------

/**
 * What is wrong with a result of a file and its rank, as the end of a sentence; '' when nothing is.
 * `kind` is "single" or "average". A result and its rank are both there or both 0.
 */
function problemOf(value, rank, kind) {
  const result = kind === 'single' ? 'a single' : 'an average';
  if (!isCount(value)) return `has no valid ${kind}`;
  if (!isCount(rank)) return `has no valid rank for the ${kind}`;
  if (value !== 0 && rank === 0) return `has ${result} without a rank`;
  if (value === 0 && rank !== 0) return `has a rank without ${result}`;
  return '';
}

/**
 * Two entries of one sheet whose ranks cannot both be right, or null when the ranks fit together.
 * A world rank is one more than the number of people with a smaller best: people with the same
 * best have the same rank, and everybody with a larger best ranks behind all of them.
 */
function contradiction(values, ranks, n) {
  const order = [];
  for (let i = 0; i < n; i++) {
    if (values[i] > 0) order.push(i);
  }
  order.sort((x, y) => values[x] - values[y] || x - y);
  let first = 0;                // where the people begin who share the value of the entry in front
  for (let k = 1; k < order.length; k++) {
    const above = order[k - 1];
    const here = order[k];
    if (values[here] === values[above]) {
      if (ranks[here] !== ranks[above]) return [above, here];
    } else {
      if (ranks[here] < ranks[above] + (k - first)) return [above, here];
      first = k;
    }
  }
  return null;
}

/**
 * Turn a parsed data/competitions/<id>.json into the competition that sheetOf works on.
 * Throws when anything in the file is not as described at the top of this module; the message
 * names the competition and says what is wrong. Keys it does not know are ignored, so that a
 * later build may add some. Whoever asked for the file of one id compares that id with the `id`
 * returned: the file says which competition it is, not the address it came from.
 * Returns
 *   id, name, city   as in the file
 *   country          the WCA country id of the country the competition took place in
 *   countryName      the name of that country
 *   start, end       the first and the last day (days since 1970-01-01)
 *   countries        the ids of the countries its people represented, in ascending order
 *   persons          everybody who took part, in ascending order of the WCA ids: { id, name, country },
 *                    `country` being the WCA country id of the country they represented here.
 *                    Neither the list nor a person can be changed: the rows of every sheet share them.
 *   events           the ids of the events that have a sheet, in the order of the file (the site's order)
 *   sheets           for sheetOf: a Map from an event id to the columns of its sheet, { n, p, s, sr, a, ar, f } -
 *                    the number of people on it and, as typed arrays of that length, the lists of the file
 */
export function prepareCompetition(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Competition file: unexpected data file layout');
  // Every property is read once and every element once: whatever the checks below have seen is what is used.
  const { schema, id, name, city, country, countryName, start, end, countries, persons, events } = raw;
  const named = isCompetitionId(id);
  const label = named ? `Competition ${id.length > 40 ? `${id.slice(0, 40)}...` : id}` : 'Competition file';
  const wrong = (problem) => new Error(`${label}: ${problem}`);
  if (schema !== SUPPORTED_SCHEMA) throw wrong(`data schema ${show(schema)} is not supported (expected ${SUPPORTED_SCHEMA})`);
  if (!named) throw wrong(`no usable competition id (${show(id)})`);
  if (typeof name !== 'string') throw wrong('the name is missing');
  if (typeof city !== 'string') throw wrong('the city is missing');
  if (typeof country !== 'string') throw wrong('the country is missing');
  if (typeof countryName !== 'string' || countryName === '') throw wrong('the name of the country is missing');
  if (!isDay(start) || start === -MAX_DAY) throw wrong('no valid first day');
  if (!isDay(end)) throw wrong('no valid last day');
  if (end < start) throw wrong('it ends before it begins');
  for (const [key, column] of [['countries', countries], ['persons', persons], ['events', events]]) {
    if (!Array.isArray(column)) throw wrong(`column ${key} is missing or not a list`);
  }

  const countryIds = readCountries(countries, wrong);
  const represented = new Uint8Array(countryIds.length);       // 1 for a country that somebody stands for
  const people = [];
  const personCount = persons.length;
  if (personCount === 0) throw wrong('nobody took part');
  for (let i = 0; i < personCount; i++) {
    const entry = persons[i];
    if (!Array.isArray(entry) || entry.length !== 3) throw wrong(`person ${i} is not an id, a name and a country`);
    const personId = entry[0];
    if (typeof personId !== 'string' || personId === '') throw wrong(`person ${i} has no id`);
    if (i > 0) {
      const order = compareCodePoints(people[i - 1].id, personId);
      if (order === 0) throw wrong(`person ${show(personId)} is listed twice`);
      if (order > 0) throw wrong(`the persons are not in ascending order: ${show(personId)} follows ${show(people[i - 1].id)}`);
    }
    const personName = entry[1];
    if (typeof personName !== 'string') throw wrong(`person ${show(personId)} has no name`);
    const c = entry[2];
    if (!Number.isInteger(c) || c < 0 || c >= countryIds.length) throw wrong(`person ${show(personId)} points at an unknown country`);
    represented[c] = 1;
    people.push(Object.freeze({ id: personId, name: personName, country: countryIds[c] }));
  }
  for (let c = 0; c < countryIds.length; c++) {
    if (represented[c] === 0) throw wrong(`nobody stands for country ${show(countryIds[c])}`);
  }

  const eventIds = [];
  const sheets = new Map();
  const onSheet = new Uint8Array(personCount);        // 1 for a person who is on the sheet of some event
  const eventCount = events.length;
  if (eventCount === 0) throw wrong('no event was held');
  for (let e = 0; e < eventCount; e++) {
    const block = events[e];
    if (!block || typeof block !== 'object' || Array.isArray(block)) throw wrong(`event ${e} is not a block of columns`);
    const { id: eventId, p, s, sr, a, ar, f } = block;
    if (typeof eventId !== 'string' || eventId === '') throw wrong(`event ${e} has no id`);
    if (sheets.has(eventId)) throw wrong(`event ${show(eventId)} is listed twice`);
    const of = `of event ${show(eventId)}`;
    const columns = [['p', p], ['s', s], ['sr', sr], ['a', a], ['ar', ar], ['f', f]];
    for (const [key, column] of columns) {
      if (!Array.isArray(column)) throw wrong(`column ${key} ${of} is missing or not a list`);
    }
    // The lengths have to fit together before anything is set aside for them.
    const n = p.length;
    if (n === 0) throw wrong(`nobody is on the sheet ${of}`);
    if (n > personCount) throw wrong(`column p ${of} lists ${n} people, the file has ${personCount}`);
    for (const [key, column] of columns.slice(1)) {
      const length = column.length;
      if (length !== n) throw wrong(`column ${key} ${of} has ${length} numbers for ${n} people`);
    }
    const sheet = {
      n,
      p: new Int32Array(n),
      s: new Int32Array(n),
      sr: new Int32Array(n),
      a: new Int32Array(n),
      ar: new Int32Array(n),
      f: new Int32Array(n),
    };
    let before = -1;
    for (let i = 0; i < n; i++) {
      const person = p[i];
      if (!Number.isInteger(person) || person < 0 || person >= personCount) {
        throw wrong(`entry ${i} ${of} points at an unknown person`);
      }
      if (person <= before) throw wrong(`the people ${of} are not in ascending order (entry ${i})`);
      before = person;
      const single = s[i];
      const singleRank = sr[i];
      const average = a[i];
      const averageRank = ar[i];
      const problem = problemOf(single, singleRank, 'single') || problemOf(average, averageRank, 'average');
      if (problem !== '') throw wrong(`entry ${i} ${of} ${problem}`);
      const place = f[i];
      if (!isCount(place)) throw wrong(`entry ${i} ${of} has no valid place`);
      onSheet[person] = 1;
      sheet.p[i] = person;
      sheet.s[i] = single;
      sheet.sr[i] = singleRank;
      sheet.a[i] = average;
      sheet.ar[i] = averageRank;
      sheet.f[i] = place;
    }
    for (const [kind, values, ranks] of [['singles', sheet.s, sheet.sr], ['averages', sheet.a, sheet.ar]]) {
      const pair = contradiction(values, ranks, n);
      if (pair) throw wrong(`the ranks of the ${kind} ${of} contradict each other (entries ${pair[0]} and ${pair[1]})`);
    }
    eventIds.push(eventId);
    sheets.set(eventId, sheet);
  }
  for (let i = 0; i < personCount; i++) {
    if (onSheet[i] === 0) throw wrong(`person ${show(people[i].id)} is on no sheet`);
  }
  return {
    id,
    name,
    city,
    country,
    countryName,
    start,
    end,
    countries: countryIds,
    persons: Object.freeze(people),
    events: eventIds,
    sheets,
  };
}

/**
 * The day the sheets of a competition look back from: the day before it began. What counts on a
 * sheet is what stood in the rankings at the end of that day. Takes a competition as
 * prepareCompetition returns it, or one of index.competitions.
 */
export function referenceDay(competition) {
  return competition.start - 1;
}

/** "single" for the events that the WCA ranks by single - the blindfolded ones -, "average" for every other event. */
export function defaultOrder(eventId) {
  return EVENTS_RANKED_BY_SINGLE.has(eventId) ? 'single' : 'average';
}

/**
 * The psych sheet of one event: a new list with one row per person who took part in it.
 * `by` is "average" or "single" and says which of the two results the sheet is ordered by.
 * An event that was not held at the competition has an empty sheet.
 * A row is { person, single, singleRank, average, averageRank, finished, seed, shared }:
 *   person                the entry of competition.persons: { id, name, country }
 *   single, singleRank    the best single before the competition and its world rank then; both 0 without one
 *   average, averageRank  the same for the best average
 *   finished              the place the person took at this competition; 0 when it is not known
 *   seed                  the place on this sheet, from 1 on; 0 for somebody with neither result
 *   shared                whether somebody else has the same seed
 * The order: first the people who have the result the sheet is ordered by, the best first; where
 * it is the same, the other result decides, and somebody without one comes after those who have
 * one. Then the people who have only the other result, the best first. Then the people with
 * neither. Whoever is still level is ordered by name and then by WCA id, both by code point.
 * The seed is the position in that order, counted from 1. Two people have the same seed only
 * when both of their results are the same; the seed after theirs is the one it would be without
 * them sharing, so that 1, 2, 2, 4 follow each other.
 */
export function sheetOf(competition, eventId, by) {
  if (by !== 'average' && by !== 'single') throw new Error(`Unexpected order ${show(by)} (expected "average" or "single")`);
  if (!competition || !(competition.sheets instanceof Map) || !Array.isArray(competition.persons)) {
    throw new Error('This is not a competition that prepareCompetition returned');
  }
  const sheet = competition.sheets.get(eventId);
  if (!sheet) return [];
  const { n, p, s, sr, a, ar, f } = sheet;
  const persons = competition.persons;
  const first = by === 'average' ? a : s;
  const second = by === 'average' ? s : a;
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  // A missing result is 0 in the columns and counts as larger than any result here. That alone puts the
  // three groups behind each other: with the first result, with the second one only, with neither.
  order.sort((x, y) => (first[x] || NONE) - (first[y] || NONE)
    || (second[x] || NONE) - (second[y] || NONE)
    || compareCodePoints(persons[p[x]].name, persons[p[y]].name)
    || compareCodePoints(persons[p[x]].id, persons[p[y]].id));

  const rows = [];
  for (let k = 0; k < n; k++) {
    const i = order[k];
    const row = {
      person: persons[p[i]],
      single: s[i],
      singleRank: sr[i],
      average: a[i],
      averageRank: ar[i],
      finished: f[i],
      seed: 0,
      shared: false,
    };
    if (row.single !== 0 || row.average !== 0) {
      row.seed = k + 1;
      const above = rows[k - 1];
      if (k > 0 && above.single === row.single && above.average === row.average) {
        row.seed = above.seed;
        row.shared = true;
        above.shared = true;
      }
    }
    rows.push(row);
  }
  return rows;
}

/**
 * The numbers for a line above a sheet. Takes the rows that sheetOf returned and returns
 *   people          how many people are on the sheet
 *   countries       how many countries they stand for
 *   withoutResult   how many of them had neither a single nor an average in this event before the competition
 */
export function summaryOf(rows) {
  const countries = new Set();
  let withoutResult = 0;
  for (const row of rows) {
    countries.add(row.person.country);
    if (row.single === 0 && row.average === 0) withoutResult++;
  }
  return { people: rows.length, countries: countries.size, withoutResult };
}
