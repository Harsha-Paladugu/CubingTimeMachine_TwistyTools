// Cubing Time Machine – what somebody did at their competitions, round by round: reads the files
// data/persons/<…>.history.json and answers what the list of competitions on a profile shows.
// scripts/person_history.py writes those files and describes them. No DOM access.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUE = new Int8Array(128).fill(-1);          // character code -> what the character stands for
for (let i = 0; i < ALPHABET.length; i++) VALUE[ALPHABET.charCodeAt(i)] = i;
const OFFSET = 2;             // what the file adds to a result, so that DNS (-2) is written as 0

/** The file somebody's rounds are in: the one next to the file of their profile. */
export const historyUrl = (key, version) => `data/persons/${key}.history.json?v=${version}`;

const fail = (key, what) => {
  throw new Error(`Unexpected content in the file ${key}.history.json (${what})`);
};

/**
 * The numbers of a text. A number is written with five bits to a character, the lowest five first; every
 * character of it but the last has 32 added.
 */
export function unpack(text) {
  const numbers = [];
  let number = 0;
  let scale = 1;              // what the next character of the number at hand counts in
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const value = code < 128 ? VALUE[code] : -1;
    if (value < 0) throw new Error(`A list of rounds has a character that stands for nothing (${JSON.stringify(text[i])})`);
    number += (value & 31) * scale;
    if (value & 32) {
      scale *= 32;
    } else {
      numbers.push(number);
      number = 0;
      scale = 1;
    }
  }
  if (scale !== 1) throw new Error('A list of rounds ends in the middle of a number');
  return numbers;
}

/**
 * Read one file. Returns { competitions, people }: how many competitions the list has that the file names
 * its competitions by (competitions/index.json of the same build), and a Map from WCA id to the text of that
 * person's rounds (see roundsOf).
 */
export function prepareHistory(raw, key) {
  if (!raw || typeof raw !== 'object' || raw.persons !== `${key}.history` || !Array.isArray(raw.ids) || !Array.isArray(raw.rows)
    || raw.ids.length !== raw.rows.length || !Number.isInteger(raw.competitions)) fail(key, 'not a file of rounds');
  const people = new Map();
  raw.ids.forEach((id, at) => {
    if (typeof id !== 'string' || typeof raw.rows[at] !== 'string') fail(key, `the row of ${id}`);
    people.set(id, raw.rows[at]);
  });
  return { competitions: raw.competitions, people };
}

/**
 * The rounds of one text, in its order: the competitions by their position in the list of competitions, the
 * events of a competition in the order of the site, the rounds of an event as they were held.
 * `tables` is "history" of meta.json: { events, rounds, markers }. A round is
 *   { competition, event, round, name, final, place, best, average, singleRecord, averageRecord }
 *     competition     its position in the list of competitions
 *     event           the event id
 *     round, name     the id of the round type and what it is called ("f", "Final")
 *     final           whether it is a round that medals are won in: a final - or, of two dual rounds that end
 *                     with the final, the one somebody's better result is from (scripts/dual_rounds.py)
 *     place           the place finished in that round, in dual rounds that of the two together; 0 where the
 *                     data has none
 *     best, average   raw WCA values; -1 is DNF, -2 DNS and 0 no result
 *     singleRecord, averageRecord   the record it was at the time: "WR", "NR", "ER", ... or ''
 */
export function roundsOf(text, tables) {
  const numbers = unpack(text);
  const rounds = [];
  let at = 0;
  const next = () => {
    if (at >= numbers.length) throw new Error('A list of rounds ends in the middle of a round');
    return numbers[at++];
  };
  let competition = 0;
  while (at < numbers.length) {
    competition += next();
    for (let left = next(); left > 0; left--) {
      const what = next();
      const event = tables.events[Math.floor(what / 32)];
      const type = tables.rounds[(what >> 1) & 15];
      if (event === undefined || type === undefined) throw new Error('A list of rounds names an event or a round that the data does not have');
      const place = next();
      const best = next() - OFFSET;
      const average = next() - OFFSET;
      const single = what & 1 ? next() : 0;
      const mean = what & 1 ? next() : 0;
      rounds.push({
        competition, event, round: type[0], name: type[1], final: type[2] === 1, place, best, average,
        singleRecord: tables.markers[single] || '', averageRecord: tables.markers[mean] || '',
      });
    }
  }
  return rounds;
}

/**
 * The rounds as a career: one visit per competition, the oldest first.
 *   { position, competition, rounds }     `competition` is its entry in `competitions`, the list of
 *                                         prepareIndex (js/core/psych.js); `position` its place there
 * Every round is given `singlePb` and `averagePb`: whether the result was better than everything the person
 * had done in that event until then - at earlier competitions and in earlier rounds of the same one.
 * Competitions follow each other by their last day (a result counts from the last day of its competition),
 * then by their first day.
 */
export function careerOf(rounds, competitions) {
  const visits = [];
  let visit = null;
  for (const round of rounds) {
    if (!visit || visit.position !== round.competition) {
      const competition = competitions[round.competition];
      if (!competition) throw new Error('A list of rounds names a competition that the list of competitions does not have');
      visit = { position: round.competition, competition, rounds: [] };
      visits.push(visit);
    }
    visit.rounds.push(round);
  }
  visits.sort((x, y) => x.competition.end - y.competition.end || x.competition.start - y.competition.start || x.position - y.position);
  const bests = new Map();      // event -> [the best single so far, the best average so far]; 0: none yet
  for (const { rounds: held } of visits) {
    for (const round of held) {
      if (!bests.has(round.event)) bests.set(round.event, [0, 0]);
      const best = bests.get(round.event);
      round.singlePb = round.best > 0 && (best[0] === 0 || round.best < best[0]);
      if (round.singlePb) best[0] = round.best;
      round.averagePb = round.average > 0 && (best[1] === 0 || round.average < best[1]);
      if (round.averagePb) best[1] = round.average;
    }
  }
  return visits;
}

/** The visits of a career that count by the end of a day: those whose competition had ended by then. */
export const visitsBy = (visits, day) => visits.filter((visit) => visit.competition.end <= day);

/** The events somebody has a round in, in the order of `eventIds`. */
export function eventsIn(visits, eventIds) {
  const seen = new Set();
  for (const visit of visits) for (const round of visit.rounds) seen.add(round.event);
  return eventIds.filter((id) => seen.has(id));
}

/**
 * How often somebody stood on a podium: [first, second, third] places in finals with a successful result,
 * as the WCA counts medals. `event` narrows it to one event ('' or nothing: all of them).
 */
export function podiumsOf(visits, event = '') {
  const places = [0, 0, 0];
  for (const visit of visits) {
    for (const round of visit.rounds) {
      if (round.final && round.best > 0 && round.place >= 1 && round.place <= 3 && (!event || round.event === event)) places[round.place - 1]++;
    }
  }
  return places;
}
