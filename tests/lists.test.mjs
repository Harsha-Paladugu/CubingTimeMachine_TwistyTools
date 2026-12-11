// Unit tests of js/core/lists.js: the sizes the lists can have and the files they are built from.
// Run with:  node --test tests/lists.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CUT_ROWS, largestTop, standardTop, listFile, isDeeper, fileListed, longerSizes, sizeFor, rowLimit, ranksResults,
} from '../js/core/lists.js';

// meta.json as a build with longer lists writes it, cut down to what these functions read, and as an older
// build wrote it: no largest size, no deeper files, no files with everybody's results.
const meta = { topN: 100, maxTopN: 1000 };
const older = { topN: 100 };
const cube = {
  id: '333',
  regions: { world: [2691, 3685], europe: [2000, 2500], PL: [1884, 2362], IS: [321, 323] },
  records: [10, 10],
  deep: { world: [20774, 26320], europe: [17426, 21455], PL: [9586, 10948] },      // Iceland's standard file holds everybody
  everyone: { single: { people: 292542 }, average: { people: 287144 } },
};
const cubeOlder = { id: '333', regions: cube.regions, records: cube.records };

test('the largest list size comes from the data', () => {
  assert.equal(largestTop(meta), 1000);
  assert.equal(largestTop({ topN: 100, maxTopN: 250 }), 250);
  assert.equal(largestTop(older), 100);
  // Anything that is not a larger whole number is no larger size.
  for (const odd of [undefined, null, 0, 50, 100, 250.5, '1000', NaN, Infinity]) {
    assert.equal(largestTop({ topN: 100, maxTopN: odd }), 100, String(odd));
  }
  assert.equal(largestTop({ topN: 50 }), 50);
  assert.equal(largestTop({}), 100);
  assert.equal(largestTop(null), 100);
  // What an empty field stands for: 100, or the whole of lists that are shorter.
  assert.equal(standardTop(meta), 100);
  assert.equal(standardTop(older), 100);
  assert.equal(standardTop({ topN: 50 }), 50);
  assert.equal(standardTop({ topN: 200 }), 100);
});

test('a list is built from the standard file while that is long enough, or the only one', () => {
  for (const top of [1, 50, 99, 100]) {
    for (const region of ['world', 'PL', 'IS']) assert.equal(listFile(meta, cube, region, top), region, `${region} top ${top}`);
  }
  for (const top of [101, 150, 250, 1000]) {
    assert.equal(listFile(meta, cube, 'world', top), 'world.deep');
    assert.equal(listFile(meta, cube, 'europe', top), 'europe.deep');
    assert.equal(listFile(meta, cube, 'PL', top), 'PL.deep');
    assert.equal(listFile(meta, cube, 'IS', top), 'IS');             // no deeper file: the standard one holds everybody
    assert.equal(listFile(meta, cube, 'XX', top), 'XX');             // a region the event has no results for
  }
  // An event without deeper files, in data that has them for others, and data without any.
  assert.equal(listFile(meta, { id: '333mbo', regions: { world: [221, 0] } }, 'world', 1000), 'world');
  assert.equal(listFile(meta, { id: 'x', regions: {}, deep: {} }, 'world', 1000), 'world');
  assert.equal(listFile(older, cubeOlder, 'world', 100), 'world');
  assert.equal(listFile(older, cubeOlder, 'world', 250), 'world');
  assert.equal(listFile(meta, undefined, 'world', 250), 'world');
  // Whatever an object may have by that name, it is no region with a deeper file.
  assert.equal(listFile(meta, cube, 'constructor', 250), 'constructor');
  assert.equal(listFile(meta, cube, 'toString', 250), 'toString');

  assert.equal(isDeeper('PL.deep'), true);
  assert.equal(isDeeper('world.deep'), true);
  for (const name of ['PL', 'world', 'records', 'deep', '']) assert.equal(isDeeper(name), false, name);
});

