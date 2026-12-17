// Unit tests of the rank lookup (js/core/lookup.js). Run with:  node --test tests/lookup.test.mjs
//
// This file is plain ASCII on purpose: characters outside ASCII are built from their code points
// (see `ch` below), so no editor or tool can change them by accident.

import test from 'node:test';
import assert from 'node:assert/strict';

import { prepareEveryone, membersOf, placeOf, placesAt, crossingDays, parseResult, resultHint } from '../js/core/lookup.js';
import { countThrough } from '../js/core/engine.js';
import { formatResult, decodeMulti } from '../js/core/format.js';

const ch = (...codePoints) => String.fromCodePoint(...codePoints);
const pad2 = (n) => String(n).padStart(2, '0');

// A small seeded generator (mulberry32). Math.random would make up other cases on every run; with
// this one a failure can be repeated, and the message of a failed check says which case it was.
function seeded(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));      // lo and hi included
  const pick = (list) => list[int(0, list.length - 1)];
  return { next, int, pick };
}

// ---------- a file worked out by hand ----------
//
// Eight people (Z, A to F and M), five countries, days 90 to 200:
//
//   Atlantis   (not in meta.json, so it counts for the world only)
//     Z   day 100: 900
//   Canada     (north-america)
//     A   day 100: 1000   day 130: 800
//     M   day 170: 700                          M came over from Poland: segments on two continents
//   Germany    (europe)
//     B   day 100: 1200   day 120: 1000   day 150: 700
//     E   day 105: 1100   day 140: 900          E competes for Poland as well: two segments on one continent
//   Poland     (europe)
//     C   day  90: 1500   day 120: 1000
//     M   day 110: 950
//     E   day 130: 950    day 200: 650
//   USA        (north-america)
//     F   day 100: 800    day 101: 799
//     D   day 100: 1000
//
// The segments in the order of the file: Z, A, M (Canada), B, E (Germany), C, M (Poland), E (Poland),
// F, D - positions 0 to 9. Five people start on day 100, B and C improve on the same day (120), and
// from day 120 on 1000 is the best of A, B, C and D alike.
//
// Everybody's best in the world, with the day it dates from:
//   Z 900 (100)                A 1000 (100), 800 (130)     M 950 (110), 700 (170)     D 1000 (100)
//   B 1200 (100), 1000 (120), 700 (150)                    C 1500 (90), 1000 (120)    F 800 (100), 799 (101)
//   E 1100 (105), 950 (130, for Poland), 900 (140, for Germany), 650 (200, for Poland)
function tinyFile() {
  return {
    schema: 2,
    event: 'tiny',
    kind: 'single',
    countries: ['Atlantis', 'Canada', 'Germany', 'Poland', 'USA'],
    counts: [1, 2, 2, 3, 2],
    //  Z  A  M  B  E  C  M  E  F  D
    n: [1, 2, 1, 3, 2, 2, 1, 2, 2, 1],
    d: [100, 100, 30, 70, 100, 20, 30, 5, 35, 90, 30, 20, 20, 70, 100, 1, 0],
    v: [900, 1000, 200, 700, 1200, 200, 300, 1100, 200, 1500, 500, 950, 950, 300, 800, 1, 1000],
    same: [[2, 6], [4, 7]],
  };
}

const tinyMeta = {
  countries: {
    Canada: ['Canada', 'CA', 'north-america'],
    Germany: ['Germany', 'DE', 'europe'],
    Poland: ['Poland', 'PL', 'europe'],
    USA: ['United States', 'US', 'north-america'],
  },
};

test('an everyone file is decoded into the day and the value of every entry', () => {
  const raw = tinyFile();
  const everyone = prepareEveryone(raw);
  assert.equal(everyone.event, 'tiny');
  assert.equal(everyone.kind, 'single');
  assert.deepEqual(everyone.countries, ['Atlantis', 'Canada', 'Germany', 'Poland', 'USA']);
  assert.equal(everyone.segments, 10);
  assert.equal(everyone.entries, 17);
  assert.equal(everyone.people, 8);           // M and E have two segments each
  //                                        Z    A         M    B              E         C        M    E         F         D
  assert.deepEqual(Array.from(everyone.d), [100, 100, 130, 170, 100, 120, 150, 105, 140, 90, 120, 110, 130, 200, 100, 101, 100]);
  assert.deepEqual(Array.from(everyone.v), [900, 1000, 800, 700, 1200, 1000, 700, 1100, 900, 1500, 1000, 950, 950, 650, 800, 799, 1000]);
  assert.deepEqual(Array.from(everyone.first), [0, 1, 3, 5, 8, 10]);
  assert.deepEqual(Array.from(everyone.start), [0, 1, 3, 4, 7, 9, 11, 12, 14, 16, 17]);
  assert.deepEqual(Array.from(everyone.shared), [0, 0, 1, 0, 1, 0, 1, 1, 0, 0]);
  assert.deepEqual(everyone.same, [[2, 6], [4, 7]]);
  for (const column of ['first', 'start', 'd', 'v']) assert.ok(everyone[column] instanceof Int32Array, column);
  assert.ok(everyone.shared instanceof Uint8Array);

  // The file is left as it was, and nothing of it is kept: changing it later changes nothing.
  assert.deepEqual(raw, tinyFile());
  raw.countries[0] = 'Elsewhere';
  raw.same[0][0] = 9;
  raw.same.push([0, 1]);
  assert.deepEqual(everyone.countries, ['Atlantis', 'Canada', 'Germany', 'Poland', 'USA']);
  assert.deepEqual(everyone.same, [[2, 6], [4, 7]]);

  // A file arrives as JSON text.
  assert.deepEqual(prepareEveryone(JSON.parse(JSON.stringify(tinyFile()))), prepareEveryone(tinyFile()));
  assert.equal(prepareEveryone({ ...tinyFile(), kind: 'average' }).kind, 'average');
});

test('a region is a set of countries of the file', () => {
  const everyone = prepareEveryone(tinyFile());
  const members = (region) => membersOf(everyone, tinyMeta, region);
  const world = members('world');
  assert.equal(world.everyone, everyone);
  assert.equal(world.region, 'world');
  assert.deepEqual(world.countries, [0, 1, 2, 3, 4]);         // Atlantis too: the world needs no meta.json
  assert.ok(Array.isArray(world.countries));
  assert.deepEqual(world.same, [[2, 6], [4, 7]]);
  assert.equal(members('europe').region, 'europe');
  assert.deepEqual(members('europe').countries, [2, 3]);
  assert.deepEqual(members('europe').same, [[6], [4, 7]]);    // of M only the Polish segment lies in Europe
  assert.deepEqual(members('north-america').countries, [1, 4]);
  assert.deepEqual(members('north-america').same, [[2]]);
  assert.deepEqual(members('PL').countries, [3]);
  assert.deepEqual(members('PL').same, [[6], [7]]);
  assert.deepEqual(members('DE').countries, [2]);
  assert.deepEqual(members('DE').same, [[4]]);
  assert.deepEqual(members('CA').countries, [1]);
  assert.deepEqual(members('CA').same, [[2]]);
  assert.deepEqual(members('US').countries, [4]);
  assert.deepEqual(members('US').same, []);
  // A region nobody in the file belongs to is empty, whatever it is called. Country ids are no region keys.
  for (const key of ['XX', 'asia', 'Atlantis', 'Poland', 'pl', 'World', '', undefined, null, 0]) {
    assert.deepEqual(members(key).countries, [], String(key));
    assert.deepEqual(members(key).same, [], String(key));
  }
  // Without a usable meta.json there is only the world.
  assert.deepEqual(membersOf(everyone, null, 'world').countries, [0, 1, 2, 3, 4]);
  assert.deepEqual(membersOf(everyone, undefined, 'world').same, [[2, 6], [4, 7]]);
  assert.deepEqual(membersOf(everyone, {}, 'europe').countries, []);
  assert.deepEqual(membersOf(everyone, null, 'PL').countries, []);
  // The file was not touched by any of this.
  assert.deepEqual(everyone.same, [[2, 6], [4, 7]]);
});

test('the place of any result on any day, with shared places', () => {
  const everyone = prepareEveryone(tinyFile());
  const place = (region, day, value) => {
    const { better, equal, total } = placeOf(everyone, membersOf(everyone, tinyMeta, region), day, value);
    return [better, equal, total];
  };
  assert.deepEqual(placeOf(everyone, membersOf(everyone, tinyMeta, 'world'), 120, 1000), { better: 3, equal: 4, total: 8 });

  // The world. [people with a better result, people with exactly this result, people with any result]
  assert.deepEqual(place('world', 89, 1000), [0, 0, 0]);          // the day before the first result
  assert.deepEqual(place('world', 90, 1500), [0, 1, 1]);          // C alone, on the very day
  assert.deepEqual(place('world', 90, 1499), [0, 0, 1]);
  assert.deepEqual(place('world', 90, 1501), [1, 0, 1]);
  assert.deepEqual(place('world', 99, 1), [0, 0, 1]);
  assert.deepEqual(place('world', 100, 1000), [2, 2, 6]);         // Z and F are better, A and D have 1000 themselves
  assert.deepEqual(place('world', 100, 800), [0, 1, 6]);
  assert.deepEqual(place('world', 101, 800), [1, 0, 6]);          // F is one hundredth faster the day after
  assert.deepEqual(place('world', 105, 1000), [2, 2, 7]);         // E arrives
  assert.deepEqual(place('world', 110, 1000), [3, 2, 8]);         // M arrives, and is better
  assert.deepEqual(place('world', 119, 1000), [3, 2, 8]);
  assert.deepEqual(place('world', 120, 1000), [3, 4, 8]);         // B and C reach 1000 on the same day
  assert.deepEqual(place('world', 130, 950), [3, 2, 8]);          // A improves; E equals M with a result for Poland
  assert.deepEqual(place('world', 150, 900), [3, 2, 8]);
  assert.deepEqual(place('world', 169, 700), [0, 1, 8]);
  assert.deepEqual(place('world', 170, 700), [0, 2, 8]);          // M equals B, now for Canada
  assert.deepEqual(place('world', 199, 700), [0, 2, 8]);
  assert.deepEqual(place('world', 200, 700), [1, 2, 8]);
  assert.deepEqual(place('world', 200, 650), [0, 1, 8]);
  assert.deepEqual(place('world', 200, 649), [0, 0, 8]);
  assert.deepEqual(place('world', 200, 651), [1, 0, 8]);
  assert.deepEqual(place('world', 99999, 1), [0, 0, 8]);          // long after the last result
  assert.deepEqual(place('world', 99999, 2000000000), [8, 0, 8]);

  // Europe: B, C, E and - with the Polish result only - M.
  assert.deepEqual(place('europe', 89, 1500), [0, 0, 0]);
  assert.deepEqual(place('europe', 90, 1500), [0, 1, 1]);
  assert.deepEqual(place('europe', 100, 1200), [0, 1, 2]);
  assert.deepEqual(place('europe', 110, 1000), [1, 0, 4]);
  assert.deepEqual(place('europe', 130, 950), [0, 2, 4]);         // E (for Poland) and M
  assert.deepEqual(place('europe', 139, 951), [2, 0, 4]);
  assert.deepEqual(place('europe', 140, 950), [1, 1, 4]);         // E is at 900 for Germany: counted once, as better
  assert.deepEqual(place('europe', 160, 950), [2, 1, 4]);
  assert.deepEqual(place('europe', 170, 700), [0, 1, 4]);         // M's 700 is Canadian
  assert.deepEqual(place('europe', 200, 700), [1, 1, 4]);
  assert.deepEqual(place('europe', 200, 650), [0, 1, 4]);

  // North America: A, D, F and - with the Canadian result only - M.
  assert.deepEqual(place('north-america', 99, 1000), [0, 0, 0]);
  assert.deepEqual(place('north-america', 100, 1000), [1, 2, 3]);
  assert.deepEqual(place('north-america', 169, 700), [0, 0, 3]);
  assert.deepEqual(place('north-america', 170, 700), [0, 1, 4]);
  assert.deepEqual(place('north-america', 170, 950), [3, 0, 4]);  // M's 950 was Polish

  // Countries.
  assert.deepEqual(place('PL', 89, 950), [0, 0, 0]);
  assert.deepEqual(place('PL', 109, 950), [0, 0, 1]);
  assert.deepEqual(place('PL', 129, 950), [0, 1, 2]);
  assert.deepEqual(place('PL', 130, 950), [0, 2, 3]);
  assert.deepEqual(place('PL', 160, 950), [0, 2, 3]);             // for Poland E is still at 950
  assert.deepEqual(place('PL', 200, 950), [1, 1, 3]);
  assert.deepEqual(place('PL', 200, 700), [1, 0, 3]);
  assert.deepEqual(place('DE', 130, 950), [0, 0, 2]);
  assert.deepEqual(place('DE', 140, 950), [1, 0, 2]);
  assert.deepEqual(place('DE', 150, 900), [1, 1, 2]);
  assert.deepEqual(place('CA', 130, 800), [0, 1, 1]);
  assert.deepEqual(place('CA', 170, 800), [1, 1, 2]);
  assert.deepEqual(place('US', 100, 800), [0, 1, 2]);
  assert.deepEqual(place('US', 101, 800), [1, 0, 2]);
  assert.deepEqual(place('XX', 99999, 1000), [0, 0, 0]);
});

