import assert from 'node:assert/strict';
import { test } from 'node:test';
import { annotationMatches, fold, hitRanges, pageMatches, parseQuery } from '../../src/shared/search.js';

const page = { url: 'https://example.com/post', title: 'Żółć i gęślą jaźń', note: 'plan na weekend', annotations: [] };
const annotation = { quote: { exact: 'Zażółć gęślą jaźń' }, note: 'Ważna **uwaga** o kotach' };

test('fold lowercases and strips diacritics without changing length', () => {
  assert.equal(fold('Zażółć GĘŚLĄ Jaźń'), 'zazolc gesla jazn');
  assert.equal(fold('Ünïcödé Łódź'), 'unicode lodz');
  assert.equal(fold('Zażółć').length, 'Zażółć'.length);
  assert.equal(fold('한국어'), '한국어');
});

test('parseQuery splits words and keeps quoted phrases', () => {
  assert.deepEqual(parseQuery('  Foo   bar '), ['foo', 'bar']);
  assert.deepEqual(parseQuery('"Foo  bar" baz'), ['foo bar', 'baz']);
  assert.deepEqual(parseQuery('   '), []);
});

test('annotationMatches ignores case and diacritics and ANDs the words across fields', () => {
  assert.ok(annotationMatches('', annotation, page));
  assert.ok(annotationMatches('zazolc', annotation, page));
  assert.ok(annotationMatches('UWAGA kotach', annotation, page));
  assert.ok(annotationMatches('uwaga weekend', annotation, page), 'page note counts');
  assert.ok(annotationMatches('example.com post', annotation, page), 'address counts');
  assert.ok(!annotationMatches('uwaga psy', annotation, page));
  assert.ok(annotationMatches('"gesla jazn"', annotation, page));
  assert.ok(!annotationMatches('"jazn gesla"', annotation, page));
});

test('pageMatches looks at the page and at its notes', () => {
  const withNotes = { ...page, annotations: [annotation] };
  assert.ok(pageMatches('weekend', page));
  assert.ok(!pageMatches('kotach', page));
  assert.ok(pageMatches('kotach', withNotes));
});

test('hitRanges marks every word, merging overlaps', () => {
  assert.deepEqual(hitRanges('Zażółć gęślą', 'ZAZOLC gesla'), [
    [0, 6],
    [7, 12],
  ]);
  assert.deepEqual(hitRanges('abcdef', 'abc cde'), [[0, 5]]);
  assert.deepEqual(hitRanges('abc', ''), []);
});
