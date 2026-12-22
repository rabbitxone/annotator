import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readSource } from '../../src/content/source.js';

const docOf = (metas = [], ld = []) => {
  const matching = (selector) =>
    metas.filter(([name]) => selector.toLowerCase().includes(`"${name.toLowerCase()}"`)).map(([, content]) => ({ getAttribute: () => content }));
  return {
    querySelector: (selector) => matching(selector)[0] ?? null,
    querySelectorAll: (selector) => (selector.includes('ld+json') ? ld.map((data) => ({ textContent: typeof data === 'string' ? data : JSON.stringify(data) })) : matching(selector)),
  };
};
const read = (metas, ld) => readSource(docOf(metas, ld), 'https://example.com/post');

test('scholarly tags name one author each', () => {
  const source = read([['citation_author', 'Kowalski, Jan'], ['citation_author', 'Nowak, Anna'], ['citation_publication_date', '2024/03/07']]);
  assert.deepEqual(source.authors, ['Kowalski, Jan', 'Nowak, Anna']);
  assert.equal(source.published, '2024-03-07');
  assert.deepEqual(read([['citation_author', 'Kowalski, Jan']]).authors, ['Kowalski, Jan']);
  assert.deepEqual(read([['DC.creator', 'Jan Kowalski, Anna Nowak']]).authors, ['Jan Kowalski', 'Anna Nowak']);
});

test('the article wins over the page around it, field by field', () => {
  const graph = {
    '@graph': [
      { '@type': 'WebPage', datePublished: '2020-01-01' },
      { '@type': 'Comment', author: { name: 'Somebody Else' } },
      { '@type': 'Article', author: { '@id': '#jan' }, publisher: { name: 'Example Blog' } },
      { '@type': 'Person', '@id': '#jan', name: 'Jan Kowalski' },
    ],
  };
  assert.deepEqual(read([], ['{broken', graph]), { authors: ['Jan Kowalski'], site: 'Example Blog', published: '2020-01-01', url: 'https://example.com/post' });
  graph['@graph'][2].datePublished = '2024-03-07';
  assert.equal(read([], [graph]).published, '2024-03-07');
});

test('organisations stay whole, profile addresses are not names', () => {
  assert.deepEqual(read([], [{ '@type': 'NewsArticle', author: [{ '@type': 'Organization', name: 'Smith & Sons' }, { '@type': 'Person', name: 'Jan Kowalski' }] }]).authors, ['Smith & Sons', 'Jan Kowalski']);
  assert.equal(read([['article:author', 'https://facebook.com/jan']]).authors, undefined);
});

test('authors the page calls organisations are marked', () => {
  const publisher = { '@type': 'Organization', name: 'Spider Web' };
  assert.deepEqual(read([['author', 'Spider Web']], [{ '@type': 'Article', publisher }]).groups, ['Spider Web']);
  const person = { '@type': ['Person', 'Organization'], name: 'Jan Kowalski' };
  assert.equal(read([['author', 'Jan Kowalski']], [{ '@type': 'Article', publisher: person }]).groups, undefined);
  assert.deepEqual(read([['DC.creator', 'Smith, John, Jr.']]).authors, ['Smith, John, Jr.']);
});

test('a single "Family, Given" is one author, a list of names is not', () => {
  for (const name of ['Kowalski, Jan', 'Smith, John A.', 'Smith, J. A.', 'van Gogh, Vincent', 'De Niro, Robert']) {
    assert.deepEqual(read([['author', name]]).authors, [name]);
    assert.deepEqual(read([], [{ '@type': 'Article', author: { '@type': 'Person', name } }]).authors, [name]);
  }
  assert.deepEqual(read([['author', 'Smith, John, Jr.']]).authors, ['Smith, John Jr.']);
  assert.deepEqual(read([['author', 'Jan Kowalski, Anna Nowak']]).authors, ['Jan Kowalski', 'Anna Nowak']);
  assert.deepEqual(read([['author', 'Jan Kowalski, Reuters']]).authors, ['Jan Kowalski', 'Reuters']);
  assert.deepEqual(read([['author', 'Reuters, PAP']]).authors, ['Reuters', 'PAP']);
});

test('an author tag padded with spaces is read quickly', () => {
  const started = performance.now();
  assert.deepEqual(read([['author', `Jan${' '.repeat(50000)}Kowalski`]]).authors, ['Jan Kowalski']);
  assert.ok(performance.now() - started < 1000);
});