test('days and results that are no whole numbers', () => {
  const everyone = prepareEveryone(tinyFile());
  const world = membersOf(everyone, tinyMeta, 'world');
  const place = (day, value) => {
    const { better, equal, total } = placeOf(everyone, world, day, value);
    return [better, equal, total];
  };
  // A day counts until its end, so half a day more changes nothing.
  assert.deepEqual(place(119.5, 1000), [3, 2, 8]);
  assert.deepEqual(place(120.5, 1000), [3, 4, 8]);
  assert.deepEqual(place(89.999, 1500), [0, 0, 0]);
  assert.deepEqual(place(Infinity, 700), [1, 2, 8]);
  assert.deepEqual(place(-Infinity, 700), [0, 0, 0]);
  assert.deepEqual(place(NaN, 700), [0, 0, 0]);
  assert.deepEqual(place(undefined, 700), [0, 0, 0]);
  // A result between two others, or beyond all of them.
  assert.deepEqual(place(200, 799.5), [4, 0, 8]);                 // E 650, B 700, M 700, F 799
  assert.deepEqual(place(200, 0), [0, 0, 8]);
  assert.deepEqual(place(200, -5), [0, 0, 8]);
  assert.deepEqual(place(200, Infinity), [8, 0, 8]);
  assert.deepEqual(place(200, 2 ** 40), [8, 0, 8]);               // more than fits into 32 bits
  assert.deepEqual(place(200, NaN), [0, 0, 8]);
  assert.deepEqual(Array.from(crossingDays(everyone, world, 799.5)), [101, 150, 170, 200]);
  assert.deepEqual(Array.from(crossingDays(everyone, world, 2 ** 40)), [90, 100, 100, 100, 100, 100, 105, 110]);
  assert.deepEqual(Array.from(crossingDays(everyone, world, NaN)), []);
  assert.deepEqual(Array.from(crossingDays(everyone, world, 0)), []);
  assert.deepEqual(Array.from(crossingDays(everyone, world, -Infinity)), []);
});

test('the days on which a result was overtaken, person by person', () => {
  const everyone = prepareEveryone(tinyFile());
  const crossings = (region, value) => Array.from(crossingDays(everyone, membersOf(everyone, tinyMeta, region), value));
  const world = crossingDays(everyone, membersOf(everyone, tinyMeta, 'world'), 1000);
  assert.ok(world instanceof Int32Array);
  assert.deepEqual(world, new Int32Array([100, 100, 110, 130, 130, 150]));
  // An array of its own and no longer than it has to be - not a window on something larger, which
  // would stay in memory for as long as the page keeps the days.
  assert.equal(world.buffer.byteLength, 6 * 4);

  // The world: Z, A, M, B, E, C, F and D - whoever never got below the result is missing.
  assert.deepEqual(crossings('world', 1501), [90, 100, 100, 100, 100, 100, 105, 110]);     // everybody, on their first day
  assert.deepEqual(crossings('world', 1500), [100, 100, 100, 100, 100, 105, 110, 120]);    // C only with the second result
  assert.deepEqual(crossings('world', 1001), [100, 100, 100, 100, 110, 120, 120, 130]);
  assert.deepEqual(crossings('world', 1000), [100, 100, 110, 130, 130, 150]);              // C and D never beat 1000
  assert.deepEqual(crossings('world', 951), [100, 100, 110, 130, 130, 150]);               // M with 950 for Poland, on day 110
  assert.deepEqual(crossings('world', 950), [100, 100, 130, 140, 150, 170]);               // M only with 700 for Canada, E for Germany
  assert.deepEqual(crossings('world', 900), [100, 130, 150, 170, 200]);
  assert.deepEqual(crossings('world', 800), [101, 150, 170, 200]);
  assert.deepEqual(crossings('world', 700), [200]);
  assert.deepEqual(crossings('world', 651), [200]);
  assert.deepEqual(crossings('world', 650), []);                                           // nobody was ever better
  assert.deepEqual(crossings('world', 1), []);

  // Somebody with two segments in the region counts once, from the day the first of them was better.
  assert.deepEqual(crossings('europe', 1101), [105, 110, 120, 120]);
  assert.deepEqual(crossings('europe', 951), [110, 130, 150]);        // E on day 130, with the Polish 950
  assert.deepEqual(crossings('europe', 950), [140, 150]);             // E on day 140, with the German 900; M never
  assert.deepEqual(crossings('europe', 700), [200]);
  assert.deepEqual(crossings('north-america', 951), [100, 130, 170]); // M only with the Canadian result
  assert.deepEqual(crossings('north-america', 1001), [100, 100, 100, 170]);
  assert.deepEqual(crossings('PL', 951), [110, 130]);
  assert.deepEqual(crossings('PL', 950), [200]);
  assert.deepEqual(crossings('DE', 951), [140, 150]);
  assert.deepEqual(crossings('CA', 801), [130, 170]);
  assert.deepEqual(crossings('US', 801), [100]);
  assert.deepEqual(crossings('XX', 99999), []);

  // What the page reads from it: 951 was number one until somebody was better on day 100, it left
  // the top 2 on that same day, the top 3 on day 110 and the top 6 on day 150 - and it is still in the top 7.
  const days = crossingDays(everyone, membersOf(everyone, tinyMeta, 'world'), 951);
  assert.equal(days[0], 100);
  assert.equal(days[1], 100);
  assert.equal(days[2], 110);
  assert.equal(days[5], 150);
  assert.equal(days[6], undefined);
});

test('crossing days and places tell the same story', () => {
  const everyone = prepareEveryone(tinyFile());
  for (const region of ['world', 'europe', 'north-america', 'PL', 'DE', 'CA', 'US', 'XX']) {
    const members = membersOf(everyone, tinyMeta, region);
    for (const value of [1, 649, 650, 651, 700, 799, 800, 801, 900, 950, 951, 1000, 1001, 1100, 1200, 1500, 1501, 5000]) {
      const days = crossingDays(everyone, members, value);
      for (let day = 85; day <= 205; day++) {
        // The place on a day is one more than the number of people who were better by then.
        assert.equal(countThrough(days, day), placeOf(everyone, members, day, value).better, `${region}, ${value} on day ${day}`);
      }
    }
  }
});

test('a long row of improvements is followed to the right result', () => {
  // L improves five times; T starts two days after L and improves once, long after:
  //   L   day 10: 900   day 20: 800   day 30: 700   day 40: 600   day 50: 500   day 60: 400
  //   T   day 12: 950   day 70: 300
  const everyone = prepareEveryone({
    schema: 2, event: 'x', kind: 'single', countries: ['X'], counts: [2], n: [6, 2],
    d: [10, 10, 10, 10, 10, 10, 2, 58], v: [900, 100, 100, 100, 100, 100, 950, 650], same: [],
  });
  assert.deepEqual(Array.from(everyone.d), [10, 20, 30, 40, 50, 60, 12, 70]);
  assert.deepEqual(Array.from(everyone.v), [900, 800, 700, 600, 500, 400, 950, 300]);
  const world = membersOf(everyone, null, 'world');
  const place = (day, value) => {
    const { better, equal, total } = placeOf(everyone, world, day, value);
    return [better, equal, total];
  };
  assert.deepEqual(place(9, 900), [0, 0, 0]);
  // [day, what L has reached by then, people who are better than that, people with a result]
  const reached = [
    [10, 900, 0, 1], [11, 900, 0, 1], [12, 900, 0, 2], [19, 900, 0, 2], [20, 800, 0, 2], [29, 800, 0, 2], [30, 700, 0, 2],
    [39, 700, 0, 2], [40, 600, 0, 2], [49, 600, 0, 2], [50, 500, 0, 2], [59, 500, 0, 2], [60, 400, 0, 2], [69, 400, 0, 2],
    [70, 400, 1, 2], [5000, 400, 1, 2],
  ];
  for (const [day, best, better, total] of reached) {
    assert.deepEqual(place(day, best), [better, 1, total], `day ${day}`);
    assert.deepEqual(place(day, best + 1), [better + 1, 0, total], `day ${day}, one more`);
    assert.deepEqual(place(day, best - 1), [better, 0, total], `day ${day}, one less`);
  }
  // [a result, the days on which L and T got below it]
  const overtaken = [
    [951, [10, 12]], [950, [10, 70]], [901, [10, 70]], [900, [20, 70]], [801, [20, 70]], [800, [30, 70]], [701, [30, 70]],
    [700, [40, 70]], [601, [40, 70]], [600, [50, 70]], [501, [50, 70]], [500, [60, 70]], [401, [60, 70]], [400, [70]],
    [301, [70]], [300, []],
  ];
  for (const [value, days] of overtaken) assert.deepEqual(Array.from(crossingDays(everyone, world, value)), days, `${value}`);
});

test('somebody who has competed for three countries is still one person', () => {
  //   X (europe)   T  day 10: 900      U  day 20: 850
  //   Y (asia)     T  day 30: 800
  //   Z (europe)   T  day 50: 700      W  day 60: 750
  const everyone = prepareEveryone({
    schema: 2, event: 'x', kind: 'single', countries: ['X', 'Y', 'Z'], counts: [2, 1, 2], n: [1, 1, 1, 1, 1],
    d: [10, 10, 30, 50, 10], v: [900, 850, 800, 700, 750], same: [[0, 2, 3]],
  });
  assert.equal(everyone.people, 3);
  assert.deepEqual(Array.from(everyone.shared), [1, 0, 1, 1, 0]);
  const meta = { countries: { X: ['X', 'XX', 'europe'], Y: ['Y', 'YY', 'asia'], Z: ['Z', 'ZZ', 'europe'] } };
  const world = membersOf(everyone, meta, 'world');
  const europe = membersOf(everyone, meta, 'europe');
  const asia = membersOf(everyone, meta, 'asia');
  assert.deepEqual([world.same, europe.same, asia.same], [[[0, 2, 3]], [[0, 3]], [[2]]]);
  const place = (members, day, value) => {
    const { better, equal, total } = placeOf(everyone, members, day, value);
    return [better, equal, total];
  };
  assert.deepEqual(place(world, 10, 900), [0, 1, 1]);
  assert.deepEqual(place(world, 20, 900), [1, 1, 2]);
  assert.deepEqual(place(world, 30, 850), [1, 1, 2]);         // T is at 800 now, for Y
  assert.deepEqual(place(world, 49, 800), [0, 1, 2]);
  assert.deepEqual(place(world, 50, 800), [1, 0, 2]);         // and at 700 for Z
  assert.deepEqual(place(world, 60, 750), [1, 1, 3]);
  assert.deepEqual(place(europe, 30, 850), [0, 1, 2]);        // in Europe T is still at 900
  assert.deepEqual(place(europe, 50, 850), [1, 1, 2]);
  assert.deepEqual(place(europe, 60, 750), [1, 1, 3]);
  assert.deepEqual(place(asia, 29, 800), [0, 0, 0]);
  assert.deepEqual(place(asia, 60, 800), [0, 1, 1]);
  const crossings = (members, value) => Array.from(crossingDays(everyone, members, value));
  assert.deepEqual(crossings(world, 1000), [10, 20, 60]);
  assert.deepEqual(crossings(world, 850), [30, 60]);          // T with the 800 for Y
  assert.deepEqual(crossings(world, 750), [50]);              // T with the 700 for Z
  assert.deepEqual(crossings(world, 700), []);
  assert.deepEqual(crossings(europe, 901), [10, 20, 60]);
  assert.deepEqual(crossings(europe, 850), [50, 60]);         // in Europe T only gets below 850 for Z
  assert.deepEqual(crossings(asia, 801), [30]);
});

