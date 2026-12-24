// Cubing Time Machine – competitor profiles: reads the files under data/persons and answers what a
// profile shows. scripts/person_profiles.py writes those files and describes them. No DOM access.

import { fold } from './text.js';

export const WCA_ID = /^[0-9]{4}[A-Z]{4}[0-9]{2}$/;
const WORD = /[a-z0-9]+/g;

/** The file somebody's profile is in: everybody whose WCA id begins with the same six characters shares one. */
export const bucketOf = (id) => id.slice(0, 6);
export const bucketUrl = (key, version) => `data/persons/${key}.json?v=${version}`;
export const findUrl = (key, version) => `data/persons/find-${key}.json?v=${version}`;

/** The words of what somebody typed, folded as the words of the names are. */
export const wordsOf = (text) => fold(text).match(WORD) || [];

/** The words a name is found by: those of its Latin spelling, which stands in front of the bracket. */
export function nameWords(name) {
  const words = wordsOf(String(name).split('(')[0]);
  return words.length ? words : wordsOf(name);
}

/** The two characters of the list a word is looked up in ("zemdegs" -> "ze", "j" -> "j_"). */
export const wordKey = (word) => `${word}_`.slice(0, 2);

/**
 * What somebody typed, as the beginning of a WCA id ("2009zemd" -> "2009ZEMD"), from the year and two letters
 * on; '' for anything else.
 */
export function idPrefix(text) {
  const tidy = String(text).trim().toUpperCase();
  return /^[0-9]{4}(?:[A-Z]{2,3}|[A-Z]{4}[0-9]{0,2})$/.test(tidy) ? tidy : '';
}

const fail = (key, what) => {
  throw new Error(`Unexpected content in the file ${key}.json (${what})`);
};

/**
 * Read one file of profiles. Returns a Map from WCA id to
 *   { id, name, countries, competitions, bests }
 *     countries      [country id] or [country id, day, country id, ...] (see countryAt)
 *     competitions   the last day of every competition the person has a result at, successful or not, oldest first
 *     bests          { event id: [singles, averages] }, each list as day, value, day, value, ...
 */
export function prepareBucket(raw, key) {
  if (!raw || typeof raw !== 'object' || raw.persons !== key || !Array.isArray(raw.rows)) fail(key, 'not a file of profiles');
  const people = new Map();
  for (const row of raw.rows) {
    const [id, name, countries, gaps, bests] = Array.isArray(row) ? row : [];
    if (typeof id !== 'string' || typeof name !== 'string' || !Array.isArray(countries) || typeof countries[0] !== 'string'
      || !Array.isArray(gaps) || !bests || typeof bests !== 'object') fail(key, `the row of ${id}`);
    for (const lists of Object.values(bests)) {
      if (!Array.isArray(lists) || lists.length !== 2 || !lists.every((list) => Array.isArray(list) && list.length % 2 === 0
        && list.every(Number.isInteger))) fail(key, `the results of ${id}`);
    }
    if (!gaps.every(Number.isInteger)) fail(key, `the competitions of ${id}`);
    let day = 0;
    const competitions = gaps.map((gap) => (day += gap));
    people.set(id, { id, name, countries, competitions, bests });
  }
  return people;
}

/** Read one list of names. Returns its rows as { id, name, country, competitions, words }, the busiest people first. */
export function prepareFind(raw, key) {
  if (!raw || typeof raw !== 'object' || raw.persons !== `find-${key}` || !Array.isArray(raw.rows)) fail(`find-${key}`, 'not a list of names');
  return raw.rows.map((row) => {
    const [id, name, country, competitions] = Array.isArray(row) ? row : [];
    if (typeof id !== 'string' || typeof name !== 'string' || typeof country !== 'string') fail(`find-${key}`, `the row of ${id}`);
    return { id, name, country, competitions, words: nameWords(name) };
  });
}

/** The rows of a list that match: every word that was typed begins a word of the name. */
export function searchFind(rows, words) {
  return rows.filter((row) => words.every((word) => row.words.some((own) => own.startsWith(word))));
}

/** The country somebody represented on a day: that of their newest result by then, and of their first one before it. */
export function countryAt(person, day) {
  const list = person.countries;
  let country = list[0];
  for (let i = 1; i + 1 < list.length && list[i] <= day; i += 2) country = list[i + 1];
  return country;
}

/** How many competitions somebody had a result at by the end of a day, successful or not. */
export function competitionsBy(person, day) {
  let count = 0;
  while (count < person.competitions.length && person.competitions[count] <= day) count++;
  return count;
}

/** The day of somebody's first successful result: the earliest day in their bests; null when they have none. */
export function firstResultDay(person) {
  let first = null;
  for (const lists of Object.values(person.bests)) {
    for (const list of lists) if (list.length && (first === null || list[0] < first)) first = list[0];
  }
  return first;
}

/** The best of a list (day, value, day, value, ...) at the end of a day: { day, value }, or null before the first one. */
export function bestAt(list, day) {
  let at = -1;
  for (let i = 0; i + 1 < list.length && list[i] <= day; i += 2) at = i;
  return at < 0 ? null : { day: list[at], value: list[at + 1] };
}

/**
 * The personal bests of a day: one { event, single, average } for every event of `eventIds` that the person had
 * a result in by then, in that order; single and average as bestAt gives them.
 */
export function profileAt(person, day, eventIds) {
  const rows = [];
  for (const event of eventIds) {
    if (!Object.hasOwn(person.bests, event)) continue;
    const [singles, averages] = person.bests[event];
    const single = bestAt(singles, day);
    const average = bestAt(averages, day);
    if (single || average) rows.push({ event, single, average });
  }
  return rows;
}