test('only files that the index lists are asked for', () => {
  for (const name of ['world', 'PL', 'IS', 'records', 'world.deep', 'PL.deep']) assert.equal(fileListed(cube, name), true, name);
  for (const name of ['XX', 'IS.deep', 'XX.deep', 'records.deep', '.deep', '', 'everyone', 'constructor', 'constructor.deep']) {
    assert.equal(fileListed(cube, name), false, name);
  }
  assert.equal(fileListed(cubeOlder, 'PL'), true);
  assert.equal(fileListed(cubeOlder, 'PL.deep'), false);
  assert.equal(fileListed({ id: 'x', regions: {} }, 'records'), false);
  assert.equal(fileListed(undefined, 'world'), false);
  // A region without a single row of either kind is still listed; one that is not in the index is not.
  assert.equal(fileListed({ id: 'x', regions: { world: [0, 0] } }, 'world'), true);
});

test('the longer lists that are offered at the end of a top 100', () => {
  assert.deepEqual(longerSizes(meta), [250, 500, 1000]);
  assert.deepEqual(longerSizes({ topN: 100, maxTopN: 500 }), [250, 500]);
  assert.deepEqual(longerSizes({ topN: 100, maxTopN: 300 }), [250]);
  assert.deepEqual(longerSizes({ topN: 100, maxTopN: 200 }), []);
  assert.deepEqual(longerSizes(older), []);
  assert.deepEqual(longerSizes({ topN: 50 }), []);

  // The smallest list that holds a place: for the link that leads to a result behind the list on screen.
  assert.equal(sizeFor(1, meta), 100);
  assert.equal(sizeFor(100, meta), 100);
  assert.equal(sizeFor(101, meta), 250);
  assert.equal(sizeFor(179, meta), 250);
  assert.equal(sizeFor(250, meta), 250);
  assert.equal(sizeFor(251, meta), 500);
  assert.equal(sizeFor(501, meta), 1000);
  assert.equal(sizeFor(1000, meta), 1000);
  assert.equal(sizeFor(1001, meta), 0);
  assert.equal(sizeFor(100, older), 100);
  assert.equal(sizeFor(101, older), 0);
  for (const odd of [0, -1, NaN, undefined, null]) assert.equal(sizeFor(odd, meta), 0, String(odd));
});

test('a long list is cut short, a top 100 never', () => {
  assert.equal(CUT_ROWS, 100);
  // The standard size and everything below it: whole, however many people share the last place.
  for (const [top, rows] of [[100, 100], [100, 101], [100, 160], [100, 400], [50, 50], [1, 3]]) assert.equal(rowLimit(top, rows), 0, `top ${top}, ${rows} rows`);
  // Longer lists: whole up to 150 rows, the first 100 of more.
  for (const [top, rows] of [[120, 120], [150, 150], [149, 150], [1000, 43], [250, 150]]) assert.equal(rowLimit(top, rows), 0, `top ${top}, ${rows} rows`);
  for (const [top, rows] of [[150, 151], [151, 151], [250, 250], [1000, 1000], [1000, 1004], [120, 163]]) assert.equal(rowLimit(top, rows), 100, `top ${top}, ${rows} rows`);
});

test('a result can be ranked where the data has everybody\'s results', () => {
  assert.equal(ranksResults(cube, 'single'), true);
  assert.equal(ranksResults(cube, 'average'), true);
  assert.equal(ranksResults({ id: '333mbf', everyone: { single: { people: 9000 } } }, 'single'), true);
  assert.equal(ranksResults({ id: '333mbf', everyone: { single: { people: 9000 } } }, 'average'), false);
  assert.equal(ranksResults(cubeOlder, 'single'), false);
  assert.equal(ranksResults({ id: 'x', everyone: {} }, 'single'), false);
  assert.equal(ranksResults(undefined, 'single'), false);
  assert.equal(ranksResults(cube, 'constructor'), false);
  // Multi-Blind (old style) has such a file, but no single measure to rank a typed result by.
  assert.equal(ranksResults({ id: '333mbo', everyone: { single: { people: 139 } } }, 'single'), false);
});