test('the places of several results at once are those of placeOf, one by one', () => {
  const everyone = prepareEveryone(tinyFile());
  const lists = (places) => [Array.from(places.world), Array.from(places.continent), Array.from(places.country)];
  // Day 120, 1000 for Germany: Z, M and F are ahead in the world, M (for Poland) in Europe, nobody in Germany.
  assert.deepEqual(lists(placesAt(everyone, tinyMeta, [{ day: 120, value: 1000, country: 'Germany' }])), [[3], [1], [0]]);
  // A country that meta.json does not know has a place in the world only.
  assert.deepEqual(lists(placesAt(everyone, tinyMeta, [{ day: 100, value: 901, country: 'Atlantis' }, { day: 200, value: 700, country: 'Poland' }])),
    [[2, 1], [-1, 1], [-1, 1]]);
  assert.deepEqual(lists(placesAt(everyone, tinyMeta, [])), [[], [], []]);

  const members = new Map(['world', 'europe', 'north-america', 'CA', 'DE', 'PL', 'US'].map((key) => [key, membersOf(everyone, tinyMeta, key)]));
  const random = seeded(7);
  for (let round = 0; round < 300; round++) {
    // A handful of results on days that do not go back, for one country or another.
    const points = [];
    let day = random.int(85, 120);
    for (let left = random.int(1, 6); left > 0; left--) {
      points.push({ day, value: random.int(600, 1600), country: random.pick(['Atlantis', 'Canada', 'Germany', 'Poland', 'USA']) });
      day += random.int(0, 40);
    }
    const places = placesAt(everyone, tinyMeta, points);
    points.forEach((point, e) => {
      const info = tinyMeta.countries[point.country] || ['', '', ''];
      const ahead = (key) => (key ? placeOf(everyone, members.get(key), point.day, point.value).better : -1);
      assert.deepEqual([places.world[e], places.continent[e], places.country[e]], [ahead('world'), ahead(info[2]), ahead(info[1])],
        `round ${round}: ${JSON.stringify(point)}`);
    });
  }
});

test('members only fit the file they were worked out for', () => {
  const one = prepareEveryone(tinyFile());
  const other = prepareEveryone(tinyFile());
  const members = membersOf(one, tinyMeta, 'world');
  assert.deepEqual(placeOf(one, members, 120, 1000), { better: 3, equal: 4, total: 8 });
  assert.throws(() => placeOf(other, members, 120, 1000), /another file/);
  assert.throws(() => crossingDays(other, members, 1000), /another file/);
  assert.throws(() => placeOf(one, null, 120, 1000), /another file/);
  assert.throws(() => crossingDays(one, undefined, 1000), /another file/);
  assert.throws(() => placeOf(one, { countries: [0, 1, 2, 3, 4], same: [] }, 120, 1000), /another file/);
  assert.throws(() => crossingDays(one, { countries: [0, 1, 2, 3, 4], same: [] }, 1000), /another file/);
});

test('a file without anybody is a file, too', () => {
  const everyone = prepareEveryone({ schema: 2, event: 'none', kind: 'average', countries: [], counts: [], n: [], d: [], v: [], same: [] });
  assert.equal(everyone.event, 'none');
  assert.equal(everyone.kind, 'average');
  assert.deepEqual([everyone.segments, everyone.entries, everyone.people], [0, 0, 0]);
  assert.deepEqual(everyone.countries, []);
  assert.deepEqual(everyone.same, []);
  const world = membersOf(everyone, tinyMeta, 'world');
  assert.deepEqual(world.countries, []);
  assert.deepEqual(placeOf(everyone, world, 20000, 1000), { better: 0, equal: 0, total: 0 });
  assert.deepEqual(crossingDays(everyone, world, 1000), new Int32Array(0));
});

test('placeOf stops at the first person of a country who has no result yet', () => {
  // 200 people of one country, one starting per day from day 1 on. A question about day 10 concerns
  // ten of them - and has to be answered without walking through the other 190, which is what makes
  // dragging the date slider through the early years cheap.
  const count = 200;
  const everyone = prepareEveryone({
    schema: 2, event: 'x', kind: 'single', countries: ['X'], counts: [count],
    n: new Array(count).fill(1), d: new Array(count).fill(1), v: new Array(count).fill(500), same: [],
  });
  let reads = 0;
  const watched = {
    ...everyone,
    d: new Proxy(everyone.d, {
      get(days, key) {
        reads++;
        return Reflect.get(days, key);
      },
    }),
  };
  const world = membersOf(watched, null, 'world');
  assert.deepEqual(placeOf(watched, world, 10, 501), { better: 10, equal: 0, total: 10 });
  assert.ok(reads <= 40, `${reads} days were looked at`);
  reads = 0;
  assert.deepEqual(placeOf(watched, world, 0, 501), { better: 0, equal: 0, total: 0 });
  assert.ok(reads <= 2, `${reads} days were looked at`);
});

test('country ids are data, whatever they spell', () => {
  // In ascending order: "Poland" < "__proto__" < "constructor" < "toString".
  const everyone = prepareEveryone({
    schema: 2, event: 'x', kind: 'single',
    countries: ['Poland', '__proto__', 'constructor', 'toString'],
    counts: [1, 1, 1, 1], n: [1, 1, 1, 1], d: [10, 20, 30, 40], v: [500, 400, 300, 200], same: [[1, 3]],
  });
  assert.deepEqual(everyone.countries, ['Poland', '__proto__', 'constructor', 'toString']);
  assert.equal(everyone.people, 3);

  // A meta.json that knows none of the odd ones: they count for the world, and for nothing else.
  const plain = { countries: { Poland: ['Poland', 'PL', 'europe'] } };
  assert.deepEqual(membersOf(everyone, plain, 'world').countries, [0, 1, 2, 3]);
  assert.deepEqual(membersOf(everyone, plain, 'europe').countries, [0]);
  assert.deepEqual(membersOf(everyone, plain, 'PL').countries, [0]);
  for (const key of ['__proto__', 'constructor', 'toString', 'prototype', 'length', 'undefined', 'function']) {
    assert.deepEqual(membersOf(everyone, plain, key).countries, [], key);
  }
  assert.deepEqual(placeOf(everyone, membersOf(everyone, plain, 'world'), 40, 300), { better: 1, equal: 1, total: 3 });

  // A meta.json that does know them, the way JSON.parse delivers it: "__proto__" is a key like any other.
  const knowing = JSON.parse('{"countries":{"Poland":["Poland","PL","europe"],"__proto__":["Proto","PR","asia"],'
    + '"constructor":["Constructor","CO","asia"],"toString":["To String","TS","europe"]}}');
  assert.deepEqual(membersOf(everyone, knowing, 'asia').countries, [1, 2]);
  assert.deepEqual(membersOf(everyone, knowing, 'asia').same, [[1]]);
  assert.deepEqual(membersOf(everyone, knowing, 'europe').countries, [0, 3]);
  assert.deepEqual(membersOf(everyone, knowing, 'PR').countries, [1]);
  assert.deepEqual(membersOf(everyone, knowing, 'CO').countries, [2]);
  assert.deepEqual(membersOf(everyone, knowing, 'TS').countries, [3]);
  assert.deepEqual(placeOf(everyone, membersOf(everyone, knowing, 'asia'), 30, 400), { better: 1, equal: 1, total: 2 });
  assert.deepEqual(Array.from(crossingDays(everyone, membersOf(everyone, knowing, 'europe'), 600)), [10, 40]);

  // The file itself may carry such keys; like every key the lookup does not know, they are ignored.
  const odd = JSON.parse('{"schema":2,"event":"x","kind":"single","countries":["A"],"counts":[1],"n":[1],"d":[5],"v":[7],"same":[],'
    + '"__proto__":{"schema":3,"kind":"none"},"constructor":null,"note":"added by a later build"}');
  assert.equal(prepareEveryone(odd).people, 1);
  // An object without any prototype is as good as any other.
  const bare = Object.assign(Object.create(null), tinyFile());
  assert.equal(prepareEveryone(bare).people, 8);
});

test('countries are ordered by code point, the way the build script sorts them', () => {
  // U+FF21 (a full-width A) comes before U+1F600 (a character beyond the 16-bit range), although
  // JavaScript's own comparison of the two says the opposite.
  const wide = ch(0xFF21);
  const far = ch(0x1F600);
  assert.ok(far < wide);
  const file = (countries) => ({
    schema: 2, event: 'x', kind: 'single', countries, counts: countries.map(() => 1),
    n: countries.map(() => 1), d: countries.map(() => 10), v: countries.map(() => 500), same: [],
  });
  assert.deepEqual(prepareEveryone(file(['Z', wide, far])).countries, ['Z', wide, far]);
  assert.throws(() => prepareEveryone(file(['Z', far, wide])), /not in ascending order/);
  // A text that another one begins with comes first; the empty one before everything.
  const ascending = ['', 'A', 'AA', 'AB', 'B', 'a', wide, far, `${far}A`, `${far}${wide}`, `${far}${far}`];
  assert.equal(prepareEveryone(file(ascending)).segments, ascending.length);
  for (let i = 1; i < ascending.length; i++) {
    assert.throws(() => prepareEveryone(file([ascending[i], ascending[i - 1]])), /not in ascending order/, `${i}`);
    assert.throws(() => prepareEveryone(file([ascending[i], ascending[i]])), /listed twice/, `${i}`);
  }
});

// ---------- files that are not what they should be ----------

// The smallest file with a bit of everything: two countries, three people, one of them (Q) in both.
//   X   P  day 10: 500   day 20: 400        Q  day 10: 600
//   Y   Q  day 30: 550                      R  day 40: 300   day 45: 250
const small = (changes = {}) => ({
  schema: 2,
  event: 'x',
  kind: 'single',
  countries: ['X', 'Y'],
  counts: [2, 2],
  n: [2, 1, 1, 2],
  d: [10, 10, 0, 30, 10, 5],
  v: [500, 100, 600, 550, 300, 50],
  same: [[1, 2]],
  ...changes,
});
// The same with one number of a column replaced.
const smallWith = (column, index, value) => {
  const file = small();
  file[column][index] = value;
  return file;
};
// One country more, and no entry beyond the first: four segments (X, X, Y, Z) that can be paired at will.
const wider = (same) => ({
  schema: 2, event: 'x', kind: 'single', countries: ['X', 'Y', 'Z'], counts: [2, 1, 1],
  n: [1, 1, 1, 1], d: [10, 5, 20, 30], v: [500, 600, 700, 800], same,
});
const rejects = (file, pattern) => assert.throws(() => prepareEveryone(file), (error) => {
  assert.ok(error instanceof Error);
  assert.match(error.message, pattern);
  return true;
});

test('the small file of the tests below is a good one', () => {
  const everyone = prepareEveryone(small());
  assert.deepEqual(Array.from(everyone.d), [10, 20, 10, 30, 40, 45]);
  assert.deepEqual(Array.from(everyone.v), [500, 400, 600, 550, 300, 250]);
  assert.deepEqual([everyone.segments, everyone.entries, everyone.people], [4, 6, 3]);
  assert.deepEqual([prepareEveryone(wider([])).people, prepareEveryone(wider([[0, 2, 3]])).people], [4, 2]);
  assert.deepEqual(prepareEveryone(wider([[0, 3], [1, 2]])).same, [[0, 3], [1, 2]]);
  assert.deepEqual(Array.from(prepareEveryone(wider([[1, 2, 3]])).shared), [0, 1, 1, 1]);
});

