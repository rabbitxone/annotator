import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeQuote, findQuote, findQuoteFuzzy, normalizeWithMap } from '../../src/content/anchoring-core.js';

test('normalizeWithMap collapses whitespace and keeps a raw offset map', () => {
  const { text, map } = normalizeWithMap('a  \n b');
  assert.equal(text, 'a b');
  assert.deepEqual(map, [0, 1, 5]);
});

test('findQuote prefers the occurrence whose context matches', () => {
  const text = 'the cat sat. the cat ran.';
  const selector = describeQuote(text, 17, 20, 8);
  assert.equal(selector.quote.exact, 'cat');
  assert.deepEqual(findQuote(text, selector.quote), { start: 17, end: 20 });
  assert.equal(findQuote(text, { exact: 'dog' }), null);
});

test('findQuote survives text inserted before the quote', () => {
  const selector = describeQuote('intro. the key idea here.', 11, 19, 10);
  assert.deepEqual(findQuote('new banner! intro. the key idea here.', selector.quote, selector.position), { start: 23, end: 31 });
});

test('findQuoteFuzzy finds a quote whose wording changed a little', () => {
  const before = 'Intro paragraph. The quick brown fox jumps over the lazy dog near the river bank. Outro text.';
  const selector = describeQuote(before, 17, 80, 12);
  const after = 'Intro paragraph. The quick brown fox leaps over the lazy dogs near the river bank. Outro text.';
  assert.equal(findQuote(after, selector.quote, selector.position), null);
  const hit = findQuoteFuzzy(after, selector.quote, selector.position);
  assert.ok(hit);
  assert.equal(after.slice(hit.start, hit.end), 'The quick brown fox leaps over the lazy dogs near the river bank');
});

test('findQuoteFuzzy ignores case and diacritics and handles a shifted position', () => {
  const quote = { exact: 'Zażółć gęślą jaźń natychmiast', prefix: '', suffix: '' };
  const text = 'Kilka zdań wstępu. '.repeat(20) + 'ZAZOLC GESLA JAZN NATYCHMIAST i koniec.';
  const hit = findQuoteFuzzy(text, quote, { start: 3, end: 30 });
  assert.ok(hit);
  assert.equal(text.slice(hit.start, hit.end), 'ZAZOLC GESLA JAZN NATYCHMIAST');
});

test('findQuoteFuzzy picks the passage with the matching context', () => {
  const quote = { exact: 'the committee approved the new budget', prefix: 'In March, ', suffix: ' after a long debate' };
  const text = 'Last year the committee approved the new budjet quietly. In March, the committe approved the new budget after a long debate.';
  const hit = findQuoteFuzzy(text, quote);
  assert.ok(hit);
  assert.ok(text.slice(hit.start, hit.end).startsWith('the committe approved'));
});

test('findQuoteFuzzy gives up on short, unrelated or oversized quotes', () => {
  const text = 'A completely different page about gardening and tomatoes, with nothing else to say.';
  assert.equal(findQuoteFuzzy(text, { exact: 'tomato' }), null);
  assert.equal(findQuoteFuzzy(text, { exact: 'The quarterly revenue forecast was revised upward' }), null);
  assert.equal(findQuoteFuzzy(text, { exact: 'x'.repeat(2000) }), null);
  assert.equal(findQuoteFuzzy(text, { exact: '' }), null);
});
