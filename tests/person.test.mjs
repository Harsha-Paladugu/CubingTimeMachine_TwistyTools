// Unit tests of js/core/person.js: the files of the competitor profiles and what a profile shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WCA_ID, bucketOf, wordsOf, nameWords, wordKey, idPrefix, prepareBucket, prepareFind, searchFind,
  countryAt, competitionsBy, bestAt, profileAt,
} from '../js/core/person.js';

const bucket = () => ({
  schema: 2,
  persons: '2009ZE',
  rows: [
    ['2009ZEAB01', 'Łukasz Żeąb (卢卡)', ['Poland', 120, 'Germany'], [90, 30], { 333: [[90, 1500], []] }],
    ['2009ZEMD01', 'Feliks Zemdegs', ['Australia'], [100, 10, 30],
      { 333: [[100, 900, 110, 800, 140, 700], [110, 1000]], 222: [[140, 300], []] }],
  ],
});

test('the words of a name and the list each of them is looked up in', () => {
  assert.deepEqual(nameWords('Łukasz Żeąb (卢卡)'), ['lukasz', 'zeab']);
  assert.deepEqual(nameWords("Jean-Pierre O'Neil"), ['jean', 'pierre', 'o', 'neil']);
  assert.deepEqual(nameWords('Nguyễn Đức Ánh'), ['nguyen', 'duc', 'anh']);
  assert.deepEqual(nameWords('(Only Local)'), ['only', 'local']);       // nothing in front of the bracket
  assert.deepEqual(nameWords('山田'), []);
  assert.deepEqual(wordsOf('  FELIKS  zem '), ['feliks', 'zem']);
  assert.equal(wordKey('zemdegs'), 'ze');
  assert.equal(wordKey('j'), 'j_');
  assert.equal(wordKey('4x'), '4x');
});

test('what was typed, as the beginning of a WCA id', () => {
  assert.equal(idPrefix('2009zemd'), '2009ZEMD');
  assert.equal(idPrefix(' 2009ZEMD01 '), '2009ZEMD01');
  assert.equal(idPrefix('2009ze'), '2009ZE');
  assert.equal(idPrefix('2009z'), '');
  assert.equal(idPrefix('2009ZEM1'), '');
  assert.equal(idPrefix('2009ZEMD011'), '');
  assert.equal(idPrefix('feliks'), '');
  assert.equal(bucketOf('2009ZEMD01'), '2009ZE');
  assert.ok(WCA_ID.test('2009ZEMD01') && !WCA_ID.test('2009zemd01'));
});

test('a file of profiles', () => {
  const people = prepareBucket(bucket(), '2009ZE');
  assert.deepEqual(Array.from(people.keys()), ['2009ZEAB01', '2009ZEMD01']);
  assert.deepEqual(people.get('2009ZEMD01').competitions, [100, 110, 140]);
  assert.throws(() => prepareBucket(bucket(), '2009ZF'), /2009ZF\.json/);
  const odd = bucket();
  odd.rows[1][4][333][0].pop();
  assert.throws(() => prepareBucket(odd, '2009ZE'), /results of 2009ZEMD01/);
  assert.throws(() => prepareBucket({ persons: '2009ZE', rows: [['2009ZEMD01']] }, '2009ZE'), /row of 2009ZEMD01/);
});

test('the bests, the country and the competitions of a day', () => {
  const people = prepareBucket(bucket(), '2009ZE');
  const feliks = people.get('2009ZEMD01');
  assert.deepEqual(profileAt(feliks, 99, ['333', '222']), []);
  assert.deepEqual(profileAt(feliks, 100, ['333', '222']), [{ event: '333', single: { day: 100, value: 900 }, average: null }]);
  assert.deepEqual(profileAt(feliks, 139, ['222', '333']),
    [{ event: '333', single: { day: 110, value: 800 }, average: { day: 110, value: 1000 } }]);
  assert.deepEqual(profileAt(feliks, 140, ['222', '333', '444']).map((row) => [row.event, row.single.value]), [['222', 300], ['333', 700]]);
  assert.equal(bestAt([], 500), null);
  assert.equal(competitionsBy(feliks, 99), 0);
  assert.equal(competitionsBy(feliks, 110), 2);
  assert.equal(competitionsBy(feliks, 9999), 3);
  const lukasz = people.get('2009ZEAB01');
  assert.equal(countryAt(lukasz, 50), 'Poland');          // before the first result: the first country
  assert.equal(countryAt(lukasz, 119), 'Poland');
  assert.equal(countryAt(lukasz, 120), 'Germany');
  assert.equal(countryAt(feliks, 120), 'Australia');
});

test('a list of names and the search in it', () => {
  const rows = prepareFind({ schema: 2, persons: 'find-fe', rows: [
    ['2012PARK03', 'Max Park', 'United States', 120],
    ['2009ZEMD01', 'Feliks Zemdegs', 'Australia', 87],
    ['2010ZEMA01', 'Felix Zemann (费利克斯)', 'Germany', 3],
  ] }, 'fe');
  const ids = (text) => searchFind(rows, wordsOf(text)).map((row) => row.id);
  assert.deepEqual(ids('fe zem'), ['2009ZEMD01', '2010ZEMA01']);
  assert.deepEqual(ids('Feliks'), ['2009ZEMD01']);
  assert.deepEqual(ids('park ma'), ['2012PARK03']);
  assert.deepEqual(ids('emdegs'), []);                    // the beginning of a word, not any part of it
  assert.throws(() => prepareFind({ persons: 'find-fe', rows: [] }, 'zz'), /find-zz\.json/);
});