test('rejected: something that is no file at all', () => {
  for (const nothing of [null, undefined, 'a file', 5, true, [], [small()], () => small()]) rejects(nothing, /^Unexpected data file layout$/);
});

test('rejected: another schema', () => {
  rejects(small({ schema: 1 }), /^Data schema 1 is not supported \(expected 2\)$/);
  rejects(small({ schema: 3 }), /Data schema 3 is not supported/);
  rejects(small({ schema: '2' }), /Data schema "2" is not supported/);
  rejects(small({ schema: undefined }), /Data schema undefined is not supported/);
  rejects({}, /Data schema undefined is not supported/);
});

test('rejected: no event, or a kind that is neither single nor average', () => {
  rejects(small({ event: '' }), /does not say which event/);
  rejects(small({ event: undefined }), /does not say which event/);
  rejects(small({ event: 333 }), /does not say which event/);
  rejects(small({ event: ['333'] }), /does not say which event/);
  rejects(small({ kind: 'best' }), /^Unexpected kind "best" \(expected "single" or "average"\)$/);
  rejects(small({ kind: 'Single' }), /Unexpected kind "Single"/);
  rejects(small({ kind: undefined }), /Unexpected kind undefined/);
  rejects(small({ kind: ['single'] }), /Unexpected kind a list/);
});

test('rejected: a column that is missing or not a list', () => {
  for (const column of ['countries', 'counts', 'n', 'd', 'v', 'same']) {
    const pattern = new RegExp(`^Column ${column} is missing or not a list$`);
    const without = small();
    delete without[column];
    rejects(without, pattern);
    rejects(small({ [column]: null }), pattern);
    rejects(small({ [column]: 'XY' }), pattern);
    rejects(small({ [column]: 2 }), pattern);
    rejects(small({ [column]: { 0: 1, 1: 2, length: 2 } }), pattern);
    rejects(small({ [column]: new Int32Array(small()[column].length) }), pattern);
  }
});

test('rejected: columns whose lengths do not fit together', () => {
  rejects(small({ v: [500, 100, 600, 550, 300] }), /^Columns d and v differ in length: 6 and 5 numbers$/);
  rejects(small({ v: [500, 100, 600, 550, 300, 50, 1] }), /Columns d and v differ in length: 6 and 7 numbers/);
  rejects(small({ d: [10, 10, 0, 30, 10] }), /Columns d and v differ in length: 5 and 6 numbers/);
  rejects(small({ n: [1, 1, 1, 1, 1, 1, 1] }), /^Column n lists 7 segments for 6 entries$/);
  rejects(small({ countries: ['A', 'B', 'C', 'D', 'E'], counts: [1, 1, 1, 1, 1] }), /^Column countries lists 5 countries for 4 segments$/);
  rejects(small({ counts: [4] }), /^Column counts has 1 numbers for 2 countries$/);
  rejects(small({ counts: [2, 1, 1] }), /Column counts has 3 numbers for 2 countries/);
  rejects(small({ counts: [] }), /Column counts has 0 numbers for 2 countries/);
});

test('rejected: a country without an id', () => {
  rejects(small({ countries: ['X', 7] }), /^Country 1 has no id$/);
  rejects(small({ countries: [null, 'Y'] }), /^Country 0 has no id$/);
  rejects(small({ countries: [['X'], 'Y'] }), /Country 0 has no id/);
  rejects(small({ countries: ['X', undefined] }), /Country 1 has no id/);
});

test('rejected: a country that is listed twice', () => {
  rejects(small({ countries: ['X', 'X'] }), /^Country "X" is listed twice$/);
  rejects(small({ countries: ['', ''] }), /Country "" is listed twice/);
});

test('rejected: countries that are not in ascending order', () => {
  rejects(small({ countries: ['Y', 'X'] }), /^The countries are not in ascending order: "X" follows "Y"$/);
  rejects(small({ countries: ['x', 'Y'] }), /not in ascending order: "Y" follows "x"/);         // capitals come first
  rejects(small({ countries: ['XA', 'X'] }), /not in ascending order: "X" follows "XA"/);
});

test('rejected: a country without segments, or with a number of them that is none', () => {
  rejects(small({ counts: [0, 4] }), /^Country "X" has an invalid number of segments$/);
  rejects(small({ counts: [4, 0] }), /^Country "Y" has an invalid number of segments$/);
  rejects(small({ counts: [-1, 5] }), /Country "X" has an invalid number of segments/);
  rejects(small({ counts: [2.5, 1.5] }), /Country "X" has an invalid number of segments/);
  rejects(small({ counts: ['2', 2] }), /Country "X" has an invalid number of segments/);
  rejects(small({ counts: [2, null] }), /Country "Y" has an invalid number of segments/);
  rejects(small({ counts: [NaN, 2] }), /Country "X" has an invalid number of segments/);
  rejects(small({ counts: [2, [2]] }), /Country "Y" has an invalid number of segments/);
});

test('rejected: countries that do not add up to the segments', () => {
  rejects(small({ counts: [2, 3] }), /^Column counts adds up to more than the 4 segments of column n$/);
  rejects(small({ counts: [5, 1] }), /Column counts adds up to more than the 4 segments/);
  rejects(small({ counts: [2, 1] }), /^Column counts adds up to 3 segments, column n lists 4$/);
  rejects(small({ counts: [1, 1] }), /Column counts adds up to 2 segments, column n lists 4/);
});

test('rejected: a segment without entries, or with a number of them that is none', () => {
  rejects(small({ n: [2, 0, 2, 2] }), /^Segment 1 has an invalid number of entries$/);
  rejects(small({ n: [-2, 4, 2, 2] }), /Segment 0 has an invalid number of entries/);
  rejects(small({ n: [2, 1.5, 0.5, 2] }), /Segment 1 has an invalid number of entries/);
  rejects(small({ n: [2, 1, '1', 2] }), /Segment 2 has an invalid number of entries/);
  rejects(small({ n: [2, 1, 1, null] }), /Segment 3 has an invalid number of entries/);
  rejects(small({ n: [2, 1, 1, Infinity] }), /Segment 3 has an invalid number of entries/);
});

test('rejected: segments that do not add up to the entries', () => {
  rejects(small({ n: [2, 1, 1, 3] }), /^Column n adds up to more than the 6 entries of columns d and v$/);
  rejects(small({ n: [6, 1, 1, 1] }), /Column n adds up to more than the 6 entries/);
  rejects(small({ n: [2, 1, 1, 1] }), /^Column n adds up to 5 entries, columns d and v have 6$/);
  rejects(small({ n: [1, 1, 1, 1] }), /Column n adds up to 4 entries, columns d and v have 6/);
});

test('rejected: a day that is no whole number', () => {
  rejects(smallWith('d', 0, 10.5), /^Entry 0 has no valid day$/);
  rejects(smallWith('d', 1, '10'), /^Entry 1 has no valid day$/);
  rejects(smallWith('d', 1, 1.5), /Entry 1 has no valid day/);
  rejects(smallWith('d', 2, null), /Entry 2 has no valid day/);
  rejects(smallWith('d', 3, NaN), /Entry 3 has no valid day/);
  rejects(smallWith('d', 4, Infinity), /Entry 4 has no valid day/);
  rejects(smallWith('d', 5, [5]), /Entry 5 has no valid day/);
  rejects(smallWith('d', 5, undefined), /Entry 5 has no valid day/);
});

test('rejected: a segment that starts before the one in front of it', () => {
  rejects(smallWith('d', 2, -1), /^Segment 1 starts before the segment in front of it$/);
  rejects(smallWith('d', 4, -5), /^Segment 3 starts before the segment in front of it$/);
  // The first segment of a country has nothing in front of it: its day is the day itself, and a day
  // number may well lie before 1970.
  assert.deepEqual(Array.from(prepareEveryone(smallWith('d', 3, -30)).d), [10, 20, 10, -30, -20, -15]);
  assert.deepEqual(Array.from(prepareEveryone(smallWith('d', 0, -10)).d), [-10, 0, -10, 30, 40, 45]);
  // Starting on the same day as the one in front is fine: Q does, on P's day 10.
  assert.deepEqual(Array.from(prepareEveryone(small()).d).slice(0, 3), [10, 20, 10]);
});

test('rejected: a day that does not fit into 32 bits', () => {
  rejects(smallWith('d', 0, 2147483648), /^Entry 0 has a day out of range$/);
  rejects(smallWith('d', 0, -2147483648), /^Entry 0 has a day out of range$/);
  rejects(smallWith('d', 0, 2147483647), /^Entry 1 has a day out of range$/);       // the entry ten days later
  rejects(smallWith('d', 2, 2147483638), /^Entry 2 has a day out of range$/);       // day 10 and that many more
  rejects(smallWith('d', 5, 2147483608), /^Entry 5 has a day out of range$/);
  rejects(smallWith('d', 1, 2 ** 53), /Entry 1 has a day out of range/);
  rejects(smallWith('d', 0, 1e308), /Entry 0 has a day out of range/);
  rejects(smallWith('d', 0, -1e308), /Entry 0 has a day out of range/);
  // The last days that do fit.
  assert.deepEqual(Array.from(prepareEveryone(smallWith('d', 0, 2147483637)).d).slice(0, 3), [2147483637, 2147483647, 2147483637]);
  assert.deepEqual(Array.from(prepareEveryone(smallWith('d', 2, 2147483637)).d).slice(0, 3), [10, 20, 2147483647]);
  assert.deepEqual(Array.from(prepareEveryone(smallWith('d', 5, 2147483607)).d).slice(3), [30, 40, 2147483647]);
  assert.deepEqual(Array.from(prepareEveryone(smallWith('d', 3, -2147483647)).d).slice(3), [-2147483647, -2147483637, -2147483632]);
});

test('rejected: a first result that is none', () => {
  rejects(smallWith('v', 0, 0), /^Entry 0 has no valid result$/);
  rejects(smallWith('v', 0, -1), /Entry 0 has no valid result/);         // a DNF
  rejects(smallWith('v', 2, 600.5), /^Entry 2 has no valid result$/);
  rejects(smallWith('v', 3, '550'), /Entry 3 has no valid result/);
  rejects(smallWith('v', 4, null), /Entry 4 has no valid result/);
  rejects(smallWith('v', 4, NaN), /Entry 4 has no valid result/);
  rejects(smallWith('v', 4, -Infinity), /Entry 4 has no valid result/);
  assert.equal(prepareEveryone(smallWith('v', 3, 1)).v[3], 1);           // the smallest result there can be
});

test('rejected: a result that does not fit into 32 bits', () => {
  rejects(smallWith('v', 0, 2147483648), /^Entry 0 has a result out of range$/);
  rejects(smallWith('v', 3, 1e308), /^Entry 3 has a result out of range$/);
  rejects(smallWith('v', 3, Infinity), /Entry 3 has no valid result/);
  assert.equal(prepareEveryone(smallWith('v', 3, 2147483647)).v[3], 2147483647);
  assert.deepEqual(Array.from(prepareEveryone(smallWith('v', 4, 2147483647)).v).slice(4), [2147483647, 2147483597]);
  // The largest value there is, an old-style multi-blind result, has plenty of room.
  assert.equal(prepareEveryone(smallWith('v', 3, 1999999999)).v[3], 1999999999);
});

test('rejected: two people who start on the same day in the wrong order', () => {
  // P and Q both start on day 10, P with 500 and Q with 600: the better result comes first.
  rejects(smallWith('v', 2, 499), /^Segments 0 and 1 are in the wrong order$/);
  rejects(smallWith('v', 2, 1), /Segments 0 and 1 are in the wrong order/);
  assert.equal(prepareEveryone(smallWith('v', 2, 500)).v[2], 500);       // the same result: the WCA id decides, which the file does not hold
  // Who starts later may start with anything (R, on day 40, starts with 300 against Q's 550) ...
  assert.equal(prepareEveryone(small()).v[4], 300);
  // ... and so may the first of the next country, even on the same day and with a better result.
  const file = small({ d: [10, 10, 0, 10, 10, 5], v: [500, 100, 600, 450, 300, 50] });
  assert.deepEqual(Array.from(prepareEveryone(file).d), [10, 20, 10, 10, 20, 25]);
  // If R starts on Q's day, R's 300 has to come before Q's 550.
  rejects(smallWith('d', 4, 0), /^Segments 2 and 3 are in the wrong order$/);
});

test('rejected: an entry that is not later than the one before it', () => {
  rejects(smallWith('d', 1, 0), /^Entry 1 is not later than the entry before it$/);      // two results on one day
  rejects(smallWith('d', 5, -3), /^Entry 5 is not later than the entry before it$/);
  assert.equal(prepareEveryone(smallWith('d', 1, 1)).d[1], 11);                           // the day after is fine
});

test('rejected: an entry that is no improvement', () => {
  rejects(smallWith('v', 1, 0), /^Entry 1 does not improve on the entry before it$/);    // the same result again
  rejects(smallWith('v', 5, -10), /^Entry 5 does not improve on the entry before it$/);  // a worse one
  rejects(smallWith('v', 1, 1.5), /^Entry 1 has no valid result$/);
  rejects(smallWith('v', 5, '50'), /Entry 5 has no valid result/);
  rejects(smallWith('v', 5, null), /Entry 5 has no valid result/);
  assert.equal(prepareEveryone(smallWith('v', 1, 1)).v[1], 499);
});

test('rejected: an improvement that leaves no result', () => {
  rejects(smallWith('v', 1, 500), /^Entry 1 improves on the entry before it by more than its whole result$/);
  rejects(smallWith('v', 5, 301), /^Entry 5 improves on the entry before it by more than its whole result$/);
  rejects(smallWith('v', 1, 1e308), /Entry 1 improves on the entry before it by more than its whole result/);
  assert.equal(prepareEveryone(smallWith('v', 1, 499)).v[1], 1);
});

test('rejected: a list of segments of one person that is no list', () => {
  rejects(small({ same: [7] }), /^List 0 of column same is not a list$/);
  rejects(small({ same: ['12'] }), /List 0 of column same is not a list/);
  rejects(small({ same: [null] }), /List 0 of column same is not a list/);
  rejects(small({ same: [{ 0: 1, 1: 2, length: 2 }] }), /List 0 of column same is not a list/);
  rejects(wider([[0, 2], new Int32Array([1, 3])]), /^List 1 of column same is not a list$/);
});

test('rejected: a person with fewer than two segments in such a list', () => {
  rejects(small({ same: [[1]] }), /^List 0 of column same has fewer than two segments$/);
  rejects(small({ same: [[]] }), /List 0 of column same has fewer than two segments/);
  rejects(wider([[0, 2], [3]]), /^List 1 of column same has fewer than two segments$/);
});

test('rejected: a list that points at a segment that does not exist', () => {
  rejects(small({ same: [[1, 4]] }), /^List 0 of column same points at an unknown segment$/);
  rejects(small({ same: [[-1, 2]] }), /List 0 of column same points at an unknown segment/);
  rejects(small({ same: [[1, 2.5]] }), /List 0 of column same points at an unknown segment/);
  rejects(small({ same: [[1, '2']] }), /List 0 of column same points at an unknown segment/);
  rejects(small({ same: [[1, null]] }), /List 0 of column same points at an unknown segment/);
  rejects(small({ same: [[[1], 2]] }), /List 0 of column same points at an unknown segment/);
  rejects(wider([[0, 2], [1, 1e308]]), /^List 1 of column same points at an unknown segment$/);
  assert.deepEqual(prepareEveryone(wider([[0, 3]])).same, [[0, 3]]);     // the first and the last one do exist
});

test('rejected: a list that is not in ascending order', () => {
  rejects(small({ same: [[2, 1]] }), /^List 0 of column same is not in ascending order$/);
  rejects(small({ same: [[1, 1]] }), /List 0 of column same is not in ascending order/);
  rejects(wider([[0, 3, 2]]), /List 0 of column same is not in ascending order/);
});

test('rejected: a segment that belongs to two people', () => {
  rejects(wider([[0, 2], [1, 2]]), /^Segment 2 is in two lists of column same$/);
  rejects(wider([[0, 2], [0, 3]]), /^Segment 0 is in two lists of column same$/);
  rejects(wider([[1, 2, 3], [0, 3]]), /Segment 3 is in two lists of column same/);
});

test('rejected: a person with two segments in one country', () => {
  rejects(small({ same: [[0, 1]] }), /^List 0 of column same has two segments of one country$/);
  rejects(small({ same: [[2, 3]] }), /List 0 of column same has two segments of one country/);
  rejects(wider([[0, 1, 2]]), /List 0 of column same has two segments of one country/);
  rejects(wider([[2, 3], [0, 1]]), /^List 1 of column same has two segments of one country$/);
});

test('rejected: lists that are not ordered by their first segment', () => {
  rejects(wider([[1, 2], [0, 3]]), /^The lists of column same are not in order$/);
  rejects(wider([[1, 3], [0, 2]]), /The lists of column same are not in order/);
  assert.equal(prepareEveryone(wider([[0, 3], [1, 2]])).people, 2);
});

test('absurd sizes are turned down at once, without a walk through them', () => {
  // A list that claims a length without holding anything costs nothing to make - and must cost nothing to refuse.
  const hollow = (length) => {
    const list = [];
    list.length = length;
    return list;
  };
  const started = performance.now();
  rejects(small({ d: hollow(20000001), v: hollow(20000001) }), /^The file is too large: 20000001 entries \(at most 20000000 are read\)$/);
  rejects(small({ d: hollow(4294967295), v: hollow(4294967295) }), /The file is too large: 4294967295 entries/);
  // The largest size that is looked at fails for what is in it, not for its size.
  rejects(small({ d: hollow(20000000), v: hollow(20000000) }), /^Column n adds up to 6 entries, columns d and v have 20000000$/);
  rejects(small({ v: hollow(4294967295) }), /Columns d and v differ in length: 6 and 4294967295 numbers/);
  rejects(small({ n: hollow(4294967295) }), /Column n lists 4294967295 segments for 6 entries/);
  rejects(small({ countries: hollow(4294967295), counts: hollow(4294967295) }), /Column countries lists 4294967295 countries for 4 segments/);
  rejects(small({ counts: hollow(4294967295) }), /Column counts has 4294967295 numbers for 2 countries/);
  rejects(small({ same: hollow(4294967295) }), /List 0 of column same is not a list/);
  rejects(small({ same: [hollow(4294967295)] }), /List 0 of column same points at an unknown segment/);
  rejects(wider([[0, 2], hollow(4294967295)]), /List 1 of column same points at an unknown segment/);
  // Within the limit, but hollow all the same: refused at the first hole.
  const million = 1000000;
  rejects({ schema: 2, event: 'x', kind: 'single', countries: ['X'], counts: [million], n: hollow(million), d: hollow(million),
    v: hollow(million), same: [] }, /Segment 0 has an invalid number of entries/);
  rejects({ schema: 2, event: 'x', kind: 'single', countries: ['X'], counts: [1], n: [million], d: hollow(million),
    v: hollow(million), same: [] }, /Entry 0 has no valid day/);

  // Numbers that claim more than there is.
  rejects(small({ counts: [1e308, 1e308] }), /Column counts adds up to more than the 4 segments/);
  rejects(small({ counts: [2 ** 53, 2] }), /Column counts adds up to more than the 4 segments/);
  rejects(small({ counts: [2, 2 ** 32 + 2] }), /Column counts adds up to more than the 4 segments/);
  rejects(small({ counts: [Infinity, 2] }), /Country "X" has an invalid number of segments/);
  rejects(small({ n: [2 ** 31, 1, 1, 2] }), /Column n adds up to more than the 6 entries/);
  rejects(small({ n: [2, 1, 1, 2 ** 32 + 2] }), /Column n adds up to more than the 6 entries/);
  rejects(small({ n: [1e308, 1e308, 1e308, 1e308] }), /Column n adds up to more than the 6 entries/);
  assert.ok(performance.now() - started < 5000, 'refusing took far too long');
});

test('error messages stay short and run no code of the file', () => {
  const long = 'A'.repeat(100000);
  assert.throws(() => prepareEveryone(small({ countries: [long, long] })), (error) => {
    assert.match(error.message, /^Country "A{40}\.\.\." is listed twice$/);
    return true;
  });
  assert.throws(() => prepareEveryone(small({ countries: [`${long}B`, long] })), (error) => {
    assert.ok(error.message.length < 200);
    assert.match(error.message, /not in ascending order/);
    return true;
  });
  // An id is quoted the way JSON does it, so a message stays one line whatever the id holds.
  rejects(small({ countries: ['a"b\n', 'a"b\n'] }), /^Country "a\\"b\\n" is listed twice$/);
  const trap = {
    toString() { throw new Error('toString was called'); },
    valueOf() { throw new Error('valueOf was called'); },
    toJSON() { throw new Error('toJSON was called'); },
  };
  rejects(small({ schema: trap }), /^Data schema an object is not supported/);
  rejects(small({ kind: trap }), /^Unexpected kind an object /);
  rejects(small({ schema: [2] }), /Data schema a list is not supported/);
  rejects(small({ schema: null }), /Data schema null is not supported/);
  rejects(small({ schema: true }), /Data schema true is not supported/);
  rejects(small({ kind: Symbol('single') }), /Unexpected kind a symbol /);
  rejects(small({ kind: 2n }), /Unexpected kind a bigint /);
  rejects(small({ kind: () => 'single' }), /Unexpected kind a function /);
  rejects(small({ kind: 'x'.repeat(41) }), /^Unexpected kind "x{40}\.\.\." /);
  rejects(small({ kind: 'x'.repeat(40) }), /^Unexpected kind "x{40}" /);
  rejects(small({ event: trap }), /does not say which event/);
  rejects(small({ countries: ['X', trap] }), /Country 1 has no id/);
  rejects(small({ counts: [2, trap] }), /Country "Y" has an invalid number of segments/);
  rejects(smallWith('n', 0, trap), /Segment 0 has an invalid number of entries/);
  rejects(smallWith('d', 0, trap), /Entry 0 has no valid day/);
  rejects(smallWith('v', 1, trap), /Entry 1 has no valid result/);
  rejects(small({ same: [[1, trap]] }), /points at an unknown segment/);
});

test('every part of a file is read exactly once', () => {
  // Whatever the checks have seen is what is used: a value that changes between two looks at it cannot slip through.
  const reads = new Map();
  const counted = (target, label) => new Proxy(target, {
    get(object, key, receiver) {
      if (typeof key === 'string') reads.set(`${label}.${key}`, (reads.get(`${label}.${key}`) || 0) + 1);
      return Reflect.get(object, key, receiver);
    },
  });
  const raw = small();
  for (const column of ['countries', 'counts', 'n', 'd', 'v']) raw[column] = counted(raw[column], column);
  raw.same = counted(raw.same.map((list, i) => counted(list, `same[${i}]`)), 'same');
  const everyone = prepareEveryone(counted(raw, 'file'));
  assert.deepEqual([everyone.segments, everyone.entries, everyone.people], [4, 6, 3]);
  assert.deepEqual(Array.from(reads).filter(([, count]) => count !== 1), []);
  const expected = ['file.schema', 'file.event', 'file.kind', 'file.countries', 'file.counts', 'file.n', 'file.d', 'file.v', 'file.same',
    'countries.length', 'countries.0', 'countries.1', 'counts.length', 'counts.0', 'counts.1',
    'n.length', 'n.0', 'n.1', 'n.2', 'n.3', 'd.length', 'd.0', 'd.1', 'd.2', 'd.3', 'd.4', 'd.5',
    'v.length', 'v.0', 'v.1', 'v.2', 'v.3', 'v.4', 'v.5', 'same.length', 'same.0', 'same[0].length', 'same[0].0', 'same[0].1'];
  assert.deepEqual(Array.from(reads.keys()).sort(), expected.sort());

  // A file that answers differently every time it is asked gets no second chance to.
  let asked = 0;
  const shifty = small();
  Object.defineProperty(shifty, 'kind', { get: () => (asked++ === 0 ? 'single' : { toString: () => 'average' }) });
  assert.equal(prepareEveryone(shifty).kind, 'single');
  assert.equal(asked, 1);
});

// ---------- results as people type them ----------

const NBSP = ch(0xA0);
const FULL_WIDTH_12 = ch(0xFF11, 0xFF12);       // the digits 1 and 2 as East Asian keyboards can type them

// What was typed, the event's format, the kind, and the value that comes out - or what the sentence says.
const TYPED = [
  // Times: seconds, minutes:seconds, hours:minutes:seconds; up to two decimals.
  ['7.5', 'time', 'single', 750],
  ['7.50', 'time', 'single', 750],
  ['7,50', 'time', 'single', 750],
  ['7', 'time', 'single', 700],
  ['07.50', 'time', 'single', 750],
  ['0.99', 'time', 'single', 99],
  ['0.01', 'time', 'single', 1],
  ['0.1', 'time', 'single', 10],
  ['59.99', 'time', 'single', 5999],
  ['60', 'time', 'single', 6000],
  ['83.45', 'time', 'single', 8345],                      // 1:23.45, written in seconds
  ['100000', 'time', 'single', 10000000],
  [' 1:02.30 ', 'time', 'single', 6230],
  ['1:02.3', 'time', 'single', 6230],
  ['1:02', 'time', 'single', 6200],
  ['1:02,30', 'time', 'single', 6230],
  ['0:07.50', 'time', 'single', 750],
  ['00:07.5', 'time', 'single', 750],
  ['59:59.99', 'time', 'single', 359999],
  ['60:00', 'time', 'single', 360000],                    // the part in front may be as large as it likes
  ['75:00.00', 'time', 'single', 450000],
  ['1:00:00', 'time', 'single', 360000],
  ['1:02:04.12', 'time', 'single', 372412],
  ['1:23:45', 'time', 'single', 502500],
  ['01:02:03', 'time', 'single', 372300],
  ['99:59:59.99', 'time', 'single', 35999999],            // the longest time there is
  ['5999:59.99', 'time', 'single', 35999999],
  ['359999.99', 'time', 'single', 35999999],
  ['\t7.5\n', 'time', 'single', 750],
  [`${NBSP}7.5${NBSP}`, 'time', 'single', 750],
  ['7.5', 'time', 'average', 750],
  ['1:02:04.12', 'time', 'average', 372412],
  ['', 'time', 'single', /^Write a time like 7\.50 or 1:23\.45\.$/],
  ['   ', 'time', 'single', /Write a time like/],
  ['abc', 'time', 'single', /Write a time like/],
  ['1e3', 'time', 'single', /Write a time like/],
  ['7.', 'time', 'single', /Write a time like/],
  ['.5', 'time', 'single', /Write a time like/],
  ['7..5', 'time', 'single', /Write a time like/],
  ['7.5.1', 'time', 'single', /Write a time like/],
  ['1,234.56', 'time', 'single', /Write a time like/],
  ['1.02.30', 'time', 'single', /Write a time like/],                         // minutes are set off with a colon
  ['1.02,30', 'time', 'single', /Write a time like/],
  ['7,5,0', 'time', 'single', /Write a time like/],
  ['-7.5', 'time', 'single', /Write a time like/],
  ['+7.5', 'time', 'single', /Write a time like/],
  ['7.5s', 'time', 'single', /Write a time like/],
  ['7 .5', 'time', 'single', /Write a time like/],
  ['7. 5', 'time', 'single', /Write a time like/],
  ['1: 02.30', 'time', 'single', /Write a time like/],
  ['1:02:03:04', 'time', 'single', /Write a time like/],
  [':30', 'time', 'single', /Write a time like/],
  ['1:', 'time', 'single', /Write a time like/],
  ['1::02', 'time', 'single', /Write a time like/],
  ['1:02.', 'time', 'single', /Write a time like/],
  ['0x10', 'time', 'single', /Write a time like/],
  ['Infinity', 'time', 'single', /Write a time like/],
  ['NaN', 'time', 'single', /Write a time like/],
  ['DNF', 'time', 'single', /Write a time like/],
  ['12/13 58:21', 'time', 'single', /Write a time like/],
  ['7.5\n7.5', 'time', 'single', /Write a time like/],
  [FULL_WIDTH_12, 'time', 'single', /Write a time like/],
  [`7${ch(0xFF0E)}5`, 'time', 'single', /Write a time like/],                 // a full-width full stop
  ['1'.repeat(41), 'time', 'single', /Write a time like/],                    // longer than any result
  ['1:2.3', 'time', 'single', /^Write two digits after a colon, like 1:02\.30\.$/],
  ['1:2', 'time', 'single', /two digits after a colon/],
  ['1:002', 'time', 'single', /two digits after a colon/],
  ['1:123.45', 'time', 'single', /two digits after a colon/],
  ['1:2:03', 'time', 'single', /two digits after a colon/],
  ['1:02:3', 'time', 'single', /two digits after a colon/],
  ['1:002:03', 'time', 'single', /two digits after a colon/],
  ['1:60.00', 'time', 'single', /^After a colon, write a number below 60, like 1:59\.99\.$/],
  ['1:99', 'time', 'single', /a number below 60/],
  ['1:60:00', 'time', 'single', /a number below 60/],
  ['1:00:60', 'time', 'single', /a number below 60/],
  ['59.999', 'time', 'single', /^Write a time with two decimals at most, like 7\.50\.$/],
  ['1:02.345', 'time', 'single', /two decimals at most/],
  ['0.001', 'time', 'single', /two decimals at most/],
  ['7.500', 'time', 'single', /two decimals at most/],
  ['0', 'time', 'single', /^Write a time greater than zero\.$/],
  ['0.00', 'time', 'single', /greater than zero/],
  ['000', 'time', 'single', /greater than zero/],
  ['0:00', 'time', 'single', /greater than zero/],
  ['0:00:00.00', 'time', 'single', /greater than zero/],
  ['100:00:00', 'time', 'single', /^Write a time below 100 hours\.$/],
  ['6000:00', 'time', 'single', /below 100 hours/],
  ['360000', 'time', 'single', /below 100 hours/],
  ['360000.00', 'time', 'single', /below 100 hours/],
  ['99999999999999999999', 'time', 'single', /below 100 hours/],
  ['9'.repeat(40), 'time', 'single', /below 100 hours/],

  // Fewest moves, single: a whole number.
  ['24', 'number', 'single', 24],
  ['1', 'number', 'single', 1],
  ['999', 'number', 'single', 999],
  ['024', 'number', 'single', 24],
  [' 24 ', 'number', 'single', 24],
  ['', 'number', 'single', /^Write a number of moves like 24\.$/],
  ['abc', 'number', 'single', /Write a number of moves like 24/],
  ['24 moves', 'number', 'single', /Write a number of moves like 24/],
  ['-24', 'number', 'single', /Write a number of moves like 24/],
  ['2 4', 'number', 'single', /Write a number of moves like 24/],
  ['1e2', 'number', 'single', /Write a number of moves like 24/],
  ['24.', 'number', 'single', /Write a number of moves like 24/],
  ['0:24', 'number', 'single', /Write a number of moves like 24/],
  [FULL_WIDTH_12, 'number', 'single', /Write a number of moves like 24/],
  ['24.5', 'number', 'single', /^Write a whole number of moves, like 24\.$/],
  ['24,5', 'number', 'single', /whole number of moves/],
  ['24.0', 'number', 'single', /whole number of moves/],
  ['24.00', 'number', 'single', /whole number of moves/],
  ['0', 'number', 'single', /^Write a number of moves from 1 to 999\.$/],
  ['000', 'number', 'single', /from 1 to 999/],
  ['1000', 'number', 'single', /from 1 to 999/],
  ['99999999999999999999', 'number', 'single', /from 1 to 999/],

  // Fewest moves, mean: up to two decimals, stored times 100.
  ['25.33', 'number', 'average', 2533],
  ['25,33', 'number', 'average', 2533],
  ['25', 'number', 'average', 2500],
  ['25.3', 'number', 'average', 2530],
  ['25.30', 'number', 'average', 2530],
  ['25.03', 'number', 'average', 2503],
  ['0.01', 'number', 'average', 1],
  ['0.1', 'number', 'average', 10],
  ['999.99', 'number', 'average', 99999],
  ['999', 'number', 'average', 99900],
  ['016.67', 'number', 'average', 1667],
  ['', 'number', 'average', /^Write a number of moves like 25\.33\.$/],
  ['abc', 'number', 'average', /Write a number of moves like 25\.33/],
  ['25.', 'number', 'average', /Write a number of moves like 25\.33/],
  ['.5', 'number', 'average', /Write a number of moves like 25\.33/],
  ['25.3.3', 'number', 'average', /Write a number of moves like 25\.33/],
  ['25.333', 'number', 'average', /^Write a number of moves with two decimals at most, like 25\.33\.$/],
  ['999.999', 'number', 'average', /two decimals at most/],
  ['0', 'number', 'average', /^Write a number of moves greater than zero\.$/],
  ['0.00', 'number', 'average', /greater than zero/],
  ['1000', 'number', 'average', /^Write a number of moves below 1000\.$/],
  ['1000.00', 'number', 'average', /below 1000/],
  ['99999999999999999999', 'number', 'average', /below 1000/],

  // Multi-blind: solved/attempted and the time in whole seconds. 0DDTTTTTMM with DD = 99 - (solved - missed).
  ['12/13 58:21', 'multi', 'single', 880350101],          // 11 points, 3501 seconds, 1 missed
  ['62/65 57:47', 'multi', 'single', 400346703],
  ['2/2 1:30', 'multi', 'single', 970009000],
  ['2/2 0:30', 'multi', 'single', 970003000],
  ['1/2 5:00', 'multi', 'single', 990030001],             // 0 points: half of the cubes is just enough
  ['3/3 4:05', 'multi', 'single', 960024500],
  ['24/24 2:15:00', 'multi', 'single', 750810000],
  ['12/13 1:02:03', 'multi', 'single', 880372301],
  ['12/13 60:00', 'multi', 'single', 880360001],          // an hour, written in minutes
  ['12/13 0:01', 'multi', 'single', 880000101],
  ['50/99 59:59', 'multi', 'single', 980359949],
  ['99/99 0:01', 'multi', 'single', 100],                 // the best result that can be written
  ['99/99 27:46:38', 'multi', 'single', 9999800],         // the longest time the code has room for
  ['2/3 27:46:38', 'multi', 'single', 989999801],
  ['12/13  58:21', 'multi', 'single', 880350101],
  ['12/13\t58:21', 'multi', 'single', 880350101],
  [' 12/13 58:21 ', 'multi', 'single', 880350101],
  [`12/13${NBSP}58:21`, 'multi', 'single', 880350101],
  ['012/013 058:21', 'multi', 'single', 880350101],
  ['12/13 58:21', 'multi', 'average', 880350101],         // there are no multi-blind averages; the kind changes nothing
  ['', 'multi', 'single', /^Write the cubes solved, the cubes attempted and the time, like 12\/13 58:21\.$/],
  ['abc', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12/', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['/13 58:21', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12 / 13 58:21', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12\\13 58:21', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12-13 58:21', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12/13/14 58:21', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12.5/13 58:21', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12/1358:21', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['58:21', 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  [`${FULL_WIDTH_12}/13 58:21`, 'multi', 'single', /Write the cubes solved, the cubes attempted and the time/],
  ['12/13', 'multi', 'single', /^Add the time, like 12\/13 58:21\.$/],
  ['2/2', 'multi', 'single', /Add the time/],
  ['13/12 10:00', 'multi', 'single', /^Write the cubes solved before the cubes attempted, like 12\/13 58:21\.$/],
  ['3/2', 'multi', 'single', /cubes solved before the cubes attempted/],
  ['99/98 10:00', 'multi', 'single', /cubes solved before the cubes attempted/],
  ['1/1 1:00', 'multi', 'single', /^Write between 2 and 99 cubes attempted, like 12\/13 58:21\.$/],
  ['0/0 1:00', 'multi', 'single', /between 2 and 99 cubes attempted/],
  ['0/1', 'multi', 'single', /between 2 and 99 cubes attempted/],
  ['100/100 59:00', 'multi', 'single', /between 2 and 99 cubes attempted/],
  ['50/100 59:00', 'multi', 'single', /between 2 and 99 cubes attempted/],
  ['0/2 5:00', 'multi', 'single', /^Write a result with at least half of the cubes solved, like 12\/13 58:21\.$/],
  ['1/3 10:00', 'multi', 'single', /at least half of the cubes solved/],
  ['49/99 59:00', 'multi', 'single', /at least half of the cubes solved/],
  ['12/13 58', 'multi', 'single', /^Write the time in minutes and whole seconds, like 12\/13 58:21\.$/],
  ['12/13 3501', 'multi', 'single', /minutes and whole seconds/],
  ['12/13 58:21.5', 'multi', 'single', /minutes and whole seconds/],
  ['12/13 58:21,00', 'multi', 'single', /minutes and whole seconds/],
  ['12/13 58.21', 'multi', 'single', /minutes and whole seconds/],
  ['12/13 abc', 'multi', 'single', /minutes and whole seconds/],
  ['12/13 58:21 x', 'multi', 'single', /minutes and whole seconds/],
  ['12/13 58: 21', 'multi', 'single', /minutes and whole seconds/],
  ['12/13 1:2:3:4', 'multi', 'single', /minutes and whole seconds/],
  ['12/13 58:2', 'multi', 'single', /^Write two digits after a colon, like 12\/13 58:07\.$/],
  ['12/13 1:2:03', 'multi', 'single', /two digits after a colon/],
  ['12/13 58:021', 'multi', 'single', /two digits after a colon/],
  ['12/13 58:60', 'multi', 'single', /^After a colon, write a number below 60, like 12\/13 58:21\.$/],
  ['12/13 1:60:00', 'multi', 'single', /a number below 60/],
  ['12/13 0:00', 'multi', 'single', /^Write a time greater than zero\.$/],
  ['99/99 0:00:00', 'multi', 'single', /greater than zero/],
  ['99/99 27:46:39', 'multi', 'single', /^Write a time of at most 27:46:38\.$/],
  ['12/13 100:00:00', 'multi', 'single', /at most 27:46:38/],
  ['12/13 99999:00', 'multi', 'single', /at most 27:46:38/],
  ['12/13 1666:39', 'multi', 'single', /at most 27:46:38/],
];

// The only two answers there are: a value that is a result, or one sentence.
function checkAnswer(answer, label) {
  assert.equal(typeof answer, 'object', label);
  if ('value' in answer) {
    assert.deepEqual(Object.keys(answer), ['value'], label);
    assert.ok(Number.isSafeInteger(answer.value) && answer.value > 0, `${label}: ${answer.value}`);
  } else {
    assert.deepEqual(Object.keys(answer), ['error'], label);
    assert.equal(typeof answer.error, 'string', label);
    assert.match(answer.error, /^[A-Z][^\n]{10,90}\.$/, label);       // one sentence, and a short one
  }
}

test('results are read the way people type them', () => {
  for (const [text, format, kind, expected] of TYPED) {
    const label = `${JSON.stringify(text)} as ${format} ${kind}`;
    const answer = parseResult(text, format, kind);
    checkAnswer(answer, label);
    if (typeof expected === 'number') assert.deepEqual(answer, { value: expected }, label);
    else assert.match(answer.error || '', expected, label);
  }
});

test('whatever is handed over, the answer is a value or one sentence', () => {
  const trap = { toString() { throw new Error('toString was called'); }, valueOf() { throw new Error('valueOf was called'); } };
  const odd = [undefined, null, 750, 7.5, 0, NaN, true, false, {}, [], ['7.5'], trap, Symbol('7.5'), 7n, () => '7.5', new Date(0)];
  for (const [format, kind, sentence] of [
    ['time', 'single', /Write a time like 7\.50 or 1:23\.45/], ['time', 'average', /Write a time like/],
    ['number', 'single', /Write a number of moves like 24\./], ['number', 'average', /Write a number of moves like 25\.33/],
    ['multi', 'single', /Write the cubes solved/],
  ]) {
    for (const text of odd) {
      const answer = parseResult(text, format, kind);
      checkAnswer(answer, `${typeof text} as ${format}`);
      assert.match(answer.error, sentence);         // only text is read, a number is not
    }
    for (const text of ['7.5 '.repeat(1000000), ' '.repeat(1000000), '9'.repeat(1000), ch(0), `7.5${ch(0)}`, ch(0xD800), `7${ch(0xFEFF)}5`]) {
      const answer = parseResult(text, format, kind);
      checkAnswer(answer, `${text.length} characters as ${format}`);
      assert.match(answer.error, sentence);
    }
    // White space is ignored around a result, however much of it there is.
    const padded = `${' '.repeat(1000)}${resultHint(format, kind).split(' or ')[0]}${'\n'.repeat(1000)}`;
    assert.ok(parseResult(padded, format, kind).value > 0);
  }
  // An event format the page does not know is shown as a time by format.js, so it is read as one; a kind
  // that is not "average" is a single.
  assert.deepEqual(parseResult('1:02.30', undefined, undefined), { value: 6230 });
  assert.deepEqual(parseResult('1:02.30', 'something new', 'single'), { value: 6230 });
  assert.deepEqual(parseResult('24', 'number', undefined), { value: 24 });
  assert.match(parseResult('24.5', 'number', 'best').error, /whole number/);
});

test('the hint for the field is something that can be typed', () => {
  assert.equal(resultHint('time', 'single'), '7.50 or 1:23.45');
  assert.equal(resultHint('time', 'average'), '7.50 or 1:23.45');
  assert.equal(resultHint('number', 'single'), '24');
  assert.equal(resultHint('number', 'average'), '25.33');
  assert.equal(resultHint('multi', 'single'), '12/13 58:21');
  assert.equal(resultHint(undefined, undefined), '7.50 or 1:23.45');
  assert.equal(resultHint('something new', 'single'), '7.50 or 1:23.45');
  const expected = {
    'time single': [750, 8345], 'time average': [750, 8345], 'number single': [24], 'number average': [2533], 'multi single': [880350101],
  };
  for (const [key, values] of Object.entries(expected)) {
    const [format, kind] = key.split(' ');
    const examples = resultHint(format, kind).split(' or ');
    assert.deepEqual(examples.map((example) => parseResult(example, format, kind)), values.map((value) => ({ value })), key);
    // The sentence for an empty field quotes the hint.
    assert.ok(parseResult('', format, kind).error.includes(resultHint(format, kind)), key);
  }
});

test('whatever the page prints for a result reads back as that result', () => {
  const random = seeded(4538);
  const back = (value, format, kind) => parseResult(formatResult(value, format, kind), format, kind);

  // Times: the corners of every way of writing them and a few thousand values in between.
  const times = [1, 9, 10, 99, 100, 101, 5999, 6000, 6001, 359999, 360000, 360001, 35999998, 35999999];
  for (let i = 0; i < 4000; i++) times.push(random.int(1, [6000, 360000, 35999999][i % 3]));
  for (const kind of ['single', 'average']) {
    for (const value of times) assert.deepEqual(back(value, 'time', kind), { value }, `time ${kind} ${value}`);
  }
  assert.match(parseResult(formatResult(36000000, 'time', 'single'), 'time', 'single').error, /below 100 hours/);

  // Moves: every single and every mean there can be.
  for (let value = 1; value <= 999; value++) assert.equal(back(value, 'number', 'single').value, value);
  for (let value = 1; value <= 99999; value++) {
    if (back(value, 'number', 'average').value !== value) assert.fail(`number average ${value}`);
  }

  // Multi-blind: every score there can be, each with the corners of the time and two times in between.
  let scores = 0;
  for (let attempted = 2; attempted <= 99; attempted++) {
    for (let solved = Math.ceil(attempted / 2); solved <= attempted; solved++) {
      scores++;
      const missed = attempted - solved;
      for (const seconds of [1, 59, 60, 3599, 3600, 99998, random.int(1, 3600), random.int(1, 99998)]) {
        const value = (99 - (solved - missed)) * 10000000 + seconds * 100 + missed;
        const label = `${solved}/${attempted} in ${seconds} seconds`;
        assert.deepEqual(decodeMulti(value), { solved, attempted, missed, points: solved - missed, seconds }, label);
        assert.deepEqual(back(value, 'multi', 'single'), { value }, label);
        // Typed in minutes and seconds and with hours.
        const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
        assert.deepEqual(parseResult(`${solved}/${attempted} ${Math.floor(seconds / 60)}:${pad2(s)}`, 'multi', 'single'), { value }, label);
        assert.deepEqual(parseResult(`${solved}/${attempted} ${h}:${pad2(m)}:${pad2(s)}`, 'multi', 'single'), { value }, label);
      }
    }
  }
  assert.equal(scores, 2548);
});

test('times typed in every accepted way come out as hundredths of a second', () => {
  const random = seeded(20793);
  let checked = 0;
  for (let i = 0; i < 3000; i++) {
    const hours = random.pick([0, 0, 0, 1, random.int(0, 99)]);
    const minutes = random.pick([0, 0, random.int(0, 59)]);
    const seconds = random.int(0, 59);
    const centis = random.pick([0, random.int(0, 9) * 10, random.int(0, 99)]);
    const wholeSeconds = (hours * 60 + minutes) * 60 + seconds;
    const value = wholeSeconds * 100 + centis;
    if (value === 0) continue;
    const forms = [
      `${hours}:${pad2(minutes)}:${pad2(seconds)}.${pad2(centis)}`,
      `${hours * 60 + minutes}:${pad2(seconds)}.${pad2(centis)}`,
      `${wholeSeconds}.${pad2(centis)}`,
      `0${hours}:${pad2(minutes)}:${pad2(seconds)},${pad2(centis)}`,
      `  00${hours * 60 + minutes}:${pad2(seconds)},${pad2(centis)}\t`,
      `\n000${wholeSeconds},${pad2(centis)} `,
    ];
    if (centis % 10 === 0) {
      // One decimal counts tenths: 7.5 is 7.50.
      forms.push(`${hours}:${pad2(minutes)}:${pad2(seconds)}.${centis / 10}`, `${hours * 60 + minutes}:${pad2(seconds)},${centis / 10}`,
        `${wholeSeconds}.${centis / 10}`);
    }
    if (centis === 0) forms.push(`${hours}:${pad2(minutes)}:${pad2(seconds)}`, `${hours * 60 + minutes}:${pad2(seconds)}`, `${wholeSeconds}`);
    for (const form of forms) {
      assert.deepEqual(parseResult(form, 'time', i % 2 === 0 ? 'single' : 'average'), { value }, JSON.stringify(form));
      checked++;
    }
  }
  assert.ok(checked > 20000);
});

test('whatever is typed, a value that comes out is one the page can print and read back', () => {
  const random = seeded(1982);
  const digits = () => {
    let text = '';
    for (let k = random.int(1, 3); k > 0; k--) text += random.pick(['0', '0', '1', '2', '5', '6', '9']);
    return text;
  };
  const cubes = () => String(random.int(0, 14));
  const afterColon = () => random.pick([pad2(random.int(0, 59)), pad2(random.int(0, 59)), pad2(random.int(60, 99)), String(random.int(0, 9))]);
  // Texts with the outline of a result, and now and then a character too many, too few or out of place.
  const shapes = {
    time: [() => digits(), () => `${digits()}.${digits()}`, () => `${digits()}:${digits()}`, () => `${digits()}:${digits()}.${digits()}`,
      () => `${digits()}:${digits()}:${digits()}`, () => `${digits()}:${digits()}:${digits()},${digits()}`],
    number: [() => digits(), () => `${digits()}.${digits()}`, () => `${digits()},${digits()}`],
    multi: [() => `${cubes()}/${cubes()} ${random.int(0, 70)}:${afterColon()}`,
      () => `${cubes()}/${cubes()} ${random.int(0, 30)}:${afterColon()}:${afterColon()}`,
      () => `${cubes()}/${cubes()} ${digits()}:${digits()}`, () => `${cubes()}/${cubes()}`, () => `${digits()}/${digits()} ${digits()}`],
  };
  const noise = ['0', '5', ':', '.', ',', '/', ' ', 'a', '-', ''];
  for (const [format, kind] of [['time', 'single'], ['time', 'average'], ['number', 'single'], ['number', 'average'], ['multi', 'single']]) {
    let values = 0;
    let errors = 0;
    for (let i = 0; i < 10000; i++) {
      let text = random.pick(shapes[format])();
      if (random.next() < 0.2) {
        const at = random.int(0, text.length);
        text = text.slice(0, at) + random.pick(noise) + text.slice(at + random.int(0, 1));
      }
      const label = `${JSON.stringify(text)} as ${format} ${kind} (case ${i})`;
      const answer = parseResult(text, format, kind);
      checkAnswer(answer, label);
      if ('value' in answer) {
        values++;
        assert.deepEqual(parseResult(formatResult(answer.value, format, kind), format, kind), answer, label);
      } else {
        errors++;
      }
    }
    // Enough of both for the checks above to mean something.
    assert.ok(values > 300 && errors > 300, `${format} ${kind}: ${values} values, ${errors} sentences`);
  }
});

// ---------- against a slow and obvious calculation, on files that are made up ----------

// The countries of the made-up files: [id, region key, continent]. Three of them are missing from
// meta.json and count for the world only; three have names that a careless program trips over; the
// last two sort differently by code point than by UTF-16 unit.
const COUNTRIES = [
  ['Atlantis', '', ''],
  ['Canada', 'CA', 'north-america'],
  ['Germany', 'DE', 'europe'],
  ['Japan', 'JP', 'asia'],
  ['Kenya', 'KE', 'africa'],
  ['Poland', 'PL', 'europe'],
  ['USA', 'US', 'north-america'],
  ['__proto__', '', ''],
  ['constructor', 'XC', 'europe'],
  ['toString', 'XT', 'asia'],
  [ch(0xFF21), 'XW', 'africa'],
  [ch(0x1F600), '', ''],
];
const madeUpMeta = {
  countries: Object.fromEntries(COUNTRIES.filter(([, key]) => key !== '').map(([id, key, continent]) => [id, [id, key, continent]])),
};
const REGIONS = ['world', 'north-america', 'europe', 'asia', 'africa', 'oceania', 'CA', 'DE', 'JP', 'KE', 'PL', 'US', 'XC', 'XT', 'XW', 'XX'];
// Which countries a region is made of - written down once more, independently of js/core/stats.js.
const belongsTo = (region) => {
  const ids = new Set(COUNTRIES.filter(([, key, continent]) => region === 'world' || region === key || region === continent).map(([id]) => id));
  return (country) => ids.has(country);
};
const byCodePoint = (a, b) => {
  const x = Array.from(a, (character) => character.codePointAt(0));
  const y = Array.from(b, (character) => character.codePointAt(0));
  for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
};

// Makes up people: [{ id, results: [{ country, day, value }, ...] }]. For every country a person has
// results on different days, each better than the one before; `movers` is the share of people with
// results for more than one country.
function makePeople(random, shape) {
  const people = [];
  for (let i = 0; i < shape.people; i++) {
    const homes = new Set([random.pick(shape.countries)]);
    if (random.next() < shape.movers) {
      for (let more = random.int(1, 2); more > 0; more--) homes.add(random.pick(shape.countries));
    }
    const results = [];
    for (const country of homes) {
      const days = new Set();
      const wanted = Math.min(random.int(1, shape.maxEntries), shape.days[1] - shape.days[0] + 1);
      while (days.size < wanted) days.add(random.int(shape.days[0], shape.days[1]));
      const sorted = Array.from(days).sort((a, b) => a - b);
      let value = random.int(shape.values[0] + sorted.length - 1, shape.values[1]);
      sorted.forEach((day, k) => {
        results.push({ country, day, value });
        const left = sorted.length - 1 - k;                         // improvements still to come
        if (left > 0) value -= random.int(1, Math.floor((value - shape.values[0]) / left));
      });
    }
    people.push({ id: `2020TEST${pad2(i)}`, results });
  }
  return people;
}

// Writes people into an everyone file, following the description at the top of js/core/lookup.js to the letter.
function writeEveryone(people) {
  const segments = [];
  for (const person of people) {
    const byCountry = new Map();
    for (const { country, day, value } of person.results) {
      if (!byCountry.has(country)) byCountry.set(country, []);
      byCountry.get(country).push([day, value]);
    }
    for (const [country, entries] of byCountry) segments.push({ person, country, entries });
  }
  segments.sort((a, b) => byCodePoint(a.country, b.country) || a.entries[0][0] - b.entries[0][0] || a.entries[0][1] - b.entries[0][1]
    || (a.person.id < b.person.id ? -1 : 1));
  const file = { schema: 2, event: 'made-up', kind: 'single', countries: [], counts: [], n: [], d: [], v: [], same: [] };
  const positions = new Map();
  segments.forEach((segment, position) => {
    const opensCountry = position === 0 || segments[position - 1].country !== segment.country;
    if (opensCountry) {
      file.countries.push(segment.country);
      file.counts.push(0);
    }
    file.counts[file.counts.length - 1]++;
    file.n.push(segment.entries.length);
    segment.entries.forEach(([day, value], k) => {
      if (k > 0) {
        file.d.push(day - segment.entries[k - 1][0]);
        file.v.push(segment.entries[k - 1][1] - value);
      } else {
        file.d.push(opensCountry ? day : day - segments[position - 1].entries[0][0]);
        file.v.push(value);
      }
    });
    if (!positions.has(segment.person)) positions.set(segment.person, []);
    positions.get(segment.person).push(position);
  });
  file.same = Array.from(positions.values()).filter((list) => list.length > 1).sort((a, b) => a[0] - b[0]);
  return file;
}

// Reads a file the slow and obvious way: one plain object per person, with every result written out.
function readNaively(file) {
  const segments = [];
  let entry = 0;
  file.countries.forEach((country, c) => {
    let startOfTheOneBefore = null;
    for (let i = 0; i < file.counts[c]; i++) {
      const results = [];
      for (let k = 0; k < file.n[segments.length]; k++, entry++) {
        if (k > 0) {
          results.push({ country, day: results[k - 1].day + file.d[entry], value: results[k - 1].value - file.v[entry] });
        } else {
          results.push({ country, day: startOfTheOneBefore === null ? file.d[entry] : startOfTheOneBefore + file.d[entry], value: file.v[entry] });
        }
      }
      startOfTheOneBefore = results[0].day;
      segments.push(results);
    }
  });
  const people = [];
  const owner = new Map();
  for (const list of file.same) {
    const person = { results: [] };
    people.push(person);
    for (const position of list) owner.set(position, person);
  }
  segments.forEach((results, position) => {
    if (!owner.has(position)) {
      owner.set(position, { results: [] });
      people.push(owner.get(position));
    }
    owner.get(position).results.push(...results);
  });
  return people;
}

function placeNaively(people, inRegion, day, value) {
  let better = 0;
  let equal = 0;
  let total = 0;
  for (const person of people) {
    const sofar = person.results.filter((result) => inRegion(result.country) && result.day <= day).map((result) => result.value);
    if (sofar.length === 0) continue;
    const best = Math.min(...sofar);
    total++;
    if (best < value) better++;
    if (best === value) equal++;
  }
  return { better, equal, total };
}

function crossingsNaively(people, inRegion, value) {
  const days = [];
  for (const person of people) {
    const better = person.results.filter((result) => inRegion(result.country) && result.value < value).map((result) => result.day);
    if (better.length > 0) days.push(Math.min(...better));
  }
  return days.sort((a, b) => a - b);
}

// One line per person, so that two sets of people can be compared whatever order they come in.
const fingerprint = (people) => people.map((person) => person.results.map((r) => `${r.country} ${r.day} ${r.value}`).sort().join(', ')).sort();

// The made-up files differ in everything that matters: how many people and countries, how crowded
// the days and the values are (same days and shared places need crowding), how long the segments are
// and how many people have several.
function shapeOf(index, random) {
  const countries = COUNTRIES.map(([id]) => id).filter(() => random.next() < [0.2, 0.5, 1][index % 3]);
  if (countries.length === 0) countries.push(random.pick(COUNTRIES)[0]);
  return {
    people: [0, 1, 2, 3, 5, 8, 13, 21, 34, 55][index % 10],
    countries,
    days: [[100, 104], [100, 130], [-40, 40], [4538, 20793], [2147483000, 2147483647]][index % 5],
    values: [[1, 12], [300, 420], [500, 90000], [1999990000, 1999999999], [2147483000, 2147483647]][index % 7 % 5],
    maxEntries: [1, 2, 4, 6][index % 4],
    movers: [0, 0.15, 0.5, 1][Math.floor(index / 4) % 4],
  };
}

test('places and crossing days agree with a slow and obvious calculation on 400 made-up files', () => {
  let placesChecked = 0;
  let crossingsChecked = 0;
  let withSeveralSegments = 0;
  let sharedPlaces = 0;
  for (let index = 0; index < 400; index++) {
    const random = seeded(1000 + index);
    const shape = shapeOf(index, random);
    const made = makePeople(random, shape);
    const file = writeEveryone(made);
    const label = `made-up file ${index}`;

    // The file says what the people did, and the lookup reads it without complaint - also as JSON text.
    const people = readNaively(file);
    assert.deepEqual(fingerprint(people), fingerprint(made), label);
    const everyone = prepareEveryone(index % 2 === 0 ? file : JSON.parse(JSON.stringify(file)));
    assert.equal(everyone.people, made.length, label);
    assert.equal(everyone.segments, file.n.length, label);
    assert.equal(everyone.entries, made.reduce((sum, person) => sum + person.results.length, 0), label);
    withSeveralSegments += file.same.length;

    const allDays = made.flatMap((person) => person.results.map((result) => result.day));
    const allValues = made.flatMap((person) => person.results.map((result) => result.value));
    const firstDay = allDays.length ? Math.min(...allDays) : 100;
    const lastDay = allDays.length ? Math.max(...allDays) : 100;
    const days = [firstDay - 1, firstDay, firstDay + 1, lastDay - 1, lastDay, lastDay + 1, lastDay + 100000, Infinity,
      random.int(firstDay, lastDay), random.int(firstDay, lastDay) + 0.5];
    const values = [0, 1, 2 ** 31, Infinity, random.int(shape.values[0], shape.values[1]) + 0.5];
    if (allValues.length) {
      values.push(Math.min(...allValues), Math.min(...allValues) + 1, Math.max(...allValues), Math.max(...allValues) + 1);
      for (let k = 0; k < 3; k++) {
        days.push(random.pick(allDays), random.pick(allDays) - 1);
        const value = random.pick(allValues);
        values.push(value - 1, value, value + 1);
      }
    }

    for (const region of REGIONS) {
      const members = membersOf(everyone, madeUpMeta, region);
      const inRegion = belongsTo(region);
      assert.deepEqual(members.countries.map((c) => everyone.countries[c]), file.countries.filter(inRegion), `${label}, ${region}`);
      for (const value of values) {
        const crossings = crossingDays(everyone, members, value);
        assert.ok(crossings instanceof Int32Array, label);
        assert.deepEqual(Array.from(crossings), crossingsNaively(people, inRegion, value), `${label}: ${region}, crossings of ${value}`);
        crossingsChecked++;
        for (const day of days) {
          const place = placeOf(everyone, members, day, value);
          assert.deepEqual(place, placeNaively(people, inRegion, day, value), `${label}: ${region}, ${value} on day ${day}`);
          assert.equal(countThrough(crossings, day), place.better, `${label}: ${region}, ${value} on day ${day}, by crossing days`);
          placesChecked++;
          if (place.equal > 1) sharedPlaces++;
        }
      }
    }
  }
  // The made-up files did contain what they were made up for.
  assert.ok(placesChecked > 500000 && crossingsChecked > 50000, `${placesChecked} places, ${crossingsChecked} lists of crossing days`);
  assert.ok(withSeveralSegments > 1000, `${withSeveralSegments} people with several segments`);
  assert.ok(sharedPlaces > 10000, `${sharedPlaces} shared places`);
});
